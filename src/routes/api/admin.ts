import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { replaceCourseOfferRows } from "@/lib/supabase/course-offers.server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/demo-faculty-auth.server";

async function requireAdmin(request: Request) {
  if (!isSameOrigin(request)) return { error: "Invalid request origin", status: 403 as const };
  const userClient = getSupabaseServerClient();
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return { error: "Sign in required", status: 401 as const };
  const { data } = await userClient.from("app_user_roles").select("role").eq("auth_user_id", user.id).maybeSingle();
  if (data?.role !== "admin") return { error: "Admin access required", status: 403 as const };
  return { user, role: data.role };
}

const routineEntry = z.object({
  day: z.string().min(1), batch: z.string().min(1), section: z.string().default("-"),
  time: z.string().min(1), course: z.string().min(1), room: z.string().default(""), faculty: z.string().default(""),
});
const offerEntry = z.object({
  code: z.string().min(1), title: z.string().min(1), department: z.string().default(""), credits: z.string().default(""),
  semester: z.string().default(""), instructor: z.string().default(""), batch: z.string().default(""), section: z.string().default(""), note: z.string().default(""),
});
const classroomEntry = z.object({
  id: z.string().min(1), courseCode: z.string().min(1), courseName: z.string().min(1), batch: z.string().min(1),
  facultyName: z.string().default(""), email: z.string().default(""), code: z.string().default(""), contact: z.string().default(""),
  category: z.enum(["CSE", "EEE", "MATH", "GED", "OTHER"]).default("OTHER"),
});

async function readRows(db: ReturnType<typeof getSupabaseAdminClient>, dataset: "routine" | "offers" | "classroom", scope: string) {
  if (dataset === "routine") {
    const query = db.from("routine_entries").select("*");
    const { data, error } = scope === "*" ? await query : await query.eq("department", scope);
    if (error) throw error;
    return data;
  }
  const table = dataset === "offers" ? "course_offers" : "classroom_codes";
  const { data, error } = await db.from(table).select("*");
  if (error) throw error;
  return data;
}

async function saveSnapshot(db: ReturnType<typeof getSupabaseAdminClient>, dataset: "routine" | "offers" | "classroom", scope: string, rows: unknown[], actorId: string) {
  const { data, error } = await db.from("admin_import_history").insert({ dataset, scope, snapshot: rows, created_by: actorId }).select("id").single();
  if (error) throw error;
  return data.id as number;
}

async function replaceRows(db: ReturnType<typeof getSupabaseAdminClient>, dataset: "routine" | "offers" | "classroom", scope: string, rows: unknown[], actorId: string) {
  if (dataset === "routine") return db.rpc("admin_replace_routine_department_audited", {
    p_department: scope, p_entries: rows, p_actor_id: actorId, p_actor_type: "admin",
  });
  if (dataset === "offers") return replaceCourseOfferRows(rows as Record<string, unknown>[]);
  return db.rpc("admin_replace_classroom_codes", { p_entries: rows });
}

