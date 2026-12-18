import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { matchingSubmission, parseAcceptedSubmissions, validLeetcodeUsername, type VerificationWindow } from '@/lib/leetcode';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.headers.get('sec-fetch-site') === 'cross-site') return reply({ message: 'Please verify from the game page.' }, 403);
  if (!request.headers.get('content-type')?.includes('application/json')) return reply({ message: 'Invalid request.' }, 400);
  let body: { gameId?: string; problemId?: string };
  try { body = await request.json(); } catch { return reply({ message: 'Invalid request.' }, 400); }
  if (!body || !uuid.test(body.gameId ?? '') || !uuid.test(body.problemId ?? '')) return reply({ message: 'Invalid game or problem.' }, 400);
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return reply({ message: 'Please sign in first.' }, 401);
  const service = createServiceClient();
  if (!service) return reply({ message: 'Automatic verification is unavailable. Ask an admin to verify your solution.' }, 503);
  const { data, error } = await supabase.rpc('prepare_problem_verification', { p_game_id: body.gameId, p_problem_id: body.problemId });
  if (error) return reply({ message: error.message }, error.message.includes('15 seconds') ? 429 : 403);
  if (data?.already_solved) return reply({ status: 'verified', message: 'Already verified. Your score is unchanged.' });
  const context = data as VerificationWindow & { username: string };
  if (!validLeetcodeUsername(context.username)) return reply({ message: 'Ask an admin to confirm your LeetCode account.' }, 403);
  let match;
  try {
    const response = await fetch(`https://alfa-leetcode-api.onrender.com/${encodeURIComponent(context.username)}/acSubmission?limit=20`, {
      cache: 'no-store', signal: AbortSignal.timeout(15000), redirect: 'error', headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Submission feed unavailable.');
    const payload = await response.text();
    if (payload.length > 200000) throw new Error('Submission feed too large.');
    match = matchingSubmission(parseAcceptedSubmissions(JSON.parse(payload)), context);
  } catch {
    return reply({ status: 'unavailable', message: 'LeetCode verification is unavailable. Try again shortly or ask an admin.' }, 503);
  }
  if (!match) return reply({ status: 'not_verified', message: 'No accepted submission from this section was found in your recent history. Try again shortly or ask an admin.' });
  const { data: awarded, error: awardError } = await service.rpc('award_leetcode_solve', {
    p_game_id: body.gameId, p_user_id: user.id, p_problem_id: body.problemId,
    p_username: context.username, p_problem_slug: context.slug, p_submission_id: match.id, p_submitted_at: match.submittedAt,
  });
  if (awardError) return reply({ message: 'The game state changed. Refresh, clear any drink checkpoints, and try again. An admin can also verify your solution.' }, 409);
  return reply({ status: 'verified', message: awarded ? 'Solution verified. One problem added to your score.' : 'Already verified. Your score is unchanged.' });
}
