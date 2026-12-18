-- Apply after 003. Only the trusted server may award automatic solve credit.
begin;
comment on column public.game_players.problems is
  'Authoritative total: unique automatic/admin solve credits plus explicit admin score corrections.';

alter table public.profiles
  add column leetcode_username text check (leetcode_username ~ '^[a-zA-Z0-9_-]{1,40}$'),
  add column leetcode_verified boolean not null default false,
  add constraint verified_leetcode_has_username check (not leetcode_verified or leetcode_username is not null);
create unique index profiles_leetcode_username_unique on public.profiles(lower(leetcode_username)) where leetcode_username is not null;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if nullif(trim(new.raw_user_meta_data->>'leetcode_username'), '') is null then
    raise exception 'LeetCode username is required.';
  end if;
  insert into public.profiles(id, username, leetcode_username)
    values(new.id, new.raw_user_meta_data->>'username', trim(new.raw_user_meta_data->>'leetcode_username'));
  return new;
end;
$$;
alter table public.game_problems add constraint game_problems_game_id_id_key unique(game_id, id);

create table public.problem_solves (
  game_id uuid not null,
  user_id uuid not null,
  problem_id uuid not null,
  leetcode_username text,
  problem_slug text not null check (problem_slug ~ '^[a-zA-Z0-9-]+$'),
  submission_id text check (submission_id ~ '^[0-9]{1,30}$'),
  submitted_at timestamptz,
  source text not null default 'leetcode' check (source in ('leetcode', 'admin')),
  constraint automatic_solve_has_evidence check (source = 'admin' or (leetcode_username is not null and submission_id is not null and submitted_at is not null)),
  verified_at timestamptz not null default now(),
  primary key(game_id, user_id, problem_id),
  unique(game_id, submission_id),
  foreign key(game_id, user_id) references public.game_players(game_id, user_id) on delete cascade,
  foreign key(game_id, problem_id) references public.game_problems(game_id, id) on delete cascade
);
create index problem_solves_user_idx on public.problem_solves(user_id);
create index problem_solves_problem_idx on public.problem_solves(game_id, problem_id);
alter table public.problem_solves enable row level security;
revoke all on public.problem_solves from anon, authenticated;
grant select on public.problem_solves to authenticated;
create policy "Own solve evidence or admin" on public.problem_solves for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_admin()));

create table private.verification_requests (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  requested_at timestamptz not null
);
revoke all on private.verification_requests from public, anon, authenticated;

