import React, { useEffect, useState } from "react";
import { Hash as HashIcon, Users as UsersIcon, UserRound as UserRoundIcon, MapPin as MapPinIcon, Activity as ActivityIcon, CreditCard as CreditCardIcon, IndianRupee as IndianRupeeIcon, CalendarPlus as CalendarPlusIcon, Clock as ClockIcon, Zap as ZapIcon, CalendarCheck as CalendarCheckIcon } from "lucide-react";
import UserAvatar, { AgentStack } from "../components/UserAvatar";
import RowActionsMenu, { type RowAction } from "../components/RowActionsMenu";
import BookingHistoryItem from "../components/BookingHistoryItem";
import { historyDayLabel } from "../utils/bookingHistory";
import BookingPaymentItem from "../components/BookingPaymentItem";
import BookingDocumentsDrawer from "../components/BookingDocumentsDrawer";
import ReasonConfirmModal from "../components/ReasonConfirmModal";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import DataTable from "../components/DataTable";
import CommonDrawer from "../components/CommonDrawer";

import { Pencil, IndianRupee, FileText, History, DownloadIcon, PhoneOutgoing, Ban, RotateCcw, Archive, Map as MapIcon } from "lucide-react";
import BookingMapDrawer from "../components/location/BookingMapDrawer";
import BookingEditDrawer from "../components/BookingEditDrawer";
import { useNavigate } from "react-router-dom";
import { customerApi } from "../api/axios";
import { CommunicationDrawer } from "../components/drawer/CommunicationDrawer"
import StaffFilterControls, { SelfScopeHint } from "../components/StaffFilterControls";
import { useStaffFilter } from "../hooks/useStaffFilter";
import BookingBulkActionDrawer, { BULK_MAX_IDS } from "../components/BookingBulkActionDrawer";
import { fmtDayMonth, isNotCollected } from "../utils/followUp";
import { localDateStr } from "../utils/timeSlots";


type DateField = "all" | "follow_up" | "created" | "scheduled";
const DATE_TABS: { key: DateField; label: string; hint: string }[] = [
  { key: "all", label: "All", hint: "Created, pickup or follow-up date in the selected range" },
  { key: "follow_up", label: "Follow-up", hint: "Follow-up call date in the selected range" },
  { key: "created", label: "Created on", hint: "Booking made in the selected range" },
  { key: "scheduled", label: "Pickup on", hint: "Home collection (visit) date in the selected range" },
];

