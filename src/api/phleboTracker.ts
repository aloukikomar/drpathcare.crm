// src/api/phleboTracker.ts
// Phlebo live tracker (geo phase 2): the booking "Map" drawer and the
// /phlebo-tracker page. Read-only polling of the backend; positions come only
// from our server (no Google web services). The map itself uses the Maps JS key
// from GET /geo/config/ (see geo.ts).
//
// Polling relies on the server's ETag: the browser revalidates the cached
// response (If-None-Match) by itself and hands us the cached body on a 304.
import { customerApi } from "./axios";
import type { DirectionsKind, Geo } from "./geo";

export type LiveState = "live" | "stale" | "not_sharing" | "no_visits";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface BookingLive {
  phlebo_name: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  heading?: number | null;
  last_seen: string | null;
  state: LiveState;
  distance_m?: number | null;
  eta_text?: string | null;
  flags?: string[];
}

/** Map payload `address` (proposed BE addition; older servers: absent). */
export interface BookingMapAddress {
  id: number;
  line1?: string | null;
  line2?: string | null;
  pincode?: string | null;
  city?: string | null;
  state?: string | null;
  geo_can_edit?: boolean;
  geo_edit_reason?: string | null;
  geo_can_clear?: boolean;
}

export interface BookingMap {
  booking_id: string;
  customer_id?: number | null;
  address?: BookingMapAddress | null;
  /** Present only once the server supports POST crm/bookings/<id>/address/ (feature gate). */
  can_change_address?: boolean;
  change_address_reason?: string | null;
  ref?: string | null;
  status?: string | null;
  scheduled_date?: string | null;
  slot?: string | null;
  address_id?: number | null;
  /** The address pin (phase-1 geo payload) or null. */
  pin: (Geo & Partial<LatLng>) | null;
  area_text?: string | null;
  directions_url: string | null;
  directions_kind: DirectionsKind;
  /** False when the tracking kill switch is off: no live layer at all. */
  tracking_enabled?: boolean;
  live: BookingLive | null;
  /** Reason code and text when there is no live dot (plan 2.2 / 2.5), or "visit_done". */
  reason?: string | null;
  reason_text?: string | null;
  /** "Sample collected 08:40 · collecting payment", "Visit done: sample 08:40 · payment 08:42" */
  status_line?: string | null;
  phlebo?: { id: number; name: string; mobile?: string | null } | null;
  /** false once the visit is done / cancelled: stop polling. */
  poll?: boolean;
  poll_seconds?: number;
}

export interface TrackerStop {
  booking_id: string;
  ref: string;
  slot?: string | null;
  status?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** Closed by status (sample collected or later). Free-flow day: no visit order. */
  closed?: boolean;
}

export interface TrackerPhlebo {
  id: number;
  name: string;
  state: LiveState;
  last_seen: string | null;
  reason?: string | null;
  reason_text?: string | null;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  heading?: number | null;
  warnings?: string[];
  stops_done?: number;
  stops_total?: number;
  /** Only when focused (?phlebo=). */
  stops?: TrackerStop[];
  last_nudge_at?: string | null;
  /** false: no app push device, so reminders can't reach them. */
  has_push_device?: boolean;
  mobile?: string | null;
  admin_stopped?: boolean;
}

export interface TrackerAccess {
  tracking_enabled: boolean;
  can_view: boolean;
  can_stop?: boolean;
  can_view_visit_trail?: boolean;
  poll_seconds?: number;
  map_poll_seconds?: number;
}

export interface TrackerResponse extends TrackerAccess {
  phlebos: TrackerPhlebo[];
}

export interface TrailPoint {
  ts: string;
  lat: number;
  lng: number;
}

/* ------------------------------------------------------------------ */
/* Endpoints                                                           */
/* ------------------------------------------------------------------ */

export function getBookingMap(bookingId: number | string): Promise<BookingMap> {
  return customerApi.get<BookingMap>(`/crm/bookings/${bookingId}/map/`);
}

