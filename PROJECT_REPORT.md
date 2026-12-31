# MU Smart Campus — Project Report

## Project details

| Field | Details |
| --- | --- |
| Project | MU Smart Campus |
| Institution | Metropolitan University, Sylhet |
| Purpose | Shared student, faculty, and admin campus schedule portal |
| Main modules | Routine, room availability and bookings, course offers, classroom codes, admin imports |
| Application stack | React 19, TypeScript, TanStack Start/Router, Vite, Tailwind CSS |
| Data and authentication | Supabase Postgres and Supabase Auth |
| Report snapshot | 1 January 2027 |

## 1. Executive summary

MU Smart Campus provides one web portal for students to browse routines, check classroom availability, review course offers, and copy Google Classroom codes. Faculty users can edit routine rows and reserve rooms. Admin users can import or reset department schedules and reference data, block rooms, restore an earlier import, and inspect schedule audit history.

Campus data is stored in Supabase Postgres and read through server API routes. Supabase Auth identifies users; `public.app_user_roles` controls faculty and admin writes. Migration `0006_schedule_conflicts_and_audit.sql` installs database triggers that reject room or assigned-faculty clashes and audited operations that preserve before/after data.

## 2. Goals and users

The project makes common campus schedule tasks easier to find and maintain:

- **Students:** browse the routine and course offers, check room availability, and copy classroom codes without a sign-in flow.
- **Faculty:** sign in, edit routine entries, and create or remove room bookings.
- **Admins:** upload or reset department routines, course offers, and classroom-code records; create room blocks; undo an import; review routine and booking changes.

## 3. Main functions

### Student portal

- Dashboard with entry points to routine and rooms.
- Routine search and filters for department, batch, section, day, time, faculty, course, and room.
- Day/time room availability with occupied, booked, and blocked status.
- Course-offer list and classroom-code search with one-tap copy.

### Faculty and admin operations

- Supabase email/password sign-in with a role check on server writes.
- Routine editing and room booking through `/api/campus-data`.
- PostgreSQL conflict triggers compare normalized day/time values and reject a room or faculty collision with SQLSTATE `23P01`; the API responds with HTTP 409.
- Booking creation/deletion, routine edits, and department-wide routine replacement record actor, timestamp, entity, old values, and new values in `academic_audit_log`.
- Admin imports store restore snapshots in `admin_import_history`.
- Admin room blocks prevent new reservations for an affected room, day, and time.

## 4. Routes and API

| Route | Purpose | Access |
| --- | --- | --- |
| `/` | Landing portal | Public |
| `/student` | Student overview | Public |
| `/student/routine` | Routine browser | Public |
| `/student/rooms` | Room availability | Public |
| `/student/course-offer` | Course offers | Public |
| `/student/classroom-codes` | Classroom-code directory | Public |
| `/faculty/login` | Supabase sign-in | Public entry |
| `/faculty/manage` | Edit routine | Teacher/admin |
| `/faculty/book` | Create/remove bookings | Teacher/admin |
| `/faculty/course-offer` | Manage course offers | Teacher/admin |
| `/faculty/classroom-codes` | Manage classroom codes | Teacher/admin |
| `/admin` | Imports, restore points, room blocks, audit history | Admin |

| API | Supported behavior |
| --- | --- |
| `GET /api/campus-data` | Read shared routine, rooms, bookings, offers, and room blocks |
| `POST /api/campus-data` | Routine edit, booking create/delete, course-offer save |
| `GET /api/admin` | Latest schedule audit records |
| `POST /api/admin` | Data imports/resets, import history and undo, room-block changes |
| `POST /api/classroom-codes` | Add/edit/delete classroom-code records |
| `POST /api/auth/login`, `/logout` | Create or clear Supabase session |
| `GET /api/auth/me` | Read current user and role |
| `GET /api/public/routine`, `/api/public/rooms` | Public data with bundled CSV fallback |

Write requests check the signed-in Supabase user and role before using the server-only database client. The Supabase secret key is not sent to the browser.

## 5. Architecture

```mermaid
flowchart LR
  U[Student / Faculty / Admin] --> W[React UI and Zustand]
  W --> A[TanStack Start API routes]
  A --> S[Supabase Auth and app_user_roles]
  A --> D[(Supabase Postgres)]
  D --> T[Conflict triggers and audit RPCs]
  T --> D
```

The browser holds the Auth session and calls application APIs. API routes verify the session and role, validate request data, and perform database operations. Postgres performs the final conflict check within the write transaction. Audit rows are inserted as part of audited database operations, so a rejected write does not leave a successful-change record.

## 6. Database schema

