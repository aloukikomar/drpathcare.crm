// src/utils/leads.ts
// Lead management: constants (mirror the backend `leads/constants.py`), types
// for the API contract (LEADS_SPEC.md §4) and small display helpers.

/* ===================== ROLES ===================== */
export const SALES_ROLES = ["Admin", "Super Manager", "Manager", "Team Lead", "Agent"] as const;
export const ASSIGNER_ROLES = ["Admin", "Super Manager", "Manager", "Team Lead"] as const;
export const DELETE_ROLES = ["Admin"] as const;

/** Role name of a user object from localStorage (role may be an object or missing). */
export function roleNameOf(user: any): string {
  const r = user?.role;
  return typeof r === "object" && r ? String(r.name || "") : "";
}

// Mirrors the backend's LEADS_ALLOWED_USER_IDS_DEFAULT. Empty array = every
// sales role. To roll back to a restricted launch, list user ids here (and in
// the backend constant).
export const LEADS_ALLOWED_USER_IDS: number[] = [];

export function canAccessLeads(user: any): boolean {
  if (!(SALES_ROLES as readonly string[]).includes(roleNameOf(user))) return false;
  return LEADS_ALLOWED_USER_IDS.length === 0 || LEADS_ALLOWED_USER_IDS.includes(Number(user?.id));
}

export function canAssignLeads(user: any): boolean {
  return (ASSIGNER_ROLES as readonly string[]).includes(roleNameOf(user));
}

/** True when `ref` (a created_by / assigned_to) is the logged-in user. */
export function isMe(ref: { id?: number | null } | null | undefined, user: any = getStoredUser()): boolean {
  return ref?.id != null && user?.id != null && Number(ref.id) === Number(user.id);
}

