import { mkdir, readFile, writeFile } from "node:fs/promises";
import Papa from "papaparse";

const root = new URL("../", import.meta.url);
const input = async (path) => readFile(new URL(path, root), "utf8");
const outputDir = new URL("../db/import/", import.meta.url);
await mkdir(outputDir, { recursive: true });

const routineRows = Papa.parse(await input("public/data/routine.csv"), {
  header: true,
  skipEmptyLines: true,
}).data;

const departments = new Set(["CSE", "EEE", "BBA", "LAW", "SWE", "ENG", "ECO", "DSC"]);
function resolveDepartment(rawDepartment, batch, course) {
  const d = (rawDepartment || "").trim().toUpperCase();
  const b = (batch || "").trim().toUpperCase();
  const c = (course || "").trim().toUpperCase();
  if (/CONTEST|WORKSHOP|ACM|WEB PROGRAMMING/.test(b)) return "Events";
  if (departments.has(d)) return d;
  if (/^(P\s*)?ENG(\b|-|\s|$)/.test(c)) return "ENG";
  if (b.startsWith("DSE") || b.startsWith("DSC")) return "DSC";
  for (const code of ["CSE", "EEE", "BBA", "SWE", "LAW"]) {
    if (b.startsWith(code)) return code;
  }
  if (b.startsWith("BSS")) return "ECO";
  if (d.startsWith("BBA")) return "BBA";
  if (d.startsWith("LAW")) return "LAW";
  if (d.startsWith("ECO")) return "ECO";
  if (d.startsWith("EEE")) return /^[0-9]/.test(b) ? "SWE" : "EEE";
  return d || "Other";
}

function getSection(batch) {
  const parenthesized = batch.match(/\d+\s*\(([A-Z]+(?:\+[A-Z]+)*)\)/i);
  if (parenthesized) return parenthesized[1].toUpperCase();
  const direct = batch.match(/\d+\s*([A-Z](?:\+[A-Z])*)/i);
  return direct ? direct[1].toUpperCase() : "-";
}

const routine = routineRows
  .filter((row) => row.Day?.trim())
  .map((row) => {
    const batch = (row["Batch/Section"] || "").replace(/\s+/g, " ").trim();
    const course = (row.Course || "").trim();
    return {
      day: row.Day.trim(),
      department: resolveDepartment(row.Department, batch, course),
      batch,
      section: getSection(batch),
      time_slot: (row.Time || "").trim(),
      course,
      room: (row.Room || "").trim().replace(/_+$/g, "").replace(/\.0+$/, ""),
      faculty: (row.Faculty || "").trim().replace(/_+$/g, ""),
      published: true,
    };
  });

const roomRows = Papa.parse(await input("public/data/rooms.csv"), {
  header: true,
  skipEmptyLines: true,
}).data;
const rooms = roomRows.flatMap((row) =>
  (row["Room Numbers"] || "")
    .split(",")
    .map((number) => number.trim().replace(/_+$/g, "").replace(/\.0+$/, ""))
    .filter(Boolean)
    .map((room_number) => ({
      room_number,
      room_type: (row["Room Type"] || "").trim(),
      capacity: (row.Capacity || "").trim(),
      primary_department: (row["Primary Dept"] || "").trim(),
    })),
);

const offerRows = Papa.parse(await input("public/data/course_offers.csv"), {
  header: true,
  skipEmptyLines: true,
}).data;
const offers = [];
let offerSemester = "";
let offerBatch = "";
let offerSection = "";
for (const row of offerRows) {
  const line = Object.values(row).join(" ").trim();
  const semesterHeader = line.match(/Course Offer List\s*::\s*(.+)$/i);
  if (semesterHeader) {
    offerSemester = semesterHeader[1].trim();
    continue;
  }
  const course = line.match(/^(\d+)\s+([A-Z]{2,}\s*\d{2,4}[A-Z]?)(.*?)(\d+(?:\.\d+)?)\s*$/i);
  if (course) {
    const code = course[2].trim();
    offers.push({ code, title: course[3].trim().replace(/^[-:\s]+/, ""), credits: course[4], department: code.match(/^[A-Z]+/i)?.[0] || "", semester: offerSemester, instructor: "", batch: offerBatch, section: offerSection, note: "" });
    continue;
  }
  const group = line.match(/^(\d{1,3}(?:st|nd|rd|th)?)(?:\s+([A-Z+]+))?(?:\s+.*)?$/i);
  if (group) { offerBatch = group[1]; offerSection = group[2] || ""; }
}

const classroomCsv = (await input("public/data/classroom_codes.csv")).split(/\r?\n/).slice(1).join("\n");
const classroomRows = Papa.parse(classroomCsv, { header: true, skipEmptyLines: true }).data;
const classroomCodes = classroomRows
  .filter((row) => row["Course Code"]?.trim() && row["Course Name"]?.trim() && row.Batch?.trim())
  .map((row, index) => {
    const courseCode = row["Course Code"].trim();
    const prefix = courseCode.match(/^[A-Z]+/i)?.[0]?.toUpperCase() || "OTHER";
    const category = ["CSE", "EEE", "MATH", "GED"].includes(prefix) ? prefix : "OTHER";
    return {
      id: `cc-${index + 1}`,
      course_code: courseCode,
      course_name: row["Course Name"].trim(),
      batch: row.Batch.trim(),
      faculty_name: (row["Faculty Name"] || "").trim(),
      email: (row.Email || "").trim(),
      classroom_code: (row["Google Class room link/ code"] || "").trim(),
      contact: (row["Contact no."] || "").trim(),
      category,
    };
  });

await writeFile(new URL("routine_entries.csv", outputDir), Papa.unparse(routine), "utf8");
await writeFile(new URL("campus_rooms.csv", outputDir), Papa.unparse(rooms), "utf8");
await writeFile(new URL("course_offers.csv", outputDir), Papa.unparse(offers), "utf8");
await writeFile(new URL("classroom_codes.csv", outputDir), Papa.unparse(classroomCodes), "utf8");
console.log(`Prepared ${routine.length} routine rows, ${rooms.length} room rows, ${offers.length} course offers, and ${classroomCodes.length} classroom-code rows in db/import/`);
