import { useEffect, useState } from 'react'
import { api, plantLabel, projectCode, userLabel } from '../lib/api'
import type { BillingStatus, Lookups, Project, ProjectStatus, ProjectSummary, ProjectType } from '../lib/api'
import { Badge, ErrorNote, ProgressBar } from '../components/ui'
import NewProjectModal from '../components/NewProjectModal'
import { BILLING_STATUS, PROJECT_STATUS, PROJECT_TYPE, fmtDate, fmtMoney, selectCls } from '../lib/format'

const TAB_KEY = 'opsops_projects_tab'

function readTab(): ProjectType {
  try {
    return localStorage.getItem(TAB_KEY) === 'POC' ? 'POC' : 'BILLABLE'
  } catch {
    return 'BILLABLE'
  }
}

type Props = { lookups: Lookups; currentUserId: string; onOpen: (id: string) => void }

export default function Projects({ lookups, currentUserId, onOpen }: Props) {
  const { users, plants } = lookups
  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState<ProjectType>(readTab)
  const [projects, setProjects] = useState<Project[]>([])
  const [summary, setSummary] = useState<ProjectSummary | null>(null)
  const [status, setStatus] = useState<ProjectStatus | ''>('')
  const [billing, setBilling] = useState<BillingStatus | ''>('')
  const [mine, setMine] = useState(false)
  const [error, setError] = useState('')

  function switchTab(t: ProjectType) {
    setTab(t)
    setBilling('')
    try { localStorage.setItem(TAB_KEY, t) } catch { /* storage unavailable */ }
  }

  useEffect(() => {
    const qs = new URLSearchParams({ type: tab })
    if (status) qs.set('status', status)
    if (billing && tab === 'BILLABLE') qs.set('billingStatus', billing)
    if (mine) qs.set('mine', 'true')
    let live = true
    Promise.all([api<Project[]>(`/projects?${qs}`), api<ProjectSummary>('/projects/summary')])
      .then(([p, s]) => { if (live) { setProjects(p); setSummary(s); setError('') } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [tab, status, billing, mine])

  const isBillable = tab === 'BILLABLE'
  const clientName = (id: string | null) => {
    if (!id) return 'Internal'
    const p = plants.find((x) => x.id === id)
    return p ? plantLabel(p) : '—'
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Two branches of projects */}
      <div className="flex flex-wrap gap-2">
        {(['BILLABLE', 'POC'] as ProjectType[]).map((t) => (
          <button
            key={t}
            onClick={() => switchTab(t)}
            className={`rounded-2xl border px-4 py-2.5 text-left transition ${tab === t ? 'border-orange-300 bg-surface shadow-sm' : 'border-transparent bg-gray-100/70 hover:bg-gray-100'}`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              {PROJECT_TYPE[t].label}
              <span className="rounded-full bg-gray-100 px-2 text-xs font-medium text-gray-500">{summary?.types[t] ?? 0}</span>
            </div>
            <div className="text-xs text-gray-400">{PROJECT_TYPE[t].hint}</div>
          </button>
        ))}
      </div>

      {/* Billing pipeline (billable only); click a card to filter */}
      {isBillable && summary && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(Object.keys(BILLING_STATUS) as BillingStatus[]).map((b) => {
            const s = summary.billing[b]
            return (
              <button
                key={b}
                onClick={() => setBilling(billing === b ? '' : b)}
                className={`rounded-2xl border bg-surface p-4 text-left transition ${billing === b ? 'border-orange-300 ring-2 ring-orange-100' : 'border-gray-100 hover:border-gray-200'}`}
              >
                <Badge {...BILLING_STATUS[b]} />
                <div className="mt-2 text-lg font-bold text-gray-900">{fmtMoney(s?.value ?? 0)}</div>
                <div className="text-xs text-gray-400">{s?.count ?? 0} project{(s?.count ?? 0) === 1 ? '' : 's'}</div>
              </button>
            )
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus | '')}>
          <option value="">All statuses</option>
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My projects
        </label>
        <button
          onClick={() => setCreating(true)}
          className="ml-auto rounded-xl bg-gradient-to-r from-rose-400 to-orange-400 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-orange-200 hover:from-rose-500 hover:to-orange-500"
        >
          + New project
        </button>
      </div>
      {creating && (
        <NewProjectModal
          lookups={lookups}
          currentUserId={currentUserId}
          defaultType={tab}
          onClose={() => setCreating(false)}
          onCreated={(p) => { setCreating(false); onOpen(p.id) }}
        />
      )}
      <ErrorNote error={error} />
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-400">
            <tr>
              <th className="px-4 py-3">Project</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3 w-48">Progress</th>
              <th className="px-4 py-3">Due</th>
              {isBillable && <th className="px-4 py-3">Contract value</th>}
              {isBillable && <th className="px-4 py-3">Billing</th>}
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
                <td className="px-4 py-3 text-gray-600">{clientName(p.crmPlantId)}</td>
                <td className="px-4 py-3"><Badge {...PROJECT_STATUS[p.status]} /></td>
                <td className="px-4 py-3 text-gray-600">{userLabel(users, p.ownerUserId)}</td>
                <td className="px-4 py-3">
                  <ProgressBar value={p.progress} />
                  <div className="mt-1 text-xs text-gray-400">{p.doneCount}/{p.taskCount} tasks</div>
                </td>
                <td className="px-4 py-3 text-gray-600">{fmtDate(p.dueDate)}</td>
                {isBillable && <td className="px-4 py-3 text-gray-700">{fmtMoney(p.budget)}</td>}
                {isBillable && <td className="px-4 py-3">{p.billingStatus && <Badge {...BILLING_STATUS[p.billingStatus]} />}</td>}
                <td className="px-4 py-3 text-xs text-gray-500">{p.crmLeadId ? 'CRM lead' : 'Internal'}</td>
              </tr>
            ))}
            {projects.length === 0 && !error && (
              <tr>
                <td colSpan={isBillable ? 9 : 7} className="px-4 py-10 text-center text-gray-400">
                  {isBillable ? 'No billable projects here. Click "+ New project" or convert a lead from the CRM.' : 'No demo / POC projects yet. Click "+ New project" to add one.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
