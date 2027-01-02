import { useEffect, useState, type ReactNode } from "react";
import { toast } from "react-toastify";
import {
  ArrowRightCircle,
  CalendarDays,
  Link2,
  Mail,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  PhoneOutgoing,
  RotateCcw,
  Tag,
  Trash2,
  UserCheck,
  UserRound,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { customerApi } from "../../api/axios";
import UserAvatar from "../UserAvatar";
import { historyDayLabel } from "../../utils/bookingHistory";
import {
  errorMessage,
  formatAmount,
  formatDate,
  formatDateTime,
  isMaskedMobile,
  isMe,
  isOpenStatus,
  lostReasonLabel,
  prettyMobile,
  sourceLabel,
  titleCase,
  type LeadActivity,
  type LeadDetail,
  type Paginated,
} from "../../utils/leads";
import { CreatedByMeChip, FollowUpChip, LeadStatusPill } from "./LeadBadges";
import LeadActivityItem from "./LeadActivityItem";
import { useCallViaTl } from "../../api/calls";
import { PhoneViaTlIcon } from "../calls/CallViaTlButton";
import { AskLocationIcon } from "../location/AskLocationButton";
import AskLocationPanel from "../location/AskLocationPanel";

export type LeadDrawerAction = "call" | "call_tl" | "log" | "edit" | "assign" | "convert" | "link" | "lost" | "reopen";

type Props = {
  leadId: number | null;
  /** bump to re-fetch the lead + activities */
  refreshKey: number;
  onClose: () => void;
  onAction: (action: LeadDrawerAction, lead: LeadDetail) => void;
  onDeleted: () => void;
  /** disables the Call button while a call is being placed */
  calling?: boolean;
};

/**
 * Lead detail: header (name, ref, status, follow-up), action bar, info card,
 * activity timeline grouped by day. Right drawer, full width on phones.
 */
export default function LeadDetailDrawer({ leadId, refreshKey, onClose, onAction, onDeleted, calling }: Props) {
  const viaTl = useCallViaTl();
  const open = leadId != null;
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [askLoc, setAskLoc] = useState(false);

  useEffect(() => {
    if (leadId == null) {
      setLead(null);
      setActivities([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      customerApi.get<LeadDetail>(`/leads/${leadId}/`),
      customerApi
        .get<Paginated<LeadActivity>>(`/leads/${leadId}/activities/`, { params: { page_size: 100 } })
        .catch(() => null),
    ])
      .then(([detail, acts]) => {
        if (cancelled) return;
        setLead(detail);
        setActivities(Array.isArray(acts?.results) ? acts.results : []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLead(null);
        setError(err?.response?.status === 404 ? "Lead not found, or it isn't visible to you." : errorMessage(err, "Couldn't load the lead"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [leadId, refreshKey]);

  // Escape closes
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const shown = lead && lead.id === leadId ? lead : null;
  const isOpen = shown ? isOpenStatus(shown.status) : false;
  const perms = shown?.permissions;
  // tel: links only for callers allowed to see the full number, and never for a masked value
  const canDial = (m?: string | null) => !!perms?.can_view_mobile && !!m && !isMaskedMobile(m);

  const handleDelete = async () => {
    if (!shown) return;
    if (!window.confirm(`Delete lead ${shown.ref_id || ""} (${shown.name})? This can't be undone.`)) return;
    setDeleting(true);
    try {
      await customerApi.delete(`/leads/${shown.id}/`);
      toast.success("Lead deleted");
      onDeleted();
    } catch (err: any) {
      toast.error(errorMessage(err, "Couldn't delete the lead"));
    } finally {
      setDeleting(false);
    }
  };

  const tlTitle = `Call via TL${viaTl?.name ? ` · ${viaTl.name}` : ""}: rings your Team Lead first, then the customer`;
  type Btn = { key: string; label: string; icon: LucideIcon; tone: string; onClick: () => void; disabled?: boolean; title?: string };
  const buttons: Btn[] = [];
  if (shown && perms) {
    const act = (a: LeadDrawerAction) => () => onAction(a, shown);
    if (isOpen) buttons.push({ key: "call", label: "Call", icon: PhoneOutgoing, tone: "text-green-600", onClick: act("call"), disabled: calling });
    if (isOpen && viaTl)
      buttons.push({ key: "call_tl", label: "Via TL", icon: PhoneViaTlIcon, tone: "text-green-600", onClick: act("call_tl"), disabled: calling, title: tlTitle });
    buttons.push({ key: "ask_loc", label: "Ask location", icon: AskLocationIcon, tone: "text-sky-600", onClick: () => setAskLoc(true), title: "Ask geolocation: send the customer a link to check their address and set their location" });
    buttons.push({ key: "log", label: isOpen ? "Log activity" : "Add note", icon: MessageSquarePlus, tone: "text-blue-600", onClick: act("log") });
    if (perms.can_edit) buttons.push({ key: "edit", label: "Edit", icon: Pencil, tone: "text-gray-700", onClick: act("edit") });
    if (perms.can_assign) buttons.push({ key: "assign", label: "Assign", icon: UserCheck, tone: "text-violet-600", onClick: act("assign") });
    if (perms.can_convert) buttons.push({ key: "convert", label: "Convert", icon: ArrowRightCircle, tone: "text-emerald-600", onClick: act("convert") });
    if (perms.can_convert) buttons.push({ key: "link", label: "Link booking", icon: Link2, tone: "text-teal-600", onClick: act("link") });
    if (isOpen) buttons.push({ key: "lost", label: "Mark lost", icon: XCircle, tone: "text-red-600", onClick: act("lost") });
    if (shown.status === "lost") buttons.push({ key: "reopen", label: "Reopen", icon: RotateCcw, tone: "text-sky-600", onClick: act("reopen") });
    if (perms.can_delete)
      buttons.push({ key: "delete", label: deleting ? "Deleting…" : "Delete", icon: Trash2, tone: "text-red-600", onClick: handleDelete, disabled: deleting });
  }

  const location = shown ? [titleCase(shown.city), titleCase(shown.state), shown.pincode].filter(Boolean).join(", ") : "";
  const total = shown ? shown.items.filter((i) => i.available).reduce((s, i) => s + Number(i.offer_price ?? i.price ?? 0), 0) : 0;

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/40" onClick={onClose} />
      <aside className="fixed right-0 top-0 z-[65] flex h-full w-full flex-col bg-white shadow-xl sm:max-w-xl">
        {/* HEADER */}
        <div className="border-b px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-gray-900">{shown?.name || (loading ? "Loading…" : "Lead")}</h2>
              {shown && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium text-[#635bff]">{shown.ref_id}</span>
                  <LeadStatusPill status={shown.status} />
                  <FollowUpChip iso={shown.next_follow_up_at} state={shown.follow_up_state} />
                  {isMe(shown.created_by) && <CreatedByMeChip className="py-0.5" />}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded hover:bg-gray-100"
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>

          {/* ACTION BAR — wraps on phones */}
          {buttons.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {buttons.map((b) => {
                const Icon = b.icon;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={b.onClick}
                    disabled={b.disabled}
                    title={b.title}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Icon className={`h-4 w-4 ${b.tone}`} aria-hidden />
                    {b.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* BODY */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {error ? (
            <p className="py-10 text-center text-sm text-red-600">{error}</p>
          ) : !shown ? (
            <div className="space-y-3 py-2">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-gray-100" style={{ width: `${90 - i * 9}%` }} />
              ))}
            </div>
          ) : (
            <>
              {/* INFO CARD */}
              <div className="divide-y rounded-lg border border-gray-200">
                <InfoRow icon={Phone} label="Mobile">
                  {canDial(shown.mobile) ? (
                    <a href={`tel:${shown.mobile}`} className="font-medium tabular-nums text-[#635bff] hover:underline">
                      {prettyMobile(shown.mobile)}
                    </a>
                  ) : (
                    <span className="font-medium tabular-nums">{prettyMobile(shown.mobile)}</span>
                  )}
                  {shown.alt_mobile && (
                    <span className="ml-2 text-gray-500">
                      alt{" "}
                      {canDial(shown.alt_mobile) ? (
                        <a href={`tel:${shown.alt_mobile}`} className="tabular-nums hover:underline">
                          {shown.alt_mobile}
                        </a>
                      ) : (
                        <span className="tabular-nums">{shown.alt_mobile}</span>
                      )}
                    </span>
                  )}
                  {!perms?.can_view_mobile && (
                    <div className="mt-1.5">
                      {/* masked number: call through the server (call-connect looks up the real number) */}
                      <button
                        type="button"
                        onClick={() => onAction("call", shown)}
                        disabled={calling}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <PhoneOutgoing className="h-4 w-4 text-green-600" aria-hidden />
                        Call
                      </button>
                      {viaTl && isOpen && (
                        <button
                          type="button"
                          onClick={() => onAction("call_tl", shown)}
                          disabled={calling}
                          title={tlTitle}
                          className="ml-1.5 inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <PhoneViaTlIcon className="h-4 w-4 text-green-600" />
                          Via TL
                        </button>
                      )}
                    </div>
                  )}
                </InfoRow>
                {(shown.email || shown.gender || shown.age != null) && (
                  <InfoRow icon={Mail} label="Details">
                    {[shown.email, shown.gender, shown.age != null ? `${shown.age} yrs` : ""].filter(Boolean).join(" · ")}
                  </InfoRow>
                )}
                <InfoRow icon={Tag} label="Source">
                  {sourceLabel(shown.source)}
                  {shown.enquiry_id ? <span className="text-gray-500"> · Enquiry #{shown.enquiry_id}</span> : null}
                </InfoRow>
                <InfoRow icon={UserCheck} label="Owner">
                  {shown.assigned_to ? (
                    <span className="inline-flex items-center gap-2">
                      <UserAvatar name={shown.assigned_to.name} role={shown.assigned_to.role} />
                      <span className="font-medium text-gray-900">{shown.assigned_to.name}</span>
                      {shown.assigned_to.role && <span className="text-xs text-gray-500">{shown.assigned_to.role}</span>}
                    </span>
                  ) : (
                    "—"
                  )}
                </InfoRow>
                <InfoRow icon={CalendarDays} label="Created">
                  {formatDateTime(shown.created_at)}
                  {shown.created_by?.name && <span className="text-gray-500"> by {shown.created_by.name}</span>}
                </InfoRow>
                {(location || shown.address_line) && (
                  <InfoRow icon={MapPin} label="Location">
                    {location && <div>{location}</div>}
                    {shown.address_line && <div className="text-gray-600">{shown.address_line}</div>}
                  </InfoRow>
                )}
                {(shown.preferred_date || shown.preferred_time_slot) && (
                  <InfoRow icon={CalendarDays} label="Preferred">
                    {[formatDate(shown.preferred_date), shown.preferred_time_slot].filter(Boolean).join(" · ")}
                  </InfoRow>
                )}
                <InfoRow icon={UserRound} label="Customer">
                  {shown.customer ? (
                    <span>
                      Customer #{shown.customer.id}
                      <span className="text-gray-500"> · {shown.customer.name}</span>
                    </span>
                  ) : (
                    <span className="text-gray-500">Not a customer yet</span>
                  )}
                </InfoRow>
                {shown.booking && (
                  <InfoRow icon={ArrowRightCircle} label="Booking">
                    <a href={`/bookings/${shown.booking.id}/edit`} className="font-medium text-[#635bff] hover:underline">
                      {shown.booking.ref_id}
                    </a>
                    {shown.converted_at && (
                      <span className="text-gray-500">
                        {" "}
                        · converted {formatDateTime(shown.converted_at)}
                        {shown.converted_by?.name ? ` by ${shown.converted_by.name}` : ""}
                      </span>
                    )}
                  </InfoRow>
                )}
                {shown.status === "lost" && (
                  <InfoRow icon={XCircle} label="Lost">
                    <span className="font-medium text-red-700">{lostReasonLabel(shown.lost_reason) || "—"}</span>
                    {shown.lost_at && <span className="text-gray-500"> · {formatDateTime(shown.lost_at)}</span>}
                    {shown.lost_note && <div className="mt-0.5 whitespace-pre-line text-gray-600">{shown.lost_note}</div>}
                  </InfoRow>
                )}
              </div>

              {/* INTERESTS */}
              <section className="mt-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Interested in</h3>
                {shown.items.length === 0 ? (
                  <p className="text-sm text-gray-500">Nothing added yet.</p>
                ) : (
                  <ul className="divide-y rounded-lg border border-gray-200">
                    {shown.items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span className={`min-w-0 ${i.available ? "text-gray-900" : "text-gray-400 line-through"}`}>
                          <span className="block truncate">{i.name}</span>
                          <span className="block text-xs text-gray-500 no-underline">
                            {i.product_type === "lab_package" ? "Package" : "Test"}
                            {!i.available && " · no longer available"}
                          </span>
                        </span>
                        <span className={`shrink-0 text-right tabular-nums ${i.available ? "" : "text-gray-400 line-through"}`}>
                          <span className="block font-medium">{formatAmount(i.offer_price ?? i.price)}</span>
                          {i.offer_price != null && i.price != null && Number(i.offer_price) < Number(i.price) && (
                            <span className="block text-xs text-gray-400 line-through">{formatAmount(i.price)}</span>
                          )}
                        </span>
                      </li>
                    ))}
                    <li className="flex items-center justify-between px-3 py-2 text-sm">
                      <span className="text-gray-600">Estimated value</span>
                      <span className="font-semibold tabular-nums">{formatAmount(total)}</span>
                    </li>
                  </ul>
                )}
              </section>

              {shown.remarks && (
                <section className="mt-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Remarks</h3>
                  <p className="whitespace-pre-line rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-700">{shown.remarks}</p>
                </section>
              )}

              {/* TIMELINE */}
              <section className="mt-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Activity</h3>
                {activities.length === 0 ? (
                  <p className="text-sm text-gray-500">No activity yet.</p>
                ) : (
                  <ol className="relative">
                    <span aria-hidden className="absolute bottom-2 left-4 top-2 w-px -translate-x-1/2 bg-gray-200" />
                    {activities.map((a, index) => {
                      const label = historyDayLabel(a);
                      const prev = index > 0 ? historyDayLabel(activities[index - 1]) : null;
                      return (
                        <li key={a.id} className="relative pb-5 last:pb-0">
                          {label && label !== prev && (
                            <div className="relative z-10 mb-3">
                              <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-600 ring-4 ring-white">
                                {label}
                              </span>
                            </div>
                          )}
                          <LeadActivityItem entry={a} />
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
      {askLoc && shown && <AskLocationPanel target={{ context: "lead", context_id: shown.id }} onClose={() => setAskLoc(false)} />}
    </>
  );
}

function InfoRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 px-3 py-2 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
      <div className="w-20 shrink-0 text-gray-500">{label}</div>
      <div className="min-w-0 flex-1 break-words text-gray-900">{children}</div>
    </div>
  );
}
