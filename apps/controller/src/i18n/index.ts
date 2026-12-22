/**
 * i18n scaffolding — flat typed dictionary + {var} interpolation, no deps.
 *
 * - `en` is canonical; other locales are `Dict` partials registered in
 *   `LOCALES` below (keys missing in a locale fall back to English).
 * - Locale pick order: saved `uq-lang` choice → navigator.languages → 'en'.
 * - `t(key, vars?)` renders a string; `useT()` is the same `t` but
 *   re-renders the component when the locale changes.
 */
import { useSyncExternalStore } from 'react';
import { en, type Dict, type Key } from './en';

export type Locale = 'en';

const LOCALES: Record<Locale, Dict> = {
  en,
};

const STORAGE_KEY = 'uq-lang';
const subs = new Set<() => void>();

function detect(): Locale {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  if (saved && saved in LOCALES) return saved as Locale;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const langs = nav?.languages?.length ? [...nav.languages] : nav ? [nav.language] : [];
  for (const l of langs) {
    const base = l?.toLowerCase().split('-')[0];
    if (base && base in LOCALES) return base as Locale;
  }
  return 'en';
}

let current: Locale = detect();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export function getLocale(): Locale { return current; }

export function setLocale(l: Locale): void {
  if (!(l in LOCALES)) return;
  current = l;
  if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, l);
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  subs.forEach(f => f());
}

export const availableLocales = Object.keys(LOCALES) as Locale[];

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = LOCALES[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** `t` that re-renders on locale change (cheap — one subscription per component). */
export function useT() {
  useSyncExternalStore(
    cb => { subs.add(cb); return () => { subs.delete(cb); }; },
    () => current,
  );
  return t;
}
