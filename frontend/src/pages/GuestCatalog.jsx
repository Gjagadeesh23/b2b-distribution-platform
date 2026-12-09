import { Link, useSearchParams } from "react-router-dom";
import ProductPhoto from "../components/ProductPhoto";
import { productPresets } from "../utils/productPhotos";
import "./GuestCatalog.css";

export default function GuestCatalog() {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("q") || "";
  const query = search.trim().toLowerCase();
  const products = productPresets.filter(({ name, category_name }) =>
    `${name} ${category_name}`.toLowerCase().includes(query)
  );

  return (
    <div className="guest-catalog">
      <header className="store-header">
        <Link className="store-brand" to="/products" aria-label="SupplyLane catalog">
          <span className="store-logo" aria-hidden="true">S</span>
          <span>Supply<span>Lane</span></span>
        </Link>
        <nav className="guest-account-links" aria-label="Account">
          <a className="commerce-secondary" href="/guest/">Explore guest workspace</a>
          <Link className="commerce-secondary" to="/login" state={{ fromGuestCatalog: true }}>
            Sign in
          </Link>
          <Link className="commerce-primary" to="/register">Create account</Link>
        </nav>
      </header>

      <main className="market-page guest-market">
        <section className="guest-market-content" aria-labelledby="guest-catalog-heading">
          <div className="guest-catalog-heading">
            <div>
              <p className="market-eyebrow">CATALOG PREVIEW</p>
              <h1 id="guest-catalog-heading">Browse wholesale products</h1>
              <p className="market-subtitle">Explore common products. Sign in to see distributor prices, stock, and ordering options.</p>
            </div>
            <label className="market-search">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                aria-label="Search sample products"
                placeholder="Search products or categories"
                value={search}
                onChange={(event) => {
                  const value = event.target.value;
                  setSearchParams(value ? { q: value } : {}, { replace: true });
                }}
              />
            </label>
          </div>

          {products.length === 0 ? (
            <div className="market-empty-state">
              <h2>No products found</h2>
              <button type="button" onClick={() => setSearchParams({}, { replace: true })}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="market-product-grid">
              {products.map((product) => (
                <article className="market-product-card" key={product.name}>
                  <div className="market-product-visual">
                    <ProductPhoto product={product} />
                  </div>
                  <div className="market-product-body">
                    <p className="market-product-meta">{product.category_name}</p>
                    <h2>{product.name}</h2>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
