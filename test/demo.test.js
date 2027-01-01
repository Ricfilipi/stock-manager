import test from 'node:test';
import assert from 'node:assert/strict';
import {demoApi as api, resetDemo} from '../docs/demo-api.js';

test('browser demo: catalog, movement validation, weighted cost, filters, CSV and local persistence',async()=>{
  const records=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>records.get(key)??null,
    setItem:(key,value)=>records.set(key,value)
  }});
  resetDemo();
  assert.equal((await api('/products')).length,9);
  const original=await api('/dashboard');
  assert.ok(original.revenue>0);
  assert.ok(original.lowStock.length>0);
  const call=(path,method,data)=>api(path,{method,...(data?{body:JSON.stringify(data)}:{})});
  const product=await call('/products','POST',{name:'Produto teste',sku:'TEST-01',category:'__proto__',cost:1000,price:2500,minimum:1});
  const path='/products/'+product.id;
  await assert.rejects(()=>call('/products','POST',{name:'Duplicado',sku:'test-01',category:'Teste',cost:1000,price:2000,minimum:1}),/SKU já/);
  await call('/movements','POST',{product_id:product.id,type:'entry',quantity:2,unit_cost:1000});
  await call('/movements','POST',{product_id:product.id,type:'entry',quantity:2,unit_cost:2000});
  assert.equal((await api('/products')).find(p=>p.id===product.id).cost,1500);
  await assert.rejects(()=>call('/movements','POST',{product_id:product.id,type:'sale',quantity:5}),/Estoque insuficiente/);
  await call('/movements','POST',{product_id:product.id,type:'sale',quantity:1,unit_price:2500,note:'=1+1'});
  const afterSale=(await api('/products')).find(p=>p.id===product.id);
  assert.equal(afterSale.stock,3);
  assert.equal((await api('/dashboard')).revenue,original.revenue+2500);
  assert.equal((await api('/dashboard')).cost,original.cost+1500);
  assert.equal((await api('/dashboard')).categories.find(p=>p.name==='__proto__').value,2500);
  await call(path,'PUT',{name:'Produto atualizado',sku:'TEST-01',category:'__proto__',cost:3000,price:4000,minimum:1});
  const sale=(await api('/movements?product_id='+product.id+'&type=sale'))[0];
  assert.equal(sale.unit_cost,1500);assert.equal(sale.unit_price,2500);
  assert.match(await api('/movements.csv?product_id='+product.id),/"'=1\+1"/);
  await assert.rejects(()=>call(path,'DELETE'),/Zere o estoque/);
  await call('/movements','POST',{product_id:product.id,type:'exit',quantity:3});
  await call(path,'DELETE');assert.equal((await api('/products')).find(p=>p.id===product.id).active,0);
  await call(path,'PATCH',{active:true});assert.equal((await api('/products')).find(p=>p.id===product.id).active,1);
  await assert.rejects(()=>api('/dashboard?from=2026-02-31'),/Data inválida/);
  // Ensure changes were written to browser storage.
  const persisted=JSON.parse(records.get('stockwise-demo-v1'));
  assert.ok(persisted.products.some(p=>p.id===product.id&&p.name==='Produto atualizado'));
  resetDemo();assert.equal((await api('/products')).length,9);
});
