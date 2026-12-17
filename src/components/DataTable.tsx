import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, Calendar, Download, SlidersHorizontal, Plus, RefreshCw } from "lucide-react";
import { customerApi } from "../api/axios"; // adjust path to your axios file
import { DateRangePicker } from "react-date-range";
import { addDays } from "date-fns";

// required styles for react-date-range (these are GOOD looking, not ugly)
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";


// ---------- Types ----------
export type Column<T = any> = {
  key: string; // property on row OR unique identifier
  label: string;
  /** Opt-in: small icon shown before the header label (e.g. a lucide-react icon). */
  icon?: React.ComponentType<{ className?: string }>;
  width?: string;
  sort_allowed?: boolean;
  // If API uses a different ordering key (e.g. user__email), set orderKey
  orderKey?: string;
  // render receives whole row
  render?: (row: T) => React.ReactNode;
};

type ApiPaginated<T> = {
  count: number;
  next?: string | null;
  previous?: string | null;
  results: T[];
};

type ApiListResponse<T> = ApiPaginated<T> | T[] | { data?: T[]; total?: number | null };

export type DataTableProps<T = any> = {
  // ✅ NEW
  showDateRange?: boolean;
  /** Opt-in: grey out the date-range button (still clickable) with this tooltip, e.g. when another filter overrides it. */
  dateRangeMutedHint?: string;
  dateFromParam?: string;
  dateToParam?: string;
  scroll_y?: boolean;
  header?: string;
  subheader?: string | null;
  apiUrl: string; // e.g. "bookings/"
  columns: Column<T>[];
  showSearch?: boolean;
  showFilter?: boolean;
  showDownload?: boolean;
  showAdd?: boolean;
  extraParams?: Record<string, any>;
  pageSizeOptions?: number[];
  defaultPageSize?: number;
  onFilterClick?: () => void;
  onDownloadClick?: () => void;
  onAddClick?: () => void;
  onRowClick?: (row: T) => void;
  onRefresh?: () => void;
  // ✅ NEW
  rowBgColor?: (row: T) => string | null;
  /** Opt-in: Tailwind left-border colour class per row (e.g. "border-l-blue-400"), drawn as a 4px accent on the row's first cell. */
  rowAccentColor?: (row: T) => string | null;
  /**
   * Opt-in: per-row hover background. Return literal Tailwind classes (so they
   * are compiled): `row` for the <tr> (e.g. "hover:bg-blue-50") and `cell` for
   * pinned cells (e.g. "group-hover:bg-blue-50"). Default hover is grey.
   */
  rowHoverClasses?: (row: T) => { row: string; cell: string } | null;
  /**
   * Opt-in: called with the exact query params of every list request (search,
   * date range, ordering, page, extraParams), so a page can fetch related data
   * (e.g. filter-option counts) with the same filters.
   */
  onQueryChange?: (params: Record<string, any>) => void;
  /** Opt-in: number of active filters, shown as a badge on the Filter button (0 = no badge). */
  activeFilterCount?: number;
  /** Opt-in: grid lines between all rows and columns (tabular look). */
  bordered?: boolean;
  /** Opt-in: tighter cell padding for shorter rows. */
  dense?: boolean;
  /** Opt-in header look: "brand" = purple column icons, semibold dark-grey labels, purple arrow on the sorted column. */
  headerVariant?: "default" | "brand";
  initialSearch?: string;
  className?: string;
  emptyMessage?: string;

  // ---- Opt-in extras (all default off; other pages are unaffected) ----
  /** Pin the last column (e.g. actions) to the right while scrolling horizontally. */
  stickyLastColumn?: boolean;
  /** Show a checkbox column for selecting rows on the current page. */
  selectable?: boolean;
  /** Controlled selection (ids from getRowId). Omit for internal state. */
  selectedIds?: Array<string | number>;
  /** Fired on every selection change, incl. auto-clear on page/search/filter/date/order change or reload. */
  onSelectionChange?: (ids: Array<string | number>, rows: T[]) => void;
  /** Row id for selection (default: row.id). */
  getRowId?: (row: T) => string | number;
  /** Extra controls rendered at the start of the toolbar (e.g. staff filter). */
  toolbarExtra?: React.ReactNode;
  /** Content rendered between the toolbar and the table (e.g. a selection bar). */
  aboveTable?: React.ReactNode;
  /** When false, the table shows its loading state and does not fetch yet (default true). */
  ready?: boolean;
  /**
   * Opt-in compact layout: title + toolbar share one row on wide screens, 36px-tall
   * controls, icon-only Filter/Download/Refresh (with title/aria-label), slimmer pagination.
   */
  compact?: boolean;
  /** Opt-in: Tailwind max-height classes for the scroll area (replaces the default 68vh). */
  scrollAreaClassName?: string;
  /** Opt-in: content rendered at the start of the pagination row (e.g. a selection bar). */
  footerStart?: React.ReactNode;
  /** Opt-in: when this value changes the table goes back to page 1 (e.g. a view tab switch). */
  resetPageKey?: string | number;
};

