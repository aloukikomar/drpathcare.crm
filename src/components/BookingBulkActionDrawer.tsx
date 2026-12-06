import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, CheckCircle2, XCircle, ArrowRight, Search } from "lucide-react";
import { customerApi } from "../api/axios";

/* ----------------------------------
   Contract: POST /bookings/bulk-action/options/ and /bookings/bulk-action/
---------------------------------- */

export const BULK_MAX_IDS = 100;

type BulkActionValue = "update_status" | "update_agent" | "add_remark";

type ActionOption = { value: string; label: string; eligible_count: number | null };
type StatusOption = { value: string; label: string; eligible_count: number | null };

type OptionsData = {
  total: number;
  actions: ActionOption[];
  status_options: StatusOption[];
};

type ResultRow = {
  id: string;
  ref_id: string;
  customer: string;
  current: string;
  new: string;
  ok: boolean;
  reason: string | null;
  applied: boolean;
  error: string | null;
};

type BulkResponse = {
  action: string;
  preview: boolean;
  summary: {
    total: number;
    will_change: number;
    skipped: number;
    customers_notified: number;
    changed: number;
    failed: number;
  };
  results: ResultRow[];
};

type Agent = { id: number | string; name: string; role: string; mobile: string };

const DEFAULT_ACTION_LABELS: Record<BulkActionValue, string> = {
  update_status: "Update Status",
  update_agent: "Assign Agent",
  add_remark: "Add Remark",
};

