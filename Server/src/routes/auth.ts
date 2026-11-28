import { Router, Response } from 'express'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { getMe } from '../services/crm'

// Login/signup live in the CRM. OpsOps only exposes "who am I" (from the CRM).
const router = Router()

router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await getMe(req.token!)
  res.json({ user })
})

export default router
