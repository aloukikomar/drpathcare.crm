// Booking "Map" drawer (geo phase 2, plan 8.1). Replaces the "Directions" row
// action and the LocationCard's Directions / View on map.
// - 360 px: full screen, sticky header (ref, Close) and footer (Directions, Call).
// - Desktop: right drawer, about 520 px.
// - House pin, plus the phlebo's dot only while the server says this booking is
//   in its live window. Polls every 15 s while open and the tab is visible; the
//   dot moves in place (no map reload).
// - Back closes the drawer only.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPinOff, Navigation, Phone, X } from "lucide-react";
import LiveMap, { type HouseMarker, type PersonMarker } from "./LiveMap";
import BookingAddressActions from "./BookingAddressActions";
import { phleboOnTheWay } from "../../api/phleboTracker";
import { centerGeo, getGeoConfig, openDirections, titleCase, type GeoConfig } from "../../api/geo";
import {
  agoText,
  dialable,
  etaText,
  getBookingMap,
  getTrackerAccess,
  getVisitTrail,
  haversineM,
  hhmm,
  markerLabel,
  secondsSince,
  STATE_COLOR,
  type BookingMap,
  type LiveState,
  type TrackerAccess,
} from "../../api/phleboTracker";
import { useLivePoll } from "../../hooks/useLivePoll";

interface Props {
  open: boolean;
  bookingId: number | string | null;
  refId?: string | null;
  onClose: () => void;
  /** After a pin save or an address change from the drawer (parent refreshes its row / card). */
  onChanged?: () => void;
}

/** live < 2 min, stale 2–10 min, else not sharing (S1: never "live" without a time). */
function effectiveState(server: LiveState, lastSeen: string | null, now: number): LiveState {
  const s = secondsSince(lastSeen, now);
  if (s == null) return server;
  if (server === "not_sharing" || server === "no_visits") return server;
  if (s > 600) return "not_sharing";
  if (s > 180) return "stale"; // live under 3 min (server LIVE_AGE, PM fix M1)
  return server === "stale" ? "stale" : "live";
}