export function getStoredUser(): any {
  try {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ===================== CHOICES ===================== */
export type LeadStatus = "new" | "contacted" | "interested" | "converted" | "lost";
export type OpenLeadStatus = "new" | "contacted" | "interested";
export type LeadSource =
  | "inbound_call"
  | "outbound_call"
  | "whatsapp"
  | "website"
  | "enquiry"
  | "walk_in"
  | "referral"
  | "campaign"
  | "old_data"
  | "other";
export type LostReason =
  | "not_interested"
  | "price_high"
  | "booked_elsewhere"
  | "not_reachable"
  | "invalid_number"
  | "out_of_service_area"
  | "duplicate"
  | "other";
export type CallOutcome = "connected" | "no_answer" | "busy" | "switched_off" | "wrong_number" | "call_back_later";
export type ActivityKind =
  | "created"
  | "note"
  | "call"
  | "follow_up"
  | "status_change"
  | "assignment"
  | "edit"
  | "converted"
  | "lost"
  | "reopened";
export type ProductType = "lab_test" | "lab_package";
export type FollowUpState = "overdue" | "due_today" | "upcoming" | "none";
export type LeadView =
  | "open"
  | "follow_ups"
  | "overdue"
  | "due_today"
  | "upcoming"
  | "no_follow_up"
  | "converted"
  | "lost"
  | "all";

type Choice<V extends string> = readonly (readonly [V, string])[];

export const STATUS_CHOICES: Choice<LeadStatus> = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["interested", "Interested"],
  ["converted", "Converted"],
  ["lost", "Lost"],
];
export const OPEN_STATUSES: readonly OpenLeadStatus[] = ["new", "contacted", "interested"];

export const SOURCE_CHOICES: Choice<LeadSource> = [
  ["inbound_call", "Inbound call"],
  ["outbound_call", "Outbound call"],
  ["whatsapp", "WhatsApp"],
  ["website", "Website"],
  ["enquiry", "Enquiry"],
  ["walk_in", "Walk-in"],
  ["referral", "Referral"],
  ["campaign", "Campaign"],
  ["old_data", "Old data"],
  ["other", "Other"],
];

export const LOST_REASON_CHOICES: Choice<LostReason> = [
  ["not_interested", "Not interested"],
  ["price_high", "Price too high"],
  ["booked_elsewhere", "Booked elsewhere"],
  ["not_reachable", "Not reachable"],
  ["invalid_number", "Invalid number"],
  ["out_of_service_area", "Out of service area"],
  ["duplicate", "Duplicate"],
  ["other", "Other"],
];

export const CALL_OUTCOME_CHOICES: Choice<CallOutcome> = [
  ["connected", "Connected"],
  ["no_answer", "No answer"],
  ["busy", "Busy"],
  ["switched_off", "Switched off / unreachable"],
  ["wrong_number", "Wrong number"],
  ["call_back_later", "Asked to call back"],
];

export const ACTIVITY_KIND_CHOICES: Choice<ActivityKind> = [
  ["created", "Created"],
  ["note", "Note"],
  ["call", "Call"],
  ["follow_up", "Follow-up set"],
  ["status_change", "Status changed"],
  ["assignment", "Assigned"],
  ["edit", "Edited"],
  ["converted", "Converted"],
  ["lost", "Marked lost"],
  ["reopened", "Reopened"],
];

export const PRODUCT_TYPE_CHOICES: Choice<ProductType> = [
  ["lab_test", "Lab test"],
  ["lab_package", "Lab package"],
];
export const MAX_ITEMS = 20;

export const GENDER_OPTIONS = ["Male", "Female", "Other"] as const;

const labelFrom = <V extends string>(choices: Choice<V>, v?: string | null): string =>
  (choices.find(([k]) => k === v)?.[1]) ?? (v ? String(v).replace(/_/g, " ") : "");

export const statusLabel = (v?: string | null) => labelFrom(STATUS_CHOICES, v);
export const sourceLabel = (v?: string | null) => labelFrom(SOURCE_CHOICES, v);
export const lostReasonLabel = (v?: string | null) => labelFrom(LOST_REASON_CHOICES, v);
export const callOutcomeLabel = (v?: string | null) => labelFrom(CALL_OUTCOME_CHOICES, v);
export const activityKindLabel = (v?: string | null) => labelFrom(ACTIVITY_KIND_CHOICES, v);

export const isOpenStatus = (s?: string | null): s is OpenLeadStatus =>
  !!s && (OPEN_STATUSES as readonly string[]).includes(s);

/* ===================== API TYPES (§4.0) ===================== */
export type StaffRef = { id: number; name: string; role: string | null };

export type LeadBookingRef = { id: string; ref_id: string };

export type LeadListItem = {
  id: number;
  ref_id: string | null;
  name: string;
  mobile: string;
  status: LeadStatus;
  source: LeadSource;
  assigned_to: StaffRef | null;
  city: string;
  state: string;
  pincode: string;
  items_count: number;
  items_preview: string;
  estimated_value: string;
  preferred_date: string | null;
  preferred_time_slot: string;
  next_follow_up_at: string | null;
  follow_up_state: FollowUpState;
  last_activity_at: string | null;
  last_note: string;
  customer_id: number | null;
  booking: LeadBookingRef | null;
  lost_reason: LostReason | "";
  created_by: StaffRef | null;
  created_at: string;
  /** list rows: whether the caller sees this lead's full mobile (Admin or the lead's creator) */
  permissions?: { can_view_mobile?: boolean };
};

export type LeadItem = {
  id: number;
  product_type: ProductType;
  product_id: number | null;
  name: string;
  price: string | null;
  offer_price: string | null;
  available: boolean;
};

export type LeadPermissions = {
  can_edit: boolean;
  can_assign: boolean;
  can_delete: boolean;
  can_convert: boolean;
  /** full mobile / alt_mobile visible (Admin or the lead's creator); otherwise they come masked */
  can_view_mobile?: boolean;
  /** mobile / alt_mobile may be changed (Admin or the lead's creator) */
  can_edit_mobile?: boolean;
};

export type LeadDetail = Omit<LeadListItem, "permissions"> & {
  alt_mobile: string;
  email: string | null;
  gender: string;
  age: number | null;
  address_line: string;
  location: number | null;
  remarks: string;
  lost_note: string;
  lost_at: string | null;
  converted_at: string | null;
  converted_by: StaffRef | null;
  enquiry_id: number | null;
  customer: { id: number; name: string; mobile: string } | null;
  items: LeadItem[];
  permissions: LeadPermissions;
  updated_at: string;
};

export type LeadActivity = {
  id: number;
  kind: ActivityKind;
  call_outcome: CallOutcome | "";
  notes: string;
  from_status: LeadStatus | "";
  to_status: LeadStatus | "";
  follow_up_at: string | null;
  meta: Record<string, unknown>;
  user_str: string | null;
  user_role: string | null;
  created_at: string;
};

/** Assignee as sent in duplicate payloads: name + role only (never an id or mobile). */
export type AssigneeRef = { name: string; role: string | null };

/**
 * The other open lead behind a duplicate block (409 / check-mobile `open_lead`).
 * `can_view: true` → id, ref_id, status and assignee; `can_view: false` → assignee only.
 * The customer's name / number are never part of it.
 */
export type DuplicateExisting = {
  can_view: boolean;
  id?: number | null;
  ref_id?: string | null;
  status?: LeadStatus | null;
  assignee?: AssigneeRef | null;
  /** older payload key for the assignee; read only as a fallback */
  assigned_to?: AssigneeRef | null;
};

export type DuplicateError = {
  code: "duplicate_lead" | "duplicate_open_lead" | "enquiry_already_converted";
  detail: string;
  existing: DuplicateExisting;
};

/** A closed lead for the same number that the caller can see (information only). */
export type PreviousLead = {
  id: number;
  ref_id: string | null;
  status: LeadStatus;
  assignee?: AssigneeRef | null;
  assigned_to?: AssigneeRef | null;
};

/** Assignee of a duplicate / previous lead, whichever key the API used. */
export const assigneeOf = (x?: { assignee?: AssigneeRef | null; assigned_to?: AssigneeRef | null } | null): AssigneeRef | null =>
  x?.assignee ?? x?.assigned_to ?? null;

export type LeadSummary = Record<
  "open" | "follow_ups" | "overdue" | "due_today" | "upcoming" | "no_follow_up" | "converted" | "lost" | "all",
  number
>;

export type CheckMobileResponse = {
  mobile: string;
  valid: boolean;
  open_lead: DuplicateExisting | null;
  customer: { id: number; name: string; bookings_count: number } | null;
  /** closed leads for this number the caller can see, newest first, at most 5 */
  previous_leads?: PreviousLead[];
  /** total of those (visible only) */
  previous_leads_count?: number;
};

export type AssignableStaff = { id: number; name: string; role: string | null; mobile: string };

export type PrepareConversionResponse = {
  customer: {
    id: number;
    first_name: string;
    last_name: string;
    mobile: string;
    email: string | null;
    gender: string;
    age: number | null;
  };
  patient: { id: number; first_name: string; last_name: string; gender: string; age: number | null };
  created_customer: boolean;
  lead: LeadDetail;
};

export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] };

