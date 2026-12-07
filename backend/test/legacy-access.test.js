const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const app = require("../app");

test("legacy financial, invoice and cancellation routes require authentication", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const id = randomUUID();
    for (const [method, path] of [
      ["GET", `/invoices/order/${id}`], ["POST", `/invoices/order/${id}`],
      ["GET", `/invoices/${id}`], ["GET", `/invoices/${id}/pdf`],
      ["POST", `/orders/${id}/cancel`],
      ["GET", `/credit-accounts/shopkeeper/${id}`], ["GET", `/credit-accounts/${id}/ledger`],
      ["GET", `/credit-accounts/${id}/payments`], ["POST", `/payment-notifications/${id}/respond`],
      ["GET", "/dealer-products/categories"], ["POST", "/dealer-products/new-product"],
      ["PUT", `/dealer-products/${id}/image`],
      ["GET", "/inventory/receipts"], ["POST", "/inventory/add-stock"],
      ["POST", "/products"], ["PUT", `/products/${id}`], ["DELETE", `/products/${id}`],
    ]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method });
      assert.equal(response.status, 401, `${method} ${path}`);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
