import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRestockPlan,restockAdvice,restockCsv} from '../src/utils/restockPlan.js';
const item={product_name:'Rice',unit:'BAG',available_quantity:4,in_transit_quantity:6,target_stock_level:20,low_stock_threshold:5};
test('replenishment deducts incoming stock and respects available stock',()=>{const plan=restockAdvice(item);assert.equal(plan.quantity,10);assert.equal(plan.kind,'low');assert.equal(restockAdvice({...item,in_transit_quantity:30}).kind,'incoming');assert.equal(restockAdvice({...item,in_transit_quantity:30}).quantity,0);});
test('unconfigured targets do not fabricate purchase quantities',()=>{const advice=restockAdvice({...item,target_stock_level:0});assert.equal(advice.quantity,null);assert.equal(advice.kind,'set-target');});
test('urgent products sort ahead of optional top-ups and covered stock is omitted',()=>{const plan=buildRestockPlan([{...item,product_name:'Top up',available_quantity:12},{...item,product_name:'Urgent',available_quantity:0},{...item,product_name:'Healthy',available_quantity:30}]);assert.deepEqual(plan.map(row=>row.item.product_name),['Urgent','Top up']);});
test('restock export quotes data and prevents spreadsheet formula execution',()=>{const csv=restockCsv(buildRestockPlan([{...item,product_name:'=1+1, "rice"'}]));assert.match(csv,/"'=1\+1, ""rice"""/);});