export const Route = createFileRoute("/api/admin")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const auth = await requireAdmin(request);
          if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
          const { data, error } = await getSupabaseAdminClient()
            .from("academic_audit_log")
            .select("id,actor_type,actor_id,action,entity_type,entity_id,before_data,after_data,created_at")
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) return Response.json({ error: error.message }, { status: 400 });
          return Response.json({ data });
        } catch (error) {
          console.error("Audit log read failed", error);
          return Response.json({ error: "Audit log is unavailable" }, { status: 503 });
        }
      },
      POST: async ({ request }) => {
        try {
          const auth = await requireAdmin(request);
          if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
          const body = await request.json().catch(() => null);
          if (!body || typeof body !== "object") return Response.json({ error: "Invalid request body" }, { status: 400 });
          const db = getSupabaseAdminClient();

          if (body.action === "history.list") {
            const { data, error } = await db.from("admin_import_history").select("id,dataset,scope,created_at,undone_at").order("created_at", { ascending: false }).limit(30);
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: data.map((item) => ({ id: String(item.id), dataset: item.dataset, scope: item.scope, createdAt: item.created_at, undoneAt: item.undone_at })) });
          }

          if (body.action === "history.undo") {
            const parsed = z.object({ action: z.literal("history.undo"), id: z.string().regex(/^\d+$/) }).safeParse(body);
            if (!parsed.success) return Response.json({ error: "Invalid history id" }, { status: 400 });
            const { data: item, error } = await db.from("admin_import_history").select("id,dataset,scope,snapshot,undone_at").eq("id", Number(parsed.data.id)).maybeSingle();
            if (error || !item) return Response.json({ error: "Saved version was not found" }, { status: 404 });
            if (item.undone_at) return Response.json({ error: "This version was already restored" }, { status: 409 });
            const dataset = item.dataset as "routine" | "offers" | "classroom";
            const current = await readRows(db, dataset, item.scope);
            await saveSnapshot(db, dataset, item.scope, current, auth.user.id);
            const restored = await replaceRows(db, dataset, item.scope, item.snapshot as unknown[], auth.user.email || auth.user.id);
            if (restored.error) {
              const status = "code" in restored.error && restored.error.code === "23P01" ? 409 : 400;
              return Response.json({ error: restored.error.message }, { status });
            }
            const { error: markError } = await db.from("admin_import_history").update({ undone_at: new Date().toISOString() }).eq("id", item.id);
            if (markError) return Response.json({ error: markError.message }, { status: 400 });
            return Response.json({ data: { restored: true, dataset, scope: item.scope } });
          }

          if (body.action === "routine.import") {
            const input = z.object({ action: z.literal("routine.import"), department: z.string().min(1), entries: z.array(routineEntry).min(1).max(5000) }).safeParse(body);
            if (!input.success) return Response.json({ error: "Routine file has no valid entries" }, { status: 400 });
            const rows = input.data.entries.map((entry) => ({ day: entry.day, batch: entry.batch, section: entry.section, time_slot: entry.time, course: entry.course, room: entry.room, faculty: entry.faculty }));
            if (!rows.length || rows.some((row) => !["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].includes(row.day))) return Response.json({ error: "Routine includes an unsupported day or no class rows" }, { status: 400 });
            const previous = await readRows(db, "routine", input.data.department);
            const historyId = await saveSnapshot(db, "routine", input.data.department, previous, auth.user.id);
            const { data, error } = await db.rpc("admin_replace_routine_department_audited", {
              p_department: input.data.department, p_entries: rows, p_actor_id: auth.user.email || auth.user.id, p_actor_type: auth.role,
            });
            if (error) return Response.json({ error: error.message }, { status: error.code === "23P01" ? 409 : 400 });
            return Response.json({ data: { imported: data, department: input.data.department, historyId } });
          }

          if (body.action === "routine.clear") {
            const input = z.object({ action: z.literal("routine.clear"), department: z.string().min(1) }).safeParse(body);
            if (!input.success) return Response.json({ error: "Choose a department to reset" }, { status: 400 });
            const previous = await readRows(db, "routine", input.data.department);
            const historyId = await saveSnapshot(db, "routine", input.data.department, previous, auth.user.id);
            const { error } = await db.rpc("admin_replace_routine_department_audited", {
              p_department: input.data.department, p_entries: [], p_actor_id: auth.user.email || auth.user.id, p_actor_type: auth.role,
            });
            if (error) return Response.json({ error: error.message }, { status: error.code === "23P01" ? 409 : 400 });
            return Response.json({ data: { cleared: previous.length, department: input.data.department, historyId } });
          }

          if (body.action === "offers.import") {
            const input = z.object({ action: z.literal("offers.import"), offers: z.array(offerEntry).min(1).max(5000) }).safeParse(body);
            if (!input.success) return Response.json({ error: "Course-offer file has no valid rows" }, { status: 400 });
            const previous = await readRows(db, "offers", "*");
            const historyId = await saveSnapshot(db, "offers", "*", previous, auth.user.id);
            const { data, error } = await replaceCourseOfferRows(input.data.offers);
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { imported: data, historyId } });
          }

          if (body.action === "offers.clear") {
            const previous = await readRows(db, "offers", "*");
            const historyId = await saveSnapshot(db, "offers", "*", previous, auth.user.id);
            const { error } = await replaceCourseOfferRows([]);
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { cleared: previous.length, historyId } });
          }

          if (body.action === "classroom.import") {
            const input = z.object({ action: z.literal("classroom.import"), entries: z.array(classroomEntry).min(1).max(5000) }).safeParse(body);
            if (!input.success) return Response.json({ error: "Classroom-code file has no valid rows" }, { status: 400 });
            const rows = input.data.entries.map((entry) => ({ id: entry.id, course_code: entry.courseCode, course_name: entry.courseName, batch: entry.batch, faculty_name: entry.facultyName, email: entry.email, classroom_code: entry.code, contact: entry.contact, category: entry.category }));
            const previous = await readRows(db, "classroom", "*");
            const historyId = await saveSnapshot(db, "classroom", "*", previous, auth.user.id);
            const { data, error } = await db.rpc("admin_replace_classroom_codes", { p_entries: rows });
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { imported: data, historyId } });
          }

          if (body.action === "classroom.clear") {
            const previous = await readRows(db, "classroom", "*");
            const historyId = await saveSnapshot(db, "classroom", "*", previous, auth.user.id);
            const { error } = await db.rpc("admin_replace_classroom_codes", { p_entries: [] });
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { cleared: previous.length, historyId } });
          }

          if (body.action === "room-block.create") {
            const input = z.object({ action: z.literal("room-block.create"), roomNumber: z.string().min(1), day: z.enum(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).nullable(), timeSlot: z.string().nullable(), reason: z.string().max(300).default("") }).safeParse(body);
            if (!input.success) return Response.json({ error: "Invalid room block" }, { status: 400 });
            const { data, error } = await db.from("room_blocks").insert({ room_number: input.data.roomNumber, day: input.data.day, time_slot: input.data.timeSlot, reason: input.data.reason, created_by: auth.user.id }).select("id,room_number,day,time_slot,reason,created_at").single();
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { id: String(data.id), roomNumber: data.room_number, day: data.day, timeSlot: data.time_slot, reason: data.reason, createdAt: data.created_at } }, { status: 201 });
          }

          if (body.action === "room-block.delete") {
            const input = z.object({ action: z.literal("room-block.delete"), id: z.string().regex(/^\d+$/) }).safeParse(body);
            if (!input.success) return Response.json({ error: "Invalid room block id" }, { status: 400 });
            const { error } = await db.from("room_blocks").delete().eq("id", Number(input.data.id));
            if (error) return Response.json({ error: error.message }, { status: 400 });
            return Response.json({ data: { deleted: true } });
          }

          return Response.json({ error: "Unknown admin operation" }, { status: 400 });
        } catch (error) {
          console.error("Admin operation failed", error);
          return Response.json({ error: "Admin operation could not be completed. Check migration 0004 and Supabase configuration." }, { status: 503 });
        }
      },
    },
  },
});
