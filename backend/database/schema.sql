--
-- PostgreSQL database dump
--

\restrict YHDAg4LiLJmVfWhvU7hLwHXN0MofI8kDTUs783vLlGRbbD7KhtQDp3i4detlQbO

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cart_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cart_id uuid NOT NULL,
    dealer_product_id uuid NOT NULL,
    quantity numeric(12,3) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT cart_items_quantity_check CHECK ((quantity > (0)::numeric))
);


--
-- Name: carts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT carts_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'CONVERTED'::character varying, 'ABANDONED'::character varying])::text[])))
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    parent_category_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: credit_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.credit_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_shopkeeper_id uuid NOT NULL,
    current_balance numeric(14,2) DEFAULT 0 NOT NULL,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT credit_accounts_balance_check CHECK ((current_balance >= (0)::numeric)),
    CONSTRAINT credit_accounts_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'CLOSED'::character varying])::text[])))
);


--
-- Name: dealer_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dealer_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_id uuid NOT NULL,
    product_id uuid NOT NULL,
    sku character varying(100),
    image_url text,
    selling_price numeric(12,2) NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT dealer_products_selling_price_check CHECK ((selling_price >= (0)::numeric)),
    CONSTRAINT dealer_products_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: dealer_shopkeepers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dealer_shopkeepers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    payment_terms character varying(50) DEFAULT 'IMMEDIATE'::character varying NOT NULL,
    credit_limit numeric(14,2) DEFAULT 0 NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT dealer_shopkeepers_credit_limit_check CHECK ((credit_limit >= (0)::numeric)),
    CONSTRAINT dealer_shopkeepers_payment_terms_check CHECK (((payment_terms)::text = ANY ((ARRAY['IMMEDIATE'::character varying, '1_DAY'::character varying, '3_DAYS'::character varying, '7_DAYS'::character varying, '15_DAYS'::character varying, '30_DAYS'::character varying, 'CUSTOM'::character varying])::text[]))),
    CONSTRAINT dealer_shopkeepers_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: dealers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dealers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    business_name character varying(255) NOT NULL,
    business_phone character varying(15) NOT NULL,
    address_line1 text NOT NULL,
    address_line2 text,
    city character varying(100) NOT NULL,
    state character varying(100) NOT NULL,
    pincode character varying(10) NOT NULL,
    verification_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    gst_number character varying(15),
    CONSTRAINT dealers_gst_number_format CHECK (((gst_number IS NULL) OR ((gst_number)::text ~ '^[0-9]{2}[A-Z0-9]{13}$'::text))),
    CONSTRAINT dealers_verification_status_check CHECK (((verification_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFIED'::character varying, 'REJECTED'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deliveries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    helper_id uuid NOT NULL,
    status character varying(30) DEFAULT 'ASSIGNED'::character varying NOT NULL,
    assigned_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    out_for_delivery_at timestamp with time zone,
    attempted_at timestamp with time zone,
    delivered_at timestamp with time zone,
    failed_at timestamp with time zone,
    failure_reason character varying(255),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT deliveries_status_check CHECK (((status)::text = ANY ((ARRAY['ASSIGNED'::character varying, 'OUT_FOR_DELIVERY'::character varying, 'DELIVERY_ATTEMPTED'::character varying, 'DELIVERED'::character varying, 'FAILED'::character varying, 'RETURNED'::character varying])::text[])))
);


--
-- Name: delivery_helpers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_helpers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    dealer_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    phone character varying(15) NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT delivery_helpers_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: delivery_otps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_otps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    delivery_id uuid NOT NULL,
    otp_code character varying(6) NOT NULL,
    status character varying(30) DEFAULT 'GENERATED'::character varying NOT NULL,
    generated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    verified_at timestamp with time zone,
    verification_attempts integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT delivery_otps_attempts_check CHECK ((verification_attempts >= 0)),
    CONSTRAINT delivery_otps_status_check CHECK (((status)::text = ANY ((ARRAY['GENERATED'::character varying, 'ACTIVE'::character varying, 'VERIFIED'::character varying, 'EXPIRED'::character varying, 'FAILED'::character varying])::text[])))
);


--
-- Name: inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_product_id uuid NOT NULL,
    physical_quantity numeric(12,3) DEFAULT 0 NOT NULL,
    reserved_quantity numeric(12,3) DEFAULT 0 NOT NULL,
    in_transit_quantity numeric(12,3) DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    low_stock_threshold numeric DEFAULT 10 NOT NULL,
    target_stock_level numeric(12,3) DEFAULT 0,
    CONSTRAINT chk_inventory_reserved CHECK ((reserved_quantity <= physical_quantity)),
    CONSTRAINT inventory_in_transit_quantity_check CHECK ((in_transit_quantity >= (0)::numeric)),
    CONSTRAINT inventory_physical_quantity_check CHECK ((physical_quantity >= (0)::numeric)),
    CONSTRAINT inventory_reserved_quantity_check CHECK ((reserved_quantity >= (0)::numeric))
);


