# Dealer replenishment workflow

## Daily use

1. Open Inventory and review the Restock planner. Out-of-stock products appear first, followed by low stock, missing targets, and optional top-ups. Items covered by incoming stock are marked Already incoming.
2. Set a minimum alert level and a target for each product. Suggestions use saved values: `max(target − available − incoming, 0)`. A target of zero means no buying quantity is suggested.
3. Download the restock list as CSV for supplier planning. Downloading does not place a supplier order or change stock.
4. When a separate supplier delivery arrives, use Add stock. Enter the quantity actually received, supplier, delivery receipt reference and optional notes. The reference should identify this receipt of this product; an invoice covering several partial deliveries may need distinct receipt references.
5. Check Receipt history to verify what was entered. It shows the latest 100 manually recorded deliveries from this feature onward. Existing opening-stock entries and restock-request completions remain separate inventory transactions.
6. If the goods belong to an already-approved restock request, confirm receipt in Restock requests. That moves incoming stock into physical stock. The manual receipt dialog warns about this distinction when incoming stock exists.

Physical stock is only increased when goods are recorded as received. Reservations are preserved. A stock setting or downloaded list never increases available inventory.

## Duplicate and failure handling

- Each dialog creates a receipt ID reused when a failed request is retried. A repeated request with the same ID and details returns the existing receipt without increasing stock again.
- Reusing that ID with different details is rejected.
- A nonempty delivery reference can only be recorded once for the same product and supplier (case-insensitive). Choose distinct references for distinct partial deliveries.
- Receipt creation, physical-stock update and the `STOCK_IN` audit entry commit together. A failure rolls them all back.
- The history endpoint scopes records to the authenticated dealer. The inventory routes require a verified dealer.

These checks cannot identify a duplicate manually entered with a new ID and no reference; recording a supplier delivery reference is recommended.

## Database and rollout

The local database has been migrated using `backend/database/migrations/002_inventory_receipts.sql`. Apply this migration to an existing staging/production database before starting this version. The fresh-install schema snapshot also includes the receipt table and indexes.

`POST /api/inventory/add-stock` remains compatible with `dealerProductId` and `quantity`. New clients additionally send `receipt_id`, `supplier_name`, `receipt_reference`, and `notes`. Old clients without a receipt ID receive a generated ID but cannot benefit from request retry deduplication.

`GET /api/inventory/receipts` returns the dealer's most recent 100 receipts. Optional `dealerProductId` filters to one product.

## Verification

The database suite passed 44 tests including same-ID retries, duplicate references, role checks, scoped receipt history and rollback of stock/receipt records after an audit-entry failure. Four planner/export tests cover incoming-stock deduction, unset targets, urgency sorting and CSV escaping. Lint/build and initial page rendering are checked separately; interactive browser verification is still needed.
