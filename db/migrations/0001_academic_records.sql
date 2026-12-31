-- Academic domain schema. Account authentication is managed separately; these
-- tables use institutional student/teacher IDs as stable references.

CREATE TABLE departments (
  code text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

INSERT INTO departments (code, name) VALUES
  ('CSE', 'Computer Science & Engineering'),
  ('EEE', 'Electrical & Electronics Engineering'),
  ('BBA', 'Business Administration'),
  ('LAW', 'Law'),
  ('SWE', 'Software Engineering'),
  ('ENG', 'English'),
  ('ECO', 'Economics'),
  ('DSC', 'Data Science');

CREATE TABLE students (
  student_id text PRIMARY KEY,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  university_email text NOT NULL UNIQUE,
  department_code text NOT NULL REFERENCES departments(code),
  batch text NOT NULL,
  section text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teachers (
  teacher_id text PRIMARY KEY,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  university_email text NOT NULL UNIQUE,
  department_code text NOT NULL REFERENCES departments(code),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE semesters (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  starts_on date,
  ends_on date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'published', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on)
);

CREATE TABLE courses (
  course_code text PRIMARY KEY,
  course_name text NOT NULL,
  department_code text NOT NULL REFERENCES departments(code),
  credits numeric(4, 2) NOT NULL CHECK (credits > 0),
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE routine_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day text NOT NULL CHECK (day IN ('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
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

CREATE TABLE campus_rooms (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_number text NOT NULL UNIQUE,
  room_type text NOT NULL,
  capacity text NOT NULL DEFAULT '',
  primary_department text NOT NULL DEFAULT ''
);

CREATE TABLE course_offerings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  semester_id bigint NOT NULL REFERENCES semesters(id),
  course_code text NOT NULL REFERENCES courses(course_code),
  teacher_id text NOT NULL REFERENCES teachers(teacher_id),
  batch text NOT NULL,
  section text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (semester_id, course_code, batch, section)
);

CREATE TABLE enrollments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offering_id bigint NOT NULL REFERENCES course_offerings(id),
  student_id text NOT NULL REFERENCES students(student_id),
  status text NOT NULL DEFAULT 'enrolled' CHECK (status IN ('enrolled', 'dropped', 'completed')),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offering_id, student_id),
  UNIQUE (id, offering_id)
);

CREATE TABLE assessments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offering_id bigint NOT NULL REFERENCES course_offerings(id),
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('attendance', 'ct', 'presentation', 'final', 'other')),
  max_score numeric(7, 2) NOT NULL CHECK (max_score > 0),
  weight_percent numeric(5, 2) NOT NULL CHECK (weight_percent >= 0 AND weight_percent <= 100),
  created_by text NOT NULL REFERENCES teachers(teacher_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offering_id, name),
  UNIQUE (id, offering_id)
);

CREATE TABLE marks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offering_id bigint NOT NULL,
  assessment_id bigint NOT NULL,
  enrollment_id bigint NOT NULL,
  score numeric(7, 2) NOT NULL CHECK (score >= 0),
  entered_by text NOT NULL REFERENCES teachers(teacher_id),
  updated_by text NOT NULL REFERENCES teachers(teacher_id),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, enrollment_id),
  FOREIGN KEY (assessment_id, offering_id) REFERENCES assessments(id, offering_id),
  FOREIGN KEY (enrollment_id, offering_id) REFERENCES enrollments(id, offering_id)
);

