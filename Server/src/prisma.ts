import { PrismaClient } from './generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

// Same connection handling as the CRM (leads/Server/src/prisma.ts): strip the URL's
// sslmode/schema params and set SSL explicitly (Aiven uses a private CA), and give
// the pool an 'error' listener so a dropped idle connection doesn't crash the process.
const connectionString = (process.env.DATABASE_URL ?? '')
  .replace(/([?&])(sslmode|schema)=[^&]*/gi, '$1')
  .replace(/&&+/g, '&')
  .replace(/[?&]$/, '')

const pool = new Pool({
  connectionString,
  ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  max: 10,
})
pool.on('error', (err) => {
  console.error('[db pool] idle client error (recovering):', err.message)
})

// Queries go to the `ops` schema, isolated from the CRM's `public` tables.
const adapter = new PrismaPg(pool, { schema: process.env.DB_SCHEMA ?? 'ops' })
export const prisma = new PrismaClient({ adapter })
