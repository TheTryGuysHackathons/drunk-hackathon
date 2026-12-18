-- Apply after 004. Admin skips preserve original starts and shorten deadlines.
begin;
alter table public.game_sections add column ended_at timestamptz, add column break_skipped_at timestamptz;
alter table public.game_sections add constraint section_end_after_start
  check (ended_at is null or (started_at is not null and ended_at >= started_at and ended_at <= started_at + make_interval(secs => duration_seconds)));
alter table public.game_sections add constraint break_skip_after_section
  check (break_skipped_at is null or (started_at is not null and break_skipped_at >= coalesce(ended_at, started_at + make_interval(secs => duration_seconds))));

create or replace function private.section_end(p_game uuid, p_position integer) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(ended_at, started_at + make_interval(secs => duration_seconds))
  from public.game_sections where game_id = p_game and position = p_position;
$$;
create function private.break_end(p_game uuid, p_position integer) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(s.break_skipped_at, private.section_end(p_game, p_position) + make_interval(secs => g.break_seconds))
  from public.game_sections s join public.games g on g.id = s.game_id
  where s.game_id = p_game and s.position = p_position;
$$;

create or replace function private.checkpoints(p_game uuid, p_user uuid)
returns table (section_position integer, checkpoint integer, due_at timestamptz, satisfied boolean)
language sql stable security definer set search_path = '' as $$
  select s.position, n.i,
    least(s.started_at + make_interval(secs => n.i * s.interval_seconds), private.section_end(p_game, s.position)),
    c.checkpoint is not null
  from public.game_sections s
  join public.game_players p on p.game_id = s.game_id and p.user_id = p_user
  cross join lateral generate_series(1, greatest(1,
    ceil(extract(epoch from (private.section_end(p_game, s.position) - s.started_at)) / s.interval_seconds)::integer)) n(i)
  left join public.drink_checkins c on c.game_id = s.game_id and c.user_id = p_user
    and c.section_position = s.position and c.checkpoint = n.i
  where s.game_id = p_game and s.started_at is not null
    and least(s.started_at + make_interval(secs => n.i * s.interval_seconds), private.section_end(p_game, s.position)) > p.joined_at;
$$;

create or replace function public.get_game_state(p_game_id uuid) returns jsonb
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
    v_end := private.section_end(p_game_id, s.position);
    v_break_end := private.break_end(p_game_id, s.position);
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

create or replace function public.can_access_problems(p_game_id uuid, p_difficulty text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (public.is_admin() or (
    exists (select 1 from public.games g join public.game_sections s on s.game_id = g.id
      join public.game_players p on p.game_id = g.id and p.user_id = auth.uid()
      where g.id = p_game_id and g.is_active and s.difficulty = p_difficulty
        and s.started_at <= statement_timestamp()
        and private.section_end(p_game_id, s.position) > statement_timestamp())
    and not exists (select 1 from private.checkpoints(p_game_id, auth.uid()) c
      where not c.satisfied and c.due_at <= statement_timestamp())
  ));
$$;
create or replace function public.start_next_section(p_game_id uuid) returns void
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
    if statement_timestamp() < private.break_end(p_game_id, s.position) then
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
    and private.section_end(p_game_id, position) <= statement_timestamp()) then
    raise exception 'This game has finished.';
  end if;
  insert into public.game_players (game_id, user_id) values (p_game_id, auth.uid()) on conflict do nothing;
end;
$$;

create function public.skip_round(p_game_id uuid, p_section integer) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.game_sections;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if p_section is null or p_section not between 1 and 3 then raise exception 'Expected section is required.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for update;
  if not found then raise exception 'This game is closed.'; end if;
  select * into s from public.game_sections where game_id = p_game_id and started_at is not null order by position desc limit 1;
  if not found or s.position <> p_section or statement_timestamp() >= private.section_end(p_game_id, s.position) then
    raise exception 'This section is no longer running. Refresh the game.';
  end if;
  update public.game_sections set ended_at = statement_timestamp() where game_id = p_game_id and position = s.position;
end;
$$;
create function public.skip_break(p_game_id uuid, p_section integer) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.game_sections;
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  if p_section is null or p_section not between 1 and 3 then raise exception 'Expected section is required.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for update;
  if not found then raise exception 'This game is closed.'; end if;
  select * into s from public.game_sections where game_id = p_game_id and started_at is not null order by position desc limit 1;
  if not found or s.position <> p_section or s.position = 3
    or statement_timestamp() < private.section_end(p_game_id, s.position)
    or statement_timestamp() >= private.break_end(p_game_id, s.position) then
    raise exception 'This break is no longer active. Refresh the game.';
  end if;
  update public.game_sections set break_skipped_at = statement_timestamp() where game_id = p_game_id and position = s.position;
  perform public.start_next_section(p_game_id);
end;
$$;
revoke execute on function private.break_end(uuid, integer) from public, anon, authenticated;
revoke execute on function public.skip_round(uuid, integer) from public, anon, authenticated;
revoke execute on function public.skip_break(uuid, integer) from public, anon, authenticated;
grant execute on function public.skip_round(uuid, integer) to authenticated;
grant execute on function public.skip_break(uuid, integer) to authenticated;
commit;
