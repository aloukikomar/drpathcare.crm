// "Ask geolocation": a no-login link the customer opens on the website to check
// their address and set the map pin (PLAN_ask_geolocation.md). Staff endpoints:
//   POST crm/location-links/            create (revokes the previous link for that address)
//   GET  crm/location-links/status/     latest link per target address (with its url while it
//                                       still works: stored encrypted on the server), can_create / reason
//   GET  crm/location-links/updates/    customer submits for me since <iso> (the toast poller)
// Responses are read defensively (older / newer shapes) so a field change never crashes the panel.
import { customerApi } from "./axios";

export type LinkContext = "booking" | "customer" | "lead" | "enquiry";
export type LinkTarget = { context: LinkContext; context_id: string | number };

export type EmailStatus = "sent" | "failed" | "no_email" | "limit";
export type LinkState = "sent" | "opened" | "submitted" | "expired" | "locked" | "revoked";

export interface LinkAddress {
  id: number;
  label: string;
  is_default?: boolean;
  has_pin?: boolean;
}

export interface LinkStatus {
  link_id: number;
  address_id: number | null;
  origin: "manual" | "auto" | string;
  status: LinkState | string;
  created_at: string | null;
  created_by_name?: string | null;
  email: { status: EmailStatus | string | null; sent_at?: string | null; to_masked?: string | null } | null;
  first_opened_at?: string | null;
  last_opened_at?: string | null;
  last_submitted_at?: string | null;
  submit_count?: number;
  valid_text?: string | null;
  url?: string | null;
}

export interface StatusResponse {
  can_create: boolean;
  reason: string | null;
  addresses: LinkAddress[];
  links: LinkStatus[];
}

export interface CreateResponse {
  url: string;
  link: LinkStatus;
  address: LinkAddress | null;
  has_pin: boolean | null;
  valid_text: string | null;
  email: { status: EmailStatus | string | null; to_masked?: string | null };
}

export interface LinkUpdate {
  submission_id: number | null;
  booking_id: string | null;
  ref: string | null;
  first_name: string | null;
  submitted_at: string;
  /** When the notice was made: the server filters updates/ on this (> since) */
  notified_at: string | null;
  context?: LinkContext | null;
  context_id?: string | number | null;
}

const unwrap = (r: any) => r?.data ?? r;

function toLink(raw: any, fallback: Partial<LinkStatus> = {}): LinkStatus {
  const r = raw || {};
  return {
    link_id: Number(r.link_id ?? r.id ?? fallback.link_id ?? 0),
    address_id: r.address_id ?? r.address?.id ?? fallback.address_id ?? null,
    origin: r.origin ?? "manual",
    status: r.status?.status ?? r.status ?? "sent",
    created_at: r.created_at ?? null,
    created_by_name: r.created_by_name ?? null,
    email: r.email ?? null,
    first_opened_at: r.first_opened_at ?? null,
    last_opened_at: r.last_opened_at ?? null,
    last_submitted_at: r.last_submitted_at ?? null,
    submit_count: Number(r.submit_count ?? 0),
    valid_text: r.valid_text ?? null,
    url: r.url ?? null,
  };
}

function toAddress(a: any): LinkAddress {
  return { id: Number(a.id), label: String(a.label ?? a.text ?? ""), is_default: !!a.is_default, has_pin: a.has_pin ?? undefined };
}

export async function getLinkStatus(t: LinkTarget): Promise<StatusResponse> {
  const d = unwrap(await customerApi.get("/crm/location-links/status/", { params: { context: t.context, context_id: t.context_id } }));
  const rawLinks: any[] = Array.isArray(d?.links) ? d.links : Array.isArray(d?.results) ? d.results : d?.link ? [d.link] : d?.link_id ? [d] : [];
  return {
    can_create: d?.can_create !== false,
    reason: d?.reason ?? null,
    addresses: Array.isArray(d?.addresses) ? d.addresses.map(toAddress) : [],
    links: rawLinks.filter(Boolean).map((l) => toLink(l)),
  };
}

