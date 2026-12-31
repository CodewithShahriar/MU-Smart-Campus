import { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import { Ban, FileUp, LockKeyhole, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DAYS, TIME_SLOTS, type ClassEntry, type RoomBlock } from "@/lib/data/types";
import { useData } from "@/lib/data/store";
import { useInitData } from "@/lib/data/useInit";
import { parseRoutineCSV } from "@/lib/data/utils";
import { parseCourseOfferText, type CourseOffer } from "@/lib/data/courseOffers";

type PdfItem = { str?: string; transform?: number[]; width?: number };
type ImportFileType = "routine" | "offers" | "classroom";
type OfferImport = Pick<CourseOffer, "code" | "title" | "dept" | "credits" | "semester" | "instructor" | "batch" | "section" | "note">;
type ClassroomImport = { id: string; courseCode: string; courseName: string; batch: string; facultyName: string; email: string; code: string; contact: string; category: "CSE" | "EEE" | "MATH" | "GED" | "OTHER" };
type HistoryItem = { id: string; dataset: "routine" | "offers" | "classroom"; scope: string; createdAt: string; undoneAt: string | null };
type AuditItem = { id: number; actor_type: string; actor_id: string; action: string; entity_type: string; entity_id: string; before_data: unknown; after_data: unknown; created_at: string };
const BLOCK_DAYS = [...DAYS, "Friday", "Saturday"];

async function readPdfRows(file: File) {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const rows: string[][] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines = new Map<number, PdfItem[]>();
    for (const item of content.items as PdfItem[]) {
      if (!item.str?.trim() || !item.transform) continue;
      const y = Math.round(item.transform[5] / 2) * 2;
      lines.set(y, [...(lines.get(y) || []), item]);
    }
    for (const [, items] of [...lines.entries()].sort((a, b) => b[0] - a[0])) {
      const ordered = items.sort((a, b) => (a.transform?.[4] || 0) - (b.transform?.[4] || 0));
      const cells: string[] = [];
      let cell = "";
      let endX = 0;
      for (const item of ordered) {
        const x = item.transform?.[4] || 0;
        const gap = x - endX;
        if (cell && gap > 27) { cells.push(cell.trim()); cell = item.str || ""; }
        else cell += `${cell ? " " : ""}${item.str || ""}`;
        endX = x + (item.width || (item.str?.length || 0) * 5);
      }
      if (cell.trim()) cells.push(cell.trim());
      if (cells.length) rows.push(cells);
    }
    page.cleanup();
  }
  await document.cleanup();
  return rows;
}

function headerIndex(headers: string[], needles: string[]) {
  return headers.findIndex((header) => needles.some((needle) => header.replace(/[^a-z0-9]/g, "").includes(needle)));
}

