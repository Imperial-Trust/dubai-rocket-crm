import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { en } from "./en";
import { ar } from "./ar";

export type Lang = "en" | "ar";
type Vars = Record<string, string | number>;

const dictionaries: Record<Lang, Record<string, string>> = { en, ar };
const STORAGE_KEY = "crm.ui-language";

function readStoredLang(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

function interpolate(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

/** Arabic has six plural forms; Intl.PluralRules picks the right key suffix (zero, one, two, few, many, other). */
function pluralKey(lang: Lang, key: string, count: number) {
  const rule = new Intl.PluralRules(lang === "ar" ? "ar" : "en").select(count);
  const dict = dictionaries[lang];
  if (dict[`${key}_${rule}`]) return `${key}_${rule}`;
  return dict[`${key}_other`] ? `${key}_other` : key;
}

interface I18nValue {
  lang: Lang;
  dir: "ltr" | "rtl";
  setLang: (lang: Lang) => void;
  /** Translate a key. Falls back to English, then to `fallback`, then to the key itself. */
  t: (key: string, fallback?: string, vars?: Vars) => string;
  /** Translate a key with a count, using plural rules. `{count}` is filled in. */
  tn: (key: string, count: number, vars?: Vars) => string;
  formatNumber: (n: number) => string;
  formatAED: (n: number | null | undefined, compact?: boolean) => string;
  formatDate: (d: string | Date, opts?: Intl.DateTimeFormatOptions) => string;
  formatRelative: (d: string | Date) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [lang, setLangState] = useState<Lang>(readStoredLang);

  // A language saved on the account wins over this browser's copy.
  useEffect(() => {
    const saved = user?.user_metadata?.ui_language;
    if (saved === "ar" || saved === "en") setLangState(saved);
  }, [user]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === "ar" ? "rtl" : "ltr";
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* private mode: the choice lasts for this tab only */
    }
  }, [lang]);

  const setLang = useCallback(
    (next: Lang) => {
      setLangState(next);
      if (user) void supabase.auth.updateUser({ data: { ui_language: next } });
    },
    [user],
  );

  const value = useMemo<I18nValue>(() => {
    const locale = lang === "ar" ? "ar-AE-u-nu-latn" : "en-AE";
    const dict = dictionaries[lang];
    const t = (key: string, fallback?: string, vars?: Vars) =>
      interpolate(dict[key] ?? en[key] ?? fallback ?? key, vars);
    const nf = new Intl.NumberFormat(locale);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    return {
      lang,
      dir: lang === "ar" ? "rtl" : "ltr",
      setLang,
      t,
      tn: (key, count, vars) => t(pluralKey(lang, key, count), undefined, { count: nf.format(count), ...vars }),
      formatNumber: (n) => nf.format(n),
      formatAED: (n, compact) => {
        if (n == null || Number.isNaN(n)) return "—";
        const s = new Intl.NumberFormat(locale, {
          notation: compact ? "compact" : "standard",
          maximumFractionDigits: compact ? 1 : 0,
        }).format(n);
        return lang === "ar" ? `${s} د.إ` : `AED ${s}`;
      },
      formatDate: (d, opts) =>
        new Intl.DateTimeFormat(locale, { timeZone: "Asia/Dubai", ...(opts ?? { day: "numeric", month: "short" }) }).format(
          typeof d === "string" ? new Date(d) : d,
        ),
      formatRelative: (d) => {
        const diff = (new Date(d).getTime() - Date.now()) / 1000;
        const abs = Math.abs(diff);
        if (abs < 60) return rtf.format(Math.round(diff), "second");
        if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
        if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
        if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
        return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "Asia/Dubai" }).format(new Date(d));
      },
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
