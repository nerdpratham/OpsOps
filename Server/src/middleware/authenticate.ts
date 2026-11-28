import { Request, Response, NextFunction } from 'express'
import { verifyAccessToken } from '../utils/jwt'
import { getMe } from '../services/crm'

export interface AuthRequest extends Request {
  userId?: string
  token?: string
}

// Verifies a CRM-issued access token locally (shared JWT_SECRET).
export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization header.' })
    return
  }
  try {
    const token = header.slice(7)
    const payload = verifyAccessToken(token)
    req.userId = payload.sub
    req.token = token
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired token.' })
  }
}

// Must run after `authenticate`. Roles come from the CRM's users table.
export function requireRole(...roles: string[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const me = await getMe(req.token!)
      if (!me.role || !roles.includes(me.role)) {
        res.status(403).json({ error: 'You do not have permission to do this.' })
        return
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}
