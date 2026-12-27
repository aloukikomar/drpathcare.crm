// src/components/location/LocationPickerDialog.tsx
// CRM (staff) picker for a customer's address pin.
// Methods: current location · pick on map · paste / search. Every path ends on
// the map (or a text preview when no map key) with "Confirm location".
// All parsing and lookups go through the backend (/crm/geo/*).
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Loader2,
  Map as MapIcon,
  MapPin,
  Search,
  Trash2,
  X,
} from "lucide-react";
import GeoMap from "./GeoMap";
import {
  autocompleteGeo,
  candidateToBody,
  centerGeo,
  clearAddressGeo,
  coordText,
  formatDistance,
  formatGeoDate,
  getGeoConfig,
  newSessionToken,
  parseGeoText,
  personLabel,
  placeGeo,
  reverseGeo,
  saveGeo,
  searchGeo,
  toGeoError,
  viewOnMapsUrl,
  type Geo,
  type GeoCandidate,
  type GeoConfig,
  type GeoSaveBody,
  type GeoSearchResult,
  type GeoSuggestion,
  type GeoTarget,
} from "../../api/geo";

type Tab = "device" | "map" | "paste";
type LatLng = { lat: number; lng: number };

const INDIA: LatLng = { lat: 22.5, lng: 79 };

const METHOD_LABEL: Record<GeoCandidate["method"], string> = {
  device: "Current location",
  pin: "Picked on map",
  link: "Shared map link",
  coordinates: "Typed coordinates",
  search: "Found by address search",
};

export interface LocationPickerDialogProps {
  open: boolean;
  onClose: () => void;
  target: GeoTarget;
  /** The pin saved now (address.geo), or null. */
  geo: Geo | null;
  canEdit?: boolean;
  editReason?: string | null;
  /** Admin only (geo_can_clear): shows "Remove location". */
  canClear?: boolean;
  /** "View on map": show the pin only. */
  readOnly?: boolean;
  /** Address id used to bias search and for Remove. */
  addressId?: number | null;
  /** "110016 New Delhi": centres the map when there is no pin. */
  areaHint?: string | null;
  /** One-line address shown under the title. */
  addressText?: string | null;
  /** After a server save or remove. The parent refetches. */
  onSaved?: (res: any) => void;
  /** Draft target (new address): the chosen pin goes back to the form. */
  onPicked?: (c: GeoCandidate) => void;
  /** Open straight on the Remove confirm (Admin "Remove location" button). */
  startWithRemove?: boolean;
}

const areaCache = new Map<string, LatLng | null>();

export default function LocationPickerDialog(props: LocationPickerDialogProps) {
  if (!props.open) return null;
  return <PickerBody {...props} />;
}

