import { createContext, useContext, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createTranslator, defaultLocale, isLocale } from './translator';
import type { Locale } from './translator';

const storageKey = 'enrolment-sync-locale';
const LocaleContext = createContext<ReturnType<typeof createTranslator> & {
  locale: Locale;
  setLocale: (locale: Locale) => void;
} | null>(null);

function savedLocale(): Locale {
  try {
    const preference = localStorage.getItem(storageKey);
    return isLocale(preference) ? preference : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(savedLocale);
  const translator = useMemo(() => createTranslator(locale), [locale]);

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
    document.title = translator.t('app.title');
  }, [locale, translator]);

  function chooseLocale(next: Locale) {
    setLocale(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Switching languages still works in this session.
    }
  }

  return <LocaleContext.Provider value={{ ...translator, locale, setLocale: chooseLocale }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (context === null) throw new Error('LocaleProvider is missing.');
  return context;
}
