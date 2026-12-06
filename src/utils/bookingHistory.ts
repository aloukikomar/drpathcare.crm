import type { BookingHistoryEntry } from "../components/BookingHistoryItem";

/** Day heading for the history timeline, e.g. "Today", "Yesterday", "06 Dec 2026". */
export function historyDayLabel(entry: BookingHistoryEntry): string | null {
  if (!entry.created_at) return null;
  const d = new Date(entry.created_at);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
