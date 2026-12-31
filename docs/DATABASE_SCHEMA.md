# MU Smart Campus — Database Schema Guide

This guide describes the PostgreSQL schema created by `db/migrations/0001` through `0006`. It is written for developers who need to understand the tables, relationships, access rules, and database-enforced behavior before changing the API or data model.

## 1. Database overview

The application uses Supabase Postgres in the `public` schema. Supabase Auth owns identities in `auth.users`; `public.app_user_roles` assigns each application account a campus role. Operational schedule data uses text course/faculty fields so it can represent the imported routine spreadsheets. A separate academic-record model (`courses`, `course_offerings`, marks, etc.) uses relational IDs and foreign keys.

```mermaid
erDiagram
  AUTH_USERS ||--o| APP_USER_ROLES : assigned
  AUTH_USERS ||--o| STUDENTS : linked
  AUTH_USERS ||--o| TEACHERS : linked
  DEPARTMENTS ||--o{ STUDENTS : contains
  DEPARTMENTS ||--o{ TEACHERS : contains
  DEPARTMENTS ||--o{ COURSES : owns
  SEMESTERS ||--o{ COURSE_OFFERINGS : groups
  COURSES ||--o{ COURSE_OFFERINGS : offered
  TEACHERS ||--o{ COURSE_OFFERINGS : teaches
  COURSE_OFFERINGS ||--o{ ENROLLMENTS : includes
  STUDENTS ||--o{ ENROLLMENTS : enrolls
  COURSE_OFFERINGS ||--o{ ASSESSMENTS : assessed
  TEACHERS ||--o{ ASSESSMENTS : creates
  ASSESSMENTS ||--o{ MARKS : grades
  ENROLLMENTS ||--o{ MARKS : receives
  CAMPUS_ROOMS ||--o{ ROOM_BOOKINGS : reserved
  CAMPUS_ROOMS ||--o{ ROOM_BLOCKS : blocked
```

`routine_entries` and `course_offers` intentionally store imported labels directly; they do not use foreign keys to `courses` or `course_offerings`. The running course-offer page uses `course_offers`. The normalized `course_offerings` table is part of the academic records foundation.

## 2. SQL type conventions

| SQL type | Use in this schema |
| --- | --- |
| `text` | Imported labels, names, IDs, codes, and status strings |
| `uuid` | Supabase Auth user IDs |
| `bigint GENERATED ... AS IDENTITY` | Database-generated row IDs |
| `numeric(p,s)` | Credits, scores, and percentage weights |
| `date` | Semester calendar dates |
| `timestamptz` | UTC-aware creation/update event timestamps |
| `boolean` | Active/published flags |
| `jsonb` | Import snapshots and audit before/after values |

`NOT NULL` is shown explicitly below. Unless a column is listed with a default, it must be provided on insert. Foreign keys use PostgreSQL's default `ON DELETE NO ACTION` unless another action is stated.

## 3. Table definitions

### 3.1 Identity and academic records (`0001_academic_records.sql`)

#### `departments`

| Column | Definition | Notes |
| --- | --- | --- |
| `code` | `text PRIMARY KEY` | Short code, seeded with CSE, EEE, BBA, LAW, SWE, ENG, ECO, DSC |
| `name` | `text NOT NULL UNIQUE` | Full department name |

#### `students`

| Column | Definition | Notes |
| --- | --- | --- |
| `student_id` | `text PRIMARY KEY` | University/student identifier |
| `auth_user_id` | `uuid UNIQUE NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Optional Auth identity link |
| `full_name` | `text NOT NULL` | Student display name |
| `university_email` | `text NOT NULL UNIQUE` | Campus email |
| `department_code` | `text NOT NULL REFERENCES departments(code)` | Department |
| `batch` | `text NOT NULL` | Batch label |
| `section` | `text NULL` | Section label |
| `active` | `boolean NOT NULL DEFAULT true` | Active flag |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Creation/update timestamps |

#### `teachers`

| Column | Definition | Notes |
| --- | --- | --- |
| `teacher_id` | `text PRIMARY KEY` | University/staff identifier |
| `auth_user_id` | `uuid UNIQUE NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Optional Auth identity link |
| `full_name` | `text NOT NULL` | Faculty display name |
| `university_email` | `text NOT NULL UNIQUE` | Campus email |
| `department_code` | `text NOT NULL REFERENCES departments(code)` | Department |
| `active` | `boolean NOT NULL DEFAULT true` | Active flag |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Creation/update timestamps |

