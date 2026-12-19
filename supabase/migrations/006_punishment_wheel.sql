-- Apply after 005. A wheel challenge satisfies a checkpoint without adding a drink.
begin;

alter table public.drink_checkins
  add column method text not null default 'drink' check (method in ('drink', 'wheel'));

create table private.wheel_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  position bigint generated always as identity,
  label text not null check (char_length(label) between 1 and 160 and label !~ '[[:cntrl:]]')
);
create unique index wheel_entries_unique_label on private.wheel_entries (game_id, lower(label));
create index wheel_entries_order on private.wheel_entries (game_id, position);

create table private.wheel_assignments (
  game_id uuid not null,
  user_id uuid not null,
  section_position integer not null,
  checkpoint integer not null check (checkpoint > 0),
  entry_id uuid not null,
  label text not null,
  primary key (game_id, user_id, section_position, checkpoint),
  foreign key (game_id, user_id) references public.game_players(game_id, user_id) on delete cascade,
  foreign key (game_id, section_position) references public.game_sections(game_id, position) on delete cascade
);

create function private.oldest_due_checkpoint(p_game_id uuid, p_user_id uuid)
returns table (section_position integer, checkpoint integer)
language sql stable set search_path = '' as $$
  select c.section_position, c.checkpoint
  from private.checkpoints(p_game_id, p_user_id) c
  where not c.satisfied and c.due_at <= statement_timestamp()
  order by c.due_at, c.section_position, c.checkpoint limit 1;
$$;

create function private.require_checkpoint(p_game_id uuid, p_section integer, p_checkpoint integer)
returns void language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from private.oldest_due_checkpoint(p_game_id, auth.uid()) c
    where c.section_position = p_section and c.checkpoint = p_checkpoint
  ) then
    raise exception 'This checkpoint is no longer due. Refresh the game.';
  end if;
end;
$$;

create function private.lock_checkpoint_player(p_game_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for share;
  if not found then raise exception 'This game has ended.'; end if;
  perform 1 from public.game_players where game_id = p_game_id and user_id = auth.uid() for update;
  if not found then raise exception 'Join the game before clearing a checkpoint.'; end if;
end;
$$;

create function private.lock_wheel_admin(p_game_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required.'; end if;
  perform 1 from public.games where id = p_game_id and is_active for update;
  if not found then raise exception 'This game has ended.'; end if;
end;
$$;

create function private.wheel_entries_json(p_game_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label) order by position), '[]'::jsonb)
  from private.wheel_entries where game_id = p_game_id;
$$;

