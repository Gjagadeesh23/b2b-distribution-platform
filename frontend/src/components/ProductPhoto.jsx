import { useState } from "react";
import { automaticProductPhoto, isRepresentativePhoto } from "../utils/productPhotos";
import "./ProductPhoto.css";
export default function ProductPhoto({ product, className = "" }) {
  const [failed, setFailed] = useState(null);
  const custom = product?.image_url;
  const source = custom && failed !== custom ? custom : automaticProductPhoto(product);
  const name = product?.name || product?.product_name || "Product";
  const representative = isRepresentativePhoto(source);
  return <div className={`product-photo ${representative ? "automatic-photo" : "custom-photo"} ${className}`}>
    {source && source !== failed ? <img src={source} alt={representative ? `Representative ${name} photo; actual packaging may differ` : `${name} product photo`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(source)} /> : <span className="product-photo-empty">{name}<small>Add a product photo</small></span>}
    {representative && source !== failed && <small className="product-photo-caption">Representative photo</small>}
  </div>;
}
