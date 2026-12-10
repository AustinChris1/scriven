import { type DependencyList, useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "./format";

export type Async<T> = { data: T | undefined; error: string | null; loading: boolean; reload(): void };

export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList): Async<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const live = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  useEffect(() => {
    const id = ++live.current;
    setLoading(true);
    run()
      .then((v) => id === live.current && (setData(v), setError(null)))
      .catch((e) => id === live.current && setError(errorMessage(e)))
      .finally(() => id === live.current && setLoading(false));
  }, [run, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
