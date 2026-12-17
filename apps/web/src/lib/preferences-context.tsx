"use client";

import { useCallback, useSyncExternalStore } from "react";

export type DateFormatPreference = "iso" | "short" | "eu";
export type DensityPreference = "comfortable" | "compact";
export type TimezoneDisplayPreference = "org" | "local";

export interface UserPreferences {
  sidebarCollapsed: boolean;
  dateFormat: DateFormatPreference;
  density: DensityPreference;
  timezoneDisplay: TimezoneDisplayPreference;
}

const PREFS_STORAGE_KEY = "nbos-user-prefs";
const PREFS_EVENT = "nbos-prefs-change";

const DEFAULT_PREFS: UserPreferences = {
  sidebarCollapsed: false,
  dateFormat: "iso",
  density: "comfortable",
  timezoneDisplay: "org",
};

let cachedRaw: string | null = null;
let cachedSnapshot: UserPreferences = DEFAULT_PREFS;

function readStoredPrefs(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    if (!raw) {
      cachedSnapshot = DEFAULT_PREFS;
      return cachedSnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    cachedSnapshot = {
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      dateFormat:
        parsed.dateFormat === "short" || parsed.dateFormat === "eu"
          ? parsed.dateFormat
          : "iso",
      density: parsed.density === "compact" ? "compact" : "comfortable",
      timezoneDisplay: parsed.timezoneDisplay === "local" ? "local" : "org",
    };
    return cachedSnapshot;
  } catch {
    return DEFAULT_PREFS;
  }
}

function getServerPrefs(): UserPreferences {
  return DEFAULT_PREFS;
}

function subscribePrefs(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === PREFS_STORAGE_KEY) onChange();
  };
  window.addEventListener(PREFS_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(PREFS_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function writeStoredPrefs(partial: Partial<UserPreferences>): UserPreferences {
  const next: UserPreferences = {
    ...readStoredPrefs(),
    ...partial,
  };
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(PREFS_STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedSnapshot = next;
    } catch {
      // Ignore storage errors inside sandboxed contexts.
    }
    window.dispatchEvent(new Event(PREFS_EVENT));
  }
  return next;
}

export function applyServerPreferences(
  serverPrefs: Record<string, unknown> | undefined
): void {
  if (!serverPrefs) return;
  const patch: Partial<UserPreferences> = {};
  if (typeof serverPrefs.sidebar_collapsed === "boolean") {
    patch.sidebarCollapsed = serverPrefs.sidebar_collapsed;
  }
  if (
    serverPrefs.date_format === "iso" ||
    serverPrefs.date_format === "short" ||
    serverPrefs.date_format === "eu"
  ) {
    patch.dateFormat = serverPrefs.date_format;
  }
  if (
    serverPrefs.density === "comfortable" ||
    serverPrefs.density === "compact"
  ) {
    patch.density = serverPrefs.density;
  }
  if (
    serverPrefs.timezone_display === "org" ||
    serverPrefs.timezone_display === "local"
  ) {
    patch.timezoneDisplay = serverPrefs.timezone_display;
  }
  if (Object.keys(patch).length > 0) {
    writeStoredPrefs(patch);
  }
}

export function useUserPreferences() {
  const prefs = useSyncExternalStore(
    subscribePrefs,
    readStoredPrefs,
    getServerPrefs
  );

  const updatePreferences = useCallback((partial: Partial<UserPreferences>) => {
    return writeStoredPrefs(partial);
  }, []);

  return { prefs, updatePreferences };
}

export function formatWorkspaceDate(
  input: string | Date | null | undefined,
  format: DateFormatPreference = "iso",
  timezone?: string
): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);

  const tzOpt = timezone ? { timeZone: timezone } : {};
  if (format === "iso") {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...tzOpt,
    }).format(d);
  }
  if (format === "eu") {
    return new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...tzOpt,
    }).format(d);
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...tzOpt,
  }).format(d);
}
