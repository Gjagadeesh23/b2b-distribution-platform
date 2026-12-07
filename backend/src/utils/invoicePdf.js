const PDFDocument = require('pdfkit');
const amount = value => Number(value || 0).toLocaleString('en-IN', {minimumFractionDigits:2,maximumFractionDigits:2});
function renderInvoice(invoice, items, output) {
  const doc=new PDFDocument({size:'A4',margin:40,bufferPages:true});doc.pipe(output);
  const width=515, ink='#182b50', muted='#62718b', purple='#5143dc';
  const text=(value,x,y,w,size=10,bold=false,align='left')=>{doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(ink).text(String(value ?? ''),x,y,{width:w,align});};
  doc.rect(0,0,595,9).fill(purple);
  text('SupplyLane',40,35,250,19,true);text('TAX INVOICE',330,36,225,20,true,'right');
  text('Wholesale essentials. Simply supplied.',40,61,280,9);
  let y=98;
  text(invoice.dealer_business_name,40,y,280,14,true);
  y=doc.y+7;text('GSTIN: '+(invoice.dealer_gst_number||'Not provided'),40,y,280,9);
  y=doc.y+21;
  doc.roundedRect(40,y,515,66,7).fill('#f1f2ff');
  text('INVOICE NUMBER',52,y+12,290,8,true);text(invoice.invoice_number,52,y+27,290,10,true);
  text('ISSUED',365,y+12,175,8,true);text(invoice.issued_at?new Date(invoice.issued_at).toLocaleDateString('en-IN'):'Not recorded',365,y+27,175,10);
  y+=85;text('BILL TO',40,y,245,8,true);text('ORDER NUMBER',320,y,235,8,true);
  y+=16;text(invoice.shop_name,40,y,245,12,true);const buyerEnd=doc.y;
  text(invoice.order_number||invoice.order_id,320,y,235,10);y=Math.max(buyerEnd,doc.y)+6;
  text('GSTIN: '+(invoice.shop_gst_number||'Not provided'),40,y,285,9);y=doc.y+26;
  const headers=()=>{doc.rect(40,y,515,25).fill('#f0f2f8');[['PRODUCT',48,191,'left'],['QTY',243,43,'right'],['RATE',292,68,'right'],['GST',366,43,'right'],['TAX',415,61,'right'],['TOTAL',482,65,'right']].forEach(([t,x,w,a])=>text(t,x,y+8,w,8,true,a));y+=25;};
  const page=()=>{doc.addPage();text('TAX INVOICE / '+invoice.invoice_number,40,35,515,10,true);y=65;headers();};headers();
  for(const item of items){
    const product=[item.product_name,item.brand, item.pack_size ? Number(item.pack_size)+' '+(item.unit||'') : item.unit].filter(Boolean).join('\n');
    doc.font('Helvetica').fontSize(9);const height=Math.max(47,doc.heightOfString(product,{width:185})+19);
    if(y+height>710)page();
    text(product,48,y+10,185,9);
    text(Number(item.quantity),243,y+10,43,9,false,'right');text(amount(item.unit_price),292,y+10,68,9,false,'right');text(Number(item.gst_rate||0)+'%',366,y+10,43,9,false,'right');text(amount(item.tax_amount),415,y+10,61,9,false,'right');text(amount(item.line_total),482,y+10,65,9,true,'right');
    y+=height;doc.moveTo(40,y).lineTo(555,y).strokeColor('#e1e6f0').stroke();
  }
  if(y+225>740){doc.addPage();y=50;}else y+=22;
  text('All amounts in INR',40,y,240,9);
  const rows=[['Subtotal',invoice.subtotal],['Discount',invoice.discount_amount],['Taxable amount',invoice.taxable_amount],['CGST',invoice.cgst_amount],['SGST',invoice.sgst_amount],['IGST',invoice.igst_amount]];
  for(const [label,value] of rows){text(label,320,y,120,10);text(amount(value),445,y,110,10,false,'right');y+=23;}
  doc.roundedRect(310,y,245,36,5).fill(purple);doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff').text('TOTAL INR',322,y+12,{width:100});doc.text(amount(invoice.total_amount),420,y+12,{width:123,align:'right'});
  const range=doc.bufferedPageRange();for(let i=range.start;i<range.start+range.count;i++){doc.switchToPage(i);doc.moveTo(40,780).lineTo(555,780).strokeColor('#e1e6f0').stroke();text('Computer-generated invoice | SupplyLane',40,790,370,8);text('Page '+(i+1)+' of '+range.count,445,790,110,8,false,'right');}
  doc.end();return doc;
}
module.exports={renderInvoice};
