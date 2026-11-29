import { useEffect, useState } from 'react'
import { api, projectCode } from '../lib/api'
import type { Task, TaskStatus } from '../lib/api'
import { ErrorNote } from '../components/ui'
import { PRIORITY, TASK_STATUS, fmtDate, selectCls } from '../lib/format'

export default function MyTasks({ onOpenProject }: { onOpenProject: (id: string) => void }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [error, setError] = useState('')

  const [tick, setTick] = useState(0) // bump to refetch after a change

  useEffect(() => {
    let live = true
    api<Task[]>('/tasks?assignee=me')
      .then((t) => { if (live) setTasks(t) })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [tick])

  async function setStatus(id: string, status: TaskStatus) {
    try {
      await api(`/tasks/${id}`, { method: 'PATCH', body: { status } })
      setTick((n) => n + 1)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const open = tasks.filter((t) => t.status !== 'DONE')

  return (
    <div className="flex flex-col gap-4">
      <ErrorNote error={error} />
      <div className="rounded-2xl border border-gray-100 bg-surface divide-y divide-gray-50">
        {open.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
            <div className="flex-1 min-w-48">
              <div className="text-sm font-medium text-gray-800">{t.title}</div>
              {t.project && (
                <button onClick={() => onOpenProject(t.projectId)} className="text-xs text-gray-400 hover:text-orange-600">
                  {projectCode(t.project.number)} · {t.project.name}
                </button>
              )}
            </div>
            <span className={`text-xs ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>
            <span className="text-xs text-gray-500 w-24">{fmtDate(t.dueDate)}</span>
            <select className={selectCls} value={t.status} onChange={(e) => setStatus(t.id, e.target.value as TaskStatus)}>
              {Object.entries(TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
        ))}
        {open.length === 0 && !error && <div className="px-5 py-10 text-center text-sm text-gray-400">Nothing assigned to you. 🎉</div>}
      </div>
    </div>
  )
}
