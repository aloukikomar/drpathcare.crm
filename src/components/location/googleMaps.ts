// Lazy loader for the Google Maps JavaScript API (map display only).
// The key comes from GET /geo/config/ at runtime. No npm dependency: the CRM
// tracks node_modules and dist/ in git, so a plain script tag keeps the repo clean.

let loading: Promise<any> | null = null;
let authFailed = false;
const listeners = new Set<() => void>();

export function onMapsAuthFailure(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function mapsAuthFailed() {
  return authFailed;
}

export function loadGoogleMaps(key: string): Promise<any> {
  const w = window as any;
  if (authFailed) return Promise.reject(new Error("Map key refused"));
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps);
  if (loading) return loading;

  // Google calls this when the key is invalid or not allowed for this site.
  w.gm_authFailure = () => {
    authFailed = true;
    listeners.forEach((cb) => cb());
  };

  loading = new Promise((resolve, reject) => {
    const cbName = "__drpcMapsReady";
    w[cbName] = () => {
      resolve(w.google.maps);
      try {
        delete w[cbName];
      } catch {
        w[cbName] = undefined;
      }
    };
    const s = document.createElement("script");
    s.src =
      "https://maps.googleapis.com/maps/api/js" +
      `?key=${encodeURIComponent(key)}&v=weekly&loading=async&libraries=marker&callback=${cbName}`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("Map failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}
