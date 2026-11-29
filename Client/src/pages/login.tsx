import { useState } from 'react'
import Button from '../components/Button'
import Input from '../components/Input'
import ThemeToggle from '../components/ThemeToggle'
import { api, setToken, CRM_URL } from '../lib/api'
import type { AuthResponse, AuthUser } from '../lib/api'

// Sign-in goes to the CRM: it is the single identity provider for both apps.
// Accounts are created in the CRM (OTP signup); OpsOps has no signup of its own.
export default function Login({ onAuthed }: { onAuthed: (u: AuthUser) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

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

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-surface to-orange-50 px-4">
      <ThemeToggle className="absolute right-4 top-4" />
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-xl shadow-orange-100 flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">OpsOps</h1>
          <p className="mt-1 text-sm text-gray-500">Sign in with your LeadOps account.</p>
        </div>
        <Input id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Input id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        {error && <p className="text-sm text-red-500">{error}</p>}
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
