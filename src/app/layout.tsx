import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GameProvider } from '@/components/game-provider';
import { Shell } from '@/components/shell';
import './globals.css';
import './readability.css';
import './wheel.css';

export const metadata: Metadata = { title: 'git tipsy — Commit. Sip. Repeat.', description: 'Your hackathon, with a twist. Track drinks, solve coding problems, and follow your game’s leaderboards.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Suspense fallback={<div className="page-loading">Loading the party…</div>}><GameProvider><Shell>{children}</Shell></GameProvider></Suspense></body></html>;
}
