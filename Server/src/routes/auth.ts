import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { getMe, findOrCreateCrmUser } from '../services/crm'
import { signAccessToken, signServiceToken } from '../utils/jwt'
import {
  isMicrosoftConfigured,
  msConfig,
  buildAuthorizeUrl,
  completeAuthorization,
  createHandoff,
  redeemHandoff,
} from '../services/microsoft'
import { parse, HttpError } from '../lib/http'

// Email/password login and signup live in the CRM. OpsOps adds "Sign in with
// Microsoft", and exposes "who am I" (from the CRM).
const router = Router()

const FRONTEND_URL = () => process.env.FRONTEND_URL ?? 'http://localhost:5174'

router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await getMe(req.token!)
  res.json({ user })
})

// Which sign-in options the login page should show.
router.get('/providers', (_req: Request, res: Response) => {
  res.json({ microsoft: isMicrosoftConfigured() })
})

// ─── Sign in with Microsoft ─────────────────────────────────────────────────
router.get('/microsoft/login', (_req: Request, res: Response) => {
  if (!isMicrosoftConfigured()) throw new HttpError(503, 'Microsoft sign-in is not configured.')
  res.redirect(buildAuthorizeUrl())
})

// Microsoft redirects here. Always send the browser back to the app: with a
// one-time code on success, or a readable error on failure.
router.get('/microsoft/callback', async (req: Request, res: Response) => {
  const back = (params: Record<string, string>) => res.redirect(`${FRONTEND_URL()}/?${new URLSearchParams(params)}`)
  const q = req.query as Record<string, string | undefined>

  if (q.error) {
    // e.g. the user cancelled, or an admin hasn't consented to the app yet.
    const msg = q.error === 'access_denied' ? 'Microsoft sign-in was cancelled.' : (q.error_description ?? q.error).split('\r\n')[0]
    return back({ ms_error: msg })
  }
  if (!q.code || !q.state) return back({ ms_error: 'Invalid response from Microsoft.' })

  try {
    const identity = await completeAuthorization(q.code, q.state)
    const user = await findOrCreateCrmUser(
      identity.email,
      { create: msConfig.autoProvision, userName: identity.name },
      signServiceToken(),
    )
    if (!user) {
      return back({ ms_error: `No LeadOps account found for ${identity.email}. Ask an admin to add you in the CRM.` })
    }
    console.log(`[microsoft] signed in ${identity.email} as CRM user ${user.id}`)
    back({ ms_code: createHandoff(signAccessToken(user.id), { id: user.id, email: user.email }) })
  } catch (err) {
    console.error('[microsoft] sign-in failed:', (err as Error).message)
    back({ ms_error: (err as Error).message || 'Microsoft sign-in failed.' })
  }
})

// The client swaps the one-time code for the access token.
router.post('/microsoft/exchange', (req: Request, res: Response) => {
  const { code } = parse(z.object({ code: z.string().min(10) }), req.body)
  const result = redeemHandoff(code)
  if (!result) throw new HttpError(400, 'This sign-in link has expired. Please sign in again.')
  res.json(result)
})

export default router