#### `semesters`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Database ID |
| `code` | `text NOT NULL UNIQUE` | Stable term code |
| `name` | `text NOT NULL` | Display name |
| `starts_on`, `ends_on` | `date NULL` | Optional date bounds |
| `status` | `text NOT NULL DEFAULT 'draft'` | Check: `draft`, `active`, `published`, `archived` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |

Check constraint: if both dates are present, `starts_on <= ends_on`.

#### `courses`

| Column | Definition | Notes |
| --- | --- | --- |
| `course_code` | `text PRIMARY KEY` | Course identifier |
| `course_name` | `text NOT NULL` | Full title |
| `department_code` | `text NOT NULL REFERENCES departments(code)` | Owning department |
| `credits` | `numeric(4,2) NOT NULL CHECK (credits > 0)` | Positive credit value |
| `active` | `boolean NOT NULL DEFAULT true` | Active flag |

#### `course_offerings`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Offering ID |
| `semester_id` | `bigint NOT NULL REFERENCES semesters(id)` | Term |
| `course_code` | `text NOT NULL REFERENCES courses(course_code)` | Course |
| `teacher_id` | `text NOT NULL REFERENCES teachers(teacher_id)` | Assigned teacher |
| `batch` | `text NOT NULL` | Batch label |
| `section` | `text NOT NULL DEFAULT ''` | Section label |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |

Unique: `(semester_id, course_code, batch, section)`. Index: `course_offerings_semester_idx(semester_id)`.

#### `enrollments`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Enrollment ID |
| `offering_id` | `bigint NOT NULL REFERENCES course_offerings(id)` | Offering |
| `student_id` | `text NOT NULL REFERENCES students(student_id)` | Student |
| `status` | `text NOT NULL DEFAULT 'enrolled'` | Check: `enrolled`, `dropped`, `completed` |
| `enrolled_at` | `timestamptz NOT NULL DEFAULT now()` | Enrollment timestamp |

Unique: `(offering_id, student_id)` and `(id, offering_id)`. Index: `enrollments_student_idx(student_id, offering_id)`.

#### `assessments`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Assessment ID |
| `offering_id` | `bigint NOT NULL REFERENCES course_offerings(id)` | Offering |
| `name` | `text NOT NULL` | Assessment name |
| `category` | `text NOT NULL` | Check: `attendance`, `ct`, `presentation`, `final`, `other` |
| `max_score` | `numeric(7,2) NOT NULL CHECK (max_score > 0)` | Positive maximum |
| `weight_percent` | `numeric(5,2) NOT NULL CHECK (weight_percent BETWEEN 0 AND 100)` | Percentage |
| `created_by` | `text NOT NULL REFERENCES teachers(teacher_id)` | Creator |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Timestamps |

Unique: `(offering_id, name)` and `(id, offering_id)`. Index: `assessments_offering_idx(offering_id)`.

#### `marks`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Mark ID |
| `offering_id` | `bigint NOT NULL` | Part of composite foreign keys below |
| `assessment_id` | `bigint NOT NULL` | Assessment ID |
| `enrollment_id` | `bigint NOT NULL` | Enrollment ID |
| `score` | `numeric(7,2) NOT NULL CHECK (score >= 0)` | Non-negative score |
| `entered_by`, `updated_by` | `text NOT NULL REFERENCES teachers(teacher_id)` | Teacher identifiers |
| `revision` | `integer NOT NULL DEFAULT 1 CHECK (revision > 0)` | Positive revision number |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Last update timestamp |

Composite foreign keys enforce that assessment and enrollment belong to the same `offering_id`: `(assessment_id, offering_id) → assessments(id, offering_id)` and `(enrollment_id, offering_id) → enrollments(id, offering_id)`. Unique: `(assessment_id, enrollment_id)`. Index: `marks_enrollment_idx(enrollment_id)`.

#### `app_user_roles`

