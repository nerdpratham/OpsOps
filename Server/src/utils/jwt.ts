import jwt from 'jsonwebtoken'

// Tokens are issued by the CRM (leads/Server). OpsOps only verifies them, so
// JWT_SECRET must be identical in both .env files.
const ACCESS_SECRET = process.env.JWT_SECRET!

export function verifyAccessToken(token: string): { sub: string } {
  return jwt.verify(token, ACCESS_SECRET) as { sub: string }
}
