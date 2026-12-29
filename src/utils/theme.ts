export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "lightpath-theme";
export const DARK_THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";

export function getStoredTheme(): Theme | null {
  try {
    if (typeof window === "undefined") return null;
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

export function getPreferredTheme(): Theme {
  const stored = getStoredTheme();
  if (stored) return stored;
  return typeof window !== "undefined" &&
    window.matchMedia?.(DARK_THEME_MEDIA_QUERY).matches
    ? "dark"
    : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#0c1513" : "#f7f8f5");
}
