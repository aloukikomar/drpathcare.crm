// "Pin is in 201301, Gautam Buddha Nagar. Use this pincode?" (pin vs form pincode)
import { MapPin } from "lucide-react";
import { titleCase, type PincodeOffer } from "../../api/geo";

export default function PincodeOfferBox({
  offer,
  onReplace,
  onKeep,
  busy,
}: {
  offer: PincodeOffer;
  onReplace: () => void;
  onKeep: () => void;
  busy?: boolean;
}) {
  const city = offer.loc ? titleCase(offer.loc.city) : "";
  return (
    <div role="status" className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="break-words">
        <MapPin className="mr-1 inline h-4 w-4 align-[-3px]" />
        {offer.loc
          ? `Pin is in ${offer.loc.pincode}${city ? `, ${city}` : ""}. Use this pincode?`
          : `Pin is in ${offer.postal}, which isn't in our pincode list, so the pincode stays ${offer.current}.`}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {offer.loc ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onReplace}
              className="min-h-[40px] rounded-md bg-primary px-3 text-sm font-medium text-white disabled:opacity-50"
            >
              Replace pincode
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onKeep}
              className="min-h-[40px] rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-800 disabled:opacity-50"
            >
              Keep {offer.current}
            </button>
          </>
        ) : (
          <button type="button" onClick={onKeep} className="min-h-[40px] rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-800">
            OK
          </button>
        )}
      </div>
    </div>
  );
}
