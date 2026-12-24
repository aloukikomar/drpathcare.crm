import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { assigneeOf, statusLabel, type DuplicateExisting } from "../../utils/leads";

/**
 * Amber banner for another open lead on the same number (check-mobile
 * `open_lead`, or the 409 on save / reopen / enquiry → lead).
 *
 * Only the fields the API sends for the caller are shown:
 * - can_view: ref, status, assignee (name, role) + Open
 * - otherwise: assignee (name, role) only — never a ref, customer name or number.
 */
export default function DuplicateLeadBanner({
  existing,
  context = "lead",
  matchedOnAlt = false,
  onOpen,
}: {
  existing: DuplicateExisting;
  /** lead: create / edit · reopen: reopening a lost lead · enquiry: enquiry → lead */
  context?: "lead" | "reopen" | "enquiry";
  /** the match came from the alternate mobile */
  matchedOnAlt?: boolean;
  onOpen?: (id: number) => void;
}) {
  const a = assigneeOf(existing);
  const who = a?.name ? [a.name, a.role].filter(Boolean).join(", ") : "";
  const canView = !!existing.can_view;
  const canOpen = canView && existing.id != null && !!onOpen;

  const lead = context === "enquiry" ? "A lead already exists for this enquiry" : "This customer already has an open lead";
  const lead2 = context === "enquiry" ? "A lead already exists for this enquiry: " : "This customer already has an open lead: ";

  let message: ReactNode;
  if (canView) {
    const details = [existing.status ? statusLabel(existing.status) : "", who ? `with ${who}` : ""].filter(Boolean).join(", ");
    message = (
      <>
        {existing.ref_id ? (
          <>
            {lead2}
            <span className="font-semibold">{existing.ref_id}</span>
          </>
        ) : (
          lead
        )}
        {details ? ` (${details})` : ""}.
      </>
    );
  } else {
    message = (
      <>
        {lead}
        {who ? ` (with ${who})` : ""}. Only an Admin can change who owns it; please contact an Admin.
      </>
    );
  }

  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        <div className="min-w-0 break-words">
          {context === "reopen" && <div className="font-medium">Can't reopen this lead.</div>}
          <div>{message}</div>
          {matchedOnAlt && <div className="mt-0.5 text-xs text-amber-800">Matched on the alternate mobile.</div>}
        </div>
      </div>
      {canOpen && (
        <button
          type="button"
          onClick={() => onOpen!(existing.id as number)}
          className="h-9 min-w-[4.5rem] shrink-0 self-start rounded-md border border-amber-300 bg-white px-3 text-xs font-medium text-amber-800 hover:bg-amber-100 sm:self-auto"
        >
          Open
        </button>
      )}
    </div>
  );
}
