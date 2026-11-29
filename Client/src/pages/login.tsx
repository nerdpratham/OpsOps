import { useEffect, useState } from 'react'
import Button from '../components/Button'
import Input from '../components/Input'
import ThemeToggle from '../components/ThemeToggle'
import { api, setToken, BASE_URL, CRM_URL } from '../lib/api'
import type { AuthResponse, AuthUser } from '../lib/api'

// Two ways in, both ending with the same CRM-format token:
//  - Email + password: checked by the CRM (the identity provider for both apps).
//  - Sign in with Microsoft: handled by the OpsOps API, which matches the
//    Microsoft account's email to a CRM user.
// Accounts are created in the CRM; OpsOps has no signup of its own.
export default function Login({ onAuthed, initialError = '' }: { onAuthed: (u: AuthUser) => void; initialError?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [loading, setLoading] = useState(false)
  // Whether the server has Microsoft sign-in configured. The button always shows;
  // when it isn't configured (or the server is unreachable), clicking explains why.
  const [microsoft, setMicrosoft] = useState<'unknown' | 'on' | 'off'>('unknown')
  const [redirecting, setRedirecting] = useState(false)

  useEffect(() => {
    let live = true
    api<{ microsoft: boolean }>('/auth/providers', { auth: false })
      .then((p) => { if (live) setMicrosoft(p.microsoft ? 'on' : 'off') })
      .catch(() => { /* server unreachable: handled on click */ })
    return () => { live = false }
  }, [])

  async function finish(res: AuthResponse) {
    setToken(res.accessToken)
    onAuthed(res.user)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await finish(await api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password }, auth: false, base: CRM_URL }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function devLogin() {
    setError('')
    try {
      await finish(await api<AuthResponse>('/auth/dev-login', { method: 'POST', auth: false, base: CRM_URL }))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  function signInWithMicrosoft() {
    if (microsoft === 'off') {
      setError(import.meta.env.DEV
        ? 'Microsoft sign-in isn\'t set up yet: add MS_CLIENT_ID and MS_CLIENT_SECRET to Server/.env and restart the API.'
        : 'Microsoft sign-in isn\'t available yet. Please use your email and password, or ask an administrator.')
      return
    }
    if (microsoft === 'unknown') {
      setError('Cannot reach the server. Please try again.')
      return
    }
    setError('')
    setRedirecting(true)
    window.location.assign(`${BASE_URL}/auth/microsoft/login`)
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-surface to-orange-50 px-4">
      <ThemeToggle className="absolute right-4 top-4" />
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-xl shadow-orange-100 flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">OpsOps</h1>
          <p className="mt-1 text-sm text-gray-500">Sign in with your LeadOps account.</p>
        </div>

        <button
          type="button"
          onClick={signInWithMicrosoft}
          disabled={redirecting}
          className="flex w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-surface px-4 py-2.5 text-sm font-semibold text-gray-800 shadow-sm transition hover:bg-gray-50 active:scale-[0.98] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-orange-300"
        >
          <svg className="h-4 w-4" viewBox="0 0 21 21" aria-hidden="true">
            <rect x="1" y="1" width="9" height="9" fill="#f25022" />
            <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
            <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
            <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
          </svg>
          {redirecting ? 'Redirecting to Microsoft…' : 'Sign in with Microsoft'}
        </button>
        <div className="flex items-center gap-3 text-xs text-gray-400">
          <span className="h-px flex-1 bg-gray-200" />
          or use email
          <span className="h-px flex-1 bg-gray-200" />
        </div>

        <Input id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Input id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <Button type="submit" variant="gradient" loading={loading}>Sign in</Button>
        {import.meta.env.DEV && (
          <button type="button" onClick={devLogin} className="text-xs text-gray-400 hover:text-gray-600">
            Dev login (uses the CRM's /auth/dev-login)
          </button>
        )}
      </form>
    </div>
  )
}
