// "Sign in with Microsoft" (Microsoft Entra ID / Outlook accounts) via the
// OAuth 2.0 authorization code flow with PKCE. This server is the confidential
// client: the client secret never reaches the browser.
//
// Flow:
//   GET  /auth/microsoft/login     -> redirect to Microsoft (state + nonce + PKCE)
//   GET  /auth/microsoft/callback  -> exchange code, verify the ID token, map to
//                                     a CRM user, issue a CRM-format access token,
//                                     redirect to the client with a one-time code
//   POST /auth/microsoft/exchange  -> client swaps the one-time code for the token
//
// Pending logins and one-time codes live in memory, so this assumes a single
// server instance; move them to a shared store (DB/Redis) before scaling out.

import crypto from 'crypto'
import jwt from 'jsonwebtoken'

const env = (k: string) => process.env[k]?.trim() || undefined

export const msConfig = {
  clientId: env('MS_CLIENT_ID'),
  clientSecret: env('MS_CLIENT_SECRET'),
  // A directory (tenant) ID restricts sign-in to your organisation (recommended).
  // 'organizations' = any work/school account, 'common' = also personal Outlook.com.
  tenant: env('MS_TENANT_ID') ?? 'organizations',
  redirectUri: env('MS_REDIRECT_URI') ?? `http://localhost:${process.env.PORT ?? 4100}/auth/microsoft/callback`,
  allowedDomains: (env('MS_ALLOWED_DOMAINS') ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean),
  autoProvision: env('MS_AUTO_PROVISION') === 'true',
  // Only change for national clouds, e.g. https://login.microsoftonline.us
  authorityHost: (env('MS_AUTHORITY_HOST') ?? 'https://login.microsoftonline.com').replace(/\/+$/, ''),
}

const MULTI_TENANT = ['common', 'organizations', 'consumers'].includes(msConfig.tenant)

export function isMicrosoftConfigured(): boolean {
  return Boolean(msConfig.clientId && msConfig.clientSecret)
}

/** Startup check: logs what's missing or risky. */
export function describeMicrosoftConfig(): string | null {
  if (!isMicrosoftConfigured()) return 'Microsoft sign-in disabled (set MS_CLIENT_ID and MS_CLIENT_SECRET to enable).'
  if (MULTI_TENANT && msConfig.allowedDomains.length === 0) {
    return `Microsoft sign-in is open to any "${msConfig.tenant}" account but MS_ALLOWED_DOMAINS is empty; ` +
      'sign-ins will be refused until you set MS_TENANT_ID to your tenant or list allowed domains.'
  }
  return null
}

const authority = `${msConfig.authorityHost}/${msConfig.tenant}`

// ─── Pending logins (state → PKCE verifier + nonce) ─────────────────────────
type Pending = { verifier: string; nonce: string; expires: number }
const pending = new Map<string, Pending>()
const b64url = (buf: Buffer) => buf.toString('base64url')

function sweep<T extends { expires: number }>(m: Map<string, T>) {
  const now = Date.now()
  for (const [k, v] of m) if (v.expires < now) m.delete(k)
}

export function buildAuthorizeUrl(): string {
  sweep(pending)
  const state = b64url(crypto.randomBytes(24))
  const nonce = b64url(crypto.randomBytes(24))
  const verifier = b64url(crypto.randomBytes(48))
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest())
  pending.set(state, { verifier, nonce, expires: Date.now() + 10 * 60_000 })

  const params = new URLSearchParams({
    client_id: msConfig.clientId!,
    response_type: 'code',
    redirect_uri: msConfig.redirectUri,
    response_mode: 'query',
    scope: 'openid profile email',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })
  return `${authority}/oauth2/v2.0/authorize?${params}`
}

// ─── ID token verification (Microsoft's published signing keys) ─────────────
type Jwk = { kid: string; kty: string; n: string; e: string }
let jwks: { keys: Jwk[]; fetched: number } | null = null

async function signingKey(kid: string): Promise<crypto.KeyObject> {
  const fresh = jwks && Date.now() - jwks.fetched < 60 * 60_000
  let key = fresh ? jwks!.keys.find((k) => k.kid === kid) : undefined
  if (!key) {
    // Keys rotate: refetch on an unknown kid (or when the cache is stale).
    const res = await fetch(`${authority}/discovery/v2.0/keys`)
    if (!res.ok) throw new Error('Could not load Microsoft signing keys.')
    jwks = { keys: ((await res.json()) as { keys: Jwk[] }).keys, fetched: Date.now() }
    key = jwks.keys.find((k) => k.kid === kid)
  }
  if (!key) throw new Error('Unknown Microsoft signing key.')
  return crypto.createPublicKey({ key: { kty: key.kty, n: key.n, e: key.e }, format: 'jwk' })
}

