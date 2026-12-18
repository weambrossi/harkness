"use client";

import { useEffect, useSyncExternalStore } from "react";
import { resolveTheme, THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

// One choice shared by every theme control on the page (sidebar, phone drawer, Settings).
const listeners = new Set<() => void>();
let unsaved: ThemeChoice | null = null; // Used only when storage is unavailable.

function read(): ThemeChoice {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice) {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", resolveTheme(choice, dark));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function select(next: ThemeChoice) {
  try {
    if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, next);
    unsaved = null;
  } catch {
    unsaved = next; // Still apply for this page view.
  }
  apply(next);
  listeners.forEach((l) => l());
}

export function useThemeChoice() {
  const choice = useSyncExternalStore<ThemeChoice>(subscribe, read, () => "system");

  // While on "system", follow OS changes live.
  useEffect(() => {
    if (choice !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice]);

  return [choice, select] as const;
}
