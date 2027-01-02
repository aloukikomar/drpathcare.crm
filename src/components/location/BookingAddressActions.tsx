// Address block of the booking Map drawer: the visit address, plus two compact
// secondary actions (Directions stays the drawer's primary footer button):
// - "Set location" / "Update pin": the phase-1 LocationPickerDialog on the
//   booking route, with LocationCard's edit rules (geo_can_edit / reason);
// - "Change address": the customer's other saved addresses (pin badge) and
//   "Add new address" (the AddressDrawer with search / prefill). Saving goes
//   through POST /crm/bookings/<id>/address/ (status unchanged, logged in the
//   booking history), with a confirm while the phlebo is on the way.
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Check, ChevronDown, Home, MapPin, MapPinOff, Plus } from "lucide-react";
import { customerApi } from "../../api/axios";
import { titleCase } from "../../api/geo";
import { PIN_LOCKED_NOTE, bookingPinEditable, pinLockedNote, changeBookingAddress, type BookingMap, type BookingMapAddress } from "../../api/phleboTracker";
import LocationPickerDialog from "./LocationPickerDialog";
import { customerLinkLine } from "../../api/locationLinks";
import AddressDrawer from "../drawer/AddressDrawer";
import ChangeAddressConfirm from "./ChangeAddressConfirm";

interface Props {
  bookingId: string;
  data: BookingMap;
  /** The phlebo is sharing for this visit (live / stale): the confirm says so. */
  liveStage: boolean;
  /** After a pin save or an address change (fresh map payload when the server sent one). */
  onChanged: (fresh?: BookingMap | null) => void;
  /** A dialog/drawer of ours is open (the Map drawer then ignores Esc / backdrop). */
  onOverlay: (open: boolean) => void;
}

function areaLine(a: any): string {
  const loc = a?.location && typeof a.location === "object" ? a.location : {};
  const city = a?.city ?? loc.city;
  const state = a?.state ?? loc.state;
  const pincode = a?.pincode ?? loc.pincode;
  return [titleCase(city || ""), titleCase(state || "")].filter(Boolean).join(", ") + (pincode ? ` – ${pincode}` : "");
}

