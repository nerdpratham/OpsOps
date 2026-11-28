import { Router, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../prisma'
import { authenticate, AuthRequest } from '../middleware/authenticate'
import { parse, HttpError, optionalDate, priority } from '../lib/http'
import { logActivity } from '../lib/activity'

const router = Router()
router.use(authenticate)

const taskStatus = z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE'])

const taskInput = z.object({
  projectId: z.string(),
  milestoneId: z.string().nullable().optional(),
  parentTaskId: z.string().nullable().optional(),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: taskStatus.optional(),
  priority: priority.optional(),
  assigneeUserId: z.string().nullable().optional(),
  startDate: optionalDate,
  dueDate: optionalDate,
  estimateHours: z.number().nonnegative().nullable().optional(),
  position: z.number().int().optional(),
})

// GET /tasks?projectId=...&assignee=me&status=TODO
router.get('/', async (req: AuthRequest, res: Response) => {
  const q = parse(
    z.object({ projectId: z.string().optional(), assignee: z.string().optional(), status: taskStatus.optional() }),
    req.query,
  )
  const tasks = await prisma.task.findMany({
    where: {
      deletedAt: null,
      projectId: q.projectId,
      status: q.status,
      assigneeUserId: q.assignee === 'me' ? req.userId : q.assignee,
      project: { deletedAt: null },
    },
    include: {
      project: { select: { id: true, number: true, name: true } },
      milestone: { select: { id: true, title: true } },
      _count: { select: { subtasks: true, comments: true } },
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  })
  res.json(tasks)
})

router.get('/:id', async (req: AuthRequest, res: Response) => {
  const task = await prisma.task.findFirst({
    where: { id: req.params.id as string, deletedAt: null },
    include: {
      subtasks: { where: { deletedAt: null } },
      comments: { orderBy: { createdAt: 'asc' } },
      timeEntries: { orderBy: { workDate: 'desc' } },
    },
  })
  if (!task) throw new HttpError(404, 'Task not found.')
  res.json(task)
})

router.post('/', async (req: AuthRequest, res: Response) => {
  const data = parse(taskInput, req.body)
  const task = await prisma.task.create({
    data: { ...data, createdByUserId: req.userId!, completedAt: data.status === 'DONE' ? new Date() : null },
  })
  await logActivity(task.projectId, req.userId!, 'task', task.id, 'created', { title: task.title })
  res.status(201).json(task)
})

router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const data = parse(taskInput.omit({ projectId: true }).partial(), req.body)
  const before = await prisma.task.findFirst({ where: { id: req.params.id as string, deletedAt: null } })
  if (!before) throw new HttpError(404, 'Task not found.')
  const task = await prisma.task.update({
    where: { id: before.id },
    data: {
      ...data,
      completedAt: data.status === 'DONE' ? (before.completedAt ?? new Date()) : data.status ? null : undefined,
    },
  })
  if (data.status && data.status !== before.status) {
    await logActivity(task.projectId, req.userId!, 'task', task.id, 'status_changed', {
      from: before.status,
      to: data.status,
      title: task.title,
    })
  }
  res.json(task)
})

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  await prisma.task.update({ where: { id: req.params.id as string }, data: { deletedAt: new Date() } })
  res.status(204).end()
})

// ─── Comments ───────────────────────────────────────────────────────────────
router.post('/:id/comments', async (req: AuthRequest, res: Response) => {
  const { body } = parse(z.object({ body: z.string().min(1) }), req.body)
  const comment = await prisma.taskComment.create({
    data: { taskId: req.params.id as string, authorUserId: req.userId!, body },
  })
  res.status(201).json(comment)
})

export default router
