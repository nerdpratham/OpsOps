# OpsOps

Operations and project management for the team. It is built to sit alongside the **LeadOps CRM** (`../leads`): sales works a lead in the CRM, and once it is won, ops converts it into a project here and delivers it.

Stack (same as the CRM): React 19 + Vite + Tailwind 4 · Express 5 + TypeScript · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL · Zod · JWT

```
opsops/
├── Server/   API on :4100   (prisma/schema.prisma, src/routes/*, src/services/crm.ts)
└── Client/   web on :5174   (src/pages/*, src/lib/api.ts)
```

## How it connects to the CRM

| Concern | Approach |
|---|---|
| **Login / identity** | The CRM is the only identity provider. The OpsOps client signs in against the CRM's `/auth/login`; the OpsOps API verifies the same JWT locally, so **`JWT_SECRET` must match `leads/Server/.env`**. No separate accounts. |
| **Database** | Same Postgres database, but OpsOps tables live in their own **`ops` schema**. Each app runs its own migrations and neither can drop or alter the other's tables. |
| **CRM data** | Users, plants (clients), contacts, verticals and leads stay in the CRM. OpsOps stores only their ids (`crm_lead_id`, `crm_plant_id`, `owner_user_id`, …), with no cross-schema foreign keys, and reads details through `Server/src/services/crm.ts`, forwarding the caller's token. |
| **Lead → project** | `POST /projects/from-lead/:leadId` pulls the lead from the CRM, copies its plant/contact/vertical links, makes the lead's assignee the project owner, and refuses to convert the same lead twice. |

## Data model (`ops` schema)

- **Project**: `PRJ-0001` numbering, status (planning → active → on hold → completed / cancelled), priority, dates, CRM links, soft delete. Two types:
  - **Billable**: client work, **billed on completion**. Billing status runs *Not due → Ready to bill → Invoiced → Paid*: it becomes *Ready to bill* automatically when the project is completed, can't be invoiced before then, and an invoiced project can't be reopened. `budget` is the contract value; also stores the invoice number and invoiced/paid dates.
  - **Demo / POC**: demos and proofs of concept. Never billed (billing fields stay empty), and time logged on them is always non-billable. Can be switched to Billable if it turns into paid work.
- **ProjectMember**: CRM user + role (manager / member / viewer)
- **Milestone**: per project, with status and due date
- **Task**: board status (to do → in progress → in review → blocked → done), priority, assignee, estimate, subtasks, soft delete
- **TaskComment**, **TimeEntry** (hours per task per day, billable flag)
- **ActivityLog**: audit trail of project/task/milestone changes

## API

| Method & path | Purpose |
|---|---|
| `GET /health` | Liveness |
| `GET /auth/me` | Current user (from the CRM) |
| `GET /crm/users` · `/crm/plants` · `/crm/leads` | CRM pass-throughs (leads include `opsProjectId` if already converted) |
| `GET/POST /projects` · `GET/PATCH/DELETE /projects/:id` | Projects (`?type=BILLABLE\|POC`, `?billingStatus=`, `?status=`, `?mine=true`; list includes progress %) |
| `GET /projects/summary` | Project count per type, and billable contract value per billing status |
| `POST /projects/from-lead/:leadId` | Convert a CRM lead into a project |
| `POST/DELETE /projects/:id/members[/:userId]` | Membership |
| `POST/PATCH/DELETE /projects/:id/milestones[/:milestoneId]` | Milestones |
| `GET/POST /tasks` · `GET/PATCH/DELETE /tasks/:id` | Tasks (`?projectId=`, `?assignee=me`, `?status=`) |
| `POST /tasks/:id/comments` | Comment on a task |
| `GET/POST /time-entries` · `DELETE /time-entries/:id` | Time logging (`?from=&to=&userId=me&projectId=`) |

## Setup

1. **Server env:** edit `Server/.env` (copied from `.env.example`):
   - `DATABASE_URL`: the CRM's connection string, **with `&schema=ops` appended**
   - `JWT_SECRET`: identical to the CRM's
   - `CRM_API_URL`: where the CRM server runs (default `http://localhost:3000`)
2. **Create the ops tables** (touches only the `ops` schema):
   ```bash
   cd Server
   npm install
   npm run db:migrate -- --name init
   ```
3. **Run everything:**
   ```bash
   # terminal 1: CRM API          cd ../leads/Server && npm run dev   (:3000)
   # terminal 2: OpsOps API       cd Server && npm run dev            (:4100)
   # terminal 3: OpsOps web       cd Client && npm install && npm run dev  (:5174)
   ```
   Sign in with a CRM account. In dev, the "Dev login" button uses the CRM's `/auth/dev-login`.

## Known gaps / next steps

- **CRM `/auth/me` returns only `id`, `email`, `createdAt`.** For role-based permissions here (`requireRole` in `Server/src/middleware/authenticate.ts`) the CRM should also return `role` and `userName`; that is a one-line `select` change in `leads/Server/src/routes/auth.ts`.
- The CRM's lead statuses have no "Won" yet (`Submitted / In Process / Dead`). Adding a `Closed Won` status would let OpsOps show only won leads for conversion, or auto-create projects.
- Project-level permissions (only members can edit) aren't enforced yet; any signed-in CRM user can edit any project.
- Not built yet: task detail drawer (comments, subtasks, time log UI), timesheet and utilisation reports, Gantt / timeline, notifications (the CRM's SSE notifier can be reused).
