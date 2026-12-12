-- 0001_initial_schema.sql
-- NBA Course File Generator - Core database schema (Supabase Auth UUID)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Trigger helper to automatically maintain updated_at columns.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Reusable Word templates uploaded by users
CREATE TABLE public.templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('course_plan', 'lecture_plan', 'practical_plan')),
  mode TEXT NOT NULL CHECK (mode IN ('placeholder', 'plain')),
  file_path TEXT NOT NULL,
  parsed_structure JSONB NOT NULL DEFAULT '{}'::jsonb,
  confirmed_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_confirmed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_templates_user_type ON public.templates(user_id, type);

CREATE TRIGGER trg_templates_updated_at
  BEFORE UPDATE ON public.templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Courses owned by faculty users
CREATE TABLE public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  course_code TEXT NOT NULL,
  course_title TEXT NOT NULL,
  semester TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  program TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_progress', 'completed')),
  course_plan_done BOOLEAN NOT NULL DEFAULT false,
  lecture_plan_done BOOLEAN NOT NULL DEFAULT false,
  practical_plan_done BOOLEAN NOT NULL DEFAULT false,
  course_plan_template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  lecture_plan_template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  practical_plan_template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_courses_user_id ON public.courses(user_id);
CREATE INDEX idx_courses_filters ON public.courses(user_id, academic_year, semester);

CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Tab 1 inputs: Syllabus, POs, PSOs, Performance Indicators, and extracted course details
CREATE TABLE public.course_inputs (
  course_id UUID PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  syllabus_text TEXT NOT NULL DEFAULT '',
  syllabus_file_path TEXT,
  extracted_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  po_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  pso_list JSONB NOT NULL DEFAULT '[]'::jsonb,
  performance_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_course_inputs_updated_at
  BEFORE UPDATE ON public.course_inputs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Course Outcomes (Tab 1)
CREATE TABLE public.course_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  co_code TEXT NOT NULL,
  description TEXT NOT NULL,
  bloom_level TEXT NOT NULL DEFAULT '',
  units_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_from_syllabus BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, co_code)
);

CREATE INDEX idx_course_outcomes_course ON public.course_outcomes(course_id, sort_order);

CREATE TRIGGER trg_course_outcomes_updated_at
  BEFORE UPDATE ON public.course_outcomes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. CO-PO-PSO mapping matrix (Tab 1)
CREATE TABLE public.co_po_mapping (
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  co_code TEXT NOT NULL,
  po_code TEXT NOT NULL,
  level SMALLINT NOT NULL DEFAULT 0 CHECK (level >= 0 AND level <= 3),
  justification TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, co_code, po_code)
);

CREATE INDEX idx_co_po_mapping_course ON public.co_po_mapping(course_id);

CREATE TRIGGER trg_co_po_mapping_updated_at
  BEFORE UPDATE ON public.co_po_mapping
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Generated .docx version history
CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('course_plan', 'lecture_plan', 'practical_plan')),
  version INTEGER NOT NULL CHECK (version >= 1),
  file_path TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, type, version)
);

CREATE INDEX idx_documents_course_type ON public.documents(course_id, type, version DESC);

-- 7. Tab 2 inputs: Academic calendar, timetable, schedule config, and generated lecture rows
CREATE TABLE public.lecture_inputs (
  course_id UUID PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  academic_calendar_file_path TEXT,
  calendar_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  timetable_file_path TEXT,
  timetable_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  schedule_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  plan_rows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_lecture_inputs_updated_at
  BEFORE UPDATE ON public.lecture_inputs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Tab 3 inputs: Lab syllabus, Lab COs, Lab CO-PO matrix, and experiments
CREATE TABLE public.lab_inputs (
  course_id UUID PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  lab_syllabus_text TEXT NOT NULL DEFAULT '',
  lab_syllabus_file_path TEXT,
  lab_cos JSONB NOT NULL DEFAULT '[]'::jsonb,
  lab_co_po_mapping JSONB NOT NULL DEFAULT '[]'::jsonb,
  experiments JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_lab_inputs_updated_at
  BEFORE UPDATE ON public.lab_inputs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Per-user settings (AI provider/model, Tab 3 lock setting, CO-PO average rule)
CREATE TABLE public.user_settings (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  ai_provider TEXT NOT NULL DEFAULT 'gemini',
  ai_model TEXT NOT NULL DEFAULT 'gemini-3.8-flash',
  practical_requires_course_plan BOOLEAN NOT NULL DEFAULT false,
  matrix_average_mode TEXT NOT NULL DEFAULT 'mapped_only' CHECK (matrix_average_mode IN ('mapped_only', 'all_cos')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
