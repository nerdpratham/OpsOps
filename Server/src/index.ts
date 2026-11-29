import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import authRoutes from './routes/auth'
import crmRoutes from './routes/crm'
import projectRoutes from './routes/projects'
import taskRoutes from './routes/tasks'
import timeEntryRoutes from './routes/timeEntries'
import { errorHandler } from './lib/http'
import { describeMicrosoftConfig } from './services/microsoft'

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('same-value-as')) {
  console.warn('[config] JWT_SECRET is not set to the CRM secret; CRM logins will be rejected.')
}
const msNote = describeMicrosoftConfig()
if (msNote) console.warn(`[config] ${msNote}`)

// Same safety nets as the CRM server.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? reason.message : reason)
})
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err.message)
})

const app = express()
const PORT = process.env.PORT ?? 4100
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5174'

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true)
    if (origin === FRONTEND_URL) return cb(null, true)
    if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true)
    return cb(new Error('Not allowed by CORS'))
  },
  credentials: true,
}))
app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'opsops' })
})

app.use('/auth', authRoutes)
app.use('/crm', crmRoutes)
app.use('/projects', projectRoutes)
app.use('/tasks', taskRoutes)
app.use('/time-entries', timeEntryRoutes)

app.use(errorHandler)

app.listen(PORT, () => {
  console.log(`OpsOps API running on http://localhost:${PORT}`)
})
