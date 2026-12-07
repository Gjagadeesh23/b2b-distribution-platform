# Product photos and name suggestions

## Dealer workflow

1. Open Products → Add Product → Create new product.
2. Type a name. Suggestions beneath the field include unlisted shared-catalog matches and common product names. Use arrow keys and Enter, or click a suggestion.
3. Selecting a shared-catalog match switches to Existing product so its details are reused. A suggested new name fills a category/packaging starting point; review all details before saving.
4. Representative photos are selected automatically for rice, flour/maida/atta, sugar, lentils/dal and oil. These are generic ingredient photos, not pictures of the dealer's exact brand or packaging. Other products show an upload prompt.
5. Upload a JPEG, PNG or WebP photo to show the actual product. The preview updates before saving. Opening stock and the photo are saved with the new listing in the product-creation transaction.
6. Existing product cards offer Upload actual photo / Change photo and Use auto image. The photo belongs to that dealer's listing, so another dealer's image is unaffected.

Uploaded photos also appear in the shopkeeper catalog. Representative images are bundled locally; no live web-image search is performed when the user types a name. Photo sources are listed in `frontend/public/images/products/credits.md`.

## Storage and deployment

Apply `backend/database/migrations/001_dealer_product_images.sql` to an existing database before starting the updated backend. It only adds the nullable `dealer_products.image_url` column. The local database has been migrated, and the schema snapshot includes this column for fresh installs.

Photos are resized in the browser and stored as validated image data URLs in PostgreSQL. Source files up to 10 MB are accepted by the form; the stored image is capped at 500 KB. This avoids temporary local uploads disappearing on cloud restarts. For a much larger catalog, move binary photos to object storage and store asset references instead.

The API accepts JPEG/PNG/WebP data with matching file signatures; external URLs and SVG uploads are rejected. Only the verified owner of a dealer listing can update its photo. The photo API is `PUT /api/dealer-products/:dealerProductId/image` with `{ "image_url": "data:image/..." }`, or `null` to restore automatic imagery.

Database tests cover image persistence, listing ownership, shared-catalog visibility and photo creation. Browser image decoding, upload interactions and typeahead keyboard/click behavior still need an interactive browser check; browser access was unavailable in this session.
