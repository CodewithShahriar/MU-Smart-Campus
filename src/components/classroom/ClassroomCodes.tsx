import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Mail, Pencil, Phone, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ClassroomCodeEntry = {
  id: string;
  courseCode: string;
  courseName: string;
  batch: string;
  facultyName: string;
  email: string;
  code: string;
  contact: string;
  category: "CSE" | "EEE" | "MATH" | "GED" | "OTHER";
};

type Draft = Omit<ClassroomCodeEntry, "id">;
const EMPTY_DRAFT: Draft = {
  courseCode: "", courseName: "", batch: "", facultyName: "", email: "", code: "", contact: "", category: "OTHER",
};

export function ClassroomCodes({ canEdit = false }: { canEdit?: boolean }) {
  const [entries, setEntries] = useState<ClassroomCodeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const editorRef = useRef<HTMLElement>(null);

  async function loadEntries() {
    try {
      const response = await fetch("/api/classroom-codes");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load classroom codes");
      setEntries(result.data);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load classroom codes");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEntries();
    const timer = window.setInterval(() => { void loadEntries(); }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!formOpen) return;
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [formOpen]);

  const batches = useMemo(() => [...new Set(entries.map((entry) => entry.batch).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [entries]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (batch !== "all" && entry.batch !== batch) return false;
      return !query || [entry.courseCode, entry.courseName, entry.batch, entry.facultyName, entry.email, entry.code, entry.contact]
        .some((value) => value.toLowerCase().includes(query));
    });
  }, [entries, search, batch]);

  function beginAdd() {
    setEditing(null);
    setDraft(EMPTY_DRAFT);
    setFormOpen(true);
  }

  function beginEdit(entry: ClassroomCodeEntry) {
    const { id: _id, ...values } = entry;
    setEditing(entry.id);
    setDraft(values);
    setFormOpen(true);
  }

  async function saveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/classroom-codes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(editing ? { id: editing } : {}), entry: draft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save classroom code");
      setEntries((current) => editing
        ? current.map((entry) => entry.id === editing ? result.data : entry)
        : [...current, result.data]);
      setDraft(EMPTY_DRAFT);
      setEditing(null);
      setFormOpen(false);
      toast.success(editing ? "Classroom entry updated" : "Course added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save classroom code");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(entry: ClassroomCodeEntry) {
    if (!canEdit || !window.confirm(`Delete ${entry.courseCode} · ${entry.batch}?`)) return;
    const response = await fetch("/api/classroom-codes", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: entry.id }),
    });
    const result = await response.json();
    if (!response.ok) return toast.error(result.error || "Could not delete entry");
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    if (editing === entry.id) { setEditing(null); setDraft(EMPTY_DRAFT); setFormOpen(false); }
    toast.success("Course entry deleted");
  }

  async function copyCode(entry: ClassroomCodeEntry) {
    if (!entry.code) return;
    try {
      await navigator.clipboard.writeText(entry.code.trim());
      setCopied(entry.id);
      window.setTimeout(() => setCopied((id) => id === entry.id ? null : id), 1600);
      toast.success("Classroom code copied");
    } catch {
      toast.error("Could not copy. Select the code and copy it manually.");
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/15 via-primary/5 to-muted/40 p-5 shadow-sm sm:p-7">
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Autumn Term 2026</div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Google Classroom Codes</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Find your course and batch, then tap the code to copy it. Teacher edits are shared with students.</p>
          </div>
          {canEdit && <Button onClick={beginAdd}><Plus className="mr-2 size-4" /> Add course</Button>}
        </div>
      </section>

      {canEdit && formOpen && (
        <section ref={editorRef} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{editing ? "Edit classroom entry" : "Add course entry"}</h2>
            <Button variant="ghost" size="icon" aria-label="Close editor" onClick={() => { setEditing(null); setDraft(EMPTY_DRAFT); setFormOpen(false); }}><X className="size-4" /></Button>
          </div>
          <form onSubmit={saveEntry} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Course code" required value={draft.courseCode} onChange={(v) => setDraft({ ...draft, courseCode: v })} placeholder="CSE 441" />
            <Field label="Course name" required value={draft.courseName} onChange={(v) => setDraft({ ...draft, courseName: v })} placeholder="Course title" />
            <Field label="Batch / section" required value={draft.batch} onChange={(v) => setDraft({ ...draft, batch: v })} placeholder="58 A" />
            <label className="space-y-1 text-xs font-medium text-muted-foreground">Category
              <select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as Draft["category"] })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                {["CSE", "EEE", "MATH", "GED", "OTHER"].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <Field label="Teacher name" value={draft.facultyName} onChange={(v) => setDraft({ ...draft, facultyName: v })} placeholder="Faculty name" />
            <Field label="Email" value={draft.email} onChange={(v) => setDraft({ ...draft, email: v })} placeholder="teacher@example.edu" type="email" />
            <Field label="Classroom code or link" value={draft.code} onChange={(v) => setDraft({ ...draft, code: v })} placeholder="Code or https://classroom.google.com/..." />
            <Field label="Mobile" value={draft.contact} onChange={(v) => setDraft({ ...draft, contact: v })} placeholder="01XXXXXXXXX" />
            <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add course"}</Button>
              <Button type="button" variant="outline" onClick={() => { setEditing(null); setDraft(EMPTY_DRAFT); setFormOpen(false); }}>Cancel</Button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search course, teacher, batch, code…" className="pl-9" />
          </div>
          <select value={batch} onChange={(event) => setBatch(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value="all">All batches</option>
            {batches.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Showing {filtered.length} of {entries.length} courses</p>
      </section>

      {loading ? <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Loading classroom codes…</div>
        : loadError ? <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">{loadError}</div>
          : filtered.length === 0 ? <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">No classroom codes found for this search.</div>
            : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((entry) => (
                <article key={entry.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-muted px-2 py-1 font-mono text-xs font-semibold">{entry.batch}</span>
                        <span className="text-xs font-semibold text-muted-foreground">{entry.courseCode}</span>
                      </div>
                      <h2 className="mt-2 font-semibold leading-snug">{entry.courseName}</h2>
                    </div>
                    <span className="rounded-full border border-primary/20 px-2 py-0.5 text-[10px] font-semibold text-primary">{entry.category}</span>
                  </div>

                  <div className="mt-4 space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
                    <p className="font-medium">{entry.facultyName || "Faculty not listed"}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                      {entry.email && <a className="inline-flex items-center gap-1 hover:text-primary" href={`mailto:${entry.email}`}><Mail className="size-3.5" />{entry.email}</a>}
                      {entry.contact && <a className="inline-flex items-center gap-1 hover:text-primary" href={`tel:${entry.contact}`}><Phone className="size-3.5" />{entry.contact}</a>}
                    </div>
                  </div>

                  {entry.code ? <button type="button" onClick={() => void copyCode(entry)} className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 px-3 text-left hover:bg-primary/10" aria-label={`Copy classroom code for ${entry.courseCode}, ${entry.batch}`}>
                    <span className="min-w-0 break-all font-mono text-sm font-bold text-primary">{entry.code}</span>
                    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">{copied === entry.id ? <><Check className="size-4" />Copied</> : <><Copy className="size-4" />Copy</>}</span>
                  </button> : <div className="mt-3 rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">Classroom code not added yet</div>}

                  {canEdit && <div className="mt-3 flex justify-end gap-2 border-t border-border pt-3">
                    <Button type="button" variant="outline" size="sm" onClick={() => beginEdit(entry)}><Pencil className="mr-1.5 size-3.5" />Edit</Button>
                    <Button type="button" variant="destructive" size="sm" onClick={() => void deleteEntry(entry)}><Trash2 className="mr-1.5 size-3.5" />Delete</Button>
                  </div>}
                </article>
              ))}
            </div>}
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean }) {
  return <label className="space-y-1 text-xs font-medium text-muted-foreground">{label}
    <Input required={required} type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="text-sm text-foreground" />
  </label>;
}
