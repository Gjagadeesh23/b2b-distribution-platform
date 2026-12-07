const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const app = require('../app');
const pool = require('../src/config/db');
(async () => {
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const results=[]; const base=`http://127.0.0.1:${server.address().port}/api`;
 const check=async(role,token,endpoint,allowed=[200])=>{
  const response=await fetch(base+endpoint,{headers:token?{Authorization:'Bearer '+token}:{}});
  const body=await response.json().catch(()=>null);
  results.push({role,endpoint:endpoint.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id'),status:response.status,passed:allowed.includes(response.status),...(!allowed.includes(response.status)?{message:body?.message||'Unexpected response'}:{})});
  return body;
 };
 try {
 const fixtures=await pool.query(`SELECT u.id,u.role,(SELECT s.id FROM shops s WHERE s.owner_user_id=u.id AND s.status='ACTIVE' LIMIT 1) AS shop_id FROM users u WHERE u.status='ACTIVE' AND (u.role!='DEALER' OR EXISTS(SELECT 1 FROM dealers d WHERE d.owner_user_id=u.id AND d.verification_status='VERIFIED')) ORDER BY u.created_at`);
 for(const role of ['SHOPKEEPER','DEALER','DELIVERY_HELPER','ADMIN']){
  const user=fixtures.rows.find(row=>row.role===role&&(role!=='SHOPKEEPER'||row.shop_id));
  if(!user){results.push({role,passed:null,message:'No active fixture account; not tested'});continue;}
  const token=jwt.sign({userId:user.id,role},process.env.JWT_SECRET,{expiresIn:'2m'});
  await check(role,token,'/auth/me');
  if(role==='SHOPKEEPER'){
   for(const endpoint of ['/dealer-products/my-shopkeeper-products','/cart/me','/restock','/payments/my-accounts','/payments/orders/history','/dashboard/stats'])await check(role,token,endpoint);
   const orders=await check(role,token,`/orders/shop/${user.shop_id}`);
   await check(role,token,`/orders/shop/${user.shop_id}?search=nonexistent-audit&status=DELIVERED`);
   if(orders?.orders?.length){await check(role,token,`/orders/${orders.orders[0].id}`);await check(role,token,`/invoices/order/${orders.orders[0].id}`,[200,404]);}
   const accounts=await check(role,token,'/payments/my-accounts');
   for(const account of (accounts?.accounts||[]).slice(0,1))for(const suffix of ['','/ledger','/notifications','/metrics'])await check(role,token,`/payments/account/${account.credit_account_id}${suffix}`);
  }
  if(role==='DEALER')for(const endpoint of ['/dealer-products/me','/products','/inventory/me','/orders/dealer','/orders/dealer/summary','/deliveries/dealer/helpers','/restock'])await check(role,token,endpoint);
  if(role==='DELIVERY_HELPER')await check(role,token,'/deliveries/my');
  if(role==='ADMIN')await check(role,token,'/admin/pending-dealers');
 }
 for(const endpoint of ['/orders/dealer','/cart/me','/payments/my-accounts','/restock','/deliveries/my','/admin/pending-dealers'])await check('ANONYMOUS',null,endpoint,[401]);
 const report={checked_at:new Date().toISOString(),checks:results.length,passed:results.filter(r=>r.passed===true).length,failed:results.filter(r=>r.passed===false).length,unverified:results.filter(r=>r.passed===null).length,results};
 fs.mkdirSync(path.resolve(__dirname,'../../docs'),{recursive:true});fs.writeFileSync(path.resolve(__dirname,'../../docs/api-audit.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
 assert.equal(report.failed,0,'API audit contains failures');
 }finally{await new Promise(resolve=>server.close(resolve));await pool.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
