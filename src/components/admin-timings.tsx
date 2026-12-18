'use client';

import { useGame } from './game-provider';
import { GlowCard } from './ui/glow-card';
import { TimerBoard } from './timer-board';
import { defaultTimings, difficulties } from '@/lib/timer';

export function timingSettings(form: FormData) {
  return Object.fromEntries(Object.keys(defaultTimings).map((key) => [key, Number(form.get(key)) * 60]));
}

export function TimingFields({ values = defaultTimings }: { values?: Record<string, number> }) {
  return <fieldset className="timing-fields"><legend>Section timers <span>All times in minutes</span></legend><div className="timing-grid">{difficulties.map((difficulty) => <div key={difficulty} className="timing-section"><strong>{difficulty}</strong><label>Section length<input name={`${difficulty}_seconds`} type="number" min={1} max={1440} step={1} required defaultValue={values[`${difficulty}_seconds`] / 60} /></label><label>Drink interval<input name={`${difficulty}_interval_seconds`} type="number" min={1} max={1440} step={1} required defaultValue={values[`${difficulty}_interval_seconds`] / 60} /></label></div>)}</div><label className="break-field">Break between sections<input name="break_seconds" type="number" min={0} max={120} step={1} required defaultValue={values.break_seconds / 60} /></label><p>One drink at each interval and at section end. When they coincide, it counts once. Settings lock when easy starts.</p></fieldset>;
}

export function AdminTimings() {
  const { game, state, busy, mutate } = useGame();
  if (!game || !state) return null;
  const editable = state.sections.every((s) => !s.started_at);
  const values: Record<string, number> = { break_seconds: state.break_seconds };
  for (const section of state.sections) { values[`${section.difficulty}_seconds`] = section.duration_seconds; values[`${section.difficulty}_interval_seconds`] = section.interval_seconds; }
  return <div className="admin-timing-block"><TimerBoard />{editable && <GlowCard className="form-card"><h2>Before the first round</h2><form key={`${game.id}:${JSON.stringify(values)}`} onSubmit={async (event) => { event.preventDefault(); const settings = timingSettings(new FormData(event.currentTarget)); await mutate('update_game_settings', { p_game_id: game.id, p_settings: settings }, 'Game timer settings saved.'); }}><TimingFields values={values} /><button className="button" disabled={busy}>Save timer settings</button></form></GlowCard>}</div>;
}
