import Link from 'next/link';
export default function NotFound() { return <div className="empty-state panel"><h1>404 — Wrong party.</h1><p>Let’s get you back to your people.</p><Link className="button" href="/">Back to overview</Link></div>; }
