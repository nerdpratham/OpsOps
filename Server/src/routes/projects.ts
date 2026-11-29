import { Router, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { crm } from '../services/crm'
import { parse, HttpError, optionalDate, priority } from '../lib/http'
import { logActivity } from '../lib/activity'

const router = Router()
router.use(authenticate)

const projectStatus = z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'])
const projectType = z.enum(['BILLABLE', 'POC'])
const billingStatus = z.enum(['NOT_DUE', 'READY_TO_BILL', 'INVOICED', 'PAID'])
type ProjectStatus = z.infer<typeof projectStatus>
type ProjectType = z.infer<typeof projectType>
type BillingStatus = z.infer<typeof billingStatus>

const projectInput = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  status: projectStatus.optional(),
  priority: priority.optional(),
  type: projectType.optional(),
  billingStatus: billingStatus.optional(),
  invoiceNumber: z.string().nullable().optional(),
  crmPlantId: z.string().nullable().optional(),
  crmContactId: z.string().nullable().optional(),
  crmVerticalId: z.string().nullable().optional(),
  ownerUserId: z.string().optional(),
  startDate: optionalDate,
  dueDate: optionalDate,
  budget: z.number().nonnegative().nullable().optional(),
})

const projectCode = (n: number) => `PRJ-${String(n).padStart(4, '0')}`

/**
 * Billing rules, applied on every create/update:
 * - POC projects are never billed: billing fields are cleared.
 * - BILLABLE projects are billed on completion: NOT_DUE while in progress, and
 *   READY_TO_BILL automatically once COMPLETED (back to NOT_DUE if reopened).
 * - READY_TO_BILL / INVOICED / PAID can only be set on a COMPLETED project;
 *   INVOICED and PAID stamp invoicedAt / paidAt.
 */
function resolveBilling(
  prev: { type: ProjectType; status: ProjectStatus; billingStatus: BillingStatus | null; invoicedAt: Date | null; paidAt: Date | null } | null,
  input: { type?: ProjectType; status?: ProjectStatus; billingStatus?: BillingStatus },
) {
  const type = input.type ?? prev?.type ?? 'BILLABLE'
  const status = input.status ?? prev?.status ?? 'PLANNING'

  if (type === 'POC') {
    if (input.billingStatus) throw new HttpError(400, 'Demo / POC projects are not billed.')
    return { billingStatus: null, invoiceNumber: null, invoicedAt: null, paidAt: null }
  }

  let next: BillingStatus = input.billingStatus ?? prev?.billingStatus ?? 'NOT_DUE'
  if (input.billingStatus && input.billingStatus !== 'NOT_DUE' && status !== 'COMPLETED') {
    throw new HttpError(400, 'Billable projects are billed on completion. Mark the project Completed first.')
  }
  if (!input.billingStatus) {
    if (status === 'COMPLETED' && next === 'NOT_DUE') next = 'READY_TO_BILL'
    if (status !== 'COMPLETED' && next === 'READY_TO_BILL') next = 'NOT_DUE'
  }
  if (status !== 'COMPLETED' && (next === 'INVOICED' || next === 'PAID') && input.status) {
    throw new HttpError(400, 'This project has already been invoiced and cannot be reopened.')
  }

  const now = new Date()
  return {
    billingStatus: next,
    invoicedAt: next === 'INVOICED' || next === 'PAID' ? (prev?.invoicedAt ?? now) : null,
    paidAt: next === 'PAID' ? (prev?.paidAt ?? now) : null,
  }
}

// Progress = done tasks / all tasks (top-level and subtasks, excluding deleted).
async function withProgress<T extends { id: string }>(projects: T[]) {
  if (projects.length === 0) return []
  const counts = await prisma.task.groupBy({
    by: ['projectId', 'status'],
    where: { projectId: { in: projects.map((p) => p.id) }, deletedAt: null },
    _count: { _all: true },
  })
  return projects.map((p) => {
    const rows = counts.filter((c) => c.projectId === p.id)
    const total = rows.reduce((s, r) => s + r._count._all, 0)
    const done = rows.find((r) => r.status === 'DONE')?._count._all ?? 0
    return { ...p, taskCount: total, doneCount: done, progress: total ? Math.round((done / total) * 100) : 0 }
  })
}

