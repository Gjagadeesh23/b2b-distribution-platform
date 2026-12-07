CREATE TABLE IF NOT EXISTS public.inventory_receipts (
  id uuid PRIMARY KEY,
  dealer_product_id uuid NOT NULL REFERENCES public.dealer_products(id),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  supplier_name varchar(200) NOT NULL DEFAULT '',
  receipt_reference varchar(100) NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.users(id),
  received_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_receipts_reference_unique
 ON public.inventory_receipts (dealer_product_id, lower(supplier_name), lower(receipt_reference))
 WHERE receipt_reference <> '';
CREATE INDEX IF NOT EXISTS inventory_receipts_product_date
 ON public.inventory_receipts (dealer_product_id, received_at DESC);
