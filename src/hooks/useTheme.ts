import { useEffect, useRef, useState } from "react";
import {
  applyTheme,
  DARK_THEME_MEDIA_QUERY,
  getPreferredTheme,
  getStoredTheme,
  THEME_STORAGE_KEY,
} from "../utils/theme";

export function useTheme() {
  const [theme, setTheme] = useState(getPreferredTheme);
  const explicitlySelected = useRef(getStoredTheme() !== null);

  useEffect(() => {
    applyTheme(theme);
    if (explicitlySelected.current) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // The switch still works if storage is blocked or unavailable.
      }
    }
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia?.(DARK_THEME_MEDIA_QUERY);
    if (!media) return;
    const onChange = (event: MediaQueryListEvent) => {
      if (!explicitlySelected.current)
        setTheme(event.matches ? "dark" : "light");
    };
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  const toggleTheme = () => {
    explicitlySelected.current = true;
    setTheme((current) => (current === "dark" ? "light" : "dark"));
  };

  return { theme, toggleTheme };
}
