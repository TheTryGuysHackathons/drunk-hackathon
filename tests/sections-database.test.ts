import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { GameState } from '../src/lib/types.ts';

test('section clocks, drink debt, problem RLS and admin settings work together', async () => {
  const db = new PGlite();
  const admin = '11111111-1111-4111-8111-111111111111';
  const bob = '22222222-2222-4222-8222-222222222222';
  const late = '33333333-3333-4333-8333-333333333333';
  async function as(id: string) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role authenticated');
  }
  async function state(game: string) { return (await db.query<{ s: GameState }>('select public.get_game_state($1) as s', [game])).rows[0].s; }
  async function timeTravel(game: string, section: number, seconds: number) {
    await db.exec('reset role');
    await db.query("update public.game_sections set started_at = statement_timestamp() - make_interval(secs => $3) where game_id = $1 and position = $2", [game, section, seconds]);
    // Keep original players present before the simulated section start.
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 day' where game_id = $1 and user_id <> $2", [game, late]);
    await as(bob);
  }
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;`);
    for (const file of ['001_initial.sql', '002_sections_and_problems.sql', '003_schema_hardening.sql']) await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    for (const [id, username] of [[admin, 'admin'], [bob, 'bob'], [late, 'late']]) await db.query('insert into auth.users values ($1, $2)', [id, { username }]);
    await db.query('update public.profiles set "is_admin" = true where id = $1', [admin]);
    await as(admin);
    const game = (await db.query<{ id: string }>("select public.create_game('Clock test') as id")).rows[0].id;
    const other = (await db.query<{ id: string }>("select public.create_game('Other game') as id")).rows[0].id;
    const initial = await state(game);
    assert.equal(initial.phase, 'waiting');
    assert.deepEqual(initial.sections.map((s) => [s.duration_seconds, s.interval_seconds]), [[7200, 1800], [7200, 3600], [3600, 3600]]);
    await db.query('select public.update_game_settings($1, $2)', [game, { easy_seconds: 7200, easy_interval_seconds: 1800, medium_seconds: 7200, medium_interval_seconds: 3600, hard_seconds: 3600, hard_interval_seconds: 3600, break_seconds: 900 }]);
    const problemRows = (level: string) => Array.from({ length: 30 }, (_, i) => ({ title: `${level} Problem ${i}`, url: `https://leetcode.com/problems/${level}-problem-${i}/` }));
    const bulk = problemRows('easy');
    for (const level of ['easy', 'medium', 'hard']) await db.query('select public.bulk_add_problems($1, $2, $3)', [game, level, problemRows(level)]);
    assert.equal((await db.query<{ n: number }>("select public.bulk_add_problems($1, 'easy', $2) as n", [game, bulk])).rows[0].n, 0);
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 90);
    await assert.rejects(db.query("select public.bulk_add_problems($1, 'easy', $2)", [game, [{ title: 'Unsafe', url: 'javascript:alert(1)' }]]), /check constraint|LeetCode/);
    const first = (await db.query<{ id: string }>("select id from public.game_problems where difficulty = 'hard' limit 1")).rows[0].id;
    await db.query("select public.save_problem($1, 'hard', 'Edited problem', 'https://leetcode.com/problems/edited-problem/', $2)", [game, first]);
    await as(bob);
    await db.query('select public.join_game($1)', [game]);
    await db.query('select public.join_game($1)', [other]);
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 0);
    await assert.rejects(db.query('select public.start_next_section($1)', [game]), /Administrator/);
    await assert.rejects(db.query("select public.bulk_add_problems($1, 'easy', $2)", [game, bulk]), /Administrator/);
    await as(admin);
    await db.query('select public.start_next_section($1)', [game]);
    await assert.rejects(db.query('select public.start_next_section($1)', [game]), /Wait until/);
    await assert.rejects(db.query('select public.update_game_settings($1, $2)', [game, {}]), /locked after/);
    await as(bob);
    assert.equal((await state(game)).phase, 'running');
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 30);
    assert.equal((await db.query("select * from public.game_problems where difficulty = 'medium'")).rows.length, 0);
    await db.query('select public.increment_drinks($1)', [game]); // Early drink cannot prepay.
    assert.equal((await state(game)).section_remaining, 4);
    await timeTravel(game, 1, 1801);
    assert.equal((await state(game)).drinks_due, 1);
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 0);
    await assert.rejects(db.query('select * from public.drink_checkins'), /permission denied/);
    await db.query('select public.increment_drinks($1)', [other]);
    assert.equal((await state(game)).drinks_due, 1);
    await db.query('select public.increment_drinks($1)', [game]);
    assert.equal((await state(game)).drinks_due, 0);
    assert.equal((await state(game)).section_remaining, 3);
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 30);
    await timeTravel(game, 1, 7201);
    assert.equal((await state(game)).phase, 'break');
    assert.equal((await state(game)).drinks_due, 3); // Boundary counts once, not twice.
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 0);
    await as(admin);
    await assert.rejects(db.query('select public.start_next_section($1)', [game]), /Wait until/);
    await timeTravel(game, 1, 8101);
    assert.equal((await state(game)).phase, 'awaiting_start');
    await as(admin);
    await db.query('select public.start_next_section($1)', [game]);
    await as(bob);
    assert.equal((await state(game)).difficulty, 'medium');
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 0); // Old debt persists.
    for (let i = 0; i < 3; i++) await db.query('select public.increment_drinks($1)', [game]);
    assert.equal((await db.query("select * from public.game_problems where difficulty = 'easy'")).rows.length, 0);
    assert.equal((await db.query("select * from public.game_problems where difficulty = 'medium'")).rows.length, 30);
    await timeTravel(game, 2, 8101);
    await as(admin); await db.query('select public.start_next_section($1)', [game]);
    await as(bob);
    for (let i = 0; i < 2; i++) await db.query('select public.increment_drinks($1)', [game]);
    assert.equal((await db.query("select * from public.game_problems where difficulty = 'medium'")).rows.length, 0);
    assert.equal((await db.query("select * from public.game_problems where difficulty = 'hard'")).rows.length, 30);
    await as(late); await db.query('select public.join_game($1)', [game]);
    assert.equal((await state(game)).drinks_due, 0);
    await timeTravel(game, 3, 3601);
    assert.equal((await state(game)).phase, 'finished');
    assert.equal((await state(game)).drinks_due, 1);
    await db.query('select public.increment_drinks($1)', [game]);
    assert.equal((await state(game)).drinks_due, 0);
    assert.equal((await db.query('select * from public.game_problems')).rows.length, 0);
    await as(admin);
    await assert.rejects(db.query('select public.start_next_section($1)', [game]), /final section/);
  } finally { await db.close(); }
});
