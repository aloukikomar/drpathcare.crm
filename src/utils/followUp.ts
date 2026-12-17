// src/utils/followUp.ts
// Booking follow-up date helpers (dates are "YYYY-MM-DD", local time).
import { localDateStr } from "./timeSlots";

/** Statuses before sample collection: the follow-up call is still relevant. */
export const NOT_COLLECTED_STATUSES = ["open", "rescheduled", "verified", "root_manager", "phlebo"];

export const isNotCollected = (status?: string | null) =>
  NOT_COLLECTED_STATUSES.includes(String(status ?? ""));

/** Parse "YYYY-MM-DD" as a local date (no UTC shift). */
export function parseLocalDate(s?: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDaysStr(s: string, days: number): string {
  const d = parseLocalDate(s);
  if (!d) return s;
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

/** "2026-12-18" -> "18 Dec" */
export function fmtDayMonth(s?: string | null): string {
  const d = parseLocalDate(s);
  return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—";
}

/** Default follow-up: day before the visit, never before today, never after the visit. */
export function defaultFollowUp(visitDate: string): string {
  const today = localDateStr();
  const dayBefore = addDaysStr(visitDate, -1);
  const atLeastToday = dayBefore < today ? today : dayBefore;
  return atLeastToday > visitDate ? visitDate : atLeastToday;
}
