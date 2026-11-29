// Shares its shape with leads/Client/src/lib/api.ts so code moves easily between
// the two apps. Two backends:
//   CRM_URL: LeadOps CRM (login, identity)
//   BASE_URL: OpsOps API (projects, tasks, time), which also proxies CRM lookups
export const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4100'
export const CRM_URL = import.meta.env.VITE_CRM_API_URL ?? 'http://localhost:3000'
export const CRM_APP_URL = import.meta.env.VITE_CRM_APP_URL ?? 'http://localhost:5173'

export type AuthUser = { id: string; email: string; userName?: string | null; role?: string }
export type AuthResponse = { accessToken: string; user: AuthUser }

// ─── CRM entities (read-only here) ───────────────────────────────────────────
export type CrmUser = { id: string; userName: string | null; email: string; role: string; department: string | null }
export type CrmPlant = { id: string; plantName: string; companyName: string | null; location?: { city: string; state: string | null } | null }
export type CrmVertical = { id: string; verticalName: string }
export type CrmContact = { id: string; plantId: string; contactPersonName: string; designation: string | null; mailId: string | null; isPrimaryContact: boolean }

/** CRM reference data loaded once in App and passed down. */
export type Lookups = { users: CrmUser[]; plants: CrmPlant[]; verticals: CrmVertical[] }

export const plantLabel = (p: CrmPlant) =>
  p.companyName && p.companyName !== p.plantName ? `${p.companyName} · ${p.plantName}` : p.plantName
export type CrmLead = {
  id: string
  plantId: string
  plant?: { id: string; plantName: string; companyName: string | null; location?: { city: string } }
  vertical?: { id: string; verticalName: string } | null
  sector?: { id: string; sectorName: string } | null
  assignedToUser?: { id: string; userName: string | null; email: string } | null
  status?: { id: string; statusName: string; statusCategory: string | null } | null
  remark: string | null
  createdAt: string
  opsProjectId: string | null
}

// ─── OpsOps entities ─────────────────────────────────────────────────────────
export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED'
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'BLOCKED' | 'DONE'
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
export type ProjectType = 'BILLABLE' | 'POC'
export type BillingStatus = 'NOT_DUE' | 'READY_TO_BILL' | 'INVOICED' | 'PAID'

export type ProjectSummary = {
  types: Partial<Record<ProjectType, number>>
  billing: Partial<Record<BillingStatus, { count: number; value: number }>>
}

export type Project = {
  id: string
  number: number
  name: string
  description: string | null
  status: ProjectStatus
  priority: Priority
  type: ProjectType
  billingStatus: BillingStatus | null
  invoiceNumber: string | null
  invoicedAt: string | null
  paidAt: string | null
  crmLeadId: string | null
  crmPlantId: string | null
  crmContactId: string | null
  crmVerticalId: string | null
  ownerUserId: string
  startDate: string | null
  dueDate: string | null
  budget: string | null
  taskCount: number
  doneCount: number
  progress: number
  createdAt: string
  updatedAt: string
}

export type Milestone = { id: string; projectId: string; title: string; status: string; dueDate: string | null }
export type ActivityLog = { id: string; actorUserId: string; entity: string; action: string; meta: Record<string, string> | null; createdAt: string }
export type ProjectDetail = Project & {
  members: { id: string; userId: string; role: string }[]
  milestones: Milestone[]
  activity: ActivityLog[]
}

export type Task = {
  id: string
  projectId: string
  project?: { id: string; number: number; name: string }
  milestoneId: string | null
  title: string
  description: string | null
  status: TaskStatus
  priority: Priority
  assigneeUserId: string | null
  dueDate: string | null
  position: number
}

export const projectCode = (n: number) => `PRJ-${String(n).padStart(4, '0')}`

// Same key as the CRM, so a token from either app's login is reused if both are
// served from the same origin in production.
const TOKEN_KEY = 'leadops_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

/** JSON fetch wrapper; throws an Error carrying the backend's `error` message. */
export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean; base?: string } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, base = BASE_URL } = options
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (auth && token) headers['Authorization'] = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new Error('Cannot reach the server. Please try again.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Something went wrong. Please try again.')
  return data as T
}

/** Display name for a CRM user id, falling back to a prettified email. */
export function userLabel(users: CrmUser[], id: string | null | undefined): string {
  if (!id) return 'Unassigned'
  const u = users.find((x) => x.id === id)
  if (!u) return 'Unknown user'
  return u.userName || u.email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