/**
 * Change the booking's visit address (proposed contract, pending approval):
 * POST /crm/bookings/<uuid>/address/ {address_id} → the map payload.
 * The drawer only offers it when the map payload carries can_change_address.
 */
export function changeBookingAddress(bookingId: string, addressId: number, remarks?: string): Promise<BookingMap> {
  return customerApi.post<BookingMap>(`/crm/bookings/${bookingId}/address/`, {
    address_id: addressId,
    ...(remarks ? { remarks } : {}),
  });
}

export function getTracker(phleboId?: number | null): Promise<TrackerResponse> {
  return customerApi.get<TrackerResponse>("/crm/phlebo-tracker/", {
    params: phleboId ? { phlebo: phleboId } : undefined,
  });
}

export function getTrail(phleboId: number, date: string): Promise<TrailPoint[]> {
  return customerApi
    .get<any>(`/crm/phlebo/${phleboId}/trail/`, { params: { date } })
    .then((r) => (Array.isArray(r) ? r : r?.points || []));
}

export interface VisitTrail {
  points: TrailPoint[];
  markers: {
    assigned_at?: string | null;
    arrived_at?: string | null;
    left_at?: string | null;
    sample_at?: string | null;
    payment_at?: string | null;
    pin?: LatLng | null;
  };
}

/** Admin: the trail for one visit (S4, kept 30 days). */
export function getVisitTrail(phleboId: number, bookingId: string): Promise<VisitTrail> {
  return customerApi
    .get<any>(`/crm/phlebo/${phleboId}/trail/`, { params: { booking: bookingId } })
    .then((r) => ({ points: r?.points || [], markers: r?.markers || {} }));
}

export function stopTrackingToday(phleboId: number, clear = false): Promise<any> {
  return clear
    ? customerApi.delete(`/crm/phlebo/${phleboId}/stop-today/`)
    : customerApi.post(`/crm/phlebo/${phleboId}/stop-today/`, {});
}

/* ------------------------------------------------------------------ */
/* Menu access: cached for the session (10 min)                        */
/* ------------------------------------------------------------------ */
const ACCESS_KEY = "phlebo_tracker_access_v1";
const ACCESS_TTL = 10 * 60 * 1000;
let accessPromise: Promise<TrackerAccess | null> | null = null;

/** GET /crm/phlebo-tracker/access/: view_all or phlebos below, and the feature is on. */
function sessionUserId(): string {
  try {
    return String(JSON.parse(localStorage.getItem("user") || "null")?.id ?? "");
  } catch {
    return "";
  }
}

export function getTrackerAccess(): Promise<TrackerAccess | null> {
  try {
    const raw = sessionStorage.getItem(ACCESS_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      // Per user: a cached answer never carries over to someone else logging in
      if (c && c.uid === sessionUserId() && Date.now() - c.at < ACCESS_TTL) return Promise.resolve(c.v ?? null);
    }
  } catch {
    /* ignore */
  }
  if (!accessPromise) {
    accessPromise = customerApi
      .get<TrackerAccess>("/crm/phlebo-tracker/access/")
      .catch(() => null)
      .then((v) => {
        try {
          if (v) sessionStorage.setItem(ACCESS_KEY, JSON.stringify({ v, at: Date.now(), uid: sessionUserId() }));
        } catch {
          /* ignore */
        }
        accessPromise = null;
        return v;
      });
  }
  return accessPromise;
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */

export function secondsSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (isNaN(t)) return null;
  return Math.max(0, Math.round((now - t) / 1000));
}

/** "20 s ago", "6 min ago", "2 h ago" */
export function agoText(iso: string | null | undefined, now = Date.now()): string {
  const s = secondsSince(iso, now);
  if (s == null) return "";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return `${h} h ago`;
}

