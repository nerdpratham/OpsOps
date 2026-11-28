import { useEffect, useState } from 'react'
import { api, projectCode, userLabel } from '../lib/api'
import type { CrmUser, Project, ProjectStatus } from '../lib/api'
import { Badge, ErrorNote, ProgressBar } from '../components/ui'
import { PROJECT_STATUS, fmtDate, selectCls } from '../lib/format'

export default function Projects({ users, onOpen }: { users: CrmUser[]; onOpen: (id: string) => void }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [status, setStatus] = useState<ProjectStatus | ''>('')
  const [mine, setMine] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')

  useEffect(() => {
    const qs = new URLSearchParams()
    if (status) qs.set('status', status)
    if (mine) qs.set('mine', 'true')
    let live = true
    api<Project[]>(`/projects?${qs}`)
      .then((p) => { if (live) { setProjects(p); setError('') } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [status, mine])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    try {
      const p = await api<Project>('/projects', { method: 'POST', body: { name: name.trim() } })
      setName('')
      onOpen(p.id)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus | '')}>
          <option value="">All statuses</option>
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My projects
        </label>
        <form onSubmit={create} className="ml-auto flex gap-2">
          <input className={selectCls} placeholder="New internal project…" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Create</button>
        </form>
      </div>
      <ErrorNote error={error} />
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-400">
            <tr>
              <th className="px-4 py-3">Project</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3 w-48">Progress</th>
              <th className="px-4 py-3">Due</th>
              <th className="px-4 py-3">Source</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id} onClick={() => onOpen(p.id)} className="cursor-pointer border-t border-gray-50 hover:bg-orange-50/40">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{p.name}</div>
                  <div className="text-xs text-gray-400">{projectCode(p.number)}</div>
                </td>
                <td className="px-4 py-3"><Badge {...PROJECT_STATUS[p.status]} /></td>
                <td className="px-4 py-3 text-gray-600">{userLabel(users, p.ownerUserId)}</td>
                <td className="px-4 py-3">
                  <ProgressBar value={p.progress} />
                  <div className="mt-1 text-xs text-gray-400">{p.doneCount}/{p.taskCount} tasks</div>
                </td>
                <td className="px-4 py-3 text-gray-600">{fmtDate(p.dueDate)}</td>
                <td className="px-4 py-3 text-xs text-gray-500">{p.crmLeadId ? 'CRM lead' : 'Internal'}</td>
              </tr>
            ))}
            {projects.length === 0 && !error && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No projects yet. Convert a lead from the CRM to start one.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
