import { getSupabaseAdminClient } from "./admin.server";

type OfferRow = Record<string, unknown>;

const offerColumns = ["code", "title", "department", "credits", "semester", "instructor", "batch", "section", "note"] as const;

function dbRows(rows: OfferRow[]) {
  return rows.map((row) => Object.fromEntries(offerColumns.map((column) => [column, row[column] ?? ""])));
}

async function deleteIds(ids: number[]) {
  const db = getSupabaseAdminClient();
  for (let start = 0; start < ids.length; start += 500) {
    const { error } = await db.from("course_offers").delete().in("id", ids.slice(start, start + 500));
    if (error) throw new Error(error.message);
  }
}

export async function replaceCourseOfferRows(rows: OfferRow[]) {
  const db = getSupabaseAdminClient();
  const { data: previous, error: readError } = await db.from("course_offers").select("*").order("id").limit(10001);
  if (readError) return { data: null, error: { message: readError.message } };
  if (previous.length > 10000) return { data: null, error: { message: "Too many course offers to replace safely" } };

  try {
    await deleteIds(previous.map((row) => row.id));
    for (let start = 0; start < rows.length; start += 500) {
      const { error } = await db.from("course_offers").insert(dbRows(rows.slice(start, start + 500)));
      if (error) throw new Error(error.message);
    }
    return { data: rows.length, error: null };
  } catch (error) {
    const { data: partial, error: partialReadError } = await db.from("course_offers").select("id").limit(10001);
    if (!partialReadError && partial.length <= 10000) {
      try {
        await deleteIds(partial.map((row) => row.id));
        for (let start = 0; start < previous.length; start += 500) {
          const { error: restoreError } = await db.from("course_offers").insert(dbRows(previous.slice(start, start + 500)));
          if (restoreError) throw new Error(restoreError.message);
        }
      } catch (restoreError) {
        return { data: null, error: { message: `Course-offer update failed and automatic restore failed: ${restoreError instanceof Error ? restoreError.message : "unknown error"}` } };
      }
    } else {
      return { data: null, error: { message: "Course-offer update failed and current rows could not be checked for automatic restore" } };
    }
    return { data: null, error: { message: error instanceof Error ? error.message : "Course offers could not be replaced" } };
  }
}
