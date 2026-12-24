import { CalendarClock } from "lucide-react";
import {
  FOLLOW_UP_CHIP,
  STATUS_PILL,
  formatDateTime,
  formatFollowUp,
  statusLabel,
  type FollowUpState,
  type LeadStatus,
} from "../../utils/leads";

/** Status pill (same shape as the Bookings status pill). */
export function LeadStatusPill({ status, className = "" }: { status: LeadStatus | string; className?: string }) {
  const tone = STATUS_PILL[status as LeadStatus] || "bg-gray-100 text-gray-700 border-gray-200";
  return (
    <span
      className={`inline-block min-w-[6.5rem] whitespace-nowrap rounded-full border px-2 py-0.5 text-center text-xs font-medium leading-4 ${tone} ${className}`}
    >
      {statusLabel(status)}
    </span>
  );
}

/** Small pill for "from → to" in the timeline (no min width). */
export function LeadStatusMini({ status }: { status: LeadStatus | string }) {
  const tone = STATUS_PILL[status as LeadStatus] || "bg-gray-100 text-gray-700 border-gray-200";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-1.5 py-px text-[11px] font-medium ${tone}`}>
      {statusLabel(status)}
    </span>
  );
}

/** Follow-up chip coloured by bucket. */
export function FollowUpChip({ iso, state }: { iso: string | null | undefined; state: FollowUpState }) {
  if (!iso || state === "none") return null;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${FOLLOW_UP_CHIP[state]}`}
      title={`Next follow-up: ${formatDateTime(iso)}`}
    >
      <CalendarClock className="h-3 w-3" aria-hidden />
      {formatFollowUp(iso, state)}
    </span>
  );
}

/** "Created by me" marker (list name line, detail header). Never wraps; the name truncates instead. */
export function CreatedByMeChip({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full border border-[#635bff]/20 bg-[#635bff]/10 px-1.5 text-[10px] font-medium leading-4 text-[#635bff] ${className}`}
      title="You created this lead"
    >
      Created by me
    </span>
  );
}
