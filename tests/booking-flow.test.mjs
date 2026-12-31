import test from "node:test";
import assert from "node:assert/strict";
import { createBookingRequest } from "../src/lib/data/bookingClient.ts";

const booking = { day: "Monday", time: "09:00 AM - 10:30 AM", room: "A-101", course: "CSE 101", faculty: "Dr. Rahman" };

test("sends a room booking to the shared API and returns the saved record", async () => {
  let requestUrl;
  let requestOptions;
  const saved = { ...booking, id: "42", createdAt: 1_798_800_000_000 };
  const result = await createBookingRequest(booking, async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return new Response(JSON.stringify({ data: saved }), { status: 201 });
  });

  assert.equal(requestUrl, "/api/campus-data");
  assert.equal(requestOptions.method, "POST");
  assert.deepEqual(JSON.parse(requestOptions.body), { action: "booking.create", booking });
  assert.deepEqual(result, saved);
});

test("shows the server conflict response and does not treat it as a saved booking", async () => {
  await assert.rejects(
    createBookingRequest(booking, async () => new Response(JSON.stringify({ error: "Schedule conflict: room already booked" }), { status: 409 })),
    /Schedule conflict: room already booked/,
  );
});

test("rejects a malformed successful booking response", async () => {
  await assert.rejects(
    createBookingRequest(booking, async () => new Response(JSON.stringify({ data: {} }), { status: 201 })),
    /did not include a saved booking/,
  );
});
