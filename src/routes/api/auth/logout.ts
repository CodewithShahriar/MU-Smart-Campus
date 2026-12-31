import { createFileRoute } from "@tanstack/react-router";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/demo-faculty-auth.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ error: "Invalid request origin" }, { status: 403 });
        try {
          await getSupabaseServerClient().auth.signOut();
          return Response.json({ data: { signedOut: true } });
        } catch {
          return Response.json({ error: "Authentication service is unavailable" }, { status: 503 });
        }
      },
    },
  },
});
