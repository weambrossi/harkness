export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "harkness-theme";

/** Light/dark from the stored choice, falling back to the system setting. */
export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): ResolvedTheme {
  if (choice === "light" || choice === "dark") return choice;
  return systemPrefersDark ? "dark" : "light";
}

/** Runs inline in <head> before paint: sets data-theme on <html>. */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var d=window.matchMedia("(prefers-color-scheme: dark)").matches;var t=c==="light"||c==="dark"?c:(d?"dark":"light");document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
