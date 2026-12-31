import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { findScheduleConflict } from "../src/lib/data/scheduleConflicts.ts";

const base = { id: "r1", day: "Monday", time: "09:00-10:30", room: "A-101", faculty: "Dr. Rahman" };

test("detects a room conflict regardless of case and whitespace", () => {
  const conflict = findScheduleConflict(
    { ...base, id: "candidate", room: " a-101 ", faculty: "Dr. Karim" },
    [base],
  );
  assert.equal(conflict.room?.id, "r1");
  assert.equal(conflict.faculty, undefined);
});

test("detects a faculty conflict in the same normalized slot", () => {
  const conflict = findScheduleConflict(
    { ...base, id: "candidate", day: " monday ", time: "09:00-10:30 ", room: "B-202", faculty: " dr. rahman " },
    [base],
  );
  assert.equal(conflict.faculty?.id, "r1");
});

test("ignores other slots, the edited row, and unassigned faculty labels", () => {
  const otherSlot = { ...base, id: "r2", day: "Tuesday" };
  const conflict = findScheduleConflict({ ...base, faculty: "TBA" }, [base, otherSlot]);
  assert.equal(conflict.room, undefined);
  assert.equal(conflict.faculty, undefined);
});

test("migration installs server triggers, serializes slot writes, and rejects conflicts", async () => {
  const sql = await readFile(new URL("../db/migrations/0006_schedule_conflicts_and_audit.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TRIGGER routine_entries_no_schedule_conflict/i);
  assert.match(sql, /CREATE TRIGGER room_bookings_no_schedule_conflict/i);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /USING ERRCODE = '23P01'/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_room_booking_audited/i);
});
