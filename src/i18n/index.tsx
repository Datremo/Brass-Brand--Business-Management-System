import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { en, mr, type StringKey } from './strings';
import { DEFAULT_CHOICE, isLang, type Lang, type LangChoice } from './lang-choice';

export type { Lang, LangChoice };
export { isLang };

/** Kept on sign-out on purpose: only the person changes their language (see lang-choice.ts). */
const KEY = 'koli-lang';
const META_KEY = 'koli-lang-meta';

function readChoice(): LangChoice {
  try {
    const stored = localStorage.getItem(KEY);
    const meta = JSON.parse(localStorage.getItem(META_KEY) ?? '{}') as Partial<LangChoice>;
    return {
      lang: isLang(stored) ? stored : 'mr',
      // A language saved before this metadata existed still counts as the person's choice.
      at: typeof meta.at === 'number' ? meta.at : isLang(stored) ? 1 : 0,
      by: typeof meta.by === 'string' ? meta.by : '',
    };
  } catch {
    return DEFAULT_CHOICE;
  }
}

function writeChoice(c: LangChoice) {
  try {
    localStorage.setItem(KEY, c.lang);
    localStorage.setItem(META_KEY, JSON.stringify({ at: c.at, by: c.by }));
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

type Vars = Record<string, string | number>;

interface I18n {
  lang: Lang;
  /** A deliberate choice by the person using the app. */
  setLang: (l: Lang) => void;
  choice: LangChoice;
  /** Apply a choice that came from the person's account (another device) without re-dating it. */
  adoptChoice: (c: LangChoice) => void;
  /** Who is signed in ('' = nobody): a choice made now belongs to them. Set by LanguageSync. */
  setOwner: (email: string) => void;
  toggle: () => void;
  t: (key: StringKey, vars?: Vars) => string;
  /** Pick the right-language label for data that carries both (member names, ceremonies…). */
  pick: (marathi: string | null | undefined, english: string | null | undefined) => string;
  formatDate: (iso: string, opts?: Intl.DateTimeFormatOptions) => string;
}

const Ctx = createContext<I18n | null>(null);

/** `{n}` inserts a value; `{n:order|orders}` picks the word for exactly one or for any other count. */
function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+):([^|}]*)\|([^}]*)\}/g, (_, k: string, one: string, many: string) => (Number(vars[k]) === 1 ? one : many)).replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<LangChoice>(readChoice);
  const lang = choice.lang;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Another tab or window changed it: follow, so every open copy of the app agrees.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === META_KEY || e.key === null) setChoice(readChoice());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const ownerRef = useRef('');
  const setOwner = useCallback((email: string) => {
    ownerRef.current = email;
  }, []);

  const setLang = useCallback((l: Lang) => {
    setChoice((cur) => {
      const next = { lang: l, at: Math.max(Date.now(), cur.at + 1), by: ownerRef.current };
      writeChoice(next);
      return next;
    });
  }, []);

  const adoptChoice = useCallback((c: LangChoice) => {
    writeChoice(c);
    setChoice(c);
  }, []);

  const value = useMemo<I18n>(() => {
    const dict = lang === 'mr' ? mr : en;
    return {
      lang,
      setLang,
      choice,
      adoptChoice,
      setOwner,
      toggle: () => setLang(lang === 'mr' ? 'en' : 'mr'),
      t: (key, vars) => interpolate(dict[key] ?? en[key] ?? key, vars),
      pick: (m, e) => (lang === 'mr' ? m || e || '' : e || m || ''),
      // Latin digits in both languages (matches the paper register); month/day names localised.
      formatDate: (iso, opts) =>
        new Date(`${iso.length === 10 ? `${iso}T00:00:00` : iso}`).toLocaleDateString(lang === 'mr' ? 'mr-IN-u-nu-latn' : 'en-IN', opts ?? { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }, [lang, setLang, choice, adoptChoice, setOwner]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const c = useContext(Ctx);
  if (!c) throw new Error('useI18n must be used inside <I18nProvider>');
  return c;
}

export type { StringKey };
