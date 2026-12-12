-- 0002_rls_policies.sql
-- Row Level Security restricting every row to the authenticated Supabase user (auth.uid())

ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.co_po_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

-- Templates (direct user_id ownership)
CREATE POLICY "templates_select_own"
  ON public.templates FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY "templates_insert_own"
  ON public.templates FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY "templates_update_own"
  ON public.templates FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "templates_delete_own"
  ON public.templates FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Courses (direct user_id ownership)
CREATE POLICY "courses_select_own"
  ON public.courses FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY "courses_insert_own"
  ON public.courses FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY "courses_update_own"
  ON public.courses FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "courses_delete_own"
  ON public.courses FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Course Inputs (ownership via courses)
CREATE POLICY "course_inputs_all_own"
  ON public.course_inputs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- Course Outcomes (ownership via courses)
CREATE POLICY "course_outcomes_all_own"
  ON public.course_outcomes FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_outcomes.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = course_outcomes.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- CO-PO Mapping (ownership via courses)
CREATE POLICY "co_po_mapping_all_own"
  ON public.co_po_mapping FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = co_po_mapping.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = co_po_mapping.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- Documents (ownership via courses)
CREATE POLICY "documents_all_own"
  ON public.documents FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = documents.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = documents.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- Lecture Inputs (ownership via courses)
CREATE POLICY "lecture_inputs_all_own"
  ON public.lecture_inputs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = lecture_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = lecture_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- Lab Inputs (ownership via courses)
CREATE POLICY "lab_inputs_all_own"
  ON public.lab_inputs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = lab_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = lab_inputs.course_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

-- User Settings (direct user_id ownership)
CREATE POLICY "user_settings_all_own"
  ON public.user_settings FOR ALL TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));