CREATE TABLE academic_audit_log (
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

CREATE TABLE app_user_roles (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION public.has_app_role(required_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.app_user_roles
    WHERE auth_user_id = auth.uid() AND role = required_role
  );
$$;
REVOKE ALL ON FUNCTION public.has_app_role(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_app_role(text) TO authenticated;

CREATE FUNCTION enforce_mark_max_score() RETURNS trigger AS $$
DECLARE
  allowed_score numeric(7, 2);
BEGIN
  SELECT max_score INTO allowed_score
  FROM assessments
  WHERE id = NEW.assessment_id AND offering_id = NEW.offering_id;

  IF allowed_score IS NULL THEN
    RAISE EXCEPTION 'Assessment does not belong to this course offering';
  END IF;
  IF NEW.score > allowed_score THEN
    RAISE EXCEPTION 'Mark % exceeds assessment maximum %', NEW.score, allowed_score;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER marks_max_score_check
BEFORE INSERT OR UPDATE OF score, assessment_id, offering_id ON marks
FOR EACH ROW EXECUTE FUNCTION enforce_mark_max_score();

CREATE INDEX course_offerings_semester_idx ON course_offerings(semester_id);
CREATE INDEX routine_entries_day_idx ON routine_entries(day, time_slot);
CREATE INDEX routine_entries_filters_idx ON routine_entries(department, batch, section);
CREATE INDEX enrollments_student_idx ON enrollments(student_id, offering_id);
CREATE INDEX assessments_offering_idx ON assessments(offering_id);
CREATE INDEX marks_enrollment_idx ON marks(enrollment_id);
CREATE INDEX academic_audit_entity_idx ON academic_audit_log(entity_type, entity_id, created_at DESC);

-- RLS: browsers use the publishable key and the signed-in user's JWT.
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_user_roles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON departments, semesters, courses, course_offerings TO anon, authenticated;
GRANT SELECT ON routine_entries, campus_rooms TO anon, authenticated;
GRANT SELECT ON students, teachers, enrollments, assessments, marks, app_user_roles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON students, teachers, semesters, courses, course_offerings, enrollments, assessments TO authenticated;
GRANT INSERT, UPDATE, DELETE ON routine_entries, campus_rooms TO authenticated;
GRANT INSERT, UPDATE ON marks TO authenticated;
GRANT SELECT ON academic_audit_log TO authenticated;
GRANT INSERT, UPDATE, DELETE ON app_user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

CREATE POLICY departments_public_read ON departments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY semesters_public_read ON semesters FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY courses_public_read ON courses FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY routine_public_read ON routine_entries FOR SELECT TO anon, authenticated USING (published = true);
CREATE POLICY rooms_public_read ON campus_rooms FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY offerings_public_read ON course_offerings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY semesters_admin_write ON semesters FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY courses_admin_write ON courses FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY routine_admin_write ON routine_entries FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY rooms_admin_write ON campus_rooms FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY offerings_admin_write ON course_offerings FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));

CREATE POLICY students_self_or_admin_read ON students FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR public.has_app_role('admin'));
CREATE POLICY students_admin_write ON students FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY teachers_self_or_admin_read ON teachers FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR public.has_app_role('admin'));
CREATE POLICY teachers_admin_write ON teachers FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));
CREATE POLICY app_roles_self_or_admin_read ON app_user_roles FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR public.has_app_role('admin'));
CREATE POLICY app_roles_admin_write ON app_user_roles FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));

CREATE POLICY enrollments_student_teacher_admin_read ON enrollments FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM students s WHERE s.student_id = enrollments.student_id AND s.auth_user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = enrollments.offering_id AND t.auth_user_id = auth.uid()
    )
    OR public.has_app_role('admin')
  );
CREATE POLICY enrollments_admin_write ON enrollments FOR ALL TO authenticated
  USING (public.has_app_role('admin')) WITH CHECK (public.has_app_role('admin'));

CREATE POLICY assessments_assigned_or_published_read ON assessments FOR SELECT TO authenticated
  USING (
    public.has_app_role('admin')
    OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = assessments.offering_id AND t.auth_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM enrollments e
      JOIN students s ON s.student_id = e.student_id
      JOIN course_offerings o ON o.id = e.offering_id
      JOIN semesters sm ON sm.id = o.semester_id
      WHERE e.offering_id = assessments.offering_id
        AND s.auth_user_id = auth.uid() AND sm.status = 'published'
    )
  );
CREATE POLICY assessments_teacher_admin_write ON assessments FOR ALL TO authenticated
  USING (
    public.has_app_role('admin') OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = assessments.offering_id AND t.auth_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role('admin') OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = assessments.offering_id AND t.auth_user_id = auth.uid()
    )
  );

CREATE POLICY marks_assigned_or_published_read ON marks FOR SELECT TO authenticated
  USING (
    public.has_app_role('admin')
    OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = marks.offering_id AND t.auth_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM enrollments e
      JOIN students s ON s.student_id = e.student_id
      JOIN course_offerings o ON o.id = e.offering_id
      JOIN semesters sm ON sm.id = o.semester_id
      WHERE e.id = marks.enrollment_id AND e.offering_id = marks.offering_id
        AND s.auth_user_id = auth.uid() AND sm.status = 'published'
    )
  );
CREATE POLICY marks_teacher_admin_insert ON marks FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role('admin') OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = marks.offering_id AND t.auth_user_id = auth.uid()
        AND t.teacher_id = marks.entered_by AND t.teacher_id = marks.updated_by
    )
  );
CREATE POLICY marks_teacher_admin_update ON marks FOR UPDATE TO authenticated
  USING (
    public.has_app_role('admin') OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = marks.offering_id AND t.auth_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role('admin') OR EXISTS (
      SELECT 1 FROM course_offerings o JOIN teachers t ON t.teacher_id = o.teacher_id
      WHERE o.id = marks.offering_id AND t.auth_user_id = auth.uid()
        AND t.teacher_id = marks.updated_by
    )
  );
CREATE POLICY audit_admin_read ON academic_audit_log FOR SELECT TO authenticated
  USING (public.has_app_role('admin'));
