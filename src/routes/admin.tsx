import { createFileRoute } from "@tanstack/react-router";
import { AdminShell } from "@/components/layout/AdminShell";
import { AdminOperations } from "@/components/admin/AdminOperations";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin Control · MU Smart Campus" }] }),
  component: AdminPage,
});

function AdminPage() {
  return <AdminShell><AdminOperations /></AdminShell>;
}
