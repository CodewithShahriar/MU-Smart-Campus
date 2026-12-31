import { create } from "zustand";
import type { ClassEntry, RoomInfo, Booking, RoomBlock } from "./types";
import { createBookingRequest } from "./bookingClient";

type EditPatch = Partial<Omit<ClassEntry, "id">>;

interface DataState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  baseRoutine: ClassEntry[];
  rooms: RoomInfo[];
  edits: Record<string, EditPatch>;
  bookings: Booking[];
  roomBlocks: RoomBlock[];
  lastRoutineUpdatedAt: number | null;
  authed: boolean;
  facultyEmail: string | null;
  role: "student" | "teacher" | "admin" | null;
  authChecked: boolean;

  load: (refresh?: boolean) => Promise<void>;
  editEntry: (id: string, patch: EditPatch) => Promise<void>;
  addBooking: (b: Omit<Booking, "id" | "createdAt">) => Promise<Booking>;
  removeBooking: (id: string) => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
}

export const useData = create<DataState>()((set, get) => ({
      loaded: false,
      loading: false,
      error: null,
      baseRoutine: [],
      rooms: [],
      edits: {},
      bookings: [],
      roomBlocks: [],
      lastRoutineUpdatedAt: null,
      authed: false,
      facultyEmail: null,
      role: null,
      authChecked: false,

      load: async (refresh = false) => {
        if (get().loading || (get().loaded && !refresh)) return;
        set({ loading: true, error: null });
        try {
          const response = await fetch("/api/campus-data");
          if (!response.ok) throw new Error("Could not load campus data");
          const { data } = await response.json();
          set({
            baseRoutine: data.routine,
            rooms: data.rooms,
            bookings: data.bookings,
            roomBlocks: data.roomBlocks,
            loaded: true,
            loading: false,
          });
        } catch (e: any) {
          set({ error: e?.message || "Failed to load data", loading: false });
        }
      },

      editEntry: async (id, patch) => {
        const response = await fetch("/api/campus-data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "routine.update", id, patch }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Routine update failed");
        set((s) => ({ baseRoutine: s.baseRoutine.map((entry) => entry.id === id ? { ...entry, ...patch } : entry), lastRoutineUpdatedAt: Date.now() }));
      },

      addBooking: async (b) => {
        const booking = await createBookingRequest(b);
        set((s) => ({ bookings: [...s.bookings, booking], lastRoutineUpdatedAt: Date.now() }));
        return booking;
      },

      removeBooking: async (id) => {
        const response = await fetch("/api/campus-data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "booking.delete", id }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Booking removal failed");
        set((s) => ({ bookings: s.bookings.filter((x) => x.id !== id), lastRoutineUpdatedAt: Date.now() }));
      },

      login: async (email, password) => {
        const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Sign in failed");
        const { data } = result;
        set({ authed: true, facultyEmail: data.email, role: data.role, authChecked: true });
        return true;
      },
      logout: () => { void fetch("/api/auth/logout", { method: "POST" }); set({ authed: false, facultyEmail: null, role: null, authChecked: true }); },
    }));

/** Merged routine: base + edits + bookings-as-entries */
export function useMergedRoutine(): ClassEntry[] {
  const { baseRoutine, bookings } = useData();
  const merged: ClassEntry[] = [...baseRoutine];
  bookings.forEach((b) => {
    merged.push({
      id: b.id,
      day: b.day,
      department: "Booking",
      batch: "Reserved",
      section: "-",
      time: b.time,
      course: b.course,
      room: b.room,
      faculty: b.faculty,
      isBooking: true,
    });
  });
  return merged;
}