export async function createLink(t: LinkTarget, addressId?: number | null): Promise<CreateResponse> {
  const d = unwrap(
    await customerApi.post("/crm/location-links/", { context: t.context, context_id: t.context_id, ...(addressId ? { address_id: addressId } : {}) })
  );
  const link = toLink(d?.status && typeof d.status === "object" ? { ...d.status, link_id: d.link_id, email: d.email } : d, {
    link_id: d?.link_id,
    address_id: d?.address?.id ?? null,
  });
  return {
    url: String(d?.url || ""),
    link: { ...link, valid_text: d?.valid_text ?? link.valid_text },
    address: d?.address ? toAddress(d.address) : null,
    has_pin: d?.has_pin ?? null,
    valid_text: d?.valid_text ?? null,
    email: d?.email ?? { status: null },
  };
}

/** updates/: the caller's notices after `since`, plus the server clock (the next `since`). */
export async function getLinkUpdates(since: string): Promise<{ items: LinkUpdate[]; serverTime: string | null }> {
  const d = unwrap(await customerApi.get("/crm/location-links/updates/", { params: { since } }));
  const list: any[] = Array.isArray(d) ? d : Array.isArray(d?.results) ? d.results : [];
  return {
    serverTime: typeof d?.server_time === "string" ? d.server_time : null,
    items: list.map((x) => ({
      submission_id: x.submission_id != null ? Number(x.submission_id) : null,
      booking_id: x.booking_id != null ? String(x.booking_id) : null,
      ref: x.ref ?? null,
      first_name: x.first_name ?? null,
      submitted_at: String(x.submitted_at || ""),
      notified_at: x.notified_at ?? null,
      context: x.context ?? null,
      context_id: x.context_id ?? null,
    })),
  };
}

/** Server error → one sentence (reason / detail / code). */
export function linkErrorText(err: any, fallback = "Something went wrong. Please try again."): string {
  const d = err?.response?.data;
  if (d?.code === "no_address") return "Add an address first.";
  return (d && (d.detail || d.reason || d.message)) || err?.serverMessage || fallback;
}

const hm = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return today ? time : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${time}`;
};
export const shortTime = hm;

/** "Emailed 10:31 · Opened 10:35 · Updated 10:42 (2×)" */
export function statusLine(l: LinkStatus): string {
  const parts: string[] = [];
  const auto = l.origin === "auto";
  if (l.email?.status === "sent") parts.push(`${auto ? "Auto-emailed" : "Emailed"} ${hm(l.email.sent_at || l.created_at)}`.trim());
  else parts.push(`${auto ? "Auto-created" : "Created"} ${hm(l.created_at)}${l.created_by_name ? ` by ${l.created_by_name}` : ""}`.trim());
  if (l.first_opened_at) parts.push(`Opened ${hm(l.last_opened_at || l.first_opened_at)}`);
  if (l.last_submitted_at) parts.push(`Updated ${hm(l.last_submitted_at)}${(l.submit_count ?? 0) > 1 ? ` (${l.submit_count}×)` : ""}`);
  return parts.join(" · ");
}

/** Address card line: "Updated by customer via link · 2 Jan, 10:42" (null when never). */
export function customerLinkLine(addr: any): string | null {
  const at = addr?.customer_link_updated_at;
  return at ? `Updated by customer via link · ${hm(at)}` : null;
}

/** Extra state word when the link no longer works. */
export function deadText(status: string): string | null {
  if (status === "expired") return "This link has expired.";
  if (status === "locked") return "The visit is done, so this link no longer works.";
  if (status === "revoked") return "This link was replaced by a newer one.";
  return null;
}

/** The email line under the link. */
export function emailLine(e: { status?: string | null; to_masked?: string | null } | null | undefined): { text: string; tone: "ok" | "warn" } | null {
  if (!e?.status) return null;
  if (e.status === "sent") return { text: `Email sent to ${e.to_masked || "the customer"}.`, tone: "ok" };
  if (e.status === "no_email") return { text: "No email on file. Copy the link and send it to the customer.", tone: "warn" };
  if (e.status === "limit") return { text: "Today's email limit for this address is used up. Copy the link and send it to the customer.", tone: "warn" };
  return { text: "The email couldn't be sent. Copy the link and send it to the customer.", tone: "warn" };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
