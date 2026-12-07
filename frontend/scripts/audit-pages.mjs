import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import fs from 'node:fs';
const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
const server=await createServer({server:{middlewareMode:true},appType:'custom'});
const pages=[
 ['Login','/login',null],['Register','/register',null],
 ['Dashboard','/dashboard','SHOPKEEPER'],['ShopkeeperDashboard','/dashboard','SHOPKEEPER'],
 ['Products','/products?q=rice','SHOPKEEPER'],['Cart','/cart','SHOPKEEPER'],['Checkout','/checkout','SHOPKEEPER'],['Orders','/orders','SHOPKEEPER'],
 ['OrderDetails','/orders/test-order','SHOPKEEPER'],['OrderSuccess','/order-success','SHOPKEEPER'],['Payments','/payments','SHOPKEEPER'],['RestockRequests','/restock-requests','SHOPKEEPER'],
 ['DealerDashboard','/dealer-dashboard','DEALER'],['DealerProducts','/dealer-products','DEALER'],['Inventory','/inventory','DEALER'],['DealerOrders','/dealer-orders','DEALER'],['Deliveries','/deliveries','DEALER'],['DistributorRestockRequests','/distributor-restock-requests','DEALER'],
 ['DeliveryHelperDashboard','/delivery-helper-dashboard','DELIVERY_HELPER'],['AdminDashboard','/admin-dashboard','ADMIN'],
];
const results=[];
try{
 const {AuthContext}=await server.ssrLoadModule('/src/context/authState.js');
 const {default:StoreShell}=await server.ssrLoadModule('/src/components/StoreShell.jsx');
 for(const [name,url,role]of pages){
  try{
   const {default:Page}=await server.ssrLoadModule(`/src/pages/${name}.jsx`);
   const user=role?{id:'test-user',shop_id:'test-shop',role,email:'preview@example.invalid'}:null;
   const entry=name==='OrderSuccess'?{pathname:url,state:{order:{id:'test-order',order_number:'AUDIT-ORDER',total_amount:100,status:'PLACED',payment_method:'UPI'}}}:url;
   const tree=React.createElement(AuthContext.Provider,{value:{user,loading:false,logout(){},login(){},googleLogin(){}}},React.createElement(MemoryRouter,{initialEntries:[entry]},React.createElement(GoogleOAuthProvider,{clientId:'preview-client'},React.createElement(StoreShell,null,React.createElement(Routes,null,React.createElement(Route,{path:name==='OrderDetails'?'/orders/:orderId':'*',element:React.createElement(Page)}))))));
   const html=renderToString(tree);
   if(!html.trim())throw Error('Page rendered empty');
   if(role&&!html.includes('store-header'))throw Error('Shared navigation missing');
   results.push({page:name,role,passed:true,scope:'Server-rendered initial state and shared shell; interactions not executed'});
  }catch(error){results.push({page:name,role,passed:false,message:error.message});}
 }
 const report={checked_at:new Date().toISOString(),checks:results.length,passed:results.filter(row=>row.passed).length,results};
 fs.writeFileSync('../docs/page-render-audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));if(results.some(row=>!row.passed))process.exitCode=1;
}finally{await server.close();}
