// Phlebo tracker page (geo phase 2, plan 8.2): phlebo dropdown + full-page map
// of live positions. Problems first: Not sharing (with the reason and Call),
// Stale, Live, then "No visits in progress" (collapsed, never a position).
// Polls every 10 s while the tab is visible (60 s after 5 idle minutes); markers
// move in place, the map is never reloaded.
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { ChevronDown, Phone, X } from "lucide-react";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";
import LiveMap, { type HouseMarker, type LatLngLit, type PersonMarker } from "../components/location/LiveMap";
import { getGeoConfig, type GeoConfig } from "../api/geo";
import {
  agoText,
  dialable,
  getTracker,
  getTrackerAccess,
  getTrail,
  hhmm,
  markerLabel,
  secondsSince,
  STATE_COLOR,
  STATE_LABEL,
  stopTrackingToday,
  warningText,
  type LiveState,
  type TrackerAccess,
  type TrackerPhlebo,
  type TrackerResponse,
} from "../api/phleboTracker";
import { useLivePoll } from "../hooks/useLivePoll";

const GROUPS: { state: LiveState; title: string }[] = [
  { state: "not_sharing", title: "Not sharing" },
  { state: "stale", title: "Stale" },
  { state: "live", title: "Live" },
];

/** Today in IST, "YYYY-MM-DD". */
function istToday(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/** Server state, aged on the client between polls (S1). */
function stateOf(p: TrackerPhlebo, now: number): LiveState {
  if (p.state === "no_visits" || p.state === "not_sharing") return p.state;
  const s = secondsSince(p.last_seen, now);
  if (s == null) return p.state;
  if (s > 600) return "not_sharing";
  if (s > 180) return "stale"; // live under 3 min (server LIVE_AGE, PM fix M1)
  return p.state;
}

function hasPoint(p: TrackerPhlebo) {
  return p.lat != null && p.lng != null;
}

/** A not-sharing phlebo gets a grey marker only at a point from today. */
function pointIsToday(p: TrackerPhlebo) {
  if (!p.last_seen) return false;
  const d = new Date(Date.parse(p.last_seen) + 330 * 60 * 1000).toISOString().slice(0, 10);
  return d === istToday();
}

/** Free-flow day: closed visits out of today's total, in any order. */
function stopsLine(p: TrackerPhlebo): string {
  return p.stops_total ? `Stops today ${p.stops_done ?? 0}/${p.stops_total}` : "";
}

export default function PhleboTracker() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cfg, setCfg] = useState<GeoConfig | null>(null);
  const [mapDown, setMapDown] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [card, setCard] = useState<number | null>(null);
  const [showIdle, setShowIdle] = useState(false);
  const [listUp, setListUp] = useState(false);
  const [trail, setTrail] = useState<LatLngLit[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const [stopping, setStopping] = useState<number | null>(null);

  // Access first: no polling and no Maps JS (key, billing) for users who can't view it.
  // undefined = checking; null = the access call failed (the tracker endpoint decides).
  const [access, setAccess] = useState<TrackerAccess | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    getTrackerAccess().then((a) => alive && setAccess(a));
    const t = window.setInterval(() => setNow(Date.now()), 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);
  const accessOk = access === null || (!!access && access.can_view && access.tracking_enabled);

  const sig = (d: TrackerResponse) => (d?.phlebos || []).map((p) => `${p.id}:${p.last_seen}:${p.state}:${p.stops_done}`).join("|");
  // Everyone (list, dropdown, markers) ...
  const { data, error, loading, refresh } = useLivePoll<TrackerResponse>(() => getTracker(), [], {
    enabled: accessOk,
    intervalMs: 10000,
    signature: sig,
  });
  // ... plus the focused phlebo's stops (only sent with ?phlebo=)
  const { data: focusData, refresh: refreshFocus } = useLivePoll<TrackerResponse>(() => getTracker(focusId), [focusId], {
    enabled: accessOk && focusId != null,
    intervalMs: 10000,
    signature: sig,
  });

  // Today's trail for the focused phlebo (S4), refreshed with the list
  const focusSeen = (focusData ?? data)?.phlebos?.find((p) => p.id === focusId)?.last_seen ?? null;
  useEffect(() => {
    if (!focusId) {
      setTrail(null);
      return;
    }
    let alive = true;
    getTrail(focusId, istToday())
      .then((pts) => alive && setTrail(pts.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }))))
      .catch(() => alive && setTrail(null));
    return () => {
      alive = false;
    };
    // refetch at most when a newer point arrives
  }, [focusId, focusSeen ? Math.floor(Date.parse(focusSeen) / 60000) : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const phlebos = useMemo(() => {
    const list = data?.phlebos ?? [];
    const f = focusId != null ? focusData?.phlebos?.find((p) => p.id === focusId) : null;
    return f ? list.map((p) => (p.id === f.id ? f : p)) : list;
  }, [data, focusData, focusId]);
  const byState = useMemo(() => {
    const g: Record<LiveState, TrackerPhlebo[]> = { live: [], stale: [], not_sharing: [], no_visits: [] };
    for (const p of phlebos) g[stateOf(p, now)].push(p);
    return g;
  }, [phlebos, now]);
  const focused = phlebos.find((p) => p.id === focusId) ?? null;
  const cardP = phlebos.find((p) => p.id === card) ?? null;

  const people = useMemo<PersonMarker[]>(() => {
    const list = focusId ? phlebos.filter((p) => p.id === focusId) : phlebos;
    return list
      .filter((p) => {
        const st = stateOf(p, now);
        if (st === "no_visits" || !hasPoint(p)) return false;
        return st !== "not_sharing" || pointIsToday(p);
      })
      .map((p) => {
        const st = stateOf(p, now);
        return {
          id: `p${p.id}`,
          lat: Number(p.lat),
          lng: Number(p.lng),
          color: STATE_COLOR[st],
          heading: st === "live" ? p.heading ?? null : null,
          accuracy: st === "live" ? p.accuracy ?? null : null,
          selected: p.id === focusId || p.id === card,
          label: markerLabel(p.name),
          title:
            st === "live"
              ? `${p.name} · live · updated ${agoText(p.last_seen, now)}`
              : `${p.name} · ${STATE_LABEL[st].toLowerCase()}${p.last_seen ? ` · last seen ${agoText(p.last_seen, now)}` : ""}`,
          onClick: () => setCard(p.id),
        };
      });
  }, [phlebos, focusId, card, now]);

  const houses = useMemo<HouseMarker[]>(() => {
    if (!focused?.stops) return [];
    return focused.stops
      .filter((s) => s.lat != null && s.lng != null)
      .map((s) => ({
        id: `b${s.booking_id}`,
        lat: Number(s.lat),
        lng: Number(s.lng),
        title: `${s.ref}${s.slot ? ` · ${s.slot}` : ""}${s.closed ? " · done" : ""}`,
        muted: !!s.closed,
        onClick: () => navigate(`/bookings/${s.booking_id}/edit`),
      }));
  }, [focused, navigate]);

  const fitKey = `${focusId ?? "all"}|${people.length > 0 ? 1 : 0}|${houses.length}`;

  const doStop = async (p: TrackerPhlebo) => {
    const clear = !!p.admin_stopped;
    const ok = window.confirm(
      clear
        ? `Allow tracking again today for ${p.name}?`
        : `Stop tracking for today for ${p.name}? Sharing stops on their next upload and won't start again until midnight.`
    );
    if (!ok) return;
    setStopping(p.id);
    try {
      await stopTrackingToday(p.id, clear);
      toast.success(clear ? "Tracking allowed again for today" : "Tracking stopped for today");
      refresh();
      refreshFocus();
    } catch (e: any) {
      toast.error(e?.serverMessage || "Couldn't change tracking");
    } finally {
      setStopping(null);
    }
  };

  const status = (error as any)?.response?.status;
  const off = (access && access.tracking_enabled === false) || (data && data.tracking_enabled === false);
  const denied = (access && !access.can_view) || status === 403 || data?.can_view === false;
  // Maps JS loads only once the server has confirmed this user may view the tracker
  const mapAllowed = !off && !denied && (!!access || !!data);
  useEffect(() => {
    if (mapAllowed && !cfg) getGeoConfig().then(setCfg);
  }, [mapAllowed, cfg]);

  const renderRow = (p: TrackerPhlebo) => {
    const st = stateOf(p, now);
    const mobile = dialable(p.mobile);
    const line = stopsLine(p);
    const isFocus = p.id === focusId;
    return (
      <li key={p.id} className={`rounded-lg border p-3 ${isFocus ? "border-primary bg-primary/5" : "bg-white"}`}>
        <button type="button" onClick={() => setFocusId(isFocus ? null : p.id)} className="block w-full min-w-0 text-left" aria-pressed={isFocus}>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: STATE_COLOR[st] }} />
            <span className="truncate font-medium text-gray-900">{p.name}</span>
          </div>
          <div className="mt-0.5 break-words text-sm text-gray-600">
            {st === "live" && `Live · ${agoText(p.last_seen, now)}`}
            {st === "stale" && `Last seen ${agoText(p.last_seen, now)}`}
            {st === "not_sharing" && (p.reason_text || (p.last_seen ? `Not sharing since ${hhmm(p.last_seen)}` : "Not sharing"))}
            {st === "no_visits" && (p.reason_text || "No visits in progress")}
          </div>
          {line && <div className="mt-0.5 break-words text-xs text-gray-500">{line}</div>}
          {p.warnings && p.warnings.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {p.warnings.map((w) => (
                <span key={w} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                  ⚠ {warningText(w)}
                </span>
              ))}
            </div>
          )}
          {st === "not_sharing" &&
            (p.has_push_device === false ? (
              <div className="mt-0.5 text-xs text-amber-700" title="The app isn't registered for notifications on their phone, so reminders can't reach them">
                No push device
              </div>
            ) : (
              p.last_nudge_at && <div className="mt-0.5 text-xs text-gray-400">Reminder sent {hhmm(p.last_nudge_at)}</div>
            ))}
        </button>
        {(mobile || data?.can_stop) && st !== "no_visits" && (
          <div className="mt-2 flex flex-wrap gap-2">
            {mobile && (
              <a href={`tel:${mobile}`} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5">
                <Phone className="h-4 w-4" /> Call
              </a>
            )}
            {data?.can_stop && (
              <button
                type="button"
                disabled={stopping === p.id}
                onClick={() => doStop(p)}
                className="inline-flex min-h-[44px] items-center rounded-md border border-red-200 px-3 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {p.admin_stopped ? "Allow tracking today" : "Stop tracking for today"}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  const active = byState.not_sharing.length + byState.stale.length + byState.live.length;

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onMenuToggle={() => setSidebarOpen(true)} title="Phlebo tracker" />

        {/* Sticky header: phlebo dropdown */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-white px-3 py-2">
          <label htmlFor="phlebo-pick" className="sr-only">
            Phlebo
          </label>
          <select
            id="phlebo-pick"
            value={focusId ?? ""}
            onChange={(e) => setFocusId(e.target.value ? Number(e.target.value) : null)}
            className="min-h-[44px] w-full rounded-md border border-gray-300 bg-white px-3 text-sm sm:w-72"
          >
            <option value="">All phlebos ({phlebos.length})</option>
            {[...phlebos]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {STATE_LABEL[stateOf(p, now)]}
                </option>
              ))}
          </select>
          <span className="text-xs text-gray-500">
            {byState.live.length} live · {byState.stale.length} stale · {byState.not_sharing.length} not sharing
          </span>
        </div>

        {off || denied ? (
          <div className="m-4 rounded-lg border bg-white p-6 text-center text-sm text-gray-600">
            {off ? "Phlebo tracking is turned off." : "You don't have access to the phlebo tracker."}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Map */}
            <div className={`relative shrink-0 p-2 lg:h-auto lg:flex-1 ${listUp ? "h-[30vh]" : "h-[55vh]"}`}>
              {mapAllowed && cfg?.browser_key && !mapDown ? (
                <LiveMap
                  apiKey={cfg.browser_key}
                  mapId={cfg.map_id}
                  houses={houses}
                  people={people}
                  trail={focusId ? trail : null}
                  fitKey={fitKey}
                  onUnavailable={() => setMapDown(true)}
                  className="h-full"
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-lg border border-dashed bg-gray-50 p-4 text-center text-sm text-gray-500">
                  {cfg ? "The map isn't available right now. The list still updates." : "Loading map…"}
                </div>
              )}

              {/* Mini card for a tapped marker */}
              {cardP && (
                <div className="absolute inset-x-4 bottom-4 z-10 rounded-lg border bg-white p-3 shadow-lg sm:left-auto sm:w-80">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-gray-900">{cardP.name}</div>
                      <div className="text-sm text-gray-600">
                        {STATE_LABEL[stateOf(cardP, now)]}
                        {cardP.last_seen ? ` · ${agoText(cardP.last_seen, now)}` : ""}
                      </div>
                      {stopsLine(cardP) && <div className="break-words text-xs text-gray-500">{stopsLine(cardP)}</div>}
                    </div>
                    <button type="button" onClick={() => setCard(null)} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-gray-100">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {dialable(cardP.mobile) && (
                      <a href={`tel:${dialable(cardP.mobile)}`} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary">
                        <Phone className="h-4 w-4" /> Call
                      </a>
                    )}
                    {focusId !== cardP.id && (
                      <button type="button" onClick={() => setFocusId(cardP.id)} className="inline-flex min-h-[44px] items-center rounded-md border px-3 text-sm text-gray-700">
                        Focus
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* List panel (bottom on phones, right on desktop) */}
            <div className="flex min-h-0 flex-1 flex-col border-t bg-gray-50 lg:w-[380px] lg:flex-none lg:border-l lg:border-t-0">
              <button
                type="button"
                onClick={() => setListUp((v) => !v)}
                className="flex min-h-[44px] shrink-0 items-center justify-center gap-1 text-xs font-medium text-gray-600 lg:hidden"
                aria-expanded={listUp}
              >
                <span className="h-1 w-10 rounded-full bg-gray-300" />
                <span className="sr-only">{listUp ? "Show more map" : "Show more list"}</span>
              </button>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4 lg:pt-3">
                {loading && !data && <p className="py-6 text-center text-sm text-gray-500">Loading…</p>}
                {error && !data && !denied && <p className="py-6 text-center text-sm text-gray-500">Couldn't load the tracker. Retrying…</p>}
                {data && phlebos.length === 0 && (
                  <p className="py-6 text-center text-sm text-gray-500">You don't have any phlebos in your team.</p>
                )}
                {data && phlebos.length > 0 && active === 0 && (
                  <p className="rounded-lg border bg-white p-4 text-center text-sm text-gray-600">
                    No phlebos have visits in progress right now. Sharing starts when a phlebo with visits today opens the app.
                  </p>
                )}
                {GROUPS.map(({ state, title }) =>
                  byState[state].length ? (
                    <section key={state}>
                      <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATE_COLOR[state] }} />
                        {title} ({byState[state].length})
                      </h3>
                      <ul className="space-y-2">{byState[state].map(renderRow)}</ul>
                    </section>
                  ) : null
                )}
                {byState.no_visits.length > 0 && (
                  <section>
                    <button
                      type="button"
                      onClick={() => setShowIdle((v) => !v)}
                      aria-expanded={showIdle}
                      className="mb-2 flex min-h-[44px] w-full items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500"
                    >
                      <ChevronDown className={`h-4 w-4 transition-transform ${showIdle ? "" : "-rotate-90"}`} />
                      No visits in progress ({byState.no_visits.length})
                    </button>
                    {showIdle && <ul className="space-y-2">{byState.no_visits.map(renderRow)}</ul>}
                  </section>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
