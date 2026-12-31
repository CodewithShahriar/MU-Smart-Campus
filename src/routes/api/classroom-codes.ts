import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/demo-faculty-auth.server";

const entrySchema = z.object({
  courseCode: z.string().trim().min(1).max(40),
  courseName: z.string().trim().min(1).max(200),
  batch: z.string().trim().min(1).max(80),
  facultyName: z.string().trim().max(160).default(""),
  email: z.string().trim().max(200).default(""),
  code: z.string().trim().max(500).default(""),
  contact: z.string().trim().max(60).default(""),
  category: z.enum(["CSE", "EEE", "MATH", "GED", "OTHER"]).default("OTHER"),
});

async function requireFaculty(request: Request) {
  if (!isSameOrigin(request)) return { error: "Invalid request origin", status: 403 as const };
  const supabase = getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in required", status: 401 as const };
  const { data } = await supabase.from("app_user_roles").select("role").eq("auth_user_id", user.id).maybeSingle();
  if (!data || !["teacher", "admin"].includes(data.role)) return { error: "Teacher or admin access required", status: 403 as const };
  return { user };
}

const dbToEntry = (row: Record<string, unknown>) => ({
  id: String(row.id),
  courseCode: String(row.course_code ?? ""),
  courseName: String(row.course_name ?? ""),
  batch: String(row.batch ?? ""),
  facultyName: String(row.faculty_name ?? ""),
  email: String(row.email ?? ""),
  code: String(row.classroom_code ?? ""),
  contact: String(row.contact ?? ""),
  category: row.category as "CSE" | "EEE" | "MATH" | "GED" | "OTHER",
});

export const Route = createFileRoute("/api/classroom-codes")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { data, error } = await getSupabaseAdminClient()
            .from("classroom_codes")
            .select("id,course_code,course_name,batch,faculty_name,email,classroom_code,contact,category")
            .order("batch")
            .order("course_code")
            .limit(2000);
          if (error) throw error;
          return Response.json({ data: data.map(dbToEntry) });
        } catch (error) {
          console.error("Classroom codes read failed", error);
          return Response.json({ error: "Classroom code database is unavailable. Check migration 0003 and Supabase configuration." }, { status: 503 });
        }
      },
      POST: async ({ request }) => {
        try {
          const auth = await requireFaculty(request);
          if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
          const body = await request.json().catch(() => null);
          const parsed = z.object({ id: z.string().optional(), entry: entrySchema }).safeParse(body);
          if (!parsed.success) return Response.json({ error: "Check the required course, batch, and contact fields." }, { status: 400 });

          const entry = parsed.data.entry;
          const values = {
            course_code: entry.courseCode,
            course_name: entry.courseName,
            batch: entry.batch,
            faculty_name: entry.facultyName,
            email: entry.email,
            classroom_code: entry.code,
            contact: entry.contact,
            category: entry.category,
            updated_at: new Date().toISOString(),
          };
          const db = getSupabaseAdminClient();
          const query = parsed.data.id
            ? db.from("classroom_codes").update(values).eq("id", parsed.data.id)
            : db.from("classroom_codes").insert({ id: crypto.randomUUID(), ...values });
          const { data, error } = await query.select("id,course_code,course_name,batch,faculty_name,email,classroom_code,contact,category").single();
          if (error) return Response.json({ error: error.message }, { status: 400 });
          return Response.json({ data: dbToEntry(data) }, { status: parsed.data.id ? 200 : 201 });
        } catch (error) {
          console.error("Classroom code save failed", error);
          return Response.json({ error: "Could not save this classroom entry." }, { status: 503 });
        }
      },
      DELETE: async ({ request }) => {
        try {
          const auth = await requireFaculty(request);
          if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
          const body = await request.json().catch(() => null);
          const parsed = z.object({ id: z.string().min(1) }).safeParse(body);
          if (!parsed.success) return Response.json({ error: "Invalid classroom entry id." }, { status: 400 });
          const { error } = await getSupabaseAdminClient().from("classroom_codes").delete().eq("id", parsed.data.id);
          if (error) return Response.json({ error: error.message }, { status: 400 });
          return Response.json({ data: { deleted: true } });
        } catch (error) {
          console.error("Classroom code delete failed", error);
          return Response.json({ error: "Could not delete this classroom entry." }, { status: 503 });
        }
      },
    },
  },
});
