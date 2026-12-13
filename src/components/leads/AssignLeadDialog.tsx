import { useState } from "react";
import { toast } from "react-toastify";
import { customerApi } from "../../api/axios";
import {
  INPUT_CLS,
  LABEL_CLS,
  errorMessage,
  fieldErrorsFrom,
  type LeadDetail,
  type LeadListItem,
  type StaffRef,
} from "../../utils/leads";
import LeadDialog, { BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";
import AssignLeadSelect from "./AssignLeadSelect";

type LeadLite = Pick<LeadListItem, "id" | "ref_id" | "name" | "assigned_to">;

export default function AssignLeadDialog(props: {
  open: boolean;
  lead: LeadLite | null;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
}) {
  if (!props.open || !props.lead) return null;
  return <AssignForm key={props.lead.id} lead={props.lead} onClose={props.onClose} onDone={props.onDone} />;
}

function AssignForm({ lead, onClose, onDone }: { lead: LeadLite; onClose: () => void; onDone: (l: LeadDetail) => void }) {
  const [assignee, setAssignee] = useState<StaffRef | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!assignee) {
      setError("Select the new owner.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await customerApi.post<LeadDetail>(`/leads/${lead.id}/assign/`, {
        assigned_to: assignee.id,
        notes: notes.trim(),
      });
      toast.success(`Assigned to ${assignee.name}`);
      onDone(res);
    } catch (err: any) {
      const fe = fieldErrorsFrom(err);
      setError(fe.assigned_to || Object.values(fe)[0] || errorMessage(err, "Couldn't reassign the lead"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <LeadDialog
      open
      busy={busy}
      title="Assign lead"
      subtitle={`${lead.ref_id || ""} · ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={busy || !assignee}>
            {busy ? "Saving…" : "Assign"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Current owner: <span className="font-medium text-gray-900">{lead.assigned_to?.name || "—"}</span>
        </p>
        <div>
          <span className={LABEL_CLS}>
            New owner <span className="text-red-500">*</span>
          </span>
          <AssignLeadSelect value={assignee} onChange={setAssignee} excludeId={lead.assigned_to?.id ?? null} />
        </div>
        <div>
          <label className={LABEL_CLS} htmlFor="assign-notes">
            Notes
          </label>
          <textarea
            id="assign-notes"
            rows={2}
            className={`${INPUT_CLS} h-auto py-2`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why the handover? (optional)"
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </LeadDialog>
  );
}
