# MU Smart Campus — API Reference

This page documents the HTTP endpoints implemented in `src/routes/api`. It describes the current TanStack Start route handlers; it is not a generated OpenAPI specification. Request examples use JSON unless a query string is shown.

## Base URL and common behavior

Use the deployed application origin, for example `https://campus.example.edu`, or the local Vite origin during development.

| Behavior | Details |
| --- | --- |
| JSON requests | Send `Content-Type: application/json` with POST and DELETE bodies |
| JSON success | Usually `{ "data": ... }`; public endpoints also return `meta` |
| JSON error | `{ "error": "Human-readable message" }` |
| Auth session | Browser sign-in uses a Supabase SSR session cookie; requests should come from the same browser session |
| Write roles | Campus writes require `teacher` or `admin`; admin endpoints require `admin` |
| Origin check | Login/logout and write endpoints reject a present `Origin` header that differs from the request origin |
| Secret key | `SUPABASE_SECRET_KEY` is server-only and must never be sent in a browser request |

Role assignment lives in `public.app_user_roles`. A valid Supabase Auth user without a role row cannot use protected write endpoints.

## Endpoint index

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/campus-data` | Public app data read | Read routine, rooms, bookings, offers, and room blocks |
| `POST` | `/api/campus-data` | Teacher/admin | Routine edit, booking create/delete, course-offer save |
| `GET` | `/api/admin` | Admin | Read the latest 100 schedule audit events |
| `POST` | `/api/admin` | Admin | Imports, clears, undo, history list, room-block changes |
| `GET` | `/api/classroom-codes` | Public read | Read classroom-code entries |
| `POST` | `/api/classroom-codes` | Teacher/admin | Create or update a classroom-code entry |
| `DELETE` | `/api/classroom-codes` | Teacher/admin | Delete a classroom-code entry |
| `POST` | `/api/auth/login` | Public entry | Sign in and verify faculty/admin role |
| `POST` | `/api/auth/logout` | Current browser session | Sign out |
| `GET` | `/api/auth/me` | Current browser session | Return signed-in email and role |
| `GET` | `/api/public/routine` | Public | Read/filter routine data |
| `GET` | `/api/public/rooms` | Public | Read room inventory |

## Campus data

### `GET /api/campus-data`

Returns the shared operational datasets. The handler reads up to 3,000 routine and course-offer rows, all rooms/bookings/room blocks, then maps database column names to the client model.

**Success: `200 OK`**

```json
{
  "data": {
    "routine": [
      {
        "id": "r-12",
        "day": "Sunday",
        "department": "CSE",
        "batch": "58A",
        "section": "A",
        "time": "09:00 AM - 10:30 AM",
        "course": "CSE 101",
        "room": "A-101",
        "faculty": "Dr. Rahman"
      }
    ],
    "rooms": [{ "number": "A-101", "type": "Classroom", "capacity": "40", "primaryDept": "CSE" }],
    "bookings": [],
    "offers": [],
    "roomBlocks": []
  }
}
```

**Errors:** `503` if the campus database cannot be read.

### `POST /api/campus-data`

All actions require a signed-in user with `teacher` or `admin` role. The request body contains an `action` discriminator.

#### `routine.update`

Updates a routine row through `update_routine_entry_audited`. `id` is the client ID in `r-<integer>` form. `patch` accepts any subset of the listed string fields.

```json
{
  "action": "routine.update",
  "id": "r-12",
  "patch": { "room": "A-102", "faculty": "Dr. Rahman" }
}
```

Success is `200 OK` with `{ "data": { "updated": true, "entry": { ... } } }`. A schedule clash is `409 Conflict`; invalid input or other database errors return `400`.

#### `booking.create`

`booking` requires non-empty `day`, `time`, `room`, `course`, and `faculty` strings. The API first checks admin room blocks, then calls `create_room_booking_audited`.

```json
{
  "action": "booking.create",
  "booking": {
    "day": "Monday",
    "time": "09:00 AM - 10:30 AM",
    "room": "A-102",
    "course": "CSE 301",
    "faculty": "Dr. Sultana"
  }
}
```

Success is `201 Created` with the saved booking under `data`. A room block or room/faculty schedule clash returns `409 Conflict`. Invalid input or other database errors returns `400`; a room-block lookup failure returns `503`.

#### `booking.delete`

`id` is a string containing a numeric booking ID.

```json
{ "action": "booking.delete", "id": "23" }
```

Success is `200 OK` with `{ "data": { "deleted": true } }`. A valid but missing ID returns `deleted: false`. Invalid IDs return `400`; RPC errors return `400`.

#### `offers.save`

`offers` is the replacement list for the full course-offer dataset. Each item accepts `id` (optional), `code`, `title`, and optional `dept`, `credits`, `semester`, `instructor`, `batch`, `section`, `note` strings. The API saves the current rows to `admin_import_history` before replacement.

```json
{
  "action": "offers.save",
  "offers": [{ "code": "CSE 301", "title": "Database Systems", "dept": "CSE", "batch": "58", "section": "A" }]
}
```

Success is `200 OK` with `{ "data": { "saved": 1 } }`. Invalid payload, snapshot, or replacement errors return `400`.

Other action values return `400` with `Unknown action`. Missing session returns `401`; a non-teacher/non-admin role returns `403`; a cross-origin write returns `403`.

## Admin

### `GET /api/admin`

Admin-only endpoint. Returns at most the newest 100 rows from `academic_audit_log`, including `actor_type`, `actor_id`, action/entity, `before_data`, `after_data`, and `created_at`.

- `200 OK`: `{ "data": [ ...audit rows ] }`
- `401 Unauthorized`: no session
- `403 Forbidden`: session role is not `admin`
- `400 Bad Request`: audit query error
- `503 Service Unavailable`: auth/database setup unavailable

### `POST /api/admin`

Requires an admin session and same-origin request. Every request includes an `action` field.

| Action | Required fields | Effect / success response |
| --- | --- | --- |
| `history.list` | `action` | Returns up to 30 restore points with `id`, `dataset`, `scope`, `createdAt`, `undoneAt` |
| `history.undo` | `id` as a numeric string | Saves the current version, restores the selected snapshot (routine restore uses the audited routine RPC), marks it undone; returns `{ data: { restored: true, dataset, scope } }` |
| `routine.import` | `department`, `entries[]` | Replaces that department's routine; max 5,000 entries. Returns imported count and `historyId` |
| `routine.clear` | `department` | Clears that department after snapshot; returns cleared count and `historyId` |
| `offers.import` | `offers[]` | Replaces all offers after snapshot; max 5,000 entries. Returns imported count and `historyId` |
| `offers.clear` | `action` | Clears offers after snapshot; returns cleared count and `historyId` |
| `classroom.import` | `entries[]` | Replaces all classroom codes after snapshot; max 5,000 entries. Returns imported count and `historyId` |
| `classroom.clear` | `action` | Clears classroom codes after snapshot; returns cleared count and `historyId` |
| `room-block.create` | `roomNumber`, `day`, `timeSlot`, optional `reason` | Creates a block; `day` and `timeSlot` may be `null`. Returns `201 Created` and the block |
| `room-block.delete` | `id` as a numeric string | Deletes a block; returns `{ data: { deleted: true } }` |

Routine entry fields: `day`, `batch`, `time`, `course` are required non-empty strings; `section` defaults to `-`, `room` and `faculty` to empty strings. `day` must be a full English weekday name. Offer import entries require `code` and `title`; other offer fields default to empty strings. Classroom import entries require `id`, `courseCode`, `courseName`, and `batch`; optional contact fields default to empty strings, and category is one of `CSE`, `EEE`, `MATH`, `GED`, `OTHER`.

Common admin errors: `400` for invalid input/database operation, `401` without a session, `403` for non-admin/cross-origin requests, `404` for missing restore history, `409` when a restore point has already been undone or a routine import/restore conflicts, and `503` for unavailable services.

## Classroom codes

### `GET /api/classroom-codes`

Public read endpoint. Returns up to 2,000 rows ordered by batch and course code. Each row uses client fields `id`, `courseCode`, `courseName`, `batch`, `facultyName`, `email`, `code`, `contact`, and `category`. Returns `503` if the classroom-code table/query is unavailable.

### `POST /api/classroom-codes`

Requires `teacher` or `admin` role. Send an `entry`; include `id` to update an existing record, or omit it to create a new UUID-backed row.

```json
{
  "entry": {
    "courseCode": "CSE 301",
    "courseName": "Database Systems",
    "batch": "58 A",
    "facultyName": "Dr. Sultana",
    "email": "faculty@example.edu",
    "code": "join-code",
    "contact": "01XXXXXXXXX",
    "category": "CSE"
  }
}
```

`courseCode` (max 40), `courseName` (max 200), and `batch` (max 80) are required. Contact fields have length limits; email/contact are not format-validated. Success is `201 Created` for create and `200 OK` for update, with the saved row under `data`. Invalid input/database errors return `400`; missing session `401`; insufficient role/cross-origin request `403`; service failure `503`.

### `DELETE /api/classroom-codes`

Requires `teacher` or `admin` role.

```json
{ "id": "classroom-row-id" }
```

Success is `200 OK` with `{ "data": { "deleted": true } }`. Invalid ID returns `400`; missing session `401`; insufficient role/cross-origin request `403`; database error `400`.

## Authentication

### `POST /api/auth/login`

Accepts an email and password (1–256 characters). Supabase Auth signs in first; the handler then requires the resulting account to have `teacher` or `admin` role. Student-role accounts are signed out and receive `403` from this faculty-console login endpoint.

```json
{ "email": "faculty@example.edu", "password": "your-password" }
```

Success is `200 OK` with `{ "data": { "email": "...", "role": "teacher" } }`. Invalid email/password is `401`; no faculty/admin role is `403`; cross-origin is `403`; auth service error is `503`.

### `POST /api/auth/logout`

No JSON body is required. Calls Supabase `signOut()` for the current SSR session and returns `{ "data": { "signedOut": true } }`. Cross-origin is `403`; auth service error is `503`.

### `GET /api/auth/me`

Returns `{ "data": { "email": "...", "role": "teacher" } }` for a signed-in user with an assigned role. No session returns `401`; no role row returns `403`; auth service error returns `503`.

## Public routine and rooms

### `GET /api/public/routine`

Returns published Supabase routine data when configured. With no Supabase config, or when the query errors/returns no rows, it parses bundled `public/data/routine.csv`. Results are cached publicly for 60 seconds. Supabase reads are limited to 2,000 rows.

Optional query parameters perform case-insensitive substring matching:

```text
/api/public/routine?department=CSE&batch=58&day=Sunday&course=Database
```

Supported filters: `department`, `batch`, `section`, `day`, `faculty`, `course`, `room`. Success is `200 OK` with `{ "data": [...], "meta": { "count": n, "source": "supabase|bundled-csv|bundled-csv-fallback" } }`.

### `GET /api/public/rooms`

Returns up to 1,000 Supabase rooms, or parses `public/data/rooms.csv` when Supabase is unconfigured or the query errors/returns no rows. Success is `200 OK` with `{ "data": [...], "meta": { "count": n, "source": "supabase|bundled-csv|bundled-csv-fallback" } }`. Response caching is public for 60 seconds.

## Conflict handling and audit effects

- `routine.update` and admin `routine.import`/`routine.clear`/routine `history.undo` call audited Postgres RPCs.
- `booking.create`/`booking.delete` call audited RPCs.
- PostgreSQL schedule triggers reject same-slot room/faculty conflicts with SQLSTATE `23P01`; these become HTTP `409 Conflict` on routine updates/imports and booking creation.
- Successful audited writes add `academic_audit_log` records with actor, timestamp, entity, and before/after values. `offers.save` and admin offer/classroom imports use `admin_import_history` snapshots for undo, rather than `academic_audit_log` events.
- Room blocks are checked by the booking API before the booking RPC. The database schedule-conflict trigger does not independently evaluate `room_blocks`.

## Related references

- [Detailed database schema](DATABASE_SCHEMA.md)
- [Automated and live test results](../TEST_RESULTS.md)
- [Migration files](../db/migrations/)
