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
  /** Picker → form only (not sent): the pin's pincode from the reverse lookup. */
  postal_checked?: boolean;
  postal_code?: string | null;
  postal_location?: GeoLocationOption | null;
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
  /** Bold first line (society / building name) */
  main_text?: string;
  /** Grey second line (area, city) */
  secondary_text?: string;
  /** Older payloads */
  secondary?: string;
  kind?: "place" | "area";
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

/**
 * Geo lookups are POST with a JSON body: customer text and coordinates stay
 * out of URLs and server logs.
 */
function geoPost(path: "search" | "autocomplete" | "place" | "reverse" | "center", body: Record<string, unknown>): Promise<any> {
  return customerApi.post(`/crm/geo/${path}/`, body);
}

export function parseGeoText(text: string): Promise<ParseResult> {
  return customerApi.post("/crm/geo/parse/", { text });
}

export async function searchGeo(q: string, nearAddressId?: number | null): Promise<GeoSearchResult[]> {
  const r: any = await geoPost("search", { q, ...(nearAddressId ? { near: nearAddressId } : {}) });
  return (r?.results ?? r ?? []) as GeoSearchResult[];
}

export async function autocompleteGeo(
  q: string,
  session: string,
  nearAddressId?: number | null
): Promise<GeoSuggestion[]> {
  const r: any = await geoPost("autocomplete", { q, session, ...(nearAddressId ? { near: nearAddressId } : {}) });
  return (r?.results ?? r?.suggestions ?? r ?? []) as GeoSuggestion[];
}

/** A pincode-master row (users_location). */
export interface GeoLocationOption {
  id: number;
  pincode: string;
  city: string;
  state: string;
}

/** Address fields the server built from a Google place / reverse lookup. */
export interface GeoPrefill {
  line1?: string;
  line2?: string;
  pincode?: string | null;
  location?: GeoLocationOption | null;
  location_match?: "exact" | "reverse" | "none";
}

export interface GeoPlace extends GeoSearchResult {
  kind?: "place" | "area";
  prefill?: GeoPrefill | null;
}

export async function placeGeo(placeId: string, session: string, mainText?: string | null): Promise<GeoPlace> {
  const r: any = await geoPost("place", { place_id: placeId, session, ...(mainText ? { main_text: mainText.slice(0, 120) } : {}) });
  return {
    lat: Number(r.lat),
    lng: Number(r.lng),
    label: r.label || r.formatted_address || r.address || "",
    place_id: placeId,
    kind: r.kind,
    prefill: r.prefill ?? null,
  };
}

/** Where to centre the map for an address: its pin, else its pincode/city, else India. Never 503. */
export async function centerGeo(addressId: number): Promise<{ lat: number; lng: number; zoom: number; kind: string } | null> {
  const r: any = await geoPost("center", { near: addressId });
  if (r == null || typeof r.lat !== "number") return null;
  return { lat: r.lat, lng: r.lng, zoom: Number(r.zoom) || 14, kind: r.kind || "area" };
}

export async function reverseGeo(lat: number, lng: number): Promise<string | null> {
  return (await reverseGeoFull(lat, lng)).label;
}

/** "Near: …" label, the point's pincode and (no `near`) an address prefill without line1. */
export async function reverseGeoFull(
  lat: number,
  lng: number
): Promise<{ label: string | null; postal_code: string | null; prefill: GeoPrefill | null }> {
  const r: any = await geoPost("reverse", { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  return {
    label: r?.label || r?.formatted_address || null,
    postal_code: r?.postal_code || null,
    prefill: r?.prefill ?? null,
  };
}

/**
 * The pin's pincode → our pincode master row. Uses the reverse prefill's
 * location; when it has none, the same pincode lookup the address form uses
 * (exact pincode match only). null = not in our master.
 */
/**
 * Exact pincode → our pincode master row (pincodes are unique in the master).
 * Uses the existing location search (substring match) and keeps only the row
 * whose pincode equals the 6 digits. null = not in our master; throws on network errors.
 */
export async function findPincode(pincode: string): Promise<GeoLocationOption | null> {
  const pc = String(pincode || "").trim();
  if (!/^\d{6}$/.test(pc)) return null;
  const r: any = await customerApi.get(`/client/location/?search=${encodeURIComponent(pc)}`);
  const list: GeoLocationOption[] = r?.results || r?.data?.results || r?.data || [];
  return (Array.isArray(list) ? list : []).find((x) => String(x.pincode) === pc) || null;
}

/** The pin's pincode → master row: the reverse prefill's location, else findPincode. */
export async function pincodeMasterFor(
  postal: string | null,
  loc: GeoLocationOption | null | undefined
): Promise<GeoLocationOption | null> {
  if (loc && loc.id && (!postal || loc.pincode === postal)) return loc;
  if (!postal) return null;
  try {
    return await findPincode(postal);
  } catch {
    return null;
  }
}

/** Pin pincode vs form pincode: "same", "fill" (form empty) or "offer". */
export type PincodeOffer = { key: string; postal: string; loc: GeoLocationOption | null; current: string };
export const pinKey = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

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

/** "BENGALURU URBAN" → "Bengaluru Urban" (pincode master is India Post capitals). */
export function titleCase(v?: string | null): string {
  return (v || "")
    .toLowerCase()
    .replace(/(^|[\s\-/(.])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

/** "560048, Bengaluru Urban, Karnataka" */
export function locationLabel(l?: { pincode?: string; city?: string; state?: string } | null): string {
  if (!l) return "";
  return [l.pincode, titleCase(l.city), titleCase(l.state)].filter(Boolean).join(", ");
}

/** Join flat / house no. onto line1 ("A-1203, Prestige …"), capped at 255. */
export function joinLine1(flat: string, line1: string): string {
  const f = flat.trim();
  const l = line1.trim();
  // Not added again when line1 already starts with it
  if (f && l.toLowerCase().startsWith(f.toLowerCase())) return l.slice(0, 255);
  return (f && l ? `${f}, ${l}` : f || l).slice(0, 255);
}
