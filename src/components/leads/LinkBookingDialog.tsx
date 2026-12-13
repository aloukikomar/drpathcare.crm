import { useState } from "react";
import { toast } from "react-toastify";
import { customerApi } from "../../api/axios";
import { INPUT_CLS, LABEL_CLS, errorMessage, fieldErrorsFrom, type LeadDetail, type LeadListItem } from "../../utils/leads";
import LeadDialog, { BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";

type LeadLite = Pick<LeadListItem, "id" | "ref_id" | "name">;

/** Link an existing booking (by ref) → POST /leads/{id}/convert/ {booking_ref}. */
export default function LinkBookingDialog(props: {
  open: boolean;
  lead: LeadLite | null;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
}) {
  if (!props.open || !props.lead) return null;
  return <LinkForm key={props.lead.id} lead={props.lead} onClose={props.onClose} onDone={props.onDone} />;
}

function LinkForm({ lead, onClose, onDone }: { lead: LeadLite; onClose: () => void; onDone: (l: LeadDetail) => void }) {
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const bookingRef = ref.trim().toUpperCase();
    if (!bookingRef) {
      setError("Enter the booking reference.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await customerApi.post<LeadDetail>(`/leads/${lead.id}/convert/`, { booking_ref: bookingRef });
      toast.success(`Linked to booking ${bookingRef} — lead converted`);
      onDone(res);
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === "booking_mismatch" || data?.code === "booking_already_linked" || data?.code === "lead_closed") {
        setError(String(data.detail || errorMessage(err)));
      } else {
        const fe = fieldErrorsFrom(err);
        setError(fe.booking || fe.booking_ref || Object.values(fe)[0] || errorMessage(err, "Couldn't link the booking"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <LeadDialog
      open
      busy={busy}
      title="Link booking"
      subtitle={`${lead.ref_id || ""} · ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={busy || !ref.trim()}>
            {busy ? "Linking…" : "Link & convert"}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          Use this when the booking was created outside the lead flow. The booking must belong to this lead's customer
          (same mobile).
        </p>
        <div>
          <label className={LABEL_CLS} htmlFor="link-ref">
            Booking reference <span className="text-red-500">*</span>
          </label>
          <input
            id="link-ref"
            autoFocus
            className={`${INPUT_CLS} uppercase tabular-nums`}
            placeholder="DP2512080001"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </LeadDialog>
  );
}
