import { useState } from "react";
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  PencilLine,
  Phone,
  PlusCircle,
  RotateCcw,
  Settings2,
  UserCheck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import {
  activityKindLabel,
  callOutcomeLabel,
  formatDateTime,
  lostReasonLabel,
  type ActivityKind,
  type LeadActivity,
} from "../../utils/leads";
import { LeadStatusMini } from "./LeadBadges";

// tone = icon circle colours (background + text), same scheme as BookingHistoryItem
const KIND_STYLES: Record<ActivityKind, { icon: LucideIcon; tone: string }> = {
  created: { icon: PlusCircle, tone: "bg-green-100 text-green-700" },
  note: { icon: MessageSquare, tone: "bg-gray-100 text-gray-600" },
  call: { icon: Phone, tone: "bg-blue-100 text-blue-700" },
  follow_up: { icon: CalendarClock, tone: "bg-amber-100 text-amber-700" },
  status_change: { icon: ArrowRightLeft, tone: "bg-indigo-100 text-indigo-700" },
  assignment: { icon: UserCheck, tone: "bg-violet-100 text-violet-700" },
  edit: { icon: PencilLine, tone: "bg-indigo-100 text-indigo-700" },
  converted: { icon: CheckCircle2, tone: "bg-emerald-100 text-emerald-700" },
  lost: { icon: XCircle, tone: "bg-red-100 text-red-700" },
  reopened: { icon: RotateCcw, tone: "bg-sky-100 text-sky-700" },
};

const OUTCOME_TONE: Record<string, string> = {
  connected: "bg-green-50 text-green-700 border-green-200",
  no_answer: "bg-amber-50 text-amber-700 border-amber-200",
  busy: "bg-amber-50 text-amber-700 border-amber-200",
  switched_off: "bg-gray-50 text-gray-600 border-gray-200",
  wrong_number: "bg-red-50 text-red-700 border-red-200",
  call_back_later: "bg-blue-50 text-blue-700 border-blue-200",
};

const FIELD_LABELS: Record<string, string> = {
  name: "name",
  mobile: "mobile",
  alt_mobile: "alt mobile",
  email: "email",
  gender: "gender",
  age: "age",
  source: "source",
  pincode: "pincode",
  city: "city",
  state: "state",
  address_line: "address",
  preferred_date: "preferred date",
  preferred_time_slot: "preferred slot",
  remarks: "remarks",
  items: "interests",
};

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Extra line derived from `meta` (assignment, edit, converted, lost). */
function metaLine(a: LeadActivity): string | null {
  const m = a.meta || {};
  if (a.kind === "assignment") {
    const from = asRecord(m.from_user)?.name;
    const to = asRecord(m.to_user)?.name;
    if (from || to) return `${from ? String(from) : "—"} → ${to ? String(to) : "—"}`;
  }
  if (a.kind === "edit" && Array.isArray(m.changed) && m.changed.length) {
    return `Changed ${m.changed.map((f) => FIELD_LABELS[String(f)] || String(f).replace(/_/g, " ")).join(", ")}`;
  }
  if (a.kind === "converted" && m.booking_ref) return `Booking ${String(m.booking_ref)}`;
  if (a.kind === "lost" && m.lost_reason) return `Reason: ${lostReasonLabel(String(m.lost_reason))}`;
  if (m.cleared_follow_up) return "Follow-up cleared";
  return null;
}

const LONG_NOTES_CHARS = 220;

export default function LeadActivityItem({ entry }: { entry: LeadActivity }) {
  const [expanded, setExpanded] = useState(false);
  const style = KIND_STYLES[entry.kind] || { icon: Settings2, tone: "bg-gray-100 text-gray-600" };
  const Icon = style.icon;
  const time = entry.created_at ? new Date(entry.created_at) : null;
  const sameYear = time ? time.getFullYear() === new Date().getFullYear() : true;
  const short = time
    ? time.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        ...(sameYear ? {} : { year: "numeric" }),
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  const notes = (entry.notes || "").trim();
  const isLong = notes.length > LONG_NOTES_CHARS || notes.split("\n").length > 5;
  const extra = metaLine(entry);
  const system = !entry.user_str;

  return (
    <div className="flex gap-3">
      <div className={`relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${style.tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </div>

      <div className="min-w-0 flex-1">
        {/* Kind + outcome + time */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-gray-900">{activityKindLabel(entry.kind)}</span>
            {entry.kind === "call" && entry.call_outcome && (
              <span
                className={`rounded-full border px-1.5 py-px text-[11px] font-medium ${
                  OUTCOME_TONE[entry.call_outcome] || "bg-gray-50 text-gray-600 border-gray-200"
                }`}
              >
                {callOutcomeLabel(entry.call_outcome)}
              </span>
            )}
          </div>
          {short && (
            <time
              className="shrink-0 whitespace-nowrap text-xs text-gray-500"
              dateTime={entry.created_at}
              title={formatDateTime(entry.created_at)}
            >
              {short}
            </time>
          )}
        </div>

        {/* Who */}
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-gray-500">
          {system ? (
            <span className="inline-flex items-center gap-1">
              <Settings2 className="h-3 w-3" aria-hidden />
              System
            </span>
          ) : (
            <>
              <span className="text-gray-400">by</span>
              <span className="truncate font-medium text-gray-700">{entry.user_str}</span>
              {entry.user_role && (
                <span className="rounded bg-gray-100 px-1.5 py-px text-[11px] text-gray-600">{entry.user_role}</span>
              )}
            </>
          )}
        </div>

        {/* Status change + follow-up */}
        {(entry.from_status || entry.to_status || entry.follow_up_at) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
            {entry.to_status && (
              <span className="inline-flex items-center gap-1">
                {entry.from_status && <LeadStatusMini status={entry.from_status} />}
                {entry.from_status && <span aria-hidden>→</span>}
                <LeadStatusMini status={entry.to_status} />
              </span>
            )}
            {entry.follow_up_at && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-px text-[11px] font-medium text-amber-700">
                <CalendarClock className="h-3 w-3" aria-hidden />
                Follow-up {formatDateTime(entry.follow_up_at)}
              </span>
            )}
          </div>
        )}

        {extra && <div className="mt-1 text-xs text-gray-600">{extra}</div>}

        {notes && (
          <div className="mt-2 rounded-md bg-gray-50 px-2.5 py-2 text-sm text-gray-700">
            <p className={`whitespace-pre-line break-words ${isLong && !expanded ? "line-clamp-4" : ""}`}>{notes}</p>
            {isLong && (
              <button
                type="button"
                className="mt-1 text-xs font-medium text-[#635bff] hover:underline"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((v) => !v);
                }}
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
