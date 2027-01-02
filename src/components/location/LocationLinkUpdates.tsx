// Toast when a customer updates their address through an "Ask geolocation" link
// (PLAN_ask_geolocation A1-8). No staff inbox exists, so: poll updates/ every
// 60 s while a tab is visible and someone is logged in. The first poll only sets
// the starting point (the server's clock; no toasts for older updates); `since` is per user.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { getLinkUpdates } from "../../api/locationLinks";

const POLL_MS = 60_000;
const KEY = "dp_loc_link_since_v1";

function currentUserId(): string | null {
  try {
    const id = JSON.parse(localStorage.getItem("user") || "null")?.id;
    return id != null ? String(id) : null;
  } catch {
    return null;
  }
}

function readSince(uid: string): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    return v && v.uid === uid ? v.since : null;
  } catch {
    return null;
  }
}
function writeSince(uid: string, since: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ uid, since }));
  } catch {
    /* ignore */
  }
}

export default function LocationLinkUpdates() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const onLogin = pathname === "/" || pathname === "/login";

  useEffect(() => {
    if (onLogin) return;
    let stopped = false;
    let busy = false;
    const shown = new Set<string>(); // a notice made mid-request can come back once more

    const poll = async () => {
      const uid = currentUserId();
      if (!uid || busy || document.visibilityState !== "visible") return;
      const since = readSince(uid);
      busy = true;
      try {
        // First poll of this tab: only take the server's clock as the starting point
        const { items, serverTime } = await getLinkUpdates(since || new Date().toISOString());
        if (stopped) return;
        if (!since) {
          writeSince(uid, serverTime || new Date().toISOString());
          return;
        }
        // Next cursor: the server clock, else the newest notice time seen
        let latest = since;
        let latestMs = Date.parse(since) || 0;
        for (const u of items) {
          const at = u.notified_at || u.submitted_at;
          const ms = Date.parse(at) || 0;
          if (ms > latestMs) {
            latestMs = ms;
            latest = at;
          }
          const id = `loclink-${u.submission_id ?? `${u.booking_id ?? u.context_id ?? ""}-${u.submitted_at}`}`;
          if (shown.has(id)) continue;
          shown.add(id);
          const who = u.first_name || "The customer";
          const msg = `${who} updated their address${u.ref ? ` (${u.ref})` : ""}.`;
          const open = u.booking_id ? () => navRef.current(`/bookings/${u.booking_id}/edit`) : undefined;
          toast.info(
            <span>
              {msg}
              {open && (
                <button type="button" onClick={open} className="ml-2 font-semibold text-primary underline">
                  Open
                </button>
              )}
            </span>,
            { autoClose: 15000, toastId: id }
          );
        }
        writeSince(uid, serverTime || latest);
      } catch {
        /* older server / offline: try again next time */
      } finally {
        busy = false;
      }
    };

    poll();
    const t = setInterval(poll, POLL_MS);
    const onVis = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [onLogin]);

  return null;
}
