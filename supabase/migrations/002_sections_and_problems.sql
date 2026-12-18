-- Apply after 001_initial.sql. Timers derive from database timestamps: no cron required.
alter table public.games
  add column created_by uuid references public.profiles(id),
  add column break_seconds integer not null default 900 check (break_seconds between 0 and 7200);

create table public.game_sections (
  game_id uuid not null references public.games(id) on delete cascade,
  position integer not null check (position between 1 and 3),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  duration_seconds integer not null check (duration_seconds between 60 and 86400),
  interval_seconds integer not null check (interval_seconds between 60 and 86400),
  started_at timestamptz,
  primary key (game_id, position),
  unique (game_id, difficulty),
  check (difficulty = case position when 1 then 'easy' when 2 then 'medium' else 'hard' end)
);
insert into public.game_sections (game_id, position, difficulty, duration_seconds, interval_seconds)
select g.id, s.position, s.difficulty, s.duration, s.interval
from public.games g cross join (values (1, 'easy', 7200, 1800), (2, 'medium', 7200, 3600), (3, 'hard', 3600, 3600)) s(position, difficulty, duration, interval);

create table public.drink_checkins (
  game_id uuid not null,
  user_id uuid not null,
  section_position integer not null,
  checkpoint integer not null,
  logged_at timestamptz not null default now(),
  primary key (game_id, user_id, section_position, checkpoint),
  foreign key (game_id, user_id) references public.game_players(game_id, user_id) on delete cascade,
  foreign key (game_id, section_position) references public.game_sections(game_id, position) on delete cascade
);

create table public.game_problems (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  url text not null check (url ~ '^https://(www\.)?leetcode\.com/problems/[a-zA-Z0-9-]+/?([?#].*)?$'),
  created_at timestamptz not null default now(),
  unique (game_id, difficulty, url)
);
create index game_problems_game_difficulty_idx on public.game_problems(game_id, difficulty);
alter table public.game_sections enable row level security;
alter table public.drink_checkins enable row level security;
alter table public.game_problems enable row level security;
revoke all on public.game_sections, public.drink_checkins, public.game_problems from anon, authenticated;
grant select on public.game_sections to anon, authenticated;
grant select on public.game_problems to authenticated;
create policy "Public section schedule" on public.game_sections for select using (true);

-- Internal helpers are not exposed over RPC. They accept a user only from trusted callers.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.checkpoints(p_game uuid, p_user uuid)
returns table (section_position integer, checkpoint integer, due_at timestamptz, satisfied boolean)
language sql stable security definer set search_path = '' as $$
  select s.position, n.i,
    s.started_at + make_interval(secs => least(n.i * s.interval_seconds, s.duration_seconds)),
    c.checkpoint is not null
  from public.game_sections s
  join public.game_players p on p.game_id = s.game_id and p.user_id = p_user
  cross join lateral generate_series(1, (s.duration_seconds + s.interval_seconds - 1) / s.interval_seconds) n(i)
  left join public.drink_checkins c on c.game_id = s.game_id and c.user_id = p_user
    and c.section_position = s.position and c.checkpoint = n.i
  where s.game_id = p_game and s.started_at is not null
    and s.started_at + make_interval(secs => least(n.i * s.interval_seconds, s.duration_seconds)) > p.joined_at;
$$;