| Column | Definition | Notes |
| --- | --- | --- |
| `auth_user_id` | `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | One application role per Auth user |
| `role` | `text NOT NULL` | Check: `student`, `teacher`, `admin` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Assignment timestamp |

This is the role source used by application API routes. A Supabase Auth account without a row here has no campus role.

### 3.2 Campus operations (`0002_campus_operations.sql`)

#### `routine_entries`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Routine row ID |
| `day` | `text NOT NULL` | `0001` adds a day-of-week check constraint |
| `department` | `text NOT NULL` | Imported department label; no department FK |
| `batch` | `text NOT NULL` | Imported batch label |
| `section` | `text NOT NULL DEFAULT '-'` | Section label |
| `time_slot` | `text NOT NULL` | Schedule slot text |
| `course` | `text NOT NULL` | Course title/code as imported |
| `room` | `text NOT NULL DEFAULT ''` | Room label; empty means unassigned |
| `faculty` | `text NOT NULL DEFAULT ''` | Faculty label; empty/TBA labels are not treated as assigned faculty |
| `published` | `boolean NOT NULL DEFAULT true` | Public visibility and conflict-check participation |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Last saved time |

Indexes: `routine_entries_day_slot_idx(day, time_slot)`, `routine_entries_filters_idx(department, batch, section)`, plus the normalized partial conflict indexes from migration `0006`.

`room` and `faculty` are imported text labels, not foreign keys. Routine room/faculty clashes are enforced by the `0006` trigger, not by a unique constraint.

#### `campus_rooms`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Internal ID |
| `room_number` | `text NOT NULL UNIQUE` | Stable room identifier |
| `room_type` | `text NOT NULL` | Classroom/lab/etc. |
| `capacity` | `text NOT NULL DEFAULT ''` | Imported as text |
| `primary_department` | `text NOT NULL DEFAULT ''` | Optional department label |

#### `course_offers`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Offer ID |
| `code`, `title` | `text NOT NULL` | Course code and title |
| `department`, `credits`, `semester` | `text NOT NULL DEFAULT ''` | Imported display values |
| `instructor`, `batch`, `section`, `note` | `text NOT NULL DEFAULT ''` | Optional imported details |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |

Index: `course_offers_group_idx(batch, section, semester)`. No uniqueness or FK constraint is defined for imported offers.

#### `room_bookings`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Booking ID |
| `day`, `time_slot` | `text NOT NULL` | Requested day and slot |
| `room_number` | `text NOT NULL REFERENCES campus_rooms(room_number)` | Existing campus room required |
| `course`, `faculty` | `text NOT NULL` | Booking labels |
| `created_by` | `text NOT NULL DEFAULT 'faculty-demo'` | Actor label saved by booking RPC |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Creation time |

Index: `room_bookings_slot_idx(day, time_slot, room_number)` and normalized slot/faculty index from migration `0006`.

There is no declarative unique constraint for booking conflicts; the `0006` trigger is the database enforcement point. The booking API also checks `room_blocks` before calling the audited booking RPC. The conflict trigger does not independently check room blocks.

### 3.3 Classroom codes, room blocks, and history (`0003`–`0005`)

#### `classroom_codes` (`0003`)

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `text PRIMARY KEY` | Application-generated ID |
| `course_code`, `course_name`, `batch` | `text NOT NULL` | Course and batch identifiers |
| `faculty_name`, `email`, `classroom_code`, `contact` | `text NOT NULL DEFAULT ''` | Faculty and join details |
| `category` | `text NOT NULL DEFAULT 'OTHER'` | Check: `CSE`, `EEE`, `MATH`, `GED`, `OTHER` |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Timestamps |

Index: `classroom_codes_batch_course_idx(batch, course_code)`.

#### `room_blocks` (`0004`)

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Block ID |
| `room_number` | `text NOT NULL REFERENCES campus_rooms(room_number)` | Blocked room |
| `day` | `text NULL` | Optional day; if NULL, API treats block as applying to any day |
| `time_slot` | `text NULL` | Optional slot; if NULL, API treats block as applying to all slots |
| `reason` | `text NOT NULL DEFAULT ''` | Admin note |
| `created_by` | `uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL` | Admin Auth user |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Creation time |

When both `day` and `time_slot` are NULL, the room is unavailable all day on every day in the app's block check. Index: `room_blocks_room_day_slot_idx(room_number, day, time_slot)`.

#### `admin_import_history` (`0005`)

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Restore-point ID |
| `dataset` | `text NOT NULL` | Check: `routine`, `offers`, `classroom` |
| `scope` | `text NOT NULL DEFAULT '*'` | Department for routine or `*` for whole dataset |
| `snapshot` | `jsonb NOT NULL DEFAULT '[]'` | Check: JSON type must be `array` |
| `created_by` | `uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL` | Admin Auth user |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Snapshot time |
| `undone_at` | `timestamptz NULL` | Set when this version is restored |

Index: `admin_import_history_created_idx(created_at DESC)`. This table is service-role only under RLS and is used by the admin API to save current data before replacement and to restore a previous snapshot.

### 3.4 Audit history (`0001`, extended by `0006`)

#### `academic_audit_log`

| Column | Definition | Notes |
| --- | --- | --- |
| `id` | `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Audit event ID |
| `actor_type` | `text NOT NULL` | Check: `student`, `teacher`, `admin`, `system` |
| `actor_id` | `text NOT NULL` | Email or Auth UUID string from the server route |
| `action` | `text NOT NULL` | Examples: `booking.created`, `routine.updated` |
| `entity_type`, `entity_id` | `text NOT NULL` | Affected record type and identifier |
| `before_data`, `after_data` | `jsonb NULL` | Full row or row-array snapshot before/after the operation |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | Event timestamp |

