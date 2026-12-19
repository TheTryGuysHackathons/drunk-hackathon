export type AcceptedSubmission = { id: string; slug: string; submittedAt: string };
export type VerificationWindow = { slug: string; section_start: string; section_end: string; checked_at: string };

export function validLeetcodeUsername(value: string) {
  return /^[a-zA-Z0-9_-]{1,40}$/.test(value);
}

export function parseAcceptedSubmissions(payload: unknown): AcceptedSubmission[] {
  if (!payload || typeof payload !== 'object' || !('acSubmission' in payload) || !Array.isArray(payload.acSubmission)) {
    throw new Error('Unexpected submission feed.');
  }
  if (payload.acSubmission.length > 100) throw new Error('Unexpected submission feed size.');
  return payload.acSubmission.map((value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('Invalid submission.');
    const row = value as Record<string, unknown>;
    const id = typeof row.id === 'string' || Number.isSafeInteger(row.id) ? String(row.id) : '';
    const slug = row.titleSlug;
    const timestamp = typeof row.timestamp === 'string' && /^[0-9]+$/.test(row.timestamp)
      ? Number(row.timestamp) : row.timestamp;
    // This is specifically the accepted-only feed. Reject contradictory verdicts.
    if (row.statusDisplay !== undefined && row.statusDisplay !== 'Accepted') throw new Error('Unexpected submission verdict.');
    if (!/^[0-9]{1,30}$/.test(id) || typeof slug !== 'string' || !/^[a-zA-Z0-9-]+$/.test(slug)
      || typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp)
      || timestamp < 1 || timestamp > 4102444800) throw new Error('Invalid submission fields.');
    return { id, slug: slug.toLowerCase(), submittedAt: new Date(timestamp * 1000).toISOString() };
  });
}

export function matchingSubmission(submissions: AcceptedSubmission[], window: VerificationWindow) {
  const start = Date.parse(window.section_start);
  const end = Date.parse(window.section_end);
  const checked = Date.parse(window.checked_at);
  if (![start, end, checked].every(Number.isFinite) || start >= end) return null;
  return submissions.find((row) => row.slug === window.slug && Date.parse(row.submittedAt) >= start
    && Date.parse(row.submittedAt) < end && Date.parse(row.submittedAt) <= checked) ?? null;
}
