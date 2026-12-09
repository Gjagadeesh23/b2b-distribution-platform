const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const pool=require('../src/config/db');
const cart=require('../src/controllers/cartController');
const orders=require('../src/controllers/orderController');
const delivery=require('../src/controllers/deliveryController');
const receiptWorkflow=require('../src/controllers/receiptWorkflowController');
const payments=require('../src/controllers/paymentController');
const invoices=require('../src/controllers/invoiceController');
const auth=require('../src/controllers/authController');
const bcrypt=require('bcrypt');

test('PostgreSQL shopping, payment and delivery workflow in temporary tables',{skip:process.env.RUN_DB_TESTS!=='1'},async t=>{
 const client=await pool.connect();const originalQuery=pool.query;const originalConnect=pool.connect;
 try{
  const tables=await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
  for(const {table_name:name}of tables.rows){assert.match(name,/^[a-z_]+$/);await client.query(`CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL)`);}
  pool.query=(...args)=>client.query(...args);pool.connect=async()=>({query:(...args)=>client.query(...args),release(){}});
  const ids=Object.fromEntries(['shopUser','dealerUser','helperUser','shop','dealer','relationship','product','dealerProduct','helper','category'].map(key=>[key,randomUUID()]));
  const seed=async(table,data)=>{const keys=Object.keys(data);return client.query(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,Object.values(data));};
  const hash=await bcrypt.hash('Audit-password-123',4);
  for(const [role,key,phone]of [['SHOPKEEPER','shopUser','9000000001'],['DEALER','dealerUser','9000000002'],['DELIVERY_HELPER','helperUser','9000000003']])await seed('users',{id:ids[key],phone,password_hash:hash,role});
  const address={address_line1:'Synthetic fixture',city:'Test',state:'Test',pincode:'000000'};
  await seed('shops',{id:ids.shop,owner_user_id:ids.shopUser,shop_name:'Audit shop',phone:'9000000001',...address});
  await seed('dealers',{id:ids.dealer,owner_user_id:ids.dealerUser,business_name:'Audit distributor',business_phone:'9000000002',verification_status:'VERIFIED',...address});
  await seed('dealer_shopkeepers',{id:ids.relationship,dealer_id:ids.dealer,shop_id:ids.shop,credit_limit:5000});
  await seed('credit_accounts',{dealer_shopkeeper_id:ids.relationship});
  await seed('categories',{id:ids.category,name:'Audit category'});
  await seed('products',{id:ids.product,category_id:ids.category,name:'Audit product',unit:'kg',gst_rate:5});
  await seed('dealer_products',{id:ids.dealerProduct,dealer_id:ids.dealer,product_id:ids.product,selling_price:100});
  await seed('inventory',{dealer_product_id:ids.dealerProduct,physical_quantity:20});
  await seed('delivery_helpers',{id:ids.helper,user_id:ids.helperUser,dealer_id:ids.dealer,name:'Audit helper',phone:'9000000003'});
  const call=async(fn,role='SHOPKEEPER',body={},params={},query={})=>{
   const userId=role==='SHOPKEEPER'?ids.shopUser:role==='DEALER'?ids.dealerUser:ids.helperUser;
   const req={user:{userId,role},dealer:{id:ids.dealer},body,params,query,deliveryHelperId:ids.helper};
   const res={code:200,status(code){this.code=code;return this},json(body){this.body=body;return this}};
   await fn(req,res);return res;
  };
  const ok=(response,codes=[200,201])=>assert.ok(codes.includes(response.code),`Unexpected ${response.code}: ${JSON.stringify(response.body)}`);
  let orderId,deliveryId;
  await t.test('password login succeeds and invalid credentials are rejected',async()=>{
   ok(await call(auth.login,'SHOPKEEPER',{identifier:'9000000001',password:'Audit-password-123'}));
   assert.equal((await call(auth.login,'SHOPKEEPER',{identifier:'9000000001',password:'wrong'})).code,401);
  });
  await t.test('cart add, quantity update, totals, and overstock protection',async()=>{
   ok(await call(cart.addToCart,'SHOPKEEPER',{dealerProductId:ids.dealerProduct,quantity:2}));
   let result=await call(cart.getCart);ok(result);assert.equal(result.body.items.length,1);assert.equal(Number(result.body.grandTotal),210);
   const item=result.body.items[0];ok(await call(cart.updateCartItem,'SHOPKEEPER',{quantity:3},{cartItemId:item.cartItemId}));
   assert.equal((await call(cart.updateCartItem,'SHOPKEEPER',{quantity:21},{cartItemId:item.cartItemId})).code,400);
  });
  await t.test('checkout creates taxed order, clears cart and reserves inventory',async()=>{
   const result=await call(orders.placeOrder,'SHOPKEEPER',{paymentMethod:'UPI'},{shopId:ids.shop});ok(result);orderId=result.body.orders[0].order.id;
   assert.equal(Number(result.body.orders[0].order.total_amount),315);
   assert.equal(Number((await client.query('SELECT reserved_quantity FROM inventory')).rows[0].reserved_quantity),3);
   assert.equal((await client.query('SELECT * FROM cart_items')).rows.length,0);
  });
  let receiptDispatch, firstReceiptId, lastReceiptId;
  await t.test('dealer dispatch reduces warehouse stock once and notifies the shopkeeper', async () => {
    assert.equal((await call(receiptWorkflow.dispatchOrder,'SHOPKEEPER',{}, {orderId})).code,403);
    assert.equal((await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId})).code,409);
    ok(await call(orders.confirmOrder,'DEALER',{}, {orderId}));
    const dispatched=await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId});ok(dispatched);
    receiptDispatch=dispatched.body.dispatch;
    const retry=await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId});ok(retry);assert.equal(retry.body.duplicate,true);
    const stock=(await client.query('SELECT * FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0];
    assert.equal(Number(stock.physical_quantity),17);assert.equal(Number(stock.reserved_quantity),0);
    assert.equal((await client.query("SELECT id FROM inventory_transactions WHERE transaction_type='DISPATCH' AND reference_id=$1",[receiptDispatch.delivery_id])).rows.length,1);
    assert.equal((await client.query('SELECT id FROM user_notifications WHERE user_id=$1 AND order_id=$2',[ids.shopUser,orderId])).rows.length,1);
    deliveryId=receiptDispatch.delivery_id;
  });
  await t.test('only the owning shopkeeper can confirm received quantities and old helper completion is retired', async () => {
    const item=(await client.query('SELECT id FROM order_items WHERE order_id=$1',[orderId])).rows[0];
    const payload={request_id:randomUUID(),recipient_name:'Audit receiver',confirmed:true,items:[{order_item_id:item.id,quantity:1}]};
    assert.equal((await call(receiptWorkflow.confirmReceipt,'DEALER',payload,{orderId})).code,403);
    const denied={code:200,status(code){this.code=code;return this},json(body){this.body=body;return this}};
    await receiptWorkflow.confirmReceipt({user:{userId:randomUUID(),role:'SHOPKEEPER'},params:{orderId},body:payload},denied);
    assert.equal(denied.code,404);
    assert.equal((await call(delivery.verifyDeliveryOTP,'DELIVERY_HELPER',{otp:'123456'},{deliveryId})).code,410);
    assert.equal((await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',{...payload,confirmed:false},{orderId})).code,400);
    assert.equal((await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',{...payload,items:[{order_item_id:item.id,quantity:4}]},{orderId})).code,409);
    firstReceiptId=payload.request_id;
    ok(await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId}));
    const retry=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId});ok(retry);assert.equal(retry.body.duplicate,true);
    assert.equal((await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',{...payload,recipient_name:'Changed details'},{orderId})).code,409);
    const report=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId});ok(report);
    assert.equal(Number(report.body.items[0].received_quantity),1);
    assert.equal((await client.query('SELECT status FROM orders WHERE id=$1',[orderId])).rows[0].status,'OUT_FOR_DELIVERY');
    const bills=await call(require('../src/controllers/billsController').getMyBills);ok(bills);
    assert.equal(Number(bills.body.bills.find(bill=>bill.id===orderId).amount_due),0);
  });
  await t.test('delivery issues preserve partial receipt, need shopkeeper resolution, and keep an audit history', async () => {
    const issue=await call(receiptWorkflow.reportIssue,'SHOPKEEPER',{kind:'MISSING',description:'Two units missing from this delivery.'},{orderId});ok(issue);
    const duplicate=await call(receiptWorkflow.reportIssue,'SHOPKEEPER',{kind:'MISSING',description:'Two units missing from this delivery.'},{orderId});ok(duplicate);assert.equal(duplicate.body.duplicate,true);
    ok(await call(receiptWorkflow.updateIssue,'DEALER',{response:'Remaining units are being brought to the shop.'},{orderId,issueId:issue.body.issue.id}));
    const item=(await client.query('SELECT id FROM order_items WHERE order_id=$1',[orderId])).rows[0];
    const partial=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',{request_id:randomUUID(),recipient_name:'Audit receiver',confirmed:true,items:[{order_item_id:item.id,quantity:2}]},{orderId});ok(partial);assert.equal(partial.body.complete,false);
    assert.equal((await client.query('SELECT status FROM orders WHERE id=$1',[orderId])).rows[0].status,'OUT_FOR_DELIVERY');
    ok(await call(receiptWorkflow.updateIssue,'SHOPKEEPER',{resolved:true},{orderId,issueId:issue.body.issue.id}));
    lastReceiptId=randomUUID();
    const payload={request_id:lastReceiptId,recipient_name:'Audit receiver',confirmed:true,items:[{order_item_id:item.id,quantity:0}]};
    const completed=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId});ok(completed);assert.equal(completed.body.complete,true);
    const retry=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId});ok(retry);assert.equal(retry.body.duplicate,true);
    const report=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId});ok(report);
    assert.equal(report.body.dispatch.confirmed_by,ids.shopUser);
    assert.ok(report.body.events.some(event=>event.event_type==='DEALER_RESPONSE'));
    assert.ok(report.body.events.some(event=>event.event_type==='DELIVERY_CONFIRMED'));
    const stock=(await client.query('SELECT * FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0];assert.equal(Number(stock.physical_quantity),17);
    assert.equal((await client.query('SELECT payment_status FROM orders WHERE id=$1',[orderId])).rows[0].payment_status,'PENDING');
    const bills=await call(require('../src/controllers/billsController').getMyBills);ok(bills);assert.equal(Number(bills.body.bills.find(bill=>bill.id===orderId).amount_due),315);
  });
  await t.test('verified distributor confirms external payment and clears the delivered bill once', async () => {
   const payment = { payment_amount: 315, transaction_reference: '100000000042' };
   const confirm = (role, body = payment) => call(payments.confirmExternalOrderPayment, role, body, { orderId });
   assert.equal((await confirm('SHOPKEEPER')).code, 403);
   assert.equal((await confirm('DEALER', { ...payment, transaction_reference: 'DEMO-42' })).code, 400);
   assert.equal((await confirm('DEALER', { ...payment, payment_amount: 300 })).code, 400);
   await client.query("UPDATE dealers SET verification_status='SUSPENDED' WHERE id=$1", [ids.dealer]);
   assert.equal((await confirm('DEALER')).code, 404);
   await client.query("UPDATE dealers SET verification_status='VERIFIED' WHERE id=$1", [ids.dealer]);
   const confirmed = await confirm('DEALER');
   ok(confirmed, [201]);
   assert.equal(confirmed.body.payment.created_by, ids.dealerUser);
   assert.equal((await confirm('DEALER')).code, 409);
   assert.equal(Number((await client.query('SELECT COUNT(*) FROM order_payments WHERE order_id=$1', [orderId])).rows[0].count), 1);
   assert.equal((await client.query('SELECT status FROM orders WHERE id=$1', [orderId])).rows[0].status, 'DELIVERED');
   const report = await call(require('../src/controllers/billsController').getMyBills); ok(report);
   assert.equal(Number(report.body.bills.find(bill => bill.id === orderId).amount_due), 0);
  });
  await t.test('delivered order invoice can be created and retrieved',async()=>{
   const existing=(await client.query('SELECT id FROM invoices WHERE order_id=$1',[orderId])).rows;
   if(!existing.length)ok(await call(invoices.createInvoiceForOrder,'DEALER',{},{orderId}));
   ok(await call(invoices.getInvoiceByOrderId,'SHOPKEEPER',{},{orderId}));
   const firstInvoice=(await client.query('SELECT id FROM invoices WHERE order_id=$1',[orderId])).rows[0];
   const retry=await call(invoices.createInvoiceForOrder,'DEALER',{},{orderId});ok(retry);
   assert.equal(retry.body.invoice.id,firstInvoice.id);
   assert.equal((await client.query('SELECT id FROM invoices WHERE order_id=$1',[orderId])).rows.length,1);
  });
  await t.test('cart item removal clears the selected item',async()=>{
   ok(await call(cart.addToCart,'SHOPKEEPER',{dealerProductId:ids.dealerProduct,quantity:1}));
   const result=await call(cart.getCart);ok(await call(cart.removeCartItem,'SHOPKEEPER',{},{cartItemId:result.body.items[0].cartItemId}));
   assert.equal((await call(cart.getCart)).body.items.length,0);
  });

  await t.test('inventory stock, minimum threshold and target level update',async()=>{
   const inventory=require('../src/controllers/inventoryController');
   ok(await call(inventory.addInventoryStock,'DEALER',{dealerProductId:ids.dealerProduct,quantity:4}));
   ok(await call(inventory.updateLowStockThreshold,'DEALER',{threshold:7},{dealerProductId:ids.dealerProduct}));
   const targetResult=await call(inventory.updateTargetStockLevel,'DEALER',{dealerProductId:ids.dealerProduct,targetStockLevel:40});ok(targetResult);assert.equal(targetResult.body.inventory.stock_status,'IN STOCK');
   const listing=await call(inventory.getDealerInventory,'DEALER');ok(listing);const displayed=listing.body.inventory.find(item=>item.dealer_product_id===ids.dealerProduct);assert.equal(Number(displayed.target_stock_level),40);assert.ok(Object.hasOwn(displayed,'image_url'));
   const row=(await client.query('SELECT * FROM inventory')).rows[0];assert.equal(Number(row.physical_quantity),21);assert.equal(Number(row.low_stock_threshold),7);assert.equal(Number(row.target_stock_level),40);
  });
  await t.test('product price, deactivation and reactivation',async()=>{
   const product=require('../src/controllers/dealerProductController');
   ok(await call(product.updateDealerProduct,'DEALER',{selling_price:110},{dealerProductId:ids.dealerProduct}));
   ok(await call(product.deleteDealerProduct,'DEALER',{},{dealerProductId:ids.dealerProduct}));
   ok(await call(product.updateDealerProduct,'DEALER',{status:'ACTIVE'},{dealerProductId:ids.dealerProduct}));
   assert.equal(Number((await client.query('SELECT selling_price FROM dealer_products')).rows[0].selling_price),110);
  });
  await t.test('pending dealer approval and repeated-decision protection',async()=>{
   const admin=require('../src/controllers/adminController');const dealerId=randomUUID();
   await seed('dealers',{id:dealerId,owner_user_id:randomUUID(),business_name:'Pending audit dealer',business_phone:'9000000004',...address});
   ok(await call(admin.updateDealerVerification,'ADMIN',{verification_status:'VERIFIED'},{dealerId}));
   assert.equal((await call(admin.updateDealerVerification,'ADMIN',{verification_status:'REJECTED'},{dealerId})).code,404);
  });
  await t.test('credit payment reduces balance, records ledger and rejects overpayment',async()=>{
   const creditAccountId=(await client.query('SELECT id FROM credit_accounts')).rows[0].id;
   await client.query('UPDATE credit_accounts SET current_balance=500');
   ok(await call(payments.recordPayment,'SHOPKEEPER',{amount:125,payment_method:'UPI'},{creditAccountId}));
   assert.equal(Number((await client.query('SELECT current_balance FROM credit_accounts')).rows[0].current_balance),375);
   assert.equal((await call(payments.recordPayment,'SHOPKEEPER',{amount:400,payment_method:'UPI'},{creditAccountId})).code,400);
   assert.equal((await client.query("SELECT id FROM ledger_entries WHERE entry_type='PAYMENT'")).rows.length,1);
  });
  await t.test('order cancellation releases reservations without reducing physical stock',async()=>{
   ok(await call(cart.addToCart,'SHOPKEEPER',{dealerProductId:ids.dealerProduct,quantity:1}));
   const placed=await call(orders.placeOrder,'SHOPKEEPER',{paymentMethod:'UPI'},{shopId:ids.shop});ok(placed);const id=placed.body.orders[0].order.id;
   ok(await call(orders.cancelOrder,'DEALER',{},{orderId:id}));
   const row=(await client.query('SELECT * FROM inventory')).rows[0];assert.equal(Number(row.reserved_quantity),0);assert.equal(Number(row.physical_quantity),21);
  });

  await t.test('authenticated invoice and payment receipt downloads return PDF files',async()=>{
   const app=require('../app');const jwt=require('jsonwebtoken');
   const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
   try{
    const token=jwt.sign({userId:ids.shopUser,role:'SHOPKEEPER'},process.env.JWT_SECRET,{expiresIn:'1m'});
    const invoice=(await client.query('SELECT id FROM invoices LIMIT 1')).rows[0];
    const payment=(await client.query('SELECT id,credit_account_id FROM payments LIMIT 1')).rows[0];
    for(const endpoint of ['/invoices/'+invoice.id+'/pdf','/payments/account/'+payment.credit_account_id+'/receipts/'+payment.id+'/pdf']){
     const response=await fetch('http://127.0.0.1:'+server.address().port+'/api'+endpoint,{headers:{Authorization:'Bearer '+token}});
     assert.equal(response.status,200,endpoint);assert.match(response.headers.get('content-type'),/application\/pdf/);
     const content=Buffer.from(await response.arrayBuffer());assert.equal(content.subarray(0,4).toString(),'%PDF');assert.ok(content.length>500);
    }
   }finally{await new Promise(resolve=>server.close(resolve));}
  });

  await t.test('shopkeeper and dealer registration creates profiles and blocks duplicate signup',async()=>{
   const shopkeeper=require('../src/controllers/shopkeeperController');const dealer=require('../src/controllers/dealerController');
   const common={...address,password:'Synthetic-audit-password',email:null,gst_number:''};
   const newShop={...common,phone:'9000000005',shop_name:'New synthetic shop'};
   ok(await call(shopkeeper.registerShopkeeper,'SHOPKEEPER',newShop));
   assert.equal((await call(shopkeeper.registerShopkeeper,'SHOPKEEPER',newShop)).code,409);
   ok(await call(dealer.registerDealer,'DEALER',{...common,phone:'9000000006',business_phone:'9000000006',business_name:'New synthetic distributor'}));
   const result=await client.query("SELECT verification_status FROM dealers WHERE business_phone='9000000006'");assert.equal(result.rows[0].verification_status,'PENDING');
  });

  await t.test('dealer creates a new product, category, listing and opening stock',async()=>{
   const catalog=require('../src/controllers/catalogController');
   const payload={name:'Synthetic tea',brand:'Audit brand',category_name:'Synthetic beverages',description:'Synthetic product only',unit:'BOX',pack_size:12,gst_rate:5,selling_price:150,initial_stock:8,sku:'AUDIT-TEA'};
   const result=await call(catalog.createNewDealerProduct,'DEALER',payload);ok(result);const listing=result.body.dealer_product;
   const row=(await client.query('SELECT p.*,i.physical_quantity FROM products p JOIN dealer_products dp ON dp.product_id=p.id JOIN inventory i ON i.dealer_product_id=dp.id WHERE dp.id=$1',[listing.id])).rows[0];
   assert.equal(row.name,'Synthetic tea');assert.equal(Number(row.physical_quantity),8);assert.equal(Number(row.gst_rate),5);
   const ledger=(await client.query("SELECT * FROM inventory_transactions WHERE dealer_product_id=$1 AND transaction_type='STOCK_IN'",[listing.id])).rows;assert.equal(ledger.length,1);assert.equal(ledger[0].created_by,ids.dealerUser);
   assert.equal((await call(catalog.createNewDealerProduct,'DEALER',payload)).code,409);
   const shopProducts=await call(require('../src/controllers/dealerProductController').getMyShopkeeperProducts);ok(shopProducts);assert.ok(shopProducts.body.shopkeeper_products.some(product=>product.dealer_product_id===listing.id));
   for(const patch of [{selling_price:'NaN'},{initial_stock:-1},{initial_stock:1.2},{gst_rate:101},{name:' '},{pack_size:0}])assert.equal((await call(catalog.createNewDealerProduct,'DEALER',{...payload,...patch})).code,400);
   assert.equal((await call(catalog.createNewDealerProduct,'SHOPKEEPER',payload)).code,403);
  });
  await t.test('existing shared products receive an inventory record and preserve stock on reactivation',async()=>{
   const catalog=require('../src/controllers/catalogController');const productId=randomUUID();
   await seed('products',{id:productId,category_id:ids.category,name:'Existing synthetic product',unit:'PIECE'});
   const result=await call(catalog.addExistingDealerProduct,'DEALER',{product_id:productId,selling_price:25});ok(result);const listing=result.body.dealer_product;
   assert.equal(Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[listing.id])).rows[0].physical_quantity),0);
   assert.equal((await call(catalog.addExistingDealerProduct,'DEALER',{product_id:productId,selling_price:25})).code,409);
   await client.query("UPDATE dealer_products SET status='INACTIVE' WHERE id=$1",[listing.id]);await client.query('UPDATE inventory SET physical_quantity=7 WHERE dealer_product_id=$1',[listing.id]);
   ok(await call(catalog.addExistingDealerProduct,'DEALER',{product_id:productId,selling_price:30}));
   assert.equal(Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[listing.id])).rows[0].physical_quantity),7);
  });
  await t.test('new-product failure rolls back the category, product and listing together',async()=>{
   const catalog=require('../src/controllers/catalogController').createCatalogController({connect:async()=>({query(sql,args){if(sql.startsWith('INSERT INTO inventory '))throw Object.assign(Error('Synthetic inventory failure'),{status:503});return client.query(sql,args)},release(){}})});
   const result=await call(catalog.createNewDealerProduct,'DEALER',{name:'Rollback synthetic product',category_name:'Rollback synthetic category',unit:'PIECE',pack_size:1,gst_rate:0,selling_price:10,initial_stock:2});
   assert.equal(result.code,503);assert.equal((await client.query("SELECT id FROM products WHERE name='Rollback synthetic product'")).rows.length,0);assert.equal((await client.query("SELECT id FROM categories WHERE name='Rollback synthetic category'")).rows.length,0);
  });

  await t.test('dealer product photos persist and are visible only through the correct listing',async()=>{
   const catalog=require('../src/controllers/catalogController');
   const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
   ok(await call(catalog.updateProductImage,'DEALER',{image_url:photo},{dealerProductId:ids.dealerProduct}));
   let products=await call(require('../src/controllers/dealerProductController').getMyShopkeeperProducts);ok(products);
   assert.equal(products.body.shopkeeper_products.find(item=>item.dealer_product_id===ids.dealerProduct).image_url,photo);
   assert.equal((await call(catalog.updateProductImage,'SHOPKEEPER',{image_url:photo},{dealerProductId:ids.dealerProduct})).code,403);
   assert.equal((await call(catalog.updateProductImage,'DEALER',{image_url:photo},{dealerProductId:randomUUID()})).code,404);
   assert.equal((await call(catalog.updateProductImage,'DEALER',{image_url:'https://example.com/photo.jpg'},{dealerProductId:ids.dealerProduct})).code,400);
   ok(await call(catalog.updateProductImage,'DEALER',{image_url:null},{dealerProductId:ids.dealerProduct}));
   assert.equal((await client.query('SELECT image_url FROM dealer_products WHERE id=$1',[ids.dealerProduct])).rows[0].image_url,null);
   const created=await call(catalog.createNewDealerProduct,'DEALER',{name:'Synthetic product with photo',category_name:'Photo test category',unit:'PIECE',pack_size:1,gst_rate:0,selling_price:10,initial_stock:1,image_url:photo});ok(created);
   assert.equal(created.body.dealer_product.image_url,photo);
  });

  await t.test('stock alert levels can initialize a missing inventory record',async()=>{
   const inventory=require('../src/controllers/inventoryController'),productId=randomUUID(),listingId=randomUUID();
   await seed('products',{id:productId,category_id:ids.category,name:'Synthetic stock setting product',unit:'PIECE'});
   await seed('dealer_products',{id:listingId,dealer_id:ids.dealer,product_id:productId,selling_price:10});
   ok(await call(inventory.updateLowStockThreshold,'DEALER',{threshold:4},{dealerProductId:listingId}));
   const row=(await client.query('SELECT * FROM inventory WHERE dealer_product_id=$1',[listingId])).rows[0];assert.equal(Number(row.low_stock_threshold),4);assert.equal(Number(row.physical_quantity),0);
  });

  await t.test('stock receipts are retry-safe and duplicate delivery references do not add stock twice',async()=>{
   const receipt=require('../src/controllers/stockReceiptController');const receiptId=randomUUID();
   const before=Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0].physical_quantity);
   const payload={dealerProductId:ids.dealerProduct,quantity:3,receipt_id:receiptId,supplier_name:'Synthetic supplier',receipt_reference:'DELIVERY-001',notes:'Synthetic test only'};
   ok(await call(receipt.recordStockReceipt,'DEALER',payload));
   const repeated=await call(receipt.recordStockReceipt,'DEALER',payload);ok(repeated);assert.equal(repeated.body.duplicate,true);
   assert.equal((await call(receipt.recordStockReceipt,'DEALER',{...payload,quantity:4})).code,409);
   assert.equal((await call(receipt.recordStockReceipt,'DEALER',{...payload,receipt_id:randomUUID()})).code,409);
   assert.equal((await call(receipt.recordStockReceipt,'SHOPKEEPER',payload)).code,403);
   assert.equal(Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0].physical_quantity),before+3);
   assert.equal((await client.query('SELECT id FROM inventory_transactions WHERE reference_id=$1',[receiptId])).rows.length,1);
   const history=await call(receipt.getStockReceipts,'DEALER');ok(history);assert.ok(history.body.receipts.some(row=>row.id===receiptId&&row.supplier_name==='Synthetic supplier'));
   const foreignRes={status(code){this.code=code;return this},json(body){this.body=body;return this}};
   await receipt.getStockReceipts({user:{userId:randomUUID(),role:'DEALER'},query:{}},foreignRes);assert.deepEqual(foreignRes.body.receipts,[]);
  });
  await t.test('receipt ledger failure rolls back both stock and the receipt record',async()=>{
   const receipt=require('../src/controllers/stockReceiptController');const receiptId=randomUUID();
   const before=Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0].physical_quantity);
   const normalConnect=pool.connect;
   pool.connect=async()=>({query(sql,args){if(sql.startsWith('INSERT INTO inventory_transactions'))throw Object.assign(Error('Synthetic ledger failure'),{status:503});return client.query(sql,args)},release(){}});
   try{assert.equal((await call(receipt.recordStockReceipt,'DEALER',{dealerProductId:ids.dealerProduct,quantity:2,receipt_id:receiptId})).code,503);}finally{pool.connect=normalConnect;}
   assert.equal(Number((await client.query('SELECT physical_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0].physical_quantity),before);
   assert.equal((await client.query('SELECT id FROM inventory_receipts WHERE id=$1',[receiptId])).rows.length,0);
  });

  const creditDecisions = require('../src/controllers/creditDecisionController');
  const billsController = require('../src/controllers/billsController');
  let firstCreditOrder, secondCreditOrder, creditAmount, creditDeliveryId;
  await t.test('Pay later requests require approval before assignment and appear in payment management', async () => {
    await client.query('DELETE FROM cart_items');
    await client.query('UPDATE credit_accounts SET current_balance=0 WHERE dealer_shopkeeper_id=$1', [ids.relationship]);
    await client.query('UPDATE dealer_shopkeepers SET credit_limit=5000 WHERE id=$1', [ids.relationship]);
    await client.query('UPDATE inventory SET physical_quantity=100 WHERE dealer_product_id=$1', [ids.dealerProduct]);
    const createCreditOrder = async () => {
      ok(await call(cart.addToCart, 'SHOPKEEPER', { dealerProductId: ids.dealerProduct, quantity: 1 }));
      const response = await call(orders.placeOrder, 'SHOPKEEPER', { paymentMethod: 'CREDIT' }, { shopId: ids.shop });
      ok(response);
      return response.body.orders[0].order;
    };
    firstCreditOrder = await createCreditOrder();
    secondCreditOrder = await createCreditOrder();
    const requested = await call(orders.getDealerOrders, 'DEALER', {}, {}, { paymentMethod: 'CREDIT', creditDecision: 'REQUESTED', limit: '1' }); ok(requested);
    assert.equal(requested.body.orders.length, 1);
    assert.equal(requested.body.pagination.total_orders, 2);
    assert.equal(requested.body.pagination.total_pages, 2);
    assert.equal(requested.body.orders[0].payment_method, 'CREDIT');
    assert.equal((await call(orders.getDealerOrders, 'DEALER', {}, {}, { creditDecision: 'INVALID' })).code, 400);
    assert.equal((await call(orders.getDealerOrders, 'DEALER', {}, {}, { paymentMethod: 'UPI', creditDecision: 'REQUESTED' })).code, 400);
    creditAmount = Number(firstCreditOrder.total_amount);
    assert.equal((await call(delivery.assignDelivery, 'DEALER', { orderId: firstCreditOrder.id, helperId: ids.helper })).code, 400);
    const report = await call(billsController.getMyBills); ok(report);
    assert.equal(report.body.credit_orders.find(order => order.id === firstCreditOrder.id).credit_decision, 'AWAITING_APPROVAL');
    assert.equal(Number(report.body.credit_accounts[0].amount_due), 0);
  });
  await t.test('dealer approval reserves credit capacity once and rejects an over-limit approval', async () => {
    await client.query('UPDATE dealer_shopkeepers SET credit_limit=$1 WHERE id=$2', [creditAmount * 1.5, ids.relationship]);
    ok(await call(orders.confirmOrder, 'DEALER', {}, { orderId: firstCreditOrder.id }));
    assert.equal((await call(orders.confirmOrder, 'DEALER', {}, { orderId: firstCreditOrder.id })).code, 409);
    assert.equal((await call(orders.confirmOrder, 'DEALER', {}, { orderId: secondCreditOrder.id })).code, 400);
    const report = await call(billsController.getMyBills); ok(report);
    assert.equal(report.body.credit_orders.find(order => order.id === firstCreditOrder.id).credit_decision, 'APPROVED');
    assert.equal(Number(report.body.credit_accounts[0].amount_due), 0);
    const account = await call(payments.getCreditAccount, 'SHOPKEEPER', {}, { creditAccountId: report.body.credit_accounts[0].credit_account_id }); ok(account);
    assert.equal(account.body.account.reserved_credit, creditAmount);
    assert.equal(account.body.account.available_credit, creditAmount * 0.5);
    const accounts = await call(payments.getMyCreditAccounts); ok(accounts);
    assert.equal(accounts.body.accounts[0].reserved_credit, creditAmount);
    const approved = await call(orders.getDealerOrders, 'DEALER', {}, {}, { paymentMethod: 'CREDIT', creditDecision: 'APPROVED' }); ok(approved);
    assert.ok(approved.body.orders.some(order => order.id === firstCreditOrder.id));
    assert.ok(!approved.body.orders.some(order => order.id === secondCreditOrder.id));
  });
  await t.test('declined Pay later can switch to Pay now without duplicate orders or credit charges', async () => {
    ok(await call(creditDecisions.declinePayLater, 'DEALER', {}, { orderId: secondCreditOrder.id }));
    assert.equal((await call(creditDecisions.declinePayLater, 'DEALER', {}, { orderId: secondCreditOrder.id })).code, 409);
    assert.equal((await call(orders.confirmOrder, 'DEALER', {}, { orderId: secondCreditOrder.id })).code, 409);
    assert.equal((await call(delivery.assignDelivery, 'DEALER', { orderId: secondCreditOrder.id, helperId: ids.helper })).code, 400);
    const report = await call(billsController.getMyBills); ok(report);
    assert.equal(report.body.credit_orders.find(order => order.id === secondCreditOrder.id).credit_decision, 'DECLINED');
    const declined = await call(orders.getDealerOrders, 'DEALER', {}, {}, { paymentMethod: 'CREDIT', creditDecision: 'DECLINED' }); ok(declined);
    assert.equal(declined.body.orders.length, 1);
    assert.equal(declined.body.orders[0].id, secondCreditOrder.id);
    ok(await call(creditDecisions.switchToPayNow, 'SHOPKEEPER', {}, { orderId: secondCreditOrder.id }));
    assert.equal((await call(creditDecisions.switchToPayNow, 'SHOPKEEPER', {}, { orderId: secondCreditOrder.id })).code, 409);
    const row = (await client.query('SELECT payment_method,payment_status FROM orders WHERE id=$1', [secondCreditOrder.id])).rows[0];
    assert.equal(row.payment_method, 'UPI'); assert.equal(row.payment_status, 'PENDING');
    const updatedReport = await call(billsController.getMyBills); ok(updatedReport);
    assert.ok(!updatedReport.body.credit_orders.some(order => order.id === secondCreditOrder.id));
    assert.equal(updatedReport.body.bills.filter(order => order.id === secondCreditOrder.id).length, 1);
  });
  await t.test('shopkeeper receipt completes approved Pay later and posts credit exactly once', async () => {
    const dispatched=await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId:firstCreditOrder.id});ok(dispatched);
    const report=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId:firstCreditOrder.id});ok(report);
    const payload={request_id:randomUUID(),recipient_name:'Audit shopkeeper',confirmed:true,items:report.body.items.map(item=>({order_item_id:item.order_item_id,quantity:Number(item.dispatched_quantity)}))};
    const completed=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId:firstCreditOrder.id});ok(completed);assert.equal(completed.body.complete,true);
    const retry=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId:firstCreditOrder.id});ok(retry);assert.equal(retry.body.duplicate,true);
    const bills=await call(billsController.getMyBills);ok(bills);
    assert.ok(!bills.body.credit_orders.some(order=>order.id===firstCreditOrder.id));
    assert.equal(Number(bills.body.credit_accounts[0].amount_due),creditAmount);
    assert.equal((await client.query("SELECT id FROM ledger_entries WHERE reference_id=$1 AND entry_type='ORDER_CREDIT'",[firstCreditOrder.id])).rows.length,1);
    const account=await call(payments.getCreditAccount,'SHOPKEEPER',{}, {creditAccountId:bills.body.credit_accounts[0].credit_account_id});ok(account);assert.equal(account.body.account.reserved_credit,0);
  });
  await t.test('scheduled reminders show credit purchases and accept replies without recording payment', async () => {
    const reminders = require('../src/controllers/paymentReminderController');
    const { deliverDueReminders } = require('../src/services/notificationScheduler');
    const accounts = await call(reminders.dealerAccounts, 'DEALER'); ok(accounts);
    const creditAccountId = accounts.body.accounts[0].id;
    const schedule = async () => {
      const result = await call(reminders.schedule, 'DEALER',
        { scheduled_at: new Date(Date.now() + 3600000).toISOString() }, { creditAccountId });
      ok(result, [201]);
      return result.body.notification.id;
    };
    const id = await schedule();
    const shopList = () => call(reminders.list, 'SHOPKEEPER', {}, { creditAccountId });
    assert.ok(!(await shopList()).body.notifications.some(item => item.id === id));
    assert.equal((await call(reminders.reply, 'SHOPKEEPER', { response_type: 'PAY_TOMORROW' }, { notificationId: id })).code, 409);
    await client.query("UPDATE payment_notifications SET scheduled_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [id]);
    assert.equal((await deliverDueReminders(client)).rowCount, 1);
    assert.equal((await deliverDueReminders(client)).rowCount, 0);
    const reminder = (await shopList()).body.notifications.find(item => item.id === id);
    assert.equal(Number(reminder.amount_due), creditAmount);
    assert.ok(reminder.purchases.some(order => order.id === firstCreditOrder.id && order.items.some(item => item.name === 'Audit product')));
    const inbox = await call(receiptWorkflow.getNotifications);
    assert.ok(inbox.body.notifications.some(item => item.id === id && item.credit_account_id === creditAccountId));
    const otherInbox = await call(receiptWorkflow.getNotifications, 'DEALER');
    assert.ok(!otherInbox.body.notifications.some(item => item.id === id));
    ok(await call(reminders.reply, 'SHOPKEEPER', { response_type: 'PAY_TOMORROW' }, { notificationId: id }));
    assert.equal((await call(reminders.reply, 'SHOPKEEPER', { response_type: 'PAY_TOMORROW' }, { notificationId: id })).code, 409);
    const dealerList = await call(reminders.list, 'DEALER', {}, { creditAccountId });
    assert.equal(dealerList.body.notifications.find(item => item.id === id).response_type, 'PAY_TOMORROW');
    const followup = dealerList.body.notifications.find(item => item.status === 'SCHEDULED');
    assert.ok(followup);
    const paymentsBefore = (await client.query('SELECT COUNT(*)::int AS count FROM payments')).rows[0].count;
    await client.query("UPDATE payment_notifications SET scheduled_at=NOW() WHERE id=$1", [followup.id]);
    await deliverDueReminders(client);
    assert.equal((await call(reminders.reply, 'SHOPKEEPER', { response_type: 'PAY_PARTIAL', partial_amount: creditAmount }, { notificationId: followup.id })).code, 409);
    ok(await call(reminders.reply, 'SHOPKEEPER', { response_type: 'PAY_PARTIAL', partial_amount: 1 }, { notificationId: followup.id }));
    const reply = (await call(reminders.list, 'DEALER', {}, { creditAccountId })).body.notifications.find(item => item.id === followup.id);
    assert.equal(Number(reply.partial_amount), 1);
    assert.equal(Number(reply.amount_due), creditAmount);
    assert.equal((await client.query('SELECT COUNT(*)::int AS count FROM payments')).rows[0].count, paymentsBefore);
    const confirmation = { transaction_reference: 'PILOT-PARTIAL-42' };
    const params = { creditAccountId, responseId: reply.response_id };
    assert.equal((await call(payments.confirmReminderPayment, 'SHOPKEEPER', confirmation, params)).code, 403);
    const settlement = await call(payments.confirmReminderPayment, 'DEALER', confirmation, params);
    ok(settlement, [201]);
    assert.equal(Number(settlement.body.balance.new_balance), creditAmount - 1);
    assert.equal((await call(payments.confirmReminderPayment, 'DEALER', confirmation, params)).code, 409);
    const confirmed = (await call(reminders.list, 'DEALER', {}, { creditAccountId })).body.notifications.find(item => item.id === followup.id);
    assert.equal(confirmed.payment_confirmed, true);
  });
  await t.test('delivered Pay later bill supports partial and full credit repayment', async () => {
    const report = await call(billsController.getMyBills); ok(report);
    const creditAccountId = report.body.credit_accounts[0].credit_account_id;
    const balance = Number(report.body.credit_accounts[0].amount_due);
    const partial = Math.round(balance * 50) / 100;
    ok(await call(payments.recordPayment, 'SHOPKEEPER', { amount: partial, payment_method: 'UPI' }, { creditAccountId }));
    const afterPartial = await call(billsController.getMyBills); ok(afterPartial);
    const remaining = Math.round((balance - partial) * 100) / 100;
    assert.equal(Number(afterPartial.body.credit_accounts[0].amount_due), remaining);
    ok(await call(payments.recordPayment, 'SHOPKEEPER', { amount: remaining, payment_method: 'UPI' }, { creditAccountId }));
    const afterFull = await call(billsController.getMyBills); ok(afterFull);
    assert.equal(Number(afterFull.body.credit_accounts[0].amount_due), 0);
    assert.equal((await client.query("SELECT id FROM ledger_entries WHERE reference_id=$1 AND entry_type='ORDER_CREDIT'", [firstCreditOrder.id])).rows.length, 1);
  });
  await t.test('paying an order leaves handover pending until shopkeeper receipt confirmation', async () => {
    const before = (await client.query('SELECT status FROM orders WHERE id=$1', [secondCreditOrder.id])).rows[0];
    assert.equal(before.status, 'PLACED');
    ok(await call(payments.recordOrderPayment, 'SHOPKEEPER', { payment_method: 'UPI', payment_amount: creditAmount, transaction_reference: 'PAID-BEFORE-HANDOVER' }, { orderId: secondCreditOrder.id }));
    const after = (await client.query('SELECT status,payment_status FROM orders WHERE id=$1', [secondCreditOrder.id])).rows[0];
    assert.equal(after.status, before.status);
    assert.equal(after.payment_status, 'PAID');
    assert.equal((await client.query('SELECT status FROM stock_reservations WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id=$1)', [secondCreditOrder.id])).rows[0].status, 'RESERVED');
  });

  let rollbackOrder;
  await t.test('dispatch audit failure rolls back stock, dispatch and notification together', async () => {
    ok(await call(cart.addToCart,'SHOPKEEPER',{dealerProductId:ids.dealerProduct,quantity:1}));
    const created=await call(orders.placeOrder,'SHOPKEEPER',{paymentMethod:'UPI'},{shopId:ids.shop});ok(created);
    rollbackOrder=created.body.orders[0].order;
    ok(await call(orders.confirmOrder,'DEALER',{}, {orderId:rollbackOrder.id}));
    const before=(await client.query('SELECT physical_quantity,reserved_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0];
    const normalConnect=pool.connect;
    pool.connect=async()=>({query(sql,args){if(sql.includes('INSERT INTO inventory_transactions'))throw new Error('Synthetic dispatch audit failure');return client.query(sql,args)},release(){}});
    try { assert.equal((await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId:rollbackOrder.id})).code,500); }
    finally { pool.connect=normalConnect; }
    assert.deepEqual((await client.query('SELECT physical_quantity,reserved_quantity FROM inventory WHERE dealer_product_id=$1',[ids.dealerProduct])).rows[0],before);
    assert.equal((await client.query('SELECT id FROM delivery_dispatches WHERE order_id=$1',[rollbackOrder.id])).rows.length,0);
    assert.equal((await client.query('SELECT id FROM user_notifications WHERE order_id=$1',[rollbackOrder.id])).rows.length,0);
    ok(await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId:rollbackOrder.id}));
  });
  await t.test('receipt reminders are deduplicated daily and notifications are scoped to their owner', async () => {
    await client.query("UPDATE delivery_dispatches SET dispatched_at=NOW()-INTERVAL '25 hours' WHERE order_id=$1",[rollbackOrder.id]);
    await receiptWorkflow.queueReceiptReminders(client);await receiptWorkflow.queueReceiptReminders(client);
    const reminders=(await client.query("SELECT id FROM user_notifications WHERE order_id=$1 AND dedupe_key LIKE 'receipt-reminder:%'",[rollbackOrder.id])).rows;
    assert.equal(reminders.length,1);
    const inbox=await call(receiptWorkflow.getNotifications);ok(inbox);
    assert.ok(inbox.body.notifications.some(item=>item.id===reminders[0].id));
    assert.equal((await call(receiptWorkflow.readNotification,'DEALER',{}, {notificationId:reminders[0].id})).code,404);
    ok(await call(receiptWorkflow.readNotification,'SHOPKEEPER',{}, {notificationId:reminders[0].id}));
  });
  await t.test('credit ledger failure rolls back receipt quantities and delivery completion', async () => {
    ok(await call(cart.addToCart,'SHOPKEEPER',{dealerProductId:ids.dealerProduct,quantity:1}));
    const created=await call(orders.placeOrder,'SHOPKEEPER',{paymentMethod:'CREDIT'},{shopId:ids.shop});ok(created);
    const creditOrder=created.body.orders[0].order;
    ok(await call(orders.confirmOrder,'DEALER',{}, {orderId:creditOrder.id}));
    ok(await call(receiptWorkflow.dispatchOrder,'DEALER',{}, {orderId:creditOrder.id}));
    const report=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId:creditOrder.id});ok(report);
    const payload={request_id:randomUUID(),recipient_name:'Audit receiver',confirmed:true,items:report.body.items.map(item=>({order_item_id:item.order_item_id,quantity:Number(item.dispatched_quantity)}))};
    const normalConnect=pool.connect;
    pool.connect=async()=>({query(sql,args){if(sql.includes('INSERT INTO ledger_entries'))throw new Error('Synthetic receipt ledger failure');return client.query(sql,args)},release(){}});
    try { assert.equal((await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId:creditOrder.id})).code,500); }
    finally { pool.connect=normalConnect; }
    const after=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId:creditOrder.id});ok(after);
    assert.equal(Number(after.body.items[0].received_quantity),0);assert.equal(after.body.dispatch.confirmed_at,null);
    assert.equal((await client.query('SELECT id FROM delivery_receipts WHERE id=$1',[payload.request_id])).rows.length,0);
    assert.equal((await client.query('SELECT status FROM orders WHERE id=$1',[creditOrder.id])).rows[0].status,'OUT_FOR_DELIVERY');
    const retried=await call(receiptWorkflow.confirmReceipt,'SHOPKEEPER',payload,{orderId:creditOrder.id});ok(retried);assert.equal(retried.body.complete,true);
  });
  await t.test('later delivery disputes preserve the confirmed receipt and require a recorded response', async () => {
    const issue=await call(receiptWorkflow.reportIssue,'SHOPKEEPER',{kind:'OTHER',description:'Question about an already confirmed delivery.'},{orderId});ok(issue);
    ok(await call(receiptWorkflow.updateIssue,'DEALER',{response:'Reviewed the delivery record with the shopkeeper.'},{orderId,issueId:issue.body.issue.id}));
    ok(await call(receiptWorkflow.updateIssue,'SHOPKEEPER',{resolved:true},{orderId,issueId:issue.body.issue.id}));
    const report=await call(receiptWorkflow.getReceipt,'SHOPKEEPER',{}, {orderId});ok(report);
    assert.ok(report.body.dispatch.confirmed_at);
    assert.equal((await client.query('SELECT status FROM orders WHERE id=$1',[orderId])).rows[0].status,'DELIVERED');
  });
 }finally{pool.query=originalQuery;pool.connect=originalConnect;client.release(true);await pool.end();}
});
