// Location card for a booking (BookingEdit) or a saved address (AddressDrawer).
// Shows the saved pin summary, the "needs checking" notice, and the buttons:
// Directions · View on map · Set / Replace location · Remove location (Admin).
// On a booking (bookingId set) "Map" replaces Directions and View on map: it
// opens the booking Map drawer (pin, live phlebo, Directions).
import { useState } from "react";
import { Eye, Map as MapIcon, MapPin, MapPinOff, Navigation, Trash2 } from "lucide-react";
import LocationPickerDialog, { StaleNotice } from "./LocationPickerDialog";
import BookingMapDrawer from "./BookingMapDrawer";
import { geoSummary, openDirections, type DirectionsKind, type Geo } from "../../api/geo";

export function DirectionsButton({ url, kind, className = "" }: { url: string | null; kind: DirectionsKind; className?: string }) {
  const none = kind === "none" || !url;
  const label = none ? "No address" : kind === "pin" ? "Directions" : "Directions (address only)";
  const hint = none ? "No address" : kind === "address" ? "No pin saved: Maps will search the address text" : "Open directions in Google Maps";
  return (
    <button
      type="button"
      disabled={none}
      title={hint}
      onClick={() => openDirections(url)}
      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
        kind === "pin" && !none ? "bg-green-600 text-white hover:bg-green-700" : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
      } ${className}`}
    >
      <Navigation className="h-4 w-4" />
      {label}
    </button>
  );
}

interface Props {
  /** The address object (AddressSerializer): id, line1, location, geo, geo_can_edit, … */
  address: any;
  /** When set, saves go through the booking route. */
  bookingId?: number | string | null;
  /** Directions for this booking / address; omit to hide the button. */
  directions?: { url: string | null; kind: DirectionsKind } | null;
  /** Booking ref for the Map drawer header. */
  bookingRef?: string | null;
  /** After a save or remove; the parent refetches. */
  onChanged?: (res: any) => void;
  className?: string;
}

export default function LocationCard({ address, bookingId, bookingRef, directions, onChanged, className = "" }: Props) {
  const [picker, setPicker] = useState<null | "edit" | "view" | "remove">(null);
  const [mapOpen, setMapOpen] = useState(false);

  if (!address?.id) return null;
  // Older API without geo fields: hide the feature (rollback-safe)
  if (!("geo" in address)) return null;

  const geo: Geo | null = address.geo ?? null;
  const canEdit = address.geo_can_edit !== false;
  const reason: string | null = address.geo_edit_reason || null;
  const canClear = address.geo_can_clear === true;
  const loc = address.location && typeof address.location === "object" ? address.location : {};
  const city = loc.city || address.city;
  const pincode = loc.pincode || address.pincode;
  const area = [pincode, city].filter(Boolean).join(" ");
  const addressText = [address.line1, address.line2, city, pincode].filter(Boolean).join(", ");

  return (
    <div className={`rounded-lg border bg-white p-3 ${className}`}>
      <div className="flex items-start gap-2">
        {geo ? <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> : <MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-gray-900">Customer location</div>
          <div className="break-words text-sm text-gray-600">{geo ? geoSummary(geo) : "No pin saved"}</div>
        </div>
      </div>

      {geo?.stale && <StaleNotice />}

      <div className="mt-3 flex flex-wrap gap-2">
        {bookingId ? (
          <button
            type="button"
            onClick={() => setMapOpen(true)}
            title={geo ? "Map: pin, phlebo during the visit, Directions" : "Map (address only): no pin saved"}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm font-medium ${
              geo ? "bg-green-600 text-white hover:bg-green-700" : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            <MapIcon className="h-4 w-4" /> {geo ? "Map" : "Map (address only)"}
          </button>
        ) : (
          <>
            {directions && <DirectionsButton url={directions.url} kind={directions.kind} />}
            {geo && (
              <button
                type="button"
                onClick={() => setPicker("view")}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50"
              >
                <Eye className="h-4 w-4" /> View on map
              </button>
            )}
          </>
        )}
        <button
          type="button"
          disabled={!canEdit}
          title={!canEdit ? reason || "You can't change this location." : undefined}
          onClick={() => setPicker("edit")}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-primary px-3 text-sm font-medium text-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
        >
          <MapPin className="h-4 w-4" /> {geo ? "Replace location" : "Set location"}
        </button>
        {canClear && geo && (
          <button
            type="button"
            onClick={() => setPicker("remove")}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-red-200 px-3 text-sm text-red-700 hover:bg-red-50"
            title="Admin: remove the saved pin"
          >
            <Trash2 className="h-4 w-4" /> Remove location
          </button>
        )}
      </div>
      {!canEdit && reason && <p className="mt-2 text-xs text-gray-500">{reason}</p>}

      <LocationPickerDialog
        open={picker !== null}
        onClose={() => setPicker(null)}
        readOnly={picker === "view"}
        target={bookingId ? { kind: "booking", bookingId, addressId: address.id } : { kind: "address", addressId: address.id }}
        addressId={address.id}
        geo={geo}
        canEdit={canEdit}
        editReason={reason}
        canClear={canClear && picker !== "view"}
        startWithRemove={picker === "remove"}
        areaHint={area || null}
        addressText={addressText}
        addressPincode={pincode || null}
        onSaved={(res) => onChanged?.(res)}
      />
      {bookingId && (
        <BookingMapDrawer
          open={mapOpen}
          bookingId={bookingId}
          refId={bookingRef ?? null}
          onClose={() => setMapOpen(false)}
          onChanged={() => onChanged?.(null)}
        />
      )}
    </div>
  );
}
