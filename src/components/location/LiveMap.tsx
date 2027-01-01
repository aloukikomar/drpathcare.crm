// Map with house pins, live phlebo dots, accuracy circles and a trail line
// (geo phase 2). The map is created once; later data only moves, adds or removes
// markers (marker.setPosition), so polling never reloads the map or Maps JS.
import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, mapsAuthFailed, onMapsAuthFailure } from "./googleMaps";

export interface LatLngLit {
  lat: number;
  lng: number;
}

export interface HouseMarker extends LatLngLit {
  id: string;
  /** Short text inside the pin ("1", "2", …); empty = plain house. */
  label?: string;
  title?: string;
  highlight?: boolean;
  muted?: boolean;
  onClick?: () => void;
}

export interface PersonMarker extends LatLngLit {
  id: string;
  color: string;
  title?: string;
  heading?: number | null;
  /** Accuracy circle when over 50 m. */
  accuracy?: number | null;
  /** Focused on the tracker: drawn larger, label on top. */
  selected?: boolean;
  /** Full name under the badge ("Ravi Kumar"). */
  label?: string;
  onClick?: () => void;
}

interface Props {
  apiKey: string;
  mapId?: string | null;
  houses: HouseMarker[];
  people: PersonMarker[];
  trail?: LatLngLit[] | null;
  /** Fit the view to every marker whenever this changes (open, focus change). */
  fitKey: string;
  fallbackCenter?: LatLngLit | null;
  fallbackZoom?: number;
  onUnavailable?: () => void;
  className?: string;
  unavailableText?: string;
}

const INDIA = { lat: 22.5, lng: 79 };

function houseIcon(maps: any, label: string, highlight: boolean, muted: boolean) {
  const fill = muted ? "#9ca3af" : highlight ? "#dc2626" : "#635bff";
  const text = label
    ? `<text x="16" y="19" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#fff">${label.replace(/[^0-9A-Za-z]/g, "").slice(0, 3)}</text>`
    : `<path d="M10 17.5 16 12l6 5.5V23h-4v-3.5h-4V23h-4z" fill="#fff"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 41 16 41s15-14 15-25.2C31 7.6 24.3 1 16 1z" fill="${fill}" stroke="#fff" stroke-width="2"/>${text}</svg>`;
  return {
    url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg),
    scaledSize: new maps.Size(32, 42),
    anchor: new maps.Point(16, 41),
  };
}

const xmlEscape = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Phlebo "scooter badge": a 40×40 rounded square in the status colour with a
 * white two-wheeler, a pointer under it whose tip marks the position, and the
 * phlebo's name in a white pill below. Selected (focused): 1.2×.
 */
function personIcon(maps: any, color: string, selected: boolean, label: string) {
  const text = label.length > 20 ? label.slice(0, 19) + "…" : label;
  const pillW = text ? Math.ceil(text.length * 6.6 + 14) : 0;
  const W = Math.max(44, pillW + 4);
  const H = text ? 72 : 50;
  const x0 = (W - 44) / 2; // badge offset
  const pill = text
    ? `<g filter="url(#s)"><rect x="${(W - pillW) / 2}" y="52" width="${pillW}" height="18" rx="9" fill="#fff"/></g>` +
      `<text x="${W / 2}" y="64.5" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="11.5" font-weight="600" fill="#111827">${xmlEscape(text)}</text>`
    : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><filter id="s" x="-20%" y="-40%" width="140%" height="180%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-opacity="0.3"/></filter></defs>` +
    `<g transform="translate(${x0} 0)">` +
    `<path d="M15 39 22 48.5 29 39z" fill="${color}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>` +
    `<rect x="2" y="2" width="40" height="40" rx="12" fill="${color}" stroke="#fff" stroke-width="3"/>` +
    `<path d="M18 40.5h8" stroke="${color}" stroke-width="3"/>` +
    `<g fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">` +
    `<circle cx="13" cy="29" r="4"/><circle cx="31" cy="29" r="4"/>` +
    `<path d="M17 29h8l4-9h-5M24 20l-3-6h-4M13 29l4-8h6"/></g></g>` +
    pill +
    `</svg>`;
  const k = selected ? 1.2 : 1;
  return {
    url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg),
    scaledSize: new maps.Size(Math.round(W * k), Math.round(H * k)),
    anchor: new maps.Point(Math.round((W / 2) * k), Math.round(48.5 * k)),
  };
}

/** Auto-fit never zooms in past this (street level). */
const FIT_MAX_ZOOM = 16;

