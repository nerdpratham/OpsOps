// Theme preference: 'light' | 'dark' | 'system' (follows the OS).
// Stored per browser; index.html applies it before first paint.
export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'opsops_theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && media().matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function setThemePref(pref: ThemePref): void {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch { /* storage unavailable: still applies for this session */ }
  applyTheme(pref)
}

/** Re-apply when the OS theme changes while the preference is 'system'. */
export function watchSystemTheme(getPref: () => ThemePref): () => void {
  const m = media()
  const onChange = () => { if (getPref() === 'system') applyTheme('system') }
  m.addEventListener('change', onChange)
  return () => m.removeEventListener('change', onChange)
}
