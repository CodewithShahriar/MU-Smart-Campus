import { useEffect, useState } from "react";

export type CourseOffer = {
  id: string;
  code: string;
  title: string;
  dept?: string;
  credits?: string;
  semester?: string;
  instructor?: string;
  batch?: string;
  section?: string;
  note?: string;
};

function groupKey(offer: Pick<CourseOffer, "batch" | "section" | "semester">) {
  return [offer.batch, offer.section, offer.semester].map((value) => value?.trim() || "").join("|");
}

export function parseCourseOfferText(text: string): CourseOffer[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  // If the file looks like a comma-separated CSV, parse with headers
  if (text.includes(",")) {
    const headers = lines[0].split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(h => h.replace(/(^\"|\"$)/g, "").trim());
    const rows = lines.slice(1);
    // if header row has multiple columns, treat as CSV
    if (headers.length > 1) {
      return rows.map((r, idx) => {
        const cols = r.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(c => c.replace(/(^\"|\"$)/g, "").trim());
        const obj: any = { id: `csv-${idx}-${Date.now()}` };
        headers.forEach((h, i) => (obj[h] = cols[i] ?? ""));
        return {
          id: obj.id,
          code: obj.Code || obj.code || "",
          title: obj.Title || obj.title || "",
          dept: obj.Dept || obj.department || obj.dept || "",
          credits: obj.Credits || obj.credits || "",
          semester: obj.Semester || obj.semester || "",
          instructor: obj.Instructor || obj.instructor || "",
          note: obj.Note || obj.note || "",
        } as CourseOffer;
      });
    }
  }

  // Fallback parser for free-text / Excel-export formats
  const out: CourseOffer[] = [];
  let currentBatch = "";
  let currentSection = "";
  let currentSemester = "";

  for (const line of lines) {
    // skip obvious headers and totals, but preserve batch/section headers
    if (/^total\s*=|^total\b|^code\b|course offer|course list|^text\b/i.test(line)) continue;

    const headerMatch = line.match(/^(\d{2,3})\s*([A-Z+]+)?\s*(.*)$/i);
    const courseMatch = line.match(/^(\d+)\s+([A-Z]{2,}\s*\d{2,4}[A-Z]?)(.*?)(\d+(?:\.\d+)?)\s*$/);

    if (headerMatch && !courseMatch) {
      currentBatch = headerMatch[1];
      currentSection = (headerMatch[2] || "").trim();
      const maybeSemester = headerMatch[3].trim();
      if (maybeSemester && !/^\d+\s/.test(maybeSemester)) {
        currentSemester = maybeSemester;
      }
      continue;
    }

    if (!courseMatch) continue;

    const code = courseMatch[2].trim();
    const credits = courseMatch[4];
    const title = courseMatch[3].trim().replace(/^[-:\s]+/, "");
    if (!title) continue;

    out.push({
      id: `txt-${out.length}-${Date.now()}`,
      code,
      title,
      credits,
      semester: currentSemester || undefined,
      batch: currentBatch || undefined,
      section: currentSection || undefined,
    });
  }
  return out;
}

export function useCourseOffers() {
  const [offers, setOffers] = useState<CourseOffer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/campus-data", { cache: "no-store" });
        if (!res.ok) throw new Error("Campus data is unavailable");
        const { data } = await res.json();
        if (mounted) setOffers(data.offers);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    const timer = window.setInterval(load, 30_000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  async function persistRemote(next: CourseOffer[]) {
    const previous = offers;
    setOffers(next);
    try {
      const response = await fetch("/api/campus-data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "offers.save", offers: next }) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Course offers could not be saved");
      }
    } catch (error) {
      setOffers(previous);
      throw error;
    }
  }

  function addOffer(o: Partial<CourseOffer>) {
    const next = [{ id: `user-${Date.now()}`, code: o.code || "", title: o.title || "", dept: o.dept || "", credits: o.credits || "", semester: o.semester || "", instructor: o.instructor || "", batch: o.batch || "", section: o.section || "", note: o.note || "" }, ...offers];
    void persistRemote(next).catch((error) => console.error(error));
  }

  function updateOffer(id: string, patch: Partial<CourseOffer>) {
    const next = offers.map((o) => (o.id === id ? { ...o, ...patch } : o));
    void persistRemote(next).catch((error) => console.error(error));
  }

  function replaceOfferGroup(
    group: Pick<CourseOffer, "batch" | "section" | "semester">,
    courses: Array<Pick<CourseOffer, "code" | "title" | "credits">>,
  ): Promise<void> {
    const key = groupKey(group);
    const createdAt = Date.now();
    const replacement = courses.map((course, index) => ({
      id: `group-${createdAt}-${index}`,
      code: course.code.trim(),
      title: course.title.trim(),
      credits: (course.credits || "").trim(),
      batch: group.batch?.trim() || "",
      section: group.section?.trim() || "",
      semester: group.semester?.trim() || "",
    }));
    return persistRemote([...replacement, ...offers.filter((offer) => groupKey(offer) !== key)]);
  }

  function removeOfferGroup(group: Pick<CourseOffer, "batch" | "section" | "semester">): Promise<void> {
    const key = groupKey(group);
    return persistRemote(offers.filter((offer) => groupKey(offer) !== key));
  }

  function removeOffer(id: string) {
    const next = offers.filter((o) => o.id !== id);
    void persistRemote(next).catch((error) => console.error(error));
  }

  function importFromCSV(text: string) {
    const parsed = parseCourseOfferText(text);
    // Put imported at beginning and persist as local
    const next = [...parsed, ...offers];
    void persistRemote(next).catch((error) => console.error(error));
  }

  return { offers, loading, addOffer, updateOffer, removeOffer, importFromCSV, replaceOfferGroup, removeOfferGroup };
}