export default function LiveMap({
  apiKey,
  mapId,
  houses,
  people,
  trail,
  fitKey,
  fallbackCenter,
  fallbackZoom = 13,
  onUnavailable,
  className = "",
  unavailableText = "The map isn't available right now.",
}: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapsRef = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const houseRefs = useRef(new Map<string, { m: any; key: string; click?: () => void }>());
  const personRefs = useRef(new Map<string, { m: any; c: any; key: string; click?: () => void }>());
  const trailRef = useRef<any>(null);
  const fittedKey = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Create the map once
  useEffect(() => {
    let cancelled = false;
    const fail = () => {
      if (cancelled) return;
      setFailed(true);
      onUnavailable?.();
    };
    if (mapsAuthFailed()) {
      fail();
      return;
    }
    const off = onMapsAuthFailure(fail);
    loadGoogleMaps(apiKey)
      .then((maps) => {
        if (cancelled || !divRef.current) return;
        mapsRef.current = maps;
        mapRef.current = new maps.Map(divRef.current, {
          center: fallbackCenter ?? INDIA,
          zoom: fallbackCenter ? fallbackZoom : 5,
          ...(mapId ? { mapId } : {}),
          gestureHandling: "greedy",
          streetViewControl: false,
          fullscreenControl: false,
          mapTypeControl: false,
          clickableIcons: false,
        });
        setReady(true);
      })
      .catch(fail);
    const houseMap = houseRefs.current;
    const personMap = personRefs.current;
    return () => {
      cancelled = true;
      off();
      houseMap.forEach((h) => h.m.setMap(null));
      personMap.forEach((p) => {
        p.m.setMap(null);
        p.c?.setMap(null);
      });
      houseMap.clear();
      personMap.clear();
      trailRef.current?.setMap(null);
      trailRef.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, mapId]);

  // Sync markers in place
  useEffect(() => {
    const maps = mapsRef.current;
    const map = mapRef.current;
    if (!ready || !maps || !map) return;

    // Houses
    const seenH = new Set<string>();
    for (const h of houses) {
      seenH.add(h.id);
      const key = `${h.label ?? ""}|${h.highlight ? 1 : 0}|${h.muted ? 1 : 0}`;
      let ref = houseRefs.current.get(h.id);
      if (!ref) {
        const m = new maps.Marker({ map, position: h, icon: houseIcon(maps, h.label ?? "", !!h.highlight, !!h.muted), title: h.title, zIndex: 10 });
        ref = { m, key };
        const r = ref;
        m.addListener("click", () => r.click?.());
        houseRefs.current.set(h.id, ref);
      } else {
        ref.m.setPosition(h);
        if (ref.key !== key) ref.m.setIcon(houseIcon(maps, h.label ?? "", !!h.highlight, !!h.muted));
        ref.m.setTitle(h.title ?? null);
      }
      ref.key = key;
      ref.click = h.onClick;
      ref.m.setCursor(h.onClick ? "pointer" : null);
    }
    houseRefs.current.forEach((r, id) => {
      if (!seenH.has(id)) {
        r.m.setMap(null);
        houseRefs.current.delete(id);
      }
    });

    // People
    const seenP = new Set<string>();
    for (const p of people) {
      seenP.add(p.id);
      const key = `${p.color}|${p.selected ? 1 : 0}|${p.label ?? ""}`;
      let ref = personRefs.current.get(p.id);
      if (!ref) {
        const m = new maps.Marker({ map, position: p, icon: personIcon(maps, p.color, !!p.selected, p.label ?? ""), title: p.title, zIndex: p.selected ? 30 : 20 });
        const c = new maps.Circle({ map: null, center: p, radius: 0, strokeColor: p.color, strokeOpacity: 0.5, strokeWeight: 1, fillColor: p.color, fillOpacity: 0.1, clickable: false });
        ref = { m, c, key };
        const r = ref;
        m.addListener("click", () => r.click?.());
        personRefs.current.set(p.id, ref);
      } else {
        ref.m.setPosition(p);
        if (ref.key !== key) {
          ref.m.setIcon(personIcon(maps, p.color, !!p.selected, p.label ?? ""));
          ref.m.setZIndex(p.selected ? 30 : 20);
        }
        ref.m.setTitle(p.title ?? null);
      }
      ref.key = key;
      ref.click = p.onClick;
      ref.m.setCursor(p.onClick ? "pointer" : null);
      const acc = p.accuracy ?? 0;
      if (acc > 50) {
        ref.c.setCenter(p);
        ref.c.setRadius(acc);
        ref.c.setOptions({ strokeColor: p.color, fillColor: p.color });
        if (!ref.c.getMap()) ref.c.setMap(map);
      } else if (ref.c.getMap()) ref.c.setMap(null);
    }
    personRefs.current.forEach((r, id) => {
      if (!seenP.has(id)) {
        r.m.setMap(null);
        r.c?.setMap(null);
        personRefs.current.delete(id);
      }
    });

    // Trail
    if (trail && trail.length > 1) {
      if (!trailRef.current) {
        trailRef.current = new maps.Polyline({ map, path: trail, strokeColor: "#635bff", strokeOpacity: 0.7, strokeWeight: 3, clickable: false, zIndex: 1 });
      } else {
        trailRef.current.setPath(trail);
        if (!trailRef.current.getMap()) trailRef.current.setMap(map);
      }
    } else if (trailRef.current) trailRef.current.setMap(null);

    // Fit once per fitKey
    if (fittedKey.current !== fitKey) {
      const pts: LatLngLit[] = [...houses, ...people];
      if (pts.length || fallbackCenter) {
        fittedKey.current = fitKey;
        if (pts.length === 1) {
          map.setCenter(pts[0]);
          map.setZoom(FIT_MAX_ZOOM);
        } else if (pts.length > 1) {
          const b = new maps.LatLngBounds();
          pts.forEach((p) => b.extend(p));
          // Top room for the phlebo badge + name label drawn above its point (about 86 px
          // when focused); never closer than street level for markers next to each other.
          map.fitBounds(b, { top: 96, right: 48, bottom: 40, left: 48 });
          maps.event.addListenerOnce(map, "idle", () => {
            if ((map.getZoom() ?? 0) > FIT_MAX_ZOOM) map.setZoom(FIT_MAX_ZOOM);
          });
        } else if (fallbackCenter) {
          map.setCenter(fallbackCenter);
          map.setZoom(fallbackZoom);
        }
      }
    }
  }, [ready, houses, people, trail, fitKey, fallbackCenter, fallbackZoom]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center rounded-lg border border-dashed bg-gray-50 p-4 text-center text-sm text-gray-500 ${className}`}>
        {unavailableText}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-lg border bg-gray-100 ${className}`}>
      <div ref={divRef} className="absolute inset-0" />
      {!ready && <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500">Loading map…</div>}
    </div>
  );
}
