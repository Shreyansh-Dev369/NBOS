"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "@/lib/api-client";

interface AsyncResourceState<T> {
  data: T;
  loading: boolean;
  error: string | null;
}

export function useAsyncResource<T>(
  fetcher: () => Promise<T>,
  initialData: T,
  enabled = true,
  deps: readonly unknown[] = []
) {
  const [state, setState] = useState<AsyncResourceState<T>>({
    data: initialData,
    loading: enabled,
    error: null,
  });
  const fetcherRef = useRef(fetcher);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setReloadTick((t) => t + 1);
  }, []);

  const setData = useCallback((updater: T | ((prev: T) => T)) => {
    setState((prev) => ({
      ...prev,
      data:
        typeof updater === "function"
          ? (updater as (prev: T) => T)(prev.data)
          : updater,
    }));
  }, []);

  const depsKey = JSON.stringify(deps);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    fetcherRef
      .current()
      .then((result) => {
        if (!cancelled) {
          setState({ data: result, loading: false, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error:
              err instanceof ApiClientError
                ? err.message
                : "Failed to load workspace data.",
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, reloadTick, depsKey]);

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    reload,
    setData,
  };
}
