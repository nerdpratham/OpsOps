import { prisma } from '../prisma'
import type { Prisma } from '../generated/prisma/client'

export function logActivity(
  projectId: string,
  actorUserId: string,
  entity: string,
  entityId: string,
  action: string,
  meta?: Prisma.InputJsonValue,
) {
  return prisma.activityLog
    .create({ data: { projectId, actorUserId, entity, entityId, action, meta } })
    .catch((err: Error) => console.error('[activity] failed to log:', err.message))
}
