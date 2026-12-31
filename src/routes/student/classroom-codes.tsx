import { createFileRoute } from "@tanstack/react-router";
import { StudentShell } from "@/components/layout/StudentShell";
import { ClassroomCodes } from "@/components/classroom/ClassroomCodes";

export const Route = createFileRoute("/student/classroom-codes")({
  head: () => ({ meta: [{ title: "Classroom Codes · Student" }] }),
  component: StudentClassroomCodesPage,
});

function StudentClassroomCodesPage() {
  return <StudentShell><ClassroomCodes /></StudentShell>;
}