async function parseRoutineFile(file: File): Promise<ClassEntry[]> {
  let rows: Array<Record<string, string>>;
  if (file.name.toLowerCase().endsWith(".pdf")) {
    const table = await readPdfRows(file);
    const h = table.findIndex((row) => row.some((cell) => /\bday\b/i.test(cell)) && row.some((cell) => /course/i.test(cell)));
    if (h < 0) throw new Error("PDF-এ Day ও Course header পাওয়া যায়নি। PDF-টি text/table format-এ export করে আবার চেষ্টা করুন, অথবা CSV দিন।");
    const headers = table[h].map((cell) => cell.toLowerCase());
    const indexes = {
      day: headerIndex(headers, ["day"]), department: headerIndex(headers, ["department", "dept"]),
      batch: headerIndex(headers, ["batchsection", "batch"]), time: headerIndex(headers, ["time", "timeslot"]),
      course: headerIndex(headers, ["course"]), room: headerIndex(headers, ["room"]), faculty: headerIndex(headers, ["faculty", "teacher"]),
    };
    const cell = (row: string[], index: number) => index < 0 ? "" : row[index] || "";
    rows = table.slice(h + 1).map((row) => ({
      Day: cell(row, indexes.day), Department: cell(row, indexes.department), "Batch/Section": cell(row, indexes.batch),
      Time: cell(row, indexes.time), Course: cell(row, indexes.course), Room: cell(row, indexes.room), Faculty: cell(row, indexes.faculty),
    }));
  } else {
    const parsed = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true });
    rows = parsed.data;
  }
  const dayNames = new Map([["sun", "Sunday"], ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"]]);
  const entries = parseRoutineCSV(rows).map((entry) => ({ ...entry, day: dayNames.get(entry.day.trim().slice(0, 3).toLowerCase()) || entry.day }));
  if (!entries.length) throw new Error("Routine file থেকে কোনো class row পড়া যায়নি। CSV header Day, Department, Batch/Section, Time, Course, Room, Faculty রাখুন।");
  return entries;
}

async function parseOfferFile(file: File): Promise<OfferImport[]> {
  const text = file.name.toLowerCase().endsWith(".pdf")
    ? (await readPdfRows(file)).map((row) => row.join(" ")).join("\n")
    : await file.text();
  let result: OfferImport[];
  if (file.name.toLowerCase().endsWith(".csv")) {
    const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
    const key = (row: Record<string, string>, names: string[]) => {
      const entry = Object.entries(row).find(([header]) => names.includes(header.toLowerCase().replace(/[^a-z0-9]/g, "")));
      return entry?.[1]?.trim() || "";
    };
    result = parsed.data.map((row) => ({
      code: key(row, ["code", "coursecode"]), title: key(row, ["title", "coursename", "course"]),
      dept: key(row, ["department", "dept"]), credits: key(row, ["credits", "credit"]),
      semester: key(row, ["semester", "term"]), instructor: key(row, ["instructor", "faculty", "teacher"]),
      batch: key(row, ["batch"]), section: key(row, ["section"]), note: key(row, ["note"]),
    })).filter((row) => row.code && row.title);
  } else {
    result = parseCourseOfferText(text).filter((row) => row.code && row.title);
  }
  if (!result.length) throw new Error("Course-offer file থেকে কোনো row পড়া যায়নি। PDF হলে text-based export ব্যবহার করুন; CSV-তে Code ও Title বা Course Code ও Course Name header দিন।");
  return result;
}

async function parseClassroomFile(file: File): Promise<ClassroomImport[]> {
  const text = (await file.text()).split(/\r?\n/).slice(1).join("\n");
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  const get = (row: Record<string, string>, names: string[]) => {
    const item = Object.entries(row).find(([header]) => names.includes(header.toLowerCase().replace(/[^a-z0-9]/g, "")));
    return item?.[1]?.trim() || "";
  };
  const entries = parsed.data.map((row, index) => {
    const courseCode = get(row, ["coursecode"]);
    const courseName = get(row, ["coursename"]);
    const batch = get(row, ["batch", "batchsection"]);
    const prefix = courseCode.match(/^[A-Z]+/i)?.[0]?.toUpperCase() || "OTHER";
    const category = ["CSE", "EEE", "MATH", "GED"].includes(prefix) ? prefix as ClassroomImport["category"] : "OTHER";
    return {
      id: `cc-${index + 1}`, courseCode, courseName, batch,
      facultyName: get(row, ["facultyname", "faculty", "teacher"]), email: get(row, ["email"]),
      code: get(row, ["googleclassroomlinkcode", "classroomcode", "code", "link"]),
      contact: get(row, ["contactno", "contact", "mobile", "phone"]), category,
    };
  }).filter((entry) => entry.courseCode && entry.courseName && entry.batch);
  if (!entries.length) throw new Error("Classroom-code CSV থেকে কোনো valid row পাওয়া যায়নি। Header-এ Course Code, Course Name, Batch রাখুন।");
  return entries;
}

async function adminPost(payload: unknown) {
  const response = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Admin operation failed");
  return result.data;
}

export function AdminOperations() {
  const { rooms, roomBlocks } = useData();
  const baseRoutine = useData((state) => state.baseRoutine);
  const loadData = useData((state) => state.load);
  useInitData();
  const [busy, setBusy] = useState<ImportFileType | "room" | "reset" | null>(null);
  const [routinePreview, setRoutinePreview] = useState<ClassEntry[] | null>(null);
  const [routineDepartment, setRoutineDepartment] = useState("");
  const [offersPreview, setOffersPreview] = useState<OfferImport[] | null>(null);
  const [classroomPreview, setClassroomPreview] = useState<ClassroomImport[] | null>(null);
  const [roomNumber, setRoomNumber] = useState("");
  const [blockDay, setBlockDay] = useState("all");
  const [blockSlot, setBlockSlot] = useState("all");
  const [blockReason, setBlockReason] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [audit, setAudit] = useState<AuditItem[]>([]);

  const routineDepartments = useMemo(() => [...new Set(routinePreview?.map((entry) => entry.department) || [])].sort(), [routinePreview]);
  const currentDepartments = useMemo(() => [...new Set(baseRoutine.map((entry) => entry.department))].filter(Boolean).sort(), [baseRoutine]);
  const previewRoutineCount = routinePreview?.filter((entry) => entry.department === routineDepartment).length || 0;

  async function loadHistory() {
    try { setHistory(await adminPost({ action: "history.list" })); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not load restore history"); }
  }

  async function loadAudit() {
    try {
      const response = await fetch("/api/admin", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load audit log");
      setAudit(result.data);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load audit log"); }
  }

  useEffect(() => { void Promise.all([loadHistory(), loadAudit()]); }, []);
  useEffect(() => { if (!routineDepartment && currentDepartments.length) setRoutineDepartment(currentDepartments[0]); }, [routineDepartment, currentDepartments]);

  async function selectFile(type: ImportFileType, file?: File) {
    if (!file) return;
    setBusy(type);
    try {
      if (type === "routine") {
        const entries = await parseRoutineFile(file);
        setRoutinePreview(entries);
        setRoutineDepartment(entries[0]?.department || "");
        toast.success(`${entries.length} routine row ready to review`);
      } else if (type === "offers") {
        const entries = await parseOfferFile(file);
        setOffersPreview(entries);
        toast.success(`${entries.length} course offer ready to review`);
      } else {
        const entries = await parseClassroomFile(file);
        setClassroomPreview(entries);
        toast.success(`${entries.length} classroom-code row ready to review`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read this file");
    } finally {
      setBusy(null);
    }
  }

  async function importRoutine() {
    const entries = routinePreview?.filter((entry) => entry.department === routineDepartment) || [];
    if (!entries.length || !window.confirm(`Replace the current ${routineDepartment} routine with ${entries.length} rows?`)) return;
    setBusy("routine");
    try {
      const data = await adminPost({ action: "routine.import", department: routineDepartment, entries });
      toast.success(`${data.imported} ${routineDepartment} routine rows published`);
      setRoutinePreview(null);
      await loadData(true);
      await loadHistory();
      await loadAudit();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Routine import failed"); }
    finally { setBusy(null); }
  }

  async function importOffers() {
    if (!offersPreview?.length || !window.confirm(`Replace the full course-offer list with ${offersPreview.length} rows?`)) return;
    setBusy("offers");
    try {
      const data = await adminPost({ action: "offers.import", offers: offersPreview.map((row) => ({ ...row, department: row.dept || "" })) });
      toast.success(`${data.imported} course offers published`);
      setOffersPreview(null);
      await loadData(true);
      await loadHistory();
      await loadAudit();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Course-offer import failed"); }
    finally { setBusy(null); }
  }

  async function importClassroomCodes() {
    if (!classroomPreview?.length || !window.confirm(`Replace the current classroom-code list with ${classroomPreview.length} rows?`)) return;
    setBusy("classroom");
    try {
      const data = await adminPost({ action: "classroom.import", entries: classroomPreview });
      toast.success(`${data.imported} classroom-code rows published`);
      setClassroomPreview(null);
      await loadData(true);
      await loadHistory();
      await loadAudit();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Classroom-code import failed"); }
    finally { setBusy(null); }
  }

  async function addRoomBlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!roomNumber) return toast.error("Select a room");
    setBusy("room");
    try {
      await adminPost({ action: "room-block.create", roomNumber, day: blockDay === "all" ? null : blockDay, timeSlot: blockSlot === "all" ? null : blockSlot, reason: blockReason.trim() });
      setRoomNumber(""); setBlockDay("all"); setBlockSlot("all"); setBlockReason("");
      toast.success("Room marked unavailable");
      await loadData(true);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not block room"); }
    finally { setBusy(null); }
  }

  async function removeRoomBlock(block: RoomBlock) {
    if (!window.confirm(`Remove the unavailable block for room ${block.roomNumber}?`)) return;
    try {
      await adminPost({ action: "room-block.delete", id: block.id });
      toast.success("Room block removed");
      await loadData(true);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove room block"); }
  }

  async function clearDataset(dataset: "routine" | "offers" | "classroom") {
    const labels = { routine: `the ${routineDepartment} routine`, offers: "all course offers", classroom: "all classroom codes" };
    if (dataset === "routine" && !routineDepartment) return toast.error("Select a department first");
    if (!window.confirm(`Delete ${labels[dataset]}? A previous version will be saved so you can restore it.`)) return;
    setBusy("reset");
    try {
      const action = dataset === "routine" ? "routine.clear" : dataset === "offers" ? "offers.clear" : "classroom.clear";
      await adminPost({ action, ...(dataset === "routine" ? { department: routineDepartment } : {}) });
      toast.success(`${labels[dataset]} reset. You can restore the previous version below.`);
      await loadData(true);
      await loadHistory();
      await loadAudit();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not reset this data"); }
    finally { setBusy(null); }
  }

  async function restoreVersion(item: HistoryItem) {
    if (!window.confirm(`Restore the saved ${item.dataset} version${item.scope === "*" ? "" : ` for ${item.scope}`}?`)) return;
    setBusy("reset");
    try {
      await adminPost({ action: "history.undo", id: item.id });
      toast.success("Previous version restored");
      await loadData(true);
      await loadHistory();
      await loadAudit();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not restore this version"); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <header>
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Administrator</div>
        <h1 className="mt-1 text-3xl font-bold font-display">Campus data control</h1>
        <p className="mt-2 text-sm text-muted-foreground">See the student-facing live views from the header. Uploads replace the selected routine department or the full course/classroom list; every replacement and reset saves a version you can restore.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">Published routine classes</div><div className="mt-1 text-2xl font-semibold">{baseRoutine.length}</div><div className="text-xs text-muted-foreground">{currentDepartments.length} departments</div></div>
        <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">Rooms available to view</div><div className="mt-1 text-2xl font-semibold">{rooms.length}</div><div className="text-xs text-muted-foreground">{roomBlocks.length} active blocks</div></div>
        <div className="rounded-xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">Saved restore points</div><div className="mt-1 text-2xl font-semibold">{history.filter((item) => !item.undoneAt).length}</div><div className="text-xs text-muted-foreground">Routine, courses, and classroom codes</div></div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <ImportCard title="Department routine" description="Upload a CSV, or a text-based PDF with Day, Department, Batch, Time, Course, Room, Faculty columns." accept=".csv,.pdf,text/csv,application/pdf" busy={busy === "routine"} onFile={(file) => void selectFile("routine", file)}>
          {routinePreview && <div className="mt-3 space-y-2 border-t border-border pt-3">
            <p className="text-sm">Preview: {routinePreview.length} rows across {routineDepartments.length} departments</p>
            <select value={routineDepartment} onChange={(event) => setRoutineDepartment(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">{routineDepartments.map((department) => <option key={department}>{department}</option>)}</select>
            <p className="text-xs text-muted-foreground">{previewRoutineCount} rows for this department</p>
            <Button size="sm" disabled={busy !== null} onClick={() => void importRoutine()}><Upload className="mr-2 size-3.5" />Publish department</Button>
          </div>}
        </ImportCard>
        <ImportCard title="Course offers" description="Upload a CSV, or a text-based PDF course-offer list." accept=".csv,.pdf,text/csv,application/pdf" busy={busy === "offers"} onFile={(file) => void selectFile("offers", file)}>
          {offersPreview && <PreviewAction count={offersPreview.length} label="course offers" busy={busy !== null} onImport={() => void importOffers()} onCancel={() => setOffersPreview(null)} />}
        </ImportCard>
        <ImportCard title="Classroom codes" description="Upload the Autumn classroom-code CSV. Students see published changes after refresh." accept=".csv,text/csv" busy={busy === "classroom"} onFile={(file) => void selectFile("classroom", file)}>
          {classroomPreview && <PreviewAction count={classroomPreview.length} label="classroom-code rows" busy={busy !== null} onImport={() => void importClassroomCodes()} onCancel={() => setClassroomPreview(null)} />}
        </ImportCard>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="mb-4"><h2 className="text-lg font-semibold">Reset or restore data</h2><p className="text-sm text-muted-foreground">Reset removes the selected live data. Before removal, the current version is saved here for restore.</p></div>
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="rounded-xl border border-border p-3"><SelectField label="Routine department to reset" value={routineDepartment} onChange={setRoutineDepartment}><option value="">Select department</option>{currentDepartments.map((department) => <option key={department}>{department}</option>)}</SelectField><Button className="mt-3" variant="outline" size="sm" disabled={busy !== null || !routineDepartment} onClick={() => void clearDataset("routine")}><Trash2 className="mr-2 size-3.5" />Reset department routine</Button></div>
          <div className="rounded-xl border border-border p-3"><p className="text-sm font-medium">Course offers</p><p className="mt-1 text-xs text-muted-foreground">Remove the full live course-offer list.</p><Button className="mt-3" variant="outline" size="sm" disabled={busy !== null} onClick={() => void clearDataset("offers")}><Trash2 className="mr-2 size-3.5" />Reset course offers</Button></div>
          <div className="rounded-xl border border-border p-3"><p className="text-sm font-medium">Classroom codes</p><p className="mt-1 text-xs text-muted-foreground">Remove the full live classroom-code list.</p><Button className="mt-3" variant="outline" size="sm" disabled={busy !== null} onClick={() => void clearDataset("classroom")}><Trash2 className="mr-2 size-3.5" />Reset classroom codes</Button></div>
        </div>
        <div className="mt-5 border-t border-border pt-4"><h3 className="text-sm font-semibold">Previous versions</h3>{history.length ? <div className="mt-2 space-y-2">{history.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"><div className="text-sm"><span className="font-medium capitalize">{item.dataset === "offers" ? "Course offers" : item.dataset === "classroom" ? "Classroom codes" : "Routine"}</span>{item.scope !== "*" && <span className="text-muted-foreground"> · {item.scope}</span>}<div className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}{item.undoneAt ? " · already restored" : ""}</div></div><Button size="sm" variant="outline" disabled={busy !== null || Boolean(item.undoneAt)} onClick={() => void restoreVersion(item)}><RotateCcw className="mr-1.5 size-3.5" />Restore this version</Button></div>)}</div> : <p className="mt-2 text-sm text-muted-foreground">No saved versions yet. New uploads and resets will create restore points.</p>}</div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="mb-4"><h2 className="text-lg font-semibold">Schedule change audit</h2><p className="text-sm text-muted-foreground">Recent routine and room-booking changes, including who changed them and the saved before/after values.</p></div>
        {audit.length ? <div className="space-y-2">{audit.map((item) => <details key={item.id} className="rounded-lg border border-border px-3 py-2.5"><summary className="cursor-pointer list-none"><div className="flex flex-wrap items-center justify-between gap-2"><div><span className="font-medium">{item.action.replaceAll(".", " ").replaceAll("_", " ")}</span><span className="ml-2 text-xs text-muted-foreground">{item.entity_type} · {item.entity_id}</span><div className="text-xs text-muted-foreground">{item.actor_type} · {item.actor_id}</div></div><time className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()}</time></div></summary><div className="mt-3 grid gap-3 border-t border-border pt-3 md:grid-cols-2"><div><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Before</div><pre className="max-h-56 overflow-auto rounded-lg bg-muted/50 p-3 text-xs whitespace-pre-wrap">{item.before_data == null ? "—" : JSON.stringify(item.before_data, null, 2)}</pre></div><div><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">After</div><pre className="max-h-56 overflow-auto rounded-lg bg-muted/50 p-3 text-xs whitespace-pre-wrap">{item.after_data == null ? "—" : JSON.stringify(item.after_data, null, 2)}</pre></div></div></details>)}</div> : <p className="text-sm text-muted-foreground">No routine or booking changes recorded yet.</p>}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-3"><div className="rounded-lg bg-destructive/10 p-2 text-destructive"><Ban className="size-5" /></div><div><h2 className="text-lg font-semibold">Block a room</h2><p className="text-sm text-muted-foreground">Blocked rooms are unavailable to students and cannot be booked by faculty.</p></div></div>
        <form onSubmit={addRoomBlock} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <SelectField label="Room" value={roomNumber} onChange={setRoomNumber}><option value="">Select room</option>{rooms.map((room) => <option key={room.number} value={room.number}>{room.number}</option>)}</SelectField>
          <SelectField label="Day" value={blockDay} onChange={setBlockDay}><option value="all">All days</option>{BLOCK_DAYS.map((day) => <option key={day}>{day}</option>)}</SelectField>
          <SelectField label="Time" value={blockSlot} onChange={setBlockSlot}><option value="all">All time slots</option>{TIME_SLOTS.map((slot) => <option key={slot}>{slot}</option>)}</SelectField>
          <label className="space-y-1 text-xs font-medium text-muted-foreground lg:col-span-2">Reason (optional)<input value={blockReason} onChange={(event) => setBlockReason(event.target.value)} maxLength={300} placeholder="Maintenance, repair…" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground" /></label>
          <div className="lg:col-span-5"><Button type="submit" disabled={busy !== null}><LockKeyhole className="mr-2 size-4" />Mark unavailable</Button></div>
        </form>
        <div className="mt-5 space-y-2 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Active room blocks ({roomBlocks.length})</h3>
          {roomBlocks.length ? roomBlocks.map((block) => <div key={block.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"><div><span className="font-semibold">{block.roomNumber}</span><span className="ml-2 text-muted-foreground">{block.day || "All days"} · {block.timeSlot || "All slots"}</span>{block.reason && <span className="ml-2">— {block.reason}</span>}</div><Button variant="outline" size="sm" onClick={() => void removeRoomBlock(block)}><Trash2 className="mr-1.5 size-3.5" />Unblock</Button></div>) : <p className="text-sm text-muted-foreground">No rooms are blocked.</p>}
        </div>
      </section>
    </div>
  );
}

function ImportCard({ title, description, accept, busy, onFile, children }: { title: string; description: string; accept: string; busy: boolean; onFile: (file?: File) => void; children?: React.ReactNode }) {
  return <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
    <div className="flex items-center gap-2"><FileUp className="size-4 text-primary" /><h2 className="font-semibold">{title}</h2></div>
    <p className="mt-2 min-h-12 text-xs leading-relaxed text-muted-foreground">{description}</p>
    <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/30 bg-primary/5 px-3 py-3 text-sm font-medium text-primary hover:bg-primary/10">
      <Upload className="size-4" />{busy ? "Reading file…" : "Choose file"}<input type="file" accept={accept} className="sr-only" disabled={busy} onChange={(event) => { onFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    </label>
    {children}
  </section>;
}

function PreviewAction({ count, label, busy, onImport, onCancel }: { count: number; label: string; busy: boolean; onImport: () => void; onCancel: () => void }) {
  return <div className="mt-3 space-y-2 border-t border-border pt-3"><p className="text-sm">Preview: {count} {label}</p><div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={onImport}><Upload className="mr-2 size-3.5" />Replace list</Button><Button size="sm" variant="outline" disabled={busy} onClick={onCancel}><RotateCcw className="mr-2 size-3.5" />Cancel</Button></div></div>;
}

function SelectField({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return <label className="space-y-1 text-xs font-medium text-muted-foreground">{label}<select required={label === "Room"} value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">{children}</select></label>;
}
