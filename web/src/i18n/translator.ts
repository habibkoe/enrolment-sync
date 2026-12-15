import en from './en.json';
import id from './id.json';

export const defaultLocale = 'en';
export const locales = ['en', 'id'] as const;
export type Locale = typeof locales[number];
export type MessageKey = keyof typeof en;
export type MessageParameters = Readonly<Record<string, string | number>>;
type PluralKey = {
  [Key in MessageKey]: Key extends `${infer Base}.one`
    ? `${Base}.other` extends MessageKey ? Base : never
    : never;
}[MessageKey];

const catalogs: Record<Locale, Partial<Record<MessageKey, string>>> = { en, id };
const englishPlurals = new Intl.PluralRules(defaultLocale);

export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}

export function isLocale(value: string | null): value is Locale {
  return locales.some((locale) => locale === value);
}

export function createTranslator(locale: Locale) {
  const number = new Intl.NumberFormat(locale);
  const percentage = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const plurals = new Intl.PluralRules(locale);

  function interpolate(message: string, values: MessageParameters): string {
    return message.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
      const value = Object.hasOwn(values, name) ? values[name] : undefined;
      return typeof value === 'number' ? number.format(value) : value ?? placeholder;
    });
  }

  function t(key: MessageKey, values: MessageParameters = {}): string {
    return interpolate(catalogs[locale][key] || en[key], values);
  }

  function plural(key: PluralKey, count: number): string {
    const variant = plurals.select(count) === 'one' ? 'one' : 'other';
    const fallbackVariant = englishPlurals.select(count) === 'one' ? 'one' : 'other';
    return interpolate(catalogs[locale][`${key}.${variant}`] || en[`${key}.${fallbackVariant}`], { count });
  }

  return { t, plural, number, percentage };
}
