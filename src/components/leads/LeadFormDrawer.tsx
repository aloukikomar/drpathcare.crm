import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "react-toastify";
import { ChevronDown, Info, UserCheck, X } from "lucide-react";
import { customerApi } from "../../api/axios";
import { isSlotStarted } from "../../utils/timeSlots";
import { useTimeSlots } from "../../hooks/useTimeSlots";
import {
  GENDER_OPTIONS,
  INPUT_CLS,
  LABEL_CLS,
  SOURCE_CHOICES,
  canAssignLeads,
  duplicateFromError,
  errorMessage,
  fieldErrorsFrom,
  followUpError,
  getStoredUser,
  isMaskedMobile,
  localInputToIso,
  normalizeMobile,
  productKey,
  roleNameOf,
  todayInput,
  assigneeOf,
  statusLabel,
  type CheckMobileResponse,
  type DuplicateExisting,
  type LeadDetail,
  type LeadSource,
  type PickedProduct,
  type StaffRef,
} from "../../utils/leads";
import ProductPicker from "./ProductPicker";
import FollowUpPicker from "./FollowUpPicker";
import AssignLeadSelect from "./AssignLeadSelect";
import DuplicateLeadBanner from "./DuplicateLeadBanner";
import { BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";

type Props = {
  open: boolean;
  /** null = create */
  lead: LeadDetail | null;
  onClose: () => void;
  onSaved: (lead: LeadDetail) => void;
  /** Open another lead (duplicate banner). */
  onOpenLead: (id: number) => void;
};

/**
 * Create / edit lead drawer. Right drawer, full width on phones, sticky
 * header + footer, single column (pairs collapse on phones).
 */
export default function LeadFormDrawer(props: Props) {
  if (!props.open) return null;
  // keyed so state resets per lead / per open
  return <LeadForm key={props.lead?.id ?? "new"} {...props} />;
}

type FormState = {
  mobile: string;
  name: string;
  source: LeadSource | "";
  items: PickedProduct[];
  next_follow_up_at: string;
  preferred_date: string;
  preferred_time_slot: string;
  pincode: string;
  city: string;
  state: string;
  address_line: string;
  alt_mobile: string;
  email: string;
  gender: string;
  age: string;
  remarks: string;
};

const fromLead = (lead: LeadDetail | null): FormState => ({
  mobile: lead?.mobile ?? "",
  name: lead?.name ?? "",
  source: lead?.source ?? "inbound_call",
  items: (lead?.items ?? [])
    .filter((i) => i.product_id != null)
    .map((i) => ({
      product_type: i.product_type,
      product_id: i.product_id as number,
      name: i.name,
      price: i.price,
      offer_price: i.offer_price,
      available: i.available,
    })),
  next_follow_up_at: "",
  preferred_date: lead?.preferred_date ?? "",
  preferred_time_slot: lead?.preferred_time_slot ?? "",
  pincode: lead?.pincode ?? "",
  city: lead?.city ?? "",
  state: lead?.state ?? "",
  address_line: lead?.address_line ?? "",
  alt_mobile: lead?.alt_mobile ?? "",
  email: lead?.email ?? "",
  gender: lead?.gender ?? "",
  age: lead?.age != null ? String(lead.age) : "",
  remarks: lead?.remarks ?? "",
});

/**
 * Debounced GET /leads/check-mobile/ (null mobile → no check). `alt` is matched too:
 * the server compares both numbers with both numbers of every other lead.
 */
function useCheckMobile(mobile: string | null, alt: string | null, excludeId: number | null): CheckMobileResponse | null {
  const [res, setRes] = useState<CheckMobileResponse | null>(null);
  useEffect(() => {
    setRes(null);
    if (!mobile) return;
    let cancelled = false;
    const t = setTimeout(() => {
      customerApi
        .get<CheckMobileResponse>("/leads/check-mobile/", {
          params: { mobile, ...(alt ? { alt } : {}), ...(excludeId != null ? { exclude: excludeId } : {}) },
        })
        .then((r) => {
          if (!cancelled) setRes(r && r.valid ? r : null);
        })
        .catch(() => {
          if (!cancelled) setRes(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [mobile, alt, excludeId]);
  return res;
}

const FOLLOW_UP_REQUIRED = "Set a follow-up date and time.";

function Field({
  label,
  required,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div>
      <label className={LABEL_CLS} htmlFor={htmlFor}>
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {children}
      {hint && !error && <div className="mt-1 text-xs text-gray-500">{hint}</div>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function LeadForm({ lead, onClose, onSaved, onOpenLead }: Props) {
  const isEdit = !!lead;
  // Editing: only an Admin or the lead's creator may change mobile / alt_mobile. For everyone
  // else they come masked, are read-only, and are never sent in the PATCH body.
  const mobileLocked = isEdit && !lead?.permissions?.can_edit_mobile;
  const MOBILE_LOCKED_HINT = "Only an Admin or the lead's creator can change this number";
  const me = getStoredUser();
  const isAgent = roleNameOf(me) === "Agent";
  const canPickOwner = !isAgent && canAssignLeads(me);

  const initial = useMemo(() => fromLead(lead), [lead]);
  const [form, setForm] = useState<FormState>(initial);
  const { slots: timeSlots } = useTimeSlots();
  const [owner, setOwner] = useState<StaffRef | null>(
    me?.id ? { id: Number(me.id), name: String(me.name || "Me"), role: roleNameOf(me) || null } : null,
  );
  const [moreOpen, setMoreOpen] = useState(
    !!(initial.alt_mobile || initial.email || initial.gender || initial.age || initial.remarks),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicate, setDuplicate] = useState<DuplicateExisting | null>(null);
  const [pinHint, setPinHint] = useState<string | null>(null);
  const mobileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => {
      if (!e[k as string]) return e;
      const n = { ...e };
      delete n[k as string];
      return n;
    });
  };

  useEffect(() => {
    if (!mobileLocked) mobileRef.current?.focus();
  }, [mobileLocked]);

  // ---- live duplicate / customer check (debounced), for the mobile and the alt mobile ----
  // no duplicate check for a read-only (possibly masked) number
  const normalized = mobileLocked ? null : normalizeMobile(form.mobile);
  const altNormalizedRaw = mobileLocked ? null : normalizeMobile(form.alt_mobile);
  const altNormalized = altNormalizedRaw && altNormalizedRaw !== normalized ? altNormalizedRaw : null;
  // with an alt number: one check for both numbers, plus the mobile alone so the
  // banner can say when only the alt number matched
  const check = useCheckMobile(normalized, altNormalized, lead?.id ?? null);
  const mobileOnly = useCheckMobile(altNormalized ? normalized : null, null, lead?.id ?? null);
  useEffect(() => {
    // a 409 from the last save no longer applies once a number changes
    setDuplicate(null);
  }, [normalized, altNormalized]);

  // Editing without touching the numbers: the server doesn't re-check duplicates, so don't block Save.
  const numbersChanged =
    !isEdit ||
    normalized !== normalizeMobile(lead?.mobile) ||
    (altNormalizedRaw ?? "") !== (normalizeMobile(lead?.alt_mobile) ?? "");
  const openDuplicate = duplicate || (numbersChanged ? check?.open_lead : null) || null;
  const duplicateOnAlt = !duplicate && !!check?.open_lead && !!altNormalized && !!mobileOnly && !mobileOnly.open_lead;
  const knownCustomer = check?.customer || null;
  const previousList = check?.previous_leads ?? [];
  const previousCount = Math.max(Number(check?.previous_leads_count ?? 0), previousList.length);

  // ---- pincode → city / state ----
  useEffect(() => {
    const pin = form.pincode.trim();
    // edit mode: don't re-resolve the saved pincode (avoids spurious city/state changes)
    if (!/^\d{6}$/.test(pin) || pin === initial.pincode) {
      setPinHint(null);
      return;
    }
    let cancelled = false;
    customerApi
      .get("/crm/location/", { params: { search: pin } })
      .then((res: any) => {
        if (cancelled) return;
        const list: any[] = res?.results ?? res?.data ?? (Array.isArray(res) ? res : []);
        const match = list.find((l) => String(l.pincode) === pin);
        if (match) {
          setForm((f) => ({ ...f, city: String(match.city || ""), state: String(match.state || "") }));
          setPinHint("City and state filled from pincode");
        } else {
          setPinHint("Pincode not in our service list — enter city/state manually");
        }
      })
      .catch(() => {
        if (!cancelled) setPinHint(null);
      });
    return () => {
      cancelled = true;
    };
  }, [form.pincode, initial.pincode]);

  // ---- validation (mirrors the server) ----
  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!mobileLocked && !normalizeMobile(form.mobile)) e.mobile = "Enter a valid 10-digit Indian mobile number.";
    if (form.name.trim().length < 2) e.name = "Enter at least 2 characters.";
    if (form.pincode && !/^\d{6}$/.test(form.pincode.trim())) e.pincode = "Pincode must be 6 digits.";
    if (form.age !== "") {
      const a = Number(form.age);
      if (!Number.isInteger(a) || a < 0 || a > 120) e.age = "Age must be between 0 and 120.";
    }
    if (!mobileLocked && form.alt_mobile && form.alt_mobile.replace(/\D/g, "").length > 15) e.alt_mobile = "At most 15 digits.";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Enter a valid email.";
    if (form.preferred_date && form.preferred_date < todayInput()) e.preferred_date = "Preferred date can't be in the past.";
    if (!isEdit) {
      // every new lead needs a follow-up (user rule; the API requires it too)
      const fu = form.next_follow_up_at ? followUpError(form.next_follow_up_at) : FOLLOW_UP_REQUIRED;
      if (fu) e.next_follow_up_at = fu;
    }
    if (!isEdit && canPickOwner && !owner) e.assigned_to = "Select an owner.";
    return e;
  };

  // ---- payloads ----
  const fullPayload = () => ({
    name: form.name.trim(),
    mobile: form.mobile.trim(),
    alt_mobile: form.alt_mobile.replace(/\D/g, ""),
    email: form.email.trim() || null,
    gender: form.gender,
    age: form.age === "" ? null : Number(form.age),
    source: form.source || "other",
    pincode: form.pincode.trim(),
    city: form.city.trim(),
    state: form.state.trim(),
    address_line: form.address_line.trim(),
    preferred_date: form.preferred_date || null,
    preferred_time_slot: form.preferred_time_slot,
    remarks: form.remarks.trim(),
    items: form.items.map((i) => ({ product_type: i.product_type, product_id: i.product_id })),
  });

  const changedPayload = () => {
    const full = fullPayload() as Record<string, any>;
    const base = { ...fromLead(lead), source: lead?.source ?? "" } as FormState;
    const baseFull: Record<string, any> = {
      name: base.name,
      mobile: base.mobile,
      alt_mobile: base.alt_mobile,
      email: base.email || null,
      gender: base.gender,
      age: base.age === "" ? null : Number(base.age),
      source: base.source || "other",
      pincode: base.pincode,
      city: base.city,
      state: base.state,
      address_line: base.address_line,
      preferred_date: base.preferred_date || null,
      preferred_time_slot: base.preferred_time_slot,
      remarks: base.remarks,
    };
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(baseFull)) {
      if ((k === "mobile" || k === "alt_mobile") && (mobileLocked || isMaskedMobile(full[k]))) continue;
      if (k === "mobile") {
        if (normalizeMobile(full.mobile) !== normalizeMobile(v)) out.mobile = full.mobile;
      } else if (full[k] !== v) out[k] = full[k];
    }
    const a = form.items.map(productKey).sort().join(",");
    const b = base.items.map(productKey).sort().join(",");
    if (a !== b) out.items = full.items;
    return out;
  };

  const handleSave = async () => {
    setGeneralError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      if (e.alt_mobile || e.email || e.age) setMoreOpen(true);
      return;
    }
    setSaving(true);
    try {
      let res: LeadDetail;
      if (isEdit && lead) {
        const body = changedPayload();
        if (Object.keys(body).length === 0) {
          toast.info("No changes to save");
          setSaving(false);
          onClose();
          return;
        }
        res = await customerApi.patch<LeadDetail>(`/leads/${lead.id}/`, body);
        toast.success("Lead updated");
      } else {
        const body: Record<string, any> = { ...fullPayload() };
        const fu = localInputToIso(form.next_follow_up_at);
        if (fu) body.next_follow_up_at = fu;
        if (canPickOwner && owner) body.assigned_to = owner.id;
        res = await customerApi.post<LeadDetail>("/leads/", body);
        toast.success(`Lead ${res?.ref_id || ""} created`);
      }
      onSaved(res);
    } catch (err: any) {
      const dup = duplicateFromError(err);
      if (dup) {
        setDuplicate(dup.existing);
      } else {
        const fe = fieldErrorsFrom(err);
        if (Object.keys(fe).length) {
          setErrors(fe);
          if (fe.alt_mobile || fe.email || fe.age || fe.gender || fe.remarks) setMoreOpen(true);
          const known = ["mobile", "name", "source", "items", "next_follow_up_at", "preferred_date", "preferred_time_slot",
            "pincode", "city", "state", "address_line", "alt_mobile", "email", "gender", "age", "remarks", "assigned_to"];
          const unknown = Object.entries(fe).filter(([k]) => !known.includes(k));
          if (unknown.length) setGeneralError(unknown.map(([k, v]) => `${k}: ${v}`).join(" · "));
        } else {
          setGeneralError(errorMessage(err, "Couldn't save the lead"));
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const title = isEdit ? `Edit ${lead?.ref_id || "lead"}` : "New lead";

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-black/40" onClick={() => !saving && onClose()} />
      <aside className="fixed right-0 top-0 z-[72] flex h-full w-full flex-col bg-white shadow-xl sm:max-w-lg">
        {/* HEADER */}
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <h2 className="truncate text-lg font-semibold text-gray-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded hover:bg-gray-100"
          >
            <X className="h-5 w-5 text-gray-600" />
          </button>
        </div>

        {/* BODY */}
        <form
          id="lead-form"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          {/* 1. Mobile */}
          <Field label="Mobile" required={!mobileLocked} error={errors.mobile} htmlFor="lead-mobile" hint={mobileLocked ? MOBILE_LOCKED_HINT : undefined}>
            <input
              id="lead-mobile"
              ref={mobileRef}
              readOnly={mobileLocked}
              disabled={mobileLocked}
              inputMode="numeric"
              autoComplete="off"
              placeholder="10-digit mobile"
              className={`${INPUT_CLS} tabular-nums ${errors.mobile ? "border-red-400" : ""}`}
              value={form.mobile}
              onChange={(e) => set("mobile", e.target.value)}
            />
          </Field>
          {openDuplicate && (
            <DuplicateLeadBanner
              existing={openDuplicate}
              matchedOnAlt={duplicateOnAlt}
              onOpen={(id) => {
                onClose();
                onOpenLead(id);
              }}
            />
          )}
          {(knownCustomer || previousCount > 0) && (
            <div className="-mt-2 space-y-1.5 text-xs">
              {knownCustomer && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 font-medium text-green-700">
                  <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="truncate">
                    Existing customer · {knownCustomer.bookings_count} booking{knownCustomer.bookings_count === 1 ? "" : "s"}
                  </span>
                </span>
              )}
              {previousCount > 0 && (
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-gray-500">
                  <span>
                    {previousCount} previous lead{previousCount === 1 ? "" : "s"}
                    {previousList.length > 0 ? ":" : ""}
                  </span>
                  {previousList.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLead(p.id);
                      }}
                      title={[statusLabel(p.status), assigneeOf(p)?.name].filter(Boolean).join(" · ")}
                      className="inline-flex h-7 items-center rounded-md border border-gray-200 bg-white px-2 text-gray-600 hover:bg-gray-50"
                    >
                      <span className="font-medium text-gray-700">{p.ref_id || `#${p.id}`}</span>
                      <span className="ml-1 text-gray-400">{statusLabel(p.status)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. Name */}
          <Field label="Name" required error={errors.name} htmlFor="lead-name">
            <input
              id="lead-name"
              className={`${INPUT_CLS} ${errors.name ? "border-red-400" : ""}`}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Full name"
              maxLength={120}
            />
          </Field>

          {/* 3. Source + 4. Owner */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Source" error={errors.source} htmlFor="lead-source">
              <select
                id="lead-source"
                className={INPUT_CLS}
                value={form.source}
                onChange={(e) => set("source", e.target.value as LeadSource)}
              >
                {SOURCE_CHOICES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            {!isEdit && (
              <Field label="Owner" error={errors.assigned_to}>
                {canPickOwner ? (
                  <AssignLeadSelect value={owner} onChange={setOwner} />
                ) : (
                  <div className="flex h-10 items-center gap-1.5 rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 text-sm text-gray-600">
                    <UserCheck className="h-4 w-4 text-gray-400" aria-hidden /> Assigned to you
                  </div>
                )}
              </Field>
            )}
          </div>

          {/* 5. Interested in */}
          <Field label="Interested in" error={errors.items}>
            <ProductPicker value={form.items} onChange={(v) => set("items", v)} />
          </Field>

          {/* 6. Next follow-up (create only) */}
          {!isEdit && (
            <Field label="Next follow-up" required error={null} htmlFor="lead-followup">
              <FollowUpPicker
                id="lead-followup"
                showClear={false}
                value={form.next_follow_up_at}
                onChange={(v) => set("next_follow_up_at", v)}
                error={errors.next_follow_up_at}
              />
            </Field>
          )}

          {/* 7. Preferred date + slot */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Preferred date" error={errors.preferred_date} htmlFor="lead-pdate">
              <input
                id="lead-pdate"
                type="date"
                min={todayInput()}
                className={`${INPUT_CLS} ${errors.preferred_date ? "border-red-400" : ""}`}
                value={form.preferred_date}
                onChange={(e) => set("preferred_date", e.target.value)}
              />
            </Field>
            <Field label="Preferred slot" error={errors.preferred_time_slot} htmlFor="lead-pslot">
              <select
                id="lead-pslot"
                className={INPUT_CLS}
                value={form.preferred_time_slot}
                onChange={(e) => set("preferred_time_slot", e.target.value)}
              >
                <option value="">Any time</option>
                {form.preferred_time_slot &&
                  !timeSlots.some((s) => s.label === form.preferred_time_slot) && (
                    <option value={form.preferred_time_slot}>{form.preferred_time_slot}</option>
                  )}
                {timeSlots.map((s) => {
                  const started = isSlotStarted(s.start_time, form.preferred_date);
                  return (
                    <option key={s.label} value={s.label} disabled={started}>
                      {s.label} {started ? "(Unavailable)" : ""}
                    </option>
                  );
                })}
              </select>
            </Field>
          </div>

          {/* 8. Location */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Pincode" error={errors.pincode} hint={pinHint} htmlFor="lead-pin">
              <input
                id="lead-pin"
                inputMode="numeric"
                maxLength={6}
                className={`${INPUT_CLS} tabular-nums ${errors.pincode ? "border-red-400" : ""}`}
                value={form.pincode}
                onChange={(e) => set("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </Field>
            <Field label="City" error={errors.city} htmlFor="lead-city">
              <input
                id="lead-city"
                className={INPUT_CLS}
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
                maxLength={100}
              />
            </Field>
            <Field label="State" error={errors.state} htmlFor="lead-state">
              <input
                id="lead-state"
                className={INPUT_CLS}
                value={form.state}
                onChange={(e) => set("state", e.target.value)}
                maxLength={100}
              />
            </Field>
          </div>
          <Field label="Address" error={errors.address_line} htmlFor="lead-addr">
            <input
              id="lead-addr"
              className={INPUT_CLS}
              value={form.address_line}
              onChange={(e) => set("address_line", e.target.value)}
              placeholder="House / street / area"
              maxLength={255}
            />
          </Field>

          {/* 9. More details */}
          <div className="rounded-md border border-gray-200">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="flex h-10 w-full items-center justify-between px-3 text-sm font-medium text-gray-700"
              aria-expanded={moreOpen}
            >
              More details
              <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
            </button>
            {moreOpen && (
              <div className="space-y-4 border-t px-3 py-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Alternate mobile" error={errors.alt_mobile} htmlFor="lead-alt" hint={mobileLocked ? MOBILE_LOCKED_HINT : undefined}>
                    <input
                      id="lead-alt"
                      readOnly={mobileLocked}
                      disabled={mobileLocked}
                      inputMode="numeric"
                      className={`${INPUT_CLS} tabular-nums`}
                      value={form.alt_mobile}
                      onChange={(e) => set("alt_mobile", e.target.value)}
                    />
                  </Field>
                  <Field label="Email" error={errors.email} htmlFor="lead-email">
                    <input
                      id="lead-email"
                      type="email"
                      className={INPUT_CLS}
                      value={form.email}
                      onChange={(e) => set("email", e.target.value)}
                    />
                  </Field>
                  <Field label="Gender" error={errors.gender} htmlFor="lead-gender">
                    <select
                      id="lead-gender"
                      className={INPUT_CLS}
                      value={form.gender}
                      onChange={(e) => set("gender", e.target.value)}
                    >
                      <option value="">—</option>
                      {GENDER_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Age" error={errors.age} htmlFor="lead-age">
                    <input
                      id="lead-age"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={120}
                      className={INPUT_CLS}
                      value={form.age}
                      onChange={(e) => set("age", e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Remarks" error={errors.remarks} htmlFor="lead-remarks">
                  <textarea
                    id="lead-remarks"
                    rows={3}
                    className={`${INPUT_CLS} h-auto py-2`}
                    value={form.remarks}
                    onChange={(e) => set("remarks", e.target.value)}
                  />
                </Field>
              </div>
            )}
          </div>

          {isEdit && (
            <p className="flex items-start gap-1.5 text-xs text-gray-500">
              <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              Owner, follow-up and status have their own actions in the lead view.
            </p>
          )}
          {generalError && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{generalError}</p>}
        </form>

        {/* FOOTER */}
        <div className="flex justify-end gap-2 border-t bg-white px-4 py-3">
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="submit"
            form="lead-form"
            className={BTN_PRIMARY}
            disabled={saving || !!openDuplicate}
            title={openDuplicate ? "This customer already has an open lead" : undefined}
          >
            {saving ? "Saving…" : isEdit ? "Save changes" : "Save lead"}
          </button>
        </div>
      </aside>
    </>
  );
}
