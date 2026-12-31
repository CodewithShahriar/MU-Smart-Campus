export type BookingInput = {
  day: string;
  time: string;
  room: string;
  course: string;
  faculty: string;
};

export type SavedBooking = BookingInput & { id: string; createdAt: number };

export async function createBookingRequest(
  booking: BookingInput,
  request: typeof fetch = fetch,
): Promise<SavedBooking> {
  const response = await request("/api/campus-data", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "booking.create", booking }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Booking failed");
  if (!result.data?.id) throw new Error("Booking response did not include a saved booking");
  return result.data as SavedBooking;
}
