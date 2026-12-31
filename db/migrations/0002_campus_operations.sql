-- Shared campus data used by routine, room booking, and course-offer screens.
CREATE TABLE IF NOT EXISTS public.routine_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day text NOT NULL,
  department text NOT NULL,
  batch text NOT NULL,
  section text NOT NULL DEFAULT '-',
  time_slot text NOT NULL,
  course text NOT NULL,
  room text NOT NULL DEFAULT '',
  faculty text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campus_rooms (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_number text NOT NULL UNIQUE,
  room_type text NOT NULL,
  capacity text NOT NULL DEFAULT '',
  primary_department text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.course_offers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL,
  title text NOT NULL,
  department text NOT NULL DEFAULT '',
  credits text NOT NULL DEFAULT '',
  semester text NOT NULL DEFAULT '',
  instructor text NOT NULL DEFAULT '',
  batch text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_bookings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day text NOT NULL,
  time_slot text NOT NULL,
  room_number text NOT NULL REFERENCES public.campus_rooms(room_number),
  course text NOT NULL,
  faculty text NOT NULL,
  created_by text NOT NULL DEFAULT 'faculty-demo',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS routine_entries_day_slot_idx ON public.routine_entries(day, time_slot);
CREATE INDEX IF NOT EXISTS course_offers_group_idx ON public.course_offers(batch, section, semester);
CREATE INDEX IF NOT EXISTS room_bookings_slot_idx ON public.room_bookings(day, time_slot, room_number);

ALTER TABLE public.routine_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_bookings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.routine_entries, public.campus_rooms, public.course_offers, public.room_bookings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.routine_entries, public.campus_rooms, public.course_offers, public.room_bookings TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

DROP POLICY IF EXISTS routine_entries_public_read ON public.routine_entries;
CREATE POLICY routine_entries_public_read ON public.routine_entries FOR SELECT TO anon, authenticated USING (published = true);
DROP POLICY IF EXISTS campus_rooms_public_read ON public.campus_rooms;
CREATE POLICY campus_rooms_public_read ON public.campus_rooms FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS course_offers_public_read ON public.course_offers;
CREATE POLICY course_offers_public_read ON public.course_offers FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS room_bookings_public_read ON public.room_bookings;
CREATE POLICY room_bookings_public_read ON public.room_bookings FOR SELECT TO anon, authenticated USING (true);
