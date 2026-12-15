import { useLayoutEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ComputerIcon, Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons';
import styles from './ThemeControl.module.css';

const storageKey = 'enrolment-sync-theme';
const choices = [
  { value: 'light', label: 'Light', icon: Sun03Icon },
  { value: 'dark', label: 'Dark', icon: Moon02Icon },
  { value: 'system', label: 'System', icon: ComputerIcon },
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
    <div className={styles.themeControl} role="group" aria-label="Colour theme">
      {choices.map(({ value, label, icon }) => (
        <button key={value} type="button" aria-label={`${label} theme`} aria-pressed={theme === value}
          title={`${label} theme`} onClick={() => setTheme(value)}>
          <HugeiconsIcon icon={icon} size={17} strokeWidth={1.65} aria-hidden="true" focusable="false" />
        </button>
      ))}
    </div>
  );
}
