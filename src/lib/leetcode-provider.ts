import { parseAcceptedSubmissions, type AcceptedSubmission } from './leetcode.ts';

const submissionLimit = 20;
const directTimeoutMs = 5000;
const lookupTimeoutMs = 15000;
const maxResponseLength = 200000;
const recentAcceptedQuery = `query RecentAccepted($username: String!, $limit: Int!) {
  recentAcSubmissionList(username: $username, limit: $limit) { id titleSlug timestamp }
}`;

function parseDirectFeed(payload: unknown) {
  if (!payload || typeof payload !== 'object' || 'errors' in payload
    || !('data' in payload) || !payload.data || typeof payload.data !== 'object'
    || !('recentAcSubmissionList' in payload.data)) {
    throw new Error('Unexpected LeetCode response.');
  }
  return parseAcceptedSubmissions({ acSubmission: payload.data.recentAcSubmissionList });
}

async function fetchFeed(
  provider: 'leetcode' | 'alfa',
  url: string,
  options: RequestInit & { signal: AbortSignal },
  parse: (payload: unknown) => AcceptedSubmission[],
) {
  let reason = 'request_failed';
  let upstreamStatus: number | undefined;
  try {
    const response = await fetch(url, { ...options, cache: 'no-store', redirect: 'error' });
    if (!response.ok) {
      reason = 'http_error';
      upstreamStatus = response.status;
      throw new Error('Submission feed unavailable.');
    }
    reason = 'invalid_response';
    const body = await response.text();
    if (body.length > maxResponseLength) throw new Error('Submission feed too large.');
    return parse(JSON.parse(body));
  } catch {
    console.warn('LeetCode verification lookup failed', {
      provider, reason: options.signal.aborted ? 'timeout' : reason, upstreamStatus,
    });
    return null;
  }
}

export async function fetchAcceptedSubmissions(username: string) {
  const deadline = AbortSignal.timeout(lookupTimeoutMs);
  const direct = await fetchFeed('leetcode', 'https://leetcode.com/graphql/', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: recentAcceptedQuery, variables: { username, limit: submissionLimit } }),
    signal: AbortSignal.any([deadline, AbortSignal.timeout(directTimeoutMs)]),
  }, parseDirectFeed);
  if (direct !== null || deadline.aborted) return direct;

  return fetchFeed('alfa', `https://alfa-leetcode-api.onrender.com/${encodeURIComponent(username)}/acSubmission?limit=${submissionLimit}`, {
    headers: { Accept: 'application/json' },
    signal: deadline,
  }, parseAcceptedSubmissions);
}
