CREATE TABLE IF NOT EXISTS public.classroom_codes (
  id text PRIMARY KEY,
  course_code text NOT NULL,
  course_name text NOT NULL,
  batch text NOT NULL,
  faculty_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  classroom_code text NOT NULL DEFAULT '',
  contact text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'OTHER' CHECK (category IN ('CSE', 'EEE', 'MATH', 'GED', 'OTHER')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS classroom_codes_batch_course_idx
  ON public.classroom_codes(batch, course_code);

ALTER TABLE public.classroom_codes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.classroom_codes TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.classroom_codes TO service_role;

DROP POLICY IF EXISTS classroom_codes_public_read ON public.classroom_codes;
CREATE POLICY classroom_codes_public_read
  ON public.classroom_codes FOR SELECT TO anon, authenticated USING (true);
