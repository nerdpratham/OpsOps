import { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { CrmError } from '../services/crm'

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** Parse with Zod or throw a 400 carrying the first issue's message. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data)
  if (!r.success) {
    const issue = r.error.issues[0]
    throw new HttpError(400, `${issue.path.join('.') || 'body'}: ${issue.message}`)
  }
  return r.data
}

/** Global error handler: register last in index.ts. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError || err instanceof CrmError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  const code = (err as { code?: string }).code
  if (code === 'P2025') {
    res.status(404).json({ error: 'Not found.' })
    return
  }
  if (code === 'P2002') {
    res.status(409).json({ error: 'Already exists.' })
    return
  }
  console.error('[error]', err)
  res.status(500).json({ error: 'Something went wrong.' })
}

// Shared Zod helpers
export const optionalDate = z.coerce.date().nullable().optional()
export const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