export default function BookingAddressActions({ bookingId, data, liveStage, onChanged, onOverlay }: Props) {
  // Address details: from the map payload when the server sends them, else the booking detail
  const [detail, setDetail] = useState<{ address: BookingMapAddress | null; customerId: number | null } | null>(null);
  const [reload, setReload] = useState(0);
  const [picker, setPicker] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [addresses, setAddresses] = useState<any[] | null>(null);
  const [addrDrawer, setAddrDrawer] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [pending, setPending] = useState<any | null>(null);

  useEffect(() => {
    onOverlay(picker || addrDrawer || !!pending);
  }, [picker, addrDrawer, pending, onOverlay]);

  const mapAddress = data.address ?? null;
  useEffect(() => {
    if (mapAddress && data.customer_id != null) {
      setDetail({ address: mapAddress, customerId: data.customer_id });
      return;
    }
    let alive = true;
    customerApi
      .get<any>(`/bookings/${bookingId}/`)
      .then((r) => {
        const b = r?.data ?? r;
        if (!alive) return;
        setDetail({
          address: mapAddress ?? b?.address_detail ?? null,
          customerId: data.customer_id ?? b?.user_detail?.id ?? (typeof b?.user === "number" ? b.user : null),
        });
      })
      .catch(() => alive && setDetail({ address: mapAddress, customerId: data.customer_id ?? null }));
    return () => {
      alive = false;
    };
    // the address id changing (after a change) refetches
  }, [bookingId, data.address_id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAddresses = useCallback(async (customerId: number) => {
    try {
      const res: any = await customerApi.get("/crm/addresses/", { params: { customer: customerId, page_size: 100 } });
      setAddresses(res?.results || res?.data || res || []);
    } catch {
      setAddresses([]);
    }
  }, []);

  useEffect(() => {
    if (listOpen && detail?.customerId != null && addresses === null) loadAddresses(detail.customerId);
  }, [listOpen, detail?.customerId, addresses, loadAddresses]);

  // Stable object: AddressDrawer re-initialises its form when `address` changes,
  // and the Map drawer re-renders every few seconds (polling / "updated N s ago").
  const newAddressSeed = useMemo(() => ({ customer: detail?.customerId ?? null }), [detail?.customerId]);

  const addr = detail?.address ?? null;
  const geo = (addr as any)?.geo ?? data.pin ?? null;
  const hasPin = !!data.pin;
  const canEditPin = addr ? addr.geo_can_edit !== false : false;
  const pinReason = addr?.geo_edit_reason || null;
  // Paid / later / cancelled: view + Directions only (no pin edit, no change address)
  const bookingEditable = bookingPinEditable(data as any);

  // Change address: feature-gated on the server sending can_change_address
  // (the endpoint is pending approval; older servers hide the control).
  const changeSupported = bookingEditable && typeof data.can_change_address === "boolean";
  const canChange = changeSupported && !!data.can_change_address;
  const changeReason = canChange ? null : data.change_address_reason || "The visit address can't be changed now.";

  // Picking an address opens the in-app confirm; the change is saved from there.
  const choose = (a: any) => {
    if (!a?.id || a.id === data.address_id) {
      setListOpen(false);
      return;
    }
    setPending(a);
  };

  const confirmChange = async (remarks: string) => {
    const a = pending;
    if (!a?.id) return;
    setBusy(a.id);
    try {
      const fresh = await changeBookingAddress(bookingId, a.id, remarks || undefined);
      toast.success("Visit address changed");
      setPending(null);
      setListOpen(false);
      setAddresses(null);
      setReload((k) => k + 1);
      onChanged(fresh && typeof fresh === "object" && "directions_kind" in fresh ? fresh : null);
    } catch (e: any) {
      const d = e?.response?.data;
      const msg = d?.detail || e?.serverMessage || "Couldn't change the address";
      throw Object.assign(new Error(msg), { serverMessage: msg }); // shown inside the dialog
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border bg-gray-50 p-3">
      <div className="flex items-start gap-2">
        <Home className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
        <div className="min-w-0 flex-1 text-sm">
          {addr ? (
            <>
              <div className="break-words font-medium text-gray-900">{[addr.line1, addr.line2].filter(Boolean).join(", ")}</div>
              {(addr as any).landmark && <div className="break-words text-gray-600">Landmark: {(addr as any).landmark}</div>}
              {areaLine(addr) && <div className="break-words text-gray-600">{areaLine(addr)}</div>}
              {customerLinkLine(addr) && <div className="mt-0.5 text-xs font-medium text-sky-700">{customerLinkLine(addr)}</div>}
            </>
          ) : (
            <div className="text-gray-500">{detail ? "No address on this booking" : "Loading address…"}</div>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {addr?.id != null && bookingEditable && (
          <button
            type="button"
            disabled={!canEditPin}
            title={!canEditPin ? pinReason || "You can't change this location." : undefined}
            onClick={() => setPicker(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-primary bg-white px-3 text-sm font-medium text-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
          >
            <MapPin className="h-4 w-4" /> {hasPin ? "Update pin" : "Set location"}
          </button>
        )}
        {changeSupported && detail?.customerId != null && (
          <button
            type="button"
            disabled={!canChange}
            title={changeReason || undefined}
            aria-expanded={listOpen}
            onClick={() => setListOpen((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400"
          >
            Change address <ChevronDown className={`h-4 w-4 transition-transform ${listOpen ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {addr?.id != null && !bookingEditable && <p className="mt-1.5 text-xs text-gray-500">{pinLockedNote(data.status) || pinReason || PIN_LOCKED_NOTE}</p>}
      {addr?.id != null && bookingEditable && !canEditPin && pinReason && <p className="mt-1.5 text-xs text-gray-500">{pinReason}</p>}
      {changeSupported && detail?.customerId != null && !canChange && changeReason && <p className="mt-1.5 text-xs text-gray-500">{changeReason}</p>}

      {listOpen && changeSupported && canChange && (
        <div className="mt-3 space-y-2">
          {addresses === null && <p className="text-sm text-gray-500">Loading addresses…</p>}
          {addresses?.map((a) => {
            const current = a.id === data.address_id;
            return (
              <button
                key={a.id}
                type="button"
                disabled={busy !== null}
                onClick={() => choose(a)}
                aria-current={current ? "true" : undefined}
                className={`block w-full rounded-md border bg-white p-2.5 text-left text-sm disabled:opacity-60 ${
                  current ? "border-primary" : "border-gray-200 hover:border-primary"
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium text-gray-900">{[a.line1, a.line2].filter(Boolean).join(", ")}</div>
                    {areaLine(a) && <div className="break-words text-xs text-gray-600">{areaLine(a)}</div>}
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {a.geo ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] text-green-700">
                          <MapPin className="h-3 w-3" /> Pin saved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                          <MapPinOff className="h-3 w-3" /> No pin
                        </span>
                      )}
                    </div>
                  </div>
                  {current ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                      <Check className="h-3.5 w-3.5" /> Current
                    </span>
                  ) : busy === a.id ? (
                    <span className="shrink-0 text-xs text-gray-500">Saving…</span>
                  ) : null}
                </div>
              </button>
            );
          })}
          {addresses && addresses.length <= 1 && <p className="text-xs text-gray-500">No other saved addresses for this customer.</p>}
          <button
            type="button"
            onClick={() => setAddrDrawer(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-dashed border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5"
          >
            <Plus className="h-4 w-4" /> Add new address
          </button>
        </div>
      )}

      {picker && bookingEditable && addr?.id != null && (
        <LocationPickerDialog
          open
          onClose={() => setPicker(false)}
          target={{ kind: "booking", bookingId, addressId: addr.id }}
          addressId={addr.id}
          geo={geo}
          canEdit={canEditPin}
          editReason={pinReason}
          areaHint={[addr.pincode ?? (addr as any)?.location?.pincode, addr.city ?? (addr as any)?.location?.city].filter(Boolean).join(" ") || null}
          addressText={[addr.line1, addr.line2, addr.city, addr.pincode].filter(Boolean).join(", ")}
          addressPincode={addr.pincode ?? (addr as any)?.location?.pincode ?? null}
          onSaved={() => {
            setReload((k) => k + 1);
            onChanged(null);
          }}
        />
      )}

      <ChangeAddressConfirm
        target={pending}
        refText={data.ref}
        onTheWay={liveStage}
        onCancel={() => busy === null && setPending(null)}
        onConfirm={confirmChange}
      />

      {addrDrawer && detail?.customerId != null && (
        <AddressDrawer
          key="map-add-address"
          open
          onClose={() => setAddrDrawer(false)}
          address={newAddressSeed}
          customerId={detail.customerId}
          onSaved={(saved: any) => {
            setAddrDrawer(false);
            setAddresses(null);
            if (saved?.id) choose(saved);
          }}
        />
      )}
    </div>
  );
}