function PickerBody({
  onClose,
  target,
  geo,
  canEdit = true,
  editReason,
  canClear = false,
  readOnly = false,
  addressId,
  areaHint,
  addressText,
  onSaved,
  onPicked,
  startWithRemove = false,
}: LocationPickerDialogProps) {
  const editable = canEdit && !readOnly;
  const isDraft = target.kind === "draft";
  const session = useRef(newSessionToken()).current;
  const secure = typeof window !== "undefined" && window.isSecureContext;

  const [config, setConfig] = useState<GeoConfig | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const hasMap = !!config?.browser_key && !mapUnavailable;

  const [tab, setTab] = useState<Tab>("paste");
  const [candidate, setCandidate] = useState<GeoCandidate | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const reverseOff = useRef(false);

  const [areaCenter, setAreaCenter] = useState<LatLng | null>(null);

  // device
  const [deviceAck, setDeviceAck] = useState(false);
  const [locating, setLocating] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  // paste / search
  const [pasteText, setPasteText] = useState("");
  const [addressMode, setAddressMode] = useState(false);
  const [pasteBusy, setPasteBusy] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<GeoSuggestion[]>([]);
  const [results, setResults] = useState<GeoSearchResult[]>([]);
  const autocompleteOff = useRef(false);
  const lastAutoQuery = useRef("");

  // save
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replaceInfo, setReplaceInfo] = useState<{ existing: any; distance_m: number | null; flags: Partial<GeoSaveBody> } | null>(null);
  const [outsideIndia, setOutsideIndia] = useState<{ message: string; flags: Partial<GeoSaveBody> } | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState(startWithRemove && canClear && !!geo);

  // Config (cached for the session)
  useEffect(() => {
    let alive = true;
    getGeoConfig().then((c) => alive && setConfig(c));
    return () => {
      alive = false;
    };
  }, []);

  // Escape closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !replaceInfo && !outsideIndia && !removeConfirm) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, replaceInfo, outsideIndia, removeConfirm]);

  // Centre when there's no pin: saved address → geo/center (pin / pincode area /
  // India; never 503). New address → a server search on its pincode + city.
  useEffect(() => {
    if (!hasMap || geo) return;
    let alive = true;
    if (addressId) {
      centerGeo(addressId)
        .then((c) => alive && c && c.kind !== "country" && setAreaCenter({ lat: c.lat, lng: c.lng }))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }
    if (!areaHint) return;
    const key = areaHint.trim().toLowerCase();
    if (areaCache.has(key)) {
      setAreaCenter(areaCache.get(key) ?? null);
      return;
    }
    searchGeo(`${areaHint}, India`)
      .then((r) => {
        const c = r?.[0] ? { lat: Number(r[0].lat), lng: Number(r[0].lng) } : null;
        areaCache.set(key, c);
        if (alive) setAreaCenter(c);
      })
      .catch(() => areaCache.set(key, null));
    return () => {
      alive = false;
    };
  }, [hasMap, geo, areaHint, addressId]);

  // "Near: …" under the new pin (reverse lookup; once per pin placement)
  useEffect(() => {
    setNear(null);
    if (!candidate || reverseOff.current) return;
    let alive = true;
    const t = setTimeout(() => {
      reverseGeo(candidate.lat, candidate.lng)
        .then((label) => alive && setNear(label))
        .catch((e) => {
          const ge = toGeoError(e);
          if (ge.status === 503 || ge.status === 404 || ge.status === 429) reverseOff.current = true;
        });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate?.lat, candidate?.lng]);

  // Autocomplete as the user keeps typing an address
  useEffect(() => {
    if (!addressMode || autocompleteOff.current) return;
    const q = pasteText.trim();
    if (q.length < 4) {
      setSuggestions([]);
      return;
    }
    if (q === lastAutoQuery.current) return;
    let alive = true;
    const t = setTimeout(() => {
      lastAutoQuery.current = q;
      autocompleteGeo(q, session, addressId)
        .then((s) => alive && setSuggestions(s || []))
        .catch((e) => {
          const ge = toGeoError(e);
          if (ge.status === 503 || ge.status === 404 || ge.status === 429) autocompleteOff.current = true;
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteText, addressMode]);

  const marker: LatLng | null = candidate ? { lat: candidate.lat, lng: candidate.lng } : geo ? { lat: geo.lat, lng: geo.lng } : null;
  const center = marker ?? areaCenter ?? INDIA;
  const zoom = marker ? 17 : areaCenter ? 14 : 5;

  const placePin = (c: GeoCandidate) => {
    setCandidate(c);
    setError(null);
  };

  // ---------------- Current location ----------------
  const useDevice = () => {
    setDeviceError(null);
    if (!("geolocation" in navigator)) {
      setDeviceError("This browser can't share its location. Paste a link or pick on the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        placePin({
          method: "device",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: Math.round(pos.coords.accuracy),
        });
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setDeviceError(
            "Location permission is blocked. Click the lock icon in the address bar, allow Location for this site, then try again."
          );
        } else if (err.code === err.TIMEOUT) {
          setDeviceError("Getting the location took too long. Move near a window or try again.");
        } else {
          setDeviceError("Your location isn't available right now. Check that location is turned on and try again.");
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  };

  // ---------------- Paste / search ----------------
  const runFind = async () => {
    const text = pasteText.trim();
    if (!text) return;
    setPasteBusy(true);
    setPasteError(null);
    setSuggestions([]);
    setResults([]);
    let stage: "parse" | "search" = "parse";
    try {
      const parsed = await parseGeoText(text);
      if (parsed.kind === "link" || parsed.kind === "coordinates") {
        setAddressMode(false);
        placePin({
          method: parsed.kind,
          lat: Number(parsed.lat),
          lng: Number(parsed.lng),
          ...(parsed.kind === "link" ? { link: text } : { text }),
        });
        return;
      }
      // An address (or a place-name link / plus code): server suggestions first,
      // else up to 5 server search results, on the server's query text.
      const query = ((parsed as { query?: string }).query || text).trim();
      if (query !== text) setPasteText(query);
      lastAutoQuery.current = query;
      setAddressMode(true);
      stage = "search";
      let found = false;
      if (!autocompleteOff.current && query.length >= 4) {
        try {
          const s = await autocompleteGeo(query, session, addressId);
          if (s?.length) {
            setSuggestions(s);
            found = true;
          }
        } catch (e) {
          const ge = toGeoError(e);
          if (ge.status === 503 || ge.status === 404 || ge.status === 429) autocompleteOff.current = true;
        }
      }
      if (!found) {
        const r = await searchGeo(query, addressId);
        if (r?.length) setResults(r);
        else setPasteError("Nothing found. Try adding the area or pincode, or paste a map link.");
      }
    } catch (e) {
      const ge = toGeoError(e);
      // Search throttled (429) = search unavailable: paste and current location still work
      setPasteError(stage === "search" && ge.status === 429 ? "Address search isn't available right now; paste a link or coordinates, or use current location." : ge.message);
    } finally {
      setPasteBusy(false);
    }
  };

  const chooseSuggestion = async (s: GeoSuggestion) => {
    setPasteBusy(true);
    setPasteError(null);
    try {
      const p = await placeGeo(s.place_id, session);
      setSuggestions([]);
      placePin({ method: "search", lat: p.lat, lng: p.lng, text: pasteText.trim(), place_id: s.place_id, label: p.label || s.label });
    } catch (e) {
      const ge = toGeoError(e);
      setPasteError(ge.status === 429 ? "Address search isn't available right now; paste a link or coordinates, or use current location." : ge.message);
    } finally {
      setPasteBusy(false);
    }
  };

  const chooseResult = (r: GeoSearchResult) => {
    setResults([]);
    placePin({
      method: "search",
      lat: Number(r.lat),
      lng: Number(r.lng),
      text: pasteText.trim(),
      place_id: r.place_id,
      label: r.label,
    });
  };

  // ---------------- Save ----------------
  const submit = async (flags: Partial<GeoSaveBody> = {}) => {
    if (!candidate || !editable) return;
    if (isDraft) {
      onPicked?.(candidate);
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: GeoSaveBody = { ...candidateToBody(candidate, session), ...flags };
      const res = await saveGeo(target, body);
      const warnings: any[] = Array.isArray(res?.warnings) ? res.warnings : res?.warning ? [res.warning] : [];
      warnings.forEach((w) => {
        const msg = typeof w === "string" ? w : w?.detail || w?.message;
        if (msg) toast.warn(String(msg));
      });
      toast.success("Location saved");
      onSaved?.(res);
      onClose();
    } catch (e) {
      const ge = toGeoError(e);
      if (ge.status === 409 && (ge.code === "geo_exists" || ge.data?.existing)) {
        setReplaceInfo({ existing: ge.data?.existing ?? null, distance_m: ge.data?.distance_m ?? null, flags });
      } else if (ge.code === "outside_india") {
        setOutsideIndia({ message: ge.message, flags });
      } else {
        setError(ge.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const removeLocation = async () => {
    const id = target.kind === "address" ? target.addressId : target.kind === "booking" ? target.addressId ?? addressId : addressId;
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      await clearAddressGeo(id);
      toast.success("Location removed");
      onSaved?.({ cleared: true });
      onClose();
    } catch (e) {
      setError(toGeoError(e).message);
    } finally {
      setSaving(false);
      setRemoveConfirm(false);
    }
  };

  const replaceText = useMemo(() => {
    if (!replaceInfo) return "";
    const ex = replaceInfo.existing || {};
    const who = personLabel(ex.captured_by);
    const src = ex.source_label ? ` (${ex.source_label})` : "";
    const when = formatGeoDate(ex.captured_at);
    const acc = ex.accuracy_m != null ? ` (±${ex.accuracy_m} m)` : "";
    const dist = formatDistance(replaceInfo.distance_m);
    return (
      `Replace the pin saved${who ? ` by ${who}` : ""}${src}${when ? ` on ${when}` : ""}${acc}?` +
      (dist ? ` The new pin is ${dist} away.` : "")
    );
  }, [replaceInfo]);

  const title = readOnly ? "Customer location" : geo ? "Replace location" : "Set location";

  // ============================ UI ============================
  return (
    <div className="fixed inset-0 !mt-0 z-[130] flex bg-black/40 sm:items-center sm:justify-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex h-full w-full flex-col bg-white sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-xl sm:shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">{title}</h2>
            {addressText && <p className="truncate text-xs text-gray-500" title={addressText}>{addressText}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-gray-100">
            <X className="h-5 w-5 text-gray-600" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <CurrentPinPanel geo={geo} />

          {canClear && geo && !isDraft && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRemoveConfirm(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-red-200 px-3 text-sm text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" /> Remove location
              </button>
            </div>
          )}

          {!canEdit && !readOnly && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              {editReason || "You can't change this location."}
            </div>
          )}

          {editable && (
            <>
              {/* Method tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1" role="tablist">
                <TabButton active={tab === "device"} onClick={() => setTab("device")} icon={<Crosshair className="h-4 w-4" />} label="Current location" />
                <TabButton
                  active={tab === "map"}
                  onClick={() => setTab("map")}
                  disabled={!hasMap}
                  title={!hasMap ? "The map isn't available" : undefined}
                  icon={<MapIcon className="h-4 w-4" />}
                  label="Pick on map"
                />
                <TabButton active={tab === "paste"} onClick={() => setTab("paste")} icon={<Search className="h-4 w-4" />} label="Paste / search" />
              </div>

              {tab === "device" && (
                <div className="space-y-2">
                  {!secure ? (
                    <p className="text-sm text-gray-600">Current location needs a secure (https) connection. Paste a link or pick on the map instead.</p>
                  ) : (
                    <>
                      <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>Only use this if you are at the customer's address. Your computer's location is not the customer's.</span>
                      </div>
                      <label className="flex items-start gap-2 text-sm text-gray-800">
                        <input type="checkbox" className="mt-1" checked={deviceAck} onChange={(e) => setDeviceAck(e.target.checked)} />
                        I am at the customer's address
                      </label>
                      <button
                        type="button"
                        disabled={!deviceAck || locating}
                        onClick={useDevice}
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-50 sm:w-auto"
                      >
                        {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
                        {locating ? "Getting location…" : "Use my current location"}
                      </button>
                    </>
                  )}
                  {deviceError && <p className="text-sm text-red-600">{deviceError}</p>}
                </div>
              )}

              {tab === "map" && hasMap && (
                <p className="text-sm text-gray-600">Tap the map or drag the pin to the customer's door, then confirm.</p>
              )}

              {tab === "paste" && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      value={pasteText}
                      onChange={(e) => {
                        const v = e.target.value;
                        // A fresh paste starts over (parse again first)
                        if (Math.abs(v.length - pasteText.length) > 5) {
                          setAddressMode(false);
                          setSuggestions([]);
                          setResults([]);
                        }
                        setPasteText(v);
                        setPasteError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          runFind();
                        }
                      }}
                      placeholder="Google Maps link, lat,lng or an address"
                      className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
                      aria-label="Paste a location"
                    />
                    <button
                      type="button"
                      onClick={runFind}
                      disabled={!pasteText.trim() || pasteBusy}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {pasteBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                      Find
                    </button>
                  </div>
                  <p className="text-xs text-gray-500">Works with WhatsApp locations, Google Maps share links, coordinates and addresses.</p>
                  {pasteError && <p className="text-sm text-red-600">{pasteError}</p>}
                  {(suggestions.length > 0 || results.length > 0) && (
                    <ul className="divide-y overflow-hidden rounded-md border">
                      {suggestions.map((s) => (
                        <li key={s.place_id}>
                          <button type="button" onClick={() => chooseSuggestion(s)} className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                            <span className="min-w-0">
                              <span className="block break-words text-gray-900">{s.label}</span>
                              {s.secondary && <span className="block break-words text-xs text-gray-500">{s.secondary}</span>}
                            </span>
                          </button>
                        </li>
                      ))}
                      {results.map((r, i) => (
                        <li key={`${r.place_id ?? i}`}>
                          <button type="button" onClick={() => chooseResult(r)} className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                            <span className="min-w-0 break-words text-gray-900">{r.label}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}

          {/* Map (or text preview when there's no map key) */}
          {config === null ? (
            <div className="flex h-[120px] items-center justify-center text-sm text-gray-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : hasMap ? (
            <GeoMap
              apiKey={config.browser_key as string}
              mapId={config.map_id}
              center={center}
              zoom={zoom}
              marker={marker}
              draggable={editable}
              onMove={(lat, lng) => placePin({ method: "pin", lat, lng })}
              onUnavailable={() => {
                setMapUnavailable(true);
                if (tab === "map") setTab("paste");
              }}
              className="h-[280px] sm:h-[340px]"
            />
          ) : (
            !candidate && !geo && editable && (
              <p className="text-xs text-gray-500">The map isn't available. Use current location or paste a link or coordinates; you can check the point on Google Maps before confirming.</p>
            )
          )}

          {/* New pin preview */}
          {candidate && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
              <div className="font-medium">
                New pin: {METHOD_LABEL[candidate.method]}
                {candidate.accuracy_m != null && <span className="font-normal"> · ±{candidate.accuracy_m} m</span>}
              </div>
              {candidate.label && <div className="break-words text-blue-800">{candidate.label}</div>}
              {near && <div className="break-words text-blue-800">Near: {near}</div>}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="tabular-nums">{coordText(candidate.lat, candidate.lng)}</span>
                <a href={viewOnMapsUrl(candidate.lat, candidate.lng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 underline">
                  View on Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              {candidate.method === "device" && candidate.accuracy_m != null && candidate.accuracy_m > 200 && (
                <div className="mt-1 text-amber-800">Low accuracy. Check the point before confirming.</div>
              )}
            </div>
          )}

          {!candidate && geo && !hasMap && config !== null && (
            <a href={viewOnMapsUrl(geo.lat, geo.lng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-700 underline">
              View saved pin on Google Maps <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        {/* Sticky footer */}
        <div className="flex gap-2 border-t bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className="min-h-[40px] flex-1 rounded-md border text-sm sm:flex-none sm:px-5">
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => submit()}
              disabled={!candidate || !editable || saving}
              title={!canEdit ? editReason || undefined : undefined}
              className="inline-flex min-h-[40px] flex-[2] items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white disabled:opacity-50 sm:ml-auto sm:flex-none"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm location
            </button>
          )}
        </div>

        {/* Confirms */}
        {replaceInfo && (
          <ConfirmBox
            text={replaceText}
            confirmLabel="Replace"
            busy={saving}
            onCancel={() => setReplaceInfo(null)}
            onConfirm={() => {
              const flags = { ...replaceInfo.flags, replace: true };
              setReplaceInfo(null);
              submit(flags);
            }}
          />
        )}
        {outsideIndia && (
          <ConfirmBox
            text={outsideIndia.message || "This point is outside India. Save it anyway?"}
            confirmLabel="Save anyway"
            busy={saving}
            onCancel={() => setOutsideIndia(null)}
            onConfirm={() => {
              const flags = { ...outsideIndia.flags, allow_outside_india: true };
              setOutsideIndia(null);
              submit(flags);
            }}
          />
        )}
        {removeConfirm && (
          <ConfirmBox
            text="Remove the saved location? Bookings on this address will fall back to directions by address text."
            confirmLabel="Remove"
            danger
            busy={saving}
            onCancel={() => (startWithRemove ? onClose() : setRemoveConfirm(false))}
            onConfirm={removeLocation}
          />
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------
export function CurrentPinPanel({ geo }: { geo: Geo | null }) {
  if (!geo) {
    return <div className="rounded-lg border border-dashed px-3 py-2 text-sm text-gray-600">No pin saved yet.</div>;
  }
  const who = personLabel(geo.captured_by);
  const when = formatGeoDate(geo.captured_at);
  return (
    <div className="space-y-2">
      <div className="rounded-lg border bg-gray-50 px-3 py-2 text-sm">
        <div className="flex items-center gap-1.5 font-medium text-gray-900">
          <MapPin className="h-4 w-4 shrink-0 text-green-600" /> Saved pin
        </div>
        <dl className="mt-1 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5 text-gray-700">
          <dt className="text-gray-500">Source</dt>
          <dd className="break-words">{geo.source_label || "—"}</dd>
          <dt className="text-gray-500">Saved by</dt>
          <dd className="break-words">{who || "—"}</dd>
          <dt className="text-gray-500">When</dt>
          <dd>{when || "—"}</dd>
          <dt className="text-gray-500">Accuracy</dt>
          <dd>{geo.accuracy_m != null ? `±${geo.accuracy_m} m` : "—"}</dd>
        </dl>
      </div>
      {geo.stale && <StaleNotice />}
    </div>
  );
}

export function StaleNotice() {
  return (
    <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>Needs checking: the address changed after the pin was saved; check it.</span>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  disabled,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={`flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-md px-1 text-[11px] font-medium leading-tight sm:flex-row sm:gap-1.5 sm:text-sm ${
        active ? "bg-white text-primary shadow-sm" : "text-gray-600 hover:text-gray-900"
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {icon}
      <span className="text-center">{label}</span>
    </button>
  );
}

function ConfirmBox({
  text,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
  busy,
}: {
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 p-4 sm:rounded-xl" onClick={onCancel}>
      <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-lg bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <p className="break-words text-sm text-gray-800">{text}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onCancel} className="min-h-[40px] flex-1 rounded-md border text-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[40px] flex-1 rounded-md text-sm font-medium text-white disabled:opacity-50 ${danger ? "bg-red-600" : "bg-primary"}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