create function public.get_game_state(p_game_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.games; s public.game_sections; v_now timestamptz := statement_timestamp();
  v_phase text; v_end timestamptz; v_break_end timestamptz; v_due integer; v_remaining integer; v_total integer; v_next timestamptz;
begin
  select * into g from public.games where id = p_game_id;
  if not found then raise exception 'Game not found.'; end if;
  select * into s from public.game_sections where game_id = p_game_id order by (started_at is not null) desc, position desc limit 1;
  if s.started_at is null then
    select * into s from public.game_sections where game_id = p_game_id and position = 1;
    v_phase := 'waiting';
  else
    v_end := s.started_at + make_interval(secs => s.duration_seconds);
    v_break_end := v_end + make_interval(secs => g.break_seconds);
    if v_now < v_end then v_phase := 'running';
    elsif s.position = 3 then v_phase := 'finished';
    elsif v_now < v_break_end then v_phase := 'break';
    else v_phase := 'awaiting_start'; end if;
  end if;
  if not g.is_active then v_phase := 'closed'; end if;
  select count(*) filter (where not satisfied and due_at <= v_now),
    count(*) filter (where section_position = s.position and not satisfied),
    count(*) filter (where section_position = s.position),
    min(due_at) filter (where due_at > v_now and section_position = s.position)
  into v_due, v_remaining, v_total, v_next from private.checkpoints(p_game_id, auth.uid());
  return jsonb_build_object(
    'game_id', p_game_id, 'server_now', v_now, 'phase', v_phase, 'break_seconds', g.break_seconds,
    'section', s.position, 'difficulty', s.difficulty, 'section_started_at', s.started_at,
    'section_end_at', v_end, 'break_end_at', v_break_end, 'next_checkpoint_at', v_next,
    'drinks_due', v_due, 'section_remaining', v_remaining, 'section_total', v_total,
    'sections', (select jsonb_agg(to_jsonb(t) order by t.position) from public.game_sections t where game_id = p_game_id),
    'checkpoints', coalesce((select jsonb_agg(to_jsonb(c) order by c.due_at) from private.checkpoints(p_game_id, auth.uid()) c), '[]'::jsonb)
  );
end;
$$;

create function public.can_access_problems(p_game_id uuid, p_difficulty text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (public.is_admin() or (
    exists (select 1 from public.games g join public.game_sections s on s.game_id = g.id
      join public.game_players p on p.game_id = g.id and p.user_id = auth.uid()
      where g.id = p_game_id and g.is_active and s.difficulty = p_difficulty
        and s.started_at <= statement_timestamp()
        and s.started_at + make_interval(secs => s.duration_seconds) > statement_timestamp())
    and not exists (select 1 from private.checkpoints(p_game_id, auth.uid()) c
      where not c.satisfied and c.due_at <= statement_timestamp())
  ));
$$;
create policy "Only unlocked problem sets" on public.game_problems for select to authenticated
using (public.can_access_problems(game_id, difficulty));

drop function public.create_game(text, text);
create function public.create_game(p_name text, p_description text default '', p_settings jsonb default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  insert into public.games (name, description, created_by, break_seconds)
  values (trim(p_name), trim(p_description), auth.uid(), coalesce((p_settings->>'break_seconds')::integer, 900)) returning id into v_id;
  insert into public.game_sections (game_id, position, difficulty, duration_seconds, interval_seconds) values
    (v_id, 1, 'easy', coalesce((p_settings->>'easy_seconds')::integer, 7200), coalesce((p_settings->>'easy_interval_seconds')::integer, 1800)),
    (v_id, 2, 'medium', coalesce((p_settings->>'medium_seconds')::integer, 7200), coalesce((p_settings->>'medium_interval_seconds')::integer, 3600)),
    (v_id, 3, 'hard', coalesce((p_settings->>'hard_seconds')::integer, 3600), coalesce((p_settings->>'hard_interval_seconds')::integer, 3600));
  return v_id;
end;
$$;

create function public.update_game_settings(p_game_id uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  perform 1 from public.games where id = p_game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if exists(select 1 from public.game_sections where game_id = p_game_id and started_at is not null) then
    raise exception 'Timer settings are locked after the game starts.';
  end if;
  update public.games set break_seconds = (p_settings->>'break_seconds')::integer where id = p_game_id;
  update public.game_sections set
    duration_seconds = (p_settings->>(difficulty || '_seconds'))::integer,
    interval_seconds = (p_settings->>(difficulty || '_interval_seconds'))::integer where game_id = p_game_id;
end;
$$;

create function public.start_next_section(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games; s public.game_sections; v_position integer;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  select * into g from public.games where id = p_game_id for update;
  if not found or not g.is_active then raise exception 'This game is not active.'; end if;
  select * into s from public.game_sections where game_id = p_game_id and started_at is not null order by position desc limit 1;
  if not found then v_position := 1;
  else
    if s.position = 3 then raise exception 'The final section has already started.'; end if;
    if statement_timestamp() < s.started_at + make_interval(secs => s.duration_seconds + g.break_seconds) then
      raise exception 'Wait until the section and break timers finish.';
    end if;
    v_position := s.position + 1;
  end if;
  update public.game_sections set started_at = statement_timestamp() where game_id = p_game_id and position = v_position;
end;
$$;

create or replace function public.join_game(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game is not accepting players.'; end if;
  if exists (select 1 from public.game_sections where game_id = p_game_id and position = 3
    and started_at + make_interval(secs => duration_seconds) <= statement_timestamp()) then
    raise exception 'This game has finished.';
  end if;
  insert into public.game_players (game_id, user_id) values (p_game_id, auth.uid()) on conflict do nothing;
end;
$$;

create or replace function public.increment_drinks(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game has ended.'; end if;
  perform 1 from public.game_players where game_id = p_game_id and user_id = auth.uid() for update;
  if not found then raise exception 'Join the game before logging a drink.'; end if;
  select * into c from private.checkpoints(p_game_id, auth.uid())
    where not satisfied and due_at <= statement_timestamp() order by due_at limit 1;
  if found then
    insert into public.drink_checkins (game_id, user_id, section_position, checkpoint)
    values (p_game_id, auth.uid(), c.section_position, c.checkpoint);
  end if;
  update public.game_players set drinks = drinks + 1 where game_id = p_game_id and user_id = auth.uid();
end;
$$;

create function public.save_problem(p_game_id uuid, p_difficulty text, p_title text, p_url text, p_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if p_id is null then
    insert into public.game_problems (game_id, difficulty, title, url) values (p_game_id, p_difficulty, trim(p_title), trim(p_url));
  else
    update public.game_problems set difficulty = p_difficulty, title = trim(p_title), url = trim(p_url)
      where id = p_id and game_id = p_game_id;
    if not found then raise exception 'Problem not found.'; end if;
  end if;
end;
$$;
create function public.bulk_add_problems(p_game_id uuid, p_difficulty text, p_problems jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if jsonb_typeof(p_problems) is distinct from 'array' or jsonb_array_length(p_problems) = 0 then
    raise exception 'Provide at least one problem.';
  end if;
  insert into public.game_problems (game_id, difficulty, title, url)
  select p_game_id, p_difficulty, trim(x->>'title'), trim(x->>'url') from jsonb_array_elements(p_problems) x
  on conflict (game_id, difficulty, url) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.get_game_state(uuid) from public, anon, authenticated;
revoke execute on function public.can_access_problems(uuid, text) from public, anon, authenticated;
revoke execute on function public.create_game(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.update_game_settings(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.start_next_section(uuid) from public, anon, authenticated;
revoke execute on function public.save_problem(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.bulk_add_problems(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.get_game_state(uuid) to anon, authenticated;
grant execute on function public.can_access_problems(uuid, text) to authenticated;
grant execute on function public.create_game(text, text, jsonb) to authenticated;
grant execute on function public.update_game_settings(uuid, jsonb) to authenticated;
grant execute on function public.start_next_section(uuid) to authenticated;
grant execute on function public.save_problem(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.bulk_add_problems(uuid, text, jsonb) to authenticated;
