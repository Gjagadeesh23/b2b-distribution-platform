const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const { createRestockController } = require("../src/controllers/restockController");
const routes = require("../src/routes/restockRoutes");

const userId = randomUUID();
const invoke = async (controller, name, role, body = {}, params = {}) => {
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await controller[name]({ user: role ? { userId, role } : null, body, params, query: {} }, res);
  return res;
};

test("restock controller rejects anonymous and unauthorized roles before database access", async () => {
  const controller = createRestockController({ query() { assert.fail("Unexpected query"); }, connect() { assert.fail("Unexpected connection"); } });
  assert.equal((await invoke(controller, "getAllRestockRequests", null)).code, 401);
  for (const [method, role] of [["createRestockRequest", "DEALER"], ["approveRestockRequest", "SHOPKEEPER"], ["completeRestockRequest", "SHOPKEEPER"], ["rejectRestockRequest", "SHOPKEEPER"], ["cancelRestockRequest", "DEALER"], ["getAllRestockRequests", "DELIVERY_HELPER"]]) {
    assert.equal((await invoke(controller, method, role)).code, 403);
  }
});

test("restock rejects invalid quantities and releases the rolled-back transaction", async () => {
  for (const requested_quantity of [0, -1, 1.5, "NaN", "Infinity", true, [], 1000001, null]) {
    const queries = [];
    let released = false;
    const controller = createRestockController({ async connect() { return { async query(sql) { queries.push(sql); return { rows: [] }; }, release() { released = true; } }; } });
    const result = await invoke(controller, "createRestockRequest", "SHOPKEEPER", { dealer_shopkeeper_id: randomUUID(), dealer_product_id: randomUUID(), requested_quantity });
    assert.equal(result.code, 400, String(requested_quantity));
    assert.deepEqual(queries, ["BEGIN", "ROLLBACK"]);
    assert.ok(released);
  }
});

test("all restock HTTP routes require authentication", async () => {
  const app = express();
  app.use(express.json()); app.use("/restock", routes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const id = randomUUID();
    for (const [method,path] of [["GET", "/"], ["POST", "/"], ["GET", `/${id}`], ...["approve", "complete", "cancel", "reject"].map(action => ["PATCH", `/${id}/${action}`])]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/restock${path}`, { method });
      assert.equal(response.status, 401, `${method} ${path}`);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test("database connection failures return a controlled error", async () => {
  const controller = createRestockController({ async connect() { throw Object.assign(Error("Unavailable"), { status: 503 }); } });
  assert.equal((await invoke(controller, "createRestockRequest", "SHOPKEEPER")).code, 503);
});
