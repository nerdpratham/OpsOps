import jwt from 'jsonwebtoken'

// Tokens are normally issued by the CRM (leads/Server). OpsOps verifies them, and
// issues identical ones itself only after a Microsoft sign-in, so JWT_SECRET and
// JWT_EXPIRES_IN must match the CRM's .env.
const ACCESS_SECRET = process.env.JWT_SECRET!

export function verifyAccessToken(token: string): { sub: string } {
  return jwt.verify(token, ACCESS_SECRET) as { sub: string }
}

/** Same format as the CRM's signAccessToken, so the token works in both apps. */
export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, ACCESS_SECRET, {
    expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as jwt.SignOptions['expiresIn'],
  })
}

/**
 * Short-lived token OpsOps uses to call the CRM on its own behalf (e.g. to look
 * up a user by email during Microsoft sign-in, before anyone is logged in).
 * The CRM's auth middleware only checks the signature, so any `sub` passes;
 * 'opsops-service' makes these calls easy to spot in logs.
 */
export function signServiceToken(): string {
  return jwt.sign({ sub: 'opsops-service' }, ACCESS_SECRET, { expiresIn: '1m' })
}
