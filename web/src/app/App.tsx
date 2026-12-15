import { ImportWorkspace } from '../features/enrolment-import/ImportWorkspace';
import { ThemeControl } from './ThemeControl';

export function App() {
  return <ImportWorkspace toolbar={<ThemeControl />} />;
}
