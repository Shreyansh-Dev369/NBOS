"use client";

import { useCallback, useSyncExternalStore } from "react";

export type NbosTheme = "light" | "dark";

const THEME_STORAGE_KEY = "nbos-theme";
const THEME_EVENT = "nbos-theme-change";

function readStoredTheme(): NbosTheme {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark"
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

function subscribeTheme(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) onChange();
  };
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function getServerTheme(): NbosTheme {
  return "light";
}

export function applyThemeAttribute(next: NbosTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage errors inside sandboxed environments.
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function useTheme() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readStoredTheme,
    getServerTheme
  );

  const setTheme = useCallback((next: NbosTheme) => {
    applyThemeAttribute(next);
  }, []);

  const toggleTheme = useCallback(() => {
    applyThemeAttribute(readStoredTheme() === "dark" ? "light" : "dark");
  }, []);

  return { theme, setTheme, toggleTheme };
}
