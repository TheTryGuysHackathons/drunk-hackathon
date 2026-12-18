import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { databaseThrough, migrationSql } from './helpers/database.ts';

const owner = '11111111-1111-4111-8111-111111111111';
const player = '22222222-2222-4222-8222-222222222222';

test('reviewed schema enforces roles, unique canonical links, constraints, and deletion behavior', async () => {
  const db = await databaseThrough();
  const as = async (id: string) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role authenticated');
  };
  try {
    const tables = ['profiles', 'games', 'game_players', 'game_sections', 'drink_checkins', 'game_problems'];
    for (const table of tables) assert.equal((await db.query(`select * from public.${table}`)).rows.length, 0);
    const fks = await db.query<{ conname: string; keys: number; targets: number; confdeltype: string }>(`
      select conname, cardinality(conkey) as keys, cardinality(confkey) as targets, confdeltype
      from pg_constraint where conrelid = 'public.drink_checkins'::regclass and contype = 'f'`);
    assert.equal(fks.rows.length, 2);
    for (const fk of fks.rows) { assert.equal(fk.keys, 2); assert.equal(fk.targets, 2); assert.equal(fk.confdeltype, 'c'); }
    assert.equal((await db.query("select * from pg_indexes where schemaname = 'public' and indexname = 'game_players_user_id_idx'")).rows.length, 1);
    const rls = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where oid in ('public.profiles'::regclass, 'public.games'::regclass, 'public.game_players'::regclass, 'public.game_sections'::regclass, 'public.drink_checkins'::regclass, 'public.game_problems'::regclass)");
    assert.equal(rls.rows.length, 6);
    assert(rls.rows.every((row) => row.relrowsecurity));
    for (const role of ['anon', 'authenticated']) {
      const grants = (await db.query<{ insert_admin: boolean; update_admin: boolean; update_profiles: boolean }>(`
        select has_column_privilege($1, 'public.profiles', 'is_admin', 'INSERT') as insert_admin,
          has_column_privilege($1, 'public.profiles', 'is_admin', 'UPDATE') as update_admin,
          has_table_privilege($1, 'public.profiles', 'UPDATE') as update_profiles`, [role])).rows[0];
      assert.deepEqual(grants, { insert_admin: false, update_admin: false, update_profiles: false });
    }
    await db.query('insert into auth.users values ($1, $2), ($3, $4)', [owner, { username: 'owner', leetcode_username: 'owner_lc', isAdmin: true, is_admin: true }, player, { username: 'player', leetcode_username: 'player_lc', is_admin: true }]);
    assert((await db.query<{ is_admin: boolean }>('select is_admin from public.profiles')).rows.every((row) => !row.is_admin));
    await db.query('update public.profiles set is_admin = true where id = $1', [owner]);
    await as(owner);
    assert.equal((await db.query<{ admin: boolean }>('select public.is_admin() as admin')).rows[0].admin, true);
    const game = (await db.query<{ id: string }>("select public.create_game('Review game') as id")).rows[0].id;
    const other = (await db.query<{ id: string }>("select public.create_game('Other game') as id")).rows[0].id;
    await db.query("select public.save_problem($1, 'easy', 'Two Sum', 'https://www.leetcode.com/problems/Two-Sum?envId=x')", [game]);
    const first = (await db.query<{ id: string; url: string }>('select id, url from public.game_problems where game_id = $1', [game])).rows[0];
    assert.equal(first.url, 'https://leetcode.com/problems/two-sum/');
    const duplicate = await db.query<{ n: number }>("select public.bulk_add_problems($1, 'medium', $2) as n", [game, [{ title: 'Same', url: 'https://leetcode.com/problems/two-sum/#description' }]]);
    assert.equal(duplicate.rows[0].n, 0);
    assert.equal((await db.query('select * from public.game_problems where game_id = $1', [game])).rows.length, 1);
    await assert.rejects(db.query("select public.save_problem($1, 'hard', 'Duplicate', 'https://leetcode.com/problems/two-sum/')", [game]), /duplicate key/);
    await db.query("select public.save_problem($1, 'medium', 'Two Sum', 'https://leetcode.com/problems/two-sum/', $2)", [game, first.id]);
    await db.query("select public.save_problem($1, 'easy', 'Two Sum', 'https://leetcode.com/problems/two-sum/')", [other]);
    await assert.rejects(db.query("select public.save_problem($1, 'expert', 'Bad difficulty', 'https://leetcode.com/problems/other/')", [game]), /foreign key/);
    await db.query('select public.join_game($1)', [game]);
    await db.query('select public.start_next_section($1)', [game]);
    await db.exec('reset role');
    for (const checkpoint of [0, -5]) await assert.rejects(db.query('insert into public.drink_checkins(game_id, user_id, section_position, checkpoint) values ($1, $2, 1, $3)', [game, owner, checkpoint]), /checkpoint_positive/);
    await assert.rejects(db.query('insert into public.drink_checkins(game_id, user_id, section_position, checkpoint) values ($1, $2, 4, 1)', [game, owner]), /foreign key/);
    await as(player);
    assert.equal((await db.query<{ admin: boolean }>('select public.is_admin() as admin')).rows[0].admin, false);
    await assert.rejects(db.query('update public.profiles set is_admin = true where id = $1', [player]), /permission denied/);
    await assert.rejects(db.query('insert into public.profiles(id, username, is_admin) values ($1, $2, true)', [player, 'promoted']), /permission denied/);
    await db.query('select public.join_game($1)', [game]);
    await db.query('select public.increment_drinks($1)', [game]);
    await db.exec('reset role');
    assert.equal((await db.query('select * from public.drink_checkins')).rows.length, 0); // An early drink is not a checkpoint.
    assert.equal((await db.query<{ drinks: number }>('select drinks from public.game_players where game_id = $1 and user_id = $2', [game, player])).rows[0].drinks, 1);
    await db.query("update public.game_sections set started_at = statement_timestamp() - interval '31 minutes' where game_id = $1 and position = 1", [game]);
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 day' where game_id = $1", [game]);
    await as(player); await db.query('select public.increment_drinks($1)', [game]);
    await as(owner); await db.query('select public.increment_drinks($1)', [game]);
    await db.exec('reset role');
    assert.equal((await db.query('select * from public.drink_checkins')).rows.length, 2);
    await db.query('delete from auth.users where id = $1', [owner]);
    assert.equal((await db.query('select * from public.game_players where user_id = $1', [owner])).rows.length, 0);
    assert.equal((await db.query('select * from public.drink_checkins where user_id = $1', [owner])).rows.length, 0);
    const creators = await db.query<{ created_by: string | null }>('select created_by from public.games');
    assert.equal(creators.rows.length, 2);
    assert(creators.rows.every((row) => row.created_by === null));
    await db.query('delete from public.games where id = $1', [game]);
    for (const table of ['game_sections', 'game_players', 'drink_checkins', 'game_problems']) assert.equal((await db.query(`select * from public.${table} where game_id = $1`, [game])).rows.length, 0);
    assert.equal((await db.query('select * from public.game_problems where game_id = $1', [other])).rows.length, 1);
    // Also validate that the read-only deployed-schema inspection script runs.
    await db.exec(await readFile(new URL('../supabase/audit_schema.sql', import.meta.url), 'utf8'));
  } finally { await db.close(); }
});