// GET /projects/summary: counts per type plus the billing pipeline (contract value by billing status).
router.get('/summary', async (_req: AuthRequest, res: Response) => {
  const [byType, byBilling] = await Promise.all([
    prisma.project.groupBy({ by: ['type'], where: { deletedAt: null }, _count: { _all: true } }),
    prisma.project.groupBy({
      by: ['billingStatus'],
      where: { deletedAt: null, type: 'BILLABLE' },
      _count: { _all: true },
      _sum: { budget: true },
    }),
  ])
  res.json({
    types: Object.fromEntries(byType.map((r) => [r.type, r._count._all])),
    billing: Object.fromEntries(
      byBilling.map((r) => [r.billingStatus ?? 'NOT_DUE', { count: r._count._all, value: Number(r._sum.budget ?? 0) }]),
    ),
  })
})

// GET /projects?type=BILLABLE&billingStatus=READY_TO_BILL&status=ACTIVE&mine=true
router.get('/', async (req: AuthRequest, res: Response) => {
  const q = parse(
    z.object({
      status: projectStatus.optional(),
      type: projectType.optional(),
      billingStatus: billingStatus.optional(),
      mine: z.string().optional(),
    }),
    req.query,
  )
  const projects = await prisma.project.findMany({
    where: {
      deletedAt: null,
      status: q.status,
      type: q.type,
      billingStatus: q.billingStatus,
      ...(q.mine === 'true'
        ? { OR: [{ ownerUserId: req.userId }, { members: { some: { userId: req.userId } } }] }
        : {}),
    },
    include: { _count: { select: { milestones: true, members: true } } },
    orderBy: { updatedAt: 'desc' },
  })
  res.json(await withProgress(projects))
})

// GET /projects/:id
router.get('/:id', async (req: AuthRequest, res: Response) => {
  const project = await prisma.project.findFirst({
    where: { id: req.params.id as string, deletedAt: null },
    include: {
      members: true,
      milestones: { orderBy: [{ displayOrder: 'asc' }, { dueDate: 'asc' }] },
      activity: { orderBy: { createdAt: 'desc' }, take: 30 },
    },
  })
  if (!project) throw new HttpError(404, 'Project not found.')
  const [withP] = await withProgress([project])
  res.json(withP)
})

function assertDateOrder(start?: Date | null, due?: Date | null) {
  if (start && due && due < start) throw new HttpError(400, 'Due date cannot be before the start date.')
}

// POST /projects
router.post('/', async (req: AuthRequest, res: Response) => {
  const { memberUserIds = [], ...data } = parse(
    projectInput.extend({
      name: z.string().trim().min(1, 'Project name is required.'),
      memberUserIds: z.array(z.string()).optional(),
    }),
    req.body,
  )
  assertDateOrder(data.startDate, data.dueDate)

  // A contact must belong to the chosen client plant (both live in the CRM).
  if (data.crmContactId) {
    if (!data.crmPlantId) throw new HttpError(400, 'Choose a client before choosing a contact.')
    const contacts = await crm.listContacts(req.token!, data.crmPlantId)
    if (!contacts.some((c) => c.id === data.crmContactId)) {
      throw new HttpError(400, 'That contact does not belong to the selected client.')
    }
  }

  const ownerUserId = data.ownerUserId ?? req.userId!
  const memberIds = [...new Set(memberUserIds)].filter((id) => id !== ownerUserId)
  const project = await prisma.project.create({
    data: {
      ...data,
      budget: data.type === 'POC' ? null : data.budget,
      ...resolveBilling(null, data),
      completedAt: data.status === 'COMPLETED' ? new Date() : null,
      ownerUserId,
      createdByUserId: req.userId!,
      members: {
        create: [
          { userId: ownerUserId, role: 'MANAGER' as const },
          ...memberIds.map((userId) => ({ userId, role: 'MEMBER' as const })),
        ],
      },
    },
  })
  await logActivity(project.id, req.userId!, 'project', project.id, 'created', { type: project.type })
  res.status(201).json(project)
})

