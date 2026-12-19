'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowUpRight, Beer, ChevronDown, Code2, LayoutDashboard, LogOut, Radio, Shield, Terminal, BookOpen, Trophy, Disc3 } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useGame } from './game-provider';
import { GameNotifications } from './game-notifications';

const subscribe = () => () => {};
export function Shell({ children }: { children: ReactNode }) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const pathname = usePathname();
  const router = useRouter();
  const { games, game, selectGame, profile, client, demo, error, notice } = useGame();
  const query = game ? `?game=${game.id}` : '';
  return <div className="app-shell">
    <aside className="sidebar">
      <Link className="brand" href="/"><span className="brand-icon"><Terminal size={23} /></span><span>git<span className="lime">tipsy</span><small>COMMIT. SIP. REPEAT.</small></span></Link>
      <div className="sidebar-label">THE HACKATHON</div>
      <nav aria-label="Main navigation">
        <Link className={pathname === '/' ? 'nav-link active' : 'nav-link'} href={`/${query}`}><LayoutDashboard size={18} /> Overview <span className="nav-dot" /></Link>
        <Link className={pathname === '/me' ? 'nav-link active' : 'nav-link'} href={`/me${query}`}><Beer size={18} /> My dashboard</Link>
        <Link className={pathname === '/problems' ? 'nav-link active' : 'nav-link'} href={`/problems${query}`}><Code2 size={18} /> Problems</Link>
        <Link className={pathname === '/wheel' ? 'nav-link active' : 'nav-link'} href={`/wheel${query}`}><Disc3 size={18} /> Wheel</Link>
        <Link className={pathname === '/scoreboard' ? 'nav-link active' : 'nav-link'} href={`/scoreboard${query}`}><Trophy size={18} /> Scoreboard</Link>
        <Link className={pathname === '/rules' ? 'nav-link active' : 'nav-link'} href={`/rules${query}`}><BookOpen size={18} /> Rules</Link>
        <Link className={pathname === '/games' ? 'nav-link active' : 'nav-link'} href="/games"><Code2 size={18} /> All games <span className="nav-count">{games.length}</span></Link>
        {profile?.is_admin && <Link className={pathname === '/admin' ? 'nav-link active' : 'nav-link'} href={`/admin${query}`}><Shield size={18} /> Admin controls</Link>}
      </nav>
      <div className="sidebar-bottom"><span className="status-dot" />{demo ? 'Preview mode' : 'Connected to the party'}<small>Built for the plot.</small></div>
    </aside>
    <GameNotifications />
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span><strong>{pathname === '/admin' ? 'Admin controls' : pathname === '/me' ? 'My dashboard' : pathname === '/games' ? 'All games' : pathname === '/problems' ? 'Problems' : pathname === '/wheel' ? 'Wheel' : pathname === '/scoreboard' ? 'Scoreboard' : pathname === '/rules' ? 'Rules' : 'Overview'}</strong></div><div className="topbar-actions"><Link className="score-link mono" href={`/scoreboard${query}`}><Radio size={15} /> Live scores</Link>{profile ? <><Link className="user-chip" href={`/me${query}`} aria-label="My dashboard"><span className="avatar mini">{profile.username.slice(0, 2).toUpperCase()}</span>{profile.username}</Link><button className="icon-button" aria-label="Sign out" onClick={async () => { await client?.auth.signOut(); router.push('/'); router.refresh(); }}><LogOut size={17} /></button></> : <Link className="button button-small" href="/login">Join the party <ArrowUpRight size={15} /></Link>}</div></header>
      <main>
        {demo && <div className="preview-banner"><Terminal size={15} /><span>You’re exploring a preview. Connect Supabase to start your own game.</span><Link href="/login">Set up <ArrowUpRight size={13} /></Link></div>}
        <div className="page-topline"><span className="eyebrow"><span className="status-dot" /> {game?.is_active ? 'ACTIVE GAME' : 'GAMES'}</span>{games.length > 0 && <div className="game-select"><Code2 size={15} /><select disabled={!hydrated} aria-label="Select game" value={game?.id ?? ''} onChange={(e) => { selectGame(e.target.value); window.history.replaceState(null, '', `${pathname}?game=${e.target.value}`); }}>{games.map((g) => <option key={g.id} value={g.id}>{g.name}{g.is_active ? '' : ' (ended)'}</option>)}</select><ChevronDown size={14} /></div>}</div>
        {error && <div className="alert error" role="alert">{error}</div>}
        {notice && <div className="alert success" role="status">{notice}</div>}
        {children}
      </main>
      <footer><span><Terminal size={14} /> git tipsy</span><Link href={`/rules${query}`}>Game rules</Link></footer>
    </div>
  </div>;
}
