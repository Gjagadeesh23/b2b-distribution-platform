const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/config/db");
const { createRestockController } = require("../src/controllers/restockController");

test("PostgreSQL restock workflow with isolated temporary tables", { skip: process.env.RUN_DB_TESTS !== "1" }, async t => {
  const client = await pool.connect();
  try {
    // All table names used by the controller resolve to session-local temporary tables.
    // Clone real column types, defaults, checks and indexes, without copying customer data.
    for (const name of ["dealers", "shops", "dealer_shopkeepers", "products", "dealer_products", "inventory", "restock_requests", "inventory_transactions"]) {
      await client.query(`CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL)`);
    }
    const ids = Object.fromEntries(["shopUser", "dealerUser", "otherUser", "shop", "dealer", "relationship", "product", "dealerProduct"].map(key => [key, randomUUID()]));
    await client.query(`INSERT INTO shops (id, owner_user_id, shop_name, phone, address_line1, city, state, pincode) VALUES ($1,$2,'Test shop','0000000000','Test','Test','Test','000000')`, [ids.shop, ids.shopUser]);
    await client.query(`INSERT INTO dealers (id, owner_user_id, business_name, business_phone, address_line1, city, state, pincode, verification_status) VALUES ($1,$2,'Test distributor','0000000000','Test','Test','Test','000000','VERIFIED')`, [ids.dealer, ids.dealerUser]);
    await client.query(`INSERT INTO dealer_shopkeepers (id, dealer_id, shop_id) VALUES ($1,$2,$3)`, [ids.relationship, ids.dealer, ids.shop]);
    await client.query(`INSERT INTO products (id, category_id, name, unit) VALUES ($1,$2,'Test rice','kg')`, [ids.product, randomUUID()]);
    await client.query(`INSERT INTO dealer_products (id, dealer_id, product_id, selling_price) VALUES ($1,$2,$3,100)`, [ids.dealerProduct, ids.dealer, ids.product]);
    await client.query(`INSERT INTO inventory (dealer_product_id, physical_quantity, reserved_quantity, in_transit_quantity) VALUES ($1,10,2,0)`, [ids.dealerProduct]);
    const db = { query: (...args) => client.query(...args), connect: async () => ({ query: (...args) => client.query(...args), release() {} }) };
    const controller = createRestockController(db);
    const invoke = async (method, role, body = {}, id, owner) => {
      const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      await controller[method]({ user: { userId: owner || (role === "SHOPKEEPER" ? ids.shopUser : ids.dealerUser), role }, params: id ? { requestId: id } : {}, query: {}, body }, res);
      return res;
    };
    const create = () => invoke("createRestockRequest", "SHOPKEEPER", { dealer_shopkeeper_id: ids.relationship, dealer_product_id: ids.dealerProduct, requested_quantity: 8, notes: "Test only" });
    let requestId;
    await t.test("create request and block duplicate submissions", async () => {
      const created = await create(); assert.equal(created.code, 201, JSON.stringify(created.body)); requestId = created.body.restock_request.id;
      assert.equal((await create()).code, 409);
    });
    await t.test("list includes product, shop and distributor names and excludes other accounts", async () => {
      for (const role of ["SHOPKEEPER", "DEALER"]) {
        const result = await invoke("getAllRestockRequests", role);
        assert.equal(result.code, 200, JSON.stringify(result.body));
        assert.equal(result.body.restock_requests.length, 1);
        assert.equal(result.body.restock_requests[0].product_name, "Test rice");
        assert.equal(result.body.restock_requests[0].distributor_name, "Test distributor");
      }
      const foreign = await invoke("getAllRestockRequests", "SHOPKEEPER", {}, null, ids.otherUser);
      assert.deepEqual(foreign.body.restock_requests, []);
      assert.equal((await invoke("getRestockRequest", "SHOPKEEPER", {}, requestId, ids.otherUser)).code, 404);
      assert.equal((await invoke("approveRestockRequest", "DEALER", { approved_quantity: 5 }, requestId, ids.otherUser)).code, 404);
      assert.equal((await invoke("createRestockRequest", "SHOPKEEPER", { dealer_shopkeeper_id: ids.relationship, dealer_product_id: ids.dealerProduct, requested_quantity: 1 }, null, ids.otherUser)).code, 404);
    });
    await t.test("reject over-approval and complete-before-approval", async () => {
      assert.equal((await invoke("approveRestockRequest", "DEALER", { approved_quantity: 9 }, requestId)).code, 400);
      assert.equal((await invoke("completeRestockRequest", "DEALER", {}, requestId)).code, 409);
    });
    await t.test("partial approval increases incoming stock exactly once", async () => {
      assert.equal((await invoke("approveRestockRequest", "DEALER", { approved_quantity: 5 }, requestId)).code, 200);
      assert.equal((await invoke("approveRestockRequest", "DEALER", { approved_quantity: 5 }, requestId)).code, 409);
      assert.equal((await invoke("cancelRestockRequest", "SHOPKEEPER", {}, requestId)).code, 409);
      const inventory = (await client.query("SELECT * FROM inventory")).rows[0];
      assert.equal(Number(inventory.in_transit_quantity), 5); assert.equal(Number(inventory.physical_quantity), 10);
    });
    await t.test("insufficient incoming stock rolls back without completing", async () => {
      await client.query("UPDATE inventory SET in_transit_quantity = 0");
      assert.equal((await invoke("completeRestockRequest", "DEALER", {}, requestId)).code, 409);
      assert.equal((await client.query("SELECT status FROM restock_requests WHERE id=$1", [requestId])).rows[0].status, "APPROVED");
      await client.query("UPDATE inventory SET in_transit_quantity = 5");
    });
    await t.test("receipt adds stock once, preserves reservations and records the ledger", async () => {
      const completed = await invoke("completeRestockRequest", "DEALER", {}, requestId);
      assert.equal(completed.code, 200, JSON.stringify(completed.body));
      assert.equal((await invoke("completeRestockRequest", "DEALER", {}, requestId)).code, 409);
      const inventory = (await client.query("SELECT * FROM inventory")).rows[0];
      assert.equal(Number(inventory.physical_quantity), 15); assert.equal(Number(inventory.reserved_quantity), 2); assert.equal(Number(inventory.in_transit_quantity), 0);
      const ledger = (await client.query("SELECT * FROM inventory_transactions ORDER BY created_at")).rows;
      assert.equal(ledger.length, 2); assert.deepEqual(ledger.map(row => row.transaction_type), ["DISPATCH", "STOCK_IN"]);
    });
    await t.test("reject with reason and cancel pending requests without changing stock", async () => {
      const rejected = await create(); assert.equal(rejected.code, 201);
      const rejectedId = rejected.body.restock_request.id;
      assert.equal((await invoke("rejectRestockRequest", "DEALER", { rejection_reason: "" }, rejectedId)).code, 400);
      const result = await invoke("rejectRestockRequest", "DEALER", { rejection_reason: "Supplier unavailable" }, rejectedId);
      assert.equal(result.code, 200); assert.equal(result.body.restock_request.rejection_reason, "Supplier unavailable");
      assert.equal((await invoke("approveRestockRequest", "DEALER", { approved_quantity: 1 }, rejectedId)).code, 409);
      const cancelled = await create(); assert.equal(cancelled.code, 201);
      assert.equal((await invoke("cancelRestockRequest", "SHOPKEEPER", {}, cancelled.body.restock_request.id)).code, 200);
      assert.equal(Number((await client.query("SELECT physical_quantity FROM inventory")).rows[0].physical_quantity), 15);
    });
  } finally {
    // Destroy the session instead of returning its temporary test tables to the pool.
    client.release(true);
    await pool.end();
  }
});
