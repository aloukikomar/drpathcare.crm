import React, { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, LineChart as LineIcon, Network, Table2, User, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { customerApi } from "../api/axios";
import { statusColor, statusLabel } from "../utils/bookingStatusColors";

/* ----------------------------------
   Bookings chart card (dashboard)
   - By agent: columns per sales person, stacked by booking status
     (adds up to Total Bookings)
   - By team: the same grouped by Team Lead
   - When one person with a team is picked (API sends `by_report`), By agent /
     By team are replaced by:
     - By direct report: each booking credited to the deepest assignee in the
       person's branch, rolled up to the person's direct report (plus a
       "not passed down" row for the person themself)
     - By person: the deepest assignee, no roll-up (only with `member_view`)
   - Trend: bookings created per hour/day/week/month; Total line plus a line
     per status (tap a status in the legend to hide it)
   Same filters as the dashboard (dates + staff/scope). Status colours are the
   Booking Status pie's.
---------------------------------- */

type Mode = "trend" | "agents" | "teams" | "report" | "member";
type Metric = "count" | "amount";
type Gran = "hour" | "day" | "week" | "month";

type Bucket = {
  total: number;
  amount: number;
  statuses: Record<string, { count: number; amount: number }>;
};
type AgentRow = Bucket & {
  id: number | null;
  name: string;
  role: string | null;
  is_active?: boolean;
  agents?: number; // by_team only
  is_self?: boolean; // by_report / by_member: the picked person's own bucket
  team_size?: number; // by_report: staff in that direct report's branch
};
type TrendPoint = Bucket & { bucket: string };
type ChartsResponse = {
  statuses: string[];
  by_agent: AgentRow[];
  by_team: AgentRow[];
  unassigned: Bucket | null;
  trend: { granularity: Gran; points: TrendPoint[]; scheduled_only: number };
  /** echoed back when `date_basis` was sent (newer backend) */
  date_basis?: DateBasis;
  /** one person with a team picked (newer backend); null/absent otherwise */
  by_report?: {
    root: { id: number; name: string; role: string | null };
    member_view: boolean;
    rows: AgentRow[];
  } | null;
  by_member?: AgentRow[] | null;
};
/** "created" = by booking date, "scheduled" = by visit date */
export type DateBasis = "created" | "scheduled";
// Recharts needs flat keys: c_<status> = count, a_<status> = amount
type Flat = Record<string, any>;

const UNASSIGNED_NOTE = "No staff member on the booking";
const MEMBER_HINT = "Lowest person in the team on each booking";
const TOTAL_COLOR = "#374151"; // gray-700: the total line is ink, not a status

const nf = (n: number) => Math.round(n).toLocaleString("en-IN");
const inr = (n: number) => `₹${nf(n)}`;
const inrShort = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(a >= 1e8 ? 0 : 1)}Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`;
  if (a >= 1e3) return `₹${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `₹${Math.round(n)}`;
};

const key = (status: string, metric: Metric) => `${metric === "count" ? "c" : "a"}_${status}`;

const flatten = <T extends Bucket>(r: T, statuses: string[]): T & Flat => {
  const out: Flat = { ...r };
  for (const s of statuses) {
    out[`c_${s}`] = r.statuses[s]?.count ?? 0;
    out[`a_${s}`] = r.statuses[s]?.amount ?? 0;
  }
  return out as T & Flat;
};

const bucketLabel = (iso: string, g: Gran, long = false) => {
  const d = new Date(g === "hour" ? iso : `${iso}T00:00:00`);
  if (g === "hour")
    return d.toLocaleTimeString("en-IN", { hour: "numeric", hour12: true }).replace(" ", "").toLowerCase();
  if (g === "month") return d.toLocaleDateString("en-IN", { month: "short", year: long ? "numeric" : "2-digit" });
  const s = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return g === "week" && long ? `Week of ${s}` : s;
};

