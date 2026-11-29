export function Badge({ label, cls }: { label: string; cls: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-gray-100">
      <div className="h-1.5 rounded-full bg-gradient-to-r from-rose-400 to-orange-400" style={{ width: `${value}%` }} />
    </div>
  )
}

export function ErrorNote({ error }: { error: string }) {
  return error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p> : null
}
