-- Allow Phase 2 question paper & validation documents in public.documents
ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_type_check;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_type_check
  CHECK (type IN ('course_plan', 'lecture_plan', 'practical_plan', 'question_paper', 'question_paper_validation'));