export default function BookingMapDrawer({ open, bookingId, refId, onClose, onChanged }: Props) {
  const [cfg, setCfg] = useState<GeoConfig | null>(null);
  const [mapDown, setMapDown] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [areaCenter, setAreaCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [access, setAccess] = useState<TrackerAccess | null>(null);
  const [trail, setTrail] = useState<{ lat: number; lng: number }[] | null>(null);
  const [trailNote, setTrailNote] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  // While the pin picker / address drawer is open, Esc and the backdrop belong to them
  const overlayRef = useRef(false);
  const onOverlay = useCallback((o: boolean) => {
    overlayRef.current = o;
  }, []);
  const onCloseRef = useRef(() => {
    if (!overlayRef.current) onClose();
  });
  onCloseRef.current = () => {
    if (!overlayRef.current) onClose();
  };

  useEffect(() => {
    if (!open) return;
    let alive = true;
    getGeoConfig().then((c) => alive && setCfg(c));
    getTrackerAccess().then((a) => alive && setAccess(a));
    return () => {
      alive = false;
    };
  }, [open]);

  // A new booking: forget the previous one's extras
  useEffect(() => {
    setAreaCenter(null);
    setTrail(null);
    setTrailNote(null);
  }, [bookingId, open]);

  // Back gesture / browser Back closes only the drawer. One history entry per
  // open (StrictMode-safe: the entry is tagged with this drawer's id).
  const instId = useRef(`m${Math.random().toString(36).slice(2)}`);
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!open) return;
    const id = instId.current;
    if (window.history.state?.drpcMapDrawer !== id) {
      window.history.pushState({ ...(window.history.state || {}), drpcMapDrawer: id }, "");
    }
    const onPop = () => {
      if (window.history.state?.drpcMapDrawer !== id) onCloseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    closeBtn.current?.focus();
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      // Closed by the button / Esc / backdrop: drop the entry we added
      window.setTimeout(() => {
        if (!openRef.current && window.history.state?.drpcMapDrawer === id) window.history.back();
      }, 0);
    };
  }, [open]);

  // "updated 20 s ago" keeps counting between polls
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(t);
  }, [open]);

  const { data, error, loading, refresh } = useLivePoll<BookingMap>(
    () => getBookingMap(bookingId as any),
    [bookingId],
    {
      enabled: open && bookingId != null,
      intervalMs: 15000,
      signature: (d) => `${d.live?.last_seen ?? ""}|${d.status ?? ""}|${d.reason ?? ""}|${d.status_line ?? ""}`,
      // Visit done / cancelled: the server says poll:false
      keepPolling: (d) => d.poll !== false,
    }
  );

  // No pin: centre on the address's pincode area (server lookup, once per open)
  const noPinAddress = data && !data.pin && data.address_id ? data.address_id : null;
  useEffect(() => {
    setAreaCenter(null);
    if (!open || !noPinAddress || !cfg?.browser_key) return;
    let alive = true;
    centerGeo(noPinAddress)
      .then((c) => alive && c && setAreaCenter({ lat: c.lat, lng: c.lng }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, noPinAddress, cfg?.browser_key]);

  const pin = data?.pin && data.pin.lat != null && data.pin.lng != null ? { lat: Number(data.pin.lat), lng: Number(data.pin.lng) } : null;
  const live = data?.tracking_enabled === false ? null : data?.live ?? null;
  const state: LiveState | null = live ? effectiveState(live.state, live.last_seen, now) : null;
  const showDot = !!live && (state === "live" || state === "stale") && live.lat != null && live.lng != null;

  const houses = useMemo<HouseMarker[]>(() => (pin ? [{ id: "house", ...pin, title: "Customer address" }] : []), [pin?.lat, pin?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo<PersonMarker[]>(
    () =>
      showDot && live && state
        ? [{ id: "phlebo", lat: Number(live.lat), lng: Number(live.lng), color: STATE_COLOR[state], heading: live.heading ?? null, accuracy: live.accuracy, label: markerLabel(live.phlebo_name), title: `${live.phlebo_name} · ${state === "live" ? `live · updated ${agoText(live.last_seen, now)}` : `last seen ${agoText(live.last_seen, now)}`}` }]
        : [],
    [showDot, live?.lat, live?.lng, live?.heading, live?.accuracy, state, Math.floor(now / 60000)] // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!open) return null;

  const name = live?.phlebo_name || data?.phlebo?.name || "Phlebo";
  const mobile = dialable(data?.phlebo?.mobile);
  const dirKind = data?.directions_kind ?? "none";
  const dirUrl = data?.directions_url ?? null;
  const dirDisabled = !dirUrl || dirKind === "none";

  // Status line under the map
  const reasonText = data?.reason_text && data.reason_text !== data.status_line ? data.reason_text : null;
  let line: { text: string; tone: "green" | "amber" | "grey" } | null = null;
  if (live && state === "live") line = { text: `Phlebo ${name} · live · updated ${agoText(live.last_seen, now)}`, tone: "green" };
  else if (live && state === "stale") line = { text: `Phlebo ${name} · last seen ${agoText(live.last_seen, now)}`, tone: "amber" };
  else if (live && state === "not_sharing")
    line = { text: `${name} isn't sharing · last seen ${agoText(live.last_seen, now)}`, tone: "grey" };
  else if (reasonText) line = { text: reasonText, tone: "grey" };

  const distance =
    showDot && live
      ? live.distance_m ?? (pin ? haversineM(pin, { lat: Number(live.lat), lng: Number(live.lng) }) : null)
      : null;
  const eta = showDot && live ? etaText(distance, live.eta_text) : "";

  const toneCls = { green: "text-green-700", amber: "text-amber-700", grey: "text-gray-600" };
  const ref = data?.ref || refId || "";
  const mapCenter = pin ?? areaCenter;
  const flags = live?.flags || [];
  const istToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const canTrail =
    !!access?.can_view_visit_trail &&
    !!data?.phlebo?.id &&
    data?.tracking_enabled !== false &&
    !!data?.scheduled_date &&
    data.scheduled_date <= istToday &&
    !["open", "verified", "root_manager"].includes(data?.status || "");

  const toggleTrail = async () => {
    if (trail) {
      setTrail(null);
      return;
    }
    if (!data?.phlebo?.id || bookingId == null) return;
    setTrailNote("Loading trail…");
    try {
      const t = await getVisitTrail(data.phlebo.id, String(bookingId));
      if (!t.points.length) {
        setTrailNote("No location history for this visit. Location history is kept for 30 days.");
        return;
      }
      setTrail(t.points.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) })));
      const m = t.markers || {};
      const parts = [
        m.arrived_at ? `arrived ${hhmm(m.arrived_at)}` : null,
        m.left_at ? `left ${hhmm(m.left_at)}` : null,
        m.sample_at ? `sample ${hhmm(m.sample_at)}` : null,
        m.payment_at ? `payment ${hhmm(m.payment_at)}` : null,
      ].filter(Boolean);
      let mins = "";
      if (m.arrived_at && m.left_at) mins = ` · ${Math.max(0, Math.round((Date.parse(m.left_at) - Date.parse(m.arrived_at)) / 60000))} min at the address`;
      setTrailNote(parts.length ? `Trail: ${parts.join(" · ")}${mins}` : "Trail shown on the map.");
    } catch (e: any) {
      const st = e?.response?.status;
      setTrailNote(st === 400 ? "Location history is kept for 30 days." : "Couldn't load the trail.");
    }
  };

  const body = (
    <>
      <div className="fixed inset-0 z-[60] bg-black/40" onClick={() => onCloseRef.current()} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Map for booking ${ref}`}
        className="fixed inset-0 z-[61] flex flex-col bg-white shadow-xl sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[520px]"
      >
        {/* Sticky header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-gray-900">Map · {ref}</h2>
            <p className="truncate text-xs text-gray-500">Customer address and the phlebo during the visit</p>
          </div>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close map" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-gray-100">
            <X className="h-5 w-5 text-gray-600" />
          </button>
        </div>

        {/* Map + lines */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="relative min-h-[260px] flex-1 p-3 pb-0">
            {cfg?.browser_key && !mapDown && (data || error) && (pin || showDot || mapCenter) ? (
              <LiveMap
                apiKey={cfg.browser_key}
                mapId={cfg.map_id}
                houses={houses}
                people={people}
                trail={trail}
                fitKey={`${bookingId}|${showDot ? 1 : 0}|${pin ? `${pin.lat},${pin.lng}` : 0}|${areaCenter ? 1 : 0}`}
                fallbackCenter={mapCenter}
                fallbackZoom={pin ? 16 : 14}
                onUnavailable={() => setMapDown(true)}
                className="h-full min-h-[260px]"
              />
            ) : (
              <div className="flex h-full min-h-[200px] items-center justify-center rounded-lg border border-dashed bg-gray-50 p-4 text-center text-sm text-gray-500">
                {loading || (!cfg && !error)
                  ? "Loading…"
                  : error
                  ? "Couldn't load the map details. Directions still work."
                  : !pin && !mapCenter
                  ? "No saved pin. Directions use the address text."
                  : "The map isn't available right now."}
              </div>
            )}
          </div>

          <div className="space-y-1.5 px-4 py-3 text-sm">
            {line && (
              <p className={`flex items-start gap-2 font-medium ${toneCls[line.tone]}`}>
                <span className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: line.tone === "green" ? STATE_COLOR.live : line.tone === "amber" ? STATE_COLOR.stale : STATE_COLOR.not_sharing }} />
                <span className="break-words">{line.text}</span>
              </p>
            )}
            {data?.status_line && <p className="break-words text-gray-800">{data.status_line}</p>}
            {eta && <p className="text-gray-600">{eta}</p>}
            {flags.length > 0 && showDot && (
              <p className="text-xs text-amber-700">⚠ {flags.includes("mocked") ? "Mock location reported" : "Low accuracy"}</p>
            )}
            {data && !pin && (
              <p className="flex items-start gap-1.5 text-gray-600">
                <MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                No saved pin. Directions use the address text.
              </p>
            )}
            {data?.area_text && !pin && <p className="break-words text-xs text-gray-500">Area: {titleCase(data.area_text)}</p>}
            {canTrail && (
              <button type="button" onClick={toggleTrail} className="min-h-[44px] text-sm font-medium text-primary hover:underline">
                {trail ? "Hide trail" : "Show trail for this visit"}
              </button>
            )}
            {trailNote && <p className="break-words text-xs text-gray-600">{trailNote}</p>}
            {error && data && <p className="text-xs text-gray-500">Couldn't refresh. Retrying…</p>}
            {data && bookingId != null && (
              <div className="pt-2">
                <BookingAddressActions
                  bookingId={String(bookingId)}
                  data={data}
                  liveStage={phleboOnTheWay(data)}
                  onOverlay={onOverlay}
                  onChanged={() => {
                    setTrail(null);
                    setTrailNote(null);
                    refresh();
                    onChanged?.();
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex shrink-0 flex-wrap gap-2 border-t px-4 py-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <button
            type="button"
            disabled={dirDisabled}
            onClick={() => openDirections(dirUrl)}
            title={dirKind === "address" ? "No pin saved: Maps will search the address text" : "Open directions in Google Maps"}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
              dirKind === "pin" && !dirDisabled ? "bg-green-600 text-white hover:bg-green-700" : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            <Navigation className="h-4 w-4" />
            {dirDisabled ? "No address" : dirKind === "pin" ? "Directions" : "Directions (address only)"}
          </button>
          {mobile && (
            <a
              href={`tel:${mobile}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5"
            >
              <Phone className="h-4 w-4" /> Call phlebo
            </a>
          )}
        </div>
      </div>
    </>
  );

  return createPortal(body, document.body);
}
