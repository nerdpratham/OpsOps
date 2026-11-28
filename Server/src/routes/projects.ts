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

const projectInput = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  status: projectStatus.optional(),
  priority: priority.optional(),
  crmPlantId: z.string().nullable().optional(),
  crmContactId: z.string().nullable().optional(),
  crmVerticalId: z.string().nullable().optional(),
  ownerUserId: z.string().optional(),
  startDate: optionalDate,
  dueDate: optionalDate,
  budget: z.number().nonnegative().nullable().optional(),
})

const projectCode = (n: number) => `PRJ-${String(n).padStart(4, '0')}`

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

// GET /projects?status=ACTIVE&mine=true
router.get('/', async (req: AuthRequest, res: Response) => {
  const q = parse(z.object({ status: projectStatus.optional(), mine: z.string().optional() }), req.query)
  const projects = await prisma.project.findMany({
    where: {
      deletedAt: null,
      status: q.status,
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

// POST /projects
router.post('/', async (req: AuthRequest, res: Response) => {
  const data = parse(projectInput, req.body)
  const ownerUserId = data.ownerUserId ?? req.userId!
  const project = await prisma.project.create({
    data: {
      ...data,
      ownerUserId,
      createdByUserId: req.userId!,
      members: { create: { userId: ownerUserId, role: 'MANAGER' } },
    },
  })
  await logActivity(project.id, req.userId!, 'project', project.id, 'created')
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
  await logActivity(project.id, req.userId!, 'project', project.id, 'created_from_lead', { crmLeadId: lead.id })
  res.status(201).json(project)
})

// PATCH /projects/:id
router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const data = parse(projectInput.partial(), req.body)
  const before = await prisma.project.findFirst({ where: { id: req.params.id as string, deletedAt: null } })
  if (!before) throw new HttpError(404, 'Project not found.')
  const project = await prisma.project.update({
    where: { id: before.id },
    data: {
      ...data,
      completedAt: data.status === 'COMPLETED' ? (before.completedAt ?? new Date()) : data.status ? null : undefined,
    },
  })
  const statusChanged = data.status && data.status !== before.status
  await logActivity(
    project.id,
    req.userId!,
    'project',
    project.id,
    statusChanged ? 'status_changed' : 'updated',
    statusChanged ? { from: before.status, to: data.status! } : undefined,
  )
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
