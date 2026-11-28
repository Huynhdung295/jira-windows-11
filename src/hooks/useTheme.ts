import { useCallback, useEffect, useState } from "react";
import { jiraApi } from "../lib/api.ts";
import { subscribePreferencesSync } from "../lib/liveSync.ts";

const STORAGE_KEY = "jira-controller-theme";

function saveLocalTheme(isDark: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, isDark ? "dark" : "light");
  } catch {
    // ignore storage quota errors
  }
}

export function useTheme() {
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    saveLocalTheme(isDark);
  }, [isDark]);

  useEffect(() => {
    return subscribePreferencesSync((prefs) => {
      const nextDark = prefs.theme === "dark";
      setIsDark(nextDark);
      saveLocalTheme(nextDark);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      saveLocalTheme(next);
      void jiraApi.updatePreferences({ theme: next ? "dark" : "light" }).catch(() => {});
      return next;
    });
  }, []);

  return {
    isDark,
    toggleTheme,
  };
}
