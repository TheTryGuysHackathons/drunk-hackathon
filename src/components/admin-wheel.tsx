'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Disc3, Upload } from 'lucide-react';
import { useGame } from './game-provider';
import { GlowCard } from './ui/glow-card';
import { parseWheelEntries } from '@/lib/wheel';
import type { GameWheel, WheelEntry } from '@/lib/types';

export function AdminWheel({ gameId, editable }: { gameId: string; editable: boolean }) {
  const { client, busy, mutate } = useGame();
  const [entries, setEntries] = useState<WheelEntry[] | null>(null);
  const [bulk, setBulk] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!client) return;
    const request = client.rpc('get_game_wheel', { p_game_id: gameId });
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (signal?.aborted) return;
    if (error) setError(error.message);
    else setEntries((data as GameWheel).entries);
  }, [client, gameId]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void load(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  async function addEntries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      const labels = parseWheelEntries(bulk);
      if (await mutate('bulk_add_wheel_entries', { p_game_id: gameId, p_labels: labels }, 'Wheel import completed. Duplicate entries were skipped.')) {
        setBulk('');
        await load();
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not add wheel entries.');
    }
  }

  async function editEntry(event: FormEvent<HTMLFormElement>, entry: WheelEntry) {
    event.preventDefault();
    setError('');
    const label = String(new FormData(event.currentTarget).get('label') ?? '');
    try {
      const [value] = parseWheelEntries(label);
      if (await mutate('update_wheel_entry', { p_game_id: gameId, p_entry_id: entry.id, p_label: value }, 'Wheel entry updated.')) await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update the entry.');
    }
  }

  return <section className="admin-problems" aria-labelledby="admin-wheel-heading">
    <div className="section-title"><h2 id="admin-wheel-heading">Punishment wheel</h2>
      {entries && <span className="pill">{entries.length} entries</span>}
    </div>
    {error && <div className="alert error" role="alert">{error}</div>}
    {editable && <GlowCard className="form-card">
      <h2><Disc3 size={19} /> Add wheel entries</h2>
      <p className="field-description">Add one optional, alcohol-free challenge per line. Duplicates are skipped.</p>
      <form onSubmit={addEntries}>
        <label>Upload wheel entries<input type="file" accept=".txt,.tsv,text/plain,text/tab-separated-values" onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          setError('');
          try {
            if (file.size > 1000000) throw new Error('Choose a file smaller than 1 MB.');
            setBulk(parseWheelEntries(await file.text()).join('\n'));
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Could not read that file.');
          } finally {
            input.value = '';
          }
        }} /></label>
        <label>Wheel entries<textarea required rows={4} value={bulk} onChange={(event) => setBulk(event.target.value)} placeholder="Tell a joke" /></label>
        <button className="button" disabled={busy || !bulk.trim()}><Upload size={16} />Import wheel entries</button>
      </form>
    </GlowCard>}
    {entries === null ? !error && <div className="page-loading">Loading wheel entries…</div>
      : entries.length === 0 ? <div className="empty-state panel"><p>No wheel entries yet.</p></div>
      : <div className="problem-edit-list wheel-editor">
        {entries.map((entry) => <details className="panel problem-editor-row" key={entry.id + ':' + entry.label}>
          <summary>{entry.label}{editable && <span>Edit</span>}</summary>
          {editable && <form className="wheel-entry-form" onSubmit={(event) => void editEntry(event, entry)}>
            <label>Challenge<input name="label" defaultValue={entry.label} required maxLength={160} /></label>
            <button className="button secondary" disabled={busy}>Save changes</button>
            <button className="button secondary" type="button" disabled={busy} onClick={async () => {
              setError('');
              if (await mutate('delete_wheel_entry', { p_game_id: gameId, p_entry_id: entry.id }, 'Wheel entry removed.')) await load();
            }}>Remove</button>
          </form>}
        </details>)}
      </div>}
  </section>;
}
