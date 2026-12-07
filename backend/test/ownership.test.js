const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createOwnershipGuard } = require("../src/middleware/resourceOwnership");
const orderRoutes = require("../src/routes/orderRoutes");
const paymentRoutes = require("../src/routes/paymentRoutes");
const id = "12345678-1234-4234-8234-123456789012";

test("cancelled orders cannot be paid and the transaction is rolled back", async () => {
  const pool = require("../src/config/db");
  const { recordOrderPayment } = require("../src/controllers/paymentController");
  const originalConnect = pool.connect;
  const queries = [];
  let released = false;
  pool.connect = async () => ({
    async query(sql) {
      queries.push(sql);
      return { rows: sql.includes("SELECT") ? [{ id, status: "CANCELLED" }] : [] };
    },
    release() { released = true; },
  });
  try {
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    await recordOrderPayment({ params: { orderId: id }, user: { userId: id }, body: { payment_method: "UPI", payment_amount: 100 } }, res);
    assert.equal(res.code, 409);
    assert.equal(queries.at(-1), "ROLLBACK");
    assert.ok(!queries.some(sql => /INSERT|UPDATE orders/.test(sql)));
    assert.ok(released);
  } finally {
    pool.connect = originalConnect;
  }
});

test("ownership rejects anonymous users and malformed IDs without querying", async () => {
  const guard = createOwnershipGuard({ query() { throw Error("Unexpected query"); } }, "order");
  for (const [req, expected] of [[{}, 401], [{ user: { userId: id, role: "DEALER" }, params: { orderId: "bad" } }, 400]]) {
    const res = { status(code) { this.code = code; return this; }, json() {} };
    await guard(req, res, () => assert.fail("Access granted"));
    assert.equal(res.code, expected);
  }
});

test("ownership uses authenticated identity and denies unmatched records", async () => {
  for (const resource of ["order", "credit"]) {
    let checked = false;
    const guard = createOwnershipGuard({ async query(sql, values) {
      assert.deepEqual(values, [id, id, "SHOPKEEPER"]);
      assert.match(sql, /owner_user_id = \$2/);
      checked = true;
      return { rows: [] };
    } }, resource);
    const res = { status(code) { this.code = code; return this; }, json() {} };
    await guard({ user: { userId: id, role: "SHOPKEEPER" }, params: { orderId: id, creditAccountId: id } }, res, () => assert.fail("Access granted"));
    assert.equal(res.code, 404);
    assert.ok(checked);
  }
});

test("order and payment endpoints reject unauthenticated requests", async () => {
  const app = express();
  app.use(express.json());
  app.use("/orders", orderRoutes);
  app.use("/payments", paymentRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    for (const [method, path] of [
      ["GET", `/orders/${id}`],
      ...["assign-delivery", "start-delivery", "delivery-attempt", "verify-otp", "resend-otp"].map(action => ["PATCH", `/orders/${id}/${action}`]),
      ["GET", `/payments/account/${id}`],
      ["POST", `/payments/notifications/${id}/respond`],
    ]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method });
      assert.equal(response.status, 401, `${method} ${path}`);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
