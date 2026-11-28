import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { CrmLead, Project } from '../lib/api'
import { ErrorNote } from '../components/ui'
import { fmtDate } from '../lib/format'

// Hand-off point from sales to operations: pick a CRM lead and turn it into a
// project. Leads already converted link straight to their project.
export default function CrmLeads({ onOpenProject }: { onOpenProject: (id: string) => void }) {
  const [leads, setLeads] = useState<CrmLead[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    api<{ leads: CrmLead[] }>('/crm/leads')
      .then((r) => setLeads(r.leads))
      .catch((e: Error) => setError(e.message))
  }, [])

  async function convert(lead: CrmLead) {
    setBusy(lead.id)
    try {
      const p = await api<Project>(`/projects/from-lead/${lead.id}`, { method: 'POST', body: {} })
      onOpenProject(p.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ErrorNote error={error} />
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-400">
            <tr>
              <th className="px-4 py-3">Client / plant</th>
              <th className="px-4 py-3">Vertical</th>
              <th className="px-4 py-3">CRM status</th>
              <th className="px-4 py-3">Assigned to</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id} className="border-t border-gray-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{l.plant?.companyName ?? l.plant?.plantName}</div>
                  <div className="text-xs text-gray-400">{l.plant?.plantName}{l.plant?.location ? ` · ${l.plant.location.city}` : ''}</div>
                </td>
                <td className="px-4 py-3 text-gray-600">{l.vertical?.verticalName ?? '—'}</td>
                <td className="px-4 py-3 text-gray-600">{l.status?.statusName ?? '—'}</td>
                <td className="px-4 py-3 text-gray-600">{l.assignedToUser?.userName ?? l.assignedToUser?.email ?? '—'}</td>
                <td className="px-4 py-3 text-gray-500">{fmtDate(l.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {l.opsProjectId ? (
                    <button onClick={() => onOpenProject(l.opsProjectId!)} className="text-sm text-orange-600 hover:underline">Open project</button>
                  ) : (
                    <button disabled={busy === l.id} onClick={() => convert(l)} className="rounded-xl bg-gradient-to-r from-rose-400 to-orange-400 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
                      {busy === l.id ? 'Converting…' : 'Convert to project'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {leads.length === 0 && !error && <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No leads in the CRM yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
