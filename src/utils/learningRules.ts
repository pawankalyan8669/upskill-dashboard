// Display helpers only. The rules themselves (80% skill threshold, 3-day risk window,
// eligibility, recommendation) live on the server in server/src/rules.js, so there is
// a single source of truth.
import type { CourseStatus, LearnerStatus } from '../types';

type ChipColor = 'success' | 'error' | 'default' | 'warning' | 'info';

export const courseStatusMeta: Record<CourseStatus, { label: string; color: ChipColor }> = {
  'at-risk': { label: 'At risk', color: 'error' },
  'on-track': { label: 'On track', color: 'success' },
  completed: { label: 'Completed', color: 'default' },
};

export const learnerStatusMeta: Record<LearnerStatus, { label: string; color: ChipColor }> = {
  'at-risk': { label: 'At risk', color: 'error' },
  'on-track': { label: 'On track', color: 'success' },
  'no-active-course': { label: 'No active course', color: 'warning' },
};

export function relativeDays(iso: string, asOf: string): string {
  const days = Math.floor((Date.parse(asOf) - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(iso).toLocaleDateString(undefined, opts);
}

export const weekdayInitial = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });
