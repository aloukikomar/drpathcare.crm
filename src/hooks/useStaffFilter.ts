import { useEffect, useMemo, useState } from "react";
import { customerApi } from "../api/axios";
import type { StaffSelectOption } from "../components/StaffSelect";

/* ----------------------------------
   Shared staff filter (Dashboard, Bookings, Leads with ?for=leads)
   Source: GET /crm/dashboard/staff-options/
---------------------------------- */

export type Scope = "self" | "team";

export type StaffOptionsState = {
  canFilter: boolean;
  isViewAll: boolean;
  options: StaffSelectOption[]; // includes "All staff" first for view-all users
};

export const ALL_STAFF: StaffSelectOption = {
  id: null,
  name: "All staff",
  has_team: false,
};

const toNum = (x: unknown): number => {
  const n = typeof x === "number" ? x : parseFloat(String(x ?? ""));
  return Number.isFinite(n) ? n : 0;
};

/** Leads mode: "All" = everything the viewer can see (own + team), no staff params. */
export const ALL_LEADS: StaffSelectOption = {
  id: null,
  name: "All leads",
  has_team: false,
};

export const parseStaffOptions = (res: any, forLeads = false): {
  state: StaffOptionsState;
  defaultId: number | null;
  defaultScope: Scope;
} => {
  const isViewAll = !!res?.is_view_all;
  const canFilter = !!res?.can_filter;

  const opts: StaffSelectOption[] = (Array.isArray(res?.options) ? res.options : [])
    .filter((o: any) => o && o.id !== null && o.id !== undefined)
    .map((o: any) => ({
      id: toNum(o.id),
      name: String(o.name ?? `Staff #${o.id}`),
      role: o.role ? String(o.role) : undefined,
      has_team: !!o.has_team,
    }));

  // Leads: every viewer gets an "All" choice and starts on it, because the
  // staff filter narrows by assignee and would hide leads the viewer created
  // and handed to someone outside their team.
  const options = isViewAll ? [ALL_STAFF, ...opts] : forLeads ? [ALL_LEADS, ...opts] : opts;

  const rawDefault = res?.default?.staff_id;
  let defaultId: number | null =
    rawDefault === null || rawDefault === undefined || rawDefault === ""
      ? null
      : toNum(rawDefault);

  if (forLeads) {
    defaultId = null;
  } else if (!isViewAll && defaultId === null) {
    // non view-all users must have a concrete person selected
    defaultId = opts[0]?.id ?? null;
  }

  const defaultScope: Scope = res?.default?.scope === "team" ? "team" : "self";

  return { state: { canFilter, isViewAll, options }, defaultId, defaultScope };
};

/**
 * Loads staff options once and exposes the selection + the params to send
 * (`staff_id` + `scope`, omitted for "All staff" or when options failed to load).
 * `ready` flips to true once the options request has settled (success or failure).
 */
export function useStaffFilter(opts: { for?: "leads" } = {}) {
  const forLeads = opts.for === "leads";
  const [ready, setReady] = useState(false);
  const [staffOpts, setStaffOpts] = useState<StaffOptionsState | null>(null);
  const [staffId, setStaffId] = useState<number | null>(null);
  const [scope, setScope] = useState<Scope>("self");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await customerApi.get(
          "/crm/dashboard/staff-options/",
          forLeads ? { params: { for: "leads" } } : undefined,
        );
        if (cancelled) return;
        const { state, defaultId, defaultScope } = parseStaffOptions(res, forLeads);
        setStaffOpts(state);
        setStaffId(defaultId);
        setScope(defaultScope);
      } catch (e) {
        // fall back: no filter, callers load without staff params
        console.error("Failed to load staff options", e);
        if (!cancelled) setStaffOpts(null);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [forLeads]);

  const showStaffFilter = !!staffOpts?.canFilter && staffOpts.options.length > 0;
  const selectedOption =
    staffOpts?.options.find((o) => o.id === staffId) || null;
  const selectedHasTeam = !!selectedOption?.has_team;
  const showScopeToggle = showStaffFilter && staffId !== null && selectedHasTeam;

  // params actually sent to the API (omitted for "All staff" / no filter)
  const staffParams = useMemo((): Record<string, string | number> => {
    if (!staffOpts || staffId === null) return {};
    return { staff_id: staffId, scope: selectedHasTeam ? scope : "self" };
  }, [staffOpts, staffId, selectedHasTeam, scope]);

  const onStaffChange = (o: StaffSelectOption) => {
    setStaffId(o.id);
    setScope(o.has_team ? "team" : "self");
  };

  return {
    ready,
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
  };
}
