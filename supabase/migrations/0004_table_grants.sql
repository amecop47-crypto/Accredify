-- 0004_table_grants.sql
-- Ensure authenticated role has table/schema privileges required by PostgREST + RLS

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.templates,
  public.courses,
  public.course_inputs,
  public.course_outcomes,
  public.co_po_mapping,
  public.documents,
  public.lecture_inputs,
  public.lab_inputs,
  public.user_settings
TO authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated, service_role;
