import { createFileRoute } from "@tanstack/react-router";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const supabase = getSupabaseServerClient();
          const { data: { user } } = await supabase.auth.getUser();
          if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
          const { data } = await supabase.from("app_user_roles").select("role").eq("auth_user_id", user.id).maybeSingle();
          if (!data) return Response.json({ error: "No campus role assigned" }, { status: 403 });
          return Response.json({ data: { email: user.email, role: data.role } });
        } catch {
          return Response.json({ error: "Authentication service is unavailable" }, { status: 503 });
        }
      },
    },
  },
});
