import { useState } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  Ban,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  FileCheck,
  FileX,
  History,
  IndianRupee,
  MapPin,
  MessageSquare,
  PencilLine,
  PlusCircle,
  RotateCcw,
  Settings2,
  UserCheck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { paymentStatusLabel, statusColor, statusLabel } from "../utils/bookingStatusColors";

/** One entry from GET /booking-actions/ (BookingActionTrackerListSerializer). */
export type BookingHistoryEntry = {
  id?: number | string;
  action?: string | null;
  notes?: string | null;
  user_str?: string | null;
  user_role?: string | null;
  created_at?: string | null;
  // The change this action made; blank/absent on rows older than the feature.
  from_status?: string | null;
  to_status?: string | null;
  from_payment_status?: string | null;
  to_payment_status?: string | null;
};

type ActionStyle = { label: string; icon: LucideIcon; tone: string };

// tone = icon circle colours (background + text)
const ACTION_STYLES: Record<string, ActionStyle> = {
  create: { label: "Booking created", icon: PlusCircle, tone: "bg-green-100 text-green-700" },
  status_change: { label: "Status changed", icon: ArrowRightLeft, tone: "bg-blue-100 text-blue-700" },
  update_status: { label: "Status changed", icon: ArrowRightLeft, tone: "bg-blue-100 text-blue-700" },
  add_remark: { label: "Remark", icon: MessageSquare, tone: "bg-gray-100 text-gray-600" },
  update_agent: { label: "Agent assigned", icon: UserCheck, tone: "bg-violet-100 text-violet-700" },
  agent_change: { label: "Agent assigned", icon: UserCheck, tone: "bg-violet-100 text-violet-700" },
  payment_update: { label: "Payment updated", icon: IndianRupee, tone: "bg-emerald-100 text-emerald-700" },
  update_payment: { label: "Payment updated", icon: IndianRupee, tone: "bg-emerald-100 text-emerald-700" },
  bulk_update: { label: "Booking edited", icon: PencilLine, tone: "bg-indigo-100 text-indigo-700" },
  update_items: { label: "Items updated", icon: PencilLine, tone: "bg-indigo-100 text-indigo-700" },
  update_discounts: { label: "Discount updated", icon: PencilLine, tone: "bg-indigo-100 text-indigo-700" },
  reschedule: { label: "Rescheduled", icon: CalendarClock, tone: "bg-orange-100 text-orange-700" },
  update_schedule: { label: "Rescheduled", icon: CalendarClock, tone: "bg-orange-100 text-orange-700" },
  update_follow_up: { label: "Follow-up date changed", icon: CalendarCheck, tone: "bg-sky-100 text-sky-700" },
  cancel: { label: "Cancelled", icon: XCircle, tone: "bg-red-100 text-red-700" },
  // Admin soft delete / restore (notes = the reason)
  deactivate: { label: "Booking deactivated", icon: Ban, tone: "bg-red-100 text-red-700" },
  restore: { label: "Booking restored", icon: RotateCcw, tone: "bg-green-100 text-green-700" },
  document_deactivate: { label: "Document removed", icon: FileX, tone: "bg-red-100 text-red-700" },
  document_restore: { label: "Document restored", icon: FileCheck, tone: "bg-green-100 text-green-700" },
  location_update: { label: "Location updated", icon: MapPin, tone: "bg-teal-100 text-teal-700" },
};

const VERIFICATION_SNAPSHOT: ActionStyle = {
  label: "Items at verification",
  icon: ClipboardCheck,
  tone: "bg-yellow-100 text-yellow-700",
};

function styleFor(entry: BookingHistoryEntry): ActionStyle {
  const notes = entry.notes || "";
  if (entry.action === "add_remark" && notes.startsWith("Following are booked items")) {
    return VERIFICATION_SNAPSHOT;
  }
  const known = entry.action ? ACTION_STYLES[entry.action] : undefined;
  if (known) return known;
  const label = (entry.action || "update").replace(/_/g, " ");
  return {
    label: label.charAt(0).toUpperCase() + label.slice(1),
    icon: History,
    tone: "bg-gray-100 text-gray-600",
  };
}

