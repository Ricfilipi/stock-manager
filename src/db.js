import { DatabaseSync } from 'node:sqlite';

export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function openDatabase(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products(
      id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL, category TEXT NOT NULL, cost INTEGER NOT NULL CHECK(cost >= 0),
      price INTEGER NOT NULL CHECK(price >= 0), minimum INTEGER NOT NULL CHECK(minimum >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS movements(
      id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
      type TEXT NOT NULL CHECK(type IN ('entry','exit','sale')),
      quantity INTEGER NOT NULL CHECK(quantity > 0), unit_cost INTEGER NOT NULL CHECK(unit_cost >= 0),
      unit_price INTEGER NOT NULL CHECK(unit_price >= 0), note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS movement_date_idx ON movements(created_at);
  `);
  return db;
}
const str = (v, name, max = 100, allowEmpty = false) => {
  if (typeof v !== 'string' || (!allowEmpty && !v.trim()) || v.trim().length > max) throw new AppError(name + ' inválido.');
  return v.trim();
};
const int = (v, name, min = 0, max = 100000000) => {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw new AppError(name + ' inválido.');
  return v;
};
const money = (v, name) => int(v, name, 0, 100000000);
const productFields = p => ({
  sku: str(p.sku, 'SKU', 32), name: str(p.name, 'Nome', 100), category: str(p.category, 'Categoria', 60),
  cost: money(p.cost, 'Custo'), price: money(p.price, 'Preço'), minimum: int(p.minimum, 'Estoque mínimo', 0, 100000)
});
export function listProducts(db) { return db.prepare('SELECT * FROM products ORDER BY active DESC, name COLLATE NOCASE').all(); }
export function productById(db,id) {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(id);
  if (!p) throw new AppError('Produto não encontrado.', 404);
  return p;
}
function assertUnique(db, sku, id = 0) {
  if (db.prepare('SELECT id FROM products WHERE sku=? COLLATE NOCASE AND id<>?').get(sku,id)) throw new AppError('SKU já cadastrado.',409);
}
export function createProduct(db, payload) {
  const p = productFields(payload);
  assertUnique(db,p.sku);
  const r=db.prepare('INSERT INTO products(sku,name,category,cost,price,minimum) VALUES(?,?,?,?,?,?)').run(p.sku,p.name,p.category,p.cost,p.price,p.minimum);
  return productById(db, Number(r.lastInsertRowid));
}
export function updateProduct(db, id, payload) {
  productById(db,id);
  const p=productFields(payload); assertUnique(db,p.sku,id);
  db.prepare('UPDATE products SET sku=?,name=?,category=?,cost=?,price=?,minimum=? WHERE id=?').run(p.sku,p.name,p.category,p.cost,p.price,p.minimum,id);
  return productById(db,id);
}
export function setActive(db,id,active) {
  const p=productById(db,id);
  if (!active && p.stock !== 0) throw new AppError('Zere o estoque antes de arquivar o produto.',409);
  db.prepare('UPDATE products SET active=? WHERE id=?').run(active?1:0,id);
  return productById(db,id);
}
export function recordMovement(db,payload, date = new Date().toISOString()) {
  const id=int(payload.product_id,'Produto',1);
  const type=payload.type;
  if (!['entry','exit','sale'].includes(type)) throw new AppError('Tipo de movimento inválido.');
  const quantity=int(payload.quantity,'Quantidade',1,100000);
  const note=str(payload.note ?? '', 'Observação', 300, true);
  db.exec('BEGIN IMMEDIATE');
  try {
    const p=productById(db,id);
    if (!p.active) throw new AppError('Produto arquivado.',409);
    const delta=type==='entry'?quantity:-quantity;
    if (p.stock+delta<0) throw new AppError('Estoque insuficiente: disponível '+p.stock+'.',409);
    if (p.stock+delta>1000000) throw new AppError('Limite de estoque excedido.');
    const unitPrice=type==='sale'?money(payload.unit_price ?? p.price,'Preço de venda'):0;
    const unitCost=money(payload.unit_cost ?? p.cost,'Custo unitário');
    // On entry, listed cost can change according to the actual purchase. Weighted-average valuation.
    const nextCost = type==='entry' ? Math.round((p.stock*p.cost+quantity*unitCost)/(p.stock+quantity)) : p.cost;
    db.prepare('UPDATE products SET stock=stock+?, cost=? WHERE id=?').run(delta,nextCost,id);
    // For sales/outgoing, preserve average cost at the moment of the transaction; allow sale prices, not cost overrides.
    const snapshotCost=type==='entry'?unitCost:p.cost;
    const r=db.prepare('INSERT INTO movements(product_id,type,quantity,unit_cost,unit_price,note,created_at) VALUES(?,?,?,?,?,?,?)').run(id,type,quantity,snapshotCost,unitPrice,note,date);
    db.exec('COMMIT');
    return db.prepare('SELECT * FROM movements WHERE id=?').get(Number(r.lastInsertRowid));
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
export function listMovements(db, {from='',to='',product_id='',type=''} = {}) {
  const clauses=[], args=[];
  if (from) {validateDate(from); clauses.push('m.created_at >= ?');args.push(from+'T00:00:00.000Z');}
  if (to) {validateDate(to); clauses.push('m.created_at <= ?');args.push(to+'T23:59:59.999Z');}
  if (from && to && from>to) throw new AppError('Intervalo de datas inválido.');
  if (product_id) {clauses.push('p.id=?'); args.push(int(Number(product_id),'Produto',1));}
  if (type) {if (!['entry','exit','sale'].includes(type)) throw new AppError('Tipo inválido.'); clauses.push('m.type=?');args.push(type);}
  return db.prepare(`SELECT m.*,p.name AS product_name,p.sku,p.category FROM movements m JOIN products p ON p.id=m.product_id ${clauses.length?'WHERE '+clauses.join(' AND '):''} ORDER BY m.created_at DESC,m.id DESC`).all(...args);
}
function validateDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s) throw new AppError('Data inválida.');
}
const isoDaysAgo = n => new Date(Date.now()-n*86400000).toISOString();
export function seedDemo(db) {
  if (db.prepare('SELECT COUNT(*) n FROM products').get().n) return;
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
export function dashboard(db, filters={}) {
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
export function exportCSV(movements) {
  const rows=[['Data UTC','SKU','Produto','Categoria','Tipo','Quantidade','Custo unitário (R$)','Preço unitário (R$)','Observação']];
  movements.forEach(m=>rows.push([m.created_at,m.sku,m.product_name,m.category,m.type,m.quantity,(m.unit_cost/100).toFixed(2),(m.unit_price/100).toFixed(2),m.note]));
  return '\uFEFF'+rows.map(r=>r.map(csvField).join(';')).join('\r\n')+'\r\n';
}
