import { useEffect, useState } from "react";
import { customerApi } from "../api/axios";
import { TIME_SLOTS, toStartTime } from "../utils/timeSlots";

/* ----------------------------------
   Active booking time slots
   Source: GET /time-slots/ (public). Fetched once per page load;
   falls back to the built-in TIME_SLOTS list on error / empty.
---------------------------------- */

export type TimeSlotOption = {
  label: string;
  start_time: string; // "HH:MM"
  end_time: string; // "HH:MM"
};

const FALLBACK_SLOTS: TimeSlotOption[] = TIME_SLOTS.map((label) => ({
  label,
  start_time: toStartTime(label),
  end_time: toStartTime(label.split(" - ")[1] ?? label),
}));

let cached: TimeSlotOption[] | null = null;
let pending: Promise<TimeSlotOption[]> | null = null;

const hhmm = (t: unknown) => String(t ?? "").slice(0, 5);

function loadTimeSlots(): Promise<TimeSlotOption[]> {
  if (!pending) {
    pending = customerApi
      .get("/time-slots/")
      .then((res: any) => {
        const list = Array.isArray(res) ? res : Array.isArray(res?.results) ? res.results : [];
        const slots: TimeSlotOption[] = list
          .filter((s: any) => s && s.label)
          .map((s: any) => ({
            label: String(s.label),
            start_time: s.start_time ? hhmm(s.start_time) : toStartTime(String(s.label)),
            end_time: hhmm(s.end_time),
          }));
        return slots.length ? slots : FALLBACK_SLOTS;
      })
      .catch(() => FALLBACK_SLOTS)
      .then((slots) => {
        cached = slots;
        return slots;
      });
  }
  return pending;
}

export function useTimeSlots() {
  const [slots, setSlots] = useState<TimeSlotOption[]>(cached ?? []);
  const [loading, setLoading] = useState(cached === null);

  useEffect(() => {
    if (cached) return;
    let alive = true;
    loadTimeSlots().then((s) => {
      if (!alive) return;
      setSlots(s);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  return { slots, loading };
}
