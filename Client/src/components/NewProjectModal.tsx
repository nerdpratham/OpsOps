import { useEffect, useState } from 'react'
import { api, plantLabel, userLabel } from '../lib/api'
import type { CrmContact, Lookups, Priority, Project, ProjectStatus, ProjectType } from '../lib/api'
import { PRIORITY, PROJECT_STATUS, PROJECT_TYPE } from '../lib/format'

const field =
  'w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 outline-none transition hover:border-gray-300 focus:bg-surface focus:ring-2 focus:ring-orange-300 focus:border-transparent'

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-600">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {hint && <span className="text-xs text-gray-400">{hint}</span>}
    </label>
  )
}

type Props = {
  lookups: Lookups
  currentUserId: string
  defaultType: ProjectType
  onClose: () => void
  onCreated: (p: Project) => void
}

export default function NewProjectModal({ lookups, currentUserId, defaultType, onClose, onCreated }: Props) {
  const { users, plants, verticals } = lookups
  const [type, setType] = useState<ProjectType>(defaultType)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [plantId, setPlantId] = useState('')
  const [contactId, setContactId] = useState('')
  const [contacts, setContacts] = useState<CrmContact[]>([])
  const [verticalId, setVerticalId] = useState('')
  const [ownerUserId, setOwnerUserId] = useState(currentUserId)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [priority, setPriority] = useState<Priority>('MEDIUM')
  const [status, setStatus] = useState<ProjectStatus>('PLANNING')
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10))
  const [dueDate, setDueDate] = useState('')
  const [budget, setBudget] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)

  // Contacts of the selected client, from the CRM.
  useEffect(() => {
    if (!plantId) return
    let live = true
    api<{ contacts: CrmContact[] }>(`/crm/contacts?plantId=${plantId}`)
      .then((r) => {
        if (!live) return
        setContacts(r.contacts)
        const primary = r.contacts.find((c) => c.isPrimaryContact)
        if (primary) setContactId(primary.id)
      })
      .catch(() => { if (live) setContacts([]) })
    return () => { live = false }
  }, [plantId])

  // Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  function chooseClient(id: string) {
    setPlantId(id)
    setContactId('')
    setContacts([])
  }

  function toggleMember(id: string) {
    setMemberIds((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))
  }

  function validate() {
    const e: Record<string, string> = {}
    if (!name.trim()) e.name = 'Project name is required.'
    if (!ownerUserId) e.owner = 'Choose a project owner.'
    if (startDate && dueDate && dueDate < startDate) e.dueDate = 'Due date cannot be before the start date.'
    if (type === 'BILLABLE' && budget !== '' && (Number.isNaN(Number(budget)) || Number(budget) < 0)) e.budget = 'Enter a valid amount.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setServerError('')
    if (!validate()) return
    setSaving(true)
    try {
      const project = await api<Project>('/projects', {
        method: 'POST',
        body: {
          name: name.trim(),
          type,
          description: description.trim() || null,
          crmPlantId: plantId || null,
          crmContactId: contactId || null,
          crmVerticalId: verticalId || null,
          ownerUserId,
          memberUserIds: memberIds,
          priority,
          status,
          startDate: startDate || null,
          dueDate: dueDate || null,
          budget: type === 'BILLABLE' && budget !== '' ? Number(budget) : null,
        },
      })
      onCreated(project)
    } catch (err) {
      setServerError((err as Error).message)
      setSaving(false)
    }
  }

  const err = (k: string) => errors[k] && <span className="text-xs text-red-500">{errors[k]}</span>

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-8" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose() }}>
      <form onSubmit={submit} noValidate className="w-full max-w-2xl rounded-2xl bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-900">New project</h2>
          <button type="button" onClick={onClose} className="rounded-lg px-2 text-xl leading-none text-gray-400 hover:text-gray-700" aria-label="Close">×</button>
        </div>

        <div className="flex flex-col gap-6 px-6 py-5">
          {/* Type */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(['BILLABLE', 'POC'] as ProjectType[]).map((t) => (
              <button
                type="button" key={t} onClick={() => setType(t)}
                className={`rounded-xl border px-4 py-3 text-left transition ${type === t ? 'border-orange-300 bg-orange-50/50 ring-2 ring-orange-100' : 'border-gray-200 hover:border-gray-300'}`}
              >
                <div className="text-sm font-semibold text-gray-800">{PROJECT_TYPE[t].label}</div>
                <div className="text-xs text-gray-500">{PROJECT_TYPE[t].hint}</div>
              </button>
            ))}
          </div>

          {/* Basics */}
          <div className="flex flex-col gap-4">
            <Field label="Project name" required>
              <input autoFocus className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jamnagar Refinery – Digital twin rollout" />
              {err('name')}
            </Field>
            <Field label="Description">
              <textarea className={`${field} min-h-20`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Scope, deliverables, anything the team should know" />
            </Field>
          </div>

          {/* Client (CRM) */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Client (from CRM)</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Client / plant" hint={plants.length === 0 ? 'No clients in the CRM yet.' : undefined}>
                <select className={field} value={plantId} onChange={(e) => chooseClient(e.target.value)}>
                  <option value="">{type === 'POC' ? 'Internal / no client' : 'Select a client…'}</option>
                  {plants.map((p) => <option key={p.id} value={p.id}>{plantLabel(p)}{p.location?.city ? ` (${p.location.city})` : ''}</option>)}
                </select>
              </Field>
              <Field label="Contact person">
                <select className={field} value={contactId} disabled={!plantId} onChange={(e) => setContactId(e.target.value)}>
                  <option value="">{!plantId ? 'Choose a client first' : contacts.length ? 'Select a contact…' : 'No contacts for this client'}</option>
                  {contacts.map((c) => <option key={c.id} value={c.id}>{c.contactPersonName}{c.designation ? ` · ${c.designation}` : ''}</option>)}
                </select>
              </Field>
              <Field label="Vertical">
                <select className={field} value={verticalId} onChange={(e) => setVerticalId(e.target.value)}>
                  <option value="">Select a vertical…</option>
                  {verticals.map((v) => <option key={v.id} value={v.id}>{v.verticalName}</option>)}
                </select>
              </Field>
              {type === 'BILLABLE' && (
                <Field label="Contract value (₹)" hint="Billed when the project is completed.">
                  <input type="number" min={0} step="1000" inputMode="numeric" className={field} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. 500000" />
                  {err('budget')}
                </Field>
              )}
            </div>
          </fieldset>

          {/* Team & schedule */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Team & schedule</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Project owner" required>
                <select className={field} value={ownerUserId} onChange={(e) => setOwnerUserId(e.target.value)}>
                  {!users.some((u) => u.id === currentUserId) && <option value={currentUserId}>Me</option>}
                  {users.map((u) => <option key={u.id} value={u.id}>{userLabel(users, u.id)}{u.id === currentUserId ? ' (me)' : ''}</option>)}
                </select>
                {err('owner')}
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Priority">
                  <select className={field} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                    {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </Field>
                <Field label="Status">
                  <select className={field} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
                    {(['PLANNING', 'ACTIVE', 'ON_HOLD'] as ProjectStatus[]).map((s) => <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Start date">
                <input type="date" className={field} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </Field>
              <Field label="Due date">
                <input type="date" className={field} value={dueDate} min={startDate || undefined} onChange={(e) => setDueDate(e.target.value)} />
                {err('dueDate')}
              </Field>
            </div>
            {users.filter((u) => u.id !== ownerUserId).length > 0 && (
              <Field label="Team members">
                <div className="flex flex-wrap gap-2">
                  {users.filter((u) => u.id !== ownerUserId).map((u) => (
                    <button
                      type="button" key={u.id} onClick={() => toggleMember(u.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${memberIds.includes(u.id) ? 'border-orange-300 bg-orange-50 text-orange-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                    >
                      {memberIds.includes(u.id) ? '✓ ' : ''}{userLabel(users, u.id)}
                    </button>
                  ))}
                </div>
              </Field>
            )}
          </fieldset>

          {serverError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{serverError}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-gray-200 bg-surface px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-xl bg-gradient-to-r from-rose-400 to-orange-400 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-orange-200 hover:from-rose-500 hover:to-orange-500 disabled:opacity-60">
            {saving ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </form>
    </div>
  )
}
