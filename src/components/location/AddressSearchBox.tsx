// "Search society, building or area" box at the top of the address form.
// - Suggestions from 3 characters (300 ms debounce, one Places session token per
//   search, renewed after each selection), via the backend only.
// - A pasted WhatsApp / Google Maps link or "lat,lng" goes through geo/parse,
//   then a reverse lookup for the area + pincode.
// - Hidden when there's no Maps key or search is unavailable (503); after a 429
//   suggestions stop quietly. Manual entry is never blocked.
import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Search } from "lucide-react";
import {
  autocompleteGeo,
  getGeoConfig,
  newSessionToken,
  parseGeoText,
  placeGeo,
  reverseGeoFull,
  toGeoError,
  type GeoPrefill,
  type GeoSuggestion,
} from "../../api/geo";

export interface AddressPick {
  source: "suggestion" | "link" | "coordinates";
  lat: number;
  lng: number;
  /** place = building / society; area = approximate; point = pasted link / coordinates */
  kind: "place" | "area" | "point";
  place_id?: string;
  main_text?: string;
  /** The pasted link / coordinates text (resent so the server re-parses it). */
  text?: string;
  label?: string;
  prefill: GeoPrefill | null;
}

interface Props {
  onPick: (p: AddressPick) => void;
  /** Biases suggestions to this saved address's area. */
  nearAddressId?: number | null;
  disabled?: boolean;
  /**
   * Inside the location picker: always shown (links / coordinates work without
   * search), no field label, no address prefill lookup for links.
   */
  inPicker?: boolean;
  /** Focus on open (desktop pointers only; phones would pop the keyboard over the form). */
  autoFocus?: boolean;
}

export default function AddressSearchBox({ onPick, nearAddressId, disabled, inPicker = false, autoFocus = false }: Props) {
  const [enabled, setEnabled] = useState(inPicker);
  const [suggestOff, setSuggestOff] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = inPicker ? "picker-search" : "addr-search";
  const [text, setText] = useState("");
  const [items, setItems] = useState<GeoSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const session = useRef<string | null>(null);
  const stopped = useRef(false); // after a 429: no more suggestions this form session
  const skipNext = useRef(false); // don't autocomplete text we set ourselves
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    getGeoConfig().then((c) => {
      if (!alive) return;
      if (inPicker) setSuggestOff(!c.available);
      else setEnabled(!!c.browser_key);
    });
    return () => {
      alive = false;
    };
  }, [inPicker]);

  // Tap outside closes the list
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    if (!enabled || !autoFocus) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
  }, [enabled, autoFocus]);

  // Suggestions: 3+ characters, 300 ms debounce
  useEffect(() => {
    if (!enabled || stopped.current || suggestOff) return;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    const q = text.trim();
    if (q.length < 3 || q.includes("://") || /^\s*-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$/.test(q)) {
      setItems([]);
      return;
    }
    if (!session.current) session.current = newSessionToken();
    let alive = true;
    const t = setTimeout(() => {
      autocompleteGeo(q, session.current as string, nearAddressId)
        .then((r) => {
          if (!alive) return;
          setItems((r || []).slice(0, 5));
          setHi(-1);
          setOpen(true);
          if (!r || r.length === 0) setNote("No matches. Try the area or society name, or paste a map link.");
        })
        .catch((e) => {
          const ge = toGeoError(e);
          if (ge.status === 503 || ge.status === 404) {
            // search off: the form hides the box; the picker keeps it for links / coordinates
            if (inPicker) setSuggestOff(true);
            else setEnabled(false);
          }
          if (ge.status === 429) {
            stopped.current = true;
            setItems([]);
          }
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, enabled, suggestOff]);

  const choose = async (s: GeoSuggestion) => {
    setOpen(false);
    setItems([]);
    setBusy(true);
    setNote(null);
    const tok = session.current || newSessionToken();
    try {
      const main = s.main_text || s.label;
      const p = await placeGeo(s.place_id, tok, main);
      skipNext.current = true;
      setText(main);
      onPick({
        source: "suggestion",
        lat: p.lat,
        lng: p.lng,
        kind: (p as any).approximate === true || (p.kind || s.kind) === "area" ? "area" : "place",
        place_id: s.place_id,
        main_text: main,
        label: p.label,
        prefill: p.prefill ?? null,
      });
    } catch (e) {
      const ge = toGeoError(e);
      if (ge.status === 429 || ge.status === 503) setNote("Search isn't available right now. Type the address below.");
      else setNote(ge.message);
    } finally {
      session.current = null; // new token after each selection
      setBusy(false);
    }
  };

  // Links / coordinates (paste or Enter)
  const tryParse = async (raw: string) => {
    const v = raw.trim();
    if (!v) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await parseGeoText(v);
      if (r.kind !== "link" && r.kind !== "coordinates") return; // an address: suggestions handle it
      setOpen(false);
      setItems([]);
      let prefill: GeoPrefill | null = null;
      if (!inPicker) {
        try {
          prefill = (await reverseGeoFull(Number(r.lat), Number(r.lng))).prefill;
        } catch {
          prefill = null; // pin still set; fields stay as typed
        }
      }
      onPick({ source: r.kind, lat: Number(r.lat), lng: Number(r.lng), kind: "point", text: v, prefill });
      if (!inPicker)
        setNote(r.kind === "link" ? "Pin set from the link. Add the building / society below." : "Pin set from the coordinates. Add the building / society below.");
    } catch (e) {
      const ge = toGeoError(e);
      if (v.includes("://")) setNote(ge.message); // only explain failures for links
    } finally {
      setBusy(false);
    }
  };

  if (!enabled) return null;

  return (
    <div ref={boxRef} className={inPicker ? "" : "mb-4"}>
      <label className={inPicker ? "sr-only" : "mb-1 block text-sm font-medium"} htmlFor={inputId}>
        {inPicker ? "Map link, coordinates or address" : "Search society, building or area"}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          name="dp-place-search"
          autoComplete="dp-place-search"
          disabled={disabled}
          value={text}
          placeholder={inPicker ? "Map link, lat,lng or a place name" : "e.g. Prestige Shantiniketan, Whitefield"}
          onChange={(e) => {
            setText(e.target.value);
            setNote(null);
          }}
          onFocus={() => items.length && setOpen(true)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted) setTimeout(() => tryParse(pasted), 0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && items.length) {
              e.preventDefault();
              setOpen(true);
              setHi((h) => Math.min(items.length - 1, h + 1));
            } else if (e.key === "ArrowUp" && items.length) {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && hi >= 0 && items[hi]) choose(items[hi]);
              else tryParse(text);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={`${inputId}-list`}
          className="w-full rounded border py-2 pl-9 pr-9"
        />
        {busy && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400" />}
      </div>

      {/* Inline (not a floating popover), full width */}
      {open && items.length > 0 && (
        <ul id={`${inputId}-list`} role="listbox" className="mt-1 divide-y overflow-hidden rounded border bg-white shadow-sm">
          {items.map((s, i) => (
            <li key={s.place_id} role="option" aria-selected={i === hi}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s)}
                onMouseEnter={() => setHi(i)}
                className={`flex min-h-[44px] w-full items-start gap-2 px-3 py-2 text-left text-sm ${i === hi ? "bg-gray-100" : "hover:bg-gray-50"}`}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-gray-900">{s.main_text || s.label}</span>
                  {(s.secondary_text || s.secondary) && (
                    <span className="block break-words text-xs text-gray-500">{s.secondary_text || s.secondary}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-xs text-gray-500">
        <span>Or paste a WhatsApp location, map link or coordinates.</span>
        <span className="whitespace-nowrap">Powered by Google</span>
      </div>
      {note && <p className="mt-1 text-xs text-gray-600">{note}</p>}
    </div>
  );
}
