import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/demo-faculty-auth.server";

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ error: "Invalid request origin" }, { status: 403 });
        const input = z.object({ email: z.string().email(), password: z.string().min(1).max(256) }).safeParse(await request.json().catch(() => null));
        if (!input.success) {
          return Response.json({ error: "Invalid credentials" }, { status: 401 });
        }
        try {
          const supabase = getSupabaseServerClient();
          const { data, error } = await supabase.auth.signInWithPassword(input.data);
          if (error || !data.user) return Response.json({ error: "Invalid credentials" }, { status: 401 });
          const { data: roleRow } = await supabase.from("app_user_roles").select("role").eq("auth_user_id", data.user.id).maybeSingle();
          if (!roleRow || !["teacher", "admin"].includes(roleRow.role)) {
            await supabase.auth.signOut();
            return Response.json({ error: "This account cannot access the faculty console" }, { status: 403 });
          }
          return Response.json({ data: { email: data.user.email, role: roleRow.role } });
        } catch {
          return Response.json({ error: "Authentication service is unavailable" }, { status: 503 });
        }
      },
    },
  },
});
