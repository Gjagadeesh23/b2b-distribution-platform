# First staging deployment: Render

Use one Render workspace for the React static site, Express web service, and PostgreSQL database. This is a recommendation and preparation guide, not a completed deployment. No cloud services, paid resources, or accounts have been created.

## Before deployment

- Put the project in a private Git repository. Commit source and lockfiles; exclude `.env`, logs, `node_modules`, backups and customer data. The workspace was not a Git repository at the initial audit.
- Keep staging separate from customer operations. Payments are still simulated, OTP transport is not verified, and the broader security review remains open.
- Choose your service/database plans in Render before creating resources. Free PostgreSQL expires after 30 days; free web services are for evaluation rather than production. Check current plan terms in [Render's free-service documentation](https://render.com/docs/free).
- Use synthetic staging accounts and products. The schema contains no seed data. Never publish the local database's customer records by default.

## 1. PostgreSQL

Create a PostgreSQL database in the same Render region as the backend. Use its internal database URL for the backend's `DATABASE_URL` secret. Do not paste credentials into source files or chat.

Import `backend/database/schema.sql` once into a new, empty staging database with PostgreSQL 18 tooling. The snapshot declares `public` objects; never import it over an existing database. Confirm the restore succeeds, then create staging-only accounts and catalog records using a reviewed seed/setup process. No public admin-creation endpoint exists.

Use the database URL and TLS settings documented by your host. Do not disable certificate verification to make a connection work. Set backup and retention settings before storing operational data.

## 2. Express web service

Connect the private repository and configure:

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health-check path | `/health/ready` |
| Instances | One for the initial staging version; the in-process notification scheduler is not designed for multiple replicas |

Set environment variables in the host's secret settings:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Internal connection URL from the staging database |
| `JWT_SECRET` | A newly generated long random secret unique to staging |
| `CORS_ORIGINS` | Exact HTTPS frontend origin; comma-separated if multiple origins are required |
| `GOOGLE_CLIENT_ID` | Optional; configure only if testing Google sign-in |

Render supplies the port. The app reads `PORT`. `DATABASE_URL` takes precedence over the local `DB_*` settings.

`/health/live` checks that Express is running. `/health/ready` also checks PostgreSQL and returns 503 if the database is unavailable. A ready database connection does not prove that all schema objects or business flows are configured.

## 3. React static site

Configure a Render static site:

| Setting | Value |
| --- | --- |
| Root directory | `frontend` |
| Build command | `npm ci && npm run build` |
| Publish directory | `dist` |
| `VITE_API_URL` | Backend HTTPS URL followed by `/api` |
| `VITE_GOOGLE_CLIENT_ID` | Optional matching Google web client ID |

Add a rewrite from `/*` to `/index.html` so refreshing `/orders`, `/inventory`, or another client route works. Set the backend's `CORS_ORIGINS` to the final frontend origin, then redeploy the backend. Vite variables are embedded at build time, so rebuild the static site after changing them.

Frontend environment variables are public. Never put database passwords, JWT secrets, or private payment credentials in `VITE_*` variables.

## 4. Staging acceptance

1. Verify `/health/live` and `/health/ready` over HTTPS.
2. Sign in as each staging role and verify role redirects and sign-out.
3. Complete a synthetic cart → order → dealer confirmation → assignment → demo payment → OTP → delivered → invoice workflow.
4. Test restock approval/rejection/cancellation, incoming-stock receipt, credit payments and receipt downloads.
5. Refresh nested frontend routes and check mobile layouts, keyboard focus and error messages.
6. Confirm no real money is processed and no customer data was imported.

Do not label the staging site production-ready until live payment verification, OTP transport, configured OAuth, remaining API security review, backups and concurrent-load checks are complete. CORS controls browser access; it does not replace authentication or authorization.

## References

- [Deploy an Express app](https://render.com/docs/deploy-node-express-app)
- [Render static sites](https://render.com/docs/static-sites)
- [Render service types](https://render.com/docs/service-types)