const useIsNarrow = () => {
  const [narrow, setNarrow] = useState(
    typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
};

/* ---------- small pieces ---------- */

const Segmented = <T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; icon?: React.ElementType; title?: string }[];
  onChange: (v: T) => void;
}) => (
  <div className="inline-flex max-w-full flex-wrap rounded-md border bg-gray-50 p-0.5 text-xs">
    {options.map((o) => {
      const Icon = o.icon;
      const active = o.value === value;
      return (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          title={o.title}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors ${
            active ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"
          }`}
        >
          {Icon && <Icon className="w-3.5 h-3.5" />}
          {o.label}
        </button>
      );
    })}
  </div>
);

const TipBox = ({
  title,
  sub,
  row,
  statuses,
  metric,
}: {
  title: string;
  sub?: string;
  row: Bucket;
  statuses: string[];
  metric: Metric;
}) => {
  const total = metric === "count" ? row.total : row.amount;
  const lines = statuses.filter((s) => (row.statuses[s]?.count ?? 0) > 0);
  return (
    <div className="rounded-md border bg-white px-3 py-2 text-xs shadow-lg min-w-[190px]">
      <div className="font-semibold text-gray-900">{title}</div>
      {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
      <div className="mt-1.5 space-y-1">
        {lines.map((s) => {
          const v = metric === "count" ? row.statuses[s].count : row.statuses[s].amount;
          const pct = total > 0 ? Math.round((v / total) * 100) : 0;
          return (
            <div key={s} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-gray-600">
                <span className="inline-block w-2 h-2 rounded-sm" style={{ background: statusColor(s) }} />
                {statusLabel(s)}
              </span>
              <span className="tabular-nums text-gray-900">
                {metric === "count" ? nf(v) : inr(v)}
                <span className="ml-1 text-gray-400">{pct}%</span>
              </span>
            </div>
          );
        })}
        <div className="flex justify-between gap-4 border-t pt-1 font-semibold text-gray-900">
          <span>Total</span>
          <span className="tabular-nums">{metric === "count" ? nf(total) : inr(total)}</span>
        </div>
        {metric === "count" && row.amount > 0 && (
          <div className="flex justify-between gap-4 text-gray-500">
            <span>Value</span>
            <span className="tabular-nums">{inr(row.amount)}</span>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------- main card ---------- */

type Props = {
  dateFrom: string;
  dateTo: string;
  staffParams: Record<string, any>;
  ready: boolean;
  /** false when the selection is one person (an agent with no team, or
   *  scope "self"): a per-agent breakdown would be a single column */
  showAgentView?: boolean;
  /** "By team" (per Team Lead) — only above Team Lead level */
  showTeamView?: boolean;
  /** Optional: count bookings by booking date or visit date (sent as `date_basis`). */
  dateBasis?: DateBasis;
};

const BookingsChartCard: React.FC<Props> = ({
  dateFrom,
  dateTo,
  staffParams,
  ready,
  showAgentView = true,
  showTeamView = false,
  dateBasis,
}) => {
  const narrow = useIsNarrow();
  const [pickedMode, setMode] = useState<Mode>("agents");
  const [metric, setMetric] = useState<Metric>("amount");
  const [showTable, setShowTable] = useState(false);
  const [data, setData] = useState<ChartsResponse | null>(null);
  // newer backend, one person with a team picked: per direct report / person
  const byReport = data?.by_report ?? null;
  const hasReport = !!byReport;
  const memberView = !!byReport?.member_view;
  const mode: Mode = hasReport
    ? pickedMode === "trend"
      ? "trend"
      : pickedMode === "member" && memberView
        ? "member"
        : "report"
    : !showAgentView
      ? "trend"
      : pickedMode === "report" || pickedMode === "member"
        ? "agents"
        : pickedMode === "teams" && !showTeamView
          ? "agents"
          : pickedMode;
  const isBars = mode !== "trend";
  const isReportMode = mode === "report" || mode === "member";
  // back to the default view when by_report appears or disappears
  const prevHasReport = useRef(hasReport);
  useEffect(() => {
    if (prevHasReport.current === hasReport) return;
    prevHasReport.current = hasReport;
    setMode(hasReport ? "report" : "agents");
  }, [hasReport]);
  // table: tap a long name to show it in full
  const [expandedName, setExpandedName] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // legend toggles: statuses hidden in each view (everything shown by default)
  const [hiddenInBars, setHiddenInBars] = useState<Set<string>>(new Set());
  const [hiddenInTrend, setHiddenInTrend] = useState<Set<string>>(new Set());

  const req = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const id = ++req.current;
    setLoading(true);
    setError(null);
    customerApi
      .get("/crm/dashboard/charts/", {
        params: {
          date_from: dateFrom,
          date_to: dateTo,
          ...staffParams,
          ...(dateBasis ? { date_basis: dateBasis } : {}),
        },
      })
      .then((res: any) => {
        if (id === req.current) setData(res as ChartsResponse);
      })
      .catch((e: any) => {
        if (id !== req.current) return;
        console.error("Charts load failed", e);
        setData(null);
        setError(e?.response?.status === 403 ? "No permission." : "Couldn't load the chart.");
      })
      .finally(() => {
        if (id === req.current) setLoading(false);
      });
  }, [ready, dateFrom, dateTo, staffParams, dateBasis]);

  const statuses = useMemo(() => data?.statuses ?? [], [data]);

  // column rows (people or teams) + "Unassigned", biggest first by the
  // current metric; catch-all columns (no id) go last. Flattened for Recharts.
  const columnRows = useMemo(() => {
    if (!data) return [];
    const m = metric === "count" ? "total" : "amount";
    if (mode === "report" || mode === "member") {
      // every booking here has someone from the branch on it, so no "Unassigned"
      const src = (mode === "report" ? data.by_report?.rows : data.by_member) ?? [];
      return src
        .map((r) => (r.is_active === false ? { ...r, name: `${r.name} (inactive)` } : r))
        .sort((a, b) => b[m] - a[m] || a.name.localeCompare(b.name))
        .map((r) => flatten(r, statuses));
    }
    const rows: AgentRow[] = [...(mode === "teams" ? data.by_team ?? [] : data.by_agent)];
    rows.sort((a, b) => Number(a.id === null) - Number(b.id === null) || b[m] - a[m]);
    // bookings with no staff at all (bookings without a sales person are
    // credited to their creator, e.g. a Health Manager, by the API)
    if (data.unassigned)
      rows.push({ ...data.unassigned, id: null, name: "Unassigned", role: UNASSIGNED_NOTE });
    return rows.map((r) => flatten(r, statuses));
  }, [data, statuses, mode, metric]);
  const agentRows = columnRows;

  const points = useMemo(
    () => (data?.trend.points ?? []).map((p) => flatten(p, statuses)),
    [data, statuses]
  );
  const gran: Gran = data?.trend.granularity ?? "day";
  const totalBookings = agentRows.reduce((s, r) => s + r.total, 0);
  const totalValue = agentRows.reduce((s, r) => s + r.amount, 0);
  const createdInRange = points.reduce((s, p) => s + p.total, 0);
  // newer backend echoes date_basis; an older one ignores it (legacy "created" wording + note)
  const basis: DateBasis | undefined = dateBasis && data?.date_basis ? data.date_basis : undefined;
  const scheduledOnly = basis ? 0 : data?.trend.scheduled_only ?? 0;

  const barStatuses = statuses.filter((s) => !hiddenInBars.has(s));
  const lineStatuses = statuses.filter((s) => !hiddenInTrend.has(s));
  const hidden = isBars ? hiddenInBars : hiddenInTrend;
  const setHidden = isBars ? setHiddenInBars : setHiddenInTrend;
  const isOn = (s: string) => !hidden.has(s);
  const allOn = statuses.every(isOn);
  const toggle = (s: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  };

  // column total of the visible statuses (label on top)
  const visibleTotal = (r: Flat) => barStatuses.reduce((sum, s) => sum + (r[key(s, metric)] || 0), 0);

  const columnSub = (r: Flat): string | undefined => {
    if (mode === "report") {
      if (r.is_self) return "Not passed down to anyone under them";
      const n = r.team_size ? `team of ${r.team_size}` : "";
      return [r.role, n].filter(Boolean).join(" · ") || undefined;
    }
    if (mode === "member") return r.is_self ? "Not passed down to anyone under them" : r.role ?? undefined;
    if (mode !== "teams" || r.role === UNASSIGNED_NOTE) return r.role ?? undefined;
    if (r.agents == null) return undefined;
    const isRoleGroup = r.id === null && r.role && r.role !== "Team Lead";
    const n = `${r.agents} ${isRoleGroup ? "staff" : `agent${r.agents === 1 ? "" : "s"}`} with bookings`;
    return r.id !== null && r.is_active === false ? `${n} · team lead inactive` : n;
  };

  const fmtAxis = (v: number) => (metric === "count" ? nf(v) : inrShort(v));
  const trim = (s: string) => {
    const max = narrow ? 10 : 14;
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };

  const empty = isBars ? totalBookings === 0 : createdInRange === 0;

  return (
    <div className="bg-white p-4 sm:p-6 rounded-lg border mb-3">
      {/* header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-3">
        <div>
          <h3 className="text-lg font-semibold">
            {mode === "agents"
              ? "Bookings by agent"
              : mode === "teams"
                ? "Bookings by team"
                : mode === "report"
                  ? "Bookings by direct report"
                  : mode === "member"
                    ? "Bookings by person"
                    : "Booking trend"}
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            {isBars ? (
              <>
                {nf(totalBookings)} bookings · {inr(totalValue)} value
                {mode === "member" && (
                  <span className="hidden sm:inline text-gray-400"> · {MEMBER_HINT.toLowerCase()}</span>
                )}
              </>
            ) : (
              <>
                {nf(createdInRange)} {basis === "scheduled" ? "visits" : basis === "created" ? "booked" : "created"} · per {gran}
                {scheduledOnly > 0 && (
                  <span className="text-gray-400">
                    {" "}
                    · +{nf(scheduledOnly)} scheduled in range, created earlier
                  </span>
                )}
              </>
            )}
            {loading && <span className="ml-2 text-gray-400">Loading…</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasReport ? (
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { value: "report", label: "By direct report", icon: Network },
                ...(memberView
                  ? [{ value: "member" as Mode, label: "By person", icon: User, title: MEMBER_HINT }]
                  : []),
                { value: "trend", label: "Trend", icon: LineIcon },
              ]}
            />
          ) : showAgentView && (
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { value: "agents", label: "By agent", icon: BarChart3 },
                ...(showTeamView ? [{ value: "teams" as Mode, label: "By team", icon: Users }] : []),
                { value: "trend", label: "Trend", icon: LineIcon },
              ]}
            />
          )}
          <Segmented<Metric>
            value={metric}
            onChange={setMetric}
            options={[
              { value: "count", label: "Count" },
              { value: "amount", label: "₹ Value" },
            ]}
          />
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            title={showTable ? "Show chart" : "Show table"}
            className={`p-1.5 rounded-md border ${
              showTable ? "bg-[#635bff]/10 text-[#635bff] border-[#635bff]/30" : "text-gray-500 hover:text-gray-800"
            }`}
          >
            <Table2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* legend = status toggles */}
      {!showTable && statuses.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          {mode === "trend" && (
            <span className="flex items-center gap-1.5 px-2 py-1 text-gray-700">
              <span className="inline-block w-3.5 h-0.5 rounded" style={{ background: TOTAL_COLOR }} />
              Total
            </span>
          )}
          {statuses.map((s) => {
            const on = isOn(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggle(s)}
                aria-pressed={on}
                className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 transition-colors ${
                  on ? "bg-white text-gray-700 border-gray-200" : "bg-gray-50 text-gray-400 border-transparent"
                }`}
              >
                <span
                  className={mode === "trend" ? "inline-block w-3.5 h-0.5 rounded" : "inline-block w-2.5 h-2.5 rounded-sm"}
                  style={{ background: on ? statusColor(s) : "#d1d5db" }}
                />
                {statusLabel(s)}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setHidden(allOn ? new Set(statuses) : new Set())}
            className="ml-1 px-1.5 py-0.5 text-[11px] font-medium text-[#635bff] hover:underline"
          >
            {allOn ? "Hide all" : "Show all"}
          </button>
        </div>
      )}

      {error ? (
        <p className="text-sm text-red-600 py-8 text-center">{error}</p>
      ) : !data && loading ? (
        <div className="h-64 rounded-md bg-gray-50 animate-pulse" />
      ) : empty ? (
        <p className="text-sm text-gray-500 py-10 text-center">No bookings in this period</p>
      ) : showTable ? (
        /* ---------- table view ---------- */
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b text-gray-500">
                <th className="text-left font-medium py-2 pr-3 sticky left-0 bg-white">
                  {mode === "agents"
                    ? "Agent"
                    : mode === "teams"
                      ? "Team lead"
                      : mode === "report"
                        ? "Direct report"
                        : mode === "member"
                          ? "Person"
                          : "Period"}
                </th>
                {statuses.map((s) => (
                  <th key={s} className="text-right font-medium py-2 px-2 whitespace-nowrap">
                    {statusLabel(s)}
                  </th>
                ))}
                <th className="text-right font-medium py-2 px-2">Total</th>
                {metric === "count" && <th className="text-right font-medium py-2 pl-2">Value</th>}
              </tr>
            </thead>
            <tbody>
              {(isBars ? agentRows : points).map((r: Flat, i) => (
                <tr key={i} className="border-b last:border-0 hover:bg-gray-50">
                  <td className="py-1.5 pr-3 text-gray-900 whitespace-nowrap sticky left-0 bg-white">
                    {isReportMode ? (
                      <button
                        type="button"
                        title={r.name}
                        onClick={() => setExpandedName((v) => (v === i ? null : i))}
                        className={`block text-left ${r.is_self ? "italic" : ""} ${
                          expandedName === i
                            ? "whitespace-normal break-words max-w-[11rem] sm:max-w-xs"
                            : "truncate max-w-[9rem] sm:max-w-[16rem]"
                        }`}
                      >
                        {r.name}
                        {mode === "report" && r.team_size ? (
                          <span className="ml-1 not-italic text-gray-400">team of {r.team_size}</span>
                        ) : (
                          r.role && !r.is_self && <span className="ml-1 not-italic text-gray-400">{r.role}</span>
                        )}
                      </button>
                    ) : isBars ? (
                      <>
                        {r.name}
                        {mode === "teams"
                          ? r.agents != null && <span className="ml-1 text-gray-400">{r.agents} agents</span>
                          : r.role && <span className="ml-1 text-gray-400">{r.role}</span>}
                      </>
                    ) : (
                      bucketLabel(r.bucket, gran, true)
                    )}
                  </td>
                  {statuses.map((s) => {
                    const v = r[key(s, metric)] || 0;
                    return (
                      <td key={s} className={`text-right tabular-nums py-1.5 px-2 ${v ? "text-gray-700" : "text-gray-300"}`}>
                        {metric === "count" ? nf(v) : inr(v)}
                      </td>
                    );
                  })}
                  <td className="text-right tabular-nums py-1.5 px-2 font-semibold text-gray-900">
                    {metric === "count" ? nf(r.total) : inr(r.amount)}
                  </td>
                  {metric === "count" && (
                    <td className="text-right tabular-nums py-1.5 pl-2 text-gray-500">{inr(r.amount)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : isBars ? (
        /* ---------- stacked columns per agent ---------- */
        <div className="overflow-x-auto">
          <div style={{ height: 320, minWidth: agentRows.length * (narrow ? 44 : 52) + 60 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentRows} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="#f0f0f0" />
                <XAxis
                  dataKey="name"
                  interval={0}
                  height={narrow ? 70 : 64}
                  axisLine={{ stroke: "#e5e7eb" }}
                  tickLine={false}
                  tick={({ x, y, payload }: any) => (
                    <g transform={`translate(${x},${y + 6})`}>
                      <title>{payload.value}</title>
                      <text
                        textAnchor="end"
                        transform="rotate(-35)"
                        fontSize={11}
                        fill="#374151"
                        fontStyle={isReportMode && agentRows[payload.index]?.is_self ? "italic" : undefined}
                      >
                        {trim(String(payload.value))}
                      </text>
                    </g>
                  )}
                />
                <YAxis
                  tickFormatter={fmtAxis}
                  tick={{ fontSize: 11, fill: "#6b7280" }}
                  axisLine={false}
                  tickLine={false}
                  width={metric === "count" ? 36 : 52}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(99,91,255,0.06)" }}
                  content={({ active, payload }: any) =>
                    active && payload?.length ? (
                      <TipBox
                        title={payload[0].payload.name}
                        sub={columnSub(payload[0].payload)}
                        row={payload[0].payload}
                        statuses={statuses}
                        metric={metric}
                      />
                    ) : null
                  }
                />
                {barStatuses.map((s, i) => (
                  <Bar
                    key={s}
                    dataKey={key(s, metric)}
                    stackId="a"
                    fill={statusColor(s)}
                    stroke="#fff"
                    strokeWidth={1.5}
                    maxBarSize={40}
                    isAnimationActive={false}
                  >
                    {i === barStatuses.length - 1 && (
                      <LabelList
                        position="top"
                        valueAccessor={(e: any) => {
                          const v = visibleTotal(e.payload ?? e);
                          return v ? (metric === "count" ? nf(v) : inrShort(v)) : "";
                        }}
                        style={{ fontSize: 11, fill: "#374151", fontWeight: 600 }}
                      />
                    )}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        /* ---------- trend lines ---------- */
        <div className="h-64 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#f0f0f0" />
              <XAxis
                dataKey="bucket"
                tickFormatter={(v) => bucketLabel(v, gran)}
                tick={{ fontSize: 11, fill: "#6b7280" }}
                axisLine={{ stroke: "#e5e7eb" }}
                tickLine={false}
                minTickGap={narrow ? 18 : 28}
              />
              <YAxis
                tickFormatter={fmtAxis}
                tick={{ fontSize: 11, fill: "#6b7280" }}
                axisLine={false}
                tickLine={false}
                width={metric === "count" ? 36 : 52}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ stroke: "#9ca3af", strokeWidth: 1, strokeDasharray: "3 3" }}
                content={({ active, payload }: any) =>
                  active && payload?.length ? (
                    <TipBox
                      title={bucketLabel(payload[0].payload.bucket, gran, true)}
                      row={payload[0].payload}
                      statuses={statuses}
                      metric={metric}
                    />
                  ) : null
                }
              />
              <Line
                type="linear"
                dataKey={metric === "count" ? "total" : "amount"}
                stroke={TOTAL_COLOR}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              />
              {lineStatuses.map((s) => (
                <Line
                  key={s}
                  type="linear"
                  dataKey={key(s, metric)}
                  stroke={statusColor(s)}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export default BookingsChartCard;
