import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Activity as ActivityIcon,
  ArrowRightCircle,
  CalendarClock,
  CalendarPlus as CalendarPlusIcon,
  FlaskConical,
  Hash as HashIcon,
  IndianRupee as IndianRupeeIcon,
  MapPin as MapPinIcon,
  MessageSquarePlus,
  MessageSquareText,
  Pencil,
  PhoneOutgoing,
  Target,
  UserCheck,
  UserRound as UserRoundIcon,
  XCircle,
  Zap as ZapIcon,
} from "lucide-react";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import DataTable from "../components/DataTable";
import UserAvatar from "../components/UserAvatar";
import RowActionsMenu, { type RowAction } from "../components/RowActionsMenu";
import { callErrorText, connectCall, useCallViaTl, viaTlSuccessText } from "../api/calls";
import { PhoneViaTlIcon } from "../components/calls/CallViaTlButton";
import { AskLocationIcon } from "../components/location/AskLocationButton";
import AskLocationPanel from "../components/location/AskLocationPanel";
import StaffFilterControls from "../components/StaffFilterControls";
import { useStaffFilter } from "../hooks/useStaffFilter";
import { customerApi } from "../api/axios";
import LeadFormDrawer from "../components/leads/LeadFormDrawer";
import LeadDetailDrawer, { type LeadDrawerAction } from "../components/leads/LeadDetailDrawer";
import LogActivityDialog from "../components/leads/LogActivityDialog";
import AssignLeadDialog from "../components/leads/AssignLeadDialog";
import LeadStatusDialog, { type LeadStatusMode } from "../components/leads/LeadStatusDialog";
import LinkBookingDialog from "../components/leads/LinkBookingDialog";
import ConvertLeadDialog from "../components/leads/ConvertLeadDialog";
import { CreatedByMeChip, LeadStatusPill } from "../components/leads/LeadBadges";
import {
  FOLLOW_UP_TEXT,
  OPEN_STATUSES,
  SOURCE_CHOICES,
  canAccessLeads,
  errorMessage,
  formatAmount,
  formatDateTime,
  formatFollowUp,
  getStoredUser,
  isMe,
  isOpenStatus,
  prettyMobile,
  roleNameOf,
  rowAccentFor,
  rowHoverFor,
  sourceLabel,
  statusLabel,
  timeAgo,
  titleCase,
  type LeadDetail,
  type LeadListItem,
  type LeadSummary,
  type LeadView,
} from "../utils/leads";

type TabKey = "follow_ups" | "open" | "upcoming" | "no_follow_up" | "converted" | "lost" | "all";
const TABS: { key: TabKey; label: string }[] = [
  { key: "follow_ups", label: "Follow-ups" },
  { key: "open", label: "Open" },
  { key: "upcoming", label: "Upcoming" },
  { key: "no_follow_up", label: "No follow-up" },
  { key: "converted", label: "Converted" },
  { key: "lost", label: "Lost" },
  { key: "all", label: "All" },
];

const EMPTY_BY_VIEW: Record<TabKey, string> = {
  follow_ups: "No follow-ups due. Nice!",
  open: "No open leads",
  upcoming: "No upcoming follow-ups",
  no_follow_up: "Every open lead has a follow-up",
  converted: "No converted leads yet",
  lost: "No lost leads",
  all: "No leads found",
};

const FILTER_KEYS = ["status", "source", "state", "city", "created_from", "created_to"];

// list-only params that the summary / locations endpoints don't take
const NON_SUMMARY_KEYS = ["page", "page_size", "ordering", "reloadKey", "view", "status"];

type LocationOptions = {
  states: { state: string; count: number }[];
  cities: { city: string; state: string; count: number }[];
};

type LeadRef = Pick<LeadListItem, "id" | "ref_id" | "name" | "status" | "assigned_to">;

