const distributor = "Demo Wholesale";
export const sampleDate = new Date().toISOString();

export const products = [
  ["Basmati Rice", "Rice & grains", 520, 48, 5, "kg"],
  ["Wheat Flour", "Flour & atta", 249, 32, 5, "kg"],
  ["Sunflower Oil", "Edible oils", 148, 65, 1, "L"],
  ["Toor Dal", "Dal & pulses", 135, 14, 1, "kg"],
  ["Sugar", "Sugar & sweeteners", 54, 21, 1, "kg"],
  ["Moong Dal", "Dal & pulses", 128, 0, 1, "kg"],
].map(([name, category_name, selling_price, available_quantity, pack_size, unit], index) => ({
  id: index + 1, dealer_product_id: index + 1, product_id: index + 1, dealer_shopkeeper_id: 1,
  name, product_name: name, category_name, selling_price, available_quantity, pack_size, unit,
  shop_id: 1, dealer_id: 1, dealer_product_status: "ACTIVE", status: "ACTIVE",
  business_name: distributor, distributor_name: distributor, gst_rate: 0,
  physical_quantity: available_quantity, reserved_quantity: 0, low_stock_threshold: 15,
  target_stock_level: 50, updated_at: sampleDate,
  stock_status: available_quantity === 0 ? "OUT_OF_STOCK" : available_quantity <= 15 ? "LOW_STOCK" : "IN_STOCK",
}));

export const orders = [
  { id: 103, status: "PLACED", payment_method: "UPI", payment_status: "PENDING", total_amount: 1040, product: products[0] },
  { id: 102, status: "OUT_FOR_DELIVERY", payment_method: "UPI", payment_status: "PENDING", total_amount: 498, product: products[1], dispatch_id: 1, dispatched_at: sampleDate },
  { id: 101, status: "DELIVERED", payment_method: "CREDIT", payment_status: "PENDING", total_amount: 296, product: products[2], dispatch_id: 2, dispatched_at: sampleDate, receipt_confirmed_at: sampleDate },
].map(({ product, ...order }) => ({
  ...order, order_number: `DEMO-${order.id}`, created_at: sampleDate,
  dealer_id: 1, distributor_name: distributor, dealer_name: distributor, shop_name: "Demo Corner Store",
  subtotal: order.total_amount, tax_amount: 0,
  items: [{ id: product.id, product_name: product.name, unit: product.unit, pack_size: product.pack_size,
    unit_price: product.selling_price, quantity: 2, line_total: order.total_amount }],
}));

export const account = {
  id: 1, dealer_id: 1, credit_account_id: 1, distributor_name: distributor,
  credit_limit: 5000, available_credit: 4704, outstanding_balance: 296, balance: 296, due_amount: 296,
  current_balance: 296, status: "ACTIVE",
};

export const restockRequests = [{
  id: "demo-001", product_name: "Moong Dal", shop_name: "Demo Corner Store", distributor_name: distributor,
  requested_quantity: 20, status: "PENDING", created_at: sampleDate, requested_at: sampleDate,
  notes: "Please restock for the next delivery.",
}];

export const dealerApplicants = [{
  dealer_id: 2, business_name: "Demo Pantry Supply", email: "pantry@example.invalid",
  city: "Pune", state: "Maharashtra", created_at: sampleDate,
}];
