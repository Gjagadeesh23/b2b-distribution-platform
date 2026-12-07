import { useState } from "react";
import { automaticProductPhoto, prepareProductPhoto } from "../utils/productPhotos";
import "./ProductPhoto.css";
export default function ProductPhoto({ product, className = "" }) {
  const [failed, setFailed] = useState(null);
  const custom = product?.image_url;
  const source = custom && failed !== custom ? custom : automaticProductPhoto(product);
  const name = product?.name || product?.product_name || "Product";
  return <div className={`product-photo ${custom && source === custom ? "custom-photo" : "automatic-photo"} ${className}`}>
    {source && source !== failed ? <img src={source} alt={source === custom ? `${name} product photo` : `Representative ${name} photo; actual packaging may differ`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(source)} /> : <span className="product-photo-empty">{name}<small>Add a product photo</small></span>}
    {source && source !== custom && source !== failed && <small className="product-photo-caption">Representative photo</small>}
  </div>;
}
export function ProductPhotoPicker({ product, value, onChange, disabled, onBusy }) {
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const upload=async event=>{
    const input=event.target,file=input.files?.[0];if(!file)return;
    setBusy(true);onBusy?.(true);setError("");
    try{onChange(await prepareProductPhoto(file));}catch(err){setError(err.message);}finally{setBusy(false);onBusy?.(false);input.value="";}
  };
  return <div className="product-photo-picker"><ProductPhoto product={{...product,image_url:value}}/><div><strong>Product photo</strong><p>We select a representative image from the product name. Upload your photo for the exact brand and packaging.</p><label className="product-upload-button">{busy?"Preparing photo…":"Upload photo"}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={disabled||busy}/></label>{value&&<button type="button" className="product-photo-reset" disabled={disabled||busy} onClick={()=>{onChange("");setError("");}}>Use automatic image</button>}<small>JPEG, PNG or WebP · up to 10 MB · optimized automatically</small>{error&&<p className="product-photo-error" role="alert">{error}</p>}</div></div>;
}
