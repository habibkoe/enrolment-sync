import type { Action } from '../import-api';
import { isMessageKey } from '../../../i18n/translator';

export const actions: Action[] = ['create', 'update', 'unchanged', 'skip', 'conflict'];
export const requiresCorrection = new Set([
  'invalid_email', 'missing_field', 'bad_date', 'ends_before_start', 'role_conflict_in_file',
]);

export function actionKey(action: Action, applied: boolean) {
  return `action.${action}.${applied ? 'applied' : 'preview'}` as const;
}

export function reasonKey(reason: string, help = false) {
  const key = `reason.${reason}${help ? '.help' : ''}` as const;
  return isMessageKey(key) ? key : help ? 'reason.unknown.help' : 'reason.unknown';
}

export function fieldKey(field: string) {
  const key = `field.${field}` as const;
  return isMessageKey(key) ? key : 'field.unknown';
}
