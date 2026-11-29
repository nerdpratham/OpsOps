import { useEffect, useState } from 'react'
import { getThemePref, setThemePref, watchSystemTheme } from '../lib/theme'
import type { ThemePref } from '../lib/theme'

const OPTIONS: { value: ThemePref; label: string; d: string }[] = [
  { value: 'light', label: 'Light', d: 'M12 3v1.5M12 19.5V21M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M3 12h1.5M19.5 12H21M4.22 19.78l1.06-1.06M18.72 5.28l1.06-1.06M16 12a4 4 0 11-8 0 4 4 0 018 0z' },
  { value: 'dark', label: 'Dark', d: 'M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z' },
  { value: 'system', label: 'System', d: 'M4 5h16v11H4zM8 20h8M12 16v4' },
]

/** Three-way Light / Dark / System switch. `compact` = icon-only, full width (sidebar). */
export default function ThemeToggle({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const [pref, setPref] = useState<ThemePref>(getThemePref)

  useEffect(() => watchSystemTheme(getThemePref), [])

  function choose(p: ThemePref) {
    setPref(p)
    setThemePref(p)
  }

  return (
    <div role="radiogroup" aria-label="Theme" className={`${compact ? 'flex w-full' : 'inline-flex'} rounded-xl border border-gray-200 bg-gray-50 p-0.5 ${className}`}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={pref === o.value}
          title={o.label}
          onClick={() => choose(o.value)}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${compact ? 'flex-1 py-1.5' : ''} ${pref === o.value ? 'bg-surface text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-700'}`}
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d={o.d} />
          </svg>
          <span className={compact ? 'sr-only' : 'sr-only sm:not-sr-only'}>{o.label}</span>
        </button>
      ))}
    </div>
  )
}
