const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validateProductImage } = require("../src/utils/productImage");

test("product photos accept PNG bytes and an automatic-image reset", () => {
  const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=";
  assert.equal(validateProductImage(photo), photo);
  assert.equal(validateProductImage(null), null);
  assert.equal(validateProductImage(""), null);
  assert.equal(validateProductImage("/images/products/rice.jpg"), "/images/products/rice.jpg");
});

test("product photos reject external URLs, SVG, wrong content and oversized uploads", () => {
  for (const photo of ["https://example.com/photo.jpg", "/images/products/other.jpg", "//example.com/rice.jpg", "javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", "x".repeat(700001), 123]) {
    assert.throws(() => validateProductImage(photo), error => error.status === 400);
  }
});
