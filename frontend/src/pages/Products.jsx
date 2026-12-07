import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../services/api";
import ProductPhoto from "../components/ProductPhoto";
import { useAuth } from "../context/authState";

function getProductName(product) {
  return product.product_name || product.name || "Product";
}

const LOW_STOCK_THRESHOLD = 30;
function Products() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const headerSearch = searchParams.get("q") || "";
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [addingProduct, setAddingProduct] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [cartCount, setCartCount] = useState(0);

  const [search, setSearch] = useState(headerSearch);
  useEffect(() => { setSearch(headerSearch); }, [headerSearch]);
  const [availabilityFilter, setAvailabilityFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("price-asc");
  const [view, setView] = useState("grid");

  const [restockProduct, setRestockProduct] = useState(null);
  const [restockQuantity, setRestockQuantity] = useState("");
  const [restockNotes, setRestockNotes] = useState("");
  const [restockLoading, setRestockLoading] = useState(false);
  const [restockError, setRestockError] = useState("");
  const [restockSuccess, setRestockSuccess] = useState("");
  const { user, loading: authLoading } = useAuth();

// Existing shopkeeper relationship ID used by the products API.
// Keep this ID until the backend provides the relationship ID
// through the authenticated user's profile.

const fetchCartCount = async () => {
  try {
    const response = await api.get("/cart/me");

    const items = Array.isArray(response.data?.items)
      ? response.data.items
      : [];

    const totalQuantity = items.reduce(
      (total, item) => total + Number(item.quantity || 0),
      0
    );

    setCartCount(totalQuantity);
  } catch (error) {
    console.error(
      "Failed to fetch cart count:",
      error.response?.data || error.message
    );
  }
};
const fetchProducts = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await api.get(

        "/dealer-products/my-shopkeeper-products"
      );

      setProducts(response.data.shopkeeper_products || []);
    } catch (err) {
      console.error("Failed to fetch products:", err);
      setError(err.response?.data?.message || "Unable to load products.");
    } finally {
      setLoading(false);
    }
  };
  console.log("AUTH LOADING:", authLoading);
  console.log("CURRENT USER:", user);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setLoading(false);
      return;
    }

    const loadPageData = async () => {
      await Promise.all([
        fetchProducts(),
        fetchCartCount(),
      ]);
    };

    loadPageData();
  }, [authLoading, user]);

  const getAvailableQuantity = (product) =>
    Number(product.available_quantity ?? product.quantity ?? 0);

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const name = getProductName(product).toLowerCase();
      const brand = String(product.brand || "").toLowerCase();
      const distributor = String(
        product.business_name || product.dealer_name || product.distributor_name || ""
      ).toLowerCase();

      const matchesSearch =
        !query ||
        name.includes(query) ||
        brand.includes(query) ||
        distributor.includes(query);

      const stock = getAvailableQuantity(product);
      const matchesAvailability =
        availabilityFilter === "ALL" ||
        (availabilityFilter === "IN_STOCK" && stock > 0) ||
        (availabilityFilter === "OUT_OF_STOCK" && stock <= 0);

      return matchesSearch && matchesAvailability;
    });

    return filtered.sort((a, b) => {
      const priceA = Number(a.selling_price || 0);
      const priceB = Number(b.selling_price || 0);
      const stockA = getAvailableQuantity(a);
      const stockB = getAvailableQuantity(b);
      if (sortBy === "price-asc") return priceA - priceB;
      if (sortBy === "price-desc") return priceB - priceA;
      if (sortBy === "name") return getProductName(a).localeCompare(getProductName(b));
      if (sortBy === "stock") return stockB - stockA;
      return 0;
    });
  }, [products, search, availabilityFilter, sortBy]);

  const handleAddToCart = async (product) => {
    const availableQuantity = getAvailableQuantity(product);
    if (availableQuantity <= 0) {
      setError(`${getProductName(product)} is currently out of stock.`);
      return;
    }

    try {
      setAddingProduct(product.dealer_product_id);
      setError("");
      setSuccessMessage("");

      const shopId = product.shop_id;
      if (!shopId) {
        setError("Shop information is missing. Please refresh the products.");
        return;
      }

      await api.post("/cart/items", {
        shopId,
        dealerProductId: product.dealer_product_id,
        quantity: 1,
      });
      await fetchCartCount();

      setSuccessMessage(`${getProductName(product)} added to cart successfully.`);
      window.setTimeout(() => setSuccessMessage(""), 3500);
    } catch (err) {
      console.error("Failed to add product to cart:", err);
      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to add product to cart."
      );
    } finally {
      setAddingProduct(null);
    }
  };

  const submitRestockRequest = async () => {
    if (!restockProduct) {
      setRestockError("Please select a product.");
      return;
    }

    const quantity = Number(restockQuantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setRestockError("Enter a valid whole-number quantity greater than zero.");
      return;
    }

    try {
      setRestockLoading(true);
      setRestockError("");
      setRestockSuccess("");

      await api.post("/restock", {
        dealer_shopkeeper_id: restockProduct.dealer_shopkeeper_id,
        dealer_product_id: restockProduct.dealer_product_id,
        requested_quantity: quantity,
        notes: restockNotes.trim() || null,
      });

      setRestockSuccess("Restock request submitted successfully.");
      setRestockQuantity("");
      setRestockNotes("");

      window.setTimeout(() => {
        setRestockProduct(null);
        navigate("/restock-requests");
      }, 900);
    } catch (err) {
      console.error("Failed to create restock request:", err);
      setRestockError(
        err.response?.data?.message || "Unable to create restock request."
      );
    } finally {
      setRestockLoading(false);
    }
  };

  if (loading) {
    return (
      <main className="market-page">
        <div className="market-loading">
          <span className="market-spinner" />
          <h2>Loading products</h2>
          <p>Getting the latest prices and stock from distributors…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="market-page">
      <section className="market-topbar">
        <div className="market-brand">
          <span className="market-brand-icon">🛒</span>
          <span>B2B <strong>Market</strong></span>
        </div>
        <label className="market-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products, brands, distributors..."
            aria-label="Search products"
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
              ×
            </button>
          )}
        </label>
        <button
          className="market-cart-link"
          type="button"
          onClick={() => navigate("/cart")}
          aria-label={`Shopping cart, ${cartCount} items`}
        >
          <span className="market-cart-icon">
            🛍️
            {cartCount > 0 && (
              <span className="market-cart-badge">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </span>
          <span>Cart</span>
        </button>
      </section>

      <div className="market-layout">
        <aside className="market-sidebar">
          <h2>Browse products</h2>
          <button
            className={`market-filter-link ${availabilityFilter === "ALL" ? "active" : ""}`}
            onClick={() => setAvailabilityFilter("ALL")}
            type="button"
          >
            <span>▦</span> All products <b>{products.length}</b>
          </button>
          <button
            className={`market-filter-link ${availabilityFilter === "IN_STOCK" ? "active" : ""}`}
            onClick={() => setAvailabilityFilter("IN_STOCK")}
            type="button"
          >
            <span>✓</span> In stock
            <b>{products.filter((p) => getAvailableQuantity(p) > 0).length}</b>
          </button>
          <button
            className={`market-filter-link ${availabilityFilter === "OUT_OF_STOCK" ? "active" : ""}`}
            onClick={() => setAvailabilityFilter("OUT_OF_STOCK")}
            type="button"
          >
            <span>⌁</span> Out of stock
            <b>{products.filter((p) => getAvailableQuantity(p) <= 0).length}</b>
          </button>

          <div className="market-sidebar-divider" />
          <h3>Quick tip</h3>
          <p className="market-sidebar-tip">
            Compare distributor prices and available stock before placing an order.
          </p>
          <button
            className="market-clear-filters"
            type="button"
            onClick={() => {
              setSearch("");
              setAvailabilityFilter("ALL");
              setSortBy("price-asc");
            }}
          >
            Clear all filters
          </button>
        </aside>

        <section className="market-content">
          <div className="market-heading-row">
            <div>
              <p className="market-eyebrow">SHOPKEEPER CATALOGUE</p>
              <h1>Products</h1>
              <p className="market-subtitle">
                Compare products, prices and stock from available distributors.
              </p>
            </div>
            <div className="market-results-count">
              <strong>{visibleProducts.length}</strong>
              <span>{visibleProducts.length === 1 ? "product found" : "products found"}</span>
            </div>
          </div>

          {error && (
            <div className="market-alert market-alert-error" role="alert">
              <span>!</span>
              <div>{error}</div>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button>
            </div>
          )}

          {successMessage && (
            <div
              className="market-toast"
              role="status"
              aria-live="polite"
            >
              <span className="market-toast-icon">✓</span>

              <div className="market-toast-content">
                <strong>Added to your cart!</strong>
                <span>{successMessage}</span>
              </div>
            </div>
          )}

          <div className="market-toolbar">
            <div className="market-toolbar-label">
              <span className="market-toolbar-dot" />
              <span>Available catalogue</span>
            </div>
            <div className="market-toolbar-controls">
              <label className="market-sort">
                <span>Sort by</span>
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                  <option value="price-asc">Price: Low to high</option>
                  <option value="price-desc">Price: High to low</option>
                  <option value="name">Product name</option>
                  <option value="stock">Stock: High to low</option>
                </select>
              </label>
              <div className="market-view-toggle" aria-label="Product layout">
                <button
                  type="button"
                  className={view === "grid" ? "selected" : ""}
                  onClick={() => setView("grid")}
                  aria-label="Grid view"
                  title="Grid view"
                >▦</button>
                <button
                  type="button"
                  className={view === "list" ? "selected" : ""}
                  onClick={() => setView("list")}
                  aria-label="List view"
                  title="List view"
                >☷</button>
              </div>
            </div>
          </div>

          {visibleProducts.length === 0 ? (
            <div className="market-empty-state">
              <span>🔎</span>
              <h2>No products found</h2>
              <p>Try another search or clear your filters to see the full catalogue.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setAvailabilityFilter("ALL");
                }}
              >
                Show all products
              </button>
            </div>
          ) : (
            <div className={`market-product-grid ${view === "list" ? "list-view" : ""}`}>
              {visibleProducts.map((product) => {
                const availableQuantity = getAvailableQuantity(product);
                const isOutOfStock = availableQuantity <= 0;
                const isLowStock =
                  availableQuantity > 0 &&
                  availableQuantity <= LOW_STOCK_THRESHOLD;
                const name = getProductName(product);
                const price = Number(product.selling_price || 0);
                const distributor =
                  product.business_name ||
                  product.dealer_name ||
                  product.distributor_name ||
                  "Distributor";
                const packSize = product.pack_size != null
                  ? `${product.pack_size} ${product.unit || ""}`.trim()
                  : null;

                return (
                  <article className="market-product-card" key={product.dealer_product_id}>
                    <div className="market-product-visual">
                      <ProductPhoto product={product}/>
                      <span className={`market-stock-badge ${isOutOfStock ? "out" : "in"}`}>
                        <i /> {isOutOfStock ? "Out of stock" : "In stock"}
                      </span>
                    </div>

                    <div className="market-product-body">
                      <div className="market-product-meta">
                        <span>{product.brand || "Everyday essentials"}</span>
                        {packSize && <span className="market-pack-badge">{packSize}</span>}
                      </div>
                      <h2>{name}</h2>
                      <p className="market-product-description">
                        {product.description || "Quality product from a verified distributor."}
                      </p>

                      <div className="market-price-row">
                        <div>
                          <strong className="market-price">
                            {price.toLocaleString("en-IN", {
                              style: "currency",
                              currency: "INR",
                              minimumFractionDigits: 2,
                            })}
                          </strong>
                          <span className="market-per-item">per item</span>
                        </div>
                      </div>

                      <div className="market-distributor-box">
                        <span className="market-distributor-icon">🏪</span>
                        <div>
                          <strong>{distributor}</strong>
                          <span>{availableQuantity.toLocaleString("en-IN")} units available</span>
                        </div>
                      </div>

                      <div className="market-product-actions">
                        {/* ADD TO CART: Available when stock exists */}
                        {!isOutOfStock && (
                          <button
                            className="market-add-button"
                            type="button"
                            onClick={() => handleAddToCart(product)}
                            disabled={addingProduct === product.dealer_product_id}
                          >
                            {addingProduct === product.dealer_product_id
                              ? "Adding..."
                              : (
                                <>
                                  <span aria-hidden="true">+</span> Add to cart
                                </>
                              )}
                          </button>
                        )}

                        {/* REQUEST RESTOCK: Available for low or zero stock */}
                        {(isLowStock || isOutOfStock) && (
                          <button
                            className="market-restock-button"
                            type="button"
                            onClick={() => {
                              setRestockProduct(product);
                              setRestockQuantity("");
                              setRestockNotes("");
                              setRestockError("");
                              setRestockSuccess("");
                            }}
                          >
                            {isOutOfStock ? "Request Restock" : "Request More Stock"}
                          </button>
                        )}

                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {restockProduct && (
        <div
          className="market-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !restockLoading) {
              setRestockProduct(null);
            }
          }}
        >
          <section className="market-modal" role="dialog" aria-modal="true" aria-labelledby="restock-title">
            <div className="market-modal-header">
              <div>
                <p className="market-eyebrow">INVENTORY SUPPORT</p>
                <h2 id="restock-title">Request restock</h2>
                <p>{getProductName(restockProduct)}</p>
              </div>
              <button
                type="button"
                className="market-modal-close"
                onClick={() => setRestockProduct(null)}
                disabled={restockLoading}
                aria-label="Close restock form"
              >×</button>
            </div>

            <div className="market-modal-body">
              <label className="market-form-field">
                <span>Requested quantity <b>*</b></span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={restockQuantity}
                  onChange={(event) => setRestockQuantity(event.target.value)}
                  placeholder="Enter quantity"
                  disabled={restockLoading}
                />
              </label>
              <label className="market-form-field">
                <span>Notes <small>(optional)</small></span>
                <textarea
                  value={restockNotes}
                  onChange={(event) => setRestockNotes(event.target.value)}
                  placeholder="Add delivery preferences or other details"
                  rows="3"
                  disabled={restockLoading}
                />
              </label>
              {restockError && <div className="market-alert market-alert-error">{restockError}</div>}
              {restockSuccess && <div className="market-alert market-alert-success">{restockSuccess}</div>}
            </div>

            <div className="market-modal-footer">
              <button
                className="market-cancel-button"
                type="button"
                onClick={() => setRestockProduct(null)}
                disabled={restockLoading}
              >Cancel</button>
              <button
                className="market-add-button"
                type="button"
                onClick={submitRestockRequest}
                disabled={restockLoading}
              >{restockLoading ? "Submitting…" : "Submit request"}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default Products;
