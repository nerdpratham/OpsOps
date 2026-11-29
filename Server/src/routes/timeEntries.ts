import { Router, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { parse, HttpError } from '../lib/http'

const router = Router()
router.use(authenticate)

// GET /time-entries?from=2026-11-01&to=2026-11-30&userId=me&projectId=...
router.get('/', async (req: AuthRequest, res: Response) => {
  const q = parse(
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      userId: z.string().optional(),
      projectId: z.string().optional(),
    }),
    req.query,
  )
  const entries = await prisma.timeEntry.findMany({
    where: {
      userId: q.userId === 'me' ? req.userId : q.userId,
      workDate: { gte: q.from, lte: q.to },
      task: { projectId: q.projectId, deletedAt: null },
    },
    include: { task: { select: { id: true, title: true, projectId: true } } },
    orderBy: { workDate: 'desc' },
  })
  res.json(entries)
})

router.post('/', async (req: AuthRequest, res: Response) => {
  const data = parse(
    z.object({
      taskId: z.string(),
      workDate: z.coerce.date(),
      hours: z.number().positive().max(24),
      note: z.string().nullable().optional(),
      isBillable: z.boolean().optional(),
    }),
    req.body,
  )
  // Billable by default on BILLABLE projects; never billable on Demo / POC projects.
  const task = await prisma.task.findFirst({
    where: { id: data.taskId, deletedAt: null },
    select: { project: { select: { type: true } } },
  })
  if (!task) throw new HttpError(404, 'Task not found.')
  const isBillable = task.project.type === 'POC' ? false : (data.isBillable ?? true)
  const entry = await prisma.timeEntry.create({ data: { ...data, isBillable, userId: req.userId! } })
  res.status(201).json(entry)
})

// Users can only delete their own entries.
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  const entry = await prisma.timeEntry.findUnique({ where: { id: req.params.id as string } })
  if (!entry) throw new HttpError(404, 'Time entry not found.')
  if (entry.userId !== req.userId) throw new HttpError(403, 'You can only delete your own time entries.')
  await prisma.timeEntry.delete({ where: { id: entry.id } })
  res.status(204).end()
})

export default router
