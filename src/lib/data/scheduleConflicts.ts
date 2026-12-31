export type ScheduledItem = {
  id: string;
  day: string;
  time: string;
  room?: string;
  faculty?: string;
  course?: string;
  batch?: string;
};

export type ScheduleConflict = {
  room?: ScheduledItem;
  faculty?: ScheduledItem;
};

const normalized = (value: string | undefined) => (value || "").trim().toLocaleLowerCase();
const normalizedRoom = (value: string | undefined) => (value || "").trim().toLocaleUpperCase();
const unknownFaculty = new Set(["", "tba", "to be announced", "n/a", "na", "-"]);

/** UI feedback helper. The database trigger remains the final conflict authority. */
export function findScheduleConflict(
  candidate: ScheduledItem,
  entries: readonly ScheduledItem[],
  excludeId = candidate.id,
): ScheduleConflict {
  const sameSlot = entries.filter(
    (entry) => entry.id !== excludeId && normalized(entry.day) === normalized(candidate.day) && normalized(entry.time) === normalized(candidate.time),
  );
  const roomKey = normalizedRoom(candidate.room);
  const facultyKey = normalized(candidate.faculty);

  return {
    room: roomKey ? sameSlot.find((entry) => normalizedRoom(entry.room) === roomKey) : undefined,
    faculty: unknownFaculty.has(facultyKey)
      ? undefined
      : sameSlot.find((entry) => normalized(entry.faculty) === facultyKey && !unknownFaculty.has(normalized(entry.faculty))),
  };
}
