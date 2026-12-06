import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Initials avatars coloured by role, with hover/focus cards (rendered in a
 * portal with fixed positioning so scrolling table containers don't clip them).
 *
 * Markers (used by AgentStack):
 * - creator  -> purple ring around the avatar
 * - current  -> green dot (the person handling the booking right now)
 */

type RoleStyle = { avatar: string; badge: string; label?: string };

// avatar = circle colours; badge = role pill colours in the hover card
const ROLE_STYLES: Record<string, RoleStyle> = {
  admin: { avatar: "bg-slate-700 text-white", badge: "bg-slate-100 text-slate-700" },
  "super manager": { avatar: "bg-rose-100 text-rose-700", badge: "bg-rose-100 text-rose-700" },
  manager: { avatar: "bg-purple-100 text-purple-700", badge: "bg-purple-100 text-purple-700" },
  "team lead": { avatar: "bg-indigo-100 text-indigo-700", badge: "bg-indigo-100 text-indigo-700" },
  agent: { avatar: "bg-blue-100 text-blue-700", badge: "bg-blue-100 text-blue-700" },
  verifier: { avatar: "bg-yellow-100 text-yellow-800", badge: "bg-yellow-100 text-yellow-800" },
  "root manager": { avatar: "bg-orange-100 text-orange-700", badge: "bg-orange-100 text-orange-700" },
  phlebo: { avatar: "bg-amber-100 text-amber-800", badge: "bg-amber-100 text-amber-800" },
  "report uploader": { avatar: "bg-violet-100 text-violet-700", badge: "bg-violet-100 text-violet-700" },
  "health manager": { avatar: "bg-teal-100 text-teal-700", badge: "bg-teal-100 text-teal-700" },
  dietitian: { avatar: "bg-pink-100 text-pink-700", badge: "bg-pink-100 text-pink-700" },
  // customers who booked themselves (backend role "User")
  user: { avatar: "bg-green-100 text-green-700", badge: "bg-green-100 text-green-700", label: "Customer" },
};

const DEFAULT_STYLE: RoleStyle = { avatar: "bg-gray-100 text-gray-600", badge: "bg-gray-100 text-gray-600" };

function roleStyle(role?: string | null): RoleStyle {
  return ROLE_STYLES[(role || "").trim().toLowerCase()] || DEFAULT_STYLE;
}

/** "Parul Sharma" -> "PS", "Kaynat" -> "KA", "Parul ." -> "P" */
function initials(name?: string | null): string {
  const words = (name || "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length === 0) return "?";
  if (words.length === 1) {
    const letters = words[0].replace(/[^\p{L}\p{N}]/gu, "");
    return letters.slice(0, 2).toUpperCase() || "?";
  }
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/* ---------------- hover card plumbing ---------------- */

type CardPos = { top: number; left: number; above: boolean };

function useHoverCard(estimatedHeight = 110) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<CardPos | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const above = r.bottom + estimatedHeight + 8 > window.innerHeight;
    const left = Math.min(Math.max(8, r.left + r.width / 2), window.innerWidth - 8);
    setPos({ top: above ? r.top - 8 : r.bottom + 8, left, above });
  };
  const hide = () => setPos(null);
  const triggerProps = {
    ref,
    tabIndex: 0,
    onMouseEnter: show,
    onMouseLeave: hide,
    onFocus: show,
    onBlur: hide,
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
  };
  return { pos, triggerProps };
}

function HoverCard({ pos, children }: { pos: CardPos | null; children: ReactNode }) {
  if (!pos) return null;
  return createPortal(
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[100] w-max max-w-[17rem] rounded-lg border border-gray-200 bg-white px-3 py-2 text-left shadow-lg"
      style={{ top: pos.top, left: pos.left, transform: `translate(-50%, ${pos.above ? "-100%" : "0"})` }}
    >
      {children}
    </div>,
    document.body,
  );
}

/* ---------------- person row (used in cards) ---------------- */

function MarkerTags({ isCreator, isCurrent }: { isCreator?: boolean; isCurrent?: boolean }) {
  if (!isCreator && !isCurrent) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {isCreator && (
        <span className="inline-flex items-center gap-1 rounded bg-[#635bff]/10 px-1.5 py-px text-[11px] font-medium text-[#635bff]">
          <span className="h-2 w-2 rounded-full border-2 border-[#635bff]" /> Created booking
        </span>
      )}
      {isCurrent && (
        <span className="inline-flex items-center gap-1 rounded bg-green-50 px-1.5 py-px text-[11px] font-medium text-green-700">
          <span className="h-2 w-2 rounded-full bg-green-500" /> Handling now
        </span>
      )}
    </span>
  );
}

