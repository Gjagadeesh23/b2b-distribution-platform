# B2B Distribution Platform

Latest verification results and remaining limits: [Project audit](docs/project-audit.md).

Next release step: [Staging deployment guide](docs/staging-deployment.md).

React/Vite frontend and Express/PostgreSQL backend for shopkeepers, dealers, and delivery helpers.

## App screenshots

The catalog and dashboard show sample data.

### Shopkeeper catalog

![Shopkeeper catalog with product photos, stock filters, sorting, and prices](docs/screenshots/shopkeeper-catalog.webp)

### Distributor dashboard

![Distributor dashboard with order metrics, sales charts, and navigation](docs/screenshots/distributor-dashboard.webp)

### Sign-in page

![SupplyLane sign-in page with email or phone and Google sign-in options](docs/screenshots/sign-in.webp)

## Local setup

1. Install dependencies with `npm ci` in both `backend` and `frontend`.
2. Copy each `.env.example` to `.env` and set local values. Preserve any existing `.env`.
3. Create an empty PostgreSQL database, then restore the schema using `psql -X -v ON_ERROR_STOP=1 -U postgres -d b2b_distribution -f backend/database/schema.sql`. The schema-only snapshot requires PostgreSQL 18 tooling and includes the migrations. Incremental SQL files for older installations are in `backend/database/migrations`.
4. Run `npm run dev` in `backend`, then in `frontend`. The API defaults to port 5000; use the frontend URL printed by Vite.
5. Use `npm run build` and `npm run lint` in `frontend` for verification.

Never commit credentials or use real payment details during development.

Open the frontend as a guest to explore sample data and try checkout without a backend account. On a disposable local database, set `ENABLE_DEMO_PAYMENTS=true` in the backend environment to test simulated payment recording. Production mode disables simulated payment recording.

For an external UPI order, the shopkeeper confirms delivery and pays the distributor directly. The verified distributor opens the delivered order, checks the settled transfer, and records its UPI reference. The app records confirmation and clears the bill without initiating a transfer.

Distributors can schedule a credit balance reminder in **Payment reminders**. Shopkeepers open it from **Notifications** and can reply **Pay tomorrow** or propose a **Partial payment**. The distributor records the partial payment after verifying the settled UPI transfer. Apply migration `004_partial_payment_proposals.sql` to upgrade an existing database.

## Completion checklist

Initial source review and frontend checks, November 12, 2026. These findings are not a complete security audit.

- [ ] Add database seed data for signed-in testing. The guest workspace has independent sample data for each role.
- [ ] Verify registration, login, dealer approval, and expired sessions in the browser. Admin routing is connected and delivery-helper login redirects now match the configured route.
- [ ] Verify catalog, cart, checkout, dealer acceptance, inventory changes, delivery assignment, and proof of delivery as one complete flow.
- [ ] Complete the access audit across all API modules. Payment account routes now check ownership; order details and legacy delivery routes now require authentication and ownership.
- [ ] Integrate an online payment provider with verified server callbacks. Simulated payment recording is opt-in for development and disabled in production.
- [ ] Verify credit balances, ledger consistency, reminders, receipts, cancellation, and stock restoration, including concurrent requests.
- [x] Fix frontend lint failures: current lint passes with no errors or warnings.
- [ ] Extend backend tests to cover transactions and complete end-to-end workflows. Run `npm test` in `backend` for the initial ownership and unauthenticated-route regression tests.
- [ ] Configure production CORS, HTTPS, secret management, request limits, error responses, backups, monitoring, and deployment.
- [x] Use the configurable API URL in AdminDashboard.jsx as well as the shared API client.

## Initial verification

- Frontend production build: passed; Vite reported a large JavaScript bundle.
- Frontend lint: passes with no errors or warnings after cleanup.
- PostgreSQL connection and order/account ownership query execution: verified against the local database.
- Backend regression tests: 4 passed, including cancelled-payment rollback and anonymous access rejection for eight endpoint/method combinations.
- Local PostgreSQL 18 checks passed on December 7, 2026, including a clean schema restore, 56 automated backend checks, a signed-in HTTP order flow, competing checkout and payment requests, and a backup restore. The distributor payment form passed a mobile Chrome check. Staging deployment remains pending.

The workspace backend controller is `backend/src/controllers/paymentController.js`. A separate copy in Downloads is not used by this backend.

## Frontend progress

The completed restock request flow, API contract, and test instructions are documented in [Restock workflow](docs/restock-workflow.md).

- Corrected delivery-helper login redirects and added the protected admin dashboard route.
- Removed unused code and a redundant inventory request on the product management page.
- Connected the inventory target-stock save button and use persisted target levels in restock recommendations.
- Separated the auth context/hook from the provider and stabilized order-details fetching dependencies.
- Rebuilt the dealer dashboard layout with sales and order-status charts, recent orders, and module navigation.
- Browser verification of these changes and a complete checkout/delivery/payment workflow are still outstanding.
