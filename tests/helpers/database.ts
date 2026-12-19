import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const migrations = ['001_initial.sql', '002_sections_and_problems.sql', '003_schema_hardening.sql', '004_leetcode_verification.sql', '005_admin_round_skips.sql', '006_punishment_wheel.sql'];
export async function migrationSql(name: string) {
  return readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
}
export async function databaseThrough(count = migrations.length) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      -- Supabase projects can start with permissive default grants.
      -- Migrations must explicitly remove them, not rely on a pristine ACL.
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant execute on functions to anon, authenticated;
    `);
    for (const name of migrations.slice(0, count)) await db.exec(await migrationSql(name));
    return db;
  } catch (error) { await db.close(); throw error; }
}
