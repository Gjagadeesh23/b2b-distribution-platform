import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import ProductPhoto from "../components/ProductPhoto";
import "./Inventory.css";
import { buildRestockPlan, restockCsv } from "../utils/restockPlan";
const amount = value => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const money = value => Number(value || 0).toLocaleString("en-IN", { style:"currency", currency:"INR" });
const isQuantity = value => String(value).trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 999999999 && Math.abs(Number(value)*1000-Math.round(Number(value)*1000))<.00001;
export default function Inventory() {
  const [inventory,setInventory]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[success,setSuccess]=useState("");
  const [search,setSearch]=useState(""),[filter,setFilter]=useState("");
  const [thresholds,setThresholds]=useState({}),[targets,setTargets]=useState({}),[saving,setSaving]=useState(null);
  const [selected,setSelected]=useState(null),[quantity,setQuantity]=useState(""),[adding,setAdding]=useState(false),[stockError,setStockError]=useState("");
  const [receiptId,setReceiptId]=useState("");
  const [supplier,setSupplier]=useState(""),[reference,setReference]=useState(""),[receiptNotes,setReceiptNotes]=useState("");
  const [showHistory,setShowHistory]=useState(false),[receipts,setReceipts]=useState([]),[historyLoading,setHistoryLoading]=useState(false),[historyError,setHistoryError]=useState("");
  const dialog=useRef(null);
  useEffect(()=>{if(showHistory)document.getElementById("inventory-receipt-history")?.scrollIntoView({behavior:"smooth",block:"start"});},[showHistory]);
  const loadHistory=async()=>{
    setShowHistory(true);setHistoryLoading(true);setHistoryError("");
    try{const response=await api.get('/inventory/receipts');setReceipts(response.data.receipts||[]);}
    catch(err){setHistoryError(err.response?.data?.message||"Unable to load stock receipt history.");}finally{setHistoryLoading(false);}
  };
  const reviewStock=id=>{const element=document.getElementById('stock-item-'+id);const settings=element?.querySelector('details');if(settings)settings.open=true;element?.scrollIntoView({behavior:'smooth',block:'center'});element?.querySelector('details input')?.focus({preventScroll:true});};
  const downloadPlan=()=>{
    const blob=new Blob([restockCsv(buildRestockPlan(inventory))],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='restock-list.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{const response=await api.get("/inventory/me");setInventory(response.data.inventory||[]);}
    catch(err){setError(err.response?.data?.message||"Unable to load inventory. Please try again.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  useEffect(()=>{if(selected)dialog.current?.showModal();},[selected]);
  const save=async(item,type)=>{
    const id=item.dealer_product_id,raw=type==='threshold'?thresholds[id]:targets[id];
    if(!isQuantity(raw)){setError("Enter a non-negative quantity with at most three decimal places.");return;}
    setSaving(`${id}:${type}`);setError("");setSuccess("");
    try{
      const response=type==='threshold'?await api.patch(`/inventory/threshold/${id}`,{threshold:Number(raw)}):await api.put('/inventory/target-stock',{dealerProductId:id,targetStockLevel:Number(raw)});
      setSuccess(response.data.message);
      if(type==='threshold')setThresholds(previous=>{const next={...previous};delete next[id];return next;});else setTargets(previous=>{const next={...previous};delete next[id];return next;});
      await load();
    }catch(err){setError(err.response?.data?.message||"Unable to save stock settings.");}finally{setSaving(null);}
  };
  const openStock=(item,recommended)=>{setSelected(item);setQuantity(recommended?String(recommended):"");setStockError("");setReceiptId(crypto.randomUUID());setSupplier("");setReference("");setReceiptNotes("");};
  const addStock=async event=>{
    event.preventDefault();if(adding)return;
    if(!isQuantity(quantity)||Number(quantity)<=0){setStockError("Enter a positive quantity with at most three decimal places.");return;}
    setAdding(true);setStockError("");
    try{const response=await api.post('/inventory/add-stock',{dealerProductId:selected.dealer_product_id,quantity:Number(quantity),receipt_id:receiptId,supplier_name:supplier.trim(),receipt_reference:reference.trim(),notes:receiptNotes.trim()});dialog.current.close();setSelected(null);setQuantity("");setSuccess(response.data.message);await load();if(showHistory)await loadHistory();}
    catch(err){setStockError(err.response?.data?.message||"Unable to add stock.");}finally{setAdding(false);}
  };
  const summary=[['Total products',inventory.length],['Products available',inventory.filter(item=>Number(item.available_quantity)>0).length],['Out of stock',inventory.filter(item=>Number(item.available_quantity)<=0).length],['Low stock',inventory.filter(item=>item.stock_status==='LOW STOCK').length],['Available selling units',inventory.reduce((total,item)=>total+Number(item.available_quantity||0),0)]];
  const plan=buildRestockPlan(inventory);
  const visible=inventory.filter(item=>(!filter||item.stock_status===filter)&&`${item.product_name} ${item.brand||''}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="page inventory-workspace">
    <header className="inventory-heading"><div><p className="commerce-kicker">DISTRIBUTOR STOCKROOM</p><h1>Inventory management</h1><p>Track available stock, incoming units, and replenishment levels.</p></div><div><button className="commerce-secondary" onClick={load} disabled={loading||!!saving||adding}>{loading?"Refreshing…":"↻ Refresh"}</button><Link className="commerce-secondary" to="/dealer-dashboard">Back to overview</Link></div></header>
    <section className="inventory-restock-plan"><div className="inventory-plan-heading"><div><p className="commerce-kicker">YOUR NEXT STOCK ACTIONS</p><h2>Restock planner</h2><p>Priorities use saved targets and deduct stock already incoming. This list does not place supplier orders.</p></div><div><button className="commerce-secondary" disabled={!plan.length} onClick={downloadPlan}>Download list</button><button className="commerce-secondary" onClick={loadHistory}>Receipt history</button></div></div>
      {!plan.length?<p className="inventory-plan-empty">No replenishment actions at the moment. Set alert levels and targets in each product's stock settings.</p>:<div className="inventory-plan-scroll"><table><thead><tr><th>Product</th><th>Priority</th><th>Available</th><th>Incoming</th><th>Suggested to buy</th><th>Next step</th></tr></thead><tbody>{plan.map(row=><tr key={row.item.dealer_product_id}><td><strong>{row.item.product_name}</strong><small>{row.item.unit}</small></td><td><span className={`inventory-plan-priority ${row.kind}`}>{row.label}</span></td><td>{amount(row.available)}</td><td>{amount(row.incoming)}</td><td>{row.quantity==null?'Set target first':row.kind==='incoming'?'Covered by incoming stock':amount(row.quantity)+' '+row.item.unit}</td><td>{row.kind==='incoming'?<Link className="inventory-plan-button" to="/distributor-restock-requests">Track incoming ?</Link>:<button className="inventory-plan-button" onClick={()=>{setSearch("");setFilter("");requestAnimationFrame(()=>reviewStock(row.item.dealer_product_id));}}>Review settings ?</button>}</td></tr>)}</tbody></table></div>}
    </section>
    {showHistory&&<section id="inventory-receipt-history" className="inventory-receipt-history"><div className="inventory-plan-heading"><div><h2>Stock receipt history</h2><p>Your latest 100 manually recorded deliveries. Opening stock and restock-request receipts are tracked separately.</p></div><button className="commerce-secondary" onClick={()=>setShowHistory(false)}>Close history</button></div>{historyLoading?<p role="status">Loading receipt history?</p>:historyError?<p className="commerce-error" role="alert">{historyError}<button onClick={loadHistory}>Retry</button></p>:!receipts.length?<p>No recorded deliveries yet.</p>:<div className="inventory-plan-scroll"><table><thead><tr><th>Received</th><th>Product</th><th>Quantity</th><th>Supplier</th><th>Delivery reference</th></tr></thead><tbody>{receipts.map(receipt=><tr key={receipt.id}><td>{new Date(receipt.received_at).toLocaleString('en-IN')}</td><td>{receipt.product_name}</td><td>{amount(receipt.quantity)} {receipt.unit}</td><td>{receipt.supplier_name||'?'}</td><td>{receipt.receipt_reference||'?'}{receipt.notes&&<small>{receipt.notes}</small>}</td></tr>)}</tbody></table></div>}</section>}
    <section className="inventory-summary" aria-label="Inventory totals">{summary.map(([label,value])=><article key={label}><small>{label}</small><strong>{amount(value)}</strong></article>)}</section>
    <div className="inventory-toolbar"><label><span className="sr-only">Search inventory</span><input type="search" placeholder="Search by product or brand…" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/></label><label><span className="sr-only">Stock status</span><select value={filter} onChange={event=>setFilter(event.target.value)}><option value="">All stock levels</option><option>IN STOCK</option><option>LOW STOCK</option><option>OUT OF STOCK</option></select></label><span>{visible.length} products</span>{(search||filter)&&<button onClick={()=>{setSearch("");setFilter("");}}>Clear filters</button>}</div>
    {error&&<div className="commerce-error" role="alert">{error}<button onClick={load}>Retry</button></div>}{success&&<div className="inventory-success" role="status">{success}<button aria-label="Dismiss notification" onClick={()=>setSuccess("")}>×</button></div>}
    {!loading&&inventory.some(item=>item.stock_status!=='IN STOCK')&&<div className="inventory-alert"><span><strong>{inventory.filter(item=>item.stock_status!=='IN STOCK').length} products need a stock check</strong><small>Use Add stock only for goods already received. Incoming stock is tracked separately.</small></span><button onClick={()=>{setSearch("");setFilter('OUT OF STOCK');}}>Show out-of-stock products →</button></div>}
    {loading&&!inventory.length?<div className="inventory-empty" role="status">Loading your inventory…</div>:!error&&!visible.length?<div className="inventory-empty"><h2>{inventory.length?'No matching products':'Your stockroom is empty'}</h2><p>{inventory.length?'Try another name or clear the stock filter.':'Add a product to your catalog to start tracking inventory.'}</p><Link className="commerce-primary" to="/dealer-products">Manage products →</Link></div>:<div className="inventory-cards">{visible.map(item=>{
      const id=item.dealer_product_id,available=Number(item.available_quantity||0),incoming=Number(item.in_transit_quantity||0);
      const target=targets[id]??item.target_stock_level??0,threshold=thresholds[id]??item.low_stock_threshold??10;
      const recommended=isQuantity(target)?Math.max(Number(target)-available-incoming,0):0;
      const targetChanged=targets[id]!==undefined&&Number(targets[id])!==Number(item.target_stock_level??0);
      const thresholdChanged=thresholds[id]!==undefined&&Number(thresholds[id])!==Number(item.low_stock_threshold??10);
      return <article className="inventory-item" id={"stock-item-"+id} key={id}>
        <div className="inventory-item-heading"><ProductPhoto product={item}/><div><span className={`inventory-state ${available<=0?'empty':item.stock_status==='LOW STOCK'?'low':'ready'}`}>{item.stock_status}</span><h2>{item.product_name}</h2><p>{item.brand||'Brand not specified'}</p><small>{money(item.selling_price)} / {item.unit}</small></div></div>
        <dl className="inventory-stock-grid"><div><dt>Physical</dt><dd>{amount(item.physical_quantity)}</dd></div><div><dt>Reserved</dt><dd>{amount(item.reserved_quantity)}</dd></div><div><dt>Incoming</dt><dd>{amount(incoming)}</dd></div><div className="inventory-available"><dt>Available</dt><dd>{amount(available)}</dd></div><div className="inventory-outbound"><dt>Outbound to shops awaiting receipt</dt><dd>{amount(item.outbound_quantity || 0)}</dd></div></dl>
        <p className="inventory-unit-note">Quantities are in selling units ({item.unit}). Available = physical − reserved.</p>
        <details className="inventory-settings"><summary>Stock settings & replenishment<span aria-hidden="true">⌄</span></summary><div className="inventory-settings-body">
          <label htmlFor={`minimum-${id}`}>Minimum stock alert level</label><div className="inventory-input-row"><input id={`minimum-${id}`} type="number" min="0" max="999999999" step="0.001" value={threshold} disabled={!!saving} onChange={event=>setThresholds(previous=>({...previous,[id]:event.target.value}))}/><button disabled={!!saving||!thresholdChanged||!isQuantity(threshold)} onClick={()=>save(item,'threshold')}>{saving===`${id}:threshold`?'Saving…':'Save level'}</button></div>
          <label htmlFor={`target-${id}`}>Target stock level</label><div className="inventory-input-row"><input id={`target-${id}`} type="number" min="0" max="999999999" step="0.001" value={target} disabled={!!saving} onChange={event=>setTargets(previous=>({...previous,[id]:event.target.value}))}/><button disabled={!!saving||!targetChanged||!isQuantity(target)} onClick={()=>save(item,'target')}>{saving===`${id}:target`?'Saving…':'Save target'}</button></div><small>Save buttons become available when you change a value. A target of 0 turns off recommendations.</small>
          <div className="inventory-recommendation"><span>Suggested replenishment<strong>{amount(recommended)} {item.unit}</strong></span><button disabled={recommended<=0||adding} onClick={()=>openStock(item,recommended)}>Record received stock</button></div><p>Target − available − incoming stock. Only record this quantity after receiving it.</p>
        </div></details>
        <div className="inventory-item-footer"><small>{item.updated_at?`Updated ${new Date(item.updated_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}`:'No stock update yet'}</small><button className="commerce-primary" disabled={adding||!!saving} onClick={()=>openStock(item)}>+ Add stock</button></div>
      </article>;
    })}</div>}
    <dialog className="commerce-dialog" ref={dialog} aria-labelledby="stock-dialog-title" onCancel={event=>{if(adding)event.preventDefault();else setSelected(null);}} onClose={()=>setSelected(null)}><form onSubmit={addStock}><p className="commerce-kicker">RECORD STOCK RECEIVED</p><h2 id="stock-dialog-title">Add stock</h2><p>{selected?.product_name}</p><p>Enter goods already received at your warehouse. This increases physical stock and preserves existing reservations.</p><label htmlFor="received-stock">Quantity received ({selected?.unit})</label><input id="received-stock" type="number" min="0.001" max="999999999" step="0.001" value={quantity} onChange={event=>setQuantity(event.target.value)} required disabled={adding}/><label htmlFor="stock-supplier">Supplier (optional)</label><input id="stock-supplier" value={supplier} maxLength={200} onChange={event=>setSupplier(event.target.value)} disabled={adding} placeholder="Supplier name"/><label htmlFor="stock-reference">Delivery receipt reference (optional)</label><input id="stock-reference" value={reference} maxLength={100} onChange={event=>setReference(event.target.value)} disabled={adding} placeholder="Unique reference for this product receipt"/><small className="inventory-receipt-hint">A reference helps prevent entering the same product delivery twice.</small><label htmlFor="stock-notes">Notes (optional)</label><textarea id="stock-notes" value={receiptNotes} maxLength={1000} rows={2} onChange={event=>setReceiptNotes(event.target.value)} disabled={adding}/>{Number(selected?.in_transit_quantity)>0&&<p className="inventory-incoming-warning">This product already has incoming stock. If this delivery belongs to an approved restock request, confirm receipt in <Link to="/distributor-restock-requests">Restock requests</Link> instead. Use this form only for a separate delivery.</p>}{stockError&&<p className="commerce-error" role="alert">{stockError}</p>}<div className="dialog-actions"><button type="button" disabled={adding} onClick={()=>dialog.current.close()}>Cancel</button><button className="commerce-primary" disabled={adding}>{adding?'Adding…':'Confirm received stock'}</button></div></form></dialog>
  </div>;
}