/** Pull the 409 duplicate payload out of an axios error, if that's what it is. */
export function duplicateFromError(err: any): DuplicateError | null {
  const data = err?.response?.data;
  if (err?.response?.status === 409 && data && typeof data === "object" && data.existing && typeof data.existing === "object") {
    return data as DuplicateError;
  }
  return null;
}

/** DRF field errors → { field: "msg" } (first message per field). */
export function fieldErrorsFrom(err: any): Record<string, string> {
  const data = err?.response?.data;
  const out: Record<string, string> = {};
  if (err?.response?.status !== 400 || !data || typeof data !== "object") return out;
  for (const [k, v] of Object.entries(data)) {
    if (k === "code" || k === "detail") continue;
    if (Array.isArray(v) && v.length) out[k] = String(v[0]);
    else if (typeof v === "string") out[k] = v;
  }
  return out;
}

export const errorMessage = (err: any, fallback = "Something went wrong") =>
  String(err?.response?.data?.detail || err?.serverMessage || fallback);

/* ===================== COLOURS (literal classes) ===================== */
export const STATUS_PILL: Record<LeadStatus, string> = {
  new: "bg-blue-100 text-blue-700 border-blue-200",
  contacted: "bg-indigo-100 text-indigo-700 border-indigo-200",
  interested: "bg-violet-100 text-violet-700 border-violet-200",
  converted: "bg-green-100 text-green-700 border-green-200",
  lost: "bg-gray-100 text-gray-700 border-gray-200",
};

export const STATUS_ACCENT: Record<LeadStatus, string> = {
  new: "border-l-blue-400",
  contacted: "border-l-indigo-400",
  interested: "border-l-violet-400",
  converted: "border-l-green-500",
  lost: "border-l-gray-300",
};

export const STATUS_HOVER: Record<LeadStatus, { row: string; cell: string }> = {
  new: { row: "hover:bg-blue-50", cell: "group-hover:bg-blue-50" },
  contacted: { row: "hover:bg-indigo-50", cell: "group-hover:bg-indigo-50" },
  interested: { row: "hover:bg-violet-50", cell: "group-hover:bg-violet-50" },
  converted: { row: "hover:bg-green-50", cell: "group-hover:bg-green-50" },
  lost: { row: "hover:bg-gray-50", cell: "group-hover:bg-gray-50" },
};

export const FOLLOW_UP_TEXT: Record<FollowUpState, string> = {
  overdue: "text-red-600",
  due_today: "text-amber-600",
  upcoming: "text-gray-600",
  none: "text-gray-400",
};

export const FOLLOW_UP_CHIP: Record<FollowUpState, string> = {
  overdue: "bg-red-50 text-red-700 border-red-200",
  due_today: "bg-amber-50 text-amber-700 border-amber-200",
  upcoming: "bg-gray-50 text-gray-700 border-gray-200",
  none: "bg-gray-50 text-gray-500 border-gray-200",
};

export function rowAccentFor(row: Pick<LeadListItem, "status" | "follow_up_state">): string | null {
  if (row.follow_up_state === "overdue") return "border-l-red-500";
  if (row.follow_up_state === "due_today") return "border-l-amber-400";
  return STATUS_ACCENT[row.status] || null;
}

