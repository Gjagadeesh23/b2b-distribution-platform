const { test } = require("node:test");
const assert = require("node:assert/strict");
const app = require("../app");
const pool = require("../src/config/db");

test("deployment health checks distinguish process health from database readiness", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const originalQuery = pool.query;
  try {
    assert.equal((await fetch(`${base}/health/live`)).status, 200);
    pool.query = async sql => {
      assert.match(sql, /to_regclass\('public\.delivery_receipts'\)/);
      assert.match(sql, /column_name = 'image_url'/);
      return { rows: [{ ready: true }] };
    };
    assert.equal((await fetch(`${base}/health/ready`)).status, 200);
    pool.query = async () => ({ rows: [{ ready: false }] });
    assert.equal((await fetch(`${base}/health/ready`)).status, 503);
    pool.query = async () => { throw Error("Synthetic database outage"); };
    const unavailable = await fetch(`${base}/health/ready`);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { status: "unavailable" });
  } finally {
    pool.query = originalQuery;
    await new Promise(resolve => server.close(resolve));
  }
});

test("CORS allows configured frontend origins and withholds access from other origins", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const allowedOrigin = (process.env.CORS_ORIGINS || "http://localhost:5173").split(",")[0].trim();
    const allowed = await fetch(`${base}/health/live`, { headers: { Origin: allowedOrigin } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), allowedOrigin);
    const denied = await fetch(`${base}/health/live`, { headers: { Origin: "https://untrusted-origin.invalid" } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
    assert.equal(denied.headers.get("x-powered-by"), null);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
