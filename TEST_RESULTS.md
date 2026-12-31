# MU Smart Campus — Automated Test Results

**Observed on:** 1 January 2027  
**Environment:** Node.js 24, Windows workspace  
**Command:** `npm test`

```text
MU SMART CAMPUS — AUTOMATED VERIFICATION

Unit tests (Node.js test runner)
  ✓ parses header CSV and quoted commas
  ✓ parses the supplied free-text course-offer format
  ✓ handles empty CSV input
  ✓ detects same-room routine conflicts
  ✓ detects same-faculty routine conflicts
  ✓ ignores a different slot, the current row, and unassigned faculty
  ✓ checks migration trigger, transaction lock, SQLSTATE 23P01, and audited RPC
  ✓ sends a booking request to the API and accepts the saved response
  ✓ returns the server's HTTP 409 conflict to the caller
  ✓ rejects malformed successful booking responses

Unit test result: 10 passed, 10 total

Integration tests (Jest + Supertest)
  ✓ GET /api/campus-data — returns shared campus data
  ✓ POST /api/campus-data — rejects unauthenticated writes
  ✓ POST /api/campus-data — booking conflict returns 409
  ✓ POST /api/campus-data — booking create returns 201
  ✓ POST /api/campus-data — routine update succeeds
  ✓ POST /api/campus-data — routine conflict returns 409
  ✓ POST /api/campus-data — booking delete uses audited RPC
  ✓ POST /api/campus-data — course offers save
  ✓ GET /api/admin — unauthenticated and non-admin access is rejected
  ✓ GET /api/admin — admin receives audit records
  ✓ POST /api/admin — import history list
  ✓ POST /api/admin — department routine import
  ✓ POST /api/admin — course-offer import
  ✓ POST /api/admin — room-block create and delete
  ✓ GET /api/classroom-codes — returns classroom-code rows
  ✓ POST /api/classroom-codes — rejects unauthenticated writes
  ✓ POST /api/classroom-codes — creates a validated row
  ✓ DELETE /api/classroom-codes — deletes a row for faculty
  ✓ DELETE /api/classroom-codes — rejects unauthenticated writes
  ✓ POST /api/auth/login — invalid credentials are rejected
  ✓ POST /api/auth/login — teacher sign-in succeeds
  ✓ POST /api/auth/logout — clears the session
  ✓ GET /api/auth/me — rejects a missing session
  ✓ GET /api/auth/me — returns the signed-in role
  ✓ GET /api/public/routine — returns filtered bundled CSV data
  ✓ GET /api/public/rooms — returns bundled CSV data

Integration test result: 26 passed, 26 total
Test Suites: 1 passed, 1 total

Combined result: 36 passed, 36 total
```

## Production build

```text
$ npm run build
✓ Client production bundle built
✓ Server bundle built
✓ Nitro output generated
Result: successful
```

## GitHub Actions

`.github/workflows/ci.yml` runs `npm ci`, `npm test`, and `npm run build` on pushes and pull requests to `main`. The workflow uses Node.js 24. These results were observed locally; they do not claim a hosted GitHub Actions run or a live Supabase database test.

## Manual Supabase schema verification

The Supabase SQL Editor results shared on 1 January 2027 showed:

```text
  ✓ public.room_bookings exists
  ✓ public.academic_audit_log exists
  ✓ admin_replace_routine_department_audited exists
  ✓ create_room_booking_audited exists
  ✓ delete_room_booking_audited exists
  ✓ enforce_schedule_no_conflicts exists
  ✓ update_routine_entry_audited exists
  ✓ routine_entries_no_schedule_conflict trigger exists
  ✓ room_bookings_no_schedule_conflict trigger exists

Observed result: migration 0006 functions and conflict triggers are installed.
```

This confirms the schema objects are present. No deliberately conflicting booking or routine write was attempted in the live project during this check.

## Test boundary

Jest + Supertest send HTTP requests through the application's actual TanStack route handlers. Supabase Auth and database clients are mocked, so endpoint status, validation, and request-to-database-call behavior are tested without changing live campus data. PostgreSQL conflict enforcement is checked as a migration contract; the live Supabase schema objects were separately confirmed in the SQL Editor, but a database-backed conflict scenario has not been run.