const num = (x: unknown): number => {
  const n = typeof x === "number" ? x : parseFloat(String(x ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const optNum = (x: unknown): number | null =>
  x === null || x === undefined || x === "" ? null : num(x);

const str = (x: unknown): string => (x === null || x === undefined ? "" : String(x));

const parseOptions = (res: any): OptionsData => {
  const actions: ActionOption[] = (Array.isArray(res?.actions) ? res.actions : [])
    .filter((a: any) => a && a.value)
    .map((a: any) => ({
      value: String(a.value),
      label: str(a.label) || DEFAULT_ACTION_LABELS[a.value as BulkActionValue] || String(a.value),
      eligible_count: optNum(a.eligible_count),
    }));
  const status_options: StatusOption[] = (
    Array.isArray(res?.status_options) ? res.status_options : []
  )
    .filter((o: any) => o && o.value)
    .map((o: any) => ({
      value: String(o.value),
      label: str(o.label) || String(o.value),
      eligible_count: optNum(o.eligible_count),
    }));
  return { total: num(res?.total), actions, status_options };
};

const parseBulkResponse = (res: any): BulkResponse => {
  const s = res?.summary ?? {};
  const results: ResultRow[] = (Array.isArray(res?.results) ? res.results : []).map(
    (r: any, i: number) => ({
      id: str(r?.id) || String(i),
      ref_id: str(r?.ref_id) || "—",
      customer: str(r?.customer) || "—",
      current: str(r?.current),
      new: str(r?.new),
      ok: !!r?.ok,
      reason: r?.reason ? String(r.reason) : null,
      applied: !!r?.applied,
      error: r?.error ? String(r.error) : null,
    })
  );
  return {
    action: str(res?.action),
    preview: !!res?.preview,
    summary: {
      total: num(s.total),
      will_change: num(s.will_change),
      skipped: num(s.skipped),
      customers_notified: num(s.customers_notified),
      changed: num(s.changed),
      failed: num(s.failed),
    },
    results,
  };
};

const parseAgent = (u: any): Agent => {
  const name =
    [u?.first_name, u?.last_name].filter(Boolean).join(" ").trim() ||
    str(u?.name) ||
    str(u?.mobile) ||
    `User #${u?.id}`;
  const role =
    str(u?.role_name) ||
    str(u?.role?.name) ||
    (typeof u?.role === "string" ? u.role : "");
  return { id: u?.id, name, role, mobile: str(u?.mobile) };
};

const errMsg = (err: any, fallback: string) =>
  err?.response?.status === 403
    ? err?.serverMessage && err.serverMessage !== "Validation failed"
      ? err.serverMessage
      : "You don't have permission to perform this action."
    : err?.serverMessage || fallback;

/* ----------------------------------
   Component
---------------------------------- */

interface BookingBulkActionDrawerProps {
  open: boolean;
  onClose: () => void;
  bookingIds: string[];
  /** Called after a successful apply when the drawer closes (reload + clear selection). */
  onApplied?: () => void;
}

export default function BookingBulkActionDrawer(props: BookingBulkActionDrawerProps) {
  // mount the body only while open so every open starts from a clean state
  if (!props.open) return null;
  return <BulkDrawerBody {...props} />;
}

function BulkDrawerBody({ onClose, bookingIds, onApplied }: BookingBulkActionDrawerProps) {
  const tooMany = bookingIds.length > BULK_MAX_IDS;

  // options
  const [options, setOptions] = useState<OptionsData | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const [optionsReloadKey, setOptionsReloadKey] = useState(0);

  // form
  const [action, setAction] = useState<string>("");
  const [status, setStatus] = useState("");
  const [agent, setAgent] = useState<Agent | null>(null);
  const [remarks, setRemarks] = useState("");

  // agent search
  const [agentSearch, setAgentSearch] = useState("");
  const [agentResults, setAgentResults] = useState<Agent[]>([]);
  const [searchingAgent, setSearchingAgent] = useState(false);

  // preview / apply
  const [busy, setBusy] = useState<"" | "preview" | "apply">("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ key: string; data: BulkResponse } | null>(null);
  const [applied, setApplied] = useState<BulkResponse | null>(null);
  // an apply that errored may still have changed rows server-side → reload on close too
  const [applyAttempted, setApplyAttempted] = useState(false);

  const idsKey = bookingIds.join(",");

  /* ---------- load options ---------- */
  useEffect(() => {
    if (tooMany || bookingIds.length === 0) return;
    let cancelled = false;
    (async () => {
      setOptionsLoading(true);
      setOptionsError("");
      try {
        const res = await customerApi.post("/bookings/bulk-action/options/", {
          booking_ids: bookingIds,
        });
        if (cancelled) return;
        setOptions(parseOptions(res));
      } catch (err: any) {
        if (cancelled) return;
        console.error("Bulk options failed", err);
        setOptions(null);
        setOptionsError(errMsg(err, "Failed to load bulk actions."));
      } finally {
        if (!cancelled) setOptionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // bookingIds is represented by idsKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, tooMany, optionsReloadKey]);

  /* ---------- agent search (same source as BookingEditDrawer) ---------- */
  const agentReq = useRef(0);
  useEffect(() => {
    if (action !== "update_agent" || agent) return;
    const reqId = ++agentReq.current;
    const t = setTimeout(async () => {
      setSearchingAgent(true);
      try {
        const res = await customerApi.get("/crm/users/", {
          params: { search: agentSearch.trim(), staff: true, page_size: 20 },
        });
        if (reqId !== agentReq.current) return;
        const list = Array.isArray(res?.results) ? res.results : Array.isArray(res) ? res : [];
        setAgentResults(list.filter((u: any) => u && u.id !== undefined).map(parseAgent));
      } catch (e) {
        if (reqId !== agentReq.current) return;
        console.error("Agent search failed", e);
        setAgentResults([]);
      } finally {
        if (reqId === agentReq.current) setSearchingAgent(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [action, agent, agentSearch]);

  /* ---------- derived ---------- */
  const formKey = JSON.stringify({
    action,
    status: action === "update_status" ? status : null,
    agent: action === "update_agent" ? agent?.id ?? null : null,
    remarks: remarks.trim(),
  });
  const previewValid = !!preview && preview.key === formKey;

  const missing = useMemo(() => {
    if (!action) return "Select an action";
    if (action === "update_status" && !status) return "Select a status";
    if (action === "update_agent" && !agent) return "Select an agent";
    if (!remarks.trim()) return "Remarks are required";
    return "";
  }, [action, status, agent, remarks]);

  const canPreview = !tooMany && !busy && !applied && !!options && !missing;
  const canConfirm =
    canPreview && previewValid && (preview?.data.summary.will_change ?? 0) > 0;

  /* ---------- requests ---------- */
  const buildBody = (isPreview: boolean) => {
    const body: Record<string, any> = {
      booking_ids: bookingIds,
      action,
      remarks: remarks.trim(),
      preview: isPreview,
    };
    if (action === "update_status") body.status = status;
    if (action === "update_agent") body.agent_id = agent?.id;
    return body;
  };

  const runPreview = async () => {
    if (!canPreview) return;
    const key = formKey;
    setBusy("preview");
    setError("");
    try {
      const res = await customerApi.post("/bookings/bulk-action/", buildBody(true));
      setPreview({ key, data: parseBulkResponse(res) });
    } catch (err: any) {
      console.error("Bulk preview failed", err);
      setPreview(null);
      setError(errMsg(err, "Preview failed."));
    } finally {
      setBusy("");
    }
  };

  const runApply = async () => {
    if (!canConfirm) return;
    setBusy("apply");
    setApplyAttempted(true);
    setError("");
    try {
      const res = await customerApi.post("/bookings/bulk-action/", buildBody(false));
      setApplied(parseBulkResponse(res));
    } catch (err: any) {
      console.error("Bulk apply failed", err);
      setError(errMsg(err, "Bulk action failed."));
    } finally {
      setBusy("");
    }
  };

  const handleClose = () => {
    if (busy) return;
    if (applied || applyAttempted) onApplied?.();
    onClose();
  };

  // the preview stays visible but goes stale (formKey changes) on any field edit
  const clearError = () => setError("");

  /* ---------- UI pieces ---------- */
  const eligibilityText = (count: number | null) =>
    count === null
      ? null
      : `${count} of ${options?.total || bookingIds.length} eligible`;

  const summaryLine = (d: BulkResponse) => {
    const parts = [
      `${d.summary.will_change} will change`,
      `${d.summary.skipped} skipped`,
    ];
    if (d.summary.customers_notified > 0) {
      parts.push(
        `${d.summary.customers_notified} customer${d.summary.customers_notified === 1 ? "" : "s"} will be messaged`
      );
    }
    return parts.join(" · ");
  };

  const renderResultList = (data: BulkResponse, mode: "preview" | "applied") => (
    <div className="space-y-2">
      {data.results.length === 0 && (
        <div className="text-sm text-gray-500">No bookings returned.</div>
      )}
      {data.results.map((r) => {
        const success = mode === "preview" ? r.ok : r.applied;
        const note =
          mode === "preview"
            ? r.ok
              ? null
              : r.reason
            : r.applied
              ? null
              : r.error || r.reason || (r.ok ? "Not applied" : null);
        return (
          <div
            key={r.id}
            className={`border rounded-md p-3 text-sm ${
              success ? "border-green-200 bg-green-50/50" : "border-red-200 bg-red-50/50"
            }`}
          >
            <div className="flex items-start gap-2">
              {success ? (
                <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-gray-900 break-all">{r.ref_id}</span>
                  <span className="text-gray-600 truncate">{r.customer}</span>
                </div>
                {(r.current || r.new) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-gray-700">
                    <span className="break-words">{r.current || "—"}</span>
                    <ArrowRight className="w-3 h-3 text-gray-400 shrink-0" />
                    <span className="font-medium break-words">{r.new || "—"}</span>
                  </div>
                )}
                {note && <div className="mt-1 text-xs text-red-700 break-words">{note}</div>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  /* ---------- render ---------- */
  return (
    <>
      {/* BACKDROP */}
      <div className="fixed inset-0 bg-black/40 z-[60]" onClick={handleClose} />

      {/* DRAWER */}
      <aside
        className="fixed top-0 right-0 h-full z-[70] bg-white shadow-xl flex flex-col w-full sm:w-[420px] md:w-[520px]"
        role="dialog"
        aria-modal="true"
        aria-label="Bulk action"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between p-4 border-b">
          <div className="min-w-0">
            <div className="text-lg font-semibold">Bulk Action</div>
            <div className="text-sm text-gray-500">
              {bookingIds.length} booking{bookingIds.length === 1 ? "" : "s"} selected
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={!!busy}
            className="p-2 rounded hover:bg-gray-100 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        {/* CONTENT */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tooMany && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">
              Bulk actions support at most {BULK_MAX_IDS} bookings at a time. Select fewer bookings.
            </div>
          )}

          {/* APPLIED RESULTS */}
          {applied ? (
            <div className="space-y-3">
              <div className="rounded-md border bg-gray-50 p-3 text-sm">
                <div className="font-medium text-gray-900 mb-1">Done</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span className="text-green-700">{applied.summary.changed} changed</span>
                  <span className="text-gray-600">{applied.summary.skipped} skipped</span>
                  <span className={applied.summary.failed > 0 ? "text-red-700" : "text-gray-600"}>
                    {applied.summary.failed} failed
                  </span>
                </div>
              </div>
              {renderResultList(applied, "applied")}
            </div>
          ) : (
            !tooMany && (
              <>
                {/* ACTIONS */}
                <div>
                  <div className="block text-sm font-medium mb-2">Action</div>
                  {optionsLoading && (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-12 rounded-md bg-gray-100 animate-pulse" />
                      ))}
                    </div>
                  )}
                  {!optionsLoading && optionsError && (
                    <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3 flex flex-wrap items-center justify-between gap-2">
                      <span>{optionsError}</span>
                      <button
                        onClick={() => setOptionsReloadKey((k) => k + 1)}
                        className="px-3 py-1.5 border border-red-300 rounded text-xs bg-white"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {!optionsLoading && options && options.actions.length === 0 && (
                    <div className="text-sm text-gray-500">No bulk actions available.</div>
                  )}
                  {!optionsLoading && options && options.actions.length > 0 && (
                    <div className="space-y-2">
                      {options.actions.map((a) => {
                        const disabled = a.eligible_count === 0 || !!busy;
                        const checked = action === a.value;
                        return (
                          <label
                            key={a.value}
                            className={`flex items-center gap-3 border rounded-md px-3 py-3 text-sm ${
                              checked ? "border-[#635bff] bg-[#635bff]/5" : "border-gray-200"
                            } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-gray-50"}`}
                          >
                            <input
                              type="radio"
                              name="bulk-action"
                              className="w-4 h-4 accent-[#635bff]"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => {
                                setAction(a.value);
                                clearError();
                              }}
                            />
                            <span className="flex-1 font-medium text-gray-900">{a.label}</span>
                            {eligibilityText(a.eligible_count) && (
                              <span className="text-xs text-gray-500 text-right">
                                {eligibilityText(a.eligible_count)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* STATUS */}
                {action === "update_status" && options && (
                  <div>
                    <label className="block text-sm font-medium mb-1">New Status</label>
                    <select
                      value={status}
                      onChange={(e) => {
                        setStatus(e.target.value);
                        clearError();
                      }}
                      disabled={!!busy}
                      className="w-full border px-3 py-2 rounded"
                    >
                      <option value="" disabled>
                        Select status
                      </option>
                      {options.status_options.map((o) => (
                        <option key={o.value} value={o.value} disabled={o.eligible_count === 0}>
                          {o.label}
                          {o.eligible_count !== null ? ` (${o.eligible_count} eligible)` : ""}
                        </option>
                      ))}
                    </select>
                    {options.status_options.length === 0 && (
                      <p className="text-xs text-gray-500 mt-1">No statuses available for this selection.</p>
                    )}
                  </div>
                )}

                {/* AGENT */}
                {action === "update_agent" && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium">Assign Agent</label>
                    {agent ? (
                      <div className="flex items-center justify-between gap-2 bg-gray-50 border rounded px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{agent.name}</div>
                          <div className="text-xs text-gray-500 truncate">
                            {[agent.role, agent.mobile].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setAgent(null);
                            clearError();
                          }}
                          disabled={!!busy}
                          className="text-xs text-red-600 px-2 py-1"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Search className="w-4 h-4 absolute left-2.5 top-3 text-gray-400" />
                          <input
                            value={agentSearch}
                            onChange={(e) => setAgentSearch(e.target.value)}
                            placeholder="Search agent by name or mobile"
                            className="w-full border pl-8 pr-20 py-2 rounded"
                          />
                          {searchingAgent && (
                            <div className="absolute right-3 top-2.5 text-xs text-gray-400">
                              Searching…
                            </div>
                          )}
                        </div>
                        <div className="border rounded max-h-56 overflow-y-auto">
                          {!searchingAgent && agentResults.length === 0 && (
                            <div className="px-3 py-2 text-sm text-gray-500">No agents found</div>
                          )}
                          {agentResults.map((u) => (
                            <button
                              type="button"
                              key={u.id}
                              onClick={() => {
                                setAgent(u);
                                setAgentSearch("");
                                clearError();
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-gray-50 border-b last:border-b-0"
                            >
                              <div className="font-medium text-sm truncate">{u.name}</div>
                              <div className="text-xs text-gray-500 truncate">
                                {[u.role, u.mobile].filter(Boolean).join(" · ") || "—"}
                              </div>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* REMARKS (required for every action) */}
                {action && (
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Remarks <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={remarks}
                      onChange={(e) => {
                        setRemarks(e.target.value);
                        clearError();
                      }}
                      disabled={!!busy}
                      className="w-full border px-3 py-2 rounded"
                      rows={3}
                      placeholder="Reason for this bulk change"
                    />
                  </div>
                )}

                {/* PREVIEW */}
                {preview && (
                  <div className="space-y-3">
                    <div
                      className={`rounded-md border p-3 text-sm ${
                        previewValid ? "bg-gray-50" : "bg-amber-50 border-amber-200"
                      }`}
                    >
                      <div className="font-medium text-gray-900">
                        {summaryLine(preview.data)}
                      </div>
                      {!previewValid && (
                        <div className="text-xs text-amber-800 mt-1">
                          The form changed since this preview. Preview again before confirming.
                        </div>
                      )}
                      {previewValid && preview.data.summary.will_change === 0 && (
                        <div className="text-xs text-gray-600 mt-1">
                          Nothing to change for this selection.
                        </div>
                      )}
                    </div>
                    {previewValid && renderResultList(preview.data, "preview")}
                  </div>
                )}
              </>
            )
          )}

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3 break-words">
              {error}
            </p>
          )}
        </div>

        {/* FOOTER */}
        <div className="p-3 border-t bg-white flex flex-wrap items-center justify-end gap-2">
          {!applied && action && missing && !tooMany && (
            <span className="text-xs text-gray-500 mr-auto">{missing}</span>
          )}
          {applied || tooMany ? (
            <button
              className="px-4 py-2 rounded bg-[#635bff] text-white text-sm"
              onClick={handleClose}
            >
              Close
            </button>
          ) : (
            <>
              <button
                className="px-3 py-2 border rounded text-sm"
                onClick={handleClose}
                disabled={!!busy}
              >
                Cancel
              </button>
              <button
                className="px-3 py-2 border border-[#635bff] text-[#635bff] rounded text-sm disabled:opacity-50"
                onClick={runPreview}
                disabled={!canPreview}
              >
                {busy === "preview" ? "Previewing…" : "Preview"}
              </button>
              <button
                className="px-4 py-2 rounded bg-[#635bff] text-white text-sm disabled:opacity-50"
                onClick={runApply}
                disabled={!canConfirm}
                title={!previewValid ? "Preview first" : undefined}
              >
                {busy === "apply" ? "Applying…" : "Confirm"}
              </button>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
