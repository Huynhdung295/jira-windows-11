import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { jiraApi } from "../lib/api.ts";
import { subscribePreferencesSync } from "../lib/liveSync.ts";
import { en } from "./en.ts";
import { vi, type TranslationKey } from "./vi.ts";

export type Lang = "vi" | "en";

interface I18nCtx {
  lang: Lang;
  toggleLang: () => void;
  setLang: (l: Lang) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const STORAGE_KEY = "jira-controller-lang";
const I18nContext = createContext<I18nCtx | null>(null);

function saveLocalLang(next: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore storage quota errors
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "vi";
    } catch {
      return "vi";
    }
  });

  useEffect(() => {
    return subscribePreferencesSync((prefs) => {
      if (prefs.lang === "vi" || prefs.lang === "en") {
        setLangState(prefs.lang);
        saveLocalLang(prefs.lang);
      }
    });
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    saveLocalLang(next);
    void jiraApi.updatePreferences({ lang: next }).catch(() => {});
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "vi" ? "en" : "vi");
  }, [lang, setLang]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const dict = lang === "vi" ? vi : en;
      let text: string = dict[key] ?? en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replaceAll(`{${k}}`, String(v));
        }
      }
      return text;
    },
    [lang],
  );

  return (
    <I18nContext.Provider value={{ lang, toggleLang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
