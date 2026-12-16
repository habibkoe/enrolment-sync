import { ImportWorkspace } from '../features/enrolment-import/ImportWorkspace';
import { ThemeControl } from './ThemeControl';
import { useLocale } from '../i18n/LocaleProvider';
import { isLocale, locales } from '../i18n/translator';
import styles from './App.module.css';

export function App() {
  const { t, locale, setLocale } = useLocale();

  return <ImportWorkspace toolbar={
    <div className={styles.controls}>
      <select className={styles.toolbarSelect} aria-label={t('app.language')} value={locale} onChange={(event) => {
        const next = event.currentTarget.value;
        if (isLocale(next)) setLocale(next);
      }}>
        {locales.map((value) => <option key={value} value={value} lang={value} aria-label={t(`app.language.${value}`)}>
          {value.toUpperCase()}
        </option>)}
      </select>
      <ThemeControl />
    </div>
  } />;
}
