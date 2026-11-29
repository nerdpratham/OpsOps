import { useEffect, useState } from 'react'
import { api, plantLabel, projectCode, userLabel, CRM_APP_URL } from '../lib/api'
import type { BillingStatus, Lookups, Priority, ProjectDetail as Detail, ProjectStatus, ProjectType, Task, TaskStatus } from '../lib/api'
import { Badge, ErrorNote, ProgressBar } from '../components/ui'
import { BILLING_STATUS, PRIORITY, PROJECT_STATUS, PROJECT_TYPE, TASK_STATUS, fmtDate, fmtMoney, selectCls } from '../lib/format'

const COLUMNS: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE']

// Billed on completion: billing steps unlock once the project is Completed.
function BillingPanel({ project, onPatch }: { project: Detail; onPatch: (body: object) => Promise<void> }) {
  const [value, setValue] = useState(project.budget ?? '')
  const [invoice, setInvoice] = useState(project.invoiceNumber ?? '')
  const completed = project.status === 'COMPLETED'
  const steps: BillingStatus[] = ['NOT_DUE', 'READY_TO_BILL', 'INVOICED', 'PAID']
  const current = project.billingStatus ?? 'NOT_DUE'

  return (
    <div className="rounded-2xl border border-gray-100 bg-surface p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-gray-800">Billing</h3>
        <span className="text-xs text-gray-400">
          {completed ? 'Completed: ready for invoicing.' : 'Billed on completion. Mark the project Completed to start billing.'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {steps.map((s, i) => {
          const reached = steps.indexOf(current) >= i
          const allowed = s === 'NOT_DUE' ? !completed : completed
          return (
            <button
              key={s}
              disabled={!allowed || s === current}
              onClick={() => onPatch({ billingStatus: s })}
              className={`rounded-full px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed
                ${s === current ? BILLING_STATUS[s].cls + ' ring-2 ring-offset-1 ring-offset-surface ring-orange-200' : reached ? BILLING_STATUS[s].cls : 'bg-surface border border-gray-200 text-gray-400'}
                ${allowed && s !== current ? 'hover:border-orange-300' : ''} ${!allowed && s !== current ? 'opacity-50' : ''}`}
            >
              {i + 1}. {BILLING_STATUS[s].label}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Contract value (₹)
          <input
            type="number" min={0} className={selectCls} value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => { if (String(value) !== String(project.budget ?? '')) onPatch({ budget: value === '' ? null : Number(value) }) }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Invoice number
          <input
            className={selectCls} value={invoice} placeholder="e.g. INV-2026-014"
            onChange={(e) => setInvoice(e.target.value)}
            onBlur={() => { if (invoice !== (project.invoiceNumber ?? '')) onPatch({ invoiceNumber: invoice || null }) }}
          />
        </label>
        <div className="text-xs text-gray-500 flex gap-4">
          <span>Value: <b className="text-gray-800">{fmtMoney(project.budget)}</b></span>
          {project.invoicedAt && <span>Invoiced {fmtDate(project.invoicedAt)}</span>}
          {project.paidAt && <span>Paid {fmtDate(project.paidAt)}</span>}
        </div>
      </div>
    </div>
  )
}

export default function ProjectDetail({ id, lookups, onBack }: { id: string; lookups: Lookups; onBack: () => void }) {
  const { users, plants, verticals } = lookups
  const [project, setProject] = useState<Detail | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [error, setError] = useState('')
  const [newTask, setNewTask] = useState('')
  const [newMilestone, setNewMilestone] = useState('')

  const [tick, setTick] = useState(0) // bump to refetch after a change

  useEffect(() => {
    let live = true
    Promise.all([api<Detail>(`/projects/${id}`), api<Task[]>(`/tasks?projectId=${id}`)])
      .then(([p, t]) => { if (live) { setProject(p); setTasks(t); setError('') } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [id, tick])

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn()
      setTick((n) => n + 1)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const patchProject = (body: object) => run(() => api(`/projects/${id}`, { method: 'PATCH', body }))
  const patchTask = (taskId: string, body: object) => run(() => api(`/tasks/${taskId}`, { method: 'PATCH', body }))

  function addTask(e: React.FormEvent) {
    e.preventDefault()
    if (!newTask.trim()) return
    run(() => api('/tasks', { method: 'POST', body: { projectId: id, title: newTask.trim() } })).then(() => setNewTask(''))
  }

  function addMilestone(e: React.FormEvent) {
    e.preventDefault()
    if (!newMilestone.trim()) return
    run(() => api(`/projects/${id}/milestones`, { method: 'POST', body: { title: newMilestone.trim() } })).then(() => setNewMilestone(''))
  }

  if (!project) return <div className="flex flex-col gap-4"><button onClick={onBack} className="self-start text-sm text-gray-500">← Projects</button><ErrorNote error={error} /></div>

  return (
    <div className="flex flex-col gap-6">
      <button onClick={onBack} className="self-start text-sm text-gray-500 hover:text-gray-800">← Projects</button>

      {/* Header */}
      <div className="rounded-2xl border border-gray-100 bg-surface p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs text-gray-400">{projectCode(project.number)}</div>
            <h2 className="text-xl font-bold text-gray-900">{project.name}</h2>
            {project.description && <p className="mt-1 text-sm text-gray-500 max-w-2xl whitespace-pre-line">{project.description}</p>}
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-500">
              <span>Client: <b className="font-medium text-gray-700">{(() => { const p = plants.find((x) => x.id === project.crmPlantId); return p ? plantLabel(p) : project.crmPlantId ? '—' : 'Internal' })()}</b></span>
              <span>Vertical: <b className="font-medium text-gray-700">{verticals.find((v) => v.id === project.crmVerticalId)?.verticalName ?? '—'}</b></span>
              <span>Priority: <b className={PRIORITY[project.priority].cls}>{PRIORITY[project.priority].label}</b></span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={selectCls}
              value={project.type}
              onChange={(e) => {
                const type = e.target.value as ProjectType
                if (type === 'POC' && project.billingStatus && project.billingStatus !== 'NOT_DUE'
                  && !confirm('Switching to Demo / POC clears this project\'s billing details. Continue?')) return
                patchProject({ type })
              }}
            >
              {Object.entries(PROJECT_TYPE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className={selectCls} value={project.status} onChange={(e) => patchProject({ status: e.target.value as ProjectStatus })}>
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className={selectCls} value={project.ownerUserId} onChange={(e) => patchProject({ ownerUserId: e.target.value })}>
              {users.map((u) => <option key={u.id} value={u.id}>{userLabel(users, u.id)}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs text-gray-400">
              Start
              <input type="date" className={selectCls} value={project.startDate?.slice(0, 10) ?? ''} onChange={(e) => patchProject({ startDate: e.target.value || null })} />
            </label>
            <label className="flex items-center gap-1 text-xs text-gray-400">
              Due
              <input type="date" className={selectCls} value={project.dueDate?.slice(0, 10) ?? ''} min={project.startDate?.slice(0, 10)} onChange={(e) => patchProject({ dueDate: e.target.value || null })} />
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm text-gray-500">
          <div className="w-56"><ProgressBar value={project.progress} /><div className="mt-1 text-xs">{project.progress}% · {project.doneCount}/{project.taskCount} tasks</div></div>
          <span>Members: {project.members.map((m) => userLabel(users, m.userId)).join(', ')}</span>
          {project.crmLeadId && (
            <a className="text-orange-600 hover:underline" href={`${CRM_APP_URL}/?lead=${project.crmLeadId}`} target="_blank" rel="noreferrer">
              View source lead in CRM ↗
            </a>
          )}
        </div>
      </div>

      {project.type === 'BILLABLE' ? (
        <BillingPanel key={project.updatedAt} project={project} onPatch={patchProject} />
      ) : (
        <div className="rounded-2xl border border-fuchsia-100 bg-fuchsia-50/40 px-5 py-3 text-sm text-fuchsia-800">
          Demo / POC project: not billed, and time logged here is non-billable. Switch the type to Billable if it turns into paid work.
        </div>
      )}

      <ErrorNote error={error} />

      {/* Board */}
      <div className="flex flex-col gap-3">
        <form onSubmit={addTask} className="flex gap-2">
          <input className={`${selectCls} flex-1`} placeholder="Add a task…" value={newTask} onChange={(e) => setNewTask(e.target.value)} />
          <button className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Add</button>
        </form>
        <div className="grid gap-3 md:grid-cols-5">
          {COLUMNS.map((col) => (
            <div key={col} className="rounded-2xl bg-gray-50 p-3 flex flex-col gap-2 min-h-32">
              <div className="flex items-center justify-between px-1">
                <Badge {...TASK_STATUS[col]} />
                <span className="text-xs text-gray-400">{tasks.filter((t) => t.status === col).length}</span>
              </div>
              {tasks.filter((t) => t.status === col).map((t) => (
                <div key={t.id} className="rounded-xl bg-surface p-3 shadow-sm flex flex-col gap-2">
                  <div className="text-sm font-medium text-gray-800">{t.title}</div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={PRIORITY[t.priority].cls}>{PRIORITY[t.priority].label}</span>
                    <span className="text-gray-400">{t.dueDate ? fmtDate(t.dueDate) : ''}</span>
                  </div>
                  <select className="rounded-lg border border-gray-100 px-2 py-1 text-xs text-gray-600" value={t.assigneeUserId ?? ''} onChange={(e) => patchTask(t.id, { assigneeUserId: e.target.value || null })}>
                    <option value="">Unassigned</option>
                    {users.map((u) => <option key={u.id} value={u.id}>{userLabel(users, u.id)}</option>)}
                  </select>
                  <div className="flex gap-1">
                    <select className="flex-1 rounded-lg border border-gray-100 px-2 py-1 text-xs text-gray-600" value={t.status} onChange={(e) => patchTask(t.id, { status: e.target.value })}>
                      {COLUMNS.map((c) => <option key={c} value={c}>{TASK_STATUS[c].label}</option>)}
                    </select>
                    <select className="rounded-lg border border-gray-100 px-2 py-1 text-xs text-gray-600" value={t.priority} onChange={(e) => patchTask(t.id, { priority: e.target.value as Priority })}>
                      {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Milestones + activity */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-surface p-5 flex flex-col gap-3">
          <h3 className="font-semibold text-gray-800">Milestones</h3>
          {project.milestones.map((m) => (
            <div key={m.id} className="flex items-center justify-between text-sm">
              <span className="text-gray-700">{m.title}</span>
              <select className="rounded-lg border border-gray-100 px-2 py-1 text-xs" value={m.status} onChange={(e) => run(() => api(`/projects/${id}/milestones/${m.id}`, { method: 'PATCH', body: { status: e.target.value } }))}>
                {['PENDING', 'IN_PROGRESS', 'ACHIEVED', 'MISSED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
              </select>
            </div>
          ))}
          <form onSubmit={addMilestone} className="flex gap-2">
            <input className={`${selectCls} flex-1`} placeholder="Add a milestone…" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} />
            <button className="rounded-xl border border-gray-200 px-3 text-sm text-gray-700 hover:bg-gray-50">Add</button>
          </form>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-surface p-5 flex flex-col gap-2">
          <h3 className="font-semibold text-gray-800">Activity</h3>
          {project.activity.map((a) => (
            <div key={a.id} className="text-sm text-gray-600">
              <span className="font-medium text-gray-800">{userLabel(users, a.actorUserId)}</span>{' '}
              {a.action.replace(/_/g, ' ')} {a.entity}
              {a.meta?.title ? ` "${a.meta.title}"` : ''}
              {a.meta?.to ? ` → ${a.meta.to.replace('_', ' ').toLowerCase()}` : ''}
              <span className="ml-2 text-xs text-gray-400">{new Date(a.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