function PersonCardBody({
  name,
  role,
  mobile,
  isCreator,
  isCurrent,
  details = [],
}: {
  name?: string | null;
  role?: string | null;
  mobile?: string | null;
  isCreator?: boolean;
  isCurrent?: boolean;
  details?: (string | null | undefined)[];
}) {
  const style = roleStyle(role);
  const roleLabel = style.label || role || "";
  return (
    <>
      <div className="flex items-center gap-2">
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${style.avatar}`}>
          {initials(name)}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-gray-900">{(name || "").trim() || "Unknown"}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {roleLabel && (
              <span className={`inline-block rounded px-1.5 py-px text-[11px] font-medium ${style.badge}`}>{roleLabel}</span>
            )}
            {mobile && <span className="text-[11px] tabular-nums text-gray-500">{mobile}</span>}
          </div>
        </div>
      </div>
      {(isCreator || isCurrent) && (
        <div className="mt-1.5">
          <MarkerTags isCreator={isCreator} isCurrent={isCurrent} />
        </div>
      )}
      {details.filter(Boolean).map((d, i) => (
        <div key={i} className="mt-1.5 text-xs text-gray-500">
          {d}
        </div>
      ))}
    </>
  );
}

/* ---------------- single avatar ---------------- */

type AvatarProps = {
  name?: string | null;
  role?: string | null;
  mobile?: string | null;
  /** purple ring */
  isCreator?: boolean;
  /** green dot */
  isCurrent?: boolean;
  details?: (string | null | undefined)[];
  size?: "sm" | "md";
  className?: string;
};

export default function UserAvatar({
  name,
  role,
  mobile,
  isCreator,
  isCurrent,
  details = [],
  size = "sm",
  className = "",
}: AvatarProps) {
  const { pos, triggerProps } = useHoverCard();
  const style = roleStyle(role);
  const roleLabel = style.label || role || "";
  const displayName = (name || "").trim() || "Unknown";
  const dim = size === "md" ? "h-8 w-8 text-xs" : "h-7 w-7 text-[11px]";
  // white ring separates overlapping avatars; creator gets a purple ring outside it
  const ring = isCreator ? "ring-2 ring-white outline outline-2 outline-offset-0 outline-[#635bff]" : "ring-2 ring-white";
  const markers = [isCreator ? "created the booking" : "", isCurrent ? "handling now" : ""].filter(Boolean).join(", ");

  return (
    <>
      <span
        {...triggerProps}
        role="img"
        aria-label={`${displayName}${roleLabel ? `, ${roleLabel}` : ""}${markers ? ` (${markers})` : ""}`}
        className={`relative inline-flex ${dim} shrink-0 cursor-default select-none items-center justify-center rounded-full font-semibold focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#635bff] ${ring} ${style.avatar} ${className}`}
      >
        {initials(name)}
        {isCurrent && (
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-500 ring-2 ring-white" />
        )}
      </span>
      <HoverCard pos={pos}>
        <PersonCardBody name={name} role={role} mobile={mobile} isCreator={isCreator} isCurrent={isCurrent} details={details} />
      </HoverCard>
    </>
  );
}

/* ---------------- stack ---------------- */

export type AgentStackPerson = {
  id: number | string;
  name?: string | null;
  role?: string | null;
  mobile?: string | null;
  is_creator?: boolean;
  is_current?: boolean;
};

/**
 * Overlapping avatars for everyone on a booking. Order: creator, current
 * handler, then the rest; shows `max` avatars then a "+N" chip whose hover
 * card lists the remaining people.
 */
export function AgentStack({ people, max = 3 }: { people: AgentStackPerson[]; max?: number }) {
  const ordered = [...people].sort((a, b) => {
    const rank = (p: AgentStackPerson) => (p.is_creator ? 0 : p.is_current ? 1 : 2);
    return rank(a) - rank(b);
  });
  const visible = ordered.slice(0, max);
  const hidden = ordered.slice(max);
  const more = useHoverCard(40 + hidden.length * 52);

  if (ordered.length === 0) return <span className="text-gray-400">—</span>;

  return (
    <div className="flex items-center -space-x-1">
      {visible.map((p, i) => (
        // earlier avatars sit on top so the creator is never covered
        <span key={p.id} className="relative inline-flex" style={{ zIndex: visible.length - i + 1 }}>
          <UserAvatar name={p.name} role={p.role} mobile={p.mobile} isCreator={p.is_creator} isCurrent={p.is_current} />
        </span>
      ))}
      {hidden.length > 0 && (
        <>
          <span
            {...more.triggerProps}
            role="img"
            aria-label={`${hidden.length} more: ${hidden.map((p) => p.name).join(", ")}`}
            className="relative inline-flex h-7 w-7 shrink-0 cursor-default select-none items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 ring-2 ring-white focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#635bff]"
          >
            +{hidden.length}
          </span>
          <HoverCard pos={more.pos}>
            <div className="space-y-2">
              {hidden.map((p) => (
                <PersonCardBody
                  key={p.id}
                  name={p.name}
                  role={p.role}
                  mobile={p.mobile}
                  isCreator={p.is_creator}
                  isCurrent={p.is_current}
                />
              ))}
            </div>
          </HoverCard>
        </>
      )}
    </div>
  );
}
