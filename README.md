<div align="center">

<img src="public/brand-logo.png" alt="MU Smart Campus logo" width="88" />

# MU Smart Campus

**A shared schedule, classroom availability, and course information portal for Metropolitan University, Sylhet**

[![CI](https://github.com/CodewithShahriar/MU-Smart-Campus/actions/workflows/ci.yml/badge.svg)](https://github.com/CodewithShahriar/MU-Smart-Campus/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

</div>

---

## Overview

MU Smart Campus brings the university routine, room status, bookings, course offers, and classroom codes into one responsive application. Students can browse public campus information without signing in. Faculty and admins sign in with Supabase Auth; server routes check the account's role in `public.app_user_roles` before allowing protected changes.

Shared campus records are stored in Supabase. PostgreSQL triggers reject routine and booking writes that reuse a room or assigned faculty member in the same day and time slot. Routine edits, booking creation/deletion, and admin routine replacement write before/after records to `academic_audit_log`.

## Five project tasks

All five prioritized tasks are implemented. The sections below describe the work and where developers can inspect its implementation or verification evidence.

### 1. Move routine, bookings, and course offers to shared server-side storage — Complete

- Routine entries, room bookings, and course offers use Supabase Postgres tables: `routine_entries`, `room_bookings`, and `course_offers`.
- The browser reads shared records through `GET /api/campus-data`; faculty edits and booking changes use protected `POST /api/campus-data` actions.
- Successful writes update the shared database, so another device can load the same current values. Bundled CSV data is used for public routine/room fallback and initial imports, not as the shared edit store.

### 2. Add real sign-in and server-checked roles — Complete

- Supabase Auth handles email/password sign-in; `public.app_user_roles` assigns `student`, `teacher`, or `admin` to an Auth user UUID.
- The student portal is public read access. Faculty features require a `teacher` or `admin` account, and the admin workspace requires `admin`.
- API routes check the current Auth session and role on the server before writes. The Supabase secret key stays server-side.

### 3. Reject schedule conflicts on the server — Complete

- PostgreSQL triggers compare normalized day/time, room, and assigned faculty values across published routine entries and room bookings.
- A room or faculty clash raises SQLSTATE `23P01`; the API returns HTTP `409 Conflict`. Transaction-scoped advisory locks serialize writes for the same time slot to close the simultaneous-request race.
- The rollback-safe live Supabase smoke test passed room booking, faculty booking, and routine update conflict checks. It retained no test rows.

### 4. Record audit history for schedule changes — Complete

- `academic_audit_log` records actor type and ID, action, entity, entity ID, timestamp, and JSON before/after values.
- Audited database operations cover routine edits, booking creation/deletion, and admin department routine replacement/reset/restore. Admin data imports also keep restore snapshots in `admin_import_history` for undo.
- Admins can inspect recent routine and booking audit events in the admin workspace.

### 5. Add automated verification, CI, final evidence, and schema documentation — Complete

- `npm test` runs 10 Node.js unit tests plus 26 Jest + Supertest API route tests (36 passed): conflict behavior, CSV parsing, booking flow, API validation, authentication/role checks, admin operations, and public data endpoints.
- GitHub Actions runs `npm ci`, `npm test`, and `npm run build` for pushes and pull requests to `main`.
- The project report and [test results](TEST_RESULTS.md) include project details, repository screenshots, local test/build output, and the observed live Supabase conflict checks.
- The separate [Database Schema Guide](docs/DATABASE_SCHEMA.md) documents table fields and types, keys/relationships, constraints, indexes, RLS policies, functions/triggers, write flows, and migration order for other developers.

## Screenshots

### Landing portal

| Light theme | Dark theme |
| --- | --- |
| ![MU Smart Campus landing portal in light theme](docs/screenshots/landing-portal.jpg) | ![MU Smart Campus landing portal in dark theme](docs/screenshots/landing-portal-dark.jpg) |

### Student dashboard

![Student dashboard with routine and room entry points](docs/screenshots/student-dashboard.jpg)

## Features

### Student portal

- Overview of current schedule and campus entry points.
- Searchable routine with department, batch, section, day, time, faculty, course, and room filters.
- Room availability by day and time, including booked and admin-blocked rooms.
- Course offer list and searchable classroom codes with one-tap copy.

### Faculty workspace

- Authenticated routine editing and room reservations.
- Server-enforced room and faculty conflict rejection.
- Course offer and classroom-code management.
- Recent routine and booking audit history visible to admins.

### Admin workspace

- Department-wise routine import/reset with saved restore points.
- Course-offer and classroom-code CSV import/reset with undo history.
- Create and remove room availability blocks.
- Inspect recent changes with actor, timestamp, and before/after data.

## Application routes

| Route | Purpose | Access |
| --- | --- | --- |
| `/` | Landing portal | Public |
| `/student` | Student overview | Public |
| `/student/routine` | Search and filter the routine | Public |
| `/student/rooms` | Check room availability | Public |
| `/student/course-offer` | Browse course offers | Public |
| `/student/classroom-codes` | Search and copy classroom codes | Public |
| `/faculty/login` | Sign in | Public entry |
| `/faculty` | Faculty dashboard | `teacher`, `admin` |
| `/faculty/manage` | Edit routine entries | `teacher`, `admin` |
| `/faculty/book` | Create and manage room bookings | `teacher`, `admin` |
| `/faculty/course-offer` | Manage course offers | `teacher`, `admin` |
| `/faculty/classroom-codes` | Manage classroom codes | `teacher`, `admin` |
| `/admin` | Imports, room blocks, restore points, audit log | `admin` |

## Technology

| Area | Technology |
| --- | --- |
| UI | React 19, TypeScript, Tailwind CSS 4, Radix UI, Lucide React |
| Routing and server runtime | TanStack Router, TanStack Start, Vite 8, Nitro |
| Database and authentication | Supabase Auth, Supabase Postgres, PostgreSQL RLS and functions |
| Client state | Zustand |
| CSV parsing | PapaParse and project course-offer parser |
| Validation and feedback | Zod, Sonner |
| Charts | Recharts |
| CI | GitHub Actions, Node.js 24, npm |
| Automated tests | Node.js test runner, Jest, Supertest |

## Architecture

```mermaid
flowchart LR
  Browser[Student / Faculty / Admin browser]
  UI[React pages and Zustand state]
  Routes[TanStack Start API routes]
  Auth[Supabase Auth and app_user_roles]
  DB[(Supabase Postgres)]
  Guard[Conflict triggers and audit RPCs]

  Browser --> UI
  UI -->|read / write requests| Routes
  Routes -->|verify session and role| Auth
  Routes -->|service key stays server-side| DB
  DB --> Guard
  Guard -->|reject conflict / save audit| DB
  DB --> Routes
  Routes --> UI
```

The browser uses the publishable key for its Auth session. Protected writes pass through server API routes, which verify the Supabase user and role. The service key is only used by server code. PostgreSQL is the final authority for schedule conflicts, so simultaneous writes cannot bypass the checks by racing in separate browser sessions.

## API and documentation

The API covers authentication, campus data, routine edits, room bookings, admin operations, and classroom codes. Use these guides for the endpoint list, database structure, setup, and verification results.

| Guide | Contents |
| --- | --- |
| [Database schema](docs/DATABASE_SCHEMA.md) | Detailed fields, relationships, constraints, RLS, functions, and indexes |
| [API endpoints](#api-endpoints) | HTTP routes, methods, and supported operations |
| [Supabase setup](#configure-supabase) | Environment keys, migrations, data import, and user roles |
| [Testing methodology and results](TEST_RESULTS.md) | Automated coverage, live conflict smoke test, and observed results |

### API endpoints

| Method and path | Operations |
| --- | --- |
| `GET /api/campus-data` | Read routine, rooms, bookings, offers, and room blocks |
| `POST /api/campus-data` | `routine.update`, `booking.create`, `booking.delete`, `offers.save` |
| `GET /api/admin` | Read the latest 100 audit events; admin role required |
| `POST /api/admin` | Routine/course/classroom imports and clears, import history list/undo, room-block create/delete |
| `GET /api/classroom-codes` | Read classroom-code rows |
| `POST /api/classroom-codes` | Add or edit classroom-code rows; teacher/admin role required |
| `DELETE /api/classroom-codes` | Delete a classroom-code row; teacher/admin role required |
| `POST /api/auth/login` | Supabase email/password sign-in and role lookup |
| `POST /api/auth/logout` | Clear the Supabase session |
| `GET /api/auth/me` | Read the current authenticated user and role |
| `GET /api/public/routine` | Public routine data, with bundled CSV fallback |
| `GET /api/public/rooms` | Public room data, with bundled CSV fallback |

The campus-data write endpoint accepts JSON action payloads. The server validates input, confirms the session role, and calls the audited database functions for routine and booking changes. Database conflict errors return HTTP `409 Conflict`.

### Database schema

| Table | Purpose |
| --- | --- |
| `app_user_roles` | Auth user UUID and `student` / `teacher` / `admin` role |
| `routine_entries` | Published classes by department, batch, day, time, room, and faculty |
| `campus_rooms` | Room inventory and metadata |
| `room_bookings` | Faculty room reservations |
| `course_offers` | Course offer list used by the application |
| `classroom_codes` | Course code, batch, join code, and faculty contact details |
| `room_blocks` | Admin-defined room unavailability windows |
| `admin_import_history` | Snapshots used to undo admin imports and resets |
| `academic_audit_log` | Actor, action, timestamp, entity, and before/after JSON values |

Migration `0001` also defines academic records such as `students`, `teachers`, `courses`, `course_offerings`, `enrollments`, `assessments`, and `marks`. These support the broader academic schema; the current schedule/course-offer pages primarily use the tables listed above.

## Getting started

### Requirements

- Node.js 24 (used in CI; Node.js 22.6+ with type stripping may also run the tests).
- npm.
- A Supabase project for shared data and authentication.

### Configure Supabase

1. Copy `.env.example` to `.env`.
2. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and the server-only `SUPABASE_SECRET_KEY`.
3. In the Supabase SQL Editor, run the files under `db/migrations` in order: `0001` through `0006`.
4. Run `npm run prepare:supabase`, then import the generated CSV files under `db/import` into their matching tables.
5. Create accounts in Supabase Authentication and assign roles in `public.app_user_roles`.

Example role assignment (replace the UUID with the Auth user's ID):

```sql
INSERT INTO public.app_user_roles (auth_user_id, role)
VALUES ('00000000-0000-0000-0000-000000000000', 'admin');
```

Supabase Auth email confirmation can be disabled for manually provisioned accounts in the project's Auth settings if sign-in should work with email and password immediately. Never put the secret key in a `VITE_` variable or commit `.env`.

### Install and run

```bash
git clone https://github.com/CodewithShahriar/MU-Smart-Campus.git
cd MU-Smart-Campus
npm ci
npm run dev
```

Open the local address shown by Vite, usually `http://localhost:5173`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run Node.js unit tests and Jest + Supertest API route tests |
| `npm run build` | Create the production build |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm run prepare:supabase` | Prepare database import CSV files from bundled data |

GitHub Actions runs `npm ci`, `npm test`, and `npm run build` for pushes and pull requests targeting `main`.

## Test and observed results

The automated suite currently covers:

- Room/faculty conflicts across normalized day/time values, non-conflicting slots, and unassigned faculty labels.
- CSV headers, quoted commas, the supplied free-text course-offer format, and empty input.
- Booking API request payloads, successful saved responses, server `409` rejection, and malformed responses.
- Presence of PostgreSQL conflict triggers, transaction locks, conflict SQLSTATE, and audited booking RPCs in migration `0006`.
- HTTP integration requests through the actual TanStack API route handlers for campus data, admin, classroom codes, auth, and public routine/room endpoints. Supabase clients are mocked in these tests.

Latest verification: `npm test` — 10 unit tests and 26 Jest + Supertest endpoint tests passed; `npm run build` — production build completed successfully. The target Supabase SQL Editor shows migration 0006's five functions and both conflict triggers. The rollback-safe live smoke test also completed successfully, confirming room booking conflicts, faculty booking conflicts, and routine room-conflict updates are rejected without retaining test data. See [TEST_RESULTS.md](TEST_RESULTS.md) for the results.

## Project structure

```text
db/migrations/       Versioned Supabase/Postgres schema and operation migrations
docs/screenshots/    Landing and student dashboard screenshots used in this report
public/data/         Bundled source CSV files and classroom-code data
scripts/             Data preparation scripts
src/components/      Student, faculty, admin, classroom, and shared UI components
src/lib/data/        Types, Zustand state, CSV parser, conflict feedback, booking client
src/lib/supabase/    Supabase clients and server-side data helpers
src/routes/          Student, faculty, admin, and API routes
tests/               Node.js automated tests
.github/workflows/   GitHub Actions CI workflow
```

## Deployment notes

Apply all database migrations and import the campus datasets before deployment. Add the public Supabase URL/publishable key and server secret key to the hosting environment. Assign at least one Auth account the `admin` role before using `/admin`. Keep the secret key server-only and review Supabase Auth, backup, and access settings before using the portal for official campus operations.

<div align="center">
  <sub>Developed by <a href="https://github.com/CodewithShahriar">Code with Shahriar</a></sub>
</div>
