import { createFileRoute } from "@tanstack/react-router";
import Papa from "papaparse";
import routineCsv from "../../../../public/data/routine.csv?raw";
import { parseRoutineCSV } from "@/lib/data/utils";
import type { ClassEntry } from "@/lib/data/types";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const Route = createFileRoute("/api/public/routine")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const filters = {
          department: url.searchParams.get("department")?.trim().toLowerCase(),
          batch: url.searchParams.get("batch")?.trim().toLowerCase(),
          section: url.searchParams.get("section")?.trim().toLowerCase(),
          day: url.searchParams.get("day")?.trim().toLowerCase(),
          faculty: url.searchParams.get("faculty")?.trim().toLowerCase(),
          course: url.searchParams.get("course")?.trim().toLowerCase(),
          room: url.searchParams.get("room")?.trim().toLowerCase(),
        };

        const matchesFilters = (entry: ClassEntry) =>
          Object.entries(filters).every(([key, value]) => {
            if (!value) return true;
            const field = entry[key as keyof typeof entry];
            return typeof field === "string" && field.toLowerCase().includes(value);
          });

        let routine: ClassEntry[];
        let source: "supabase" | "bundled-csv" | "bundled-csv-fallback";
        if (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
          const { data, error } = await getSupabaseServerClient()
            .from("routine_entries")
            .select("id, day, department, batch, section, time_slot, course, room, faculty")
            .eq("published", true)
            .order("day")
            .order("time_slot")
            .limit(2000);
          if (error || !data?.length) {
            if (error) console.warn("Supabase routine not ready; using bundled demo data", error.message);
            const parsed = Papa.parse<Record<string, string>>(routineCsv, {
              header: true,
              skipEmptyLines: true,
            });
            routine = parseRoutineCSV(parsed.data);
            source = "bundled-csv-fallback";
          } else {
            routine = data.map((entry) => ({
              id: `r-${entry.id}`,
              day: entry.day,
              department: entry.department,
              batch: entry.batch,
              section: entry.section,
              time: entry.time_slot,
              course: entry.course,
              room: entry.room,
              faculty: entry.faculty,
            }));
            source = "supabase";
          }
        } else {
          const parsed = Papa.parse<Record<string, string>>(routineCsv, {
            header: true,
            skipEmptyLines: true,
          });
          routine = parseRoutineCSV(parsed.data);
          source = "bundled-csv";
        }

        routine = routine.filter(matchesFilters);

        return Response.json(
          { data: routine, meta: { count: routine.length, source } },
          { headers: { "cache-control": "public, max-age=60" } },
        );
      },
    },
  },
});
