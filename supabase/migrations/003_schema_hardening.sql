-- Apply once AFTER 001_initial.sql and 002_sections_and_problems.sql.
-- Forward-only hardening; creates no accounts, games, scores, or problems.
-- Canonicalizes existing URLs only if doing so preserves every problem row.
begin;

alter table public.profiles rename column "isAdmin" to is_admin;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true);
$$;

comment on column public.game_players.drinks is
  'Authoritative scoreboard total, including early/extra drinks and admin corrections. Not a cache of drink_checkins.';
comment on column public.game_players.problems is
  'Authoritative manually graded solved total. game_problems is a catalogue, not a submissions ledger.';
comment on table public.drink_checkins is
  'Required drink-checkpoint completions only. Not a ledger of all drinks; admin score corrections do not change these completions.';
comment on column public.profiles.is_admin is
  'Manual global admin role. No client INSERT/UPDATE grants or write policies; only privileged database operations may change it.';
comment on column public.games.is_active is
  'Host-controlled open/closed flag. Effective waiting/running/break/awaiting_start/finished/closed phase comes from get_game_state().';

alter table public.drink_checkins
  add constraint drink_checkins_checkpoint_positive check (checkpoint > 0);
-- section_position already references (game_id, position), whose position is 1..3.
create index drink_checkins_section_idx on public.drink_checkins(game_id, section_position);

-- Preserve games when their creator's account is removed.
alter table public.games drop constraint games_created_by_fkey;
alter table public.games add constraint games_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
create index games_created_by_idx on public.games(created_by);

-- The matching game section is the source of allowed problem difficulties.
alter table public.game_problems drop constraint game_problems_difficulty_check;
alter table public.game_problems add constraint game_problems_section_fkey
  foreign key (game_id, difficulty) references public.game_sections(game_id, difficulty) on delete cascade;

create function private.canonical_problem_url(p_url text) returns text
language sql immutable strict set search_path = '' as $$
  select 'https://leetcode.com/problems/' || lower(substring(trim(p_url)
    from '^https://(?:www\.)?leetcode\.com/problems/([a-zA-Z0-9-]+)/?(?:[?#].*)?$')) || '/';
$$;

-- Refuse existing conflicting data rather than silently deleting or reclassifying it.
do $$
begin
  if exists (select 1 from public.game_problems where private.canonical_problem_url(url) is null) then
    raise exception 'An existing problem URL cannot be normalized. Correct it before applying migration 003.';
  end if;
  if exists (select 1 from public.game_problems group by game_id, private.canonical_problem_url(url) having count(*) > 1) then
    raise exception 'Duplicate problem URLs exist within a game. Resolve them before applying migration 003.';
  end if;
end;
$$;

update public.game_problems set url = private.canonical_problem_url(url)
where url is distinct from private.canonical_problem_url(url);
alter table public.game_problems drop constraint game_problems_game_id_difficulty_url_key;
alter table public.game_problems add constraint game_problems_game_id_url_key unique (game_id, url);

create function private.normalize_problem_url() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.url := private.canonical_problem_url(new.url);
  if new.url is null then
    raise exception 'Use an HTTPS LeetCode problem URL.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger normalize_problem_url before insert or update of url on public.game_problems
for each row execute function private.normalize_problem_url();

create or replace function public.bulk_add_problems(p_game_id uuid, p_difficulty text, p_problems jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if jsonb_typeof(p_problems) is distinct from 'array' or jsonb_array_length(p_problems) = 0 then
    raise exception 'Provide at least one problem.';
  end if;
  insert into public.game_problems (game_id, difficulty, title, url)
  select p_game_id, p_difficulty, trim(x->>'title'), trim(x->>'url') from jsonb_array_elements(p_problems) x
  on conflict (game_id, url) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function private.canonical_problem_url(text) from public, anon, authenticated;
revoke execute on function private.normalize_problem_url() from public, anon, authenticated;
-- CREATE OR REPLACE preserves the RPC's existing grants; restate intended access.
revoke execute on function public.bulk_add_problems(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.bulk_add_problems(uuid, text, jsonb) to authenticated;

commit;
