import { useLayoutEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ComputerIcon, Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons';
import { useLocale } from '../i18n/LocaleProvider';
import toolbarStyles from './App.module.css';
import styles from './ThemeControl.module.css';

const storageKey = 'enrolment-sync-theme';
const choices = [
  { value: 'light', icon: Sun03Icon },
  { value: 'dark', icon: Moon02Icon },
  { value: 'system', icon: ComputerIcon },
] as const;
type Theme = typeof choices[number]['value'];

function savedTheme(): Theme {
  try {
    const theme = localStorage.getItem(storageKey);
    return choices.find(({ value }) => value === theme)?.value ?? 'system';
  } catch {
    return 'system';
  }
}

export function ThemeControl() {
  const { t } = useLocale();
  const [theme, setTheme] = useState(savedTheme);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      // Theme switching still works for this page when storage is unavailable.
    }
  }, [theme]);

  return (
    <>
      <div className={styles.themeControl} role="group" aria-label={t('theme.group')}>
        {choices.map(({ value, icon }) => (
          <button key={value} type="button" aria-label={t(`theme.${value}`)} aria-pressed={theme === value}
            title={t(`theme.${value}`)} onClick={() => setTheme(value)}>
            <HugeiconsIcon icon={icon} size={17} strokeWidth={1.65} aria-hidden="true" focusable="false" />
          </button>
        ))}
      </div>
      <select className={`${toolbarStyles.toolbarSelect} ${styles.themeSelect}`} aria-label={t('theme.group')}
        value={theme} onChange={(event) => {
          const next = choices.find(({ value }) => value === event.currentTarget.value);
          if (next) setTheme(next.value);
        }}>
        {choices.map(({ value }) => <option key={value} value={value}>{t(`theme.option.${value}`)}</option>)}
      </select>
    </>
  );
}