export function rowHoverFor(row: Pick<LeadListItem, "status" | "follow_up_state">): { row: string; cell: string } | null {
  if (row.follow_up_state === "overdue") return { row: "hover:bg-red-50", cell: "group-hover:bg-red-50" };
  if (row.follow_up_state === "due_today") return { row: "hover:bg-amber-50", cell: "group-hover:bg-amber-50" };
  return STATUS_HOVER[row.status] || null;
}

/* ===================== FORMATTING ===================== */
const timeFmt = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();

/** Short "2h" / "3d" / "15m" distance between now and `d`. */
export function shortDistance(d: Date, now = new Date()): string {
  const mins = Math.max(0, Math.round(Math.abs(now.getTime() - d.getTime()) / 60000));
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/** "Overdue · 2h", "Today 4:30 PM", "Tue 10 Dec, 11:00 AM", "—". */
export function formatFollowUp(iso: string | null | undefined, state: FollowUpState): string {
  if (!iso || state === "none") return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (state === "overdue") return `Overdue · ${shortDistance(d)}`;
  if (state === "due_today") return `Today ${timeFmt(d)}`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${date}, ${timeFmt(d)}`;
}

/** "5m ago", "2h ago", "3d ago" */
export function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${shortDistance(d)} ago`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export const formatAmount = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const titleCase = (v?: string | null) => (v || "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** "9876543210" → "98765 43210" */
export const prettyMobile = (m?: string | null) => (m && /^\d{10}$/.test(m) ? `${m.slice(0, 5)} ${m.slice(5)}` : m || "");

/** True for a server-masked number such as "800xxxx271" — never dial or save one. */
export const isMaskedMobile = (m?: string | null) => !!m && /x/i.test(m);

/* ===================== MOBILE (§3.6) ===================== */
/** Normalized 10-digit Indian mobile, or null when invalid. */
export function normalizeMobile(raw?: string | null): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/* ===================== DATES (local time = IST for CRM users) ===================== */
const pad = (n: number) => String(n).padStart(2, "0");

/** Value for <input type="date"> */
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Value for <input type="datetime-local"> */
export const toDateTimeInput = (d: Date) => `${toDateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const todayInput = () => toDateInput(new Date());

/** datetime-local value → ISO UTC string for the API (null when empty/invalid). */
export function localInputToIso(v?: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Follow-up may not be in a past day (§3.3). */
export function followUpError(v?: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "Enter a valid date and time.";
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (d < startOfToday) return "Follow-up can't be in a past day.";
  const max = new Date();
  max.setDate(max.getDate() + 365);
  if (d > max) return "Follow-up can be at most a year ahead.";
  return null;
}

/** Quick follow-up presets shown as chips. "Today 6 PM" hides after 5:30 PM. */
export function followUpPresets(now = new Date()): { key: string; label: string; value: string }[] {
  const out: { key: string; label: string; value: string }[] = [];
  const inHour = new Date(now.getTime() + 60 * 60 * 1000);
  inHour.setSeconds(0, 0);
  out.push({ key: "1h", label: "In 1 hour", value: toDateTimeInput(inHour) });
  const cutoff = new Date(now);
  cutoff.setHours(17, 30, 0, 0);
  if (now < cutoff) {
    const six = new Date(now);
    six.setHours(18, 0, 0, 0);
    out.push({ key: "6pm", label: "Today 6 PM", value: toDateTimeInput(six) });
  }
  const tmr = new Date(now);
  tmr.setDate(tmr.getDate() + 1);
  tmr.setHours(10, 0, 0, 0);
  out.push({ key: "tmr", label: "Tomorrow 10 AM", value: toDateTimeInput(tmr) });
  return out;
}

/* ===================== PICKED PRODUCTS (form) ===================== */
export type PickedProduct = {
  product_type: ProductType;
  product_id: number;
  name: string;
  price: string | number | null;
  offer_price: string | number | null;
  /** false when the product no longer exists (edit mode only) */
  available?: boolean;
};

export const productKey = (p: { product_type: string; product_id: number | null }) => `${p.product_type}-${p.product_id}`;

/** Σ (offer_price if set else price) — same rule as the backend estimated_value. */
export const estimateValue = (items: PickedProduct[]) =>
  items.reduce((s, i) => s + Number(i.offer_price ?? i.price ?? 0), 0);

/** Shared input class for lead forms. */
export const INPUT_CLS =
  "w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm focus:border-[#635bff] focus:outline-none focus:ring-1 focus:ring-[#635bff] disabled:bg-gray-50 disabled:text-gray-500";
export const LABEL_CLS = "mb-1 block text-sm font-medium text-gray-700";