// POST /projects/from-lead/:leadId: convert a CRM lead into a project.
// Copies the plant, contact and vertical links, makes the lead's assignee the
// owner, and refuses to convert the same lead twice (crm_lead_id is unique).
router.post('/from-lead/:leadId', async (req: AuthRequest, res: Response) => {
  const leadId = req.params.leadId as string
  const overrides = parse(projectInput.partial(), req.body ?? {})

  const existing = await prisma.project.findUnique({ where: { crmLeadId: leadId } })
  if (existing) throw new HttpError(409, `This lead is already project ${projectCode(existing.number)}.`)

  const lead = await crm.getLead(leadId, req.token!)
  const client = lead.plant?.companyName ?? lead.plant?.plantName ?? 'Client'
  const ownerUserId = overrides.ownerUserId ?? lead.assignedToUserId ?? req.userId!
  const memberIds = [...new Set([ownerUserId, req.userId!])]

  const project = await prisma.project.create({
    data: {
      name: overrides.name ?? [client, lead.vertical?.verticalName].filter(Boolean).join(' – '),
      description: overrides.description ?? lead.remark,
      status: overrides.status ?? 'PLANNING',
      priority: overrides.priority,
      type: overrides.type ?? 'BILLABLE',
      ...resolveBilling(null, { type: overrides.type, status: overrides.status }),
      startDate: overrides.startDate,
      dueDate: overrides.dueDate,
      budget: overrides.budget,
      crmLeadId: lead.id,
      crmPlantId: lead.plantId,
      crmContactId: lead.contactId,
      crmVerticalId: lead.verticalId,
      ownerUserId,
      createdByUserId: req.userId!,
      members: {
        create: memberIds.map((userId) => ({
          userId,
          role: userId === ownerUserId ? ('MANAGER' as const) : ('MEMBER' as const),
        })),
      },
    },
  })
  await logActivity(project.id, req.userId!, 'project', project.id, 'created_from_lead', { crmLeadId: lead.id, type: project.type })
  res.status(201).json(project)
})

// PATCH /projects/:id
router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const data = parse(projectInput.partial(), req.body)
  const before = await prisma.project.findFirst({ where: { id: req.params.id as string, deletedAt: null } })
  if (!before) throw new HttpError(404, 'Project not found.')
  assertDateOrder(
    data.startDate !== undefined ? data.startDate : before.startDate,
    data.dueDate !== undefined ? data.dueDate : before.dueDate,
  )
  const billing = resolveBilling(before, data)
  const project = await prisma.project.update({
    where: { id: before.id },
    data: {
      ...data,
      ...billing,
      completedAt: data.status === 'COMPLETED' ? (before.completedAt ?? new Date()) : data.status ? null : undefined,
    },
  })

  // One activity entry per meaningful change.
  const log = (action: string, meta?: Record<string, string>) =>
    logActivity(project.id, req.userId!, 'project', project.id, action, meta)
  if (data.status && data.status !== before.status) await log('status_changed', { from: before.status, to: data.status })
  if (data.type && data.type !== before.type) await log('type_changed', { from: before.type, to: data.type })
  if (project.billingStatus && project.billingStatus !== before.billingStatus) {
    await log('billing_changed', { from: before.billingStatus ?? 'none', to: project.billingStatus })
  }
  if (!data.status && !data.type && project.billingStatus === before.billingStatus) await log('updated')
  res.json(project)
})

// DELETE /projects/:id (soft delete)
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  await prisma.project.update({ where: { id: req.params.id as string }, data: { deletedAt: new Date() } })
  res.status(204).end()
})

// ─── Members ────────────────────────────────────────────────────────────────
router.post('/:id/members', async (req: AuthRequest, res: Response) => {
  const data = parse(z.object({ userId: z.string(), role: z.enum(['MANAGER', 'MEMBER', 'VIEWER']).optional() }), req.body)
  const projectId = req.params.id as string
  const member = await prisma.projectMember.upsert({
    where: { projectId_userId: { projectId, userId: data.userId } },
    create: { projectId, ...data },
    update: { role: data.role },
  })
  res.status(201).json(member)
})

router.delete('/:id/members/:userId', async (req: AuthRequest, res: Response) => {
  await prisma.projectMember.delete({
    where: { projectId_userId: { projectId: req.params.id as string, userId: req.params.userId as string } },
  })
  res.status(204).end()
})

// ─── Milestones ─────────────────────────────────────────────────────────────
const milestoneInput = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'ACHIEVED', 'MISSED']).optional(),
  dueDate: optionalDate,
  displayOrder: z.number().int().optional(),
})

router.post('/:id/milestones', async (req: AuthRequest, res: Response) => {
  const data = parse(milestoneInput, req.body)
  const milestone = await prisma.milestone.create({ data: { ...data, projectId: req.params.id as string } })
  await logActivity(milestone.projectId, req.userId!, 'milestone', milestone.id, 'created', { title: milestone.title })
  res.status(201).json(milestone)
})

router.patch('/:id/milestones/:milestoneId', async (req: AuthRequest, res: Response) => {
  const data = parse(milestoneInput.partial(), req.body)
  const milestone = await prisma.milestone.update({
    where: { id: req.params.milestoneId as string, projectId: req.params.id as string },
    data,
  })
  res.json(milestone)
})

router.delete('/:id/milestones/:milestoneId', async (req: AuthRequest, res: Response) => {
  await prisma.milestone.delete({ where: { id: req.params.milestoneId as string, projectId: req.params.id as string } })
  res.status(204).end()
})

export default router
