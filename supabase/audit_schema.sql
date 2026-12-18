-- Read-only: run in Supabase's SQL editor to inspect the deployed schema.
-- No rows are inserted, changed, or deleted. Expected results are in AGENTS/schema-review.md.

-- Each row is a complete constraint, including both columns of composite FKs.
select c.conrelid::regclass as table_name, c.conname,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_namespace n on n.oid = c.connamespace
where n.nspname = 'public' and c.conrelid in (
  select t.oid from pg_class t join pg_namespace ns on ns.oid = t.relnamespace
  where ns.nspname = 'public' and t.relname in ('profiles', 'games', 'game_players', 'game_sections', 'drink_checkins', 'game_problems', 'problem_solves')
)
order by c.conrelid::regclass::text, c.conname;

select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in ('profiles', 'games', 'game_players', 'game_sections', 'drink_checkins', 'game_problems', 'problem_solves')
order by tablename, indexname;

select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('profiles', 'games', 'game_players', 'game_sections', 'drink_checkins', 'game_problems', 'problem_solves');

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public'
  and tablename in ('profiles', 'games', 'game_players', 'game_sections', 'drink_checkins', 'game_problems', 'problem_solves')
order by tablename, policyname;

-- Role/table and role/column checks catch grants even when no data exists.
select r.role_name,
  a.attname as admin_column,
  has_table_privilege(r.role_name, 'public.profiles', 'INSERT') as can_insert_profiles,
  has_table_privilege(r.role_name, 'public.profiles', 'UPDATE') as can_update_profiles,
  has_column_privilege(r.role_name, 'public.profiles', a.attname::text, 'INSERT') as can_insert_admin,
  has_column_privilege(r.role_name, 'public.profiles', a.attname::text, 'UPDATE') as can_update_admin,
  has_table_privilege(r.role_name, 'public.game_players', 'UPDATE') as can_update_scores,
  has_table_privilege(r.role_name, 'public.drink_checkins', 'INSERT') as can_insert_checkins
from (values ('anon'), ('authenticated')) r(role_name)
cross join pg_attribute a
where a.attrelid = 'public.profiles'::regclass and a.attname in ('isAdmin', 'is_admin') and not a.attisdropped;

select r.role_name, p.oid::regprocedure as function_name,
  p.prosecdef as security_definer, p.proconfig as function_settings,
  has_function_privilege(r.role_name, p.oid, 'EXECUTE') as can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
cross join (values ('anon'), ('authenticated')) r(role_name)
where n.nspname in ('public', 'private') and p.proname in (
  'handle_new_user', 'is_admin', 'join_game', 'increment_drinks', 'adjust_score',
  'create_game', 'set_game_active', 'get_game_state', 'can_access_problems',
  'update_game_settings', 'start_next_section', 'save_problem', 'bulk_add_problems',
  'checkpoints', 'canonical_problem_url', 'normalize_problem_url', 'section_end', 'break_end',
  'set_leetcode_username', 'confirm_leetcode_username', 'prepare_problem_verification', 'award_leetcode_solve', 'award_manual_solve', 'skip_round', 'skip_break'
)
order by p.oid::regprocedure::text, r.role_name;
