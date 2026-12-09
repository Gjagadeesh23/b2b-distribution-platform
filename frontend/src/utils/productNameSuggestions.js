import { productNamePresets } from "./productPhotos.js";

const normalize = value => String(value || "").toLowerCase().trim();

function matchScore(item, query, terms) {
  const name = normalize(item.name);
  const words = normalize(`${item.name} ${item.brand || ""}`).split(/[^\p{L}\p{N}]+/u);
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (terms.every(term => words.some(word => word.startsWith(term)))) return 2;
  if (name.includes(query)) return 3;
  return Infinity;
}

export function findProductNameSuggestions(value, products, dealerProducts) {
  const query = normalize(value).replace(/\s+/g, " ");
  if (!query) return [];

  const terms = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!terms.length) return [];
  const listed = new Set(dealerProducts.filter(item =>
    (item.dealer_product_status ?? item.status) === "ACTIVE"
  ).map(item => item.product_id));
  const knownNames = new Set(products.map(product => normalize(product.name)));
  const candidates = [
    ...products.map(product => ({ ...product, source: "catalog", alreadyListed: listed.has(product.id) })),
    ...productNamePresets.filter(item => !knownNames.has(normalize(item.name))).map(item => ({ ...item, source: "suggestion" })),
  ];
  return candidates.map(item => ({ item, score: matchScore(item, query, terms) }))
    .filter(match => Number.isFinite(match.score))
    .sort((a, b) => a.score - b.score)
    .slice(0, 6)
    .map(match => match.item);
}
