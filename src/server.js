import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openDatabase,seedDemo,createProduct,updateProduct,setActive,listProducts,recordMovement,listMovements,dashboard,exportCSV,AppError} from './db.js';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const assets={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/favicon.svg':'favicon.svg'};
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('Envie JSON.',415);
  const chunks=[];let bytes=0;
  for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)throw new AppError('Corpo muito grande.',413); chunks.push(chunk);}
  try { const p=JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!p || Array.isArray(p) || typeof p!=='object')throw new Error(); return p; }
  catch {throw new AppError('JSON inválido.');}
}
export function createServer(db) {
  return http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'");
    try {
      // Local-only demo: reject arbitrary Host values to stop DNS rebinding.
      const host=(req.headers.host||'').toLowerCase();
      if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(host))throw new AppError('Host não autorizado.',403);
      const u=new URL(req.url,'http://localhost');
      const filters=Object.fromEntries(u.searchParams.entries());
      const {pathname}=u, method=req.method;
      if(!['GET','HEAD'].includes(method)&&req.headers.origin){
        let origin;try{origin=new URL(req.headers.origin)}catch{throw new AppError('Origem não autorizada.',403);}
        if(origin.protocol!=='http:'||origin.host.toLowerCase()!==host)throw new AppError('Origem não autorizada.',403);
      }
      if (method==='GET' && assets[pathname]) {
        const file=assets[pathname]; const data=await fs.readFile(path.join(publicDir,file));
        res.writeHead(200,{'Content-Type':types[path.extname(file)]});res.end(data);return;
      }
      if(method==='GET'&&pathname==='/api/products')return json(res,200,listProducts(db));
      if(method==='POST'&&pathname==='/api/products')return json(res,201,createProduct(db,await body(req)));
      const product=pathname.match(/^\/api\/products\/(\d+)$/);
      if(product && method==='PUT')return json(res,200,updateProduct(db,+product[1],await body(req)));
      if(product && method==='DELETE')return json(res,200,setActive(db,+product[1],false));
      if(product && method==='PATCH'){
        const b=await body(req);
        if (typeof b.active!=='boolean') throw new AppError('Estado inválido.');
        return json(res,200,setActive(db,+product[1],b.active));
      }
      if(method==='POST'&&pathname==='/api/movements')return json(res,201,recordMovement(db,await body(req)));
      if(method==='GET'&&pathname==='/api/movements')return json(res,200,listMovements(db,filters));
      if(method==='GET'&&pathname==='/api/dashboard')return json(res,200,dashboard(db,{from:filters.from,to:filters.to}));
      if(method==='GET'&&pathname==='/api/movements.csv'){
        const csv=exportCSV(listMovements(db,filters));
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="movimentos.csv"','Cache-Control':'no-store'});
        return res.end(csv);
      }
      json(res,404,{error:'Rota não encontrada.'});
    } catch (e) {
      if(res.headersSent){res.end();return;}
      if(!(e instanceof AppError)) console.error(e);
      json(res,e instanceof AppError?e.status:500,{error:e instanceof AppError?e.message:'Erro inesperado.'});
    }
  });
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const dbPath=process.env.DB_PATH || path.resolve('data/stock.sqlite');
  if(dbPath!==':memory:') await fs.mkdir(path.dirname(dbPath),{recursive:true});
  const db=openDatabase(dbPath); if(process.env.DEMO_SEED!=='0')seedDemo(db);
  const server=createServer(db);
  const host=process.env.HOST || '127.0.0.1',port=Number(process.env.PORT||3000);
  server.listen(port,host,()=>console.log('Stock Manager: http://'+host+':'+server.address().port));
  const close=()=>server.close(()=>{db.close();process.exit(0);});
  process.once('SIGTERM',close);process.once('SIGINT',close);
}
