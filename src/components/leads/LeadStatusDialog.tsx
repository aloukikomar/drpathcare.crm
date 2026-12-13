import { useState } from "react";
import { toast } from "react-toastify";
import { customerApi } from "../../api/axios";
import {
  INPUT_CLS,
  LABEL_CLS,
  LOST_REASON_CHOICES,
  OPEN_STATUSES,
  duplicateFromError,
  errorMessage,
  fieldErrorsFrom,
  statusLabel,
  type DuplicateExisting,
  type LeadDetail,
  type LeadListItem,
  type OpenLeadStatus,
} from "../../utils/leads";
import LeadDialog, { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";
import DuplicateLeadBanner from "./DuplicateLeadBanner";

type LeadLite = Pick<LeadListItem, "id" | "ref_id" | "name" | "status">;
export type LeadStatusMode = "lost" | "reopen" | "change";

/**
 * mode "lost": reason (required) + note → POST /status/ {status:"lost", ...}
 * mode "reopen": target open status + notes (lost → open)
 * mode "change": open → another open status + notes
 */
export default function LeadStatusDialog(props: {
  open: boolean;
  mode: LeadStatusMode;
  lead: LeadLite | null;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
  onOpenLead?: (id: number) => void;
}) {
  if (!props.open || !props.lead) return null;
  return <StatusForm key={`${props.lead.id}-${props.mode}`} {...props} lead={props.lead} />;
}

function StatusForm({
  mode,
  lead,
  onClose,
  onDone,
  onOpenLead,
}: {
  mode: LeadStatusMode;
  lead: LeadLite;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
  onOpenLead?: (id: number) => void;
}) {
  const targets = OPEN_STATUSES.filter((s) => s !== lead.status);
  const [reason, setReason] = useState("");
  const [lostNote, setLostNote] = useState("");
  const [target, setTarget] = useState<OpenLeadStatus | "">(mode === "reopen" ? "contacted" : targets[0] || "");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dup, setDup] = useState<DuplicateExisting | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (mode === "lost" && !reason) {
      setError("Pick a reason.");
      return;
    }
    if (mode !== "lost" && !target) {
      setError("Pick a status.");
      return;
    }
    const body =
      mode === "lost"
        ? { status: "lost", lost_reason: reason, lost_note: lostNote.trim(), notes: "" }
        : { status: target, notes: notes.trim() };
    setBusy(true);
    try {
      const res = await customerApi.post<LeadDetail>(`/leads/${lead.id}/status/`, body);
      toast.success(mode === "lost" ? "Lead marked lost" : mode === "reopen" ? "Lead reopened" : `Moved to ${statusLabel(target)}`);
      onDone(res);
    } catch (err: any) {
      const d = duplicateFromError(err);
      if (d) setDup(d.existing);
      else {
        const fe = fieldErrorsFrom(err);
        setError(Object.values(fe)[0] || errorMessage(err, "Couldn't change the status"));
      }
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "lost" ? "Mark lead lost" : mode === "reopen" ? "Reopen lead" : "Change status";

  return (
    <LeadDialog
      open
      busy={busy}
      title={title}
      subtitle={`${lead.ref_id || ""} · ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={mode === "lost" ? BTN_DANGER : BTN_PRIMARY}
            onClick={submit}
            disabled={busy || !!dup}
          >
            {busy ? "Saving…" : mode === "lost" ? "Mark lost" : mode === "reopen" ? "Reopen" : "Save"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {mode === "lost" ? (
          <>
            <div>
              <label className={LABEL_CLS} htmlFor="lost-reason">
                Reason <span className="text-red-500">*</span>
              </label>
              <select id="lost-reason" className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">Select a reason…</option>
                {LOST_REASON_CHOICES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="lost-note">
                Note
              </label>
              <textarea
                id="lost-note"
                rows={3}
                className={`${INPUT_CLS} h-auto py-2`}
                value={lostNote}
                onChange={(e) => setLostNote(e.target.value)}
                placeholder="Anything worth remembering (optional)"
              />
            </div>
            <p className="text-xs text-gray-500">The follow-up is cleared. A lost lead can be reopened later.</p>
          </>
        ) : (
          <>
            <div>
              <label className={LABEL_CLS} htmlFor="status-target">
                {mode === "reopen" ? "Reopen as" : "Move to"} <span className="text-red-500">*</span>
              </label>
              <select
                id="status-target"
                className={INPUT_CLS}
                value={target}
                onChange={(e) => setTarget(e.target.value as OpenLeadStatus)}
              >
                {(mode === "reopen" ? OPEN_STATUSES : targets).map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="status-notes">
                Notes
              </label>
              <textarea
                id="status-notes"
                rows={2}
                className={`${INPUT_CLS} h-auto py-2`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </>
        )}
        {dup && (
          <DuplicateLeadBanner
            existing={dup}
            title="Can't reopen: another open lead has this mobile."
            onOpen={
              onOpenLead
                ? (id) => {
                    onClose();
                    onOpenLead(id);
                  }
                : undefined
            }
          />
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </LeadDialog>
  );
}