const BookingsPage: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // `filters` = applied (drives the table + export); `draftFilters` = what the
  // filter panel is editing. Only Apply copies the draft into `filters`.
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [draftFilters, setDraftFilters] = useState<Record<string, any>>({});
  const FILTER_KEYS = ["status", "payment_status", "state", "city", "follow_up"];
  const followUpOn = !!filters.follow_up;
  const activeFilterCount = FILTER_KEYS.filter((k) => filters[k]).length;

  // Date tabs: which booking date the toolbar date range applies to (like Leads' tabs).
  const [dateField, setDateField] = useState<DateField>("all");
  const dateFieldParams = dateField === "all" ? {} : { date_field: dateField };

  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [drawerData, setDrawerData] = useState({ open: false, id: '' });
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadDates, setDownloadDates] = useState({ from: "", to: "" });
  const [downloadDisable,setDownloadDisable]  = useState(false);

  // staff filter (same rules as Dashboard); params omitted for "All staff" / on failure
  const staff = useStaffFilter();

  // row selection (current page only) + bulk drawer
  const [selectedIds, setSelectedIds] = useState<Array<string | number>>([]);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Admin soft delete: "Show inactive" view (adds active=inactive to the list,
  // date-counts and locations calls) + deactivate / restore confirm dialogs.
  const [showInactive, setShowInactive] = useState(false);
  const inactiveParams = showInactive ? { active: "inactive" } : {};
  const [softDialog, setSoftDialog] = useState<{ mode: "deactivate" | "restore"; row: any } | null>(null);
  // bumps the date-tab counts after a deactivate/restore (reloadKey is excluded from their key)
  const [countsNonce, setCountsNonce] = useState(0);
  const tooManySelected = selectedIds.length > BULK_MAX_IDS;


  const navigate = useNavigate();
  const handleDownloadSubmit = async () => {
    setDownloadDisable(true)
    try {
      // Construct params using existing active filters + staff filter + selected download range
      const params = new URLSearchParams();
      Object.entries({ ...filters, ...staff.staffParams, ...dateFieldParams, ...inactiveParams }).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") params.append(k, String(v));
      });
      params.set("date_from", downloadDates.from || "");
      params.set("date_to", downloadDates.to || "");

      await customerApi.get(`/bookings-list/export/?${params.toString()}`);

      alert("Export request submitted! Please check your email in a few minutes.");
      setDownloadModalOpen(false);
      setDownloadDisable(false)
    } catch (err: any) {
      console.error(err);
      alert("Failed to trigger export: " + (err.response?.data?.error || "Server error"));
      setDownloadDisable(false)
    }
  };

  // --- Drawer states ---
  const [drawerPayments, setDrawerPayments] = useState<{
    open: boolean;
    id: string | null;
  }>({ open: false, id: null });

  const [drawerDocuments, setDrawerDocuments] = useState<{
    open: boolean;
    id: string | null;
  }>({ open: false, id: null });

  const [mapDrawer, setMapDrawer] = useState<{ id: number | string; ref: string | null } | null>(null);
  const [drawerHistory, setDrawerHistory] = useState<{
    open: boolean;
    id: string | null;
  }>({ open: false, id: null });

  const [drawerEdit, setDrawerEdit] = useState<{
    open: boolean;
    id: string | null;
    row: any,
  }>({ open: false, id: null, row: null, });

  const handleOpenFilter = () => {
    setDraftFilters(filters); // start from what's applied
    setFilterModalOpen(true);
  };
  const handleCancelFilter = () => {
    setDraftFilters(filters); // discard edits
    setFilterModalOpen(false);
  };
  const handleOpenAdd = () => navigate("/bookings/create");

  // const handleMakeCall = async (booking_id) => {
  //   try {
  //     const res = await customerApi.post("/calls/connect/", {
  //       "call_type": "booking",
  //       "booking_id": booking_id
  //     })
  //     alert("Call initiated");
  //   } catch (err: any) {
  //     console.error(err);
  //     alert("Failed to initiat call " + String(err.serverMessage));
  //   } finally {
  //     //setSaving(false);
  //   }
  // }


  // Row hover = the status colour rows used to have as their background.
  // Literal class strings so Tailwind compiles them (row + pinned cells).
  const STATUS_HOVER: Record<string, { row: string; cell: string }> = {
    open: { row: "hover:bg-blue-50", cell: "group-hover:bg-blue-50" },
    rescheduled: { row: "hover:bg-orange-50", cell: "group-hover:bg-orange-50" },
    verified: { row: "hover:bg-yellow-50", cell: "group-hover:bg-yellow-50" },
    root_manager: { row: "hover:bg-indigo-50", cell: "group-hover:bg-indigo-50" },
    phlebo: { row: "hover:bg-amber-100", cell: "group-hover:bg-amber-100" },
    sample_collected: { row: "hover:bg-cyan-50", cell: "group-hover:bg-cyan-50" },
    payment_collected: { row: "hover:bg-emerald-50", cell: "group-hover:bg-emerald-50" },
    report_uploaded: { row: "hover:bg-violet-50", cell: "group-hover:bg-violet-50" },
    health_manager: { row: "hover:bg-teal-50", cell: "group-hover:bg-teal-50" },
    dietitian: { row: "hover:bg-pink-50", cell: "group-hover:bg-pink-50" },
    completed: { row: "hover:bg-green-50", cell: "group-hover:bg-green-50" },
    cancelled: { row: "hover:bg-red-50", cell: "group-hover:bg-red-50" },
    failed: { row: "hover:bg-red-50", cell: "group-hover:bg-red-50" },
  };

  // Status colour shown as a left border on each row (no row background).
  const rowStatusAccent = (status?: string | null) => {
    switch ((status || "").toLowerCase()) {

      // 1️⃣ New / untouched
      case "open":
        return "border-l-blue-400";

      // 1️⃣ Rescheduled
      case "rescheduled":
        return "border-l-orange-400";

      // 2️⃣ Verified
      case "verified":
        return "border-l-yellow-400";

      // 3️⃣ Root manager
      case "root_manager":
        return "border-l-indigo-400";

      // 4️⃣ Phlebo assigned
      case "phlebo":
        return "border-l-amber-500";

      // 5️⃣ Sample collected
      case "sample_collected":
        return "border-l-cyan-400";

      // 6️⃣ Payment collected
      case "payment_collected":
        return "border-l-emerald-500";

      // 7️⃣ Report uploaded
      case "report_uploaded":
        return "border-l-violet-400";

      // 8️⃣ Health manager
      case "health_manager":
        return "border-l-teal-400";

      // 9️⃣ Dietitian
      case "dietitian":
        return "border-l-pink-400";

      // ✅ Completed
      case "completed":
        return "border-l-green-500";

      // ❌ Terminal states
      case "failed":
      case "cancelled":
        return "border-l-red-400";

      default:
        return null;
    }
  };

  const isAdmin = () => {
    const user = localStorage.getItem('user')
    if (user) {
      const parsed = JSON.parse(user);
      if (parsed?.role?.name == 'Admin') {
        return true
      }
    }
    return false
  }
  const admin = isAdmin();
  const allowed_edit = (status) => {
    const user = localStorage.getItem('user')

    if (user) {

      const parsed = JSON.parse(user);
      return true
      if (parsed?.role?.name == 'Admin') {
        return true
      }
      else if (status == 'open') {
        return true
      }
      else if (status == 'verified' && ['Team Lead', 'Manager', 'Verifier', 'Root Manager', 'Phlebo', 'Super Manager'].includes(parsed?.role?.name)) {
        return true
      }
      else if (status == 'sample_collected' && ['Verifier', 'Root Manager', 'Phlebo', 'Super Manager'].includes(parsed?.role?.name)) {
        return true
      }
      else if (status == 'report_uploaded' && ['Verifier', 'Root Manager', 'Dietitian', 'Health Manager', 'Super Manager'].includes(parsed?.role?.name)) {
        return true
      }
      else if (status == 'completed' && ['Verifier', 'Root Manager', 'Dietitian', 'Health Manager', 'Super Manager'].includes(parsed?.role?.name)) {
        return true
      }
      else if (status == 'cancelled' && ['Verifier', 'Root Manager', 'Dietitian', 'Health Manager', 'Super Manager'].includes(parsed?.role?.name)) {
        return true
      }
      else {
        return false
      }
    }
    return false

  }

  // The table's exact query (dates, staff, status, payment, search…), so the
  // tab counts and location option counts match what the list shows.
  const [tableQuery, setTableQuery] = useState<Record<string, any> | null>(null);
  // ---- Date tab counts: same query as the table, minus paging/ordering/date_field ----
  const [dateCounts, setDateCounts] = useState<Record<DateField, number> | null>(null);
  const dateCountsKey = tableQuery
    ? JSON.stringify(
        Object.fromEntries(
          Object.entries(tableQuery)
            .filter(([k, v]) => !["page", "page_size", "ordering", "reloadKey", "date_field"].includes(k)
              && v !== undefined && v !== null && v !== "")
            .sort(([a], [b]) => a.localeCompare(b)),
        ),
      )
    : null;
  useEffect(() => {
    if (dateCountsKey === null) return;
    let cancelled = false;
    customerApi
      .get("/bookings-list/date-counts/", { params: JSON.parse(dateCountsKey) })
      .then((res: any) => { if (!cancelled) setDateCounts(res || null); })
      .catch(() => { if (!cancelled) setDateCounts(null); });
    return () => { cancelled = true; };
  }, [dateCountsKey, countsNonce]);

  // "Self" for a person with staff under them: explained in the tab row (no extra height)
  const selfHintName =
    staff.scope === "self" && staff.selectedHasTeam && staff.staffParams.scope === "self"
      ? staff.selectedOption?.name
      : undefined;
  const dateTabStrip = (
    <div className="mb-2 flex flex-wrap items-center gap-x-3">
      <div className="min-w-0 max-w-full flex-1 overflow-x-auto sm:flex-none">
        <div role="tablist" aria-label="Booking date" className="inline-flex min-w-max gap-1 whitespace-nowrap border-b border-gray-200">
          {DATE_TABS.map((t) => {
            const active = dateField === t.key;
            const count = dateCounts ? dateCounts[t.key] : null;
            return (
              <button
                key={t.key}
                role="tab"
                type="button"
                aria-selected={active}
                title={t.hint}
                onClick={() => { setDateField(t.key); setSelectedIds([]); }}
                className={`relative -mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm ${
                  active ? "border-[#635bff] font-semibold text-[#635bff]" : "border-transparent text-gray-600 hover:text-gray-900"
                }`}
              >
                {t.label}
                {count != null && (
                  <span
                    className={`min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums ${
                      active ? "bg-[#635bff]/10 text-[#635bff]" : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {selfHintName && <SelfScopeHint name={selfHintName} textClassName="min-w-0 flex-1 truncate" />}
      {admin && (
        <button
          type="button"
          aria-pressed={showInactive}
          title={showInactive ? "Back to active bookings" : "Show deactivated bookings (Admin)"}
          onClick={() => { setShowInactive((v) => !v); setSelectedIds([]); }}
          className={`ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium ${
            showInactive ? "border-gray-700 bg-gray-700 text-white hover:bg-gray-800" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
          }`}
        >
          <Archive className="h-3.5 w-3.5" aria-hidden />
          {showInactive ? "Inactive only ✕" : "Show inactive"}
        </button>
      )}
      {showInactive && (
        <p className="mt-1 w-full text-xs text-gray-600">
          Deactivated bookings only. They are hidden from every other list, count and report until restored.
        </p>
      )}
    </div>
  );

  // ---- Address filters (state / city): options come from bookings this user can see ----
  type LocationOptions = {
    states: { state: string; count: number }[];
    cities: { city: string; state: string; count: number }[];
  };
  const [locations, setLocations] = useState<LocationOptions>({ states: [], cities: [] });
  // The table's exact query (dates, staff, status, payment, search…), so the
  // option counts match what the list shows when an option is picked.
  const locationQueryKey = tableQuery
    ? JSON.stringify(
        Object.fromEntries(
          Object.entries(tableQuery)
            .filter(([k, v]) => !["page", "page_size", "ordering", "reloadKey", "state", "city", "status", "payment_status", "follow_up"].includes(k)
              && v !== undefined && v !== null && v !== "")
            // status / payment / follow-up come from the panel while it's open (draft), else from the applied filters
            .concat(
              (["status", "payment_status", "follow_up"] as const)
                .map((k) => [k, (filterModalOpen ? draftFilters : filters)[k]] as [string, any])
                .filter(([, v]) => v),
            )
            .sort(([a], [b]) => a.localeCompare(b)),
        ),
      )
    : null;
  // Options are only shown in the filter panel: fetch while it's open (on
  // open, and when the draft status/payment changes), not on every table load.
  useEffect(() => {
    if (!filterModalOpen || locationQueryKey === null) return;
    let cancelled = false;
    customerApi
      .get("/bookings-list/locations/", { params: JSON.parse(locationQueryKey) })
      .then((res: any) => {
        if (!cancelled) setLocations({ states: res?.states || [], cities: res?.cities || [] });
      })
      .catch(() => {
        if (!cancelled) setLocations({ states: [], cities: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [filterModalOpen, locationQueryKey]);
  const titleCase = (v: string) => v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  // Options come back only when they have matching bookings; keep the current
  // selection visible (with 0) so an empty list is explained and can be cleared.
  const stateOptions =
    draftFilters.state && !locations.states.some((s) => s.state === draftFilters.state)
      ? [{ state: draftFilters.state as string, count: 0 }, ...locations.states]
      : locations.states;
  const citiesForState = draftFilters.state
    ? locations.cities.filter((c) => c.state === draftFilters.state)
    : locations.cities;
  const cityOptions =
    draftFilters.city && !citiesForState.some((c) => c.city === draftFilters.city)
      ? [{ city: draftFilters.city as string, state: (draftFilters.state as string) || "", count: 0 }, ...citiesForState]
      : citiesForState;

  const handleApplyFilters = (newFilters: Record<string, any>) => {
    // drop empty values so they don't count as active or reach the API
    setFilters(Object.fromEntries(Object.entries(newFilters).filter(([, v]) => v !== undefined && v !== null && v !== "")));
    setFilterModalOpen(false);
  };

  // "Name (mobile)" -> { name, mobile }; falls back to the whole string as the name.
  const splitNameMobile = (str?: string | null) => {
    const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(str || "");
    return m ? { name: m[1] || m[2], mobile: m[1] ? m[2] : "" } : { name: str || "", mobile: "" };
  };

  // "Full Name - Role" -> { name, role }
  const splitNameRole = (str?: string | null) => {
    const s = str || "";
    const i = s.lastIndexOf(" - ");
    return i > 0 ? { name: s.slice(0, i), role: s.slice(i + 3) } : { name: s, role: "" };
  };

  // deactivated_by_name per the API; deactivated_by only if it comes back as a name
  const deactivatedByName = (row: any): string =>
    row.deactivated_by_name || (typeof row.deactivated_by === "string" ? row.deactivated_by : "") || "";

  const formatAmount = (v: any) => `₹${Number(v ?? 0).toFixed(2)}`;

  const columns = [
    {
      key: "ref_id",
      icon: HashIcon,
      label: "Ref ID",
      sort_allowed: true,
      render: (row: any) => {
        if (row.is_active !== false) {
          return <div className="font-medium text-sm whitespace-nowrap">{row.ref_id}</div>;
        }
        // Deactivated (Admin "Show inactive" view): who / when / why
        const by = deactivatedByName(row);
        const at = row.deactivated_at ? new Date(row.deactivated_at) : null;
        const atStr = at && !Number.isNaN(at.getTime())
          ? at.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
          : "";
        const tip = [
          "Deactivated",
          by && `by ${by}`,
          atStr && `on ${atStr}`,
        ].filter(Boolean).join(" ") + (row.deactivation_reason ? `\nReason: ${row.deactivation_reason}` : "");
        return (
          <div className="max-w-[10rem] leading-tight" title={tip}>
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-sm whitespace-nowrap text-gray-500">{row.ref_id}</span>
              <span className="rounded-full border border-gray-300 bg-gray-100 px-1.5 text-[10px] font-semibold uppercase leading-4 text-gray-600">
                Inactive
              </span>
            </div>
            {(by || atStr) && (
              <div className="truncate text-[11px] text-gray-500">{[by, atStr].filter(Boolean).join(" · ")}</div>
            )}
            {row.deactivation_reason && (
              <div className="truncate text-[11px] italic text-gray-500">{row.deactivation_reason}</div>
            )}
          </div>
        );
      },
    },
    {
      key: "team",
      icon: UsersIcon,
      label: "Agents",
      render: (row: any) => {
        // Everyone on the booking: purple ring = created it, green dot = handling now.
        if (Array.isArray(row.team) && row.team.length > 0) {
          return <AgentStack people={row.team} />;
        }
        // Fallback for an older API without `team`: creator only.
        if (!row.created_by_str) return <span className="text-gray-400">—</span>;
        const { name, role } = splitNameRole(row.created_by_str);
        return <UserAvatar name={name} role={role} isCreator />;
      },
    },
    {
      key: "user_str",
      icon: UserRoundIcon,
      label: "User",
      orderKey: "user__first_name",
      sort_allowed: true,
      render: (row: any) => {
        const user = localStorage.getItem('user')
        if (user) {

          const parsed = JSON.parse(user);
          if (parsed?.role?.name == 'Phlebo') {
            const name = row.user_str ? splitNameMobile(row.user_str).name : ""; // drop "(mobile)", any format
            return name ? (
              <div className="max-w-[12rem] truncate whitespace-nowrap" title={name}>{name}</div>
            ) : "—"
          }
        }
        if (!row.user_str) return "—";
        const { name, mobile } = splitNameMobile(row.user_str);
        return (
          <div className="max-w-[11rem] leading-tight" title={row.user_str}>
            <div className="truncate">{name}</div>
            {mobile && <div className="truncate text-xs text-gray-500 tabular-nums">{mobile}</div>}
          </div>
        );
      },
    },
    {
      key: "location_str",
      icon: MapPinIcon,
      label: "Location",
      orderKey: "address__location__city",
      sort_allowed: true,
      render: (row: any) =>
        row.location_str ? (
          <div className="max-w-[11rem] truncate whitespace-nowrap" title={row.location_str}>
            {row.location_str}
          </div>
        ) : "—",
    },
    {
      key: "status",
      icon: ActivityIcon,
      label: "Status",
      sort_allowed: true,
      render: (row: any) => {
        const raw = String(row.status || "").toLowerCase();
        const label = raw
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());

        const statusColor = (s: string) => {
          switch (s) {
            case "open":
              return "bg-blue-100 text-blue-700 border-blue-200";
            case "rescheduled":
              return "bg-orange-100 text-orange-700 border-orange-200";
            case "verified":
              return "bg-yellow-100 text-yellow-700 border-yellow-200";
            case "root_manager":
              return "bg-indigo-100 text-indigo-700 border-indigo-200";
            case "phlebo":
              return "bg-amber-100 text-amber-700 border-amber-200";
            case "sample_collected":
              return "bg-cyan-100 text-cyan-700 border-cyan-200";
            case "payment_collected":
              return "bg-emerald-100 text-emerald-800 border-emerald-300";
            case "report_uploaded":
              return "bg-violet-100 text-violet-700 border-violet-200";
            case "health_manager":
              return "bg-teal-100 text-teal-800 border-teal-300";
            case "dietitian":
              return "bg-pink-100 text-pink-800 border-pink-300";
            case "completed":
              return "bg-green-100 text-green-700 border-green-200";
            case "failed":
            case "cancelled":
              return "bg-red-100 text-red-700 border-red-200";
            default:
              return "bg-gray-100 text-gray-700 border-gray-200";
          }
        };

        return (
          <span
            className={`inline-block text-center px-2 py-0.5 min-w-[7.5rem] rounded-full border text-xs leading-4 font-medium whitespace-nowrap ${statusColor(
              raw
            )}`}
          >
            {label}
          </span>
        );
      },
    },
    {
      key: "payment_status",
      icon: CreditCardIcon,
      label: "Payment",
      sort_allowed: true,
      render: (row: any) => {
        const raw = String(row.payment_status || "").toLowerCase();
        const label = raw
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase());

        const paymentColor = (s: string) => {
          switch (s) {
            case "success":
              return "bg-green-100 text-green-700 border-green-200";
            case "initiated":
            case "verified":
              return "bg-yellow-100 text-yellow-700 border-yellow-200";
            case "failed":
            case "cancelled":
              return "bg-red-100 text-red-700 border-red-200";
            default:
              return "bg-gray-100 text-gray-700 border-gray-200";
          }
        };

        return (
          <span
            className={`inline-block text-center px-2 py-0.5 min-w-[4.5rem] rounded-full border text-xs leading-4 font-medium whitespace-nowrap ${paymentColor(
              raw
            )}`}
          >
            {label}
          </span>
        );
      },
    },
    // Initial Amount column hidden (2026-12-06). Uncomment to show it again.
    // {
    //   key: "initial_amount",
    //   label: "Initial Amt",
    //   sort_allowed: true,
    //   render: (row: any) => (
    //     <div className="whitespace-nowrap tabular-nums text-gray-600" title="Initial amount">
    //       {formatAmount(row.initial_amount)}
    //     </div>
    //   ),
    // },
    {
      key: "final_amount",
      icon: IndianRupeeIcon,
      label: "Amount",
      sort_allowed: true,
      render: (row: any) => (
        <div className="whitespace-nowrap tabular-nums font-medium">{formatAmount(row.final_amount)}</div>
      ),
    },
    {
      key: "created_at",
      icon: CalendarPlusIcon,
      label: "Created",
      sort_allowed: true,
      render: (row: any) => (
        <div
          className="whitespace-nowrap tabular-nums"
          title={row.created_at ? new Date(row.created_at).toLocaleString() : undefined}
        >
          {new Date(row.created_at).toLocaleDateString()}
        </div>
      ),
    },
    {
      key: "time_slot",
      icon: ClockIcon,
      orderKey: "scheduled_date",
      label: "Time Slot",
      sort_allowed: true,
      render: (row: any) => (
        <div className="whitespace-nowrap tabular-nums">
          {row.scheduled_date}
          <span className="mx-1 text-gray-300">|</span>
          <span className="text-gray-600">{row.scheduled_time_slot}</span>
        </div>
      ),
    },
    {
      key: "follow_up_date",
      icon: CalendarCheckIcon,
      orderKey: "follow_up_date",
      label: "Follow-up",
      sort_allowed: true,
      render: (row: any) => {
        const d: string | null = row.follow_up_date || null;
        if (!d) return <span className="text-gray-400">—</span>;
        const open = isNotCollected(String(row.status || "").toLowerCase());
        const today = localDateStr();
        if (open && d === today) {
          return (
            <span className="inline-block whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-xs font-medium leading-4 text-amber-800" title={d}>
              Today
            </span>
          );
        }
        const overdue = open && d < today;
        return (
          <span
            className={`whitespace-nowrap tabular-nums ${overdue ? "font-medium text-red-600" : "text-gray-500"}`}
            title={overdue ? `Overdue (${d})` : d}
          >
            {fmtDayMonth(d)}
          </span>
        );
      },
    },
    {
      key: "actions",
      icon: ZapIcon,
      label: "Actions",
      render: (row: any) => {
        const canEdit = allowed_edit(row.status);
        const hasPayments = (row.payment_count ?? 0) > 0;
        // Admins can always open Documents once the API supports soft delete
        // (to restore a removed one even when none are left).
        const hasDocs = (row.document_count ?? 0) > 0 || (admin && row.is_active !== undefined);
        const inactive = row.is_active === false;
        const actions: RowAction[] = inactive ? [
          { key: "history", label: "History", icon: History, color: "text-amber-600",
            onClick: () => setDrawerHistory({ open: true, id: row.id }) },
          ...(admin ? [{ key: "restore", label: "Restore", icon: RotateCcw, color: "text-green-600",
            onClick: () => setSoftDialog({ mode: "restore", row }) }] : []),
        ] : [
          { key: "call", label: "Call", icon: PhoneOutgoing, color: "text-green-600", disabled: !canEdit,
            disabledHint: "Not available", onClick: () => setDrawerData({ open: true, id: row.id }) },
          { key: "edit", label: "Edit", icon: Pencil, color: "text-blue-600", disabled: !canEdit,
            disabledHint: "Not available", onClick: () => setDrawerEdit({ open: true, id: row.id, row }) },
          { key: "history", label: "History", icon: History, color: "text-amber-600",
            onClick: () => setDrawerHistory({ open: true, id: row.id }) },
          // Map drawer (address pin + live phlebo + Directions); hidden on an older API
          ...(row.directions_kind !== undefined ? [{
            key: "map",
            label: row.directions_kind === "pin" ? "Map" : "Map (address only)",
            icon: MapIcon,
            color: row.directions_kind === "pin" ? "text-green-600" : "text-gray-500",
            onClick: () => setMapDrawer({ id: row.id, ref: row.ref_id ?? null }),
          }] : []),
          { key: "payments", label: "Payments", icon: IndianRupee, color: "text-emerald-600", disabled: !hasPayments,
            disabledHint: "None yet", onClick: () => setDrawerPayments({ open: true, id: row.id }) },
          { key: "documents", label: "Documents", icon: FileText, color: "text-violet-600", disabled: !hasDocs,
            disabledHint: "None yet", onClick: () => setDrawerDocuments({ open: true, id: row.id }) },
          // Admin only, and only when the API reports is_active (older API: hidden)
          ...(admin && row.is_active === true ? [{ key: "deactivate", label: "Deactivate", icon: Ban, color: "text-red-600",
            onClick: () => setSoftDialog({ mode: "deactivate", row }) }] : []),
        ];
        const hoverBg: Record<string, string> = {
          call: "hover:bg-green-50", edit: "hover:bg-blue-50", history: "hover:bg-amber-50",
          payments: "hover:bg-emerald-50", documents: "hover:bg-violet-50", map: "hover:bg-green-50",
          deactivate: "hover:bg-red-50", restore: "hover:bg-green-50",
        };
        return (
          <>
            {/* Tablet / desktop: icon row */}
            <div className="hidden items-center gap-0.5 sm:flex">
              {actions.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.key}
                    type="button"
                    title={a.disabled ? `${a.label}: ${a.disabledHint}` : a.key === "map" && row.directions_kind !== "pin" ? "Map (address only): no pin saved, Directions search the address text" : a.label}
                    aria-label={a.label}
                    disabled={a.disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!a.disabled) a.onClick();
                    }}
                    className={`rounded-md p-1.5 ${a.disabled ? "cursor-not-allowed opacity-40" : `cursor-pointer ${hoverBg[a.key]}`}`}
                  >
                    <Icon className={`h-4 w-4 ${a.disabled ? "text-gray-400" : a.color}`} />
                  </button>
                );
              })}
            </div>
            {/* Phone: one "⋯" button with a labelled menu */}
            <RowActionsMenu actions={actions} className="sm:hidden" />
          </>
        );
      },
    },
  ];

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <Header onMenuToggle={() => setSidebarOpen(true)} title="Bookings" />

        <main className="flex-1 overflow-y-auto p-3 lg:p-4">
          <DataTable
            header="Customer Bookings"
            subheader="Create and Update customer booking"
            apiUrl="bookings-list/"
            columns={columns}
            scroll_y
            showSearch
            showFilter
            showDownload={admin && !showInactive}
            onDownloadClick={() => setDownloadModalOpen(true)}
            showAdd
            showDateRange
            dateRangeMutedHint={followUpOn ? "Date range is ignored while the Follow-up filter is on" : undefined}
            onRowClick={(row) => {
              window.location.href = `/bookings/${row.id}/edit`;
            }}
            rowAccentColor={(row) => rowStatusAccent(row.status)}
            rowHoverClasses={(row) => STATUS_HOVER[(row.status || "").toLowerCase()] || null}
            onQueryChange={(p) =>
              setTableQuery((prev) => (JSON.stringify(prev) === JSON.stringify(p) ? prev : p))
            }
            bordered
            dense
            headerVariant="brand"
            extraParams={{ ...filters, ...staff.staffParams, ...dateFieldParams, ...inactiveParams, reloadKey }}
            resetPageKey={`${dateField}|${showInactive ? "inactive" : "active"}`}
            aboveTable={dateTabStrip}
            ready={staff.ready}
            compact
            scrollAreaClassName="max-h-[68vh] lg:max-h-none lg:h-[max(16rem,calc(100dvh-15.5rem))] xl:h-[max(16rem,calc(100dvh-11rem))]"
            stickyLastColumn
            selectable={!showInactive}
            selectedIds={selectedIds}
            onSelectionChange={(ids) => setSelectedIds(ids)}
            toolbarExtra={
              <>
              {followUpOn && (
                <span className="inline-flex h-9 items-center whitespace-nowrap rounded-md border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800">
                  Follow-up filter on
                </span>
              )}
              <StaffFilterControls
                staffOpts={staff.staffOpts}
                staffId={staff.staffId}
                scope={staff.scope}
                showStaffFilter={staff.showStaffFilter}
                showScopeToggle={staff.showScopeToggle}
                onStaffChange={staff.onStaffChange}
                onScopeChange={staff.setScope}
                explainScope
                selectClassName="w-full sm:w-44"
                compact
              />
              </>
            }
            footerStart={
              selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#635bff]/30 bg-[#635bff]/5 py-1 pl-3 pr-1 text-sm">
                  <span className="font-medium text-gray-900 whitespace-nowrap">
                    {selectedIds.length} selected
                  </span>
                  <button
                    onClick={() => setBulkOpen(true)}
                    disabled={tooManySelected}
                    className="h-8 px-3 rounded-md bg-[#635bff] text-white text-sm disabled:opacity-50"
                  >
                    Bulk action
                  </button>
                  <button
                    onClick={() => setSelectedIds([])}
                    className="h-8 px-3 rounded-md border bg-white text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Clear
                  </button>
                  {tooManySelected && (
                    <span className="w-full pr-2 text-xs text-red-700">
                      Bulk actions support at most {BULK_MAX_IDS} bookings at a time. Select fewer bookings.
                    </span>
                  )}
                </div>
              )
            }
            onFilterClick={handleOpenFilter}
            activeFilterCount={activeFilterCount}
            onAddClick={handleOpenAdd}
            defaultPageSize={25}
            emptyMessage="No bookings found"
          />

          {/* --------------------- FILTER MODAL --------------------- */}
          {filterModalOpen && (
            <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={handleCancelFilter}>
              <div className="bg-white p-5 sm:p-6 rounded w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg font-semibold mb-4">Filters</h3>

                {/* STATUS FILTER */}
                <div className="mb-4">
                  <label className="block mb-1 text-sm font-medium">
                    Booking Status
                  </label>
                  <select
                    className="w-full border px-3 py-2 rounded"
                    value={draftFilters.status || ""}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        status: e.target.value || undefined,
                      }))
                    }
                  >
                    <option value="">All</option>
                    <option value="open">Open</option>
                    <option value="rescheduled">Rescheduled</option>
                    <option value="verified">Verified</option>
                    <option value="root_manager">Root Manager</option>
                    <option value="phlebo">Phlebo</option>
                    <option value="sample_collected">Sample Collected</option>
                    <option value="payment_collected">Payment Collected</option>
                    <option value="report_uploaded">Report Uploaded</option>
                    <option value="health_manager">Health Manager</option>
                    <option value="dietitian">Dietitian</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                {/* PAYMENT STATUS FILTER */}
                <div className="mb-6">
                  <label className="block mb-1 text-sm font-medium">
                    Payment Status
                  </label>
                  <select
                    className="w-full border px-3 py-2 rounded"
                    value={draftFilters.payment_status || ""}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        payment_status: e.target.value || undefined,
                      }))
                    }
                  >
                    <option value="">All</option>
                    <option value="pending">Pending</option>
                    <option value="initiated">Initiated</option>
                    <option value="success">Paid</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>

                {/* FOLLOW-UP FILTER */}
                <div className="mb-6">
                  <label className="block mb-1 text-sm font-medium">
                    Follow-up
                  </label>
                  <select
                    className="w-full border px-3 py-2 rounded"
                    value={draftFilters.follow_up || ""}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        follow_up: e.target.value || undefined,
                      }))
                    }
                  >
                    <option value="">All</option>
                    <option value="today">Due today</option>
                    <option value="tomorrow">Due tomorrow</option>
                    <option value="overdue">Overdue (last 7 days)</option>
                  </select>
                  <p className="mt-1 text-xs text-gray-500">
                    Only bookings not yet collected. Date range is ignored while this is set.
                  </p>
                </div>

                {/* ADDRESS FILTERS: STATE + CITY */}
                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block mb-1 text-sm font-medium">State</label>
                    <select
                      className="w-full border px-3 py-2 rounded"
                      value={draftFilters.state || ""}
                      onChange={(e) => {
                        const state = e.target.value || undefined;
                        setDraftFilters((prev) => {
                          // clear the city if it isn't in the newly chosen state
                          const cityStillValid =
                            !prev.city || !state ||
                            locations.cities.some((c) => c.city === prev.city && c.state === state);
                          return { ...prev, state, city: cityStillValid ? prev.city : undefined };
                        });
                      }}
                    >
                      <option value="">All states</option>
                      {stateOptions.map((s) => (
                        <option key={s.state} value={s.state}>
                          {titleCase(s.state)} ({s.count})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 text-sm font-medium">City</label>
                    <select
                      className="w-full border px-3 py-2 rounded"
                      value={draftFilters.city || ""}
                      onChange={(e) => {
                        const city = e.target.value || undefined;
                        const match = locations.cities.find((c) => c.city === city);
                        setDraftFilters((prev) => ({
                          ...prev,
                          city,
                          // picking a city also sets its state (keeps the two consistent)
                          state: city && match && !prev.state ? match.state : prev.state,
                        }));
                      }}
                    >
                      <option value="">All cities</option>
                      {cityOptions.map((c) => (
                        <option key={`${c.city}|${c.state}`} value={c.city}>
                          {titleCase(c.city)}{draftFilters.state || !c.state ? "" : `, ${titleCase(c.state)}`} ({c.count})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* ACTIONS */}
                <div className="flex justify-between items-center">
                  {/* RESET */}
                  <button
                    onClick={() => {
                      // Reset applies immediately: clear everything and close
                      setDraftFilters({});
                      setFilters({});
                      setFilterModalOpen(false);
                    }}
                    className="px-3 py-2 border rounded text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Reset
                  </button>

                  <div className="flex gap-2">
                    <button
                      onClick={handleCancelFilter}
                      className="px-3 py-2 border rounded"
                    >
                      Cancel
                    </button>

                    <button
                      onClick={() => handleApplyFilters(draftFilters)}
                      className="px-3 py-2 bg-primary text-white rounded"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}


          {/* --------------------- ADD MODAL --------------------- */}
          {addModalOpen && (
            <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
              <div className="bg-white p-6 rounded w-full max-w-md">
                <h3 className="text-lg font-semibold mb-4">Add Booking</h3>

                <p className="text-sm text-gray-600 mb-4">
                  Implement your booking creation form here.
                </p>

                <div className="flex justify-end">
                  <button
                    onClick={() => setAddModalOpen(false)}
                    className="px-3 py-2 border rounded"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
      {/* ------------------------- BULK ACTION DRAWER ------------------------- */}
      <BookingBulkActionDrawer
        open={bulkOpen}
        bookingIds={selectedIds.map(String)}
        onClose={() => setBulkOpen(false)}
        onApplied={() => {
          setSelectedIds([]);
          setReloadKey(Date.now());
        }}
      />

      {/* ------------------------- EditBooking DRAWER ------------------------- */}
      <BookingEditDrawer
        open={drawerEdit.open}
        agentList={drawerEdit.row?.view_stack}
        team={drawerEdit.row?.team}
        refId={drawerEdit.row?.ref_id}
        onClose={() => setDrawerEdit({ open: false, id: null, row: null })}
        bookingId={drawerEdit.id}
        currentStatus={drawerEdit.row?.status}
        followUpDate={drawerEdit.row?.follow_up_date ?? null}
        scheduledDate={drawerEdit.row?.scheduled_date ?? null}
        onSuccess={() => setReloadKey(Date.now())}
      />

      {/* ------------------------- PAYMENTS DRAWER ------------------------- */}
      <CommonDrawer
        open={drawerPayments.open}
        onClose={() => setDrawerPayments({ open: false, id: null })}
        apiUrl={
          drawerPayments.id
            ? `/payments/?booking=${drawerPayments.id}&page_size=100`
            : null
        }
        heading={`Payments for Booking #${drawerPayments.id}`}
        noDataMsg="No payments found"
        noDataSubMsg="No transactions recorded for this booking"

        /** ⭐ Fully Upgraded Payment Card (Old CRM Style) */
        renderItem={(p: any, refreshList: () => void) => (
          <BookingPaymentItem
            payment={p}
            onRefresh={async () => {
              try {
                await customerApi.post(`/payments/booking/${drawerPayments.id}/refresh-latest/`);
              } catch (err) {
                console.error("Failed to update payment", err);
              }
              refreshList();
            }}
          />
        )}

      />

      <CommunicationDrawer
        isOpen={drawerData.open}
        bookingId={drawerData.id}
        //tokens={tokens}
        onClose={() => setDrawerData({ open: false, id: '' })}
      />
      {/* --------------------- DOWNLOAD EXPORT MODAL --------------------- */}
      {downloadModalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60]">
          <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-sm">
            <div className="flex items-center gap-2 mb-4 text-primary">
              <DownloadIcon className="w-5 h-5" />
              <h3 className="text-lg font-semibold">Export Bookings</h3>
            </div>

            <p className="text-xs text-gray-500 mb-4">
              The report will be generated in the background and sent to your registered email.
            </p>
            {followUpOn && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 mb-4">
                Follow-up filter is on: the export uses it and ignores the dates below.
              </p>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">From Date</label>
                <input
                  type="date"
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={downloadDates.from}
                  onChange={(e) => setDownloadDates(prev => ({ ...prev, from: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">To Date</label>
                <input
                  type="date"
                  className="w-full border rounded px-3 py-2 text-sm"
                  value={downloadDates.to}
                  onChange={(e) => setDownloadDates(prev => ({ ...prev, to: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 mt-6">
              <button
                disabled={downloadDisable}
                onClick={handleDownloadSubmit}
                className={`w-full text-white py-2 rounded font-medium hover:bg-primary/90 transition-colors ${downloadDisable ? "bg-gray-300" : "bg-primary"}` }
              >
                Generate Report
              </button>
              <button
                onClick={() => {
                  setDownloadDates({ from: "", to: "" });
                  setDownloadModalOpen(false);
                }}
                className="w-full py-2 text-sm text-gray-600 hover:bg-gray-50 rounded"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------- DOCUMENTS DRAWER ------------------------- */}
      <BookingDocumentsDrawer
        open={drawerDocuments.open}
        bookingId={drawerDocuments.id}
        isAdmin={admin}
        onClose={() => setDrawerDocuments({ open: false, id: null })}
        // refresh the list so the row's document_count is current
        onChanged={() => setReloadKey(Date.now())}
      />

      {/* ------------------- DEACTIVATE / RESTORE (Admin) ------------------- */}
      <ReasonConfirmModal
        open={!!softDialog}
        title={softDialog?.mode === "restore" ? "Restore booking?" : "Deactivate booking?"}
        confirmLabel={softDialog?.mode === "restore" ? "Restore" : "Deactivate"}
        tone={softDialog?.mode === "restore" ? "primary" : "danger"}
        minReasonLength={softDialog?.mode === "restore" ? 0 : 3}
        reasonPlaceholder={softDialog?.mode === "restore" ? undefined : "e.g. duplicate entry, test booking"}
        warning={
          softDialog?.mode === "deactivate" &&
          (["success", "initiated"].includes(String(softDialog.row?.payment_status || "").toLowerCase()) ||
            (softDialog.row?.payment_count ?? 0) > 0)
            ? "This booking has payments; they will be hidden from revenue."
            : undefined
        }
        onCancel={() => setSoftDialog(null)}
        onConfirm={async (reason) => {
          if (!softDialog) return;
          const { mode, row } = softDialog;
          if (mode === "deactivate") {
            await customerApi.post(`/bookings/${row.id}/deactivate/`, { reason });
          } else {
            await customerApi.post(`/bookings/${row.id}/restore/`, reason ? { reason } : {});
          }
          setSoftDialog(null);
          setSelectedIds([]);
          setReloadKey(Date.now());
          setCountsNonce((n) => n + 1);
        }}
      >
        {softDialog && (
          <div className="rounded-md border bg-gray-50 px-3 py-2">
            <div className="font-medium text-gray-900">{softDialog.row?.ref_id || `#${softDialog.row?.id}`}</div>
            {softDialog.row?.user_str && (
              <div className="break-words text-xs text-gray-600">{softDialog.row.user_str}</div>
            )}
            <p className="mt-1.5 text-xs text-gray-500">
              {softDialog.mode === "restore"
                ? "It comes back in lists, counts and reports."
                : "It disappears from every list, count and report (not the same as Cancelled). Nothing is deleted; an Admin can restore it from \u201cShow inactive\u201d."}
            </p>
          </div>
        )}
      </ReasonConfirmModal>

      {/* ------------------------- MAP DRAWER ------------------------- */}
      <BookingMapDrawer
        open={mapDrawer !== null}
        bookingId={mapDrawer?.id ?? null}
        refId={mapDrawer?.ref ?? null}
        onClose={() => setMapDrawer(null)}
        onChanged={() => setReloadKey((k) => k + 1)}
      />

      {/* ------------------------- HISTORY DRAWER ------------------------- */}
      <CommonDrawer
        open={drawerHistory.open}
        onClose={() => setDrawerHistory({ open: false, id: null })}
        apiUrl={
          drawerHistory.id
            ? `/booking-actions/?booking=${drawerHistory.id}&page_size=100`
            : null
        }
        heading="Action History"
        noDataMsg="No history"
        noDataSubMsg="No actions logged for this booking"
        renderItem={(h: any) => <BookingHistoryItem entry={h} />}
        variant="timeline"
        groupLabel={historyDayLabel}

      />
    </div>
  );
};

export default BookingsPage;
