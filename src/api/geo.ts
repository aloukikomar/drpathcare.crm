// src/api/geo.ts
// Customer location (address pin) API for the CRM.
// Every parse / lookup goes through the backend; the browser never calls Google
// web services. Only the map display uses the Maps JavaScript API, with the key
// served at runtime by GET /geo/config/ (never a VITE_ variable).
import { customerApi } from "./axios";

export type GeoMethod = "device" | "pin" | "link" | "coordinates" | "search";

export interface GeoPerson {
  name: string;
  role?: string | null;
}

export interface Geo {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  source: string;
  source_label: string;
  captured_at: string | null;
  captured_by?: GeoPerson | null;
  stale: boolean;
}

export interface GeoConfig {
  browser_key: string | null;
  map_id: string | null;
  /** False when the backend has no geo API (older deploy): hide the feature. */
  available: boolean;
}

/** What the picker hands back before saving (also used by new-address forms). */
export interface GeoCandidate {
  lat: number;
  lng: number;
  method: GeoMethod;
  accuracy_m?: number | null;
  link?: string;
  text?: string;
  place_id?: string;
  /** Display only: search label / "Near: …" */
  label?: string;
}

export interface GeoSaveBody {
  method: GeoMethod;
  lat?: number;
  lng?: number;
  accuracy_m?: number | null;
  link?: string;
  text?: string;
  place_id?: string;
  session?: string;
  replace?: boolean;
  allow_outside_india?: boolean;
}

export interface GeoSearchResult {
  label: string;
  lat: number;
  lng: number;
  place_id?: string;
}

export interface GeoSuggestion {
  place_id: string;
  label: string;
  secondary?: string;
}

export interface GeoApiError {
  status?: number;
  code?: string;
  message: string;
  data?: any;
}

// ------------------------------------------------------------
// Config (cached for the session)
// ------------------------------------------------------------
let configPromise: Promise<GeoConfig> | null = null;

export function getGeoConfig(): Promise<GeoConfig> {
  if (!configPromise) {
    configPromise = customerApi
      .get("/geo/config/")
      .then((r: any) => ({
        browser_key: r?.browser_key || null,
        map_id: r?.map_id || null,
        available: true,
      }))
      .catch((e) => {
        // Older backend / error: no map, everything else still works.
        configPromise = null;
        return { browser_key: null, map_id: null, available: e?.response?.status !== 404 };
      });
  }
  return configPromise;
}

// ------------------------------------------------------------
// Errors → plain sentences
// ------------------------------------------------------------
export function toGeoError(err: any): GeoApiError {
  const status: number | undefined = err?.response?.status;
  const data = err?.response?.data;
  const code: string | undefined =
    (data && typeof data === "object" && (data.code || data.error_code || data.error)) || undefined;

  if (!err?.response) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return {
      message: offline
        ? "You're offline. Check the connection and try again."
        : "Couldn't reach the server. Check the connection and try again.",
    };
  }

  let message: string =
    (data && typeof data === "object" && (data.detail || data.message)) || err?.serverMessage || "";

  if (code === "geo_search_unavailable" || status === 503) {
    message =
      message ||
      "Address search isn't available right now; paste a link or coordinates, or use current location.";
  } else if (status === 429) {
    message = message || "Too many tries. Please wait a minute and try again.";
  } else if (status === 403) {
    message = message || "You can't change this location.";
  }
  if (!message || message === "Validation failed") message = "Something went wrong. Please try again.";
  return { status, code: code ? String(code) : undefined, message, data };
}

// ------------------------------------------------------------
// Lookups (CRM routes)
// ------------------------------------------------------------
export type ParseResult =
  | { kind: "link" | "coordinates"; lat: number; lng: number; outside_india?: boolean }
  | { kind: "address"; query?: string };

export function parseGeoText(text: string): Promise<ParseResult> {
  return customerApi.post("/crm/geo/parse/", { text });
}

export async function searchGeo(q: string, nearAddressId?: number | null): Promise<GeoSearchResult[]> {
  const params = new URLSearchParams({ q });
  if (nearAddressId) params.set("near", String(nearAddressId));
  const r: any = await customerApi.get(`/crm/geo/search/?${params.toString()}`);
  return (r?.results ?? r ?? []) as GeoSearchResult[];
}

export async function autocompleteGeo(
  q: string,
  session: string,
  nearAddressId?: number | null
): Promise<GeoSuggestion[]> {
  const params = new URLSearchParams({ q, session });
  if (nearAddressId) params.set("near", String(nearAddressId));
  const r: any = await customerApi.get(`/crm/geo/autocomplete/?${params.toString()}`);
  return (r?.results ?? r?.suggestions ?? r ?? []) as GeoSuggestion[];
}

export async function placeGeo(placeId: string, session: string): Promise<GeoSearchResult> {
  const params = new URLSearchParams({ place_id: placeId, session });
  const r: any = await customerApi.get(`/crm/geo/place/?${params.toString()}`);
  return {
    lat: Number(r.lat),
    lng: Number(r.lng),
    label: r.label || r.formatted_address || r.address || "",
    place_id: placeId,
  };
}

