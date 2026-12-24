import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  Calendar,
  MessageSquare,
  TestTube,
  IndianRupee,
  // Wallet, // used by the hidden Total Incentive card
} from "lucide-react";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import StatsWidget from "../components/StatsWidget";
import BookingsChartCard, { type DateBasis } from "../components/BookingsChartCard";
import StaffFilterControls, { SelfScopeHint } from "../components/StaffFilterControls";
import { useStaffFilter } from "../hooks/useStaffFilter";
import { customerApi } from "../api/axios";
import { STATUS_COLORS } from "../utils/bookingStatusColors";

import { DateRangePicker } from "react-date-range";
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";

import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";

/* ----------------------------------
   Helpers
---------------------------------- */
const formatDate = (d: Date) =>
  d.toLocaleDateString("en-CA"); // YYYY-MM-DD local (FIXES T-1 issue)

// numbers may arrive as numbers or numeric strings
const toNum = (x: unknown): number => {
  const n = typeof x === "number" ? x : parseFloat(String(x ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const formatINR = (x: unknown) =>
  `₹${toNum(x).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const prettyStatus = (s: unknown) =>
  String(s ?? "").replaceAll("_", " ").toUpperCase();

/* ----------------------------------
   Types
---------------------------------- */
type PieRow = { status: string; count: number; amount: number };

type DateRange = { startDate: Date; endDate: Date; key: string };

const Dashboard: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const today = new Date();
  const [showCalendar, setShowCalendar] = useState(false);
  // range = what is being edited in the picker; appliedRange = what is loaded
  const [range, setRange] = useState<DateRange[]>([
    { startDate: today, endDate: today, key: "selection" },
  ]);
  const [appliedRange, setAppliedRange] = useState<DateRange>(range[0]);

  // "Count by" toggle: drives the Booking Status pie and the bookings chart
  const [dateBasis, setDateBasis] = useState<DateBasis>("created");

  const [activities, setActivities] = useState<any[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  /* ----------------------------------
     Staff filter
  ---------------------------------- */
  const {
    ready: staffReady,
    staffOpts,
    staffId,
    scope,
    setScope,
    onStaffChange,
    selectedOption,
    selectedHasTeam,
    showStaffFilter,
    showScopeToggle,
    staffParams,
  } = useStaffFilter();

  /* ----------------------------------
     Load dashboard data
  ---------------------------------- */
  const dashReq = useRef(0);
  useEffect(() => {
    if (!staffReady) return;
    const reqId = ++dashReq.current;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await customerApi.get("/crm/dashboard/", {
          params: {
            date_from: formatDate(appliedRange.startDate),
            date_to: formatDate(appliedRange.endDate),
            ...staffParams,
          },
        });
        if (reqId !== dashReq.current) return;
        setData(res);
      } catch (err: any) {
        if (reqId !== dashReq.current) return;
        console.error("Dashboard load failed", err);
        setData(null);
        setError(
          err?.response?.status === 403
            ? "You don't have permission to view this dashboard."
            : err?.serverMessage || "Failed to load dashboard data."
        );
      } finally {
        if (reqId === dashReq.current) setLoading(false);
      }
    })();
  }, [staffReady, appliedRange, staffParams]);

  /* ----------------------------------
     Load recent activity
  ---------------------------------- */
  const actReq = useRef(0);
  useEffect(() => {
    if (!staffReady) return;
    const reqId = ++actReq.current;

    (async () => {
      try {
        setLoadingActivity(true);
        const res = await customerApi.get("/booking-actions/", {
          params: {
            ...staffParams,
            limit: 6,
            page_size: 20,
          },
        });
        if (reqId !== actReq.current) return;
        setActivities(Array.isArray(res?.results) ? res.results : []);
      } catch (e) {
        if (reqId !== actReq.current) return;
        console.error("Failed to load activity", e);
        setActivities([]);
      } finally {
        if (reqId === actReq.current) setLoadingActivity(false);
      }
    })();
  }, [staffReady, staffParams]);

  /* ----------------------------------
     Labels
  ---------------------------------- */
  const formatRangeLabel = (r: DateRange) =>
    `${r.startDate.toLocaleDateString("en-IN")} – ${r.endDate.toLocaleDateString("en-IN")}`;

  const viewingLabel = (() => {
    const fromApi = data?.filter?.label;
    if (fromApi) return String(fromApi);
    if (!staffOpts) return null;
    if (staffId === null) return staffOpts.isViewAll ? "All staff" : null;
    if (!selectedOption) return null;
    return selectedHasTeam && scope === "team"
      ? `${selectedOption.name}'s team`
      : selectedOption.name;
  })();

  /* ----------------------------------
     Pie data
  ---------------------------------- */
  // by_date (newer backend) splits by booking date / visit date; else the legacy mixed values
  const byDate = data?.by_date?.created && data?.by_date?.scheduled ? data.by_date : null;
  const pieSource = byDate ? byDate[dateBasis]?.booking_status_pie : data?.booking_status_pie;
  const pieData: PieRow[] = (
    Array.isArray(pieSource) ? pieSource : []
  ).map((r: any) => ({
    status: String(r?.status ?? "unknown"),
    count: toNum(r?.count),
    amount: toNum(r?.amount),
  }));

  const ScrollableLegend = ({ payload }: any) => {
    if (!payload?.length) return null;

    const total = payload.reduce(
      (sum: number, e: any) => sum + toNum(e.payload?.count),
      0
    );

    return (
      <div className="mt-4 w-full overflow-x-auto pb-2 custom-scrollbar">
        <div className="flex flex-nowrap items-center gap-6 px-2">
          {payload.map((entry: any, index: number) => {
            const count = toNum(entry.payload?.count);
            const amount = toNum(entry.payload?.amount);
            const percent = total > 0 ? (count / total) * 100 : 0;

            const percentLabel =
              percent > 0 && percent < 1 ? "<1%" : `${percent.toFixed(1)}%`;

            return (
              <div
                key={index}
                className="flex items-center gap-2 text-xs shrink-0"
              >
                {/* Color Dot */}
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />

                {/* Label + stats */}
                <span className="whitespace-nowrap font-medium text-gray-700">
                  {prettyStatus(entry.value)}
                  <span className="ml-1 text-gray-400 font-normal">
                    ({count} • {percentLabel} • {formatINR(amount)})
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  /* ----------------------------------
     Stats cards (same set for every role)
  ---------------------------------- */
  const splitRows = (pick: (b: any) => string) =>
    byDate
      ? [
          { label: "By booking date", value: pick(byDate.created) },
          { label: "By visit date", value: pick(byDate.scheduled) },
        ]
      : undefined;
  const fmtCount = (x: unknown) => toNum(x).toLocaleString("en-IN");

  const stats = [
    {
      title: "Completed Revenue",
      value: formatINR(data?.revenue?.completed),
      rows: splitRows((b) => formatINR(b?.revenue?.completed)),
      icon: IndianRupee,
    },
    {
      title: "Potential Revenue",
      value: formatINR(data?.revenue?.potential),
      rows: splitRows((b) => formatINR(b?.revenue?.potential)),
      icon: IndianRupee,
    },
    {
      title: "Total Bookings",
      value: fmtCount(data?.total_bookings),
      rows: splitRows((b) => fmtCount(b?.total_bookings)),
      icon: Calendar,
    },
    {
      title: "Pending Enquiries",
      value: fmtCount(data?.pending_enquiries),
      caption: "Received in this period",
      icon: MessageSquare,
    },
    // Total Incentive is hidden until incentives are in use (the backend still
    // returns `total_incentive`). Re-enable by uncommenting this card, the
    // `Wallet` import, and switching the stats grid back to 5 columns.
    // {
    //   title: "Total Incentive",
    //   value: formatINR(data?.total_incentive),
    //   icon: Wallet,
    // },
  ];

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <Header onMenuToggle={() => setSidebarOpen(true)} title="Dashboard" />

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {/* HEADER */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-2">
            <h2 className="text-2xl font-bold text-gray-900">Dashboard</h2>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2 w-full md:w-auto">
              <StaffFilterControls
                staffOpts={staffOpts}
                staffId={staffId}
                scope={scope}
                showStaffFilter={showStaffFilter}
                showScopeToggle={showScopeToggle}
                onStaffChange={onStaffChange}
                onScopeChange={setScope}
                explainScope
              />

              {/* DATE PICKER */}
              <div className="relative">
                <button
                  onClick={() => {
                    if (!showCalendar) setRange([appliedRange]);
                    setShowCalendar((v) => !v);
                  }}
                  className="w-full sm:w-auto px-3 py-2 border rounded-md text-sm bg-white flex items-center gap-2 sm:min-w-[220px]"
                >
                  <Calendar className="w-4 h-4" />
                  {formatRangeLabel(appliedRange)}
                </button>

                {showCalendar && (
                  <div className="absolute right-0 mt-2 z-50 bg-white border rounded-lg shadow-xl max-w-[calc(100vw-2rem)] overflow-x-auto">
                    <DateRangePicker
                      ranges={range}
                      onChange={(item: any) => setRange([item.selection])}
                      moveRangeOnFirstSelection={false}
                      months={1}
                      direction="vertical"
                    />

                    <div className="flex justify-end gap-2 p-3 border-t">
                      <button
                        onClick={() => {
                          const t = new Date();
                          const r = { startDate: t, endDate: t, key: "selection" };
                          setRange([r]);
                          setAppliedRange(r);
                          setShowCalendar(false);
                        }}
                        className="text-sm text-gray-600"
                      >
                        Today
                      </button>

                      <button
                        onClick={() => {
                          setAppliedRange({ ...range[0] });
                          setShowCalendar(false);
                        }}
                        className="px-4 py-1.5 text-sm bg-[#635bff] text-white rounded-md"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* VIEWING LABEL */}
          <div className="text-sm text-gray-500 mb-3 flex flex-wrap items-center gap-x-2">
            {/* phones: the label takes the row so the Self info icon sits beside it */}
            <span className="min-w-0 flex-1 sm:flex-initial">
              Showing:{" "}
              {viewingLabel && (
                <>
                  <span className="font-medium text-gray-700">{viewingLabel}</span>
                  {" · "}
                </>
              )}
              {formatRangeLabel(appliedRange)}
            </span>
            {scope === "self" && selectedHasTeam && selectedOption && staffParams.scope === "self" && (
              <SelfScopeHint name={selectedOption.name} />
            )}
            {loading && <span className="text-xs text-gray-400">Loading…</span>}
            {byDate && (
              <span className="basis-full text-xs text-gray-500">
                Booking date = day the booking was made · Visit date = scheduled home-collection day
              </span>
            )}
          </div>

          {error && (
            <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* STATS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
            {stats.map((s, i) => (
              <StatsWidget key={i} {...s} />
            ))}
          </div>

          {/* COUNT BY: booking date | visit date (chart + pie) */}
          {/* hidden only when an older backend answered without by_date */}
          <div className={`mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5${data && !byDate ? " hidden" : ""}`}>
            <span id="count-by-label" className="text-sm font-medium text-gray-700">Count by:</span>
            <div
              role="radiogroup"
              aria-labelledby="count-by-label"
              className="inline-flex rounded-md border bg-white p-0.5 text-sm"
            >
              {([
                { value: "created", label: "Booking date" },
                { value: "scheduled", label: "Visit date" },
              ] as { value: DateBasis; label: string }[]).map((o) => {
                const active = dateBasis === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDateBasis(o.value)}
                    className={`whitespace-nowrap rounded px-3 py-1.5 font-medium transition-colors ${
                      active ? "bg-[#635bff] text-white shadow-sm" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* BOOKINGS CHART (trend / by agent) */}
          <BookingsChartCard
            dateBasis={dateBasis}
            ready={staffReady}
            dateFrom={formatDate(appliedRange.startDate)}
            dateTo={formatDate(appliedRange.endDate)}
            staffParams={staffParams}
            showAgentView={staffParams.scope !== "self"}
            showTeamView={
              staffId === null ||
              (staffParams.scope === "team" &&
                !["Agent", "Team Lead"].includes(selectedOption?.role ?? ""))
            }
          />

          {/* PIE + ACTIVITY */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-3">
            {/* PIE */}
            <div className="bg-white p-6 rounded-lg border">
              <h3 className="text-lg font-semibold mb-4">
                Booking Status
                {byDate && (
                  <span className="font-normal text-gray-500">
                    {" "}· by {dateBasis === "created" ? "booking date" : "visit date"}
                  </span>
                )}
              </h3>

              {pieData.length ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="count"
                        nameKey="status"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={4}
                      >
                        {pieData.map((e, i) => (
                          <Cell
                            key={i}
                            fill={STATUS_COLORS[e.status] || "#9ca3af"}
                          />
                        ))}
                      </Pie>

                      <Tooltip
                        formatter={(value: any, name: any, item: any) => [
                          `${toNum(value)} bookings • ${formatINR(item?.payload?.amount)}`,
                          prettyStatus(name),
                        ]}
                      />

                      <Legend content={<ScrollableLegend />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-sm text-gray-500">No data available</p>
              )}
            </div>


            {/* RECENT ACTIVITY */}
            <div className="bg-white p-6 rounded-lg border flex flex-col">
              <h3 className="text-lg font-semibold mb-4">Recent Activity</h3>

              {loadingActivity ? (
                <p className="text-sm text-gray-500">Loading activity…</p>
              ) : activities.length === 0 ? (
                <p className="text-sm text-gray-500">No recent actions</p>
              ) : (
                <div
                  className="
                          space-y-4
                          overflow-y-auto
                          pr-2
                          max-h-[220px]     /* 👈 DESKTOP */
                          sm:max-h-[260px]
                        "
                >
                  {activities.map((h) => (
                    <div
                      key={h.id}
                      className="flex gap-3 border-b last:border-b-0 pb-3 last:pb-0"
                    >
                      {/* DOT */}
                      <div className="pt-1">
                        <span
                          className={`
                inline-block w-2.5 h-2.5 rounded-full
                ${h.action === "create"
                              ? "bg-green-500"
                              : h.action === "update"
                                ? "bg-blue-500"
                                : h.action === "cancel"
                                  ? "bg-red-500"
                                  : "bg-gray-400"}
              `}
                        />
                      </div>

                      {/* CONTENT */}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium text-gray-900">
                            {h.user_str}
                          </span>

                          <span className="text-xs text-gray-500">
                            {new Date(h.created_at).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div className="text-xs text-gray-600 mt-0.5">
                          <span className="capitalize font-medium">{h.action}</span>
                          {h.booking_ref && (
                            <>
                              {" "}• Booking{" "}
                              <span className="font-medium">{h.booking_ref}</span>
                            </>
                          )}
                        </div>

                        {h.notes && (
                          <div className="text-xs text-gray-500 mt-1">
                            {h.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>


          </div>

          {/* QUICK ACTIONS */}
          <div className="bg-white p-6 rounded-lg border">
            <h3 className="text-lg font-semibold mb-3">Quick Actions</h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Link to="/bookings/create" className="p-4 bg-[#635bff] text-white rounded-lg text-center">
                <Calendar className="w-6 h-6 mx-auto mb-2" />
                New Booking
              </Link>

              <Link to="/customers" className="p-4 bg-[#0ea5e9] text-white rounded-lg text-center">
                <Users className="w-6 h-6 mx-auto mb-2" />
                Customers
              </Link>

              <Link to="/lab-products" className="p-4 bg-green-500 text-white rounded-lg text-center">
                <TestTube className="w-6 h-6 mx-auto mb-2" />
                Lab Tests
              </Link>

              <Link to="/notifications" className="p-4 bg-orange-500 text-white rounded-lg text-center">
                <MessageSquare className="w-6 h-6 mx-auto mb-2" />
                Notifications
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default Dashboard;
