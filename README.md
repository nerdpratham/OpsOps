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

## Sign in with Microsoft

Staff can sign in with their Microsoft work account (Outlook / Microsoft 365) as well as with a CRM email and password. The Microsoft account's email is matched (ignoring case) to a CRM user, and OpsOps issues the same kind of token the CRM does, so it works in both apps. The button only appears once it's configured.

**1. Register the app** (needs an admin of your Microsoft 365 organisation)

1. Go to [entra.microsoft.com](https://entra.microsoft.com) → **Applications → App registrations → New registration**.
2. Name: `OpsOps`. Supported account types: **Accounts in this organizational directory only** (single tenant).
3. Redirect URI: platform **Web**, `http://localhost:4100/auth/microsoft/callback`. Add your production URL later under **Authentication**, e.g. `https://ops-api.yourcompany.com/auth/microsoft/callback`.
4. **Register**. From the **Overview** page copy the **Application (client) ID** and the **Directory (tenant) ID**.
5. **Certificates & secrets → New client secret**: copy the secret's **Value** right away (it is shown only once). Note its expiry date; sign-in stops working when it expires.
6. **API permissions**: the default *Microsoft Graph → User.Read* is enough (sign-in uses `openid profile email`). If your organisation requires it, click **Grant admin consent**.

**2. Fill in `Server/.env`** (see `Server/.env.example`)

| Variable | Value |
|---|---|
| `MS_CLIENT_ID` | Application (client) ID |
| `MS_CLIENT_SECRET` | Client secret **Value** |
| `MS_TENANT_ID` | Directory (tenant) ID |
| `MS_REDIRECT_URI` | Exactly the redirect URI registered in step 3 |
| `MS_ALLOWED_DOMAINS` | Optional, e.g. `yourcompany.com` |
| `MS_AUTO_PROVISION` | `false` (only people already in the CRM) or `true` (create a CRM employee on first sign-in) |

Restart the API. It logs a `[config]` warning if something is missing.

**Who can sign in:** with `MS_AUTO_PROVISION="false"` (the default), an admin first adds the person in the CRM (Team page, no password needed), and they then sign in with Microsoft. Deactivated CRM users are refused.

**How it works:** authorization code flow with PKCE. The client secret stays on the server. The ID token's signature (Microsoft's published keys), audience, issuer (your tenant), nonce and expiry are all checked. The browser receives a one-time code rather than the token itself (`POST /auth/microsoft/exchange`). Pending sign-ins and one-time codes are held in memory, so run a single API instance or move them to a shared store before scaling out.

| Endpoint | Purpose |
|---|---|
| `GET /auth/providers` | `{ microsoft: true/false }`: whether to show the button |
| `GET /auth/microsoft/login` | Starts sign-in (redirects to Microsoft) |
| `GET /auth/microsoft/callback` | Microsoft redirects here; sends the browser back to the app with `?ms_code=` or `?ms_error=` |
| `POST /auth/microsoft/exchange` | `{ code }` → `{ accessToken, user }` |

## Known gaps / next steps

- **CRM `/auth/me` returns only `id`, `email`, `createdAt`.** For role-based permissions here (`requireRole` in `Server/src/middleware/authenticate.ts`) the CRM should also return `role` and `userName`; that is a one-line `select` change in `leads/Server/src/routes/auth.ts`.
- The CRM's lead statuses have no "Won" yet (`Submitted / In Process / Dead`). Adding a `Closed Won` status would let OpsOps show only won leads for conversion, or auto-create projects.
- Project-level permissions (only members can edit) aren't enforced yet; any signed-in CRM user can edit any project.
- Not built yet: task detail drawer (comments, subtasks, time log UI), timesheet and utilisation reports, Gantt / timeline, notifications (the CRM's SSE notifier can be reused).
