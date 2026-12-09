import { account, dealerApplicants, orders, products, restockRequests, sampleDate } from "./guestData";
import { getGuestUser, readGuestRole } from "./guestRoles";

const cart = new Map();
let nextOrderId = 104;

function getCart() {
  const items = [...cart].map(([id, quantity]) => {
    const product = products.find(item => item.id === id);
    return { cartItemId: id, productName: product.name, product_name: product.name,
      sellingPrice: product.selling_price, quantity, itemTotal: product.selling_price * quantity };
  });
  const total = items.reduce((sum, item) => sum + item.itemTotal, 0);
  return { items, cartTotal: total, subtotal: total, grandTotal: total, taxTotal: 0 };
}

function listOrders(params) {
  const query = String(params?.search || "").trim().toLowerCase();
  const status = String(params?.status || "").toUpperCase();
  const filtered = orders.filter(order =>
    (!status || status === "ALL" || order.status === status) &&
    (!query || `${order.order_number} ${order.shop_name}`.toLowerCase().includes(query))
  );
  const page = Number(params?.page || 1);
  const limit = Number(params?.limit || 10);
  return { orders: filtered.slice((page - 1) * limit, page * limit), pagination: {
    page, limit, total_orders: filtered.length, total_pages: Math.max(1, Math.ceil(filtered.length / limit)),
  } };
}

function orderSummary() {
  const counts = orders.reduce((groups, order) => {
    groups[order.status] = (groups[order.status] || 0) + 1;
    return groups;
  }, {});
  const month = new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(sampleDate));
  const value = orders.reduce((sum, order) => sum + order.total_amount, 0);
  return {
    statistics: {
      total_orders: orders.length, new_orders: counts.PLACED || 0,
      delivered_orders: counts.DELIVERED || 0, total_order_value: value,
      out_for_delivery_orders: counts.OUT_FOR_DELIVERY || 0,
    },
    order_status_distribution: Object.entries(counts).map(([status, order_count]) => ({ status, order_count })),
    monthly_sales: [{ month, revenue: value, order_count: orders.length }],
    recent_orders: orders.slice(0, 5),
  };
}

function read(path, params) {
  const details = path.match(/^\/orders\/(\d+)$/);
  if (details) {
    const order = orders.find(item => item.id === Number(details[1]));
    return order && { order };
  }
  switch (path) {
    case "/auth/profile": return { user: getGuestUser(readGuestRole()) };
    case "/notifications": return { notifications: [], unread_count: 0 };
    case "/products": return { products };
    case "/dealer-products/categories": return { categories: [...new Set(products.map(item => item.category_name))].map(name => ({ id: name, name })) };
    case "/dealer-products/my-shopkeeper-products": return { shopkeeper_products: products };
    case "/dealer-products/me": return { dealer_products: products, products };
    case "/cart/me": return getCart();
    case "/orders/shop/1":
    case "/orders/dealer": return listOrders(params);
    case "/orders/dealer/summary": return orderSummary();
    case "/orders/dealer/product-sales": return { start_date: params?.start_date, end_date: params?.end_date, products: [], shop_sales: [], daily_sales: [] };
    case "/inventory/me": return { inventory: products };
    case "/inventory/receipts": return { receipts: [] };
    case "/restock": return { restock_requests: restockRequests };
    case "/admin/pending-dealers": return { dealers: dealerApplicants };
    case "/payments/my-accounts": return { accounts: [account] };
    case "/payments/reminders/accounts": return { accounts: [{ id: account.id, shop_name: "Demo Corner Store", amount_due: account.amount_due }] };
    case "/payments/capabilities": return { demo_payments_enabled: false };
    case "/payments/account/1": return { account };
    case "/payments/account/1/ledger": return { ledger: [] };
    case "/payments/account/1/metrics": return { metrics: {}, payment_methods: [] };
    case "/payments/account/1/notifications":
    case "/payments/orders/history": return { notifications: [], payments: [] };
    case "/payments/bills": return { bills: [], credit_accounts: [account] };
    default: return undefined;
  }
}

function failure(status, message) {
  return Object.assign(new Error(message), { response: { status, data: { message } } });
}

function changeCart(method, path, data) {
  const id = path === "/cart/items" ? Number(data.dealerProductId) : Number(path.split("/").at(-1));
  if (method === "delete") {
    cart.delete(id);
    return getCart();
  }
  const product = products.find(item => item.id === id);
  const quantity = Number(data.quantity) + (method === "post" ? cart.get(id) || 0 : 0);
  if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > product.available_quantity) {
    throw failure(400, "That quantity exceeds the available sample stock.");
  }
  cart.set(id, quantity);
  return getCart();
}

function placeOrder({ paymentMethod }) {
  const { items, grandTotal } = getCart();
  if (!items.length || grandTotal > 5000 || !["UPI", "CREDIT"].includes(paymentMethod)) {
    throw failure(400, "Review your sample cart and payment selection before checking out.");
  }
  const id = nextOrderId++;
  const order = {
    id, order_number: `DEMO-${id}`, status: "PLACED", payment_status: "PENDING", payment_method: paymentMethod,
    shop_name: "Demo Corner Store", dealer_name: "Demo Wholesale", distributor_name: "Demo Wholesale",
    created_at: new Date().toISOString(), subtotal: grandTotal, tax_amount: 0, total_amount: grandTotal,
    items: items.map(item => ({
      id: item.cartItemId, product_name: item.productName, quantity: item.quantity,
      unit_price: item.sellingPrice, line_total: item.itemTotal,
    })),
  };
  orders.unshift(order);
  for (const item of items) {
    const product = products.find(entry => entry.id === item.cartItemId);
    product.available_quantity -= item.quantity;
    product.reserved_quantity += item.quantity;
    product.stock_status = product.available_quantity === 0
      ? "OUT_OF_STOCK"
      : product.available_quantity <= product.low_stock_threshold ? "LOW_STOCK" : "IN_STOCK";
  }
  cart.clear();
  return { orders: [{ order }] };
}

export function guestAdapter(config) {
  const { method = "get", url, params } = config;
  const path = url.split("?")[0];
  const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data || {};
  let data;
  if (method === "get") data = read(path, params);
  else if ((method === "post" && path === "/cart/items") ||
      (["put", "delete"].includes(method) && /^\/cart\/items\/\d+$/.test(path))) {
    data = changeCart(method, path, body);
  } else if (method === "post" && path === "/orders/1") {
    data = placeOrder(body);
  }
  if (data === undefined) {
    throw failure(403, "This action is unavailable in the guest workspace. Sign in to use it with a real account.");
  }
  return { data, status: 200, statusText: "OK", headers: {}, config };
}