/** Where to centre the map for an address: its pin, else its pincode/city, else India. Never 503. */
export async function centerGeo(addressId: number): Promise<{ lat: number; lng: number; zoom: number; kind: string } | null> {
  const r: any = await customerApi.get(`/crm/geo/center/?near=${encodeURIComponent(String(addressId))}`);
  if (r == null || typeof r.lat !== "number") return null;
  return { lat: r.lat, lng: r.lng, zoom: Number(r.zoom) || 14, kind: r.kind || "area" };
}

export async function reverseGeo(lat: number, lng: number): Promise<string | null> {
  const params = new URLSearchParams({ lat: lat.toFixed(6), lng: lng.toFixed(6) });
  const r: any = await customerApi.get(`/crm/geo/reverse/?${params.toString()}`);
  return r?.label || r?.formatted_address || r?.address || null;
}

// ------------------------------------------------------------
// Writes
// ------------------------------------------------------------
export type GeoTarget =
  | { kind: "booking"; bookingId: number | string; addressId?: number | null }
  | { kind: "address"; addressId: number }
  | { kind: "draft" };

export function saveGeo(target: GeoTarget, body: GeoSaveBody): Promise<any> {
  if (target.kind === "booking") return customerApi.post(`/crm/bookings/${target.bookingId}/geo/`, body);
  if (target.kind === "address") return customerApi.post(`/crm/addresses/${target.addressId}/geo/`, body);
  return Promise.reject(new Error("Address not saved yet"));
}

export function saveAddressGeo(addressId: number, body: GeoSaveBody): Promise<any> {
  return customerApi.post(`/crm/addresses/${addressId}/geo/`, body);
}

/** Admin only (geo_can_clear). */
export function clearAddressGeo(addressId: number): Promise<any> {
  return customerApi.delete(`/crm/addresses/${addressId}/geo/`);
}

/** The body to resend a candidate the picker produced. */
export function candidateToBody(c: GeoCandidate, session?: string): GeoSaveBody {
  const body: GeoSaveBody = { method: c.method, lat: c.lat, lng: c.lng };
  if (c.method === "device" && c.accuracy_m != null) body.accuracy_m = Math.round(c.accuracy_m);
  if (c.method === "link" && c.link) body.link = c.link;
  if (c.method === "coordinates" && c.text) body.text = c.text;
  if (c.method === "search") {
    // The server re-resolves place_id; a result without one is saved as a map pin.
    if (!c.place_id) return { method: "pin", lat: c.lat, lng: c.lng };
    body.place_id = c.place_id;
    if (c.text) body.text = c.text;
    if (session) body.session = session;
  }
  return body;
}

// ------------------------------------------------------------
// Display helpers
// ------------------------------------------------------------
export function formatDistance(m?: number | null): string {
  if (m == null || !isFinite(m)) return "";
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

export function formatGeoDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

export function personLabel(p?: GeoPerson | null): string {
  if (!p?.name) return "";
  return p.role ? `${p.name} (${p.role})` : p.name;
}

/** "Pin saved · Phlebo at the door · ±8 m · 12 Dec, by Ravi (Phlebo)" */
export function geoSummary(g: Geo): string {
  const parts = ["Pin saved", g.source_label || "Saved"];
  if (g.accuracy_m != null) parts.push(`±${g.accuracy_m} m`);
  const when = formatGeoDate(g.captured_at);
  const who = personLabel(g.captured_by);
  if (when || who) parts.push([when, who ? `by ${who}` : ""].filter(Boolean).join(", "));
  return parts.join(" · ");
}

export function coordText(lat: number, lng: number): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

/** A plain Google Maps URL (no key, no API) to check a point. */
export function viewOnMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export type DirectionsKind = "pin" | "address" | "none";

/**
 * Directions from the server's directions_url / directions_kind (booking list).
 * For payloads without them (booking detail), fall back to the same free Maps URL
 * built from the pin or the address text.
 */
export function directionsFor(src: {
  directions_url?: string | null;
  directions_kind?: DirectionsKind | null;
  address?: any;
}): { url: string | null; kind: DirectionsKind } {
  if (src.directions_kind) {
    return { url: src.directions_url || null, kind: src.directions_url ? src.directions_kind : "none" };
  }
  const a = src.address;
  if (!a) return { url: null, kind: "none" };
  const base = "https://www.google.com/maps/dir/?api=1&destination=";
  if (a.geo && typeof a.geo.lat === "number") {
    return { url: `${base}${a.geo.lat.toFixed(6)},${a.geo.lng.toFixed(6)}`, kind: "pin" };
  }
  const loc = a.location || {};
  const text = [a.line1, a.line2, loc.city || a.city, [loc.state || a.state, loc.pincode || a.pincode].filter(Boolean).join(" ")]
    .map((s) => (s || "").toString().trim())
    .filter(Boolean)
    .join(", ");
  if (!text) return { url: null, kind: "none" };
  return { url: `${base}${encodeURIComponent(`${text}, India`)}`, kind: "address" };
}

export function openDirections(url: string | null) {
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function newSessionToken(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function isAdminUser(): boolean {
  try {
    return JSON.parse(localStorage.getItem("user") || "null")?.role?.name === "Admin";
  } catch {
    return false;
  }
}
