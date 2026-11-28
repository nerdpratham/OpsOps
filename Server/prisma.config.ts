import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Must include `schema=ops` so migrations create tables in the ops schema,
    // not in `public` where the CRM's tables live.
    url: process.env['DATABASE_URL'],
  },
})