Index: `academic_audit_entity_idx(entity_type, entity_id, created_at DESC)`. Creates use null `before_data`; deletes use null `after_data`; updates and department replacement keep both. Current audited operations are routine edit, room booking create/delete, and admin department routine replacement/reset/undo. Course-offer import history uses `admin_import_history` snapshots; it is not currently written to `academic_audit_log`.

## 4. Constraints, triggers, and database functions

### `marks_max_score_check`

`BEFORE INSERT OR UPDATE OF score, assessment_id, offering_id` on `marks`. `enforce_mark_max_score()` checks that the assessment belongs to the same offering and that a score does not exceed `assessments.max_score`.

### Schedule conflict triggers (`0006`)

| Trigger | Table and event | Rule |
| --- | --- | --- |
| `routine_entries_no_schedule_conflict` | `routine_entries`, before insert or update of day/time/room/faculty/published | Published routine rows may not share a non-empty room or assigned faculty in the same normalized day and slot |
| `room_bookings_no_schedule_conflict` | `room_bookings`, before insert or update of day/time/room/faculty | A booking may not reuse a room or assigned faculty already used by a published routine or another booking in the same normalized day and slot |

`enforce_schedule_no_conflicts()` lowercases and trims day, time, and faculty; room values are uppercased and trimmed. Faculty placeholders `''`, `tba`, `to be announced`, `n/a`, `na`, and `-` do not count as an assigned faculty. A clash raises SQLSTATE `23P01`, which the API maps to HTTP `409 Conflict`.

Before checking, the function takes a transaction-scoped advisory lock for the normalized day/time key. Concurrent requests for the same slot therefore serialize their check and write. The lock serializes all campus schedule writes within one slot, not only one room.

### Audited RPCs (`0006`)

| Function | Purpose and result |
| --- | --- |
| `create_room_booking_audited(day, time_slot, room_number, course, faculty, actor_id, actor_type)` | Inserts one booking; validates actor type `teacher`/`admin`; inserts `booking.created` audit row; returns the created `room_bookings` row |
| `delete_room_booking_audited(booking_id, actor_id, actor_type)` | Locks and deletes one booking; records its old row; returns `false` if the ID does not exist, otherwise `true` |
| `update_routine_entry_audited(entry_id, patch, actor_id, actor_type)` | Locks and updates one routine row from JSON fields; records full before/after JSON; returns updated JSON |
| `admin_replace_routine_department_audited(department, entries, actor_id, actor_type)` | Replaces all routine rows for one department, records before/after row arrays, and returns inserted row count; admin actor required |

The RPCs are `SECURITY DEFINER` with `search_path = public`. Public/anon/authenticated execution is revoked; `service_role` execution is granted. Application API handlers first verify the Auth session and role, then call these functions using the server-only Supabase client. Never call them with a browser-exposed secret key.

Migration `0004` also defines non-audited `admin_replace_routine_department`, `admin_replace_course_offers`, and `admin_replace_classroom_codes`. The application uses the audited routine replacement function for admin routine operations. Course offers and classroom codes are replaced through the API's service-role helper/RPC plus `admin_import_history` restore snapshots.

## 5. Row-level security and grants

RLS is enabled on all application tables described in `0001`–`0005`. Grants permit a role to attempt an operation; an RLS policy must also allow it. Server API routes use the service-role client only after checking the Supabase Auth user/role.

| Table(s) | Anonymous/authenticated read | Authenticated direct writes | Server service role |
| --- | --- | --- | --- |
| `departments`, `semesters`, `courses`, `course_offerings` | Public SELECT policies | Semesters/courses/offerings have admin-only policies; departments have no write policy | Full table grants from `0001` |
| `routine_entries` | Published rows only | Admin-only policy from `0001`; server route also permits teacher/admin via role check | SELECT/INSERT/UPDATE/DELETE |
| `campus_rooms` | Public SELECT | Admin-only policy from `0001` | SELECT/INSERT/UPDATE/DELETE |
| `students`, `teachers` | Authenticated self/admin SELECT | Admin-only policy | Full table grants |
| `app_user_roles` | Authenticated self/admin SELECT | Admin-only policy | Full table grants |
| `enrollments` | Student self, assigned teacher, or admin SELECT | Admin-only policy | Full table grants |
| `assessments` | Admin, assigned teacher, or enrolled student in published semester | Assigned teacher/admin policy | Full table grants |
| `marks` | Admin, assigned teacher, or enrolled student in published semester | Assigned teacher/admin policies | Full table grants |
| `course_offers`, `room_bookings`, `classroom_codes`, `room_blocks` | Public SELECT | No direct authenticated write policy in their operational migrations | Server API uses service-role access |
| `admin_import_history` | No anon/authenticated access | No direct authenticated write policy | SELECT/INSERT/UPDATE/DELETE |
| `academic_audit_log` | Admin read policy for authenticated users | No authenticated insert/update/delete policy | SELECT/INSERT granted in `0006` |