/** "Name (mobile)" → { name, mobile }; "system" / empty → System. */
function splitUser(userStr?: string | null): { name: string; mobile?: string; system: boolean } {
  const s = (userStr || "").trim();
  if (!s || s.toLowerCase() === "system") return { name: "System", system: true };
  const m = s.match(/^(.*)\s+\(([^)]*)\)$/);
  if (m) return { name: m[1].trim() || m[2], mobile: m[2] || undefined, system: false };
  return { name: s, system: false };
}

function formatTime(iso?: string | null): { short: string; full: string } {
  if (!iso) return { short: "", full: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { short: "", full: "" };
  const full = d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const short = d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  });
  return { short, full };
}

const LONG_NOTES_CHARS = 220;

/** Small non-breaking pill; optional coloured dot. */
function StatusPill({ text, dot }: { text: string; dot?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full bg-gray-100 px-1.5 py-px text-[11px] font-medium text-gray-700">
      {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} aria-hidden />}
      <span className="truncate">{text}</span>
    </span>
  );
}

/**
 * One wrapping line: "[from] → [to]", or "Prefix: [to]" when there is no from (create row).
 * Pills and the arrow are separate flex items, so on narrow screens the line wraps between
 * them instead of breaking a pill or overflowing.
 */
function ChangeLine({
  prefix,
  from,
  to,
  label,
  color,
}: {
  prefix?: string;
  from: string;
  to: string;
  label: (s: string) => string;
  color?: (s: string) => string;
}) {
  if (!to) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-500">
      {(prefix || !from) && <span className="whitespace-nowrap">{prefix || "Status"}:</span>}
      {from && (
        <>
          <StatusPill text={label(from)} dot={color?.(from)} />
          <ArrowRight className="h-3 w-3 shrink-0 text-gray-400" aria-label="to" role="img" />
        </>
      )}
      <StatusPill text={label(to)} dot={color?.(to)} />
    </div>
  );
}

export default function BookingHistoryItem({ entry }: { entry: BookingHistoryEntry }) {
  const [expanded, setExpanded] = useState(false);
  const { label, icon: Icon, tone } = styleFor(entry);
  const user = splitUser(entry.user_str);
  const time = formatTime(entry.created_at);
  const notes = (entry.notes || "").trim();
  const isLong = notes.length > LONG_NOTES_CHARS || notes.split("\n").length > 5;
  const fromStatus = (entry.from_status || "").trim();
  const toStatus = (entry.to_status || "").trim();
  const fromPayment = (entry.from_payment_status || "").trim();
  const toPayment = (entry.to_payment_status || "").trim();

  return (
    <div className="flex gap-3">
      {/* Icon */}
      <div className={`relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </div>

      <div className="min-w-0 flex-1">
        {/* Action + time */}
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-gray-900">{label}</span>
          {time.short && (
            <time
              className="shrink-0 whitespace-nowrap text-xs text-gray-500"
              dateTime={entry.created_at || undefined}
              title={time.full}
            >
              {time.short}
            </time>
          )}
        </div>

        {/* Who */}
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-gray-500">
          {user.system ? (
            <span className="inline-flex items-center gap-1">
              <Settings2 className="h-3 w-3" aria-hidden />
              System
            </span>
          ) : (
            <>
              <span className="truncate font-medium text-gray-700" title={user.mobile ? `${user.name} (${user.mobile})` : user.name}>
                {user.name}
              </span>
              {entry.user_role && (
                <span className="rounded bg-gray-100 px-1.5 py-px text-[11px] text-gray-600">{entry.user_role}</span>
              )}
              {user.mobile && <span className="tabular-nums">{user.mobile}</span>}
            </>
          )}
        </div>

        {/* Status / payment change (new rows only; old rows have none) */}
        <ChangeLine from={fromStatus} to={toStatus} label={statusLabel} color={statusColor} />
        <ChangeLine prefix="Payment" from={fromPayment} to={toPayment} label={paymentStatusLabel} />

        {/* Notes */}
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
