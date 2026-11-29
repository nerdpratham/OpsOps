import { useEffect, useState } from 'react'
import Login from './pages/login'
import Projects from './pages/projects'
import ProjectDetail from './pages/projectDetail'
import MyTasks from './pages/myTasks'
import CrmLeads from './pages/crmLeads'
import ThemeToggle from './components/ThemeToggle'
import { api, getToken, clearToken, userLabel } from './lib/api'
import type { AuthUser, CrmPlant, CrmUser, CrmVertical, Lookups } from './lib/api'

type View = { page: 'projects' } | { page: 'project'; id: string } | { page: 'tasks' } | { page: 'leads' }

const NAV: { page: View['page']; label: string }[] = [
  { page: 'projects', label: 'Projects' },
  { page: 'tasks', label: 'My tasks' },
  { page: 'leads', label: 'CRM leads' },
]

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [restoring, setRestoring] = useState(() => Boolean(getToken()))
  const [users, setUsers] = useState<CrmUser[]>([])
  const [plants, setPlants] = useState<CrmPlant[]>([])
  const [verticals, setVerticals] = useState<CrmVertical[]>([])
  const [view, setView] = useState<View>({ page: 'projects' })

  useEffect(() => {
    if (!getToken()) return
    api<{ user: AuthUser }>('/auth/me')
      .then((r) => setUser(r.user))
      .catch(() => clearToken())
      .finally(() => setRestoring(false))
  }, [])

  // CRM reference data: employees (owners/assignees), client plants and verticals.
  useEffect(() => {
    if (!user) return
    api<{ users: CrmUser[] }>('/crm/users').then((r) => setUsers(r.users)).catch(() => setUsers([]))
    api<{ plants: CrmPlant[] }>('/crm/plants').then((r) => setPlants(r.plants)).catch(() => setPlants([]))
    api<{ verticals: CrmVertical[] }>('/crm/verticals').then((r) => setVerticals(r.verticals)).catch(() => setVerticals([]))
  }, [user])
  const lookups: Lookups = { users, plants, verticals }

  function signOut() {
    clearToken()
    setUser(null)
  }

  if (restoring) return <div className="h-screen flex items-center justify-center text-gray-400 text-sm">Loading…</div>
  if (!user) return <Login onAuthed={setUser} />

  const openProject = (id: string) => setView({ page: 'project', id })
  const active = view.page === 'project' ? 'projects' : view.page
  const title = NAV.find((n) => n.page === active)?.label

  return (
    <div className="min-h-screen bg-gray-50/60 md:flex">
      <aside className="md:w-56 md:min-h-screen border-b md:border-b-0 md:border-r border-gray-100 bg-surface p-4 flex md:flex-col gap-1">
        <div className="mb-0 md:mb-6 mr-4 md:mr-0 px-2 text-lg font-bold bg-gradient-to-r from-rose-500 to-orange-500 bg-clip-text text-transparent">OpsOps</div>
        {NAV.map((n) => (
          <button
            key={n.page}
            onClick={() => setView({ page: n.page } as View)}
            className={`rounded-xl px-3 py-2 text-left text-sm font-medium ${active === n.page ? 'bg-orange-50 text-orange-700' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            {n.label}
          </button>
        ))}
        <div className="ml-auto md:ml-0 md:mt-auto flex flex-wrap items-center md:items-start md:flex-col gap-2 px-2 text-xs text-gray-500">
          <ThemeToggle compact className="w-28 md:w-full" />
          <span>{userLabel(users, user.id) === 'Unknown user' ? user.email : userLabel(users, user.id)}</span>
          <button onClick={signOut} className="text-left text-gray-400 hover:text-gray-700">Sign out</button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8 flex flex-col gap-6">
        {view.page !== 'project' && <h1 className="text-2xl font-bold text-gray-900">{title}</h1>}
        {view.page === 'projects' && <Projects lookups={lookups} currentUserId={user.id} onOpen={openProject} />}
        {view.page === 'project' && <ProjectDetail id={view.id} lookups={lookups} onBack={() => setView({ page: 'projects' })} />}
        {view.page === 'tasks' && <MyTasks onOpenProject={openProject} />}
        {view.page === 'leads' && <CrmLeads onOpenProject={openProject} />}
      </main>
    </div>
  )
}
