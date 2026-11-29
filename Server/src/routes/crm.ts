import { Router, Response } from 'express'
import { prisma } from '../prisma'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { crm } from '../services/crm'

// Thin pass-throughs so the OpsOps client only needs to talk to one API.
const router = Router()
router.use(authenticate)

router.get('/users', async (req: AuthRequest, res: Response) => {
  res.json({ users: await crm.listUsers(req.token!) })
})

router.get('/plants', async (req: AuthRequest, res: Response) => {
  res.json({ plants: await crm.listPlants(req.token!) })
})

router.get('/verticals', async (req: AuthRequest, res: Response) => {
  res.json({ verticals: await crm.listVerticals(req.token!) })
})

// GET /crm/contacts?plantId=...
router.get('/contacts', async (req: AuthRequest, res: Response) => {
  const plantId = typeof req.query.plantId === 'string' ? req.query.plantId : undefined
  res.json({ contacts: await crm.listContacts(req.token!, plantId) })
})

// CRM leads, each flagged with the OpsOps project it was converted to (if any).
router.get('/leads', async (req: AuthRequest, res: Response) => {
  const leads = await crm.listLeads(req.token!)
  const projects = await prisma.project.findMany({
    where: { crmLeadId: { in: leads.map((l) => l.id) } },
    select: { id: true, crmLeadId: true },
  })
  const byLead = new Map(projects.map((p) => [p.crmLeadId, p.id]))
  res.json({ leads: leads.map((l) => ({ ...l, opsProjectId: byLead.get(l.id) ?? null })) })
})

export default router
