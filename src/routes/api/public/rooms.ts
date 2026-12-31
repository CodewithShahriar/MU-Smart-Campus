import { createFileRoute } from "@tanstack/react-router";
import Papa from "papaparse";
import roomsCsv from "../../../../public/data/rooms.csv?raw";
import { parseRoomsCSV } from "@/lib/data/utils";
import type { RoomInfo } from "@/lib/data/types";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const Route = createFileRoute("/api/public/rooms")({
  server: {
    handlers: {
      GET: async () => {
        let rooms: RoomInfo[];
        let source: "supabase" | "bundled-csv" | "bundled-csv-fallback";
        if (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
          const { data, error } = await getSupabaseServerClient()
            .from("campus_rooms")
            .select("room_number, room_type, capacity, primary_department")
            .order("room_number")
            .limit(1000);
          if (error || !data?.length) {
            if (error) console.warn("Supabase rooms not ready; using bundled demo data", error.message);
            const parsed = Papa.parse<Record<string, string>>(roomsCsv, {
              header: true,
              skipEmptyLines: true,
            });
            rooms = parseRoomsCSV(parsed.data);
            source = "bundled-csv-fallback";
          } else {
            rooms = data.map((room) => ({
              number: room.room_number,
              type: room.room_type,
              capacity: room.capacity,
              primaryDept: room.primary_department,
            }));
            source = "supabase";
          }
        } else {
          const parsed = Papa.parse<Record<string, string>>(roomsCsv, {
            header: true,
            skipEmptyLines: true,
          });
          rooms = parseRoomsCSV(parsed.data);
          source = "bundled-csv";
        }

        return Response.json(
          { data: rooms, meta: { count: rooms.length, source } },
          { headers: { "cache-control": "public, max-age=60" } },
        );
      },
    },
  },
});
