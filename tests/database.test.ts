import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('database enforces game isolation, score permissions, and manual admin roles', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/001_initial.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/002_sections_and_problems.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/003_schema_hardening.sql', import.meta.url), 'utf8'));
    const alice = '11111111-1111-4111-8111-111111111111';
    const bob = '22222222-2222-4222-8222-222222222222';
    await db.query(`insert into auth.users values ($1, '{"username":"alice","is_admin":true}'), ($2, '{"username":"bob"}')`, [alice, bob]);
    assert.equal((await db.query<{ is_admin: boolean }>('select "is_admin" from public.profiles where id = $1', [alice])).rows[0].is_admin, false);
    await assert.rejects(db.query(`insert into auth.users values ('33333333-3333-4333-8333-333333333333', '{"username":"ALICE"}')`), /duplicate key/);
    await db.query('select set_config(\'request.jwt.claim.sub\', $1, false)', [alice]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query("select public.create_game('Nope')"), /Administrator access/);
    await assert.rejects(db.query('update public.profiles set "is_admin" = true'), /permission denied/);
    await db.exec('reset role');
    await db.query('update public.profiles set "is_admin" = true where id = $1', [alice]);
    await db.exec('set role authenticated');
    const game1 = (await db.query<{ id: string }>("select public.create_game('Game one') as id")).rows[0].id;
    const game2 = (await db.query<{ id: string }>("select public.create_game('Game two') as id")).rows[0].id;
    await db.query('select public.join_game($1)', [game1]);
    await db.query('select public.join_game($1)', [game2]);
    await db.query('select public.increment_drinks($1)', [game1]);
    assert.equal((await db.query<{ drinks: number }>('select drinks from public.game_players where game_id = $1', [game2])).rows[0].drinks, 0);
    await db.query('select set_config(\'request.jwt.claim.sub\', $1, false)', [bob]);
    await db.query('select public.join_game($1)', [game1]);
    await db.query('select public.join_game($1)', [game1]);
    await db.query('select public.increment_drinks($1)', [game1]);
    await assert.rejects(db.query('update public.game_players set drinks = 100'), /permission denied/);
    await assert.rejects(db.query("select public.adjust_score($1, $2, 'problems', 1)", [game1, bob]), /Administrator access/);
    await assert.rejects(db.query('select public.increment_drinks($1)', [game2]), /Join the game/);
    await db.query('select set_config(\'request.jwt.claim.sub\', $1, false)', [alice]);
    await db.query("select public.adjust_score($1, $2, 'problems', 1)", [game1, bob]);
    await db.query("select public.adjust_score($1, $2, 'drinks', -1)", [game1, bob]);
    await db.query("select public.adjust_score($1, $2, 'drinks', -1)", [game1, bob]);
    const score = (await db.query<{ drinks: number; problems: number }>('select drinks, problems from public.game_players where game_id = $1 and user_id = $2', [game1, bob])).rows[0];
    assert.deepEqual(score, { drinks: 0, problems: 1 });
    await assert.rejects(db.query("select public.adjust_score($1, $2, 'problems', 100)", [game1, bob]), /Adjustment/);
    await db.query('select public.set_game_active($1, false)', [game1]);
    await assert.rejects(db.query('select public.increment_drinks($1)', [game1]), /has ended/);
    await assert.rejects(db.query('select public.join_game($1)', [game1]), /not accepting/);
    await db.query("select public.adjust_score($1, $2, 'problems', 1)", [game1, bob]);
    await db.exec('reset role; set role anon');
    assert.equal((await db.query('select * from public.game_players where game_id = $1', [game1])).rows.length, 2);
    await assert.rejects(db.query('select public.join_game($1)', [game2]), /permission denied/);
  } finally { await db.close(); }
});
