import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { matchingSubmission, validLeetcodeUsername, type VerificationWindow } from '@/lib/leetcode';
import { fetchAcceptedSubmissions } from '@/lib/leetcode-provider';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  const scoringNotConfigured = () => reply({
    status: 'unavailable', code: 'scoring_not_configured',
    message: 'Automatic scoring needs host setup. Ask an admin to verify your solution.',
  }, 503);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return reply({ message: 'Please verify from the game page.' }, 403);
  if (!request.headers.get('content-type')?.includes('application/json')) return reply({ message: 'Invalid request.' }, 400);
  let body: { gameId?: string; problemId?: string };
  try { body = await request.json(); } catch { return reply({ message: 'Invalid request.' }, 400); }
  if (!body || !uuid.test(body.gameId ?? '') || !uuid.test(body.problemId ?? '')) return reply({ message: 'Invalid game or problem.' }, 400);
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return reply({ message: 'Please sign in first.' }, 401);
  const service = createServiceClient();
  if (!service) {
    console.warn('LeetCode verification scoring failed', { stage: 'configuration', reason: 'missing_service_configuration' });
    return scoringNotConfigured();
  }
  const { data, error } = await supabase.rpc('prepare_problem_verification', { p_game_id: body.gameId, p_problem_id: body.problemId });
  if (error) return reply({ message: error.message }, error.message.includes('15 seconds') ? 429 : 403);
  if (data?.already_solved) return reply({ status: 'verified', message: 'Already verified. Your score is unchanged.' });
  const context = data as VerificationWindow & { username: string };
  if (!validLeetcodeUsername(context.username)) return reply({ message: 'Ask an admin to confirm your LeetCode account.' }, 403);
  const submissions = await fetchAcceptedSubmissions(context.username);
  if (submissions === null) {
    return reply({
      status: 'unavailable', code: 'provider_unavailable',
      message: 'LeetCode verification is unavailable. Try again shortly or ask an admin.',
    }, 503);
  }
  const match = matchingSubmission(submissions, context);
  if (!match) return reply({ status: 'not_verified', message: 'No accepted submission from this section was found in your recent history. Try again shortly or ask an admin.' });
  const { data: awarded, error: awardError, status: awardStatus } = await service.rpc('award_leetcode_solve', {
    p_game_id: body.gameId, p_user_id: user.id, p_problem_id: body.problemId,
    p_username: context.username, p_problem_slug: context.slug, p_submission_id: match.id, p_submitted_at: match.submittedAt,
  });
  if (awardError) {
    if (awardError.code === 'P0001') {
      return reply({ message: 'The game state changed. Refresh, clear any drink checkpoints, and try again. An admin can also verify your solution.' }, 409);
    }
    if (awardStatus === 401 || awardStatus === 403 || ['42501', 'PGRST202', '42883'].includes(awardError.code)) {
      console.warn('LeetCode verification scoring failed', { stage: 'award', reason: 'scoring_configuration_rejected', status: awardStatus });
      return scoringNotConfigured();
    }
    console.warn('LeetCode verification scoring failed', { stage: 'award', reason: 'database_error', status: awardStatus });
    return reply({
      status: 'unavailable', code: 'scoring_unavailable',
      message: 'Automatic scoring is temporarily unavailable. Try again shortly or ask an admin.',
    }, 503);
  }
  return reply({ status: 'verified', message: awarded ? 'Solution verified. One problem added to your score.' : 'Already verified. Your score is unchanged.' });
}
