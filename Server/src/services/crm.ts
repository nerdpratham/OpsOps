// Client for the LeadOps CRM API. The CRM owns users, plants, contacts, verticals
// and leads; OpsOps stores only their ids and reads details from here, forwarding
// the caller's own bearer token so the CRM applies its own auth rules.

const CRM_API_URL = process.env.CRM_API_URL ?? 'http://localhost:3000'

export type CrmUser = {
  id: string
  email: string
  userName?: string | null
  role?: string
  department?: string | null
  isActive?: boolean
}

export type CrmLead = {
  id: string
  plantId: string
  plant?: { id: string; plantName: string; companyName: string | null }
  verticalId: string | null
  vertical?: { id: string; verticalName: string } | null
  contactId: string | null
  assignedToUserId: string | null
  status?: { id: string; statusName: string; statusCategory: string | null } | null
  remark: string | null
}

export class CrmError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function crmFetch<T>(path: string, token: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${CRM_API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    })
  } catch {
    throw new CrmError(502, 'Cannot reach the CRM API.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new CrmError(res.status, (data as { error?: string }).error ?? 'CRM request failed.')
  return data as T
}

// Short per-token cache so role checks don't call the CRM on every request.
const meCache = new Map<string, { user: CrmUser; expires: number }>()

export async function getMe(token: string): Promise<CrmUser> {
  const hit = meCache.get(token)
  if (hit && hit.expires > Date.now()) return hit.user
  const { user } = await crmFetch<{ user: CrmUser }>('/auth/me', token)
  meCache.set(token, { user, expires: Date.now() + 60_000 })
  return user
}

/**
 * Find the active CRM user with this email (case-insensitive). If there is none
 * and `create` is set, add them as an employee (no password; they sign in with
 * Microsoft). Returns null when the user doesn't exist and creation is off.
 */
export async function findOrCreateCrmUser(
  email: string,
  opts: { create: boolean; userName?: string | null },
  serviceToken: string,
): Promise<CrmUser | null> {
  const { users } = await crmFetch<{ users: CrmUser[] }>('/users', serviceToken)
  const existing = users.find((u) => u.email.toLowerCase() === email.toLowerCase())
  if (existing || !opts.create) return existing ?? null

  const res = await fetch(`${CRM_API_URL}/users`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, userName: opts.userName ?? undefined, role: 'employee' }),
  }).catch(() => null)
  if (!res) throw new CrmError(502, 'Cannot reach the CRM API.')
  // 400 here usually means the email exists but the account is deactivated.
  if (!res.ok) throw new CrmError(403, 'Your account is disabled. Contact an administrator.')
  return ((await res.json()) as { user: CrmUser }).user
}

// CRM responses are wrapped ({ lead }, { leads }, { users }, { plants }); unwrap here.
export const crm = {
  getMe,
  getLead: async (id: string, token: string) =>
    (await crmFetch<{ lead: CrmLead }>(`/leads/${encodeURIComponent(id)}`, token)).lead,
  listLeads: async (token: string) => (await crmFetch<{ leads: CrmLead[] }>('/leads', token)).leads,
  listUsers: async (token: string) => (await crmFetch<{ users: CrmUser[] }>('/users', token)).users,
  listPlants: async (token: string) => (await crmFetch<{ plants: unknown[] }>('/plants', token)).plants,
  listVerticals: async (token: string) => (await crmFetch<{ verticals: unknown[] }>('/verticals', token)).verticals,
  listContacts: async (token: string, plantId?: string) =>
    (await crmFetch<{ contacts: { id: string; plantId: string }[] }>(
      plantId ? `/contacts?plantId=${encodeURIComponent(plantId)}` : '/contacts',
      token,
    )).contacts,
}
