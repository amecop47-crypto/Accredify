-- 0003_storage_buckets.sql
-- Private storage buckets and user-scoped RLS policies ({user_id}/{course_id}/...)

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'uploads',
    'uploads',
    false,
    52428800,
    ARRAY[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain'
    ]
  ),
  (
    'templates',
    'templates',
    false,
    52428800,
    ARRAY[
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  ),
  (
    'generated',
    'generated',
    false,
    52428800,
    ARRAY[
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
  )
ON CONFLICT (id) DO NOTHING;

-- Restrict objects in private buckets so first folder segment equals auth.uid()::text
CREATE POLICY "nba_storage_select_own"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id IN ('uploads', 'templates', 'generated')
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "nba_storage_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('uploads', 'templates', 'generated')
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "nba_storage_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('uploads', 'templates', 'generated')
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id IN ('uploads', 'templates', 'generated')
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "nba_storage_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN ('uploads', 'templates', 'generated')
    AND (SELECT auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
