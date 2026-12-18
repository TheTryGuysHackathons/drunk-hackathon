'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Upload } from 'lucide-react';
import { useGame } from './game-provider';
import { GlowCard } from './ui/glow-card';
import { difficulties } from '@/lib/timer';
import { parseProblemLines } from '@/lib/problems';
import type { Difficulty, Problem } from '@/lib/types';

export function AdminProblems() {
  const { game, client, busy, mutate } = useGame();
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
  return <section className="admin-problems"><div className="section-title"><div><span className="eyebrow lime">CURATE THE CHALLENGE</span><h2>Problem sets</h2></div><span className="pill">PER GAME · NO 25-PROBLEM LIMIT</span></div>{error && <div className="alert error" role="alert">{error}</div>}<GlowCard className="form-card"><h2><Upload size={19} /> Bulk add problems</h2><p className="field-description">Choose a difficulty, then paste one LeetCode URL per line, or use <code>Title | URL</code>. Every valid problem is added together; duplicate links anywhere in this game are skipped.</p><form onSubmit={addBulk}><label>Difficulty<select value={bulkDifficulty} onChange={(e) => setBulkDifficulty(e.target.value as Difficulty)}>{difficulties.map((level) => <option key={level} value={level}>{level}</option>)}</select></label><label>Problems<textarea required rows={7} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Two Sum | https://leetcode.com/problems/two-sum/\nhttps://leetcode.com/problems/valid-parentheses/'} spellCheck={false} /></label><button className="button" disabled={busy || !bulk.trim()}><Upload size={16} />Import {bulk.split(/\r?\n/).filter((line) => line.trim()).length || ''} problems</button></form></GlowCard><div className="problem-editor-tabs" role="group" aria-label="Edit problem difficulty">{difficulties.map((level) => <button className={difficulty === level ? 'selected' : ''} key={level} onClick={() => setDifficulty(level)}>{level}<span>{problems.filter((p) => p.game_id === game.id && p.difficulty === level).length} / 25 target</span></button>)}</div>{loading ? <div className="page-loading">Loading problem sets…</div> : visible.length === 0 ? <div className="empty-state panel"><p>No {difficulty} problems yet. Use the importer above to add them.</p></div> : <div className="problem-edit-list">{visible.map((problem) => <GlowCard key={`${problem.id}:${problem.title}:${problem.url}:${problem.difficulty}`} className="form-card"><form className="problem-edit-form" onSubmit={async (event) => { event.preventDefault(); setError(''); const form = new FormData(event.currentTarget); try { const [parsed] = parseProblemLines(`${String(form.get('title'))} | ${String(form.get('url'))}`); const ok = await mutate('save_problem', { p_game_id: game.id, p_id: problem.id, p_difficulty: String(form.get('difficulty')), p_title: parsed.title, p_url: parsed.url }, 'Problem updated.'); if (ok) await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Invalid problem.'); } }}><label>Problem title<input name="title" required maxLength={160} defaultValue={problem.title} /></label><label>LeetCode URL<input name="url" type="url" required defaultValue={problem.url} /></label><label>Difficulty<select name="difficulty" defaultValue={problem.difficulty}>{difficulties.map((level) => <option key={level} value={level}>{level}</option>)}</select></label><div className="problem-edit-actions"><a href={problem.url} target="_blank" rel="noopener noreferrer" className="text-button lime">Visit <ArrowUpRight size={14} /></a><button className="button secondary" disabled={busy}>Save changes</button></div></form></GlowCard>)}</div>}</section>;
}