const cleanParams = (o: Record<string, any>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

const LeadsPage: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const user = useMemo(() => getStoredUser(), []);
  const allowed = canAccessLeads(user);

  // applied vs draft filters (same pattern as Bookings)
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [draftFilters, setDraftFilters] = useState<Record<string, any>>({});
  const activeFilterCount = FILTER_KEYS.filter((k) => filters[k]).length;
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey(Date.now()), []);

  // Leads staff filter: limited to the viewer's own team (?for=leads); hidden for
  // Agents (nobody under them), who then send no staff params at all.
  const staff = useStaffFilter({ for: "leads" });
  const isAgent = roleNameOf(user) === "Agent";
  const staffParams = useMemo(() => (isAgent ? {} : staff.staffParams), [isAgent, staff.staffParams]);

  // view tab; null until the first summary decides the default (Follow-ups if any, else Open)
  const [view, setView] = useState<TabKey | null>(null);
  const [summary, setSummary] = useState<LeadSummary | null>(null);

  // the table's exact query → summary / locations use the same params
  const [tableQuery, setTableQuery] = useState<Record<string, any> | null>(null);

  // ---------------- drawers & dialogs ----------------
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailRefresh, setDetailRefresh] = useState(0);
  const [form, setForm] = useState<{ open: boolean; lead: LeadDetail | null }>({ open: false, lead: null });
  const [logDlg, setLogDlg] = useState<{ lead: LeadRef; kind: "call" | "note" | "follow_up" } | null>(null);
  const [assignDlg, setAssignDlg] = useState<LeadRef | null>(null);
  const [statusDlg, setStatusDlg] = useState<{ lead: LeadRef; mode: LeadStatusMode } | null>(null);
  const [linkDlg, setLinkDlg] = useState<LeadRef | null>(null);
  const [askLocFor, setAskLocFor] = useState<number | null>(null);
  const [convertDlg, setConvertDlg] = useState<{ id: number; lead: LeadDetail | null } | null>(null);
  const [calling, setCalling] = useState(false);

  // ?open=<id> deep link (Enquiry page, duplicate banners, booking-create return)
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get("open");
  useEffect(() => {
    if (!openParam) return;
    const id = Number(openParam);
    if (Number.isFinite(id) && id > 0) setDetailId(id);
    const next = new URLSearchParams(searchParams);
    next.delete("open");
    setSearchParams(next, { replace: true });
  }, [openParam, searchParams, setSearchParams]);

  // After any change: refresh list + summary + open drawer
  const afterChange = useCallback(() => {
    reload();
    setDetailRefresh((k) => k + 1);
  }, [reload]);

  // ---------------- summary counts ----------------
  const summaryKey = useMemo(() => {
    if (!staff.ready || !allowed) return null;
    const base = tableQuery
      ? Object.fromEntries(Object.entries(tableQuery).filter(([k]) => !NON_SUMMARY_KEYS.includes(k)))
      : { ...filters, ...staffParams };
    const params = cleanParams(base);
    delete params.status;
    return JSON.stringify({ params: Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))), reloadKey });
  }, [tableQuery, filters, staff.ready, staffParams, allowed, reloadKey]);

  useEffect(() => {
    if (summaryKey === null) return;
    let cancelled = false;
    const { params } = JSON.parse(summaryKey);
    customerApi
      .get<LeadSummary>("/leads/summary/", { params })
      .then((res) => {
        if (cancelled) return;
        setSummary(res);
        setView((v) => v ?? ((res?.follow_ups ?? 0) > 0 ? "follow_ups" : "open"));
      })
      .catch(() => {
        if (cancelled) return;
        setSummary(null);
        setView((v) => v ?? "open");
      });
    return () => {
      cancelled = true;
    };
  }, [summaryKey]);

  // ---------------- locations for the filter panel ----------------
  const [locations, setLocations] = useState<LocationOptions>({ states: [], cities: [] });
  const locationQueryKey = useMemo(() => {
    if (!tableQuery) return null;
    const src = filterModalOpen ? draftFilters : filters;
    const base = Object.entries(tableQuery).filter(
      ([k, v]) =>
        !["page", "page_size", "ordering", "reloadKey", "state", "city", "status", "source", "created_from", "created_to"].includes(k) &&
        v !== undefined &&
        v !== null &&
        v !== "",
    );
    // status / source / created range come from the panel while it's open (draft)
    const fromPanel = (["status", "source"] as const).map((k) => [k, src[k]] as [string, any]).filter(([, v]) => v);
    const dates = src.created_from && src.created_to ? [["created_from", src.created_from], ["created_to", src.created_to]] : [];
    return JSON.stringify(Object.fromEntries([...base, ...fromPanel, ...dates].sort(([a], [b]) => String(a).localeCompare(String(b)))));
  }, [tableQuery, filterModalOpen, draftFilters, filters]);

  useEffect(() => {
    if (!filterModalOpen || locationQueryKey === null) return;
    let cancelled = false;
    customerApi
      .get("/leads/locations/", { params: JSON.parse(locationQueryKey) })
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

  const stateOptions =
    draftFilters.state && !locations.states.some((s) => s.state === draftFilters.state)
      ? [{ state: draftFilters.state as string, count: 0 }, ...locations.states]
      : locations.states;
  const citiesForState = draftFilters.state ? locations.cities.filter((c) => c.state === draftFilters.state) : locations.cities;
  const cityOptions =
    draftFilters.city && !citiesForState.some((c) => c.city === draftFilters.city)
      ? [{ city: draftFilters.city as string, state: (draftFilters.state as string) || "", count: 0 }, ...citiesForState]
      : citiesForState;

  const handleOpenFilter = () => {
    setDraftFilters(filters);
    setDateError(null);
    setFilterModalOpen(true);
  };
  const handleCancelFilter = () => {
    setDraftFilters(filters);
    setDateError(null);
    setFilterModalOpen(false);
  };
  const handleApplyFilters = () => {
    const f = draftFilters;
    if (!!f.created_from !== !!f.created_to) {
      setDateError("Pick both dates, or neither.");
      return;
    }
    if (f.created_from && f.created_to && f.created_from > f.created_to) {
      setDateError("'From' must be on or before 'To'.");
      return;
    }
    setFilters(cleanParams(f));
    setFilterModalOpen(false);
  };

  // ---------------- actions ----------------
  const viaTl = useCallViaTl();
  const placeCall = async (lead: LeadRef, via?: "tl") => {
    if (calling) return;
    setCalling(true);
    try {
      const res: any = await connectCall({ call_type: "lead", lead_id: lead.id }, via);
      if (via) toast.info(viaTlSuccessText((res?.data ?? res)?.via_name || viaTl?.name));
      else toast.info("Calling… your phone will ring");
      setLogDlg({ lead, kind: "call" });
    } catch (err: any) {
      toast.error(via ? callErrorText(err) : `Couldn't place the call: ${errorMessage(err, "server error")}`);
    } finally {
      setCalling(false);
    }
  };

  const openEdit = async (id: number) => {
    try {
      const detail = await customerApi.get<LeadDetail>(`/leads/${id}/`);
      setForm({ open: true, lead: detail });
    } catch (err: any) {
      toast.error(errorMessage(err, "Couldn't load the lead"));
    }
  };

  const onDrawerAction = (action: LeadDrawerAction, lead: LeadDetail) => {
    switch (action) {
      case "call":
        placeCall(lead);
        break;
      case "call_tl":
        placeCall(lead, "tl");
        break;
      case "log":
        setLogDlg({ lead, kind: isOpenStatus(lead.status) ? "call" : "note" });
        break;
      case "edit":
        setForm({ open: true, lead });
        break;
      case "assign":
        setAssignDlg(lead);
        break;
      case "convert":
        setConvertDlg({ id: lead.id, lead });
        break;
      case "link":
        setLinkDlg(lead);
        break;
      case "lost":
        setStatusDlg({ lead, mode: "lost" });
        break;
      case "reopen":
        setStatusDlg({ lead, mode: "reopen" });
        break;
    }
  };

  // ---------------- columns ----------------
  const ACTION_HOVER: Record<string, string> = {
    call: "hover:bg-green-50",
    call_tl: "hover:bg-green-50",
    ask_loc: "hover:bg-sky-50",
    log: "hover:bg-blue-50",
    edit: "hover:bg-gray-100",
    convert: "hover:bg-emerald-50",
    lost: "hover:bg-red-50",
  };

  const columns = [
    {
      key: "ref_id",
      icon: HashIcon,
      label: "Ref",
      render: (row: LeadListItem) => (
        <div className="whitespace-nowrap leading-tight">
          <div className="text-sm font-semibold">{row.ref_id || `#${row.id}`}</div>
          <div className="text-xs text-gray-500">{sourceLabel(row.source)}</div>
        </div>
      ),
    },
    {
      key: "name",
      icon: UserRoundIcon,
      label: "Lead",
      sort_allowed: true,
      render: (row: LeadListItem) => (
        <div className="max-w-[11rem] leading-tight" title={`${row.name} (${row.mobile})`}>
          <div className="flex min-w-0 items-center gap-1">
            <span className="min-w-0 truncate">{row.name}</span>
            {isMe(row.created_by, user) && <CreatedByMeChip />}
          </div>
          <div className="truncate text-xs tabular-nums text-gray-500">{prettyMobile(row.mobile)}</div>
        </div>
      ),
    },
    {
      key: "assigned_to",
      icon: UserCheck,
      label: "Owner",
      render: (row: LeadListItem) =>
        row.assigned_to ? (
          <UserAvatar name={row.assigned_to.name} role={row.assigned_to.role} />
        ) : (
          <span className="text-gray-400">—</span>
        ),
    },
    {
      key: "status",
      icon: ActivityIcon,
      label: "Status",
      sort_allowed: true,
      render: (row: LeadListItem) => <LeadStatusPill status={row.status} />,
    },
    {
      key: "next_follow_up_at",
      icon: CalendarClock,
      label: "Follow-up",
      sort_allowed: true,
      render: (row: LeadListItem) => (
        <div
          className={`whitespace-nowrap tabular-nums ${FOLLOW_UP_TEXT[row.follow_up_state] || "text-gray-400"} ${
            row.follow_up_state === "overdue" || row.follow_up_state === "due_today" ? "font-medium" : ""
          }`}
          title={row.next_follow_up_at ? formatDateTime(row.next_follow_up_at) : undefined}
        >
          {formatFollowUp(row.next_follow_up_at, row.follow_up_state)}
        </div>
      ),
    },
    {
      key: "items_preview",
      icon: FlaskConical,
      label: "Interested in",
      render: (row: LeadListItem) => {
        if (!row.items_preview) return <span className="text-gray-400">—</span>;
        const names = row.items_preview.split(", ");
        const extra = row.items_count > 2 ? row.items_count - 2 : 0;
        const shown = extra > 0 ? names.slice(0, 2).join(", ") : row.items_preview;
        return (
          <div className="flex max-w-[12rem] items-center gap-1" title={row.items_preview}>
            <span className="truncate">{shown}</span>
            {extra > 0 && (
              <span className="shrink-0 rounded-full bg-gray-100 px-1.5 text-[11px] font-medium text-gray-600">+{extra}</span>
            )}
          </div>
        );
      },
    },
    {
      key: "city",
      icon: MapPinIcon,
      label: "Location",
      render: (row: LeadListItem) =>
        row.city ? (
          <div className="max-w-[9rem] truncate whitespace-nowrap" title={[row.city, row.state, row.pincode].filter(Boolean).join(", ")}>
            {titleCase(row.city)}
          </div>
        ) : (
          <span className="text-gray-400">—</span>
        ),
    },
    {
      key: "estimated_value",
      icon: IndianRupeeIcon,
      label: "Value",
      sort_allowed: true,
      render: (row: LeadListItem) => (
        <div className="whitespace-nowrap font-medium tabular-nums">{formatAmount(row.estimated_value)}</div>
      ),
    },
    {
      key: "last_note",
      icon: MessageSquareText,
      label: "Last activity",
      orderKey: "last_activity_at",
      sort_allowed: true,
      render: (row: LeadListItem) =>
        row.last_note || row.last_activity_at ? (
          <div className="max-w-[14rem] leading-tight" title={row.last_note || undefined}>
            <div className="truncate">{row.last_note || "—"}</div>
            {row.last_activity_at && <div className="text-xs text-gray-500">{timeAgo(row.last_activity_at)}</div>}
          </div>
        ) : (
          <span className="text-gray-400">—</span>
        ),
    },
    {
      key: "created_at",
      icon: CalendarPlusIcon,
      label: "Created",
      sort_allowed: true,
      render: (row: LeadListItem) => (
        <div className="whitespace-nowrap tabular-nums" title={formatDateTime(row.created_at)}>
          {new Date(row.created_at).toLocaleDateString("en-IN")}
        </div>
      ),
    },
    {
      key: "actions",
      icon: ZapIcon,
      label: "Actions",
      render: (row: LeadListItem) => {
        const open = isOpenStatus(row.status);
        const actions: RowAction[] = [
          { key: "call", label: "Call", icon: PhoneOutgoing, color: "text-green-600", disabled: !open || calling,
            disabledHint: open ? "Calling…" : "Closed", onClick: () => placeCall(row) },
          ...(viaTl && open
            ? [{ key: "call_tl", label: `Call via TL${viaTl.name ? ` · ${viaTl.name}` : ""}`, icon: PhoneViaTlIcon, color: "text-green-600",
                disabled: calling, disabledHint: "Calling…", onClick: () => placeCall(row, "tl") }]
            : []),
          { key: "ask_loc", label: "Ask geolocation", icon: AskLocationIcon, color: "text-sky-600",
            onClick: () => setAskLocFor(row.id) },
          { key: "log", label: open ? "Log activity" : "Add note", icon: MessageSquarePlus, color: "text-blue-600",
            onClick: () => setLogDlg({ lead: row, kind: open ? "call" : "note" }) },
          { key: "edit", label: "Edit", icon: Pencil, color: "text-gray-700", disabled: !open,
            disabledHint: "Closed", onClick: () => openEdit(row.id) },
          { key: "convert", label: "Convert", icon: ArrowRightCircle, color: "text-emerald-600", disabled: !open,
            disabledHint: row.status === "converted" ? "Converted" : "Closed", onClick: () => setConvertDlg({ id: row.id, lead: null }) },
          { key: "lost", label: "Mark lost", icon: XCircle, color: "text-red-600", disabled: !open,
            disabledHint: "Closed", onClick: () => setStatusDlg({ lead: row, mode: "lost" }) },
        ];
        return (
          <>
            <div className="hidden items-center gap-0.5 sm:flex">
              {actions.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.key}
                    type="button"
                    title={a.disabled ? `${a.label}: ${a.disabledHint}` : a.label}
                    aria-label={a.label}
                    disabled={a.disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!a.disabled) a.onClick();
                    }}
                    className={`rounded-md p-1.5 ${a.disabled ? "cursor-not-allowed opacity-40" : `cursor-pointer ${ACTION_HOVER[a.key]}`}`}
                  >
                    <Icon className={`h-4 w-4 ${a.disabled ? "text-gray-400" : a.color}`} />
                  </button>
                );
              })}
            </div>
            <RowActionsMenu actions={actions} className="sm:hidden" />
          </>
        );
      },
    },
  ];

  // ---------------- tabs ----------------
  const tabStrip = (
    <div className="mb-2 max-w-full overflow-x-auto">
      <div role="tablist" aria-label="Lead views" className="inline-flex min-w-max gap-1 whitespace-nowrap border-b border-gray-200">
        {TABS.map((t) => {
          const active = view === t.key;
          const count = summary ? summary[t.key] : null;
          const overdue = t.key === "follow_ups" ? summary?.overdue ?? 0 : 0;
          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setView(t.key)}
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
              {overdue > 0 && (
                <span
                  className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white"
                  title={`${overdue} overdue`}
                  aria-label={`${overdue} overdue`}
                >
                  {overdue}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const activeView: LeadView = view ?? "open";

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header onMenuToggle={() => setSidebarOpen(true)} title="Leads" />

        <main className="flex-1 overflow-y-auto p-3 lg:p-4">
          {!allowed ? (
            <div className="mx-auto mt-16 max-w-sm rounded-lg border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
              <Target className="mx-auto h-8 w-8 text-gray-300" aria-hidden />
              <p className="mt-3 text-sm font-medium text-gray-700">Leads are available to sales staff only.</p>
            </div>
          ) : (
            <DataTable<LeadListItem>
              header="Leads"
              subheader="Capture, follow up and convert into bookings"
              apiUrl="leads/"
              columns={columns}
              scroll_y
              showSearch
              showFilter
              showAdd
              onRowClick={(row) => setDetailId(row.id)}
              rowAccentColor={(row) => rowAccentFor(row)}
              rowHoverClasses={(row) => rowHoverFor(row)}
              onQueryChange={(p) => setTableQuery((prev) => (JSON.stringify(prev) === JSON.stringify(p) ? prev : p))}
              bordered
              dense
              headerVariant="brand"
              compact
              extraParams={{ ...filters, ...staffParams, view: activeView, reloadKey }}
              ready={staff.ready && view !== null}
              resetPageKey={activeView}
              scrollAreaClassName="max-h-[68vh] lg:max-h-none lg:h-[max(16rem,calc(100dvh-18.5rem))] xl:h-[max(16rem,calc(100dvh-14rem))]"
              stickyLastColumn
              aboveTable={tabStrip}
              toolbarExtra={
                <StaffFilterControls
                  staffOpts={staff.staffOpts}
                  staffId={staff.staffId}
                  scope={staff.scope}
                  showStaffFilter={staff.showStaffFilter && !isAgent}
                  showScopeToggle={staff.showScopeToggle && !isAgent}
                  onStaffChange={staff.onStaffChange}
                  onScopeChange={staff.setScope}
                  selectClassName="w-full sm:w-44"
                  compact
                />
              }
              onFilterClick={handleOpenFilter}
              activeFilterCount={activeFilterCount}
              onAddClick={() => setForm({ open: true, lead: null })}
              defaultPageSize={25}
              emptyMessage={EMPTY_BY_VIEW[activeView as TabKey] || "No leads found"}
            />
          )}

          {/* --------------------- FILTER MODAL --------------------- */}
          {filterModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={handleCancelFilter}>
              <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded bg-white p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
                <h3 className="mb-4 text-lg font-semibold">Filters</h3>

                {/* STATUS (open statuses only; closed ones are tabs) */}
                <div className="mb-4">
                  <label className="mb-1 block text-sm font-medium">Lead Status</label>
                  <select
                    className="w-full rounded border px-3 py-2"
                    value={draftFilters.status || ""}
                    onChange={(e) => setDraftFilters((prev) => ({ ...prev, status: e.target.value || undefined }))}
                  >
                    <option value="">All</option>
                    {OPEN_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* SOURCE */}
                <div className="mb-4">
                  <label className="mb-1 block text-sm font-medium">Source</label>
                  <select
                    className="w-full rounded border px-3 py-2"
                    value={draftFilters.source || ""}
                    onChange={(e) => setDraftFilters((prev) => ({ ...prev, source: e.target.value || undefined }))}
                  >
                    <option value="">All</option>
                    {SOURCE_CHOICES.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                {/* STATE + CITY */}
                <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium">State</label>
                    <select
                      className="w-full rounded border px-3 py-2"
                      value={draftFilters.state || ""}
                      onChange={(e) => {
                        const state = e.target.value || undefined;
                        setDraftFilters((prev) => {
                          const cityStillValid =
                            !prev.city || !state || locations.cities.some((c) => c.city === prev.city && c.state === state);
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
                    <label className="mb-1 block text-sm font-medium">City</label>
                    <select
                      className="w-full rounded border px-3 py-2"
                      value={draftFilters.city || ""}
                      onChange={(e) => {
                        const city = e.target.value || undefined;
                        const match = locations.cities.find((c) => c.city === city);
                        setDraftFilters((prev) => ({
                          ...prev,
                          city,
                          state: city && match && !prev.state ? match.state : prev.state,
                        }));
                      }}
                    >
                      <option value="">All cities</option>
                      {cityOptions.map((c) => (
                        <option key={`${c.city}|${c.state}`} value={c.city}>
                          {titleCase(c.city)}
                          {draftFilters.state || !c.state ? "" : `, ${titleCase(c.state)}`} ({c.count})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* CREATED RANGE */}
                <div className="mb-6">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium">Created from</label>
                      <input
                        type="date"
                        className="w-full rounded border px-3 py-2"
                        value={draftFilters.created_from || ""}
                        onChange={(e) => {
                          setDateError(null);
                          setDraftFilters((prev) => ({ ...prev, created_from: e.target.value || undefined }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium">Created to</label>
                      <input
                        type="date"
                        className="w-full rounded border px-3 py-2"
                        value={draftFilters.created_to || ""}
                        min={draftFilters.created_from || undefined}
                        onChange={(e) => {
                          setDateError(null);
                          setDraftFilters((prev) => ({ ...prev, created_to: e.target.value || undefined }));
                        }}
                      />
                    </div>
                  </div>
                  {dateError && <p className="mt-1 text-xs text-red-600">{dateError}</p>}
                </div>

                {/* ACTIONS */}
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => {
                      // Reset applies immediately: clear everything and close
                      setDraftFilters({});
                      setFilters({});
                      setDateError(null);
                      setFilterModalOpen(false);
                    }}
                    className="rounded border px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Reset
                  </button>
                  <div className="flex gap-2">
                    <button onClick={handleCancelFilter} className="rounded border px-3 py-2">
                      Cancel
                    </button>
                    <button onClick={handleApplyFilters} className="rounded bg-primary px-3 py-2 text-white">
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {askLocFor != null && (
        <AskLocationPanel target={{ context: "lead", context_id: askLocFor }} onClose={() => setAskLocFor(null)} />
      )}

      {/* ------------------------- DETAIL DRAWER ------------------------- */}
      <LeadDetailDrawer
        leadId={detailId}
        refreshKey={detailRefresh}
        onClose={() => setDetailId(null)}
        onAction={onDrawerAction}
        calling={calling}
        onDeleted={() => {
          setDetailId(null);
          reload();
        }}
      />

      {/* ------------------------- CREATE / EDIT ------------------------- */}
      <LeadFormDrawer
        open={form.open}
        lead={form.lead}
        onClose={() => setForm({ open: false, lead: null })}
        onSaved={(saved) => {
          const wasCreate = !form.lead;
          setForm({ open: false, lead: null });
          afterChange();
          if (wasCreate && saved?.id) setDetailId(saved.id);
        }}
        onOpenLead={(id) => setDetailId(id)}
      />

      {/* ------------------------- DIALOGS ------------------------- */}
      <LogActivityDialog
        open={!!logDlg}
        lead={logDlg?.lead ?? null}
        initialKind={logDlg?.kind}
        onClose={() => setLogDlg(null)}
        onDone={() => {
          setLogDlg(null);
          afterChange();
        }}
      />
      <AssignLeadDialog
        open={!!assignDlg}
        lead={assignDlg}
        onClose={() => setAssignDlg(null)}
        onDone={() => {
          setAssignDlg(null);
          afterChange();
        }}
      />
      <LeadStatusDialog
        open={!!statusDlg}
        mode={statusDlg?.mode ?? "lost"}
        lead={statusDlg?.lead ?? null}
        onClose={() => setStatusDlg(null)}
        onDone={() => {
          setStatusDlg(null);
          afterChange();
        }}
        onOpenLead={(id) => setDetailId(id)}
      />
      <LinkBookingDialog
        open={!!linkDlg}
        lead={linkDlg}
        onClose={() => setLinkDlg(null)}
        onDone={() => {
          setLinkDlg(null);
          afterChange();
        }}
      />
      <ConvertLeadDialog
        open={!!convertDlg}
        leadId={convertDlg?.id ?? null}
        lead={convertDlg?.lead ?? null}
        onClose={() => setConvertDlg(null)}
      />
    </div>
  );
};

export default LeadsPage;
