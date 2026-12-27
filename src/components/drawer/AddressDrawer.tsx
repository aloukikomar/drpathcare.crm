// src/components/address/AddressDrawer.tsx
import { useEffect, useState, useRef } from "react";
import { MapPin, X } from "lucide-react";
import { customerApi } from "../../api/axios";
import LocationCard from "../location/LocationCard";
import LocationPickerDialog from "../location/LocationPickerDialog";
import {
  candidateToBody,
  coordText,
  getGeoConfig,
  saveAddressGeo,
  toGeoError,
  type GeoCandidate,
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

interface Props {
  open: boolean;
  onClose: () => void;

  /** address for edit mode OR {} for create */
  address?: any | null;

  /** When creating address inside booking flow */
  customerId?: number | null;

  onSaved?: (a: any) => void;
}

export default function AddressDrawer({
  open,
  onClose,
  address,
  customerId,
  onSaved,
}: Props) {
  const isEdit = Boolean(address?.id);

  const [userQuery, setUserQuery] = useState("");
  const [userOptions, setUserOptions] = useState<UserOption[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);

  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const [locationQuery, setLocationQuery] = useState("");
  const [locationOptions, setLocationOptions] = useState<LocationOption[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<LocationOption | null>(
    null
  );

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Location (pin): saved address → live copy (refetched after a pin change);
  // new address → a draft pin posted after the address is saved.
  const [liveAddress, setLiveAddress] = useState<any | null>(null);
  const [draftPin, setDraftPin] = useState<GeoCandidate | null>(null);
  const [draftPickerOpen, setDraftPickerOpen] = useState(false);
  const [geoAvailable, setGeoAvailable] = useState(false);

  // ------------------------------------------------------------
  // Prefill form
  // ------------------------------------------------------------
  useEffect(() => {
    if (!open) return;

    setError(null);
    setSaving(false);
    setLiveAddress(isEdit ? address : null);
    setDraftPin(null);
    setDraftPickerOpen(false);
    getGeoConfig().then((c) => setGeoAvailable(c.available));

    if (isEdit) {
      // Prefill user from address
      setSelectedUser({
        id: address.user,
        first_name: address.user_name,
        last_name: "",
        mobile: address.user_mobile,
        email: address.user_email ?? "",
      });
      setUserQuery(`${address.user_name} (${address.user_mobile})`);

      // Prefill address fields
      setLine1(address.line1 || "");
      setLine2(address.line2 || "");
      setIsDefault(address.is_default || false);

      // Prefill location
      if (address.location) {
        setSelectedLocation(address.location);
        setLocationQuery(
          `${address.location.city}, ${address.location.state} - ${address.location.pincode}`
        );
      }
    } else {
      // CREATE MODE — if customerId exists → auto-select customer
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
      setLocationQuery("");
    }
  }, [open, address, customerId]);

  // ------------------------------------------------------------
  // Customer search (ONLY if not coming from booking & customerId not given)
  // ------------------------------------------------------------
  useEffect(() => {
    if (isEdit || customerId) return; // skip search

    if (userQuery.length < 2) {
      setUserOptions([]);
      return;
    }

    let active = true;

    (async () => {
      try {
        const res = await customerApi.get(
          `/crm/users/?search=${encodeURIComponent(userQuery)}`
        );
        if (active)
          setUserOptions(res.results || res.data?.results || res.data || []);
      } catch (err) {
        console.error("User search failed", err);
      }
    })();

    return () => {
      active = false;
    };
  }, [userQuery, customerId, isEdit]);

  // ------------------------------------------------------------
  // Location search
  // ------------------------------------------------------------
  useEffect(() => {
    if (locationQuery.length < 2) {
      setLocationOptions([]);
      return;
    }

    let active = true;

    (async () => {
      try {
        const res = await customerApi.get(
          `/client/location/?search=${encodeURIComponent(locationQuery)}`
        );
        const list = res.results || res.data?.results || res.data || [];
        if (active) setLocationOptions(list);
      } catch (err) {
        console.error("Location search failed", err);
      }
    })();

    return () => {
      active = false;
    };
  }, [locationQuery]);

  // ------------------------------------------------------------
  // Save Handler
  // ------------------------------------------------------------
  const handleSave = async () => {
    if (!isEdit && !customerId && !selectedUser) {
      setError("Select a customer first");
      return;
    }

    if (!line1.trim() || !selectedLocation) {
      setError("Line 1 and Location are required");
      return;
    }

    setSaving(true);
    setError(null);

    const payload: any = {
      line1,
      line2,
      is_default: isDefault,
      location_id: selectedLocation.id,
    };

    // include user_id for CREATE (either selectedUser or customerId)
    if (!isEdit) {
      payload.user_id = customerId ?? selectedUser?.id;
    }

    try {
      const res = isEdit
        ? await customerApi.patch(`/crm/addresses/${address.id}/`, payload)
        : await customerApi.post(`/crm/addresses/`, payload);

      const saved = res.data ?? res;

      // New address with a pin chosen in the form: save the pin now
      if (!isEdit && draftPin && saved?.id) {
        const geoError = await postDraftPin(saved.id, draftPin);
        if (geoError) alert(`The address was saved, but the location wasn't: ${geoError}`);
      }

      onSaved?.(saved);
      onClose();
    } catch (err: any) {
      setError(err?.serverMessage || "Failed to save address");
    } finally {
      setSaving(false);
    }
  };

  // Post the draft pin; confirms "outside India" once. Returns an error message or null.
  async function postDraftPin(addressId: number, pin: GeoCandidate): Promise<string | null> {
    const body = candidateToBody(pin);
    try {
      await saveAddressGeo(addressId, body);
      return null;
    } catch (e) {
      const ge = toGeoError(e);
      if (ge.code === "outside_india" && window.confirm(`${ge.message || "This point is outside India."} Save it anyway?`)) {
        try {
          await saveAddressGeo(addressId, { ...body, allow_outside_india: true });
          return null;
        } catch (e2) {
          return toGeoError(e2).message;
        }
      }
      return ge.message;
    }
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

  // ============================================================
  // UI
  // ============================================================
  return (
    <div className="fixed !mt-0 inset-0 bg-black/40 z-[90] flex">
      <aside className="ml-auto w-full sm:w-[480px] bg-white h-full shadow-xl p-5 flex flex-col overflow-y-auto z-[100]">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">
            {isEdit ? "Edit Address" : "Add New Address"}
          </h2>
          <button onClick={onClose}>
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        {error && <div className="text-red-600 text-sm mb-2">{error}</div>}

        {/* CUSTOMER SEARCH — ONLY WHEN customerId is NOT given */}
        {!isEdit && !customerId && (
          <div className="relative mb-4">
            <label className="text-sm font-medium mb-1 block">Customer *</label>
            <input
              className="w-full border rounded px-3 py-2"
              placeholder="Search name or mobile"
              value={userQuery}
              onChange={(e) => {
                setUserQuery(e.target.value);
                setSelectedUser(null);
              }}
            />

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
                    }}
                  >
                    {u.first_name} {u.last_name} — {u.mobile}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ADDRESS FIELDS */}
        <label className="text-sm mb-1">Line 1 *</label>
        <input
          className="w-full border px-3 py-2 rounded mb-3"
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
        />

        <label className="text-sm mb-1">Line 2</label>
        <input
          className="w-full border px-3 py-2 rounded mb-3"
          value={line2}
          onChange={(e) => setLine2(e.target.value)}
        />

        {/* LOCATION */}
        <label className="text-sm font-medium mb-1">Location *</label>
        <input
          className="w-full border rounded px-3 py-2"
          placeholder="Search pincode"
          value={locationQuery}
          onChange={(e) => {
            setLocationQuery(e.target.value);
            setSelectedLocation(null);
          }}
        />

        {locationOptions.length > 0 && (
          <div className="bg-white border rounded shadow max-h-48 overflow-y-auto z-[200] relative">
            {locationOptions.map((loc) => (
              <div
                key={loc.id}
                onClick={() => {
                  setSelectedLocation(loc);
                  setLocationQuery(
                    `${loc.city}, ${loc.state} - ${loc.pincode}`
                  );
                  setLocationOptions([]);
                }}
                className="px-3 py-2 hover:bg-gray-100 cursor-pointer text-sm"
              >
                {loc.city}, {loc.state} - {loc.pincode}
              </div>
            ))}
          </div>
        )}

        {/* LOCATION (pin) */}
        {isEdit && liveAddress && "geo" in liveAddress && (
          <div className="mt-4">
            <LocationCard address={liveAddress} onChanged={refreshLiveAddress} />
          </div>
        )}
        {!isEdit && geoAvailable && (
          <div className="mt-4 rounded-lg border p-3">
            <div className="text-sm font-medium text-gray-900">Customer location (optional)</div>
            {draftPin ? (
              <p className="mt-1 break-words text-sm text-gray-600">
                Pin ready: <span className="tabular-nums">{coordText(draftPin.lat, draftPin.lng)}</span>. It is saved with the address.
              </p>
            ) : (
              <p className="mt-1 text-sm text-gray-600">No pin yet.</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDraftPickerOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5"
              >
                <MapPin className="h-4 w-4" /> {draftPin ? "Change pin" : "Set location"}
              </button>
              {draftPin && (
                <button type="button" onClick={() => setDraftPin(null)} className="min-h-[36px] rounded-md border px-3 text-sm text-gray-700 hover:bg-gray-50">
                  Discard pin
                </button>
              )}
            </div>
            <LocationPickerDialog
              open={draftPickerOpen}
              onClose={() => setDraftPickerOpen(false)}
              target={{ kind: "draft" }}
              geo={null}
              areaHint={selectedLocation ? `${selectedLocation.pincode} ${selectedLocation.city}` : null}
              addressText={[line1, line2, selectedLocation?.city, selectedLocation?.pincode].filter(Boolean).join(", ")}
              onPicked={(c) => setDraftPin(c)}
            />
          </div>
        )}

        <label className="flex items-center gap-2 my-4 text-sm">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
          />
          Set as default address
        </label>

        <div className="flex gap-3 mt-auto">
          <button onClick={onClose} className="flex-1 border py-2 rounded">
            Cancel
          </button>

          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 bg-primary text-white rounded py-2 disabled:opacity-60"
          >
            {saving ? "Saving..." : isEdit ? "Update" : "Save"}
          </button>
        </div>
      </aside>
    </div>
  );
}
