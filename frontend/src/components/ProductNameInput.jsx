import { useMemo, useState } from "react";
import { findProductNameSuggestions } from "../utils/productNameSuggestions";
import ProductPhoto from "./ProductPhoto";

export default function ProductNameInput({ value, onChange, onSelect, products, dealerProducts, disabled }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => {
    const matches = findProductNameSuggestions(value, products, dealerProducts);
    return value.trim() ? [...matches, { name: value.trim(), source: "custom" }] : [];
  }, [value, products, dealerProducts]);
  const expanded = open && suggestions.length > 0;

  function choose(item) {
    onSelect(item);
    setOpen(false);
    setActive(-1);
  }

  function handleKey(event) {
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if (suggestions.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
      setActive(index => event.key === "ArrowDown"
        ? Math.min(index + 1, suggestions.length - 1)
        : index <= 0 ? suggestions.length - 1 : index - 1);
    } else if (event.key === "Enter" && expanded && suggestions[active]) {
      event.preventDefault();
      choose(suggestions[active]);
    }
  }

  return (
    <div className="product-name-typeahead" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        setOpen(false);
        setActive(-1);
      }
    }}>
      <label htmlFor="new-product-name">Product name *</label>
      <input id="new-product-name" name="name" value={value} onChange={event => {
        onChange(event);
        setOpen(true);
        setActive(-1);
      }} onFocus={() => setOpen(true)} required maxLength={255} placeholder="Type a product name…"
        disabled={disabled} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-describedby="product-name-hint"
        aria-controls={expanded ? "product-name-suggestions" : undefined}
        aria-activedescendant={expanded && suggestions[active] ? `product-suggestion-${active}` : undefined}
        autoComplete="off" onKeyDown={handleKey} />
      {expanded && (
        <ul id="product-name-suggestions" role="listbox" aria-label="Suggested products">
          {suggestions.map((item, index) => (
            <li id={`product-suggestion-${index}`} role="option" aria-selected={active === index}
              key={`${item.source}:${item.id || item.name}`} onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActive(index)} onClick={() => choose(item)}>
              {item.source !== "custom" && <ProductPhoto product={item} />}
              <span>
                <strong>{item.source === "custom" ? `Use “${item.name}”` : item.name}</strong>
                <small>{item.source === "catalog" ? [item.alreadyListed ? "Already in your catalog" : "Existing catalog product", item.brand].filter(Boolean).join(" · ")
                  : item.source === "suggestion" ? `${item.category_name} · ${item.unit}` : "Enter your own product details"}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <small id="product-name-hint" className="product-name-hint">Pick a suggestion or keep your own name.</small>
    </div>
  );
}