export type MicrosoftIdentity = { email: string; name: string | null; oid: string; tid: string }

type IdClaims = jwt.JwtPayload & {
  nonce?: string
  tid?: string
  oid?: string
  email?: string
  preferred_username?: string
  name?: string
}

async function verifyIdToken(idToken: string, nonce: string): Promise<MicrosoftIdentity> {
  const decoded = jwt.decode(idToken, { complete: true })
  const kid = decoded && typeof decoded === 'object' ? decoded.header.kid : undefined
  if (!kid) throw new Error('Malformed ID token from Microsoft.')

  const claims = jwt.verify(idToken, await signingKey(kid), {
    algorithms: ['RS256'],
    audience: msConfig.clientId,
    clockTolerance: 60,
  }) as IdClaims

  // Issuer: exactly our tenant, or (multi-tenant) the tenant named in `tid`.
  const tid = claims.tid ?? ''
  const expectedIss = `${msConfig.authorityHost}/${MULTI_TENANT ? tid : msConfig.tenant}/v2.0`
  if (claims.iss !== expectedIss) throw new Error('ID token issuer is not allowed.')
  if (claims.nonce !== nonce) throw new Error('ID token nonce mismatch.')

  const email = (claims.email ?? claims.preferred_username ?? '').trim().toLowerCase()
  if (!email.includes('@')) throw new Error('Your Microsoft account has no email address.')
  return { email, name: claims.name ?? null, oid: claims.oid ?? '', tid }
}

/** Handle the redirect back from Microsoft: validate state, redeem the code, verify the ID token. */
export async function completeAuthorization(code: string, state: string): Promise<MicrosoftIdentity> {
  const p = pending.get(state)
  pending.delete(state)
  if (!p || p.expires < Date.now()) throw new Error('This sign-in link has expired. Please try again.')

  const res = await fetch(`${authority}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: msConfig.clientId!,
      client_secret: msConfig.clientSecret!,
      grant_type: 'authorization_code',
      code,
      redirect_uri: msConfig.redirectUri,
      code_verifier: p.verifier,
      scope: 'openid profile email',
    }),
  })
  const data = (await res.json().catch(() => ({}))) as { id_token?: string; error_description?: string }
  if (!res.ok || !data.id_token) {
    console.error('[microsoft] token exchange failed:', data.error_description ?? res.status)
    throw new Error('Microsoft sign-in failed. Please try again.')
  }
  let identity: MicrosoftIdentity
  try {
    identity = await verifyIdToken(data.id_token, p.nonce)
  } catch (err) {
    // Details (bad signature/audience/issuer/nonce) go to the log, not the user.
    console.error('[microsoft] ID token rejected:', (err as Error).message)
    throw new Error('Microsoft sign-in could not be verified. Please try again.')
  }

  if (msConfig.allowedDomains.length > 0) {
    const domain = identity.email.split('@')[1]
    if (!msConfig.allowedDomains.includes(domain)) throw new Error(`Accounts from ${domain} are not allowed.`)
  } else if (MULTI_TENANT) {
    throw new Error('Microsoft sign-in is not restricted to an organisation yet. Ask an admin to set MS_TENANT_ID or MS_ALLOWED_DOMAINS.')
  }
  return identity
}

// ─── One-time handoff codes (callback → client) ─────────────────────────────
// The access token is never put in a URL; the client swaps this short-lived,
// single-use code for it over a normal POST.
type Handoff = { accessToken: string; user: { id: string; email: string }; expires: number }
const handoffs = new Map<string, Handoff>()

export function createHandoff(accessToken: string, user: { id: string; email: string }): string {
  sweep(handoffs)
  const code = b64url(crypto.randomBytes(32))
  handoffs.set(code, { accessToken, user, expires: Date.now() + 60_000 })
  return code
}

export function redeemHandoff(code: string): Omit<Handoff, 'expires'> | null {
  const h = handoffs.get(code)
  handoffs.delete(code)
  if (!h || h.expires < Date.now()) return null
  return { accessToken: h.accessToken, user: h.user }
}
