import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseThrough } from './helpers/database.ts';

test('trusted verification awards once, preserves manual corrections, and cannot be forged by players', async () => {
  const db = await databaseThrough();
  const host = '11111111-1111-4111-8111-111111111111';
  const user = '22222222-2222-4222-8222-222222222222';
  const as = async (id: string) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]); await db.exec('set role authenticated'); };
  try {
    await assert.rejects(db.query("insert into auth.users values ($1, '{\"username\":\"missing_handle\"}')", [host]), /LeetCode username is required/);
    await db.query('insert into auth.users values ($1, $2), ($3, $4)', [host, { username: 'host', leetcode_username: 'host_lc' }, user, { username: 'player', leetcode_username: 'player_lc', leetcode_verified: true, is_admin: true }]);
    assert.equal((await db.query<{ leetcode_verified: boolean }>('select leetcode_verified from public.profiles where id = $1', [user])).rows[0].leetcode_verified, false);
    await db.query('update public.profiles set is_admin = true where id = $1', [host]);
    await as(host);
    const game = (await db.query<{ id: string }>("select public.create_game('Verification game') as id")).rows[0].id;
    await db.query("select public.save_problem($1, 'easy', 'Two Sum', 'https://leetcode.com/problems/two-sum/')", [game]);
    const problem = (await db.query<{ id: string }>('select id from public.game_problems where game_id = $1', [game])).rows[0].id;
    await as(user); await db.query('select public.join_game($1)', [game]);
    await assert.rejects(db.query("select public.confirm_leetcode_username($1, 'player_lc')", [user]), /Administrator/);
    await assert.rejects(db.query('select public.prepare_problem_verification($1, $2)', [game, problem]), /confirm it/);
    await as(host); await db.query("select public.confirm_leetcode_username($1, 'player_lc')", [user]); await db.query('select public.start_next_section($1)', [game]);
    await db.exec('reset role');
    await db.query("update public.game_sections set started_at = statement_timestamp() - interval '5 minutes' where game_id = $1 and position = 1", [game]);
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 hour' where game_id = $1", [game]);
    const submitted = (await db.query<{ at: string }>("select (statement_timestamp() - interval '1 minute')::text as at")).rows[0].at;
    await as(user);
    const prepared = (await db.query<{ result: { username: string; slug: string } }>('select public.prepare_problem_verification($1, $2) as result', [game, problem])).rows[0].result;
    assert.equal(prepared.username, 'player_lc'); assert.equal(prepared.slug, 'two-sum');
    await assert.rejects(db.query('select public.prepare_problem_verification($1, $2)', [game, problem]), /15 seconds/);
    const args = [game, user, problem, 'player_lc', 'two-sum', '123456', submitted];
    const awardSql = 'select public.award_leetcode_solve($1, $2, $3, $4, $5, $6, $7) as awarded';
    await assert.rejects(db.query(awardSql, args), /permission denied/);
    await assert.rejects(db.query("update public.profiles set leetcode_verified = true where id = $1", [user]), /permission denied/);
    await db.exec('reset role; set role service_role');
    assert.equal((await db.query<{ awarded: boolean }>(awardSql, args)).rows[0].awarded, true);
    assert.equal((await db.query<{ awarded: boolean }>(awardSql, args)).rows[0].awarded, false);
    await as(user);
    assert.equal((await db.query<{ problems: number }>('select problems from public.game_players where game_id = $1 and user_id = $2', [game, user])).rows[0].problems, 1);
    assert.equal((await db.query('select * from public.problem_solves')).rows.length, 1);
    await as(host); await db.query("select public.adjust_score($1, $2, 'problems', -1)", [game, user]);
    await db.exec('reset role; set role service_role');
    assert.equal((await db.query<{ awarded: boolean }>(awardSql, args)).rows[0].awarded, false);
    await as(user);
    assert.equal((await db.query<{ problems: number }>('select problems from public.game_players where game_id = $1 and user_id = $2', [game, user])).rows[0].problems, 0);
    await db.query("select public.set_leetcode_username('new_handle')");
    assert.equal((await db.query<{ leetcode_verified: boolean }>('select leetcode_verified from public.profiles where id = $1', [user])).rows[0].leetcode_verified, false);
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query('select * from public.problem_solves'), /permission denied/);
  } finally { await db.close(); }
});

test('skipping a round starts its break and skips only future intervals, with explicit admin break skip', async () => {
  const db = await databaseThrough();
  const host = '11111111-1111-4111-8111-111111111111';
  try {
    await db.query("insert into auth.users values ($1, '{\"username\":\"host\",\"leetcode_username\":\"host_lc\"}')", [host]);
    await db.query('update public.profiles set is_admin = true where id = $1', [host]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [host]);
    await db.exec('set role authenticated');
    const game = (await db.query<{ id: string }>("select public.create_game('Skip game') as id")).rows[0].id;
    await db.query('select public.join_game($1)', [game]); await db.query('select public.start_next_section($1)', [game]);
    await db.exec('reset role');
    await db.query("update public.game_sections set started_at = statement_timestamp() - interval '35 minutes' where game_id = $1 and position = 1", [game]);
    await db.query("update public.game_players set joined_at = statement_timestamp() - interval '1 day' where game_id = $1", [game]);
    await db.exec('set role authenticated');
    await db.query('select public.skip_round($1, 1)', [game]);
    const state = (await db.query<{ s: { phase: string; drinks_due: number; section_total: number; section_started_at: string; section_end_at: string } }>('select public.get_game_state($1) as s', [game])).rows[0].s;
    assert.equal(state.phase, 'break'); assert.equal(state.section_total, 2); assert.equal(state.drinks_due, 2);
    await assert.rejects(db.query('select public.start_next_section($1)', [game]), /Wait until/);
    await assert.rejects(db.query('select public.skip_round($1, 1)', [game]), /no longer running/);
    await db.query('select public.skip_break($1, 1)', [game]);
    const medium = (await db.query<{ s: { phase: string; difficulty: string; drinks_due: number } }>('select public.get_game_state($1) as s', [game])).rows[0].s;
    assert.equal(medium.phase, 'running'); assert.equal(medium.difficulty, 'medium'); assert.equal(medium.drinks_due, 2);
    await assert.rejects(db.query('select public.skip_break($1, 1)', [game]), /no longer active/);
    await assert.rejects(db.query('select public.skip_round($1, 1)', [game]), /no longer running/);
  } finally { await db.close(); }
});