create function public.set_leetcode_username(p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_username is null or p_username !~ '^[a-zA-Z0-9_-]{1,40}$' then raise exception 'Enter a valid LeetCode username, not a URL.'; end if;
  update public.profiles set
    leetcode_verified = case when lower(leetcode_username) = lower(p_username) then leetcode_verified else false end,
    leetcode_username = p_username where id = auth.uid();
  if not found then raise exception 'Player profile not found.'; end if;
end;
$$;

create function public.confirm_leetcode_username(p_user_id uuid, p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  update public.profiles set leetcode_verified = true
    where id = p_user_id and lower(leetcode_username) = lower(p_username);
  if not found then raise exception 'The player changed their LeetCode username. Refresh before confirming.'; end if;
end;
$$;

-- This helper is replaced by 005 to account for admin-ended rounds.
create function private.section_end(p_game uuid, p_position integer) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select started_at + make_interval(secs => duration_seconds) from public.game_sections
  where game_id = p_game and position = p_position;
$$;

create function public.prepare_problem_verification(p_game_id uuid, p_problem_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.profiles; q public.game_problems; s public.game_sections;
  v_joined timestamptz; v_now timestamptz := statement_timestamp(); v_request timestamptz;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  select * into p from public.profiles where id = auth.uid();
  if p.leetcode_username is null or not p.leetcode_verified then raise exception 'Save your LeetCode username and ask an admin to confirm it first.'; end if;
  select joined_at into v_joined from public.game_players where game_id = p_game_id and user_id = auth.uid();
  if not found then raise exception 'Join this game first.'; end if;
  if exists(select 1 from public.problem_solves where game_id = p_game_id and user_id = auth.uid() and problem_id = p_problem_id) then
    return jsonb_build_object('already_solved', true);
  end if;
  select * into q from public.game_problems where id = p_problem_id and game_id = p_game_id;
  if not found then raise exception 'Problem not found.'; end if;
  select * into s from public.game_sections where game_id = p_game_id and difficulty = q.difficulty;
  if not exists(select 1 from public.games where id = p_game_id and is_active)
    or s.started_at is null or v_now < s.started_at or v_now >= private.section_end(p_game_id, s.position) then
    raise exception 'Only the active section can be verified.';
  end if;
  if exists(select 1 from private.checkpoints(p_game_id, auth.uid()) where not satisfied and due_at <= v_now) then
    raise exception 'Clear your drink checkpoints before verifying.';
  end if;
  insert into private.verification_requests(user_id, requested_at) values(auth.uid(), v_now)
  on conflict(user_id) do update set requested_at = excluded.requested_at
    where private.verification_requests.requested_at <= v_now - interval '15 seconds'
  returning requested_at into v_request;
  if v_request is null then raise exception 'Wait 15 seconds between verification checks.'; end if;
  return jsonb_build_object('already_solved', false, 'username', p.leetcode_username,
    'slug', split_part(q.url, '/', 5), 'section_start', greatest(s.started_at, v_joined),
    'section_end', private.section_end(p_game_id, s.position), 'checked_at', v_now);
end;
$$;

create function public.award_leetcode_solve(p_game_id uuid, p_user_id uuid, p_problem_id uuid,
  p_username text, p_problem_slug text, p_submission_id text, p_submitted_at timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare q public.game_problems; s public.game_sections; v_joined timestamptz; v_rows integer;
begin
  -- EXECUTE is granted exclusively to service_role, never browser roles.
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game is closed.'; end if;
  select joined_at into v_joined from public.game_players where game_id = p_game_id and user_id = p_user_id for update;
  if not found then raise exception 'Player has not joined this game.'; end if;
  perform 1 from public.profiles where id = p_user_id and leetcode_verified
    and lower(leetcode_username) = lower(p_username) for share;
  if not found then raise exception 'LeetCode account confirmation changed. Try again.'; end if;
  if exists(select 1 from public.problem_solves where game_id = p_game_id and user_id = p_user_id and problem_id = p_problem_id) then return false; end if;
  select * into q from public.game_problems where game_id = p_game_id and id = p_problem_id;
  if not found then raise exception 'Problem not found.'; end if;
  if split_part(q.url, '/', 5) is distinct from p_problem_slug then raise exception 'Problem changed. Verify again.'; end if;
  select * into s from public.game_sections where game_id = p_game_id and difficulty = q.difficulty;
  if s.started_at is null or statement_timestamp() >= private.section_end(p_game_id, s.position)
    or p_submitted_at is null or p_submitted_at < greatest(s.started_at, v_joined)
    or p_submitted_at >= private.section_end(p_game_id, s.position) or p_submitted_at > statement_timestamp() then
    raise exception 'The accepted submission must be from this active section.';
  end if;
  if exists(select 1 from private.checkpoints(p_game_id, p_user_id) where not satisfied and due_at <= statement_timestamp()) then
    raise exception 'Clear your drink checkpoints before verifying.';
  end if;
  insert into public.problem_solves(game_id, user_id, problem_id, leetcode_username, problem_slug, submission_id, submitted_at)
    values(p_game_id, p_user_id, p_problem_id, p_username, p_problem_slug, p_submission_id, p_submitted_at)
    on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if;
  update public.game_players set problems = problems + 1 where game_id = p_game_id and user_id = p_user_id;
  return true;
end;
$$;

create function public.award_manual_solve(p_game_id uuid, p_user_id uuid, p_problem_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_slug text; v_handle text; v_rows integer;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  perform 1 from public.game_players where game_id = p_game_id and user_id = p_user_id for update;
  if not found then raise exception 'Player has not joined this game.'; end if;
  select split_part(url, '/', 5) into v_slug from public.game_problems where game_id = p_game_id and id = p_problem_id;
  if not found then raise exception 'Problem not found.'; end if;
  select leetcode_username into v_handle from public.profiles where id = p_user_id;
  insert into public.problem_solves(game_id, user_id, problem_id, leetcode_username, problem_slug, source)
    values(p_game_id, p_user_id, p_problem_id, v_handle, v_slug, 'admin') on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if;
  update public.game_players set problems = problems + 1 where game_id = p_game_id and user_id = p_user_id;
  return true;
end;
$$;

revoke execute on function private.section_end(uuid, integer) from public, anon, authenticated;
revoke execute on function public.set_leetcode_username(text) from public, anon, authenticated;
revoke execute on function public.confirm_leetcode_username(uuid, text) from public, anon, authenticated;
revoke execute on function public.prepare_problem_verification(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.award_leetcode_solve(uuid, uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.award_manual_solve(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_leetcode_username(text) to authenticated;
grant execute on function public.confirm_leetcode_username(uuid, text) to authenticated;
grant execute on function public.prepare_problem_verification(uuid, uuid) to authenticated;
grant execute on function public.award_leetcode_solve(uuid, uuid, uuid, text, text, text, timestamptz) to service_role;
grant execute on function public.award_manual_solve(uuid, uuid, uuid) to authenticated;
commit;
