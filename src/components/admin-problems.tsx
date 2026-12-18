'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Upload } from 'lucide-react';
import { useGame } from './game-provider';
import { GlowCard } from './ui/glow-card';
import { difficulties } from '@/lib/timer';
import { parseProblemLines } from '@/lib/problems';
import type { Difficulty, Problem } from '@/lib/types';

export function AdminProblems() {
  const { game, client, busy, mutate, players } = useGame();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [bulk, setBulk] = useState('');
  const [bulkDifficulty, setBulkDifficulty] = useState<Difficulty>('easy');
  const load = useCallback(async () => {
    if (!client || !game) return;
    setLoading(true);
    const { data, error } = await client.from('game_problems').select('*').eq('game_id', game.id).order('created_at');
    if (error) setError(error.message);
    else setProblems((data ?? []) as Problem[]);
    setLoading(false);
  }, [client, game]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  if (!game) return null;
  const visible = problems.filter((p) => p.game_id === game.id && p.difficulty === difficulty);
  async function addBulk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    try {
      const rows = parseProblemLines(bulk);
      const ok = await mutate('bulk_add_problems', { p_game_id: game!.id, p_difficulty: bulkDifficulty, p_problems: rows }, 'Problem import completed. Existing duplicate links were skipped.');
      if (ok) { setBulk(''); setDifficulty(bulkDifficulty); await load(); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not parse those problems.'); }
  }
  return <section className="admin-problems" id="problem-settings">
    <div className="section-title"><h2>Problem sets</h2><span className="pill">{problems.filter((p) => p.game_id === game.id).length} problems</span></div>
    {error && <div className="alert error" role="alert">{error}</div>}
    <GlowCard className="form-card"><h2><Upload size={19} /> Add problems</h2>
      <p className="field-description">Choose a difficulty. Paste one URL per line, or <code>Title | URL</code>. Uploads use the same format; duplicates are skipped.</p>
      <form onSubmit={addBulk}>
        <div className="import-options"><label>Difficulty<select value={bulkDifficulty} onChange={(e) => setBulkDifficulty(e.target.value as Difficulty)}>{difficulties.map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
          <label>Upload a .txt or .tsv file<input type="file" accept=".txt,.tsv,text/plain,text/tab-separated-values" onChange={async (event) => {
            const input = event.currentTarget; const file = input.files?.[0]; if (!file) return;
            setError('');
            try { if (file.size > 1000000) throw new Error('Choose a file smaller than 1 MB.'); const content = await file.text(); parseProblemLines(content); setBulk(content); }
            catch (e) { setError(e instanceof Error ? e.message : 'Could not read that file.'); }
            finally { input.value = ''; }
          }} /></label></div>
        <label>Problems<textarea required rows={5} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Two Sum | https://leetcode.com/problems/two-sum/\nhttps://leetcode.com/problems/valid-parentheses/'} spellCheck={false} /></label>
        <button className="button" disabled={busy || !bulk.trim()}><Upload size={16} />Import {bulk.split(/\r?\n/).filter((line) => line.trim()).length || ''} problems</button>
      </form>
    </GlowCard>
    <div className="problem-editor-tabs" role="group" aria-label="Edit problem difficulty">{difficulties.map((level) => <button className={difficulty === level ? 'selected' : ''} key={level} onClick={() => setDifficulty(level)}>{level}<span>{problems.filter((p) => p.game_id === game.id && p.difficulty === level).length} problems</span></button>)}</div>
    {loading ? <div className="page-loading">Loading problems…</div> : visible.length === 0 ? <div className="empty-state panel"><p>No {difficulty} problems yet.</p></div> : <div className="problem-edit-list">{visible.map((problem) =>
      <details key={`${problem.id}:${problem.title}:${problem.url}:${problem.difficulty}`} className="panel problem-editor-row"><summary>{problem.title}<span>Edit</span></summary>
        <form className="problem-edit-form" onSubmit={async (event) => {
          event.preventDefault(); setError(''); const form = new FormData(event.currentTarget);
          try { const [parsed] = parseProblemLines(`${String(form.get('title'))} | ${String(form.get('url'))}`); const ok = await mutate('save_problem', { p_game_id: game.id, p_id: problem.id, p_difficulty: String(form.get('difficulty')), p_title: parsed.title, p_url: parsed.url }, 'Problem updated.'); if (ok) await load(); }
          catch (e) { setError(e instanceof Error ? e.message : 'Invalid problem.'); }
        }}>
          <label>Title<input name="title" required maxLength={160} defaultValue={problem.title} /></label><label>LeetCode URL<input name="url" type="url" required defaultValue={problem.url} /></label>
          <label>Difficulty<select name="difficulty" defaultValue={problem.difficulty}>{difficulties.map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
          <div className="problem-edit-actions"><a href={problem.url} target="_blank" rel="noopener noreferrer" className="text-button lime">Visit <ArrowUpRight size={14} /></a><button className="button secondary" disabled={busy}>Save changes</button></div>
        </form>
        <form className="manual-solve-form" onSubmit={async (event) => {
          event.preventDefault(); const userId = String(new FormData(event.currentTarget).get('user_id'));
          await mutate('award_manual_solve', { p_game_id: game.id, p_user_id: userId, p_problem_id: problem.id }, 'Solve recorded. Existing credit is never counted twice.');
        }}><label>Manual credit<select name="user_id" required defaultValue=""><option value="" disabled>Choose a player</option>{players.map((player) => <option key={player.user_id} value={player.user_id}>{player.profiles.username}</option>)}</select></label><button className="button secondary" disabled={busy}>Award solved credit</button><p>Use for an accepted solution that automatic verification cannot find.</p></form>
      </details>)}</div>}
  </section>;
}
