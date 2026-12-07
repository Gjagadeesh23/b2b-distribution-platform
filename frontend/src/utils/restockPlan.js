export function restockAdvice(item) {
  const available=Math.max(Number(item.available_quantity)||0,0),incoming=Math.max(Number(item.in_transit_quantity)||0,0),target=Math.max(Number(item.target_stock_level)||0,0),minimum=Math.max(Number(item.low_stock_threshold)||0,0);
  const quantity=target>0?Number(Math.max(target-available-incoming,0).toFixed(3)):null;
  const kind=target===0?(available<=minimum?'set-target':'healthy'):quantity>0?(available===0?'urgent':available<=minimum?'low':'planned'):incoming>0&&available<target?'incoming':'healthy';
  const labels={'set-target':'Set a target',urgent:'Out of stock',low:'Low stock',planned:'Below target',incoming:'Already incoming',healthy:'Stock covered'};
  const priorities={urgent:0,low:1,'set-target':2,planned:3,incoming:4,healthy:5};
  return {item,available,incoming,target,minimum,quantity,kind,label:labels[kind],priority:priorities[kind]};
}
export function buildRestockPlan(items) {
  return items.map(restockAdvice).filter(row=>row.kind!=='healthy').sort((a,b)=>a.priority-b.priority||String(a.item.product_name).localeCompare(String(b.item.product_name)));
}
export function restockCsv(plan) {
  const cell=value=>'"'+String(value??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const rows=[['Product','Unit','Priority','Available','Incoming','Target','Suggested to buy'],...plan.map(row=>[row.item.product_name,row.item.unit,row.label,row.available,row.incoming,row.target,row.quantity??'Set target first'])];
  return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
