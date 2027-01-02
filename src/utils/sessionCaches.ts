// Per-user answers cached in sessionStorage (call options, tracker access).
// Cleared on login and logout so switching users never shows the last user's state.
const KEYS = ["dp_call_options_v1", "phlebo_tracker_access_v1", "dp_loc_link_since_v1"];

export function clearUserSessionCaches() {
  for (const k of KEYS) {
    try {
      sessionStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
}
