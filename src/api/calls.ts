// Call connect + "Call via TL": the call rings the agent's Team Lead first, then
// the customer (for agents without a phone). The server decides who may use it
// (only a direct parent with the Team Lead role and a mobile; never a Manager
// or Admin) and reports it in GET calls/connect/options/ -> via_tl.available.
import { useEffect, useState } from "react";
import { customerApi } from "./axios";

export type ViaTl = { available: boolean; name?: string | null; role?: string | null };

export type CallPayload = {
  call_type: string;
  booking_id?: string | number;
  enquiry_id?: string | number;
  user_id?: string | number;
  lead_id?: string | number;
  old_data_id?: string | number;
};

const CACHE_KEY = "dp_call_options_v1";

function currentUserId(): string {
  try {
    return String(JSON.parse(localStorage.getItem("user") || "null")?.id ?? "");
  } catch {
    return "";
  }
}

let inflight: Promise<ViaTl | null> | null = null;

/** Once per browser session (sessionStorage), per logged-in user. null = unknown / older server. */
export function getCallOptions(): Promise<ViaTl | null> {
  const uid = currentUserId();
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    if (c && c.uid === uid) return Promise.resolve(c.via_tl ?? null);
  } catch {
    /* ignore */
  }
  if (inflight) return inflight;
  inflight = customerApi
    .get("/calls/connect/options/")
    .then((res: any) => {
      const d = res?.data ?? res;
      const via: ViaTl | null = d?.via_tl && typeof d.via_tl.available === "boolean" ? d.via_tl : null;
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ uid, via_tl: via }));
      } catch {
        /* ignore */
      }
      return via;
    })
    .catch(() => null) // older server / offline: no TL button, nothing cached
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** via_tl when the TL route is available for this user, else null (button hidden). */
export function useCallViaTl(): ViaTl | null {
  const [via, setVia] = useState<ViaTl | null>(null);
  useEffect(() => {
    let alive = true;
    getCallOptions().then((v) => alive && setVia(v?.available ? v : null));
    return () => {
      alive = false;
    };
  }, []);
  return via;
}

export function connectCall(payload: CallPayload, via?: "tl") {
  return customerApi.post("/calls/connect/", via ? { ...payload, via } : payload);
}

/** Plain server message: {detail}, or the first field error, e.g. {via: "No team lead…"},
 *  {booking_id: "Invalid booking"} (also out of the caller's scope). */
export function callErrorText(err: any, fallback = "Couldn't place the call"): string {
  const d = err?.response?.data;
  if (d && typeof d === "object") {
    if (d.detail) return String(d.detail);
    for (const v of Object.values(d)) {
      const msg = Array.isArray(v) ? v[0] : v;
      if (typeof msg === "string" && msg) return msg;
    }
  }
  return String(err?.serverMessage || fallback);
}

export const viaTlSuccessText = (name?: string | null) =>
  `Calling ${name || "your Team Lead"} first, then the customer`;
