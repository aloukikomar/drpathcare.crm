import { useState } from "react";
import { toast } from "react-toastify";
import { CalendarClock, MessageSquare, Phone } from "lucide-react";
import { customerApi } from "../../api/axios";
import {
  CALL_OUTCOME_CHOICES,
  INPUT_CLS,
  LABEL_CLS,
  OPEN_STATUSES,
  errorMessage,
  fieldErrorsFrom,
  followUpError,
  isOpenStatus,
  localInputToIso,
  statusLabel,
  type CallOutcome,
  type LeadActivity,
  type LeadDetail,
  type LeadListItem,
} from "../../utils/leads";
import LeadDialog, { BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";
import FollowUpPicker from "./FollowUpPicker";

type Kind = "call" | "note" | "follow_up";
type LeadLite = Pick<LeadListItem, "id" | "ref_id" | "name" | "status">;

export default function LogActivityDialog(props: {
  open: boolean;
  lead: LeadLite | null;
  initialKind?: Kind;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
}) {
  if (!props.open || !props.lead) return null;
  return <LogActivityForm key={`${props.lead.id}-${props.initialKind}`} {...props} lead={props.lead} />;
}

function LogActivityForm({
  lead,
  initialKind = "call",
  onClose,
  onDone,
}: {
  lead: LeadLite;
  initialKind?: Kind;
  onClose: () => void;
  onDone: (lead: LeadDetail) => void;
}) {
  const closed = !isOpenStatus(lead.status);
  const [kind, setKind] = useState<Kind>(closed ? "note" : initialKind);
  const [outcome, setOutcome] = useState<CallOutcome | "">("");
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [followTouched, setFollowTouched] = useState(false);
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (kind === "call" && !outcome) e.call_outcome = "Pick the call outcome.";
    if (kind === "note" && !notes.trim()) e.notes = "Write a note.";
    if (kind === "follow_up" && !followTouched) e.next_follow_up_at = "Pick a follow-up time (or Clear to remove it).";
    if (followTouched && followUp) {
      const fe = followUpError(followUp);
      if (fe) e.next_follow_up_at = fe;
    }
    setErrors(e);
    if (Object.keys(e).length) return;

    const body: Record<string, any> = { kind, notes: notes.trim() };
    if (kind === "call") body.call_outcome = outcome;
    if (!closed && followTouched) body.next_follow_up_at = followUp ? localInputToIso(followUp) : null;
    if (!closed && status) body.status = status;

    setBusy(true);
    try {
      const res = await customerApi.post<{ activity: LeadActivity; lead: LeadDetail }>(`/leads/${lead.id}/activities/`, body);
      toast.success(kind === "call" ? "Call logged" : kind === "note" ? "Note added" : "Follow-up updated");
      onDone(res.lead);
    } catch (err: any) {
      const fe = fieldErrorsFrom(err);
      if (Object.keys(fe).length) setErrors(fe);
      else toast.error(errorMessage(err, "Couldn't save the activity"));
    } finally {
      setBusy(false);
    }
  };

  const KINDS: { key: Kind; label: string; icon: typeof Phone }[] = [
    { key: "call", label: "Call", icon: Phone },
    { key: "note", label: "Note", icon: MessageSquare },
    { key: "follow_up", label: "Follow-up", icon: CalendarClock },
  ];

  return (
    <LeadDialog
      open
      busy={busy}
      title="Log activity"
      subtitle={`${lead.ref_id || ""} · ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Kind */}
        <div className="grid grid-cols-3 rounded-md border bg-white p-0.5 text-sm">
          {KINDS.map(({ key, label, icon: Icon }) => {
            const disabled = closed && key !== "note";
            return (
              <button
                key={key}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setKind(key);
                  setErrors({});
                }}
                title={disabled ? "Closed lead: only notes" : undefined}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded ${
                  kind === key ? "bg-[#635bff] text-white" : "text-gray-600 hover:bg-gray-50"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
        {closed && <p className="-mt-2 text-xs text-gray-500">This lead is closed — you can only add notes.</p>}

        {/* Call outcome */}
        {kind === "call" && (
          <div>
            <span className={LABEL_CLS}>
              Outcome <span className="text-red-500">*</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CALL_OUTCOME_CHOICES.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setOutcome(v);
                    setErrors((x) => ({ ...x, call_outcome: "" }));
                  }}
                  className={`inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium ${
                    outcome === v
                      ? "border-[#635bff] bg-[#635bff]/10 text-[#635bff]"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            {errors.call_outcome && <p className="mt-1 text-xs text-red-600">{errors.call_outcome}</p>}
            {outcome === "connected" && lead.status === "new" && !status && (
              <p className="mt-1 text-xs text-gray-500">Lead will move to Contacted.</p>
            )}
          </div>
        )}

        {/* Notes */}
        <div>
          <label className={LABEL_CLS} htmlFor="act-notes">
            Notes{kind === "note" && <span className="text-red-500"> *</span>}
          </label>
          <textarea
            id="act-notes"
            rows={3}
            className={`${INPUT_CLS} h-auto py-2 ${errors.notes ? "border-red-400" : ""}`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={kind === "call" ? "What did they say?" : "Add a note…"}
          />
          {errors.notes && <p className="mt-1 text-xs text-red-600">{errors.notes}</p>}
        </div>

        {!closed && (
          <>
            {/* Follow-up */}
            <div>
              <span className={LABEL_CLS}>
                Next follow-up{kind === "follow_up" && <span className="text-red-500"> *</span>}
              </span>
              <FollowUpPicker
                value={followUp}
                onChange={(v) => {
                  setFollowUp(v);
                  setFollowTouched(true);
                  setErrors((x) => ({ ...x, next_follow_up_at: "" }));
                }}
                error={errors.next_follow_up_at}
              />
              {!errors.next_follow_up_at && (
                <p className="mt-1 text-xs text-gray-500">
                  {!followTouched
                    ? kind === "follow_up"
                      ? "Pick when to call next."
                      : "Leave untouched to keep the current follow-up."
                    : followUp
                      ? ""
                      : "The follow-up will be cleared."}
                </p>
              )}
            </div>

            {/* Move to */}
            <div>
              <label className={LABEL_CLS} htmlFor="act-status">
                Move to
              </label>
              <select id="act-status" className={INPUT_CLS} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Keep {statusLabel(lead.status)}</option>
                {OPEN_STATUSES.filter((s) => s !== lead.status).map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </select>
              {errors.status && <p className="mt-1 text-xs text-red-600">{errors.status}</p>}
            </div>
          </>
        )}
      </div>
    </LeadDialog>
  );
}