| Table | Use |
| --- | --- |
| `app_user_roles` | Supabase user ID and student/teacher/admin role |
| `routine_entries` | Published schedule entries |
| `campus_rooms` | Room directory and metadata |
| `room_bookings` | Faculty room reservations |
| `course_offers` | Current course-offer page data |
| `classroom_codes` | Classroom code and faculty contact details |
| `room_blocks` | Admin-defined room unavailability |
| `admin_import_history` | Before-import snapshots for admin undo |
| `academic_audit_log` | Actor, time, action, record ID, before/after JSON |

Migration `0001` also creates the broader academic model: `departments`, `students`, `teachers`, `semesters`, `courses`, `course_offerings`, `enrollments`, `assessments`, and `marks`. The current portal's course-offer page uses `course_offers` from migration `0002`.

Migrations are in `db/migrations` and should be applied in numeric order (`0001`–`0006`) to the target Supabase project.

For full field definitions, foreign keys, constraints, indexes, RLS policies, and database functions, see the [Database Schema Guide](docs/DATABASE_SCHEMA.md).

## 7. Technology

| Area | Tools |
| --- | --- |
| Front end | React 19, TypeScript, Tailwind CSS 4, Radix UI |
| Routing/runtime | TanStack Router, TanStack Start, Vite, Nitro |
| Data and auth | Supabase Auth, Postgres, server-side Supabase client |
| Client state and parsing | Zustand, PapaParse, project course-offer CSV parser |
| Validation and charts | Zod, Recharts |
| Automation | Node.js test runner, Jest, Supertest, GitHub Actions |

## 8. Screenshots

### Landing portal

| Light theme | Dark theme |
| --- | --- |
| ![Landing portal in light theme](docs/screenshots/landing-portal.jpg) | ![Landing portal in dark theme](docs/screenshots/landing-portal-dark.jpg) |

### Student dashboard

![Student dashboard](docs/screenshots/student-dashboard.jpg)

## 9. Automated tests and observed results

The automated test suite runs with `npm test`. Node.js tests cover course-offer CSV parsing, the UI schedule-conflict helper, the server migration contract, and the booking client flow. Jest + Supertest send HTTP requests through the actual TanStack route handlers for API boundary checks, with Supabase clients mocked.

| Area | Observed checks |
| --- | --- |
| Conflict handling | Same room, same faculty, case/space normalization, other slots, self exclusion, unassigned faculty |
| Server migration contract | Triggers on routine and booking tables, advisory transaction lock, SQLSTATE `23P01`, audited booking RPC |
| CSV parsing | Header CSV, quoted comma field, supplied free-text offer layout, empty input |
| Booking flow | POST action/payload, successful saved record, server 409 error, malformed success response |
| Unit tests | `npm test`: 10 passed |
| API route integration | Jest + Supertest: 27 passed across campus data, admin (including audited routine restore), classroom-code, auth, and public data routes |
| Local verification | Combined test result: 37 passed; `npm run build`: successful production build |

GitHub Actions workflow `.github/workflows/ci.yml` runs `npm ci`, `npm test`, and `npm run build` for pushes and pull requests targeting `main`. The CI badge in README links to the workflow result. The complete check-mark output is in [TEST_RESULTS.md](TEST_RESULTS.md). Migration contract tests check the migration source; Jest + Supertest tests mock Supabase and do not connect to a live database.

## 10. Setup and operation

1. Copy `.env.example` to `.env` and configure the Supabase URL, publishable key, and server-only secret key.
2. Apply migrations `0001` through `0006` in the Supabase SQL Editor.
3. Run `npm run prepare:supabase` and import the generated CSV files from `db/import`.
4. Create Auth accounts and assign each user's role in `public.app_user_roles`.
5. Install dependencies and start the app:

   ```bash
   npm ci
   npm run dev
   ```

Useful project commands:

```bash
npm test
npm run build
npm run lint
```

## 11. Verification limits and deployment status

- Local tests and production build passed for this source snapshot.
- The checked-in CI workflow has not produced a GitHub-hosted run until the changes are pushed.
- Supabase SQL Editor verification showed all five migration `0006` functions and both conflict triggers in the target project. The rollback-safe SQL smoke test completed successfully against that project: room booking, faculty booking, and routine room-conflict writes were rejected and the test data was rolled back.
- Supabase user roles, data imports, Auth settings, and hosting environment variables remain project deployment configuration.
- The repository screenshots document the landing page and student dashboard. They are UI evidence, not database integration evidence.

## 12. Conclusion

MU Smart Campus now has automated checks for the CSV parser, schedule-conflict helper and migration contract, and booking request flow. GitHub Actions is configured to test and build the project on pushes and pull requests. The README documents the application architecture, API routes, technology, and database schema; this report records the screenshots and observed local results.
