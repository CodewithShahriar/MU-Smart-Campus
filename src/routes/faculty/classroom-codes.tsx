import { createFileRoute } from "@tanstack/react-router";
import { FacultyShell } from "@/components/layout/FacultyShell";
import { ClassroomCodes } from "@/components/classroom/ClassroomCodes";

export const Route = createFileRoute("/faculty/classroom-codes")({
  head: () => ({ meta: [{ title: "Manage Classroom Codes · Faculty" }] }),
  component: FacultyClassroomCodesPage,
});

function FacultyClassroomCodesPage() {
  return <FacultyShell><ClassroomCodes canEdit /></FacultyShell>;
}
