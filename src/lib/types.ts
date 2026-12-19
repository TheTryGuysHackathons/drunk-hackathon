export type Profile = { id: string; username: string; is_admin: boolean; leetcode_username?: string | null; leetcode_verified?: boolean };
export type Game = { id: string; name: string; description: string; is_active: boolean; created_at: string; break_seconds?: number };
export type Player = { game_id: string; user_id: string; drinks: number; problems: number; joined_at: string; profiles: Profile };
export type ScoreField = 'drinks' | 'problems';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type GameSection = { game_id: string; position: number; difficulty: Difficulty; duration_seconds: number; interval_seconds: number; started_at: string | null };
export type Checkpoint = { section_position: number; checkpoint: number; due_at: string; satisfied: boolean };
export type GamePhase = 'waiting' | 'running' | 'break' | 'awaiting_start' | 'finished' | 'closed';
export type GameState = {
  game_id: string; server_now: string; phase: GamePhase; section: number; difficulty: Difficulty; break_seconds: number;
  section_started_at: string | null; section_end_at: string | null; break_end_at: string | null;
  next_checkpoint_at: string | null; drinks_due: number; section_remaining: number; section_total: number;
  wheel_available?: boolean;
  sections: GameSection[]; checkpoints: Checkpoint[];
};
export type Problem = { id: string; game_id: string; difficulty: Difficulty; title: string; url: string; created_at: string };
export type WheelEntry = { id: string; label: string };
export type WheelAssignment = WheelEntry & Pick<Checkpoint, 'section_position' | 'checkpoint'>;
export type GameWheel = { entries: WheelEntry[]; pending: WheelAssignment | null };