`has_app_role(required_role)` is a stable `SECURITY DEFINER` SQL function used by RLS policies. It compares `auth.uid()` with `app_user_roles.auth_user_id`. It is executable by authenticated users; public execution is revoked.

## 6. Indexes

| Index | Columns / condition | Query purpose |
| --- | --- | --- |
| `course_offerings_semester_idx` | `course_offerings(semester_id)` | Offerings by term |
| `routine_entries_day_idx` | `routine_entries(day, time_slot)` | Routine slot lookup |
| `routine_entries_filters_idx` | `routine_entries(department, batch, section)` | Routine filters |
| `enrollments_student_idx` | `enrollments(student_id, offering_id)` | Student enrollment lookup |
| `assessments_offering_idx` | `assessments(offering_id)` | Assessments by offering |
| `marks_enrollment_idx` | `marks(enrollment_id)` | Marks by enrollment |
| `academic_audit_entity_idx` | `academic_audit_log(entity_type, entity_id, created_at DESC)` | Audit history by entity |
| `routine_entries_day_slot_idx` | `routine_entries(day, time_slot)` | Operational routine slot lookup |
| `course_offers_group_idx` | `course_offers(batch, section, semester)` | Offer grouping/filtering |
| `room_bookings_slot_idx` | `room_bookings(day, time_slot, room_number)` | Room booking slot lookup |
| `classroom_codes_batch_course_idx` | `classroom_codes(batch, course_code)` | Classroom-code filters |
| `room_blocks_room_day_slot_idx` | `room_blocks(room_number, day, time_slot)` | Room block lookup |
| `admin_import_history_created_idx` | `admin_import_history(created_at DESC)` | Recent restore history |
| `room_bookings_day_slot_faculty_idx` | normalized day, slot, faculty | Conflict checks |
| `routine_entries_day_slot_room_idx` | normalized day, slot, room; `WHERE published` | Conflict checks on published schedule |
| `routine_entries_day_slot_faculty_idx` | normalized day, slot, faculty; `WHERE published` | Conflict checks on published schedule |

## 7. Write paths and data flow

1. The browser sends a JSON request to a TanStack Start API endpoint.
2. The route validates the payload and checks the Supabase Auth session plus `app_user_roles`.
3. The server-only client performs reads/writes. Routine edits, booking create/delete, and admin department routine replacement use audited RPCs.
4. PostgreSQL conflict triggers run in the same database transaction as schedule writes. A `23P01` conflict aborts the write and maps to HTTP 409.
5. A successful audited operation writes its before/after record in the same RPC transaction.
6. Admin imports save a current-data snapshot to `admin_import_history` before replacement, allowing the admin UI to restore a prior import.

## 8. Migration order and developer workflow

Apply migrations in numerical order to a fresh project:

1. `0001_academic_records.sql` — academic foundation, roles, RLS, and mark constraint.
2. `0002_campus_operations.sql` — routine, rooms, course offers, and bookings.
3. `0003_classroom_codes.sql` — classroom-code table.
4. `0004_admin_operations.sql` — room blocks and replacement RPCs.
5. `0005_admin_undo_history.sql` — import restore snapshots.
6. `0006_schedule_conflicts_and_audit.sql` — server conflict triggers and audited schedule RPCs.

To link an existing Auth account to a role, insert its Auth UUID into `app_user_roles`. Do not assign an `admin` role to untrusted accounts. Keep `SUPABASE_SECRET_KEY` server-only.

The rollback-safe live conflict checks are in [`db/tests/0006_schedule_conflict_smoke_test.sql`](../db/tests/0006_schedule_conflict_smoke_test.sql). They assert booking room conflict, booking faculty conflict, and routine update conflict; each attempted write is rolled back. The script needs a published routine with a known campus room, a routine slot with an otherwise-free room, and two classes sharing a slot for all three checks to run.

## 9. Schema source of truth

Migration SQL is the source of truth. Update this guide when a migration changes column definitions, constraints, policies, functions, or indexes. Do not apply schema edits only in the dashboard: add a numbered migration and keep this reference in sync.
