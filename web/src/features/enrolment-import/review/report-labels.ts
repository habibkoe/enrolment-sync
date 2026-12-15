import type { Action } from '../import-api';

export const actions: Action[] = ['create', 'update', 'unchanged', 'skip', 'conflict'];
export const labels: Record<Action, [string, string]> = {
  create: ['To create', 'Created'],
  update: ['To update', 'Updated'],
  unchanged: ['Already up to date', 'Unchanged'],
  skip: ['To skip', 'Skipped'],
  conflict: ['Conflicts', 'Conflicts'],
};
export const reasons: Record<string, [string, string]> = {
  invalid_email: ['Invalid email', 'Correct the email address in the source CSV.'],
  missing_field: ['Missing or invalid value', 'Enter a valid value for the indicated column.'],
  bad_date: ['Invalid local time', 'Use an unambiguous Auckland date and time without a UTC offset.'],
  ends_before_start: ['End precedes start', 'Enter an end date on or after the start date.'],
  role_conflict_in_file: ['Conflicting roles', 'Keep the intended role for this email and course in the source CSV.'],
  stale_source: ['Older or equal source version', 'Check the source timestamp if you expected this row to change.'],
  duplicate_in_file: ['Duplicate row', 'Review duplicate rows in the source. The first valid occurrence is used.'],
};
export const requiresCorrection = new Set([
  'invalid_email', 'missing_field', 'bad_date', 'ends_before_start', 'role_conflict_in_file',
]);
export const number = new Intl.NumberFormat('en');
