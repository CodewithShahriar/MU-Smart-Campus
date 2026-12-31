-- Safe smoke test for migration 0006.
-- Every write is inside a PL/pgSQL exception block. A correct 23P01 conflict
-- rolls back that write. If a write unexpectedly succeeds, the raised failure
-- aborts and rolls back this whole DO statement as well.
DO $schedule_conflict_smoke_test$
DECLARE
  room_case record;
  faculty_case record;
  routine_case record;
  rejected boolean;
BEGIN
  -- A booking for a room already used by a published class must be rejected.
  SELECT r.day, r.time_slot, c.room_number
  INTO room_case
  FROM public.routine_entries r
  JOIN public.campus_rooms c
    ON upper(btrim(c.room_number)) = upper(btrim(r.room))
  WHERE r.published
    AND btrim(COALESCE(r.room, '')) <> ''
  ORDER BY r.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot run room conflict test: no published routine with a known room was found';
  END IF;

  rejected := false;
  BEGIN
    INSERT INTO public.room_bookings(day, time_slot, room_number, course, faculty)
    VALUES (room_case.day, room_case.time_slot, room_case.room_number, '__MIGRATION_0006_TEST__', '__ROOM_CONFLICT_TEST__');
  EXCEPTION WHEN SQLSTATE '23P01' THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'FAIL: room conflict was accepted by room_bookings';
  END IF;
  RAISE NOTICE 'PASS: room_bookings rejects a room already used by a published routine';

  -- A booking for the same faculty in the same slot must be rejected, even
  -- when it uses another room that is otherwise free at that time.
  SELECT r.day, r.time_slot, r.faculty, c.room_number
  INTO faculty_case
  FROM public.routine_entries r
  JOIN public.campus_rooms c
    ON upper(btrim(c.room_number)) <> upper(btrim(r.room))
  WHERE r.published
    AND lower(btrim(COALESCE(r.faculty, ''))) NOT IN ('', 'tba', 'to be announced', 'n/a', 'na', '-')
    AND NOT EXISTS (
      SELECT 1 FROM public.routine_entries other
      WHERE other.published
        AND lower(btrim(other.day)) = lower(btrim(r.day))
        AND lower(btrim(other.time_slot)) = lower(btrim(r.time_slot))
        AND upper(btrim(COALESCE(other.room, ''))) = upper(btrim(c.room_number))
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.room_bookings booking
      WHERE lower(btrim(booking.day)) = lower(btrim(r.day))
        AND lower(btrim(booking.time_slot)) = lower(btrim(r.time_slot))
        AND upper(btrim(booking.room_number)) = upper(btrim(c.room_number))
    )
  ORDER BY r.id, c.room_number
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot run faculty conflict test: no routine slot with an otherwise-free campus room was found';
  END IF;

  rejected := false;
  BEGIN
    INSERT INTO public.room_bookings(day, time_slot, room_number, course, faculty)
    VALUES (faculty_case.day, faculty_case.time_slot, faculty_case.room_number, '__MIGRATION_0006_TEST__', faculty_case.faculty);
  EXCEPTION WHEN SQLSTATE '23P01' THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'FAIL: faculty conflict was accepted by room_bookings';
  END IF;
  RAISE NOTICE 'PASS: room_bookings rejects a faculty member already teaching in that slot';

  -- Updating a routine into a room used by another class at the same slot
  -- must also be rejected by the routine_entries trigger.
  SELECT target.id AS target_id, other.room AS conflict_room
  INTO routine_case
  FROM public.routine_entries target
  JOIN public.routine_entries other
    ON other.published
   AND lower(btrim(other.day)) = lower(btrim(target.day))
   AND lower(btrim(other.time_slot)) = lower(btrim(target.time_slot))
   AND other.id <> target.id
  JOIN public.campus_rooms c
    ON upper(btrim(c.room_number)) = upper(btrim(other.room))
  WHERE target.published
    AND btrim(COALESCE(target.room, '')) <> ''
    AND upper(btrim(target.room)) <> upper(btrim(other.room))
  ORDER BY target.id, other.id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot run routine update test: no two published classes share a time slot';
  END IF;

  rejected := false;
  BEGIN
    UPDATE public.routine_entries
    SET room = routine_case.conflict_room
    WHERE id = routine_case.target_id;
  EXCEPTION WHEN SQLSTATE '23P01' THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'FAIL: routine room conflict was accepted by routine_entries';
  END IF;
  RAISE NOTICE 'PASS: routine_entries rejects an update into an occupied room';

  RAISE NOTICE 'PASS: migration 0006 conflict smoke test completed; no test data was retained';
END;
$schedule_conflict_smoke_test$;
