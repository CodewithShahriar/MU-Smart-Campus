CREATE TABLE IF NOT EXISTS public.room_blocks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_number text NOT NULL REFERENCES public.campus_rooms(room_number),
  day text CHECK (day IN ('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
  time_slot text,
  reason text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS room_blocks_room_day_slot_idx
  ON public.room_blocks(room_number, day, time_slot);

ALTER TABLE public.room_blocks ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.room_blocks TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.room_blocks TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.room_blocks_id_seq TO service_role;

DROP POLICY IF EXISTS room_blocks_public_read ON public.room_blocks;
CREATE POLICY room_blocks_public_read
  ON public.room_blocks FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.admin_replace_routine_department(p_department text, p_entries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE imported_count integer;
BEGIN
  IF p_department IS NULL OR btrim(p_department) = '' OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'Invalid routine import';
  END IF;
  DELETE FROM public.routine_entries WHERE department = p_department;
  INSERT INTO public.routine_entries(day, department, batch, section, time_slot, course, room, faculty, published)
  SELECT btrim(e.day), p_department, btrim(e.batch), COALESCE(NULLIF(btrim(e.section), ''), '-'),
         btrim(e.time_slot), btrim(e.course), COALESCE(btrim(e.room), ''), COALESCE(btrim(e.faculty), ''), true
  FROM jsonb_to_recordset(p_entries) AS e(day text, batch text, section text, time_slot text, course text, room text, faculty text)
  WHERE btrim(COALESCE(e.day, '')) <> '' AND btrim(COALESCE(e.time_slot, '')) <> '' AND btrim(COALESCE(e.course, '')) <> '';
  GET DIAGNOSTICS imported_count = ROW_COUNT;
  RETURN imported_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_replace_course_offers(p_offers jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE imported_count integer;
BEGIN
  IF jsonb_typeof(p_offers) <> 'array' THEN RAISE EXCEPTION 'Invalid course-offer import'; END IF;
  DELETE FROM public.course_offers;
  INSERT INTO public.course_offers(code, title, department, credits, semester, instructor, batch, section, note)
  SELECT btrim(o.code), btrim(o.title), COALESCE(btrim(o.department), ''), COALESCE(btrim(o.credits), ''),
         COALESCE(btrim(o.semester), ''), COALESCE(btrim(o.instructor), ''), COALESCE(btrim(o.batch), ''),
         COALESCE(btrim(o.section), ''), COALESCE(btrim(o.note), '')
  FROM jsonb_to_recordset(p_offers) AS o(code text, title text, department text, credits text, semester text, instructor text, batch text, section text, note text)
  WHERE btrim(COALESCE(o.code, '')) <> '' AND btrim(COALESCE(o.title, '')) <> '';
  GET DIAGNOSTICS imported_count = ROW_COUNT;
  RETURN imported_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_replace_classroom_codes(p_entries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE imported_count integer;
BEGIN
  IF jsonb_typeof(p_entries) <> 'array' THEN RAISE EXCEPTION 'Invalid classroom-code import'; END IF;
  DELETE FROM public.classroom_codes;
  INSERT INTO public.classroom_codes(id, course_code, course_name, batch, faculty_name, email, classroom_code, contact, category)
  SELECT btrim(e.id), btrim(e.course_code), btrim(e.course_name), btrim(e.batch), COALESCE(btrim(e.faculty_name), ''),
         COALESCE(btrim(e.email), ''), COALESCE(btrim(e.classroom_code), ''), COALESCE(btrim(e.contact), ''),
         CASE WHEN e.category IN ('CSE', 'EEE', 'MATH', 'GED') THEN e.category ELSE 'OTHER' END
  FROM jsonb_to_recordset(p_entries) AS e(id text, course_code text, course_name text, batch text, faculty_name text, email text, classroom_code text, contact text, category text)
  WHERE btrim(COALESCE(e.id, '')) <> '' AND btrim(COALESCE(e.course_code, '')) <> '' AND btrim(COALESCE(e.course_name, '')) <> '' AND btrim(COALESCE(e.batch, '')) <> '';
  GET DIAGNOSTICS imported_count = ROW_COUNT;
  RETURN imported_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_replace_routine_department(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_replace_course_offers(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_replace_classroom_codes(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_replace_routine_department(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_replace_course_offers(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_replace_classroom_codes(jsonb) TO service_role;