--
-- Name: inventory_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_product_id uuid NOT NULL,
    transaction_type character varying(30) NOT NULL,
    quantity numeric(12,3) NOT NULL,
    reference_type character varying(50),
    reference_id uuid,
    previous_quantity numeric(12,3),
    new_quantity numeric(12,3),
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_inventory_transaction_quantities CHECK ((((previous_quantity IS NULL) OR (previous_quantity >= (0)::numeric)) AND ((new_quantity IS NULL) OR (new_quantity >= (0)::numeric)))),
    CONSTRAINT inventory_transactions_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT inventory_transactions_transaction_type_check CHECK (((transaction_type)::text = ANY ((ARRAY['STOCK_IN'::character varying, 'RESERVE'::character varying, 'RELEASE_RESERVATION'::character varying, 'DISPATCH'::character varying, 'DELIVER'::character varying, 'RETURN'::character varying, 'ADJUSTMENT'::character varying])::text[])))
);


--
-- Name: invoice_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    order_item_id uuid NOT NULL,
    product_name character varying(255) NOT NULL,
    brand character varying(255),
    unit character varying(100),
    pack_size character varying(100),
    quantity numeric(14,3) NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    gst_rate numeric(5,2),
    taxable_amount numeric(14,2) NOT NULL,
    cgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    igst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    tax_amount numeric(14,2) DEFAULT 0 NOT NULL,
    line_total numeric(14,2) NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT invoice_items_cgst_amount_check CHECK ((cgst_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_gst_rate_check CHECK ((gst_rate >= (0)::numeric)),
    CONSTRAINT invoice_items_igst_amount_check CHECK ((igst_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_line_total_check CHECK ((line_total >= (0)::numeric)),
    CONSTRAINT invoice_items_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT invoice_items_sgst_amount_check CHECK ((sgst_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_tax_amount_check CHECK ((tax_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_taxable_amount_check CHECK ((taxable_amount >= (0)::numeric)),
    CONSTRAINT invoice_items_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_number character varying(50) NOT NULL,
    order_id uuid NOT NULL,
    dealer_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    dealer_business_name character varying(255) NOT NULL,
    dealer_gst_number character varying(15),
    shop_name character varying(255) NOT NULL,
    shop_gst_number character varying(15),
    subtotal numeric(14,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(14,2) DEFAULT 0 NOT NULL,
    taxable_amount numeric(14,2) DEFAULT 0 NOT NULL,
    cgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    sgst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    igst_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total_tax_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total_amount numeric(14,2) DEFAULT 0 NOT NULL,
    invoice_status character varying(30) DEFAULT 'ISSUED'::character varying NOT NULL,
    issued_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_invoice_amounts CHECK (((subtotal >= (0)::numeric) AND (discount_amount >= (0)::numeric) AND (taxable_amount >= (0)::numeric) AND (cgst_amount >= (0)::numeric) AND (sgst_amount >= (0)::numeric) AND (igst_amount >= (0)::numeric) AND (total_tax_amount >= (0)::numeric) AND (total_amount >= (0)::numeric)))
);


--
-- Name: ledger_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ledger_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    credit_account_id uuid NOT NULL,
    entry_type character varying(30) NOT NULL,
    amount numeric(14,2) NOT NULL,
    previous_balance numeric(14,2) NOT NULL,
    new_balance numeric(14,2) NOT NULL,
    reference_type character varying(50),
    reference_id uuid,
    description character varying(255),
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ledger_entries_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT ledger_entries_entry_type_check CHECK (((entry_type)::text = ANY ((ARRAY['ORDER_CREDIT'::character varying, 'PAYMENT'::character varying, 'RETURN'::character varying, 'ADJUSTMENT'::character varying])::text[]))),
    CONSTRAINT ledger_entries_new_balance_check CHECK ((new_balance >= (0)::numeric)),
    CONSTRAINT ledger_entries_previous_balance_check CHECK ((previous_balance >= (0)::numeric))
);


--
-- Name: offers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.offers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_product_id uuid NOT NULL,
    offer_type character varying(30) NOT NULL,
    minimum_quantity numeric(12,3) NOT NULL,
    discount_percentage numeric(5,2),
    discount_amount numeric(12,2),
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_offer_dates CHECK (((end_at IS NULL) OR (end_at > start_at))),
    CONSTRAINT chk_offer_discount_value CHECK (((((offer_type)::text = 'PERCENTAGE'::text) AND (discount_percentage IS NOT NULL) AND (discount_percentage > (0)::numeric) AND (discount_percentage <= (100)::numeric) AND (discount_amount IS NULL)) OR (((offer_type)::text = 'FLAT_AMOUNT'::text) AND (discount_amount IS NOT NULL) AND (discount_amount > (0)::numeric) AND (discount_percentage IS NULL)))),
    CONSTRAINT offers_minimum_quantity_check CHECK ((minimum_quantity > (0)::numeric)),
    CONSTRAINT offers_offer_type_check CHECK (((offer_type)::text = ANY ((ARRAY['PERCENTAGE'::character varying, 'FLAT_AMOUNT'::character varying])::text[]))),
    CONSTRAINT offers_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'EXPIRED'::character varying])::text[])))
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    dealer_product_id uuid NOT NULL,
    product_name character varying(255) NOT NULL,
    brand character varying(255),
    unit character varying(50) NOT NULL,
    pack_size numeric(12,3),
    quantity numeric(12,3) NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    tax_amount numeric(12,2) DEFAULT 0 NOT NULL,
    line_total numeric(12,2) NOT NULL,
    status character varying(40) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    gst_rate numeric(5,2),
    CONSTRAINT order_items_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT order_items_line_total_check CHECK ((line_total >= (0)::numeric)),
    CONSTRAINT order_items_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT order_items_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'CONFIRMED'::character varying, 'WAITING_FOR_RESTOCK'::character varying, 'READY_FOR_DELIVERY'::character varying, 'OUT_FOR_DELIVERY'::character varying, 'DELIVERED'::character varying, 'CANCELLED'::character varying, 'RETURNED'::character varying])::text[]))),
    CONSTRAINT order_items_tax_amount_check CHECK ((tax_amount >= (0)::numeric)),
    CONSTRAINT order_items_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: order_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payment_method character varying(30) NOT NULL,
    amount numeric(12,2) NOT NULL,
    payment_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    transaction_reference character varying(100),
    paid_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT order_payments_amount_positive CHECK ((amount > (0)::numeric))
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number character varying(30) NOT NULL,
    shop_id uuid NOT NULL,
    dealer_id uuid NOT NULL,
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    tax_amount numeric(12,2) DEFAULT 0 NOT NULL,
    total_amount numeric(12,2) DEFAULT 0 NOT NULL,
    status character varying(40) DEFAULT 'PLACED'::character varying NOT NULL,
    placed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    confirmed_at timestamp with time zone,
    completed_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    payment_method character varying,
    payment_status character varying DEFAULT 'PENDING'::character varying NOT NULL,
    CONSTRAINT orders_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT orders_status_check CHECK (((status)::text = ANY ((ARRAY['PLACED'::character varying, 'CONFIRMED'::character varying, 'PARTIALLY_AVAILABLE'::character varying, 'DELIVERY_ASSIGNED'::character varying, 'OUT_FOR_DELIVERY'::character varying, 'DELIVERY_ATTEMPTED'::character varying, 'DELIVERED'::character varying, 'DELIVERY_FAILED'::character varying, 'COMPLETED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT orders_subtotal_check CHECK ((subtotal >= (0)::numeric)),
    CONSTRAINT orders_tax_amount_check CHECK ((tax_amount >= (0)::numeric)),
    CONSTRAINT orders_total_amount_check CHECK ((total_amount >= (0)::numeric))
);


--
-- Name: payment_notification_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_notification_responses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_notification_id uuid NOT NULL,
    response_type character varying(30) NOT NULL,
    partial_amount numeric(14,2),
    promised_date date,
    requires_payment_confirmation boolean DEFAULT false NOT NULL,
    responded_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT payment_notification_partial_amount_check CHECK (((partial_amount IS NULL) OR (partial_amount > (0)::numeric))),
    CONSTRAINT payment_notification_response_type_check CHECK (((response_type)::text = ANY ((ARRAY['PAY_NOW'::character varying, 'PAY_PARTIAL'::character varying, 'PAY_TOMORROW'::character varying, 'PAY_ON_DATE'::character varying, 'OTHER_DATE'::character varying])::text[])))
);


--
-- Name: payment_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    credit_account_id uuid NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    sent_at timestamp with time zone,
    status character varying(30) DEFAULT 'SCHEDULED'::character varying NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_notifications_status_check CHECK (((status)::text = ANY ((ARRAY['SCHEDULED'::character varying, 'SENT'::character varying, 'AWAITING_RESPONSE'::character varying, 'RESPONDED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    credit_account_id uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    payment_method character varying(30) NOT NULL,
    payment_date timestamp with time zone DEFAULT now() NOT NULL,
    reference_type character varying(30),
    reference_id uuid,
    previous_balance numeric(14,2) NOT NULL,
    new_balance numeric(14,2) NOT NULL,
    notes character varying(500),
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payments_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT payments_new_balance_check CHECK ((new_balance >= (0)::numeric)),
    CONSTRAINT payments_previous_balance_check CHECK ((previous_balance >= (0)::numeric))
);


--
-- Name: price_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_product_id uuid NOT NULL,
    old_price numeric(12,2),
    new_price numeric(12,2) NOT NULL,
    effective_from timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    effective_to timestamp with time zone,
    changed_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_price_history_dates CHECK (((effective_to IS NULL) OR (effective_to > effective_from))),
    CONSTRAINT chk_price_history_new_price CHECK ((new_price >= (0)::numeric)),
    CONSTRAINT chk_price_history_old_price CHECK (((old_price IS NULL) OR (old_price >= (0)::numeric)))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    brand character varying(255),
    description text,
    unit character varying(50) NOT NULL,
    pack_size numeric(12,3),
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    gst_rate numeric(5,2),
    CONSTRAINT products_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: restock_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.restock_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_shopkeeper_id uuid NOT NULL,
    dealer_product_id uuid NOT NULL,
    requested_quantity numeric(12,3) NOT NULL,
    approved_quantity numeric(12,3),
    status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    notes text,
    rejection_reason text,
    requested_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    approved_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT restock_requests_approved_quantity_check CHECK (((approved_quantity IS NULL) OR (approved_quantity > (0)::numeric))),
    CONSTRAINT restock_requests_quantity_check CHECK ((requested_quantity > (0)::numeric)),
    CONSTRAINT restock_requests_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'IN_TRANSIT'::character varying, 'RECEIVED'::character varying, 'REJECTED'::character varying, 'COMPLETED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- Name: shops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    shop_name character varying(255) NOT NULL,
    phone character varying(15) NOT NULL,
    address_line1 text NOT NULL,
    address_line2 text,
    city character varying(100) NOT NULL,
    state character varying(100) NOT NULL,
    pincode character varying(10) NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    gst_number character varying(15),
    CONSTRAINT shops_gst_number_format CHECK (((gst_number IS NULL) OR ((gst_number)::text ~ '^[0-9]{2}[A-Z0-9]{13}$'::text))),
    CONSTRAINT shops_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: stock_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_item_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    reserved_quantity numeric(12,3) NOT NULL,
    status character varying(30) DEFAULT 'RESERVED'::character varying NOT NULL,
    reserved_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    released_at timestamp with time zone,
    consumed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT stock_reservations_reserved_quantity_check CHECK ((reserved_quantity > (0)::numeric)),
    CONSTRAINT stock_reservations_status_check CHECK (((status)::text = ANY ((ARRAY['RESERVED'::character varying, 'RELEASED'::character varying, 'CONSUMED'::character varying, 'RETURNED'::character varying])::text[])))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    phone character varying(15) NOT NULL,
    email character varying(255),
    password_hash text NOT NULL,
    role character varying(30) NOT NULL,
    status character varying(30) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['SHOPKEEPER'::character varying, 'DEALER'::character varying, 'DELIVERY_HELPER'::character varying, 'ADMIN'::character varying])::text[]))),
    CONSTRAINT users_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: cart_items cart_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);


--
-- Name: carts carts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: credit_accounts credit_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_accounts
    ADD CONSTRAINT credit_accounts_pkey PRIMARY KEY (id);


--
-- Name: credit_accounts credit_accounts_unique_relationship; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_accounts
    ADD CONSTRAINT credit_accounts_unique_relationship UNIQUE (dealer_shopkeeper_id);


--
-- Name: dealer_products dealer_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_products
    ADD CONSTRAINT dealer_products_pkey PRIMARY KEY (id);


--
-- Name: dealer_shopkeepers dealer_shopkeepers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_shopkeepers
    ADD CONSTRAINT dealer_shopkeepers_pkey PRIMARY KEY (id);


--
-- Name: dealer_shopkeepers dealer_shopkeepers_unique_relationship; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_shopkeepers
    ADD CONSTRAINT dealer_shopkeepers_unique_relationship UNIQUE (dealer_id, shop_id);


--
-- Name: dealers dealers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealers
    ADD CONSTRAINT dealers_pkey PRIMARY KEY (id);


--
-- Name: deliveries deliveries_order_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_order_id_unique UNIQUE (order_id);


--
-- Name: deliveries deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (id);


--
-- Name: delivery_helpers delivery_helpers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_helpers
    ADD CONSTRAINT delivery_helpers_pkey PRIMARY KEY (id);


--
-- Name: delivery_otps delivery_otps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_otps
    ADD CONSTRAINT delivery_otps_pkey PRIMARY KEY (id);


--
-- Name: inventory inventory_dealer_product_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_dealer_product_id_key UNIQUE (dealer_product_id);


--
-- Name: inventory inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_pkey PRIMARY KEY (id);


--
-- Name: inventory_transactions inventory_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT inventory_transactions_pkey PRIMARY KEY (id);


--
-- Name: invoice_items invoice_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_invoice_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_invoice_number_key UNIQUE (invoice_number);


--
-- Name: invoices invoices_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_order_id_key UNIQUE (order_id);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: ledger_entries ledger_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_pkey PRIMARY KEY (id);


--
-- Name: offers offers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.offers
    ADD CONSTRAINT offers_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_payments order_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_payments
    ADD CONSTRAINT order_payments_pkey PRIMARY KEY (id);


--
-- Name: orders orders_order_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: payment_notification_responses payment_notification_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notification_responses
    ADD CONSTRAINT payment_notification_responses_pkey PRIMARY KEY (id);


--
-- Name: payment_notifications payment_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notifications
    ADD CONSTRAINT payment_notifications_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: price_history price_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_history
    ADD CONSTRAINT price_history_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: restock_requests restock_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restock_requests
    ADD CONSTRAINT restock_requests_pkey PRIMARY KEY (id);


--
-- Name: shops shops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shops
    ADD CONSTRAINT shops_pkey PRIMARY KEY (id);


--
-- Name: stock_reservations stock_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT stock_reservations_pkey PRIMARY KEY (id);


--
-- Name: invoice_items unique_invoice_order_item; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT unique_invoice_order_item UNIQUE (invoice_id, order_item_id);


--
-- Name: cart_items uq_cart_dealer_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT uq_cart_dealer_product UNIQUE (cart_id, dealer_product_id);


--
-- Name: categories uq_category_name_parent; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT uq_category_name_parent UNIQUE (name, parent_category_id);


--
-- Name: dealer_products uq_dealer_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_products
    ADD CONSTRAINT uq_dealer_product UNIQUE (dealer_id, product_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: dealers_gst_number_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX dealers_gst_number_unique ON public.dealers USING btree (gst_number) WHERE (gst_number IS NOT NULL);


--
-- Name: idx_order_items_dealer_product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_dealer_product_id ON public.order_items USING btree (dealer_product_id);


--
-- Name: idx_order_items_order_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_order_id ON public.order_items USING btree (order_id);


--
-- Name: idx_order_items_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_status ON public.order_items USING btree (status);


--
-- Name: idx_orders_dealer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_dealer_id ON public.orders USING btree (dealer_id);


--
-- Name: idx_orders_shop_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_shop_id ON public.orders USING btree (shop_id);


--
-- Name: idx_orders_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_status ON public.orders USING btree (status);


--
-- Name: idx_payments_credit_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_credit_account ON public.payments USING btree (credit_account_id);


--
-- Name: idx_payments_payment_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_payment_date ON public.payments USING btree (payment_date);


--
-- Name: idx_payments_reference; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_reference ON public.payments USING btree (reference_type, reference_id);


--
-- Name: order_payments_transaction_reference_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX order_payments_transaction_reference_unique ON public.order_payments USING btree (transaction_reference) WHERE (transaction_reference IS NOT NULL);


--
-- Name: shops_gst_number_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX shops_gst_number_unique ON public.shops USING btree (gst_number) WHERE (gst_number IS NOT NULL);


--
-- Name: ux_payment_notification_responses_notification; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_payment_notification_responses_notification ON public.payment_notification_responses USING btree (payment_notification_id);


--
-- Name: deliveries deliveries_helper_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_helper_fk FOREIGN KEY (helper_id) REFERENCES public.delivery_helpers(id);


--
-- Name: deliveries deliveries_order_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_order_fk FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: delivery_otps delivery_otps_delivery_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_otps
    ADD CONSTRAINT delivery_otps_delivery_fk FOREIGN KEY (delivery_id) REFERENCES public.deliveries(id);


--
-- Name: cart_items fk_cart_item_cart; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT fk_cart_item_cart FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE CASCADE;


--
-- Name: cart_items fk_cart_item_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT fk_cart_item_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: carts fk_cart_shop; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT fk_cart_shop FOREIGN KEY (shop_id) REFERENCES public.shops(id);


--
-- Name: credit_accounts fk_credit_accounts_dealer_shopkeeper; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_accounts
    ADD CONSTRAINT fk_credit_accounts_dealer_shopkeeper FOREIGN KEY (dealer_shopkeeper_id) REFERENCES public.dealer_shopkeepers(id);


--
-- Name: dealers fk_dealer_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealers
    ADD CONSTRAINT fk_dealer_owner FOREIGN KEY (owner_user_id) REFERENCES public.users(id);


--
-- Name: dealer_products fk_dealer_product_dealer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_products
    ADD CONSTRAINT fk_dealer_product_dealer FOREIGN KEY (dealer_id) REFERENCES public.dealers(id);


--
-- Name: dealer_products fk_dealer_product_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_products
    ADD CONSTRAINT fk_dealer_product_product FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: dealer_shopkeepers fk_dealer_shopkeepers_dealer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_shopkeepers
    ADD CONSTRAINT fk_dealer_shopkeepers_dealer FOREIGN KEY (dealer_id) REFERENCES public.dealers(id);


--
-- Name: dealer_shopkeepers fk_dealer_shopkeepers_shop; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_shopkeepers
    ADD CONSTRAINT fk_dealer_shopkeepers_shop FOREIGN KEY (shop_id) REFERENCES public.shops(id);


--
-- Name: delivery_helpers fk_helper_dealer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_helpers
    ADD CONSTRAINT fk_helper_dealer FOREIGN KEY (dealer_id) REFERENCES public.dealers(id);


--
-- Name: delivery_helpers fk_helper_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_helpers
    ADD CONSTRAINT fk_helper_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: inventory fk_inventory_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT fk_inventory_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: inventory_transactions fk_inventory_transaction_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT fk_inventory_transaction_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: inventory_transactions fk_inventory_transaction_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_transactions
    ADD CONSTRAINT fk_inventory_transaction_user FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: invoices fk_invoice_dealer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT fk_invoice_dealer FOREIGN KEY (dealer_id) REFERENCES public.dealers(id);


--
-- Name: invoices fk_invoice_order; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT fk_invoice_order FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: invoices fk_invoice_shop; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT fk_invoice_shop FOREIGN KEY (shop_id) REFERENCES public.shops(id);


--
-- Name: ledger_entries fk_ledger_entries_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT fk_ledger_entries_created_by FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: ledger_entries fk_ledger_entries_credit_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT fk_ledger_entries_credit_account FOREIGN KEY (credit_account_id) REFERENCES public.credit_accounts(id);


--
-- Name: offers fk_offer_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.offers
    ADD CONSTRAINT fk_offer_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: orders fk_order_dealer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT fk_order_dealer FOREIGN KEY (dealer_id) REFERENCES public.dealers(id);


--
-- Name: order_items fk_order_item_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT fk_order_item_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: order_items fk_order_item_order; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT fk_order_item_order FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: order_payments fk_order_payments_order; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_payments
    ADD CONSTRAINT fk_order_payments_order FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: orders fk_order_shop; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT fk_order_shop FOREIGN KEY (shop_id) REFERENCES public.shops(id);


--
-- Name: categories fk_parent_category; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT fk_parent_category FOREIGN KEY (parent_category_id) REFERENCES public.categories(id);


--
-- Name: payment_notification_responses fk_payment_notification_responses_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notification_responses
    ADD CONSTRAINT fk_payment_notification_responses_created_by FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: payment_notification_responses fk_payment_notification_responses_notification; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notification_responses
    ADD CONSTRAINT fk_payment_notification_responses_notification FOREIGN KEY (payment_notification_id) REFERENCES public.payment_notifications(id);


--
-- Name: payment_notifications fk_payment_notifications_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notifications
    ADD CONSTRAINT fk_payment_notifications_created_by FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: payment_notifications fk_payment_notifications_credit_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_notifications
    ADD CONSTRAINT fk_payment_notifications_credit_account FOREIGN KEY (credit_account_id) REFERENCES public.credit_accounts(id);


--
-- Name: payments fk_payments_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_created_by FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: payments fk_payments_credit_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_credit_account FOREIGN KEY (credit_account_id) REFERENCES public.credit_accounts(id);


--
-- Name: price_history fk_price_history_changed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_history
    ADD CONSTRAINT fk_price_history_changed_by FOREIGN KEY (changed_by) REFERENCES public.users(id);


--
-- Name: price_history fk_price_history_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_history
    ADD CONSTRAINT fk_price_history_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: products fk_product_category; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT fk_product_category FOREIGN KEY (category_id) REFERENCES public.categories(id);


--
-- Name: stock_reservations fk_reservation_inventory; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT fk_reservation_inventory FOREIGN KEY (inventory_id) REFERENCES public.inventory(id);


--
-- Name: stock_reservations fk_reservation_order_item; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT fk_reservation_order_item FOREIGN KEY (order_item_id) REFERENCES public.order_items(id);


--
-- Name: restock_requests fk_restock_dealer_product; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restock_requests
    ADD CONSTRAINT fk_restock_dealer_product FOREIGN KEY (dealer_product_id) REFERENCES public.dealer_products(id);


--
-- Name: restock_requests fk_restock_dealer_shopkeeper; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restock_requests
    ADD CONSTRAINT fk_restock_dealer_shopkeeper FOREIGN KEY (dealer_shopkeeper_id) REFERENCES public.dealer_shopkeepers(id);


--
-- Name: shops fk_shop_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shops
    ADD CONSTRAINT fk_shop_owner FOREIGN KEY (owner_user_id) REFERENCES public.users(id);


--
-- Name: invoice_items invoice_items_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: invoice_items invoice_items_order_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES public.order_items(id);


--
-- PostgreSQL database dump complete
--

\unrestrict YHDAg4LiLJmVfWhvU7hLwHXN0MofI8kDTUs783vLlGRbbD7KhtQDp3i4detlQbO


-- Dealer stock receipt history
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

-- Shopkeeper receipt workflow (migration 003).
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
