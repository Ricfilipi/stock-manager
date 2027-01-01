// Browser-only portfolio demo. No server, credentials or network requests.
const STORAGE_KEY='stockwise-demo-v1';
const str = (v, name, max = 100, allowEmpty = false) => {
  if (typeof v !== 'string' || (!allowEmpty && !v.trim()) || v.trim().length > max) throw new Error(name + ' inválido.');
  return v.trim();
};
const int = (v, name, min = 0, max = 100000000) => {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw new Error(name + ' inválido.');
  return v;
};
const money = (v, name) => int(v, name, 0, 100000000);
const productFields = p => ({
  sku: str(p.sku, 'SKU', 32), name: str(p.name, 'Nome', 100), category: str(p.category, 'Categoria', 60),
  cost: money(p.cost, 'Custo'), price: money(p.price, 'Preço'), minimum: int(p.minimum, 'Estoque mínimo', 0, 100000)
});

const types=['entry','exit','sale'];
function listProducts(state){
  return [...state.products].sort((a,b)=>b.active-a.active||a.name.localeCompare(b.name,'pt-BR'));
}
function productById(state,id){
  const p=state.products.find(p=>p.id===id);
  if(!p)throw new Error('Produto não encontrado.');
  return p;
}
function assertUnique(state,sku,id=0){
  if(state.products.some(p=>p.id!==id&&p.sku.toLowerCase()===sku.toLowerCase()))throw new Error('SKU já cadastrado.');
}
function createProduct(state,payload){
  const p=productFields(payload);assertUnique(state,p.sku);
  const result={...p,id:state.nextProduct++,stock:0,active:1};
  state.products.push(result);return result;
}
function updateProduct(state,id,payload){
  const p=productById(state,id),fields=productFields(payload);assertUnique(state,fields.sku,id);
  return Object.assign(p,fields);
}
function setActive(state,id,active){
  const p=productById(state,id);
  if(!active&&p.stock!==0)throw new Error('Zere o estoque antes de arquivar o produto.');
  p.active=active?1:0;return p;
}
function recordMovement(state,payload,date=new Date().toISOString()){
  const id=int(payload.product_id,'Produto',1),type=payload.type;
  if(!types.includes(type))throw new Error('Tipo de movimento inválido.');
  const quantity=int(payload.quantity,'Quantidade',1,100000),
    note=str(payload.note??'','Observação',300,true),p=productById(state,id);
  if(!p.active)throw new Error('Produto arquivado.');
  const delta=type==='entry'?quantity:-quantity;
  if(p.stock+delta<0)throw new Error('Estoque insuficiente: disponível '+p.stock+'.');
  if(p.stock+delta>1000000)throw new Error('Limite de estoque excedido.');
  const unitPrice=type==='sale'?money(payload.unit_price??p.price,'Preço de venda'):0;
  const unitCost=money(payload.unit_cost??p.cost,'Custo unitário');
  const snapshotCost=type==='entry'?unitCost:p.cost;
  if(type==='entry')p.cost=Math.round((p.stock*p.cost+quantity*unitCost)/(p.stock+quantity));
  p.stock+=delta;
  const m={id:state.nextMovement++,product_id:id,type,quantity,unit_cost:snapshotCost,unit_price:unitPrice,note,created_at:date};
  state.movements.push(m);return m;
}
function listMovements(state,{from='',to='',product_id='',type=''}={}){
  if(from)validateDate(from);
  if(to)validateDate(to);
  if(from&&to&&from>to)throw new Error('Intervalo de datas inválido.');
  if(product_id)int(Number(product_id),'Produto',1);
  if(type&&!types.includes(type))throw new Error('Tipo inválido.');
  return state.movements.filter(m=> (!from||m.created_at.slice(0,10)>=from)&&(!to||m.created_at.slice(0,10)<=to)&&(!product_id||m.product_id===Number(product_id))&&(!type||m.type===type))
    .map(m=>{const p=productById(state,m.product_id);return {...m,product_name:p.name,sku:p.sku,category:p.category}})
    .sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id-a.id);
}
function validateDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s) throw new Error('Data inválida.');
}
const isoDaysAgo = n => new Date(Date.now()-n*86400000).toISOString();
function seedDemo(db) {
  const rows=[
    ['TEC-001','Fone Bluetooth Studio','Tecnologia',8500,15990,10,48,19],
    ['TEC-002','Mouse sem fio Pro','Tecnologia',4200,8990,12,45,21],
    ['TEC-003','Hub USB-C 7 em 1','Tecnologia',6800,12990,8,24,17],
    ['OFF-001','Caderno executivo A5','Escritório',1800,3990,10,64,26],
    ['OFF-002','Kit canetas premium','Escritório',1650,3490,8,34,14],
    ['CAS-001','Garrafa térmica 750ml','Casa & Vida',4100,8990,12,40,21],
    ['CAS-002','Luminária LED de mesa','Casa & Vida',6200,11990,8,20,14],
    ['CAS-003','Organizador modular','Casa & Vida',2200,4990,10,25,16],
    ['TEC-004','Cabo USB-C 2m','Tecnologia',900,2490,15,100,60],
  ];
  for(const [sku,name,category,cost,price,minimum,stock,sold] of rows) {
    const p=createProduct(db,{sku,name,category,cost,price,minimum});
    recordMovement(db,{product_id:p.id,type:'entry',quantity:stock,note:'Estoque inicial fictício'},isoDaysAgo(29));
    let remaining=sold;
    for(let t=1;t<=4;t++){
      const qty=t===4?remaining:Math.floor(sold/4);
      remaining-=qty;
      if(qty)recordMovement(db,{product_id:p.id,type:'sale',quantity:qty,note:'Venda de demonstração'},isoDaysAgo((t*5+p.id*2)%28));
    }
  }
}
function dashboard(db, filters={}) {
  const products=listProducts(db).filter(p=>p.active);
  const movements=listMovements(db,filters);
  const sales=movements.filter(m=>m.type==='sale');
  const revenue=sales.reduce((s,m)=>s+m.quantity*m.unit_price,0);
  const cost=sales.reduce((s,m)=>s+m.quantity*m.unit_cost,0);
  const dates={}; const categories=new Map();
  sales.forEach(m=>{
    const day=m.created_at.slice(0,10);
    dates[day]??={date:day,revenue:0,cost:0};
    dates[day].revenue+=m.quantity*m.unit_price;
    dates[day].cost+=m.quantity*m.unit_cost;
    categories.set(m.category,(categories.get(m.category)??0)+m.quantity*m.unit_price);
  });
  return {revenue,cost,profit:revenue-cost,margin:revenue?(revenue-cost)/revenue*100:0,
    salesCount:sales.reduce((s,m)=>s+m.quantity,0), inventoryValue:products.reduce((s,p)=>s+p.stock*p.cost,0),
    productCount:products.length,stockCount:products.reduce((s,p)=>s+p.stock,0),
    lowStock:products.filter(p=>p.stock<=p.minimum).sort((a,b)=>(a.stock-a.minimum)-(b.stock-b.minimum)),
    daily:Object.values(dates).sort((a,b)=>a.date.localeCompare(b.date)),
    categories:[...categories].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value),
    recent:movements.slice(0,6)};
}
function csvField(value) {
  let s=String(value??'');
  // Guard spreadsheet formula injection on user-controlled string columns.
  if (typeof value==='string' && /^[=+\-@\t\r]/.test(s.trimStart())) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function exportCSV(movements) {
  const rows=[['Data UTC','SKU','Produto','Categoria','Tipo','Quantidade','Custo unitário (R$)','Preço unitário (R$)','Observação']];
  movements.forEach(m=>rows.push([m.created_at,m.sku,m.product_name,m.category,m.type,m.quantity,(m.unit_cost/100).toFixed(2),(m.unit_price/100).toFixed(2),m.note]));
  return '\uFEFF'+rows.map(r=>r.map(csvField).join(';')).join('\r\n')+'\r\n';
}

function seed(){
  const state={version:1,nextProduct:1,nextMovement:1,products:[],movements:[]};
  seedDemo(state);return state;
}
let inMemory,storageDisabled=false;
function readState(){
  try {
    const raw=storageDisabled?null:globalThis.localStorage.getItem(STORAGE_KEY);
    if(raw){
      const data=JSON.parse(raw);
      if(data?.version===1&&Array.isArray(data.products)&&Array.isArray(data.movements)&&Number.isSafeInteger(data.nextProduct)&&Number.isSafeInteger(data.nextMovement))return data;
    }
    if(!inMemory)inMemory=seed();
    return JSON.parse(JSON.stringify(inMemory));
  } catch {
    if(!inMemory)inMemory=seed();
    return JSON.parse(JSON.stringify(inMemory));
  }
}
function saveState(state){
  inMemory=JSON.parse(JSON.stringify(state));
  // When storage is disabled the demo remains functional for the current page.
  try{globalThis.localStorage.setItem(STORAGE_KEY,JSON.stringify(state));storageDisabled=false;}catch{storageDisabled=true;}
}
export function resetDemo(){
  saveState(seed());
}
export async function demoApi(path,options={}){
  const url=new URL(path,'https://demo.invalid');
  const filters=Object.fromEntries(url.searchParams.entries()),method=options.method||'GET';
  const state=readState(),route=url.pathname,payload=options.body?JSON.parse(options.body):{};
  if(method==='GET'&&route==='/products')return listProducts(state);
  if(method==='GET'&&route==='/dashboard')return dashboard(state,{from:filters.from,to:filters.to});
  if(method==='GET'&&route==='/movements')return listMovements(state,filters);
  if(method==='GET'&&route==='/movements.csv')return exportCSV(listMovements(state,filters));
  let result;
  const product=route.match(/^\/products\/(\d+)$/);
  if(method==='POST'&&route==='/products')result=createProduct(state,payload);
  else if(product&&method==='PUT')result=updateProduct(state,+product[1],payload);
  else if(product&&method==='DELETE')result=setActive(state,+product[1],false);
  else if(product&&method==='PATCH'&&typeof payload.active==='boolean')result=setActive(state,+product[1],payload.active);
  else if(method==='POST'&&route==='/movements')result=recordMovement(state,payload);
  else throw new Error('Rota não encontrada.');
  saveState(state);return result;
}
