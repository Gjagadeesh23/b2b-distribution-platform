import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import "./DealerProducts.css";
import ProductPhoto from "../components/ProductPhoto";
import ProductPhotoSuggestions from "../components/ProductPhotoSuggestions";
import ProductNameInput from "../components/ProductNameInput";
import ProductSales from "../components/ProductSales";
import { prepareProductPhoto, suggestProductPhotos } from "../utils/productPhotos";
import { findProductNameSuggestions } from "../utils/productNameSuggestions";

function DealerProducts() {
  const navigate = useNavigate();
  const [salesProduct, setSalesProduct] = useState(null);
  const salesDialog = useRef(null);
  useEffect(() => {
    if (salesProduct && !salesDialog.current.open) salesDialog.current.showModal();
  }, [salesProduct]);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editingProductId, setEditingProductId] = useState(null);
  const [newPrice, setNewPrice] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const [successMessage, setSuccessMessage] = useState("");
  const [actionError, setActionError] = useState("");

  // Available products from the main catalogue
  const [availableProducts, setAvailableProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [addMode, setAddMode] = useState("new");
  const emptyProduct = { name: "", brand: "", category_name: "", unit: "PIECE", pack_size: "1", gst_rate: "0", description: "", initial_stock: "0" };
  const [newProduct, setNewProduct] = useState(emptyProduct);
  const [productPhoto, setProductPhoto] = useState("");
  const [uploadedPhoto, setUploadedPhoto] = useState("");
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [imageSaving, setImageSaving] = useState(null);
  const saveProductPhoto = async (product, file, reset = false) => {
    const id = product.dealer_product_id ?? product.id;
    setImageSaving(id); setActionError(""); setSuccessMessage("");
    try {
      const image_url = reset ? null : await prepareProductPhoto(file);
      const response = await api.put(`/dealer-products/${id}/image`, { image_url });
      setSuccessMessage(response.data.message);
      await fetchProducts();
    } catch (err) { setActionError(err.response?.data?.message || err.message || "Unable to save the photo."); }
    finally { setImageSaving(null); }
  };
  function changeProduct(event) {
    const { name, value } = event.target;
    if (name === "name") setProductPhoto("");
    setNewProduct(previous => ({ ...previous, [name]: value }));
  }

  // Add Product form
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const photoProduct = addMode === "new" ? newProduct : availableProducts.find(product => product.id === selectedProductId);
  const directPhotos = suggestProductPhotos(photoProduct);
  const nameMatches = addMode === "new" && newProduct.name.trim().length >= 2 && !directPhotos.length
    ? findProductNameSuggestions(newProduct.name, availableProducts, products)
    : [];
  const photoSuggestions = directPhotos.length ? directPhotos : [...new Map(
    nameMatches.flatMap(suggestProductPhotos).map(photo => [photo.src, photo])
  ).values()];
  const photoChoice = photoSuggestions.find(photo => photo.src === productPhoto);
  const selectedPhoto = photoChoice?.src || directPhotos[0]?.src || null;
  const [newSellingPrice, setNewSellingPrice] = useState("");
  const [newSku, setNewSku] = useState("");

  // Form submission state
  const [addingProduct, setAddingProduct] = useState(false);
  const [addProductError, setAddProductError] = useState("");

  function selectProductName(item) {
    setAddProductError("");
    setProductPhoto("");
    if (item.source === "catalog") {
      if (item.alreadyListed) {
        setAddProductError(`${item.name} is already active in your catalog.`);
        return;
      }
      setSelectedProductId(item.id);
      setAddMode("existing");
      return;
    }
    setNewProduct(previous => ({
      ...previous,
      name: item.name,
      ...(item.source === "suggestion" && {
        category_name: item.category_name,
        unit: item.unit,
      }),
    }));
  }

  // Fetch all products assigned to the authenticated dealer
  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("/dealer-products/me");

      const dealerProducts =
        response.data.dealer_products ??
        response.data.dealerProducts ??
        [];

      setProducts(dealerProducts);

      console.table(
        dealerProducts.map((product) => ({
          name: product.name,
          dealer_product_status: product.dealer_product_status,
          status: product.status,
        }))
      );
    } catch (err) {
      console.error("Failed to load dealer products:", err);

      setError(
        err.response?.data?.message ||
          "Unable to load products. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Separate active and inactive products
  const activeProducts = products.filter(
    (product) =>
      (product.dealer_product_status ?? product.status) === "ACTIVE"
  );

  const inactiveProducts = products.filter(
    (product) =>
      (product.dealer_product_status ?? product.status) === "INACTIVE"
  );

  // Start editing a product's price
  const startEditingPrice = (product) => {
    setEditingProductId(
      product.dealer_product_id ?? product.id
    );

    setNewPrice(String(product.selling_price ?? ""));
    setSuccessMessage("");
    setActionError("");
  };

  // Cancel price editing
  const cancelEditingPrice = () => {
    setEditingProductId(null);
    setNewPrice("");
    setActionError("");
  };

  // Update selling price
  const savePrice = async (productId) => {
    const price = Number(newPrice);

    if (!Number.isFinite(price) || price <= 0) {
      setActionError("Enter a valid price greater than zero.");
      return;
    }

    try {
      setActionLoading(true);
      setActionError("");
      setSuccessMessage("");

      const response = await api.put(
        `/dealer-products/${productId}`,
        {
          selling_price: price,
        }
      );

      setSuccessMessage(
        response.data.message ||
          "Product price updated successfully."
      );

      setEditingProductId(null);
      setNewPrice("");

      await fetchProducts();
    } catch (err) {
      console.error("Failed to update product price:", err);

      setActionError(
        err.response?.data?.message ||
          "Unable to update the product price."
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Deactivate a product
  const deactivateProduct = async (product) => {
    const productId =
      product.dealer_product_id ?? product.id;

    const confirmed = window.confirm(
      `Are you sure you want to deactivate ${
        product.name || product.product_name || "this product"
      }?`
    );

    if (!confirmed) {
      return;
    }

    try {
      setActionLoading(true);
      setActionError("");
      setAddProductError("");
      setSuccessMessage("");

      const response = await api.delete(
        `/dealer-products/${productId}`
      );

      setSuccessMessage(
        response.data.message ||
          "Product deactivated successfully."
      );

      await fetchProducts();
    } catch (err) {
      console.error("Failed to deactivate product:", err);

      setActionError(
        err.response?.data?.message ||
          "Unable to deactivate the product."
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Reactivate an inactive product
  const reactivateProduct = async (product) => {
    const productId =
      product.dealer_product_id ?? product.id;

    const confirmed = window.confirm(
      `Are you sure you want to reactivate ${
        product.name || product.product_name || "this product"
      }?`
    );

    if (!confirmed) {
      return;
    }

    try {
      setActionLoading(true);
      setActionError("");
      setSuccessMessage("");

      const response = await api.put(
        `/dealer-products/${productId}`,
        {
          status: "ACTIVE",
        }
      );

      setSuccessMessage(
        response.data.message ||
          "Product reactivated successfully."
      );

      await fetchProducts();
    } catch (err) {
      console.error("Failed to reactivate product:", err);

      setActionError(
        err.response?.data?.message ||
          "Unable to reactivate the product."
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Fetch products available in the main catalogue
  const fetchAvailableProducts = async () => {
    try {
      setCatalogLoading(true);
      const [response, categoryResponse] = await Promise.all([api.get("/products"), api.get("/dealer-products/categories")]);
      setAvailableProducts(response.data.products || []);
      setCategories(categoryResponse.data.categories || []);
    } catch (err) {
      console.error("Failed to load available products:", err);

      setAddProductError(
        err.response?.data?.message ||
          "Unable to load the product catalogue."
      );
    } finally { setCatalogLoading(false); }
  };

  // Add a product to the dealer's catalogue
  const handleAddProduct = async (event) => {
    event.preventDefault();
    if (preparingPhoto || addingProduct) return;

    setAddProductError("");
    setActionError("");
    setSuccessMessage("");

    if (addMode === "existing" && !selectedProductId) {
      setAddProductError("Please select a product.");
      return;
    }

    const price = Number(newSellingPrice);

    if (!Number.isFinite(price) || price <= 0) {
      setAddProductError(
        "Selling price must be greater than zero."
      );
      return;
    }

    try {
      setAddingProduct(true);

      const response = await api.post(addMode === "new" ? "/dealer-products/new-product" : "/dealer-products", {
        ...(addMode === "new" ? { ...newProduct, pack_size: Number(newProduct.pack_size), gst_rate: Number(newProduct.gst_rate), initial_stock: Number(newProduct.initial_stock) } : { product_id: selectedProductId }),
        selling_price: price,
        image_url: uploadedPhoto || photoChoice?.src || null,
        sku: newSku.trim() || null,
      });

      setSuccessMessage(
        response.data.message ||
          "Product added successfully."
      );

      setNewProduct(emptyProduct);
      setProductPhoto("");
      setUploadedPhoto("");
      setSelectedProductId("");
      setNewSellingPrice("");
      setNewSku("");
      setShowAddForm(false);

      await fetchProducts();
    } catch (err) {
      console.error("Failed to add product:", err);

      setAddProductError(
        err.response?.data?.message ||
          "Unable to add the product."
      );
    } finally {
      setAddingProduct(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Render a reusable product card
  const renderProductCard = (product, isInactive = false) => {
    const productId =
      product.dealer_product_id ?? product.id;

    const status =
      product.dealer_product_status ?? product.status;

    const price = Number(product.selling_price);

    return (
      <article
        className={`product-card ${
          isInactive ? "inactive-product-card" : ""
        }`}
        key={productId}
        onClick={event => {
          if (!event.target.closest("button, input, select, textarea, label, a")) setSalesProduct(product);
        }}
      >
        <div className="product-card-top">
          <ProductPhoto product={product} />
          <span
            className={`product-status ${
              status === "ACTIVE"
                ? "status-active"
                : "status-inactive"
            }`}
          >
            {status || "UNKNOWN"}
          </span>
        </div>

        <div className="dealer-photo-actions"><label className="product-upload-button">{imageSaving === productId ? "Saving photo?" : product.image_url ? "Change photo" : "Upload actual photo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageSaving !== null || actionLoading} onChange={event => { const file=event.target.files?.[0]; if(file) saveProductPhoto(product,file); event.target.value=""; }}/></label>{product.image_url && <button type="button" disabled={imageSaving !== null} onClick={() => saveProductPhoto(product,null,true)}>Use auto image</button>}</div>
        <h3><button type="button" className="product-sales-open" onClick={() => setSalesProduct(product)} aria-label={`View sales for ${product.name || product.product_name || "product"}`}>
          {product.name ||
            product.product_name ||
            "Unnamed Product"}
        </button></h3>

        <p className="product-brand">
          {product.brand || "Brand not specified"}
        </p>

        <p className="product-description">
          {product.description || "No description available"}
        </p>

        <div className="product-details">
          <span>Pack size</span>

          <strong>
            {product.pack_size != null
              ? `${Number(product.pack_size).toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${product.unit || ""}`.trim()
              : "Not specified"}
          </strong>
        </div>

        <div className="product-details">
          <span>GST</span>

          <strong>
            {product.gst_rate != null
              ? `${Number(product.gst_rate)}%`
              : "Not specified"}
          </strong>
        </div>

        <div className="product-price">
          {Number.isFinite(price)
            ? `₹${price.toLocaleString("en-IN")}`
            : "Price unavailable"}

          <span> / unit</span>
        </div>

        <div className="product-actions">
          {editingProductId === productId ? (
            <div className="price-editor">
              <label htmlFor={`price-${productId}`}>
                New selling price (₹)
              </label>

              <input
                id={`price-${productId}`}
                type="number"
                min="0.01"
                step="0.01"
                value={newPrice}
                onChange={(event) =>
                  setNewPrice(event.target.value)
                }
                disabled={actionLoading}
              />

              <button
                type="button"
                className="dealer-price-save"
                onClick={() => savePrice(productId)}
                disabled={actionLoading}
              >
                {actionLoading ? "Saving..." : "Save Price"}
              </button>

              <button
                type="button"
                className="dealer-price-cancel"
                onClick={cancelEditingPrice}
                disabled={actionLoading}
              >
                Cancel
              </button>
            </div>
          ) : isInactive ? (
            <button
              type="button"
              className="reactivate-button"
              onClick={() => reactivateProduct(product)}
              disabled={actionLoading}
            >
              {actionLoading ? "Processing..." : "Reactivate"}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="dealer-price-edit"
                onClick={() => startEditingPrice(product)}
                disabled={actionLoading || status !== "ACTIVE"}
              >
                Edit Price
              </button>

              <button
                type="button"
                className="dealer-product-deactivate"
                onClick={() => deactivateProduct(product)}
                disabled={actionLoading || status !== "ACTIVE"}
              >
                Deactivate
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <main className="products-page dealer-products-page">
      <header className="products-header">
        <div>
          <p className="commerce-kicker">DISTRIBUTOR CATALOG</p>
          <h1>Product management</h1>
          <p>
            Manage your products, prices, and availability.
          </p>
        </div>

        <div className="product-header-actions">
          <button
            type="button"
            className="commerce-secondary"
            onClick={fetchProducts}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>

          <button
            type="button"
            className="commerce-secondary"
            onClick={() => navigate("/dealer-dashboard")}
          >
            Back to Dashboard
          </button>

          <button
            type="button"
            className="commerce-primary"
            aria-expanded={showAddForm}
            aria-controls="dealer-add-product-form"
            disabled={addingProduct || preparingPhoto}
            onClick={() => {
              const shouldOpen = !showAddForm;

              setShowAddForm(shouldOpen);
              setSuccessMessage("");
              setActionError("");
              setAddProductError("");

              if (shouldOpen) {
                fetchAvailableProducts();
              }
            }}
          >
            {showAddForm ? "− Close Form" : "+ Add Product"}
          </button>
        </div>
      </header>

      {showAddForm && (
        <section id="dealer-add-product-form" className="add-product-form-section">
          <h2>Add a product to your catalog</h2>
          <div className="dealer-add-mode" role="group" aria-label="How to add a product">
            <button type="button" aria-pressed={addMode === "existing"} className={addMode === "existing" ? "selected" : ""} disabled={addingProduct} onClick={() => { setAddMode("existing"); setAddProductError(""); }}>Existing product</button>
            <button type="button" aria-pressed={addMode === "new"} className={addMode === "new" ? "selected" : ""} disabled={addingProduct} onClick={() => { setAddMode("new"); setAddProductError(""); }}>+ Create new product</button>
          </div>
          <p className="dealer-add-help">{addMode === "new" ? "Can't find your product? Add its details, selling price and opening stock below. It will be available through your distributor catalog." : "Choose a shared catalog product and set your own selling price. Products already active in your catalog are marked below."}</p>
          {catalogLoading && <p role="status" className="dealer-add-help">Loading catalog and category suggestions?</p>}

          {addProductError && (
            <div className="error-message" role="alert">
              {addProductError}
            </div>
          )}

          <form onSubmit={handleAddProduct} className={addMode === "new" ? "dealer-new-product-form" : ""}>
            {addMode === "existing" ? <>            <div className="form-group">
              <label htmlFor="product">
                Select Product
              </label>

              <select
                id="product"
                value={selectedProductId}
                onChange={(event) =>
                  setSelectedProductId(event.target.value)
                }
                required
              >
                <option value="">Choose a product</option>

                {availableProducts.map((product) => (
                  <option
                    key={product.id}
                    value={product.id}
                    disabled={activeProducts.some(item => item.product_id === product.id)}
                  >
                    {product.name}{activeProducts.some(item => item.product_id === product.id) ? " (already added)" : inactiveProducts.some(item => item.product_id === product.id) ? " (inactive ? will reactivate)" : ""}
                    {product.brand ? ` — ${product.brand}` : ""}
                  </option>
                ))}
              </select>
            </div>

</> : <>
              <div className="form-group">
                <ProductNameInput value={newProduct.name} onChange={changeProduct} disabled={addingProduct}
                  products={availableProducts} dealerProducts={products} onSelect={selectProductName} />
              </div>
              <div className="form-group"><label htmlFor="new-product-brand">Brand (optional)</label><input id="new-product-brand" name="brand" value={newProduct.brand} onChange={changeProduct} maxLength={255} placeholder="e.g. Your brand" disabled={addingProduct}/></div>
              <div className="form-group"><label htmlFor="new-product-category">Category *</label><input id="new-product-category" name="category_name" list="dealer-category-suggestions" value={newProduct.category_name} onChange={changeProduct} required maxLength={150} placeholder="Choose or type a category" disabled={addingProduct}/><datalist id="dealer-category-suggestions">{categories.map(category => <option key={category.id} value={category.name}/>)}</datalist></div>
              <div className="form-group"><label htmlFor="new-product-unit">Selling unit / packaging *</label><select id="new-product-unit" name="unit" value={newProduct.unit} onChange={changeProduct} disabled={addingProduct}>{["PIECE","PACKET","BOX","BAG","TIN","BOTTLE","KG","LITRE"].map(unit => <option key={unit}>{unit}</option>)}</select></div>
              <div className="form-group"><label htmlFor="new-product-pack">Pack size *</label><input id="new-product-pack" type="number" name="pack_size" min="0.001" max="999999999.999" step="0.001" value={newProduct.pack_size} onChange={changeProduct} required disabled={addingProduct}/></div>
              <div className="form-group"><label htmlFor="new-product-gst">GST rate (%) *</label><input id="new-product-gst" type="number" name="gst_rate" min="0" max="100" step="0.01" value={newProduct.gst_rate} onChange={changeProduct} required disabled={addingProduct}/></div>
              <div className="form-group"><label htmlFor="new-product-stock">Opening stock (selling units) *</label><input id="new-product-stock" type="number" name="initial_stock" min="0" max="999999999" step="1" value={newProduct.initial_stock} onChange={changeProduct} required disabled={addingProduct}/></div>
              <div className="form-group dealer-product-description"><label htmlFor="new-product-description">Description (optional)</label><textarea id="new-product-description" name="description" maxLength={2000} rows={3} value={newProduct.description} onChange={changeProduct} placeholder="Describe the product and pack contents" disabled={addingProduct}/></div>
            </>}
            <div className="form-group">
              <label htmlFor="sellingPrice">
                Selling Price (₹)
              </label>

              <input
                id="sellingPrice"
                type="number"
                min="0.01"
                step="0.01"
                value={newSellingPrice}
                onChange={(event) =>
                  setNewSellingPrice(event.target.value)
                }
                placeholder="Enter selling price"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="sku">SKU (Optional)</label>

              <input
                id="sku"
                type="text"
                value={newSku}
                onChange={(event) =>
                  setNewSku(event.target.value)
                }
                placeholder="Enter SKU"
              />
            </div>

            <div className="dealer-photo-form-row">
              <ProductPhotoSuggestions hasName={Boolean(photoProduct?.name?.trim() || photoProduct?.product_name?.trim())}
                suggestions={photoSuggestions} selected={selectedPhoto} onSelect={photo => {
                  setProductPhoto(photo);
                  setUploadedPhoto("");
                }} uploadedPhoto={uploadedPhoto} onUpload={setUploadedPhoto} onBusy={setPreparingPhoto}
                busy={preparingPhoto} disabled={addingProduct} />
            </div>
            <button
              type="submit"
              className="commerce-primary"
              disabled={addingProduct || preparingPhoto}
            >
              {addingProduct
                ? "Adding Product..."
                : addMode === "new" ? "Create product & add to catalog" : "Add Product"}
            </button>
          </form>
        </section>
      )}

      {successMessage && (
        <div className="success-message" role="status">
          {successMessage}
        </div>
      )}

      {actionError && (
        <div className="error-message" role="alert">
          {actionError}
        </div>
      )}

      {loading && (
        <div className="products-state" role="status">
          Loading your products...
        </div>
      )}

      {!loading && error && (
        <div className="error-message" role="alert">
          <p>{error}</p>

          <button type="button" onClick={fetchProducts}>
            Try Again
          </button>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Product summary */}
          <section className="products-summary">
            <div className="summary-card">
              <span>Total Products</span>
              <h2>{products.length}</h2>
            </div>

            <div className="summary-card">
              <span>Active Products</span>
              <h2>{activeProducts.length}</h2>
            </div>

            <div className="summary-card">
              <span>Inactive Products</span>
              <h2>{inactiveProducts.length}</h2>
            </div>
          </section>

          {products.length === 0 ? (
            <div className="products-state">
              <h3>No products found</h3>

              <p>
                Products assigned to your distributor account
                will appear here.
              </p>
            </div>
          ) : (
            <>
              {/* Active products */}
              <section className="product-section">
                <h2>
                  Active Products ({activeProducts.length})
                </h2>

                {activeProducts.length === 0 ? (
                  <div className="products-state">
                    No active products available.
                  </div>
                ) : (
                  <div className="products-grid">
                    {activeProducts.map((product) =>
                      renderProductCard(product)
                    )}
                  </div>
                )}
              </section>

              {/* Inactive products */}
              <section className="product-section inactive-products-section">
                <h2>
                  Inactive Products ({inactiveProducts.length})
                </h2>

                <p className="inactive-section-description">
                  These products are currently inactive and
                  unavailable for shopkeeper ordering.
                </p>

                {inactiveProducts.length === 0 ? (
                  <div className="products-state">
                    No inactive products. All your listed
                    products are active.
                  </div>
                ) : (
                  <div className="products-grid">
                    {inactiveProducts.map((product) =>
                      renderProductCard(product, true)
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
      <dialog ref={salesDialog} className="product-sales-dialog" aria-label="Product sales analytics" onClose={() => setSalesProduct(null)}>
        <div className="product-sales-dialog-actions"><button type="button" className="product-sales-close" aria-label="Close analytics" title="Close analytics" onClick={() => salesDialog.current.close()}><span aria-hidden="true">&#215;</span></button></div>
        {salesProduct && <ProductSales key={salesProduct.dealer_product_id ?? salesProduct.id} product={salesProduct}/>}
      </dialog>
    </main>
  );
}

export default DealerProducts;

