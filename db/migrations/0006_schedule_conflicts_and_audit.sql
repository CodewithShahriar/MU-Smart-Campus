CREATE TABLE IF NOT EXISTS public.academic_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_type text NOT NULL CHECK (actor_type IN ('student', 'teacher', 'admin', 'system')),
  actor_id text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academic_audit_entity_idx
  ON public.academic_audit_log(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS room_bookings_day_slot_faculty_idx
  ON public.room_bookings(lower(btrim(day)), lower(btrim(time_slot)), lower(btrim(faculty)));
CREATE INDEX IF NOT EXISTS routine_entries_day_slot_room_idx
  ON public.routine_entries(lower(btrim(day)), lower(btrim(time_slot)), upper(btrim(room))) WHERE published;
CREATE INDEX IF NOT EXISTS routine_entries_day_slot_faculty_idx
  ON public.routine_entries(lower(btrim(day)), lower(btrim(time_slot)), lower(btrim(faculty))) WHERE published;
ALTER TABLE public.academic_audit_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.academic_audit_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.academic_audit_log_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_schedule_no_conflicts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  faculty_key text;
  room_key text;
BEGIN
  IF TG_TABLE_NAME = 'room_bookings' THEN
    faculty_key := lower(btrim(COALESCE(NEW.faculty, '')));
    room_key := upper(btrim(COALESCE(NEW.room_number, '')));
  ELSE
    faculty_key := lower(btrim(COALESCE(NEW.faculty, '')));
    room_key := upper(btrim(COALESCE(NEW.room, '')));
  END IF;
  IF TG_TABLE_NAME = 'routine_entries' AND TG_OP = 'UPDATE' THEN
    IF lower(btrim(NEW.day)) = lower(btrim(OLD.day))
       AND lower(btrim(NEW.time_slot)) = lower(btrim(OLD.time_slot))
       AND lower(btrim(COALESCE(NEW.faculty, ''))) = lower(btrim(COALESCE(OLD.faculty, '')))
       AND upper(btrim(COALESCE(NEW.room, ''))) = upper(btrim(COALESCE(OLD.room, ''))) THEN
      RETURN NEW;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(NEW.day)) || '|' || lower(btrim(NEW.time_slot)), 0));

  IF TG_TABLE_NAME = 'room_bookings' THEN
    IF EXISTS (
      SELECT 1 FROM public.routine_entries r
      WHERE r.published AND lower(btrim(r.day)) = lower(btrim(NEW.day))
        AND lower(btrim(r.time_slot)) = lower(btrim(NEW.time_slot))
        AND ((room_key <> '' AND upper(btrim(COALESCE(r.room, ''))) = room_key)
          OR (faculty_key NOT IN ('', 'tba', 'to be announced', 'n/a', 'na', '-')
            AND lower(btrim(COALESCE(r.faculty, ''))) = faculty_key))
    ) THEN
      RAISE EXCEPTION 'Schedule conflict: this room or faculty already has a routine class at that time'
        USING ERRCODE = '23P01';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.room_bookings b
      WHERE lower(btrim(b.day)) = lower(btrim(NEW.day))
        AND lower(btrim(b.time_slot)) = lower(btrim(NEW.time_slot))
        AND b.id <> COALESCE(NEW.id, -1)
        AND ((room_key <> '' AND upper(btrim(b.room_number)) = room_key)
          OR (faculty_key NOT IN ('', 'tba', 'to be announced', 'n/a', 'na', '-')
            AND lower(btrim(b.faculty)) = faculty_key))
    ) THEN
      RAISE EXCEPTION 'Schedule conflict: this room or faculty already has another booking at that time'
        USING ERRCODE = '23P01';
    END IF;
  ELSE
    IF NEW.published AND EXISTS (
      SELECT 1 FROM public.routine_entries r
      WHERE r.published AND lower(btrim(r.day)) = lower(btrim(NEW.day))
        AND lower(btrim(r.time_slot)) = lower(btrim(NEW.time_slot))
        AND r.id <> COALESCE(NEW.id, -1)
        AND ((room_key <> '' AND upper(btrim(COALESCE(r.room, ''))) = room_key)
          OR (faculty_key NOT IN ('', 'tba', 'to be announced', 'n/a', 'na', '-')
            AND lower(btrim(COALESCE(r.faculty, ''))) = faculty_key))
    ) THEN
      RAISE EXCEPTION 'Schedule conflict: this room or faculty already has a routine class at that time'
        USING ERRCODE = '23P01';
    END IF;
    IF NEW.published AND EXISTS (
      SELECT 1 FROM public.room_bookings b
      WHERE lower(btrim(b.day)) = lower(btrim(NEW.day))
        AND lower(btrim(b.time_slot)) = lower(btrim(NEW.time_slot))
        AND ((room_key <> '' AND upper(btrim(b.room_number)) = room_key)
          OR (faculty_key NOT IN ('', 'tba', 'to be announced', 'n/a', 'na', '-')
            AND lower(btrim(b.faculty)) = faculty_key))
    ) THEN
      RAISE EXCEPTION 'Schedule conflict: this room or faculty is already booked at that time'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS routine_entries_no_schedule_conflict ON public.routine_entries;
CREATE TRIGGER routine_entries_no_schedule_conflict
  BEFORE INSERT OR UPDATE OF day, time_slot, room, faculty, published ON public.routine_entries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_schedule_no_conflicts();

