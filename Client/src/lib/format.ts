import type { Priority, ProjectStatus, TaskStatus } from './api'

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; cls: string }> = {
  PLANNING: { label: 'Planning', cls: 'bg-sky-50 text-sky-700' },
  ACTIVE: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700' },
  ON_HOLD: { label: 'On hold', cls: 'bg-amber-50 text-amber-700' },
  COMPLETED: { label: 'Completed', cls: 'bg-gray-100 text-gray-600' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-red-50 text-red-600' },
}

export const TASK_STATUS: Record<TaskStatus, { label: string; cls: string }> = {
  TODO: { label: 'To do', cls: 'bg-gray-100 text-gray-600' },
  IN_PROGRESS: { label: 'In progress', cls: 'bg-sky-50 text-sky-700' },
  IN_REVIEW: { label: 'In review', cls: 'bg-violet-50 text-violet-700' },
  BLOCKED: { label: 'Blocked', cls: 'bg-red-50 text-red-600' },
  DONE: { label: 'Done', cls: 'bg-emerald-50 text-emerald-700' },
}

export const PRIORITY: Record<Priority, { label: string; cls: string }> = {
  LOW: { label: 'Low', cls: 'text-gray-400' },
  MEDIUM: { label: 'Medium', cls: 'text-sky-600' },
  HIGH: { label: 'High', cls: 'text-orange-600' },
  URGENT: { label: 'Urgent', cls: 'text-red-600 font-semibold' },
}

export function fmtDate(d: string | null): string {
  return d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
}

export const selectCls =
  'rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 outline-none focus:ring-2 focus:ring-orange-300'
