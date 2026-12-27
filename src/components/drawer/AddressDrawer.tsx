// src/components/address/AddressDrawer.tsx
// Address create / edit (Customers > Addresses, booking create > Customer details).
// Top: "Search society, building or area" prefills the fields + a draft pin.
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, MapPin, X } from "lucide-react";
import { customerApi } from "../../api/axios";
import LocationCard from "../location/LocationCard";
import LocationPickerDialog from "../location/LocationPickerDialog";
import AddressSearchBox, { type AddressPick } from "../location/AddressSearchBox";
import PincodeOfferBox from "../location/PincodeOffer";
import {
  candidateToBody,
  coordText,
  formatDistance,
  getGeoConfig,
  joinLine1,
  findPincode,
  pincodeMasterFor,
  pinKey,
  reverseGeoFull,
  saveAddressGeo,
  titleCase,
  toGeoError,
  type GeoCandidate,
  type GeoLocationOption,
  type PincodeOffer,
  type GeoSaveBody,
} from "../../api/geo";

interface LocationOption {
  id: number;
  city: string;
  state: string;
  pincode: string;
}

interface UserOption {
  id: number;
  first_name: string;
  last_name: string;
  mobile: string;
  email: string;
}

export interface AddressSavedExtra {
  /** Set when the address saved but its pin didn't (shown inline by the caller). */
  geoNote?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;

  /** address for edit mode OR {} for create */
  address?: any | null;

  /** When creating address inside booking flow */
  customerId?: number | null;

  onSaved?: (a: any, extra?: AddressSavedExtra) => void;
}

type DraftMeta = { kind: "place" | "area" | "point" | "manual"; name?: string; source?: string };

