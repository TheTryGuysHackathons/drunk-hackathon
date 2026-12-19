import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseThrough } from './helpers/database.ts';
import { parseWheelEntries, wheelRotation } from '../src/lib/wheel.ts';
import type { GameState, GameWheel, WheelAssignment, WheelEntry } from '../src/lib/types.ts';

test('wheel import trims and deduplicates entries, and the pointer lands on the selected slice', () => {
  assert.deepEqual(parseWheelEntries('  Tell a joke\r\n\nTELL A JOKE\n Draw a tree '), ['Tell a joke', 'Draw a tree']);
  assert.equal(parseWheelEntries(Array.from({ length: 120 }, (_, i) => 'Challenge ' + i).join('\n')).length, 120);
  assert.throws(() => parseWheelEntries('  \n'), /at least one/);
  assert.throws(() => parseWheelEntries('x'.repeat(161)), /160 characters/);
  for (const size of [1, 2, 3, 120]) {
    let current = 0;
    for (let index = 0; index < size; index++) {
      const rotation = wheelRotation(current, index, size);
      const offset = (rotation + (index + 0.5) * 360 / size) % 360;
      assert(Math.min(offset, 360 - offset) < 1e-8);
      assert(rotation >= current + 1800);
      current = rotation;
    }
  }
});

test('checkpoint assignments are scoped, persistent, and share the drink ledger without adding drinks', async () => {
  const db = await databaseThrough();
  const host = '11111111-1111-4111-8111-111111111111';
  const player = '22222222-2222-4222-8222-222222222222';
  const friend = '33333333-3333-4333-8333-333333333333';
  const as = async (id: string) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role authenticated');
  };
  const state = async (id: string) =>
    (await db.query<{ value: GameState }>('select public.get_game_state($1) as value', [id])).rows[0].value;
  const wheel = async (id: string) =>
    (await db.query<{ value: GameWheel }>('select public.get_game_wheel($1) as value', [id])).rows[0].value;
  const spin = async (id: string, checkpoint: number) =>
    (await db.query<{ value: { entries: WheelEntry[] | null; assignment: WheelAssignment } }>(
      'select public.spin_checkpoint_wheel($1, 1, $2) as value', [id, checkpoint],
    )).rows[0].value;
  const complete = 'select public.complete_wheel_checkpoint($1, 1, $2)';
  const drink = 'select public.log_checkpoint_drink($1, 1, $2)';
  try {
    for (const [id, username] of [[host, 'host'], [player, 'player'], [friend, 'friend']]) {
      await db.query('insert into auth.users values ($1, $2)', [id, { username, leetcode_username: username }]);
    }
    await db.query('update public.profiles set is_admin = true where id = $1', [host]);
    await as(host);
    const game = (await db.query<{ id: string }>("select public.create_game('Wheel game') as id")).rows[0].id;
    const other = (await db.query<{ id: string }>("select public.create_game('Other game') as id")).rows[0].id;
    assert.deepEqual(await wheel(game), { entries: [], pending: null });
    assert.equal((await db.query<{ count: number }>('select public.bulk_add_wheel_entries($1, $2) as count',
      [game, [' Tell a joke ', 'tell a joke', '']])).rows[0].count, 1);
    const [entry] = (await wheel(game)).entries;
    assert.equal(entry.label, 'Tell a joke');
    await assert.rejects(db.query('select public.bulk_add_wheel_entries($1, $2)', [game, ['x'.repeat(161)]]), /check constraint/);

    await as(player);
    await assert.rejects(wheel(game), /Join the game/);
    await db.query('select public.join_game($1)', [game]);
    await assert.rejects(wheel(other), /Join the game/);
    await assert.rejects(db.query('select public.bulk_add_wheel_entries($1, $2)', [game, ['Add an entry']]), /Administrator/);
    await assert.rejects(db.query("select public.update_wheel_entry($1, $2, 'Unauthorized')", [game, entry.id]), /Administrator/);
    await assert.rejects(db.query('select public.delete_wheel_entry($1, $2)', [game, entry.id]), /Administrator/);
    await assert.rejects(db.query('select * from private.wheel_assignments'), /permission denied/);
    await assert.rejects(spin(game, 1), /no longer due/);
    await as(friend);
    await db.query('select public.join_game($1)', [game]);
    await as(host);
    await db.query('select public.start_next_section($1)', [game]);
    await db.exec('reset role');
    await db.query("update public.game_sections set started_at = statement_timestamp() - interval '95 minutes' where game_id = $1 and position = 1", [game]);
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 day' where game_id = $1", [game]);

    await as(player);
    assert.equal((await state(game)).drinks_due, 3);
    await assert.rejects(spin(game, 2), /no longer due/);
    await assert.rejects(db.query(complete, [game, 1]), /Spin the checkpoint wheel first/);
    const draw = await spin(game, 1);
    assert.deepEqual(draw.entries, [entry]);
    assert.deepEqual(draw.assignment, { ...entry, section_position: 1, checkpoint: 1 });
    assert.equal((await state(game)).drinks_due, 3);
    await as(friend);
    assert.equal((await wheel(game)).pending, null);
    await assert.rejects(db.query(complete, [game, 1]), /Spin the checkpoint wheel first/);

    await as(host);
    await db.query("select public.update_wheel_entry($1, $2, 'Draw a tree')", [game, entry.id]);
    await db.query('select public.delete_wheel_entry($1, $2)', [game, entry.id]);
    await as(player);
    assert.deepEqual(await wheel(game), { entries: [], pending: draw.assignment });
    assert.equal((await state(game)).wheel_available, true);
    assert.deepEqual(await spin(game, 1), { entries: null, assignment: draw.assignment });
    assert.equal((await db.query<{ allowed: boolean }>("select public.can_access_problems($1, 'easy') as allowed", [game])).rows[0].allowed, false);

    const firstRace = await Promise.allSettled([db.query(complete, [game, 1]), db.query(drink, [game, 1])]);
    assert.deepEqual(firstRace.map(({ status }) => status), ['fulfilled', 'rejected']);
    await db.query(complete, [game, 1]);
    assert.equal((await state(game)).drinks_due, 2);
    assert.equal((await state(game)).wheel_available, false);
    await assert.rejects(spin(game, 2), /hasn’t added/);

    await as(host);
    await db.query('select public.bulk_add_wheel_entries($1, $2)', [game, ['Name a favorite snack']]);
    await as(player);
    await spin(game, 2);
    const secondRace = await Promise.allSettled([db.query(drink, [game, 2]), db.query(complete, [game, 2])]);
    assert.deepEqual(secondRace.map(({ status }) => status), ['fulfilled', 'rejected']);
    assert.equal((await state(game)).drinks_due, 1);
    await spin(game, 3);
    await db.query(complete, [game, 3]);
    assert.equal((await state(game)).drinks_due, 0);
    assert.equal((await db.query<{ allowed: boolean }>("select public.can_access_problems($1, 'easy') as allowed", [game])).rows[0].allowed, true);

    await db.exec('reset role');
    const ledger = await db.query<{ method: string }>('select method from public.drink_checkins where game_id = $1 and user_id = $2 order by checkpoint', [game, player]);
    assert.deepEqual(ledger.rows.map(({ method }) => method), ['wheel', 'drink', 'wheel']);
    const stats = await db.query<{ drinks: number }>('select drinks from public.game_players where game_id = $1 and user_id = $2', [game, player]);
    assert.equal(stats.rows[0].drinks, 1);
  } finally {
    await db.close();
  }
});