DROP TRIGGER IF EXISTS room_bookings_no_schedule_conflict ON public.room_bookings;
CREATE TRIGGER room_bookings_no_schedule_conflict
  BEFORE INSERT OR UPDATE OF day, time_slot, room_number, faculty ON public.room_bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_schedule_no_conflicts();

CREATE OR REPLACE FUNCTION public.create_room_booking_audited(
  p_day text, p_time_slot text, p_room_number text, p_course text, p_faculty text,
  p_actor_id text, p_actor_type text
)
RETURNS public.room_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE created public.room_bookings;
BEGIN
  IF p_actor_type NOT IN ('teacher', 'admin') THEN RAISE EXCEPTION 'Invalid booking actor'; END IF;
  INSERT INTO public.room_bookings(day, time_slot, room_number, course, faculty, created_by)
  VALUES (btrim(p_day), btrim(p_time_slot), btrim(p_room_number), btrim(p_course), btrim(p_faculty), p_actor_id)
  RETURNING * INTO created;
  INSERT INTO public.academic_audit_log(actor_type, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (p_actor_type, p_actor_id, 'booking.created', 'room_booking', created.id::text, NULL, to_jsonb(created));
  RETURN created;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_room_booking_audited(p_booking_id bigint, p_actor_id text, p_actor_type text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE before_row jsonb;
BEGIN
  IF p_actor_type NOT IN ('teacher', 'admin') THEN RAISE EXCEPTION 'Invalid booking actor'; END IF;
  SELECT to_jsonb(b) INTO before_row FROM public.room_bookings b WHERE b.id = p_booking_id FOR UPDATE;
  IF before_row IS NULL THEN RETURN false; END IF;
  DELETE FROM public.room_bookings WHERE id = p_booking_id;
  INSERT INTO public.academic_audit_log(actor_type, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (p_actor_type, p_actor_id, 'booking.deleted', 'room_booking', p_booking_id::text, before_row, NULL);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_routine_entry_audited(p_entry_id bigint, p_patch jsonb, p_actor_id text, p_actor_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE before_row jsonb; after_row jsonb;
BEGIN
  IF p_actor_type NOT IN ('teacher', 'admin') THEN RAISE EXCEPTION 'Invalid routine actor'; END IF;
  SELECT to_jsonb(r) INTO before_row FROM public.routine_entries r WHERE r.id = p_entry_id FOR UPDATE;
  IF before_row IS NULL THEN RAISE EXCEPTION 'Routine entry not found'; END IF;
  UPDATE public.routine_entries r SET
    day = COALESCE(p_patch->>'day', r.day),
    department = COALESCE(p_patch->>'department', r.department),
    batch = COALESCE(p_patch->>'batch', r.batch),
    section = COALESCE(p_patch->>'section', r.section),
    time_slot = COALESCE(p_patch->>'time_slot', r.time_slot),
    course = COALESCE(p_patch->>'course', r.course),
    room = COALESCE(p_patch->>'room', r.room),
    faculty = COALESCE(p_patch->>'faculty', r.faculty),
    updated_at = now()
  WHERE r.id = p_entry_id RETURNING to_jsonb(r) INTO after_row;
  INSERT INTO public.academic_audit_log(actor_type, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES (p_actor_type, p_actor_id, 'routine.updated', 'routine_entry', p_entry_id::text, before_row, after_row);
  RETURN after_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_replace_routine_department_audited(
  p_department text, p_entries jsonb, p_actor_id text, p_actor_type text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE imported_count integer; before_rows jsonb; after_rows jsonb;
BEGIN
  IF p_actor_type <> 'admin' OR p_department IS NULL OR btrim(p_department) = '' OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'Invalid admin routine import';
  END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]'::jsonb) INTO before_rows
  FROM public.routine_entries r WHERE r.department = p_department;
  DELETE FROM public.routine_entries WHERE department = p_department;
  INSERT INTO public.routine_entries(day, department, batch, section, time_slot, course, room, faculty, published)
  SELECT btrim(e.day), p_department, btrim(e.batch), COALESCE(NULLIF(btrim(e.section), ''), '-'),
         btrim(e.time_slot), btrim(e.course), COALESCE(btrim(e.room), ''), COALESCE(btrim(e.faculty), ''), true
  FROM jsonb_to_recordset(p_entries) AS e(day text, batch text, section text, time_slot text, course text, room text, faculty text)
  WHERE btrim(COALESCE(e.day, '')) <> '' AND btrim(COALESCE(e.time_slot, '')) <> '' AND btrim(COALESCE(e.course, '')) <> '';
  GET DIAGNOSTICS imported_count = ROW_COUNT;
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]'::jsonb) INTO after_rows
  FROM public.routine_entries r WHERE r.department = p_department;
  INSERT INTO public.academic_audit_log(actor_type, actor_id, action, entity_type, entity_id, before_data, after_data)
  VALUES ('admin', p_actor_id, 'routine.department_replaced', 'routine_department', p_department, before_rows, after_rows);
  RETURN imported_count;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_schedule_no_conflicts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_room_booking_audited(text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_room_booking_audited(bigint, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_routine_entry_audited(bigint, jsonb, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_replace_routine_department_audited(text, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_room_booking_audited(text, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_room_booking_audited(bigint, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_routine_entry_audited(bigint, jsonb, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_replace_routine_department_audited(text, jsonb, text, text) TO service_role;
