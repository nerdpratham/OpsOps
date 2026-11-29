import type { BillingStatus, Priority, ProjectStatus, ProjectType, TaskStatus } from './api'

export const PROJECT_TYPE: Record<ProjectType, { label: string; hint: string; cls: string }> = {
  BILLABLE: { label: 'Billable', hint: 'Client work, invoiced on completion', cls: 'bg-indigo-50 text-indigo-700' },
  POC: { label: 'Demo / POC', hint: 'Demos and proofs of concept, not billed', cls: 'bg-fuchsia-50 text-fuchsia-700' },
}

export const BILLING_STATUS: Record<BillingStatus, { label: string; cls: string }> = {
  NOT_DUE: { label: 'Not due', cls: 'bg-gray-100 text-gray-500' },
  READY_TO_BILL: { label: 'Ready to bill', cls: 'bg-amber-50 text-amber-700' },
  INVOICED: { label: 'Invoiced', cls: 'bg-sky-50 text-sky-700' },
  PAID: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700' },
}

export function fmtMoney(v: number | string | null): string {
  if (v === null || v === '') return '—'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(v))
}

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
