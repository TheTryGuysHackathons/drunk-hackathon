'use client';

import Link from 'next/link';
import { useGame } from '@/components/game-provider';
import { defaultTimings, difficulties } from '@/lib/timer';

export default function RulesPage() {
  const { game, state } = useGame();
  const query = game ? `?game=${game.id}` : '';
  return <div className="rules-page"><h1 className="page-heading">Game rules</h1><p className="page-description">How to play{game ? ` · ${game.name}` : ''}</p>
    <section className="panel rules-section"><h2>Get started</h2><ol><li>Create an account with your display name and LeetCode username.</li><li><Link href={`/${query}`}>Join a game</Link> and ask an admin to confirm your LeetCode handle.</li><li>Wait for the host to start the round. Only its difficulty is available.</li><li>Solve and submit on LeetCode, then use <strong>Verify solution</strong> in the <Link href={`/problems${query}`}>problem room</Link>.</li><li>Log drinks on <Link href={`/me${query}`}>your dashboard</Link>. Follow the in-person rules.</li></ol></section>
    <section className="panel rules-section"><h2>Three rounds</h2><div className="table-scroll"><table><thead><tr><th>Round</th><th>Duration</th><th>Drink interval</th></tr></thead><tbody>{difficulties.map((difficulty, i) => {
      const section = state?.sections.find((s) => s.difficulty === difficulty);
      return <tr key={difficulty}><td className="capitalize">{i + 1}. {difficulty}</td><td>{(section?.duration_seconds ?? defaultTimings[`${difficulty}_seconds`]) / 60} minutes</td><td>{(section?.interval_seconds ?? defaultTimings[`${difficulty}_interval_seconds`]) / 60} minutes</td></tr>;
    })}</tbody></table></div><p>Breaks last {(state?.break_seconds ?? defaultTimings.break_seconds) / 60} minutes. When a break ends, an admin must start the next round. Previous difficulties stay locked.</p></section>
    <section className="panel rules-section"><h2>Checkpoints</h2><ul><li>Checkpoints are due at each interval and at round end. If they coincide, that is one checkpoint.</li><li>Clear a due checkpoint by logging a drink or choosing Spin instead when your host has set up the wheel. Mark the assigned challenge Completed to clear the checkpoint.</li><li>Casual spins on the Wheel tab have no effect on checkpoints or scores.</li><li>Early drinks add to your total but do not clear future checkpoints. Missed checkpoints carry into later rounds.</li><li>Your dashboard shows completed, due, and remaining checkpoints. Ask an admin to correct a mistaken total.</li></ul></section>
    <section className="panel rules-section"><h2>Scoring</h2><ul><li>An accepted LeetCode submission must match the assigned problem and be submitted after you joined, during its active round.</li><li>Verify during that round after clearing any due checkpoints. Each problem earns credit once per player per game.</li><li>Verification checks recent public accepted submissions. If it cannot verify a solve, ask an admin; this is not a wrong-answer verdict.</li><li>Admins can correct scores. Live standings appear on the <Link href={`/scoreboard${query}`}>scoreboard</Link>.</li></ul></section>
    <section className="panel rules-section"><h2>Host controls</h2><ul><li>Admins set timers and upload/edit problems in Game settings before the start. Timer settings lock once easy begins.</li><li><strong>Skip round</strong> ends the round early and starts the break. Only elapsed interval checkpoints and the round-ending checkpoint remain due.</li><li><strong>Skip break &amp; start next round</strong> starts the next difficulty immediately. Skipping the final round ends the game.</li><li>Previously opened LeetCode tabs cannot be revoked by this app. The group enforces the rules in person.</li></ul></section>
  </div>;
}
