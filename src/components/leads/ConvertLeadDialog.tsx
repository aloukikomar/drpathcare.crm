import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { customerApi } from "../../api/axios";
import {
  GENDER_OPTIONS,
  INPUT_CLS,
  LABEL_CLS,
  errorMessage,
  fieldErrorsFrom,
  isMaskedMobile,
  normalizeMobile,
  prettyMobile,
  type CheckMobileResponse,
  type LeadDetail,
  type PrepareConversionResponse,
} from "../../utils/leads";
import LeadDialog, { BTN_PRIMARY, BTN_SECONDARY } from "./LeadDialog";

/**
 * Convert → confirm/collect customer details → POST prepare-conversion →
 * open the booking-create page pre-filled (?customer=&lead=&patient=).
 */
export default function ConvertLeadDialog(props: {
  open: boolean;
  leadId: number | null;
  /** Pass the detail when already loaded (detail drawer); otherwise it's fetched. */
  lead?: LeadDetail | null;
  onClose: () => void;
}) {
  if (!props.open || props.leadId == null) return null;
  return <ConvertForm key={props.leadId} leadId={props.leadId} initial={props.lead ?? null} onClose={props.onClose} />;
}

function ConvertForm({ leadId, initial, onClose }: { leadId: number; initial: LeadDetail | null; onClose: () => void }) {
  const navigate = useNavigate();
  const [lead, setLead] = useState<LeadDetail | null>(initial && initial.id === leadId ? initial : null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState({ first_name: "", last_name: "", gender: "", age: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (lead) return;
    let cancelled = false;
    customerApi
      .get<LeadDetail>(`/leads/${leadId}/`)
      .then((res) => {
        if (!cancelled) setLead(res);
      })
      .catch((err: any) => {
        if (!cancelled) setLoadError(errorMessage(err, "Couldn't load the lead"));
      });
    return () => {
      cancelled = true;
    };
  }, [lead, leadId]);

  // split the lead name into first / last once loaded
  useEffect(() => {
    if (!lead) return;
    const words = (lead.name || "").trim().split(/\s+/);
    setForm({
      first_name: words[0] || "",
      last_name: words.slice(1).join(" "),
      gender: lead.gender || "",
      age: lead.age != null ? String(lead.age) : "",
      email: lead.email || "",
    });
  }, [lead]);

  // No customer linked yet: the number (or the alt number) may still belong to one.
  // Look it up first so we don't ask for new-customer details the server would ignore.
  // Masked numbers (non-creators) can't be looked up; prepare-conversion still finds the
  // customer server-side, and we say so after the fact.
  const [found, setFound] = useState<{ id: number; name: string } | null>(null);
  const [lookupDone, setLookupDone] = useState(false);
  useEffect(() => {
    if (!lead) return;
    if (lead.customer) {
      setLookupDone(true);
      return;
    }
    const nums = [lead.mobile, lead.alt_mobile]
      .filter((m) => m && !isMaskedMobile(m))
      .map((m) => normalizeMobile(m))
      .filter((m, i, a): m is string => !!m && a.indexOf(m) === i);
    if (!nums.length) {
      setLookupDone(true);
      return;
    }
    let cancelled = false;
    customerApi
      .get<CheckMobileResponse>("/leads/check-mobile/", {
        params: { mobile: nums[0], ...(nums[1] ? { alt: nums[1] } : {}), exclude: lead.id },
      })
      .catch(() => null)
      .then((res) => {
        if (cancelled) return;
        const c = res?.customer;
        setFound(c ? { id: c.id, name: c.name } : null);
        setLookupDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [lead]);

  const existingCustomer = lead?.customer ? { id: lead.customer.id, name: lead.customer.name, mobile: lead.customer.mobile } : found;
  const needsCustomer = !!lead && lookupDone && !existingCustomer;

  const submit = async () => {
    if (!lead) return;
    setError(null);
    let body: Record<string, any> = {};
    if (needsCustomer) {
      if (!form.first_name.trim()) {
        setError("First name is required.");
        return;
      }
      if (form.age !== "") {
        const a = Number(form.age);
        if (!Number.isInteger(a) || a < 0 || a > 120) {
          setError("Age must be between 0 and 120.");
          return;
        }
      }
      // all optional server-side: send only what's filled
      body = Object.fromEntries(
        Object.entries({
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          email: form.email.trim(),
          gender: form.gender,
          age: form.age === "" ? "" : Number(form.age),
        }).filter(([, v]) => v !== ""),
      );
    }
    setBusy(true);
    try {
      const res = await customerApi.post<PrepareConversionResponse>(`/leads/${lead.id}/prepare-conversion/`, body);
      if (!res.created_customer && needsCustomer) {
        // the server matched an existing customer (e.g. by the alt number); nothing new was created
        const name = [res.customer.first_name, res.customer.last_name].filter(Boolean).join(" ").trim();
        toast.info(`Existing customer: ${name || `#${res.customer.id}`}`);
      }
      const qs = new URLSearchParams({
        customer: String(res.customer.id),
        lead: String(lead.id),
        patient: String(res.patient.id),
      });
      navigate(`/bookings/create?${qs.toString()}`);
    } catch (err: any) {
      const fe = fieldErrorsFrom(err);
      setError(Object.values(fe)[0] || errorMessage(err, "Couldn't prepare the conversion"));
      setBusy(false);
    }
  };

  const setF = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <LeadDialog
      open
      busy={busy}
      title="Convert to booking"
      subtitle={lead ? `${lead.ref_id || ""} · ${lead.name} · ${prettyMobile(lead.mobile)}` : undefined}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={submit} disabled={busy || !lead || !lookupDone}>
            {busy ? "Preparing…" : "Continue"}
          </button>
        </>
      }
    >
      {!lead || !lookupDone ? (
        <p className={`py-4 text-center text-sm ${loadError ? "text-red-600" : "text-gray-500"}`}>{loadError || "Loading…"}</p>
      ) : !needsCustomer ? (
        <div className="space-y-2 text-sm text-gray-700">
          <p className="break-words">
            Existing customer:{" "}
            <span className="font-semibold text-gray-900">{existingCustomer?.name || `#${existingCustomer?.id}`}</span>
            {lead.customer?.mobile ? ` (${prettyMobile(lead.customer.mobile)})` : ""}
          </p>
          <p>The booking will be created for this customer; no new customer account is made.</p>
          <p className="text-xs text-gray-500">
            You'll pick the address, patients and slot on the booking page; the lead's interests and preferred slot are
            pre-filled.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            No customer account found for this number yet. Confirm the details — a customer will be created if none exists.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLS} htmlFor="cv-first">
                First name <span className="text-red-500">*</span>
              </label>
              <input id="cv-first" className={INPUT_CLS} value={form.first_name} onChange={(e) => setF("first_name", e.target.value)} />
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="cv-last">
                Last name
              </label>
              <input id="cv-last" className={INPUT_CLS} value={form.last_name} onChange={(e) => setF("last_name", e.target.value)} />
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="cv-gender">
                Gender
              </label>
              <select id="cv-gender" className={INPUT_CLS} value={form.gender} onChange={(e) => setF("gender", e.target.value)}>
                <option value="">—</option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="cv-age">
                Age
              </label>
              <input
                id="cv-age"
                type="number"
                inputMode="numeric"
                min={0}
                max={120}
                className={INPUT_CLS}
                value={form.age}
                onChange={(e) => setF("age", e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLS} htmlFor="cv-email">
              Email (optional)
            </label>
            <input id="cv-email" type="email" className={INPUT_CLS} value={form.email} onChange={(e) => setF("email", e.target.value)} />
          </div>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </LeadDialog>
  );
}
