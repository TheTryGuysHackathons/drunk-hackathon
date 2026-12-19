import type { Checkpoint, GameState } from './types';

export function oldestDueCheckpoint(state: GameState | null, now: number) {
  return state?.checkpoints.find((checkpoint) => !checkpoint.satisfied && Date.parse(checkpoint.due_at) <= now);
}

export function checkpointArgs(gameId: string, checkpoint: Pick<Checkpoint, 'section_position' | 'checkpoint'>) {
  return { p_game_id: gameId, p_section: checkpoint.section_position, p_checkpoint: checkpoint.checkpoint };
}

export function parseWheelEntries(text: string) {
  const entries = new Map<string, string>();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const label = line.trim();
    if (!label) continue;
    if ([...label].length > 160 || /\p{Cc}/u.test(label)) {
      throw new Error(`Line ${index + 1} must be plain text and at most 160 characters.`);
    }
    const normalized = label.toLowerCase();
    if (!entries.has(normalized)) entries.set(normalized, label);
  }
  if (!entries.size) throw new Error('Enter at least one wheel entry.');
  return [...entries.values()];
}

export function wheelRotation(current: number, index: number, length: number) {
  const center = (index + 0.5) * 360 / length;
  const distance = (360 - center - current % 360 + 360) % 360;
  return current + 5 * 360 + distance;
}
