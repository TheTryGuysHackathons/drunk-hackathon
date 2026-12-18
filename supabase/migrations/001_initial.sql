-- Run once in the Supabase SQL editor on a new project.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[a-zA-Z0-9_]{3,24}$'),
  "isAdmin" boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index profiles_username_unique on public.profiles (lower(username));

create table public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.game_players (
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  drinks integer not null default 0 check (drinks >= 0),
  problems integer not null default 0 check (problems >= 0),
  joined_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index game_players_user_id_idx on public.game_players(user_id);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and "isAdmin" = true);
$$;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
create policy "Public profiles" on public.profiles for select using (true);
create policy "Public games" on public.games for select using (true);
create policy "Public scores" on public.game_players for select using (true);

-- All writes go through guarded functions; clients cannot promote themselves,
-- change scores directly, or bypass the active-game requirement.
revoke all on public.profiles, public.games, public.game_players from anon, authenticated;
grant select on public.profiles, public.games, public.game_players to anon, authenticated;

create function public.join_game(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game is not accepting players.'; end if;
  insert into public.game_players (game_id, user_id) values (p_game_id, auth.uid())
  on conflict do nothing;
end;
$$;

create function public.increment_drinks(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game has ended.'; end if;
  update public.game_players set drinks = drinks + 1
    where game_id = p_game_id and user_id = auth.uid();
  if not found then raise exception 'Join the game before logging a drink.'; end if;
end;
$$;

create function public.adjust_score(p_game_id uuid, p_user_id uuid, p_field text, p_delta integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if p_delta is null or p_delta not in (-1, 1) then raise exception 'Adjustment must be +1 or -1.'; end if;
  if p_field = 'drinks' then
    update public.game_players set drinks = greatest(0, drinks + p_delta)
      where game_id = p_game_id and user_id = p_user_id;
  elsif p_field = 'problems' then
    update public.game_players set problems = greatest(0, problems + p_delta)
      where game_id = p_game_id and user_id = p_user_id;
  else raise exception 'Unknown score field.';
  end if;
  if not found then raise exception 'Player not found in this game.'; end if;
end;
$$;

create function public.create_game(p_name text, p_description text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  insert into public.games (name, description) values (trim(p_name), trim(p_description)) returning id into new_id;
  return new_id;
end;
$$;

create function public.set_game_active(p_game_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  update public.games set is_active = p_active where id = p_game_id;
  if not found then raise exception 'Game not found.'; end if;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.join_game(uuid) from public, anon;
revoke execute on function public.increment_drinks(uuid) from public, anon;
revoke execute on function public.adjust_score(uuid, uuid, text, integer) from public, anon;
revoke execute on function public.create_game(text, text) from public, anon;
revoke execute on function public.set_game_active(uuid, boolean) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.join_game(uuid) to authenticated;
grant execute on function public.increment_drinks(uuid) to authenticated;
grant execute on function public.adjust_score(uuid, uuid, text, integer) to authenticated;
grant execute on function public.create_game(text, text) to authenticated;
grant execute on function public.set_game_active(uuid, boolean) to authenticated;
