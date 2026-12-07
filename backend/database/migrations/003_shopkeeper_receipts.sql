BEGIN;
ALTER TABLE public.deliveries ALTER COLUMN helper_id DROP NOT NULL;
CREATE TABLE IF NOT EXISTS public.delivery_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
  delivery_id uuid NOT NULL UNIQUE REFERENCES public.deliveries(id),
  dispatched_by uuid NOT NULL REFERENCES public.users(id),
  dispatched_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid REFERENCES public.users(id),
  confirmed_at timestamptz,
  recipient_name varchar(150)
);
CREATE TABLE IF NOT EXISTS public.delivery_dispatch_items (
  dispatch_id uuid NOT NULL REFERENCES public.delivery_dispatches(id),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id),
  dispatched_quantity numeric(12,3) NOT NULL CHECK (dispatched_quantity > 0),
  received_quantity numeric(12,3) NOT NULL DEFAULT 0,
  PRIMARY KEY (dispatch_id, order_item_id),
  CHECK (received_quantity >= 0 AND received_quantity <= dispatched_quantity)
);
CREATE TABLE IF NOT EXISTS public.delivery_receipts (
  id uuid PRIMARY KEY,
  dispatch_id uuid NOT NULL REFERENCES public.delivery_dispatches(id),
  created_by uuid NOT NULL REFERENCES public.users(id),
  recipient_name varchar(150) NOT NULL,
  request_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.delivery_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id uuid NOT NULL REFERENCES public.delivery_dispatches(id),
  reported_by uuid NOT NULL REFERENCES public.users(id),
  kind varchar(30) NOT NULL CHECK (kind IN ('NOT_RECEIVED','MISSING','DAMAGED','OTHER')),
  description varchar(2000) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESPONDED','RESOLVED')),
  dealer_response varchar(2000),
  responded_by uuid REFERENCES public.users(id),
  resolved_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id uuid NOT NULL REFERENCES public.delivery_dispatches(id),
  actor_id uuid NOT NULL REFERENCES public.users(id),
  event_type varchar(40) NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id),
  order_id uuid NOT NULL REFERENCES public.orders(id),
  title varchar(150) NOT NULL,
  message varchar(1000) NOT NULL,
  dedupe_key varchar(200) NOT NULL UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_notifications_inbox ON public.user_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS delivery_issues_dispatch ON public.delivery_issues(dispatch_id, status);
CREATE INDEX IF NOT EXISTS delivery_events_dispatch ON public.delivery_events(dispatch_id, created_at);
COMMIT;
