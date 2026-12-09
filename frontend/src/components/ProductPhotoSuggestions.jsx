import { useState } from "react";
import { prepareProductPhoto } from "../utils/productPhotos";
import "./ProductPhoto.css";

export default function ProductPhotoSuggestions({ hasName, suggestions, selected, onSelect, uploadedPhoto, onUpload, onBusy, busy, disabled }) {
  const [error, setError] = useState("");

  async function upload(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setError("");
    onBusy(true);
    try {
      onUpload(await prepareProductPhoto(file));
    } catch (error) {
      setError(error.message);
    } finally {
      input.value = "";
      onBusy(false);
    }
  }

  return (
    <fieldset className="product-photo-suggestions" disabled={disabled || busy} aria-busy={busy}>
      <legend>Product photo</legend>
      {suggestions.length ? (
        <>
          <p>Representative photos based on the product name. Actual packaging may differ.</p>
          <div className="product-photo-options">
            {suggestions.map(photo => (
              <label key={photo.src}>
                <input type="radio" name="suggested-photo" checked={!uploadedPhoto && selected === photo.src} onChange={() => {
                  setError("");
                  onSelect(photo.src);
                }} />
                <img src={photo.src} alt="" />
                <span>{photo.label}</span>
              </label>
            ))}
          </div>
        </>
      ) : (
        <p role="status">{hasName
          ? "No matching photo in the catalog library. You can still add this product."
          : "Choose an existing product or enter a name to see matching photos."}</p>
      )}
      <div className="product-photo-upload">
        {uploadedPhoto && <img className="product-upload-preview" src={uploadedPhoto} alt="Uploaded product photo preview" />}
        <div>
          <label className="product-upload-button">
            {busy ? "Preparing photo…" : uploadedPhoto ? "Replace uploaded photo" : "Upload from device"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
          </label>
          {uploadedPhoto && (
            <button type="button" className="commerce-secondary" onClick={() => { setError(""); onUpload(""); }}>
              Remove upload
            </button>
          )}
          <small>JPEG, PNG or WebP · up to 10 MB</small>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </fieldset>
  );
}
