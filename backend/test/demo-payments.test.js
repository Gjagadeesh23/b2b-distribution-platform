const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const pool = require("../src/config/db");
const paymentRoutes = require("../src/routes/paymentRoutes");

test("payment recording is opt-in for development and blocked in production", async () => {
  const environment = { ...process.env };
  const query = pool.query;
  const connect = pool.connect;
  const id = "11111111-1111-4111-8111-111111111111";
  const app = express();
  app.use(express.json());
  app.use("/payments", paymentRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));

  try {
    process.env.JWT_SECRET = "test-signing-key";
    const token = jwt.sign({ userId: id, role: "SHOPKEEPER" }, process.env.JWT_SECRET);
    const url = `http://127.0.0.1:${server.address().port}/payments`;
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const capability = async () => (await fetch(`${url}/capabilities`, { headers })).json();
    const post = (path, body) => fetch(url + path, { method: "POST", headers, body: JSON.stringify(body) });
    pool.query = async () => ({ rows: [{ id }] });
    let paymentConnections = 0;
    pool.connect = async () => { paymentConnections++; throw Error("Payment handler reached"); };

    process.env.NODE_ENV = "development";
    delete process.env.ENABLE_DEMO_PAYMENTS;
    assert.deepEqual(await capability(), { demo_payments_enabled: false });
    assert.equal((await post(`/orders/${id}`, {})).status, 403);

    process.env.ENABLE_DEMO_PAYMENTS = "true";
    assert.deepEqual(await capability(), { demo_payments_enabled: true });

    process.env.NODE_ENV = "production";
    assert.deepEqual(await capability(), { demo_payments_enabled: false });
    assert.equal((await post(`/orders/${id}/confirm-external`, {})).status, 403);
    for (const [path, body] of [
      [`/orders/${id}`, { payment_method: "UPI", payment_amount: 100 }],
      [`/account/${id}`, { amount: 100 }],
      [`/notifications/${id}/respond`, { response_type: "PAY_NOW" }],
      [`/notifications/${id}/respond`, { response_type: "PAY_PARTIAL", partial_amount: 100 }],
    ]) {
      const response = await post(path, body);
      assert.equal(response.status, 403, path);
      assert.match((await response.json()).message, /Demo payment recording is disabled/);
    }
    assert.equal(paymentConnections, 0);
  } finally {
    for (const key of ["JWT_SECRET", "NODE_ENV", "ENABLE_DEMO_PAYMENTS"]) {
      if (environment[key] === undefined) delete process.env[key];
      else process.env[key] = environment[key];
    }
    pool.query = query;
    pool.connect = connect;
    await new Promise(resolve => server.close(resolve));
  }
});