create function private.pending_wheel_assignment(p_game_id uuid, p_user_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('section_position', a.section_position, 'checkpoint', a.checkpoint,
    'id', a.entry_id, 'label', a.label)
  from private.oldest_due_checkpoint(p_game_id, p_user_id) c
  join private.wheel_assignments a
    on a.game_id = p_game_id and a.user_id = p_user_id
    and a.section_position = c.section_position and a.checkpoint = c.checkpoint;
$$;

create function public.get_game_wheel(p_game_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (public.is_admin() or exists (
    select 1 from public.game_players where game_id = p_game_id and user_id = auth.uid()
  )) then raise exception 'Join the game to view its wheel.'; end if;
  return jsonb_build_object('entries', private.wheel_entries_json(p_game_id),
    'pending', private.pending_wheel_assignment(p_game_id, auth.uid()));
end;
$$;

create function public.bulk_add_wheel_entries(p_game_id uuid, p_labels text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform private.lock_wheel_admin(p_game_id);
  insert into private.wheel_entries (game_id, label)
  select p_game_id, btrim(label, E' \t\r\n') from unnest(p_labels) with ordinality as entries(label, ordering)
  where btrim(label, E' \t\r\n') <> '' order by ordering
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.update_wheel_entry(p_game_id uuid, p_entry_id uuid, p_label text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_wheel_admin(p_game_id);
  update private.wheel_entries set label = btrim(p_label, E' \t\r\n')
    where game_id = p_game_id and id = p_entry_id;
  if not found then raise exception 'Wheel entry not found.'; end if;
exception when unique_violation then
  raise exception 'That entry is already on the wheel.';
end;
$$;

create function public.delete_wheel_entry(p_game_id uuid, p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_wheel_admin(p_game_id);
  delete from private.wheel_entries where game_id = p_game_id and id = p_entry_id;
end;
$$;

create function public.spin_checkpoint_wheel(p_game_id uuid, p_section integer, p_checkpoint integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pending jsonb; v_entries jsonb; v_winner jsonb;
begin
  perform private.lock_checkpoint_player(p_game_id);
  perform private.require_checkpoint(p_game_id, p_section, p_checkpoint);
  v_pending := private.pending_wheel_assignment(p_game_id, auth.uid());
  if v_pending is not null then
    return jsonb_build_object('assignment', v_pending, 'entries', null);
  end if;
  v_entries := private.wheel_entries_json(p_game_id);
  if jsonb_array_length(v_entries) = 0 then raise exception 'The host hasn’t added wheel entries yet.'; end if;
  v_winner := v_entries -> (floor(random() * jsonb_array_length(v_entries))::integer);
  insert into private.wheel_assignments (game_id, user_id, section_position, checkpoint, entry_id, label)
    values (p_game_id, auth.uid(), p_section, p_checkpoint, (v_winner ->> 'id')::uuid, v_winner ->> 'label');
  return jsonb_build_object('assignment',
    v_winner || jsonb_build_object('section_position', p_section, 'checkpoint', p_checkpoint),
    'entries', v_entries);
end;
$$;

create function public.complete_wheel_checkpoint(p_game_id uuid, p_section integer, p_checkpoint integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_checkpoint_player(p_game_id);
  if exists (select 1 from public.drink_checkins
    where game_id = p_game_id and user_id = auth.uid()
    and section_position = p_section and checkpoint = p_checkpoint and method = 'wheel'
  ) then return; end if;
  perform private.require_checkpoint(p_game_id, p_section, p_checkpoint);
  if not exists (select 1 from private.wheel_assignments
    where game_id = p_game_id and user_id = auth.uid()
    and section_position = p_section and checkpoint = p_checkpoint
  ) then raise exception 'Spin the checkpoint wheel first.'; end if;
  insert into public.drink_checkins (game_id, user_id, section_position, checkpoint, method)
    values (p_game_id, auth.uid(), p_section, p_checkpoint, 'wheel');
end;
$$;

-- The checkpoint buttons provide the expected checkpoint. Early drink logging still uses the existing RPC.
create function public.log_checkpoint_drink(p_game_id uuid, p_section integer, p_checkpoint integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_checkpoint_player(p_game_id);
  perform private.require_checkpoint(p_game_id, p_section, p_checkpoint);
  insert into public.drink_checkins (game_id, user_id, section_position, checkpoint)
    values (p_game_id, auth.uid(), p_section, p_checkpoint);
  update public.game_players set drinks = drinks + 1 where game_id = p_game_id and user_id = auth.uid();
end;
$$;

revoke all on table private.wheel_entries, private.wheel_assignments from public, anon, authenticated;
revoke execute on function private.oldest_due_checkpoint(uuid, uuid), private.require_checkpoint(uuid, integer, integer),
  private.lock_checkpoint_player(uuid), private.lock_wheel_admin(uuid), private.wheel_entries_json(uuid),
  private.pending_wheel_assignment(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.get_game_wheel(uuid), public.bulk_add_wheel_entries(uuid, text[]),
  public.update_wheel_entry(uuid, uuid, text), public.delete_wheel_entry(uuid, uuid),
  public.spin_checkpoint_wheel(uuid, integer, integer), public.complete_wheel_checkpoint(uuid, integer, integer),
  public.log_checkpoint_drink(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.get_game_wheel(uuid), public.bulk_add_wheel_entries(uuid, text[]),
  public.update_wheel_entry(uuid, uuid, text), public.delete_wheel_entry(uuid, uuid),
  public.spin_checkpoint_wheel(uuid, integer, integer), public.complete_wheel_checkpoint(uuid, integer, integer),
  public.log_checkpoint_drink(uuid, integer, integer) to authenticated;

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
    'wheel_available', g.is_active and auth.uid() is not null and exists (
      select 1 from public.game_players where game_id = p_game_id and user_id = auth.uid()
    ) and (exists (select 1 from private.wheel_entries where game_id = p_game_id)
      or (v_due > 0 and private.pending_wheel_assignment(p_game_id, auth.uid()) is not null)),
    'drinks_due', v_due, 'section_remaining', v_remaining, 'section_total', v_total,
    'sections', (select jsonb_agg(to_jsonb(t) order by t.position) from public.game_sections t where game_id = p_game_id),
    'checkpoints', coalesce((select jsonb_agg(to_jsonb(c) order by c.due_at, c.section_position, c.checkpoint) from private.checkpoints(p_game_id, auth.uid()) c), '[]'::jsonb)
  );
end;
$$;

commit;
