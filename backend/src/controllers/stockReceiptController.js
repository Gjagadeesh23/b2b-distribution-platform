const pool = require('../config/db');
const { randomUUID } = require('node:crypto');
const { isValidUUID } = require('../utils/validation');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const clean=(value,label,max)=>{if(value==null)return '';if(typeof value!=='string'||value.length>max)fail(400,`${label} must be at most ${max} characters`);return value.trim();};
const recordStockReceipt=async(req,res)=>{
 let client,started=false;
 try{
  if(!req.user?.userId)fail(401,'Authentication required');
  if(req.user.role!=='DEALER')fail(403,'Only dealers can record received stock');
  const body=req.body||{},id=body.receipt_id??randomUUID(),productId=body.dealerProductId;
  if(!isValidUUID(id)||!isValidUUID(productId))fail(400,'Invalid receipt or product ID');
  const quantity=Number(body.quantity);
  if(!['string','number'].includes(typeof body.quantity)||String(body.quantity).trim()===''||!Number.isFinite(quantity)||quantity<=0||quantity>999999999||Math.abs(quantity*1000-Math.round(quantity*1000))>.00001)fail(400,'Enter a positive quantity with at most three decimal places');
  const supplier=clean(body.supplier_name,'Supplier name',200),reference=clean(body.receipt_reference,'Delivery reference',100),notes=clean(body.notes,'Notes',1000);
  client=await pool.connect();await client.query('BEGIN');started=true;
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['stock-receipt:'+id]);
  const owned=await client.query("SELECT dp.id FROM dealer_products dp JOIN dealers d ON d.id=dp.dealer_id WHERE dp.id=$1 AND d.owner_user_id=$2 AND dp.status='ACTIVE' AND d.verification_status='VERIFIED' FOR UPDATE OF dp",[productId,req.user.userId]);
  if(!owned.rows.length)fail(404,'Product not found in your active dealer catalog');
  const existing=await client.query('SELECT * FROM inventory_receipts WHERE id=$1',[id]);
  if(existing.rows.length){
   const row=existing.rows[0];
   if(row.dealer_product_id!==productId||Number(row.quantity)!==quantity||row.supplier_name!==supplier||row.receipt_reference!==reference||row.notes!==notes)fail(409,'This receipt was already recorded with different details. Check receipt history.');
   const stock=await client.query('SELECT *,GREATEST(physical_quantity-reserved_quantity,0) AS available_quantity FROM inventory WHERE dealer_product_id=$1',[productId]);
   await client.query('COMMIT');started=false;return res.json({message:'This receipt was already recorded. Stock has not been added again.',duplicate:true,receipt:row,inventory:stock.rows[0]});
  }
  if(reference){const duplicate=await client.query('SELECT id FROM inventory_receipts WHERE dealer_product_id=$1 AND lower(supplier_name)=lower($2) AND lower(receipt_reference)=lower($3)',[productId,supplier,reference]);if(duplicate.rows.length)fail(409,'This delivery reference is already recorded for this product and supplier. Check receipt history before adding stock again.');}
  const receipt=(await client.query('INSERT INTO inventory_receipts (id,dealer_product_id,quantity,supplier_name,receipt_reference,notes,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,productId,quantity,supplier,reference,notes,req.user.userId])).rows[0];
  const stock=(await client.query(`INSERT INTO inventory (dealer_product_id,physical_quantity) VALUES ($1,$2)
    ON CONFLICT(dealer_product_id) DO UPDATE SET physical_quantity=inventory.physical_quantity+EXCLUDED.physical_quantity,updated_at=NOW()
    RETURNING *,GREATEST(physical_quantity-reserved_quantity,0) AS available_quantity`,[productId,quantity])).rows[0];
  await client.query(`INSERT INTO inventory_transactions (dealer_product_id,transaction_type,quantity,reference_type,reference_id,previous_quantity,new_quantity,created_by) VALUES ($1,'STOCK_IN',$2,'MANUAL_RECEIPT',$3,$4,$5,$6)`,[productId,quantity,id,Number(stock.physical_quantity)-quantity,stock.physical_quantity,req.user.userId]);
  await client.query('COMMIT');started=false;
  return res.json({message:'Delivery recorded and physical stock updated',receipt,inventory:stock});
 }catch(error){if(started)try{await client.query('ROLLBACK');}catch(rollback){console.error('Receipt rollback failed:',rollback);}if(!error.status)console.error('Stock receipt failed:',error);return res.status(error.status||500).json({message:error.status?error.message:'Unable to record this receipt. Try again using the same receipt details.'});}
 finally{client?.release();}
};
const getStockReceipts=async(req,res)=>{
 try{
  if(!req.user?.userId)return res.status(401).json({message:'Authentication required'});
  if(req.user.role!=='DEALER')return res.status(403).json({message:'Dealer access required'});
  const productId=req.query?.dealerProductId||null;
  if(productId&&!isValidUUID(productId))return res.status(400).json({message:'Invalid product ID'});
  const result=await pool.query(`SELECT r.*,p.name AS product_name,p.unit FROM inventory_receipts r
   JOIN dealer_products dp ON dp.id=r.dealer_product_id JOIN dealers d ON d.id=dp.dealer_id JOIN products p ON p.id=dp.product_id
   WHERE d.owner_user_id=$1 AND ($2::uuid IS NULL OR dp.id=$2) ORDER BY r.received_at DESC,r.id DESC LIMIT 100`,[req.user.userId,productId]);
  return res.json({receipts:result.rows,limit:100});
 }catch(error){console.error('Stock receipt history failed:',error);return res.status(500).json({message:'Unable to load receipt history'});}
};
module.exports={recordStockReceipt,getStockReceipts};
