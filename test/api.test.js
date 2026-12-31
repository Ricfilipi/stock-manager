import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openDatabase,seedDemo,listProducts,dashboard,createProduct,recordMovement,exportCSV,listMovements} from '../src/db.js';
import {createServer} from '../src/server.js';

async function setup(t,seed=false){
  const db=openDatabase();
  if(seed)seedDemo(db);
  const server=createServer(db);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.close();db.close();});
  const base='http://127.0.0.1:'+server.address().port;
  async function api(route,method='GET',payload){
    const r=await fetch(base+route,{method,headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined});
    const data=r.headers.get('content-type')?.includes('application/json')?await r.json():await r.text();
    return {status:r.status,data,headers:r.headers};
  }
  return {db,api,base};
}
const product={sku:'TEST-1',name:'Produto Teste',category:'Categoria',cost:1000,price:2000,minimum:3};
test('serves accessible HTML entry point, CSP and assets',async t=>{
  const {api}=await setup(t,true);
  let r=await api('/');
  assert.equal(r.status,200);assert.match(r.data,/Stockwise/);assert.match(r.headers.get('content-security-policy'),/default-src 'self'/);
  assert.equal((await api('/app.js')).status,200);
  assert.equal((await api('/.git/config')).status,404);
});
test('product CRUD, unique SKU, SKU casing, input validation',async t=>{
  const {api}=await setup(t);
  const {status,data:p}=await api('/api/products','POST',product);assert.equal(status,201);
  assert.equal(p.stock,0);
  assert.equal((await api('/api/products','POST',{...product,sku:'test-1'})).status,409);
  assert.equal((await api('/api/products','POST',{...product,sku:'B',cost:-1})).status,400);
  assert.equal((await api('/api/products','POST',{...product,name:'   ',sku:'C'})).status,400);
  const updated=await api('/api/products/'+p.id,'PUT',{...product,name:'Alterado'});
  assert.equal(updated.status,200);assert.equal(updated.data.name,'Alterado');
  assert.equal((await api('/api/products/'+p.id,'DELETE')).data.active,0);
  assert.equal((await api('/api/products/'+p.id,'PATCH',{active:true})).data.active,1);
});
test('entries and sales, weighted average cost, atomic underflow, immutable financial snapshot',async t=>{
  const {api}=await setup(t);
  const p=(await api('/api/products','POST',product)).data;
  const move=payload=>api('/api/movements','POST',{product_id:p.id,...payload});
  assert.equal((await move({type:'entry',quantity:10,unit_cost:1000})).status,201);
  assert.equal((await move({type:'entry',quantity:10,unit_cost:1400})).status,201);
  assert.equal((await move({type:'sale',quantity:2,unit_price:2300})).status,201);
  assert.equal((await move({type:'exit',quantity:100})).status,409);
  assert.equal((await move({type:'entry',quantity:-1})).status,400);
  assert.equal((await api('/api/products/'+p.id,'DELETE')).status,409);
  const list=(await api('/api/products')).data; assert.equal(list[0].stock,18);assert.equal(list[0].cost,1200);
  const m=(await api('/api/movements')).data; assert.equal(m.length,3);
  const d=(await api('/api/dashboard')).data;
  assert.equal(d.revenue,4600);assert.equal(d.cost,2400);assert.equal(d.profit,2200);
  await api('/api/products/'+p.id,'PUT',{...product,cost:1600});
  assert.equal((await api('/api/dashboard')).data.cost,2400);
});
test('date filtering, low stock, CSV data escaping and formula neutralization',async t=>{
  const {db,api}=await setup(t);
  const p=createProduct(db,{...product,name:'"Malicious" = text',sku:'=HYPERLINK("x")'});
  recordMovement(db,{product_id:p.id,type:'entry',quantity:4,note:'normal'},'2025-02-01T00:00:00.000Z');
  recordMovement(db,{product_id:p.id,type:'sale',quantity:2,unit_price:2000,note:'=SUM(1;2)'},'2025-02-02T15:00:00.000Z');
  let r=await api('/api/dashboard?from=2025-02-02&to=2025-02-02');
  assert.equal(r.data.revenue,4000);assert.equal(r.data.lowStock.length,1);
  assert.equal((await api('/api/movements?from=2025-02-30')).status,400);
  assert.equal((await api('/api/movements.csv?from=2025-03-01&to=2025-02-01')).status,400);
  r=await api('/api/movements.csv?type=sale');
  assert.match(r.headers.get('content-type'),/text\/csv/);
  assert.ok(r.data.includes("'=SUM(1;2)"));
  assert.ok(r.data.includes("'=HYPERLINK"));
  assert.ok(r.data.includes('""Malicious""'));
  assert.equal(listMovements(db,{type:'sale'}).length,1);
});
test('persistent SQLite file on reopen and demo seeding does not duplicate',()=>{
  const dir=mkdtempSync(join(tmpdir(),'stockwise-test-'));const file=join(dir,'db.sqlite');
  try {
    let db=openDatabase(file);seedDemo(db);const products=listProducts(db);const revenue=dashboard(db).revenue;db.close();
    db=openDatabase(file);seedDemo(db);assert.equal(listProducts(db).length,products.length);assert.equal(dashboard(db).revenue,revenue);db.close();
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('local Host, write Origin and prototype-named category regressions',async t=>{
 const {base,api}=await setup(t);
 const rawStatus=await new Promise((resolve,reject)=>{const req=request(base+'/api/dashboard',{headers:{Host:'evil.example'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end()});
 assert.equal(rawStatus,403);
 assert.equal((await fetch(base+'/api/products',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:JSON.stringify(product)})).status,403);
 assert.equal((await fetch(base+'/api/products',{method:'POST',headers:{'Content-Type':'application/json',Origin:'null'},body:JSON.stringify(product)})).status,403);
 assert.equal((await fetch(base+'/api/products',{method:'POST',headers:{'Content-Type':'application/json',Origin:base.replace('http:','https:')},body:JSON.stringify(product)})).status,403);
 const p=(await api('/api/products','POST',{...product,category:'__proto__'})).data;
 assert.equal((await api('/api/movements','POST',{product_id:p.id,type:'entry',quantity:2})).status,201);
 assert.equal((await api('/api/movements','POST',{product_id:p.id,type:'sale',quantity:1,unit_price:25})).status,201);
 const d=(await api('/api/dashboard')).data;
 assert.deepEqual(d.categories,[{name:'__proto__',value:25}]);assert.equal(d.profit,-975);
});
test('chunked UTF-8 payload is decoded without damaging accented product names',async t=>{
 const {base}=await setup(t);
 const data=Buffer.from(JSON.stringify({...product,name:'Açúcar café'}));
 const split=data.indexOf(Buffer.from('ç'))+1;
 const raw=await new Promise((resolve,reject)=>{
  const req=request(base+'/api/products',{method:'POST',headers:{'Content-Type':'application/json'}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });
  req.on('error',reject);req.write(data.subarray(0,split));setTimeout(()=>req.end(data.subarray(split)),20);
 });
 assert.equal(raw.status,201);assert.equal(raw.body.name,'Açúcar café');
});