test('migration 003 refuses conflicting existing problems and rolls back without data loss', async () => {
  const db = await databaseThrough(2);
  try {
    await db.query("insert into auth.users values ($1, '{\"username\":\"owner\",\"leetcode_username\":\"owner_lc\"}')", [owner]);
    await db.query('update public.profiles set "isAdmin" = true where id = $1', [owner]);
    await db.exec(await readFile(new URL('../supabase/audit_schema.sql', import.meta.url), 'utf8'));
    const game = (await db.query<{ id: string }>("insert into public.games(name) values ('Existing game') returning id")).rows[0].id;
    // Backfill only exists for games present when 002 ran; fixture inserts need sections.
    await db.query("insert into public.game_sections values ($1, 1, 'easy', 7200, 1800, null), ($1, 2, 'medium', 7200, 3600, null), ($1, 3, 'hard', 3600, 3600, null)", [game]);
    await db.query("insert into public.game_problems(game_id, difficulty, title, url) values ($1, 'easy', 'One', 'https://leetcode.com/problems/two-sum/'), ($1, 'medium', 'Two', 'https://www.leetcode.com/problems/Two-Sum?foo=bar')", [game]);
    await assert.rejects(db.exec(await migrationSql('003_schema_hardening.sql')), /Duplicate problem URLs/);
    await db.exec('rollback');
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 2);
    assert.equal((await db.query('select "isAdmin" from public.profiles')).rows.length, 1);
    await db.query("delete from public.game_problems where difficulty = 'easy'");
    await db.exec(await migrationSql('003_schema_hardening.sql'));
    assert.equal((await db.query<{ url: string }>('select url from public.game_problems')).rows[0].url, 'https://leetcode.com/problems/two-sum/');
    assert.equal((await db.query<{ is_admin: boolean }>('select is_admin from public.profiles')).rows[0].is_admin, true);
  } finally { await db.close(); }
});

test('an interval longer than its section still produces the required final checkpoint', async () => {
  const db = await databaseThrough();
  try {
    await db.query("insert into auth.users values ($1, '{\"username\":\"owner\",\"leetcode_username\":\"owner_lc\"}')", [owner]);
    await db.query('update public.profiles set is_admin = true where id = $1', [owner]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    await db.exec('set role authenticated');
    const game = (await db.query<{ id: string }>("select public.create_game('Short section', '', '{\"easy_seconds\":60,\"easy_interval_seconds\":120,\"break_seconds\":0}') as id")).rows[0].id;
    await db.query('select public.join_game($1)', [game]);
    await db.query('select public.start_next_section($1)', [game]);
    const before = (await db.query<{ s: { checkpoints: { due_at: string }[]; section_end_at: string } }>('select public.get_game_state($1) as s', [game])).rows[0].s;
    assert.equal(before.checkpoints.length, 1);
    assert.equal(before.checkpoints[0].due_at, before.section_end_at);
    await db.exec('reset role');
    await db.query("update public.game_sections set started_at = statement_timestamp() - interval '61 seconds' where game_id = $1 and position = 1", [game]);
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 hour' where game_id = $1", [game]);
    await db.exec('set role authenticated');
    const after = (await db.query<{ s: { drinks_due: number; phase: string } }>('select public.get_game_state($1) as s', [game])).rows[0].s;
    assert.equal(after.phase, 'awaiting_start');
    assert.equal(after.drinks_due, 1);
  } finally { await db.close(); }
});