export default function AddressDrawer({ open, onClose, address, customerId, onSaved }: Props) {
  const isEdit = Boolean(address?.id);

  const [userQuery, setUserQuery] = useState("");
  const [userOptions, setUserOptions] = useState<UserOption[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);

  const [flatNo, setFlatNo] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  // Pincode (6 digits) → our pincode master → City / State (read-only) + location id
  const [pincode, setPincode] = useState("");
  const [selectedLocation, setSelectedLocation] = useState<LocationOption | null>(null);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [pincodeBusy, setPincodeBusy] = useState(false);
  const knownLoc = useRef<Map<string, LocationOption>>(new Map());

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ customer?: string; line1?: string; location?: string }>({});
  const [saving, setSaving] = useState(false);

  const flatRef = useRef<HTMLInputElement>(null);
  const pincodeRef = useRef<HTMLInputElement>(null);
  const [flatHint, setFlatHint] = useState(false);
  const [line1Hint, setLine1Hint] = useState(false);
  const line1Ref = useRef<HTMLInputElement>(null);
  // Lines as last filled by a pick (anything else is the user's own text)
  const lastFill = useRef<{ line1: string; line2: string }>({ line1: "", line2: "" });
  const linesRef = useRef({ line1: "", line2: "" });
  const [pincodeNote, setPincodeNote] = useState<string | null>(null);
  // Pin pincode ≠ form pincode → "Use this pincode?" (Replace / Keep, once per pin position)
  const [pinOffer, setPinOffer] = useState<PincodeOffer | null>(null);
  const keptPins = useRef<Set<string>>(new Set());
  const selRef = useRef<LocationOption | null>(null);
  selRef.current = selectedLocation;
  linesRef.current = { line1, line2 };

  // Location (pin): saved address → live copy (refetched after a pin change);
  // a draft pin (search / link / picker) is posted after the address is saved.
  const [liveAddress, setLiveAddress] = useState<any | null>(null);
  const [draftPin, setDraftPin] = useState<GeoCandidate | null>(null);
  const [draftMeta, setDraftMeta] = useState<DraftMeta | null>(null);
  const [draftPickerOpen, setDraftPickerOpen] = useState(false);
  const [geoAvailable, setGeoAvailable] = useState(false);

  // In-drawer confirm (pin move / outside India)
  const [ask, setAsk] = useState<{ text: string; yes: string; no: string; resolve: (v: boolean) => void } | null>(null);
  const confirmInline = (text: string, yes: string, no: string) =>
    new Promise<boolean>((resolve) => setAsk({ text, yes, no, resolve }));

  // ------------------------------------------------------------
  // Prefill form
  // ------------------------------------------------------------
  useEffect(() => {
    if (!open) return;

    setError(null);
    setFieldErrors({});
    setSaving(false);
    setLiveAddress(isEdit ? address : null);
    setDraftPin(null);
    setDraftMeta(null);
    setDraftPickerOpen(false);
    setFlatNo("");
    setFlatHint(false);
    setLine1Hint(false);
    lastFill.current = { line1: "", line2: "" };
    setPincodeNote(null);
    setPinOffer(null);
    keptPins.current = new Set();
    setAsk(null);
    getGeoConfig().then((c) => setGeoAvailable(c.available));

    if (isEdit) {
      setSelectedUser({
        id: address.user,
        first_name: address.user_name,
        last_name: "",
        mobile: address.user_mobile,
        email: address.user_email ?? "",
      });
      setUserQuery(`${address.user_name} (${address.user_mobile})`);

      // line1 is shown whole in edit mode (flat no. is already part of it)
      setLine1(address.line1 || "");
      setLine2(address.line2 || "");
      setIsDefault(address.is_default || false);

      if (address.location && typeof address.location === "object") {
        chooseLocation(address.location);
      } else {
        setSelectedLocation(null);
        setPincode(String(address.pincode || "").replace(/\D/g, "").slice(0, 6));
      }
    } else {
      if (customerId) {
        setSelectedUser(null);
        setUserQuery("Customer Selected (Booking)");
        setUserOptions([]);
      } else {
        setSelectedUser(null);
        setUserQuery("");
      }

      setLine1("");
      setLine2("");
      setIsDefault(false);
      setSelectedLocation(null);
      setPincode("");
    }
    setPincodeError(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, address, customerId]);

  // ------------------------------------------------------------
  // Customer search (ONLY if not coming from booking & customerId not given)
  // ------------------------------------------------------------
  useEffect(() => {
    if (isEdit || customerId) return;

    if (userQuery.length < 2) {
      setUserOptions([]);
      return;
    }

    let active = true;
    (async () => {
      try {
        const res = await customerApi.get(`/crm/users/?search=${encodeURIComponent(userQuery)}`);
        if (active) setUserOptions(res.results || res.data?.results || res.data || []);
      } catch (err) {
        console.error("User search failed", err);
      }
    })();
    return () => {
      active = false;
    };
  }, [userQuery, customerId, isEdit]);

  // ------------------------------------------------------------
  // Pincode lookup (one path for typing, search prefill, map and current location)
  // ------------------------------------------------------------
  useEffect(() => {
    setPincodeError(null);
    if (pincode.length !== 6) {
      setSelectedLocation(null);
      return;
    }
    if (selRef.current && String(selRef.current.pincode) === pincode) return;
    const known = knownLoc.current.get(pincode);
    if (known) {
      setSelectedLocation(known);
      return;
    }
    let alive = true;
    setPincodeBusy(true);
    findPincode(pincode)
      .then((loc) => {
        if (!alive) return;
        setSelectedLocation(loc);
        if (loc) {
          knownLoc.current.set(pincode, loc);
          setFieldErrors((f) => ({ ...f, location: undefined }));
        } else setPincodeError("We don't recognise this pincode.");
      })
      .catch(() => alive && setPincodeError("Couldn't check the pincode. Please try again."))
      .finally(() => alive && setPincodeBusy(false));
    return () => {
      alive = false;
    };
  }, [pincode]);

  // Fill the pincode from a known master row (City / State follow)
  const chooseLocation = (loc: LocationOption | null) => {
    if (loc) {
      knownLoc.current.set(String(loc.pincode), loc);
      setSelectedLocation(loc);
      setPincode(String(loc.pincode));
      setFieldErrors((f) => ({ ...f, location: undefined }));
    } else {
      setSelectedLocation(null);
      setPincode("");
    }
  };

  // The pin's pincode (backend reverse / place prefill) vs the form's pincode.
  // Empty form → fill it; different → offer Replace / Keep; not in our master → say so.
  async function offerPincode(lat: number, lng: number, postal: string | null, loc: GeoLocationOption | null) {
    const pc = postal || loc?.pincode || null;
    if (!pc) return false;
    const master = await pincodeMasterFor(pc, loc);
    const cur = selRef.current;
    if (!cur) {
      if (master) {
        chooseLocation(master);
        setPincodeNote("Pincode taken from the map, please check.");
        setPinOffer(null);
        return true;
      }
      setPincodeNote(`The pin is in ${pc}, which isn't in our pincode list. Please enter your pincode.`);
      return false;
    }
    if (String(cur.pincode) === String(pc)) {
      setPinOffer(null);
      return true;
    }
    const key = `${pinKey(lat, lng)}|${cur.pincode}`;
    if (keptPins.current.has(key)) return true;
    setPinOffer({ key, postal: pc, loc: master, current: String(cur.pincode) });
    return true;
  }

  // Picker / map pin → pincode check (the picker passes its reverse result)
  async function checkPinPincode(c: GeoCandidate) {
    if (c.postal_checked) {
      offerPincode(c.lat, c.lng, c.postal_code ?? null, c.postal_location ?? null);
      return;
    }
    try {
      const r = await reverseGeoFull(c.lat, c.lng);
      offerPincode(c.lat, c.lng, r.postal_code, r.prefill?.location ?? null);
    } catch {
      /* no pincode check without the reverse lookup */
    }
  }

  // ------------------------------------------------------------
  // Search box → prefill + draft pin
  // ------------------------------------------------------------
  const applyPick = async (p: AddressPick) => {
    const pf = p.prefill || {};
    const area = p.kind === "area";
    // What this pick writes: an area goes into line 2 and line 1 stays empty
    const areaLine = [pf.line1 || p.main_text || "", pf.line2 || ""]
      .map((x) => x.trim())
      .filter((x, i, a) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
      .join(", ");
    const nextLine1 = area ? "" : p.source === "suggestion" ? (pf.line1 || p.main_text || "").slice(0, 255) : null; // null = untouched
    const nextLine2 = (area ? areaLine : pf.line2 || "").slice(0, 255) || null;

    // Text the user has (typed, or saved before) that this pick would overwrite → ask once
    const cur = linesRef.current;
    const own =
      (!!cur.line1.trim() && cur.line1 !== lastFill.current.line1) || (!!cur.line2.trim() && cur.line2 !== lastFill.current.line2);
    let mode: "fill" | "replace" | "pin" = "fill";
    if (own && (nextLine1 !== null || nextLine2 !== null)) {
      const name = p.main_text || p.label || "this place";
      mode = (await confirmInline(`Replace the address with ${name}?`, "Replace address", "Only move the pin")) ? "replace" : "pin";
    }

    const pin: GeoCandidate =
      p.source === "suggestion"
        ? { method: "search", lat: p.lat, lng: p.lng, place_id: p.place_id, text: p.main_text, label: p.label }
        : p.source === "link"
          ? { method: "link", lat: p.lat, lng: p.lng, link: p.text }
          : { method: "coordinates", lat: p.lat, lng: p.lng, text: p.text };
    setDraftPin(pin);
    setDraftMeta({ kind: p.kind, name: p.main_text, source: p.source });
    if (mode === "pin") {
      // Text stays; if the new pin is in another pincode, say so (Replace / Keep)
      if (pf.location && pf.location_match !== "none" && selRef.current) offerPincode(p.lat, p.lng, pf.location.pincode, pf.location);
      else if (selRef.current) checkPinPincode(pin);
      return;
    } // every text field stays; the move-pin distance confirm runs on save

    const l1 = nextLine1 !== null ? nextLine1 : mode === "replace" ? "" : cur.line1;
    const l2 = nextLine2 !== null ? nextLine2 : mode === "replace" ? "" : cur.line2;
    setLine1(l1);
    setLine2(l2);
    lastFill.current = { line1: l1, line2: l2 };
    if (l1) setFieldErrors((f) => ({ ...f, line1: undefined }));

    // Pincode (City / State follow). Replace: set it together with the lines.
    let focusPincode = false;
    const hasLoc = !!(pf.location && pf.location_match !== "none");
    if (mode === "replace" || !selRef.current) {
      if (hasLoc) {
        chooseLocation(pf.location!);
        setPincodeNote(pf.location_match === "reverse" ? "Pincode taken from the map, please check." : null);
      } else if (p.prefill) {
        chooseLocation(null);
        setPincodeNote("We couldn't match the pincode for this place. Please enter your pincode.");
        focusPincode = true;
      }
    } else if (hasLoc) {
      offerPincode(p.lat, p.lng, pf.location!.pincode, pf.location!);
    }

    if (mode === "replace") setFlatNo("");
    setFlatHint(true);
    setLine1Hint(area);
    setTimeout(() => (focusPincode ? pincodeRef.current : area ? line1Ref.current : flatRef.current)?.focus(), 0);
  };

  // ------------------------------------------------------------
  // Save
  // ------------------------------------------------------------
  const handleSave = async () => {
    const errs: typeof fieldErrors = {};
    if (!isEdit && !customerId && !selectedUser) errs.customer = "Select a customer first.";
    if (!joinLine1(flatNo, line1)) errs.line1 = "Enter the building / society and street.";
    if (!selectedLocation)
      errs.location = pincode.length < 6 ? "Enter the 6-digit pincode." : pincodeError || "We don't recognise this pincode.";
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    setError(null);

    const payload: any = {
      line1: joinLine1(flatNo, line1),
      line2: line2.trim(),
      is_default: isDefault,
      location_id: selectedLocation!.id,
    };
    if (!isEdit) payload.user_id = customerId ?? selectedUser?.id;

    try {
      const res = isEdit
        ? await customerApi.patch(`/crm/addresses/${address.id}/`, payload)
        : await customerApi.post(`/crm/addresses/`, payload);
      let saved = res.data ?? res;

      let geoNote: string | null = null;
      if (draftPin && saved?.id) {
        if (isEdit && liveAddress?.geo_can_edit === false) {
          geoNote = `Address saved. The pin wasn't changed: ${liveAddress.geo_edit_reason || "you can't change this location."}`;
        } else {
          const r = await postPin(saved.id, draftPin);
          geoNote = r.note;
          if (r.saved) {
            try {
              const fresh = await customerApi.get(`/crm/addresses/${saved.id}/`);
              saved = fresh.data ?? fresh;
            } catch {
              /* the caller's list refresh picks it up */
            }
          }
        }
      }

      onSaved?.(saved, { geoNote });
      onClose();
    } catch (err: any) {
      setError(err?.serverMessage || "Failed to save address");
    } finally {
      setSaving(false);
    }
  };

  // Post the draft pin. Edit with an existing pin → "Move the pin …?" (409);
  // outside India → confirm. Returns a note when the pin wasn't saved.
  async function postPin(addressId: number, pin: GeoCandidate): Promise<{ saved: boolean; note: string | null }> {
    let body: GeoSaveBody = candidateToBody(pin);
    for (let i = 0; i < 3; i++) {
      try {
        await saveAddressGeo(addressId, body);
        return { saved: true, note: null };
      } catch (e) {
        const ge = toGeoError(e);
        if (ge.status === 409 && !body.replace) {
          const dist = formatDistance(ge.data?.distance_m);
          const to = draftMeta?.name ? ` to ${draftMeta.name}` : "";
          const move = await confirmInline(`Move the pin${dist ? ` ${dist}` : ""}${to}?`, "Move", "Keep old pin");
          if (!move) return { saved: false, note: null };
          body = { ...body, replace: true };
          continue;
        }
        if (ge.code === "outside_india" && !body.allow_outside_india) {
          const ok = await confirmInline(ge.message || "This point is outside India. Save it anyway?", "Save anyway", "Don't save pin");
          if (!ok) return { saved: false, note: null };
          body = { ...body, allow_outside_india: true };
          continue;
        }
        return { saved: false, note: `Address saved. The location wasn't: ${ge.message}` };
      }
    }
    return { saved: false, note: "Address saved. The location wasn't saved." };
  }

  const refreshLiveAddress = async () => {
    if (!address?.id) return;
    try {
      const res = await customerApi.get(`/crm/addresses/${address.id}/`);
      setLiveAddress(res.data ?? res);
    } catch (err) {
      console.error("Failed to refresh address", err);
    }
  };

  if (!open) return null;

  const draftText = (() => {
    if (!draftPin || !draftMeta) return null;
    if (draftMeta.kind === "area") return "Approximate pin (area). Adjust on map so the phlebotomist finds the gate.";
    if (draftMeta.kind === "place") return `Pin set from search: ${draftMeta.name || "selected place"}`;
    if (draftMeta.kind === "point") return `Pin set from the pasted ${draftMeta.source === "link" ? "link" : "coordinates"}`;
    return `Pin ready: ${coordText(draftPin.lat, draftPin.lng)}`;
  })();

  const inputCls = (bad?: string) => `w-full border px-3 py-2 rounded ${bad ? "border-red-400" : ""}`;

  // ============================================================
  // UI
  // ============================================================
  return (
    <div className="fixed !mt-0 inset-0 bg-black/40 z-[90] flex">
      <aside className="relative ml-auto w-full sm:w-[480px] bg-white h-full shadow-xl p-5 flex flex-col overflow-y-auto z-[100]">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">{isEdit ? "Edit Address" : "Add New Address"}</h2>
          <button onClick={onClose} aria-label="Close">
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        {error && <div className="text-red-600 text-sm mb-2">{error}</div>}

        {/* CUSTOMER SEARCH — ONLY WHEN customerId is NOT given */}
        {!isEdit && !customerId && (
          <div className="relative mb-4">
            <label className="text-sm font-medium mb-1 block">Customer *</label>
            <input
              className={inputCls(fieldErrors.customer)}
              placeholder="Search name or mobile"
              name="dp-customer-search"
              autoComplete="dp-customer-search"
              value={userQuery}
              onChange={(e) => {
                setUserQuery(e.target.value);
                setSelectedUser(null);
              }}
            />
            {fieldErrors.customer && <p className="mt-1 text-xs text-red-600">{fieldErrors.customer}</p>}

            {userOptions.length > 0 && (
              <div className="absolute left-0 right-0 bg-white border rounded shadow max-h-48 overflow-y-auto z-[200]">
                {userOptions.map((u) => (
                  <div
                    key={u.id}
                    className="px-3 py-2 hover:bg-gray-100 cursor-pointer text-sm"
                    onClick={() => {
                      setSelectedUser(u);
                      setUserQuery(`${u.first_name} ${u.last_name} (${u.mobile})`);
                      setUserOptions([]);
                      setFieldErrors((f) => ({ ...f, customer: undefined }));
                    }}
                  >
                    {u.first_name} {u.last_name} — {u.mobile}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SEARCH (hidden without a Maps key) */}
        <AddressSearchBox onPick={applyPick} nearAddressId={isEdit ? address.id : null} autoFocus />

        {/* ADDRESS FIELDS */}
        <label className="text-sm mb-1" htmlFor="addr-flat">Flat / house no.</label>
        <input
          id="addr-flat"
          ref={flatRef}
          name="dp-flat"
          autoComplete="dp-flat"
          className={inputCls()}
          value={flatNo}
          maxLength={60}
          placeholder={isEdit ? "Only if it's not already in the line below" : "e.g. A-1203"}
          onChange={(e) => setFlatNo(e.target.value)}
        />
        {flatHint && !flatNo.trim() ? (
          <p className="mt-1 mb-3 text-xs text-amber-700">Add your flat / house no.</p>
        ) : (
          <div className="mb-3" />
        )}

        <label className="text-sm mb-1" htmlFor="addr-line1">Building / society, street *</label>
        <input
          id="addr-line1"
          ref={line1Ref}
          name="dp-line1"
          autoComplete="dp-line1"
          className={inputCls(fieldErrors.line1)}
          value={line1}
          maxLength={255}
          onChange={(e) => {
            setLine1(e.target.value);
            setLine1Hint(false);
            setFieldErrors((f) => ({ ...f, line1: undefined }));
          }}
        />
        {fieldErrors.line1 ? (
          <p className="mt-1 mb-3 text-xs text-red-600">{fieldErrors.line1}</p>
        ) : line1Hint && !line1.trim() ? (
          <p className="mt-1 mb-3 text-xs text-amber-700">Add your building / society</p>
        ) : (
          <div className="mb-3" />
        )}

        <label className="text-sm mb-1" htmlFor="addr-line2">Area / locality, landmark</label>
        <input
          id="addr-line2"
          name="dp-line2"
          autoComplete="dp-line2"
          className={`${inputCls()} mb-3`}
          value={line2}
          maxLength={255}
          onChange={(e) => {
            setLine2(e.target.value);
          }}
        />

        {/* PINCODE → CITY / STATE (read-only, from our pincode master) */}
        <label className="text-sm font-medium mb-1" htmlFor="addr-pincode">Pincode *</label>
        <input
          id="addr-pincode"
          name="dp-address-pincode"
          ref={pincodeRef}
          className={inputCls(fieldErrors.location || pincodeError || undefined)}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="dp-pincode"
          placeholder="6-digit pincode"
          value={pincode}
          aria-invalid={!!(fieldErrors.location || pincodeError)}
          aria-describedby="addr-pincode-msg"
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setPincode(v);
            setPincodeNote(null);
            setPinOffer(null);
          }}
        />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="min-w-0">
            <label className="text-sm mb-1 block" htmlFor="addr-city">City</label>
            <input
              id="addr-city"
              name="dp-city"
              autoComplete="dp-city"
              readOnly
              tabIndex={-1}
              value={selectedLocation ? titleCase(selectedLocation.city) : ""}
              className="w-full rounded border bg-gray-50 px-3 py-2 text-gray-700"
            />
          </div>
          <div className="min-w-0">
            <label className="text-sm mb-1 block" htmlFor="addr-state">State</label>
            <input
              id="addr-state"
              name="dp-state"
              autoComplete="dp-state"
              readOnly
              tabIndex={-1}
              value={selectedLocation ? titleCase(selectedLocation.state) : ""}
              className="w-full rounded border bg-gray-50 px-3 py-2 text-gray-700"
            />
          </div>
        </div>
        <div id="addr-pincode-msg">
          {pincodeBusy && <p className="mt-1 text-xs text-gray-500">Checking pincode…</p>}
          {pincodeError && !fieldErrors.location && <p className="mt-1 text-xs text-red-600">{pincodeError}</p>}
        </div>
        {fieldErrors.location && <p className="mt-1 text-xs text-red-600">{fieldErrors.location}</p>}
        {pincodeNote && <p className="mt-1 text-xs text-amber-700">{pincodeNote}</p>}
        {pinOffer && (
          <PincodeOfferBox
            offer={pinOffer}
            onReplace={() => {
              if (pinOffer.loc) {
                chooseLocation(pinOffer.loc);
                setPincodeNote("Pincode changed to match the pin.");
              }
              setPinOffer(null);
            }}
            onKeep={() => {
              keptPins.current.add(pinOffer.key);
              setPinOffer(null);
            }}
          />
        )}

        {/* LOCATION (pin) */}
        {isEdit && liveAddress && "geo" in liveAddress && (
          <div className="mt-4">
            <LocationCard
              address={liveAddress}
              onChanged={(res: any) => {
                if (res?.pincode_replaced) {
                  chooseLocation(res.pincode_replaced);
                  setPinOffer(null);
                }
                refreshLiveAddress();
              }}
            />
          </div>
        )}
        {geoAvailable && (!isEdit || draftPin) && (
          <div className="mt-4 rounded-lg border p-3">
            <div className="text-sm font-medium text-gray-900">
              {isEdit ? "New pin (saved when you press Update)" : "Customer location (optional)"}
            </div>
            {draftPin ? (
              <p className={`mt-1 break-words text-sm ${draftMeta?.kind === "area" ? "text-amber-800" : "text-gray-600"}`}>
                {draftMeta?.kind === "area" && <AlertTriangle className="mr-1 inline h-4 w-4 align-[-3px]" />}
                {draftText}
              </p>
            ) : (
              <p className="mt-1 text-sm text-gray-600">No pin yet.</p>
            )}
            {isEdit && draftPin && liveAddress?.geo_can_edit === false && (
              <p className="mt-1 text-xs text-gray-600">
                The address will be saved, but not the pin: {liveAddress.geo_edit_reason || "you can't change this location."}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDraftPickerOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5"
              >
                <MapPin className="h-4 w-4" /> {draftPin ? "Adjust on map" : "Set location"}
              </button>
              {draftPin && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftPin(null);
                    setDraftMeta(null);
                  }}
                  className="min-h-[36px] rounded-md border px-3 text-sm text-gray-700 hover:bg-gray-50"
                >
                  Discard pin
                </button>
              )}
            </div>
            <LocationPickerDialog
              open={draftPickerOpen}
              onClose={() => setDraftPickerOpen(false)}
              target={{ kind: "draft" }}
              geo={isEdit ? liveAddress?.geo ?? null : null}
              initialCandidate={draftPin}
              addressPincode={selectedLocation?.pincode ?? null}
              areaHint={selectedLocation ? `${selectedLocation.pincode} ${selectedLocation.city}` : null}
              addressText={[joinLine1(flatNo, line1), line2, selectedLocation?.city, selectedLocation?.pincode].filter(Boolean).join(", ")}
              onPicked={(c) => {
                // A dragged pin is saved as "pin"; an unchanged one keeps its method
                const moved = !draftPin || c.lat !== draftPin.lat || c.lng !== draftPin.lng || c.method !== draftPin.method;
                setDraftPin(c);
                if (moved) setDraftMeta({ kind: "manual" });
                checkPinPincode(c);
              }}
            />
          </div>
        )}

        <label className="flex items-center gap-2 my-4 text-sm">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          Set as default address
        </label>

        <div className="flex gap-3 mt-auto">
          <button onClick={onClose} className="flex-1 border py-2 rounded">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving || pincodeBusy} className="flex-1 bg-primary text-white rounded py-2 disabled:opacity-60">
            {saving ? "Saving..." : isEdit ? "Update" : "Save"}
          </button>
        </div>

        {/* In-drawer confirm */}
        {ask && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/30 p-4">
            <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-lg bg-white p-4 shadow-xl">
              <p className="break-words text-sm text-gray-800">{ask.text}</p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="min-h-[40px] flex-1 rounded-md border text-sm"
                  onClick={() => {
                    ask.resolve(false);
                    setAsk(null);
                  }}
                >
                  {ask.no}
                </button>
                <button
                  type="button"
                  className="min-h-[40px] flex-1 rounded-md bg-primary text-sm font-medium text-white"
                  onClick={() => {
                    ask.resolve(true);
                    setAsk(null);
                  }}
                >
                  {ask.yes}
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
