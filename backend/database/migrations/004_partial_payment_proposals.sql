ALTER TABLE public.payment_notification_responses
  ADD COLUMN IF NOT EXISTS requires_payment_confirmation boolean NOT NULL DEFAULT false;