/** "07:40" in the viewer's local time (IST for CRM users). */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Straight line × 1.3 at 18 km/h, as a band (plan 7). Server text wins when present. */
export function etaText(distanceM: number | null | undefined, serverText?: string | null): string {
  if (serverText) return serverText;
  if (distanceM == null || !isFinite(distanceM)) return "";
  const km = distanceM / 1000;
  const dist = km < 1 ? `${Math.round(distanceM / 10) * 10} m` : `${km.toFixed(1)} km`;
  const mins = (km / 18) * 60;
  if (mins < 3) return `≈ ${dist} · nearby (approx.)`;
  const lo = Math.max(1, Math.floor(mins / 5) * 5);
  return `≈ ${dist} · about ${lo}–${lo + 5} min (approx., not live traffic)`;
}

export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * 1.3;
}

export const STATE_COLOR: Record<LiveState, string> = {
  live: "#16a34a",
  stale: "#f59e0b",
  not_sharing: "#9ca3af",
  no_visits: "#9ca3af",
};

export const STATE_LABEL: Record<LiveState, string> = {
  live: "Live",
  stale: "Stale",
  not_sharing: "Not sharing",
  no_visits: "No visits in progress",
};

/** Warning codes from the server → short text. Unknown codes are shown as-is. */
export function warningText(code: string): string {
  const map: Record<string, string> = {
    gps_off: "GPS off",
    permission_denied: "Permission revoked",
    notifications_denied: "Notifications off",
    notifications_off: "Notifications off",
    mocked: "Mock location",
    mock_location: "Mock location",
    low_accuracy: "Low accuracy",
    jump: "Position jump",
    app_outdated: "App outdated",
  };
  return map[code] || code.replace(/_/g, " ");
}

/** A server-masked number such as "800xxxx271" is never dialled. */
export function dialable(m?: string | null): string | null {
  if (!m || /x/i.test(m)) return null;
  const d = m.replace(/[^\d+]/g, "");
  return d.length >= 10 ? d : null;
}

/** Map label for a phlebo marker: the full name, every state (status = badge colour). */
export function markerLabel(fullName: string): string {
  return (fullName || "").trim().replace(/\s+/g, " ") || "Phlebo";
}

// ---- Booking-context pin editing (Set/Update pin, Remove location) ----
// Hidden from payment_collected onwards and on cancelled bookings; the chip and
// Map (view + Directions) stay. sample_collected still allows a pin fix (the
// phlebo is at the house). The address's own pin stays editable from the
// customer's Addresses screen (phase-1 rules). A server boolean wins when sent
// (`pin_editable` on the booking / map body); until then the status list below.
export const PIN_LOCKED_NOTE = "This booking's pin is locked. Update the pin from the customer's addresses.";
const PIN_LOCKED_STATUSES = ["payment_collected", "report_uploaded", "health_manager", "dietitian", "completed", "cancelled"];

/**
 * Why the booking's pin is locked, by status. payment_collected can be a prepaid
 * booking that hasn't been visited yet, so it must not say the visit is complete.
 * null when the status doesn't lock the pin.
 */
export function pinLockedNote(status: string | null | undefined): string | null {
  const s = String(status || "");
  if (!PIN_LOCKED_STATUSES.includes(s)) return null;
  if (s === "cancelled") return "Booking is cancelled. Update the pin from the customer's addresses.";
  if (s === "payment_collected") return "Booking is paid. Update the pin from the customer's addresses.";
  return "Visit is complete. Update the pin from the customer's addresses.";
}
export function bookingPinEditable(src: { status?: string | null; pin_editable?: boolean | null } | null | undefined): boolean {
  if (!src) return true;
  if (typeof src.pin_editable === "boolean") return src.pin_editable;
  return !PIN_LOCKED_STATUSES.includes(String(src.status || ""));
}

/** The phlebo is actually sharing for this visit (live / stale): the change-address confirm says so. */
export function phleboOnTheWay(m: BookingMap | null | undefined): boolean {
  const st = (m?.live as any)?.state;
  return !!m?.live && (st === "live" || st === "stale");
}
