// Location actions that live WITH the booking's address (BookingEdit has no
// standalone location card): the pin chip, Set / Update pin (phase-1 picker on
// the booking route, geo_can_edit rules), Map (the booking Map drawer: live
// phlebo, Directions, change address) and Admin "Remove location".
// Used on the selected address card (Customer Details) and in Review & Confirm.
import { useState } from "react";
import { AlertTriangle, Map as MapIcon, MapPin, MapPinOff, Trash2 } from "lucide-react";
import LocationPickerDialog from "./LocationPickerDialog";
import BookingMapDrawer from "./BookingMapDrawer";
import { PIN_LOCKED_NOTE } from "../../api/phleboTracker";
import { customerLinkLine } from "../../api/locationLinks";

interface Props {
  /** AddressSerializer object: id, line1, location / pincode, geo, geo_can_edit, … */
  address: any;
  bookingId: number | string;
  bookingRef?: string | null;
  /** After a pin save / remove or a change from the Map drawer; the parent refetches. */
  onChanged?: () => void;
  className?: string;
  /** Booking-context rule (bookingPinEditable): false from payment_collected on and
   *  when cancelled; then only the chip and Map show. */
  pinEditable?: boolean;
}

function pinChip(geo: any) {
  if (!geo) {
    return (
      <span className="inline-flex min-h-[28px] items-center gap-1 rounded-full border bg-gray-100 px-2 text-xs text-gray-600">
        <MapPinOff className="h-3 w-3" /> No pin
      </span>
    );
  }
  if (geo.stale) {
    return (
      <span className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 text-xs text-amber-800">
        <AlertTriangle className="h-3 w-3" /> Pin needs checking
      </span>
    );
  }
  return (
    <span className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 text-xs text-green-700">
      <MapPin className="h-3 w-3" /> Pin saved{geo.accuracy_m != null ? ` · ${geo.accuracy_m} m` : ""}
    </span>
  );
}

export default function AddressLocationActions({ address, bookingId, bookingRef, onChanged, className = "", pinEditable = true }: Props) {
  const [picker, setPicker] = useState<null | "edit" | "remove">(null);
  const [mapOpen, setMapOpen] = useState(false);

  if (!address?.id) return null;
  const hasGeoApi = "geo" in address; // older API: just the Map button
  const geo = address.geo ?? null;
  const canEdit = address.geo_can_edit !== false;
  const reason: string | null = address.geo_edit_reason || null;
  const canClear = pinEditable && address.geo_can_clear === true;
  const loc = address.location && typeof address.location === "object" ? address.location : {};
  const city = loc.city || address.city;
  const pincode = loc.pincode || address.pincode;

  return (
    <div className={className} onClick={(e) => e.stopPropagation()}>
      {address.landmark && <p className="mb-1 break-words text-sm text-gray-600">Landmark: {address.landmark}</p>}
      {customerLinkLine(address) && <p className="mb-1.5 text-xs font-medium text-sky-700">{customerLinkLine(address)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {hasGeoApi && pinChip(geo)}
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          title={geo ? "Map: pin, phlebo during the visit, Directions" : "Map (address only): no pin saved"}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm font-medium ${
            geo ? "bg-green-600 text-white hover:bg-green-700" : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
          }`}
        >
          <MapIcon className="h-4 w-4" /> {geo ? "Map" : "Map (address only)"}
        </button>
        {hasGeoApi && pinEditable && (
          <button
            type="button"
            disabled={!canEdit}
            title={!canEdit ? reason || "You can't change this location." : undefined}
            onClick={() => setPicker("edit")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-primary bg-white px-3 text-sm font-medium text-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
          >
            <MapPin className="h-4 w-4" /> {geo ? "Update pin" : "Add pin"}
          </button>
        )}
        {hasGeoApi && canClear && geo && (
          <button
            type="button"
            onClick={() => setPicker("remove")}
            title="Admin: remove the saved pin"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-sm text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" /> Remove location
          </button>
        )}
      </div>
      {hasGeoApi && !pinEditable && <p className="mt-1.5 text-xs text-gray-500">{reason || PIN_LOCKED_NOTE}</p>}
      {hasGeoApi && pinEditable && !canEdit && reason && <p className="mt-1.5 text-xs text-gray-500">{reason}</p>}

      {picker && pinEditable && (
        <LocationPickerDialog
          open
          onClose={() => setPicker(null)}
          target={{ kind: "booking", bookingId, addressId: address.id }}
          addressId={address.id}
          geo={geo}
          canEdit={canEdit}
          editReason={reason}
          canClear={canClear}
          startWithRemove={picker === "remove"}
          areaHint={[pincode, city].filter(Boolean).join(" ") || null}
          addressText={[address.line1, address.line2, city, pincode].filter(Boolean).join(", ")}
          addressPincode={pincode || null}
          onSaved={() => onChanged?.()}
        />
      )}
      <BookingMapDrawer
        open={mapOpen}
        bookingId={bookingId}
        refId={bookingRef ?? null}
        onClose={() => setMapOpen(false)}
        onChanged={() => onChanged?.()}
      />
    </div>
  );
}
