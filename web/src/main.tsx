import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { LocaleProvider } from './i18n/LocaleProvider';
import '@fontsource-variable/instrument-sans';
import './styles/global.css';

const root = document.getElementById('root');
if (root === null) throw new Error('Missing application root.');
createRoot(root).render(<LocaleProvider><App /></LocaleProvider>);
