import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { replaceCourseOfferRows } from "@/lib/supabase/course-offers.server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/demo-faculty-auth.server";

async function requireRole(request: Request, roles: string[]) {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return { error: "Sign in required", status: 401 as const };
  const { data } = await client.from("app_user_roles").select("role").eq("auth_user_id", user.id).maybeSingle();
  if (!data || !roles.includes(data.role)) return { error: "Permission denied", status: 403 as const };
  return { user, role: data.role };
}

export const Route = createFileRoute("/api/campus-data")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const db = getSupabaseAdminClient();
          const [routine, rooms, bookings, offers, roomBlocks] = await Promise.all([
            db.from("routine_entries").select("id,day,department,batch,section,time_slot,course,room,faculty").eq("published", true).order("id").limit(3000),
            db.from("campus_rooms").select("room_number,room_type,capacity,primary_department").order("room_number"),
            db.from("room_bookings").select("id,day,time_slot,room_number,course,faculty,created_at").order("created_at"),
            db.from("course_offers").select("id,code,title,department,credits,semester,instructor,batch,section,note").order("id").limit(3000),
            db.from("room_blocks").select("id,room_number,day,time_slot,reason,created_at").order("created_at", { ascending: false }),
          ]);
          const error = routine.error || rooms.error || bookings.error || offers.error || roomBlocks.error;
          if (error) throw error;
          return Response.json({ data: {
            routine: routine.data.map((r) => ({ id: `r-${r.id}`, day: r.day, department: r.department, batch: r.batch, section: r.section, time: r.time_slot, course: r.course, room: r.room, faculty: r.faculty })),
            rooms: rooms.data.map((r) => ({ number: r.room_number, type: r.room_type, capacity: r.capacity, primaryDept: r.primary_department })),
            bookings: bookings.data.map((b) => ({ id: String(b.id), day: b.day, time: b.time_slot, room: b.room_number, course: b.course, faculty: b.faculty, createdAt: Date.parse(b.created_at) })),
            offers: offers.data.map((o) => ({ id: String(o.id), code: o.code, title: o.title, dept: o.department, credits: o.credits, semester: o.semester, instructor: o.instructor, batch: o.batch, section: o.section, note: o.note })),
            roomBlocks: roomBlocks.data.map((b) => ({ id: String(b.id), roomNumber: b.room_number, day: b.day, timeSlot: b.time_slot, reason: b.reason, createdAt: b.created_at })),
          }}, { headers: { "Cache-Control": "no-store, max-age=0" } });
        } catch (error) {
          console.error("Campus data read failed", error);
          return Response.json({ error: "Campus database is not configured or unavailable" }, { status: 503 });
        }
      },
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ error: "Invalid request origin" }, { status: 403 });
        const auth = await requireRole(request, ["teacher", "admin"]);
        if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") return Response.json({ error: "Invalid request" }, { status: 400 });
        const db = getSupabaseAdminClient();
        if (body.action === "routine.update") {
          const input = z.object({ id: z.string().regex(/^r-\d+$/), patch: z.object({ day: z.string(), department: z.string(), batch: z.string(), section: z.string(), time: z.string(), course: z.string(), room: z.string(), faculty: z.string() }).partial() }).safeParse(body);
          if (!input.success) return Response.json({ error: "Invalid routine update" }, { status: 400 });
          const { id, patch } = input.data;
          const columns = { day: "day", department: "department", batch: "batch", section: "section", time: "time_slot", course: "course", room: "room", faculty: "faculty" } as const;
          const update = Object.fromEntries(Object.entries(patch).map(([key, value]) => [columns[key as keyof typeof columns], value]));
          const { data, error } = await db.rpc("update_routine_entry_audited", {
            p_entry_id: Number(id.slice(2)), p_patch: update, p_actor_id: auth.user.email || auth.user.id, p_actor_type: auth.role,
          });
          if (error) return Response.json({ error: error.message }, { status: error.code === "23P01" ? 409 : 400 });
          return Response.json({ data: { updated: true, entry: data } });
        }
        if (body.action === "booking.create") {
          const input = z.object({ day: z.string().min(1), time: z.string().min(1), room: z.string().min(1), course: z.string().min(1), faculty: z.string().min(1) }).safeParse(body.booking);
          if (!input.success) return Response.json({ error: "Invalid booking" }, { status: 400 });
          const { data: blocks, error: blockError } = await db.from("room_blocks").select("day,time_slot").eq("room_number", input.data.room);
          if (blockError) return Response.json({ error: "Could not verify room availability" }, { status: 503 });
          if (blocks.some((block) => (!block.day || block.day === input.data.day) && (!block.time_slot || block.time_slot === input.data.time))) {
            return Response.json({ error: `Room ${input.data.room} is marked unavailable for this day and time` }, { status: 409 });
          }
          const { data, error } = await db.rpc("create_room_booking_audited", {
            p_day: input.data.day, p_time_slot: input.data.time, p_room_number: input.data.room,
            p_course: input.data.course, p_faculty: input.data.faculty, p_actor_id: auth.user.email || auth.user.id, p_actor_type: auth.role,
          });
          if (error) return Response.json({ error: error.message }, { status: error.code === "23P01" ? 409 : 400 });
          if (!data) return Response.json({ error: "Booking could not be created" }, { status: 500 });
          return Response.json({ data: { id: String(data.id), day: data.day, time: data.time_slot, room: data.room_number, course: data.course, faculty: data.faculty, createdAt: Date.parse(data.created_at) } }, { status: 201 });
        }
        if (body.action === "booking.delete") {
          const id = z.string().regex(/^\d+$/).safeParse(body.id);
          if (!id.success) return Response.json({ error: "Invalid booking id" }, { status: 400 });
          const { data, error } = await db.rpc("delete_room_booking_audited", {
            p_booking_id: Number(id.data), p_actor_id: auth.user.email || auth.user.id, p_actor_type: auth.role,
          });
          return error ? Response.json({ error: error.message }, { status: 400 }) : Response.json({ data: { deleted: Boolean(data) } });
        }
        if (body.action === "offers.save") {
          const input = z.object({ offers: z.array(z.object({ id: z.string().optional(), code: z.string(), title: z.string(), dept: z.string().optional(), credits: z.string().optional(), semester: z.string().optional(), instructor: z.string().optional(), batch: z.string().optional(), section: z.string().optional(), note: z.string().optional() })) }).safeParse(body);
          if (!input.success) return Response.json({ error: "Invalid course offers" }, { status: 400 });
          const rows = input.data.offers.map(({ code, title, dept, credits, semester, instructor, batch, section, note }) => ({ code, title, department: dept || "", credits: credits || "", semester: semester || "", instructor: instructor || "", batch: batch || "", section: section || "", note: note || "" }));
          const { data: previous, error: readError } = await db.from("course_offers").select("*");
          if (readError) return Response.json({ error: readError.message }, { status: 400 });
          const { error: historyError } = await db.from("admin_import_history").insert({ dataset: "offers", scope: "*", snapshot: previous, created_by: auth.user.id });
          if (historyError) return Response.json({ error: `Could not save a restore point: ${historyError.message}` }, { status: 400 });
          const { data: saved, error } = await replaceCourseOfferRows(rows);
          return error ? Response.json({ error: error.message }, { status: 400 }) : Response.json({ data: { saved } });
        }
        return Response.json({ error: "Unknown action" }, { status: 400 });
      },
    },
  },
});