// ---------- Component ----------
export default function DataTable<T = any>({
  // ✅ NEW
  showDateRange = false,
  dateRangeMutedHint,
  dateFromParam = "date_from",
  dateToParam = "date_to",

  header,
  subheader,
  scroll_y,
  apiUrl,
  columns,
  showSearch = true,
  showFilter = true,
  showDownload = false,
  showAdd = true,
  extraParams = {},
  pageSizeOptions = [10, 25, 50],
  defaultPageSize = 10,
  onFilterClick,
  onDownloadClick,
  onAddClick,
  onRowClick,
  rowBgColor,   // ✅ NEW
  rowAccentColor,
  rowHoverClasses,
  onQueryChange,
  activeFilterCount = 0,
  bordered = false,
  dense = false,
  headerVariant = "default",
  onRefresh,
  initialSearch = "",
  className,
  emptyMessage = "No records found",
  stickyLastColumn = false,
  selectable = false,
  selectedIds,
  onSelectionChange,
  getRowId,
  toolbarExtra,
  aboveTable,
  ready = true,
  compact = false,
  scrollAreaClassName,
  footerStart,
  resetPageKey,
}: DataTableProps<T>) {
  // table state
  const [page, setPage] = useState<number>(0); // 0-indexed UI
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [searchTerm, setSearchTerm] = useState<string>(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [orderingKey, setOrderingKey] = useState<string | null>(null);
  const [orderingDir, setOrderingDir] = useState<"asc" | "desc">("asc");
  const [data, setData] = useState<T[]>([]);
  const [count, setCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(!ready);
  const [error, setError] = useState<string | null>(null);

  // opt-in: back to page 1 when resetPageKey changes (adjusted during render, no extra fetch)
  const [prevResetKey, setPrevResetKey] = useState(resetPageKey);
  if (prevResetKey !== resetPageKey) {
    setPrevResetKey(resetPageKey);
    setPage(0);
  }

  // const [dateFrom, setDateFrom] = useState<string>("");
  // const [dateTo, setDateTo] = useState<string>("");

  const [showCalendar, setShowCalendar] = useState(false);

  const today = new Date();
  const isMobile = window.innerWidth < 640;

  const [range, setRange] = useState([
    {
      startDate: today,
      endDate: today,
      key: "selection",
    },
  ]);

  const [tempRange, setTempRange] = useState(range);


  // ---------- Row selection (opt-in, current page only) ----------
  const [internalSelected, setInternalSelected] = useState<Array<string | number>>([]);
  const selected = selectedIds ?? internalSelected;
  const rowIdOf = (row: T): string | number =>
    getRowId ? getRowId(row) : (row as any)?.id;

  const updateSelection = (ids: Array<string | number>, rows: T[]) => {
    if (selectedIds === undefined) setInternalSelected(ids);
    onSelectionChange?.(ids, rows);
  };

  // keep latest values for the auto-clear effect without re-running it
  const selectionRef = useRef({ selected, updateSelection });
  // latest onQueryChange without making it a fetch-effect dependency
  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;
  selectionRef.current = { selected, updateSelection };

  // debounce search
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(id);
  }, [searchTerm]);

  // compute ordering param (DRF: ordering or -ordering)
  const orderingParam = useMemo(() => {
    if (!orderingKey) return undefined;
    return orderingDir === "asc" ? orderingKey : `-${orderingKey}`;
  }, [orderingKey, orderingDir]);

  // ensure trailing slash for DRF style endpoints
  const normalizedApiUrl = apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`;

  // fetch
  useEffect(() => {
    if (!ready) {
      setLoading(true);
      return;
    }

    let cancelled = false;

    // selection is per page/query: clear it whenever the query changes or reloads
    if (selectable && selectionRef.current.selected.length > 0) {
      selectionRef.current.updateSelection([], []);
    }

    const fetchData = async () => {
      setLoading(true);
      setError(null);

      const params: Record<string, any> = {
        page: page + 1, // server 1-indexed
        page_size: pageSize,
        search: debouncedSearch || "",
        ...extraParams,
      };

      if (orderingParam) params.ordering = orderingParam;

      // ✅ NEW: date range
      if (
        showDateRange &&
        range[0]?.startDate &&
        range[0]?.endDate
      ) {
        const formatDate = (date: Date) =>
          date.getFullYear() +
          "-" +
          String(date.getMonth() + 1).padStart(2, "0") +
          "-" +
          String(date.getDate()).padStart(2, "0");

        params[dateFromParam] = formatDate(range[0].startDate);
        params[dateToParam] = formatDate(range[0].endDate);
      }

      onQueryChangeRef.current?.({ ...params });


      try {
        // NOTE: customerApi is typed so that .get<T> returns Promise<T> (see your axios setup)
        const res = await customerApi.get<ApiListResponse<T>>(normalizedApiUrl, { params });

        // runtime-safe handling for multiple backend shapes
        let items: T[] = [];
        let total = 0;

        if (Array.isArray(res)) {
          // backend returned raw array
          items = res as T[];
          total = items.length;
        } else if ((res as ApiPaginated<T>).results) {
          const pag = res as ApiPaginated<T>;
          items = pag.results ?? [];
          total = pag.count ?? items.length;
        } else if ((res as any).data) {
          items = (res as any).data ?? [];
          total = (res as any).total ?? items.length;
        } else {
          // fallback: try to interpret as any[] or empty
          items = (res as any) ?? [];
          total = Array.isArray(items) ? items.length : 0;
        }

        if (!cancelled) {
          setData(items);
          setCount(total);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error("DataTable fetch error:", err);
          setError(err?.serverMessage || "Failed to load data");
          setData([]);
          setCount(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
    // Intentional dependencies: when extraParams shape changes, reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, normalizedApiUrl, page, pageSize, debouncedSearch, orderingParam, JSON.stringify(range), JSON.stringify(extraParams)]);

  // handle column sort: use column.orderKey if provided else column.key
  const handleSort = (col: Column<T>) => {
    if (!col.sort_allowed) return;
    const key = col.orderKey ?? col.key;
    if (orderingKey === key) {
      setOrderingDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrderingKey(key);
      setOrderingDir("asc");
    }
    setPage(0);
  };

  const formatRangeLabel = () => {
    const r = range[0];

    const from = r.startDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const to = r.endDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    return from === to ? from : `${from} – ${to}`;
  };


  // UI helpers
  const showSearchBox = showSearch;
  const showFilterBtn = showFilter && typeof onFilterClick === "function";
  const showDownloadBtn = showDownload && typeof onDownloadClick === "function";
  const showAddBtn = showAdd && typeof onAddClick === "function";

  // small helper to render cell value
  const renderCell = (col: Column<T>, row: T) => {
    try {
      return col.render ? col.render(row) : String((row as any)[col.key] ?? "—");
    } catch (e) {
      return "—";
    }
  };

  // selection helpers
  const selectedSet = new Set(selected.map(String));
  const pageIds = data.map((r) => rowIdOf(r));
  const selectedOnPage = pageIds.filter((id) => selectedSet.has(String(id))).length;
  const allOnPageSelected = data.length > 0 && selectedOnPage === data.length;
  const someOnPageSelected = selectedOnPage > 0 && !allOnPageSelected;

  const toggleRow = (row: T) => {
    const id = rowIdOf(row);
    const next = selectedSet.has(String(id))
      ? data.filter((r) => selectedSet.has(String(rowIdOf(r))) && String(rowIdOf(r)) !== String(id))
      : data.filter((r) => selectedSet.has(String(rowIdOf(r))) || String(rowIdOf(r)) === String(id));
    updateSelection(next.map(rowIdOf), next);
  };

  const toggleAllOnPage = () => {
    if (allOnPageSelected) updateSelection([], []);
    else updateSelection(data.map(rowIdOf), [...data]);
  };

  const totalCols = columns.length + (selectable ? 1 : 0);
  const lastColIdx = columns.length - 1;
  // Cell styling (opt-in bordered/dense; defaults keep the original look)
  const cellPad = dense ? "px-3 py-1.5" : "px-4 py-3";
  const headPad = dense ? "px-3 py-2" : "px-4 py-3";
  const checkPad = dense ? "px-2 py-1.5" : "px-2 py-3";
  const grid = bordered ? " border-b border-r border-gray-200 last:border-r-0" : "";
  // Dense rows centre everything vertically (avatars, two-line cells, checkboxes line up).
  const vAlign = dense ? "align-middle" : "align-top";
  // Checkbox column: fixed width, box centred, whole cell clickable.
  const checkCell = "w-10 min-w-[2.5rem] px-0 text-center";
  // Header look (default keeps the original grey header for other pages).
  const brandHead = headerVariant === "brand";
  const headBg = "bg-gray-50"; // same background for both variants; "brand" changes text, icons and line
  const headText = brandHead ? "font-semibold text-gray-700" : "font-medium text-gray-600";
  const headIcon = brandHead ? "text-[#635bff]" : "text-gray-400";
  const headLine = ""; // brand variant keeps the normal header border
  // Checkbox column stays pinned on the left while the table scrolls sideways.
  const STICKY_LEFT = "sticky left-0 shadow-[inset_-1px_0_0_#e5e7eb,6px_0_8px_-6px_rgba(0,0,0,0.18)]";
  const checkLabel = "flex h-full min-h-[1.75rem] w-full cursor-pointer items-center justify-center";
  const STICKY_SHADOW =
    "sticky right-0 shadow-[inset_1px_0_0_#e5e7eb,-6px_0_8px_-6px_rgba(0,0,0,0.18)]";

  const getHoverBg = (bg?: string | null) => {
    console.log("in")
    if (!bg) return "hover:bg-gray-50";

    // convert bg-blue-100 → hover:bg-blue-200
    const match = bg.match(/bg-(.+)-(\d+)/);
    if (!match) return "hover:bg-gray-50";

    const [, color, shade] = match;
    const nextShade = Math.min(Number(shade) + 100, 900);
    console.log(`hover:bg-${color}-${nextShade}`)
    return `hover:bg-${color}-${nextShade}`;
  };

  return (
    <div className={className}>
      {/* Header */}
      <div className={compact ? "mb-2" : "mb-4"}>
        <div className={compact
          ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          : "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"}>
          {/* <div className="flex items-center gap-3">
            {header && <h3 className="text-lg font-semibold">{header}</h3>}
          </div> */}

          {header && compact && (
            <h2
              className="min-w-0 truncate text-lg font-semibold leading-tight text-gray-900"
              title={subheader || undefined}
            >
              {header}
            </h2>
          )}

          {header && !compact && (
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">{header}</h2>
              {subheader &&
                <p className="text-gray-600">{subheader}</p>
              }
            </div>
          )}


          <div className={compact
            ? "flex flex-wrap items-center gap-2 w-full min-w-0 lg:w-auto lg:flex-1 lg:justify-end"
            : `flex flex-col sm:flex-row w-full sm:w-auto gap-2 items-stretch sm:items-center sm:justify-end${toolbarExtra ? " sm:flex-wrap" : ""}`}>

            {toolbarExtra}

            {/* ================= DATE RANGE ================= */}
            <div className={compact
              ? `relative order-1 min-w-0 flex-1 sm:order-none sm:flex-none${showDateRange ? "" : " hidden"}`
              : "relative w-full sm:w-auto"}>
              {showDateRange && (
                <div>
                  <button
                    onClick={() => setShowCalendar((v) => !v)}
                    title={dateRangeMutedHint || (compact ? `Date range: ${formatRangeLabel()}` : undefined)}
                    className={compact
                      ? `w-full sm:w-auto h-9 px-3 border rounded-md text-sm flex items-center gap-2 bg-white hover:bg-gray-50 min-w-0${dateRangeMutedHint ? " opacity-50 line-through decoration-gray-400" : ""}`
                      : `
                          w-full sm:w-auto
                          px-3 py-2
                          border rounded-md text-sm
                          flex items-center justify-between
                          gap-2 bg-white hover:bg-gray-50
                          min-w-0 sm:min-w-[210px]
                        `}
                  >
                    <div className="flex items-center gap-2 text-gray-700 truncate">
                      <Calendar className="w-4 h-4 text-gray-600 shrink-0" />
                      <span className="truncate">{formatRangeLabel()}</span>
                    </div>
                  </button>

                  {showCalendar && (
                    <>
                      {/* 🔹 MOBILE BACKDROP */}
                      <div
                        className={`fixed inset-0 bg-black/40 z-40 ${compact ? "lg:hidden" : "sm:hidden"}`}
                        onClick={() => setShowCalendar(false)}
                      />

                      {/* 🔹 CALENDAR */}
                      <div
                        className={`
                          fixed inset-x-2 bottom-2 z-50
                          ${compact
                            // compact toolbars wrap, so the button may sit mid-row below lg: use the bottom sheet until lg
                            ? "max-h-[calc(100dvh-1rem)] overflow-auto lg:absolute lg:right-0 lg:top-full lg:mt-2 lg:inset-x-auto lg:bottom-auto lg:max-h-none lg:overflow-visible"
                            : "sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:inset-x-auto"}
                          bg-white shadow-xl border rounded-lg ${!isMobile ? "" : "[&_.rdrDefinedRangesWrapper]:hidden"}
                        `}
                      >
                        <DateRangePicker
                          ranges={tempRange}
                          onChange={(item) => setTempRange([item.selection])}
                          moveRangeOnFirstSelection={false}
                          showSelectionPreview
                          // months={isMobile ? 1 : 2}
                          // direction={isMobile ? "vertical" : "horizontal"}
                          rangeColors={["#635bff"]}
                          showMonthAndYearPickers={!isMobile}
                        />


                        {/* Footer */}
                        <div className="flex justify-end gap-2 p-3 border-t">
                          <button
                            onClick={() => {
                              const todayRange = [
                                {
                                  startDate: today,
                                  endDate: today,
                                  key: "selection",
                                },
                              ];
                              setTempRange(todayRange);
                              setRange(todayRange);
                              setPage(0);
                              setShowCalendar(false);
                            }}
                            className="text-sm text-gray-600"
                          >
                            Clear
                          </button>

                          <button
                            onClick={() => {
                              setRange(tempRange);   // ✅ COMMIT selection
                              setPage(0);            // ✅ reset pagination
                              setShowCalendar(false);
                            }}
                            className="px-4 py-1.5 text-sm bg-[#635bff] text-white rounded-md"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>


            {/* ================= SEARCH ================= */}
            {showSearchBox && (
              <div className={compact ? "relative order-3 min-w-[8rem] basis-full sm:order-none sm:basis-auto sm:flex-none sm:w-44" : "relative w-full sm:w-56"}>
                <input
                  role="searchbox"
                  aria-label="Search"
                  type="search"
                  placeholder="Search..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(0);
                  }}
                  className={`pl-9 pr-3 ${compact ? "h-9" : "py-2"} rounded-md border border-gray-200 text-sm w-full`}
                />
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              </div>
            )}

            {/* ================= ACTION BUTTONS (compact) ================= */}
            {compact && (showDownloadBtn || showFilterBtn || showAddBtn || onRefresh) && (
              <div className="order-2 flex shrink-0 gap-2 sm:order-none">
                {showDownloadBtn && (
                  <button
                    onClick={onDownloadClick}
                    title="Download"
                    aria-label="Download"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-green-400 bg-white text-green-700 hover:bg-green-50"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                )}
                {showFilterBtn && (
                  <button
                    onClick={onFilterClick}
                    title={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : "Filter"}
                    aria-label={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : "Filter"}
                    className={`relative h-9 w-9 inline-flex items-center justify-center rounded-md border hover:bg-gray-50 ${activeFilterCount > 0 ? "border-[#635bff] bg-[#635bff]/5 text-[#635bff]" : "bg-white text-gray-700"}`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    {activeFilterCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#635bff] text-white text-[10px] font-semibold leading-[18px] text-center ring-2 ring-white">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                )}
                {onRefresh && (
                  <button
                    onClick={() => {
                      setPage(0);
                      onRefresh();
                    }}
                    title="Refresh"
                    aria-label="Refresh"
                    className="h-9 w-9 hidden sm:inline-flex items-center justify-center rounded-md border bg-white text-gray-700 hover:bg-gray-50"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
                {showAddBtn && (
                  <button
                    onClick={onAddClick}
                    title="Add"
                    aria-label="Add"
                    className="h-9 min-w-9 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#635bff] text-white text-sm hover:opacity-90"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="hidden sm:inline">Add</span>
                  </button>
                )}
              </div>
            )}

            {/* ================= ACTION BUTTONS ================= */}
            {!compact && (
            <div className="flex gap-2 w-full sm:w-auto">
              {showDownloadBtn && (
                <button
                  onClick={onDownloadClick}
                  className="px-3 py-2 border rounded-md text-sm w-full sm:w-auto border-green-400"
                >
                  Download
                </button>
              )}
              {showFilterBtn && (
                <button
                  onClick={onFilterClick}
                  className={`px-3 py-2 border rounded-md text-sm w-full sm:w-auto inline-flex items-center justify-center gap-1.5 ${activeFilterCount > 0 ? "border-[#635bff] text-[#635bff]" : ""}`}
                >
                  Filter
                  {activeFilterCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#635bff] text-white text-[10px] font-semibold leading-[18px] text-center">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              )}

              {showAddBtn && (
                <button
                  onClick={onAddClick}
                  className="px-3 py-2 bg-[#635bff] text-white rounded-md text-sm w-full sm:w-auto"
                >
                  Add
                </button>
              )}

              {onRefresh && (
                <button
                  onClick={() => {
                    setPage(0);
                    onRefresh();
                  }}
                  className="px-3 py-2 border rounded-md text-sm hidden sm:inline-block"
                >
                  Refresh
                </button>
              )}
            </div>
            )}
          </div>

        </div>
      </div>

      {aboveTable}

      {/* Table container */}
      <div className="bg-white border rounded-md shadow-sm">
        {/* Horizontal scroll */}
        <div className="overflow-x-auto">
          {/* Vertical scroll (68vh by default; pages may opt in to their own max-height classes) */}
          <div
            className={scrollAreaClassName ? `overflow-y-auto ${scrollAreaClassName}` : "overflow-y-auto"}
            style={scrollAreaClassName ? undefined : { maxHeight: "68vh" }}
          >
            <table
              className={`${scroll_y ? "min-w-max" : "min-w-full"} ${bordered ? "border-separate border-spacing-0" : "divide-y divide-gray-100"}`}
            >
              <thead className={`${headBg} sticky top-0 z-10`}>
                <tr>
                  {selectable && (
                    <th className={`${checkCell} ${STICKY_LEFT} z-20 ${headBg} ${headPad.replace(/px-\d+/, "px-0")} align-middle${grid}${headLine}${rowAccentColor ? " border-l-4 border-l-transparent" : ""}`}>
                      <label className={checkLabel}>
                        <input
                          type="checkbox"
                          aria-label="Select all rows on this page"
                          className="w-4 h-4 cursor-pointer accent-[#635bff]"
                          checked={allOnPageSelected}
                          disabled={loading || data.length === 0}
                          ref={(el) => {
                            if (el) el.indeterminate = someOnPageSelected;
                          }}
                          onChange={toggleAllOnPage}
                        />
                      </label>
                    </th>
                  )}
                  {columns.map((col, colIdx) => {
                    const isActive = orderingKey === (col.orderKey ?? col.key);
                    const isSticky = stickyLastColumn && colIdx === lastColIdx;
                    return (
                      <th
                        key={col.key}
                        style={{ width: col.width }}
                        className={`${headPad} text-left text-sm ${headText}${grid}${headLine} ${col.sort_allowed ? "cursor-pointer select-none" : ""
                          }${isSticky ? ` ${STICKY_SHADOW} z-20 ${headBg}` : ""}`}
                        onClick={() => handleSort(col)}
                      >
                        <div className="inline-flex items-center gap-2">
                          {col.icon && <col.icon className={`h-3.5 w-3.5 shrink-0 ${headIcon}`} aria-hidden />}
                          <span>{col.label}</span>
                          {col.sort_allowed && (
                            <span className={`text-xs ${isActive && brandHead ? "text-[#635bff]" : "text-gray-400"}`} aria-hidden>
                              {isActive ? (orderingDir === "asc" ? "▲" : "▼") : "⇅"}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {loading ? (

                  <>
                    {/* Skeleton Loading Rows */}
                    {dense ? (
                      // Dense tables size columns to their content, so skeleton bars get
                      // explicit widths (else columns collapse), one row per expected row,
                      // and the same accent edge / checkbox / action-icon shapes as real rows.
                      [...Array(Math.min(pageSize, 25))].map((_, i) => (
                        <tr key={i} className="animate-pulse">
                          {selectable && (
                            <td className={`${checkCell} ${STICKY_LEFT} z-[5] bg-white ${checkPad.replace(/px-\d+/, "px-0")} align-middle${grid}${rowAccentColor ? " border-l-4 border-l-gray-200" : ""}`}>
                              <div className="mx-auto h-4 w-4 rounded bg-gray-200" />
                            </td>
                          )}
                          {columns.map((col, colIdx) => {
                            const isLast = colIdx === lastColIdx;
                            const accent = !selectable && colIdx === 0 && rowAccentColor ? " border-l-4 border-l-gray-200" : "";
                            const widths = ["w-24", "w-20", "w-28", "w-16", "w-20", "w-14", "w-24", "w-12"];
                            return (
                              <td
                                key={col.key}
                                className={`${cellPad}${grid}${accent}${stickyLastColumn && isLast ? ` ${STICKY_SHADOW} z-[5] bg-white` : ""}`}
                              >
                                {stickyLastColumn && isLast ? (
                                  <div className="flex items-center gap-1.5">
                                    {[...Array(5)].map((__, k) => (
                                      <div key={k} className="h-5 w-5 rounded-md bg-gray-200" />
                                    ))}
                                  </div>
                                ) : (
                                  <div className="space-y-1.5 py-0.5">
                                    <div className={`h-3 rounded bg-gray-200 ${widths[(colIdx + i) % widths.length]}`} />
                                    {colIdx % 3 === 1 && <div className="h-2.5 w-14 rounded bg-gray-100" />}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    ) : [...Array(10)].map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        {selectable && (
                          <td className={`w-10 ${checkPad}${grid}`}>
                            <div className="h-3 w-4 bg-gray-200 rounded"></div>
                          </td>
                        )}
                        {columns.map((col, colIdx) => (
                          <td
                            key={col.key}
                            className={`${cellPad}${grid}${stickyLastColumn && colIdx === lastColIdx ? ` ${STICKY_SHADOW} z-[5] bg-white` : ""}`}
                          >
                            <div className="h-3 w-full bg-gray-200 rounded"></div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </>

                ) : data.length === 0 ? (
                  <tr>
                    <td colSpan={totalCols} className="py-6 text-center text-sm text-gray-500">
                      {error ? <span className="text-red-500">{error}</span> : emptyMessage}
                    </td>
                  </tr>
                ) : (
                  data.map((row, idx) => {
                    const rowBg = rowBgColor?.(row) ?? "";
                    const hover = rowHoverClasses?.(row) || null;
                    const rowHover = hover?.row || "hover:bg-gray-200";
                    const cellHover = hover?.cell || "group-hover:bg-gray-200";
                    const rowAccent = rowAccentColor ? `border-l-4 ${rowAccentColor(row) || "border-l-transparent"}` : "";
                    const rowId = selectable ? rowIdOf(row) : undefined;
                    const isSelected = selectable && selectedSet.has(String(rowId));
                    return (
                    <tr
                      key={(row as any).id ?? idx}
                      onClick={() => onRowClick?.(row)}
                      className={[
                        `transition-colors ${rowHover}`,
                        stickyLastColumn || selectable ? "group" : "",
                        onRowClick ? "cursor-pointer" : "",
                        rowBg,
                        isSelected ? "!bg-indigo-50" : "",
                        //getHoverBg(rowBgColor?.(row)),
                      ].join(" ")}
                    >
                      {selectable && (
                        <td
                          className={`${checkCell} ${STICKY_LEFT} z-[5] ${isSelected ? "!bg-indigo-50" : `${rowBg || "bg-white"} ${cellHover}`} ${checkPad.replace(/px-\d+/, "px-0")} ${vAlign} ${rowAccent}${grid}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <label className={checkLabel}>
                            <input
                              type="checkbox"
                              aria-label="Select row"
                              className="w-4 h-4 cursor-pointer accent-[#635bff]"
                              checked={isSelected}
                              onChange={() => toggleRow(row)}
                            />
                          </label>
                        </td>
                      )}
                      {columns.map((col, colIdx) => (
                        <td
                          key={col.key}
                          className={`${cellPad} text-sm ${vAlign}${grid}${!selectable && colIdx === 0 && rowAccent ? ` ${rowAccent}` : ""}${stickyLastColumn && colIdx === lastColIdx
                            ? ` ${STICKY_SHADOW} z-[5] ${isSelected ? "!bg-indigo-50" : `${rowBg || "bg-white"} ${cellHover}`}`
                            : ""}`}
                        >
                          {renderCell(col, row)}
                        </td>
                      ))}
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pagination */}
      <div className={compact
        ? "mt-2 flex flex-wrap items-center gap-x-3 gap-y-2"
        : "mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"}>
        {footerStart}
        <div className={compact ? "text-sm text-gray-600 whitespace-nowrap" : "text-sm text-gray-600"}>
          Showing <span className="font-medium">{Math.min(page * pageSize + 1, count)}</span> to{" "}
          <span className="font-medium">{Math.min((page + 1) * pageSize, count)}</span> of{" "}
          <span className="font-medium">{count}</span>
        </div>

        <div className={compact ? "flex items-center gap-2 ml-auto" : "flex items-center gap-2 w-full sm:w-auto"}>
          <select
            value={pageSize}
            onChange={(e) => {
              const s = Number(e.target.value);
              setPageSize(s);
              setPage(0);
            }}
            className={compact ? "h-8 border px-2 rounded-md text-sm bg-white" : "border px-2 py-1 rounded-md text-sm w-full sm:w-auto"}
            aria-label="Rows per page"
          >
            {pageSizeOptions.map((s) => (
              <option key={s} value={s}>
                {s} / page
              </option>
            ))}
          </select>

          <div className={compact ? "flex items-center gap-1" : "flex items-center gap-2 ml-auto sm:ml-0"}>
            <button
              onClick={() => setPage(Math.max(0, page - 1))}
              disabled={page === 0}
              className={compact ? "h-8 px-3 border rounded bg-white disabled:opacity-50 text-sm" : "px-3 py-1 border rounded disabled:opacity-50 text-sm"}
              aria-label="Previous page"
            >
              Prev
            </button>

            <span className={compact ? "min-w-[2rem] px-1 text-center text-sm" : "px-3 py-1 text-sm"}>{page + 1}</span>

            <button
              onClick={() => setPage(Math.min(Math.ceil(count / pageSize) - 1, page + 1))}
              disabled={(page + 1) * pageSize >= count}
              className={compact ? "h-8 px-3 border rounded bg-white disabled:opacity-50 text-sm" : "px-3 py-1 border rounded disabled:opacity-50 text-sm"}
              aria-label="Next page"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div >
  );
}
