// Visibility-gated polling (geo phase 2, plan 5):
// - polls every `intervalMs` only while `enabled` and the tab is visible;
// - after 5 minutes with no change (same `signature`) it backs off to 60 s;
// - a hidden tab stops polling; becoming visible fetches at once.
import { useCallback, useEffect, useRef, useState } from "react";

interface Options<T> {
  enabled: boolean;
  intervalMs: number;
  /** A string that changes when the data changes (e.g. the latest timestamps). */
  signature?: (data: T) => string;
  idleAfterMs?: number;
  idleIntervalMs?: number;
  /** false = stop scheduling (e.g. the server said poll:false); refresh() or a tab return fetch once more. */
  keepPolling?: (data: T) => boolean;
}

const isHidden = () => document.visibilityState === "hidden";

export function useLivePoll<T>(fetcher: () => Promise<T>, deps: unknown[], opts: Options<T>) {
  const { enabled, intervalMs, signature, idleAfterMs = 5 * 60 * 1000, idleIntervalMs = 60 * 1000 } = opts;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const sigRef = useRef(signature);
  sigRef.current = signature;
  const keepRef = useRef(opts.keepPolling);
  keepRef.current = opts.keepPolling;
  const stopped = useRef(false);

  const timer = useRef<number | null>(null);
  const lastSig = useRef<string | null>(null);
  const lastChange = useRef(Date.now());
  const inFlight = useRef(false);
  const gen = useRef(0);

  const clear = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const run = useCallback(async (myGen: number) => {
    clear();
    if (isHidden()) return;
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const d = await fetcherRef.current();
      if (myGen !== gen.current) return;
      const sig = sigRef.current ? sigRef.current(d) : JSON.stringify(d);
      if (sig !== lastSig.current) {
        lastSig.current = sig;
        lastChange.current = Date.now();
      }
      stopped.current = keepRef.current ? !keepRef.current(d) : false;
      setData(d);
      setError(null);
    } catch (e) {
      if (myGen === gen.current) setError(e);
    } finally {
      inFlight.current = false;
      if (myGen === gen.current) {
        setLoading(false);
        if (!isHidden() && !stopped.current) {
          const idle = Date.now() - lastChange.current > idleAfterMs;
          timer.current = window.setTimeout(() => run(myGen), idle ? idleIntervalMs : intervalMs);
        }
      }
    }
  }, [intervalMs, idleAfterMs, idleIntervalMs]);

  useEffect(() => {
    gen.current += 1;
    const myGen = gen.current;
    clear();
    inFlight.current = false;
    if (!enabled) return;
    lastSig.current = null;
    lastChange.current = Date.now();
    setLoading(true);
    setData(null);
    setError(null);
    run(myGen);
    const onVis = () => {
      if (isHidden()) clear();
      else {
        lastChange.current = Date.now(); // a returning viewer gets the fast rate again
        run(myGen);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      gen.current += 1;
      clear();
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, run, ...deps]);

  const refresh = useCallback(() => {
    lastChange.current = Date.now();
    run(gen.current);
  }, [run]);

  return { data, error, loading, refresh };
}
