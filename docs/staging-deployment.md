# First staging deployment: Render

The repository includes a [Render Blueprint](../render.yaml) for the React static site, Express API and PostgreSQL 18 database. It requests free staging plans and keeps database access private by default. Confirm the deployment workspace and plan in Render before applying it.

## Before deployment

- Use the current Git repository. Commit source and lockfiles and exclude `.env`, logs, `node_modules`, backups and customer data.
- Keep staging separate from customer operations. Production mode disables simulated payment recording. For external UPI orders, the verified distributor can confirm the settled transfer after delivery. Automated online payments require a provider.
- Choose your service/database plans in Render before creating resources. Free PostgreSQL expires after 30 days; free web services are for evaluation rather than production. Check current plan terms in [Render's free-service documentation](https://render.com/docs/free).
- Use synthetic staging accounts and products. The schema contains no seed data. Never publish the local database's customer records by default.

## 1. PostgreSQL

Create a PostgreSQL database in the same Render region as the backend. Use its internal database URL for the backend's `DATABASE_URL` secret. Do not paste credentials into source files or chat.

Import `backend/database/schema.sql` once into a new, empty staging database with PostgreSQL 18 tooling and `psql -X -v ON_ERROR_STOP=1`. Use a trusted host with private database connectivity or temporarily allow only the operator's IP for the import and remove it afterward. Confirm the restore succeeds, then create staging-only accounts and catalog records. Admin provisioning requires a trusted operator.

Use the database URL and TLS settings documented by your host. Do not disable certificate verification to make a connection work. Set backup and retention settings before storing operational data.

## 2. Express web service

Connect the Git repository and configure:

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

`/health/live` checks that Express is running. `/health/ready` checks database connectivity and the required catalog, inventory receipt and delivery schema markers. Monitor the readiness endpoint and alert on sustained failures. Review API and database logs when readiness fails.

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
3. Run a synthetic checkout, distributor order confirmation, warehouse dispatch, shopkeeper receipt confirmation, distributor confirmation using a test UPI reference, and invoice download.
4. Test restock approval/rejection/cancellation, incoming-stock receipt, and credit ledger and receipt viewing.
5. Refresh nested frontend routes and check mobile layouts, keyboard focus and error messages.
6. Confirm no real money is processed and no customer data was imported.

Before opening to customers, configure scheduled encrypted PostgreSQL backups, choose off-host retention, and rehearse restoration into a separate database using PostgreSQL 18 tools. Run a new staging order after restoring and check existing orders, inventory, receipts and payment history. Keep backup credentials and dumps outside Git. Complete the role-permission and load reviews and verify any optional OAuth or online payment provider used at launch.

## References

- [Deploy an Express app](https://render.com/docs/deploy-node-express-app)
- [Render static sites](https://render.com/docs/static-sites)
- [Render service types](https://render.com/docs/service-types)
