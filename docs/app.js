import {demoApi,resetDemo} from './demo-api.js';
const $ = id => document.getElementById(id);
const brl=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
const num=n=>new Intl.NumberFormat('pt-BR').format(n);
const dateFmt=date=>new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',dateStyle:'short',timeStyle:'short'}).format(new Date(date));
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const typeName={entry:'Entrada',exit:'Saída',sale:'Venda'};
const icon={entry:'↙',exit:'↗',sale:'$'};
let csvUrl=null;
let products=[],activeView='dashboard',toastTimeout, dashboardVersion=0, movementVersion=0;
const isoDate=offset=>new Date(Date.now()-offset*86400000).toISOString().slice(0,10);
const api=demoApi;
function toast(text,error=false){clearTimeout(toastTimeout);$('toast').textContent=text;$('toast').classList.toggle('error',error);toastTimeout=setTimeout(()=>{$('toast').textContent=''},4600);}
function badge(text,type){return `<span class="badge ${type}">${escape(text)}</span>`;}
function showEmpty(container,text){container.innerHTML=`<div class="empty">${escape(text)}</div>`;}
function selectOptions(select,options){const current=select.value;select.replaceChildren(...options.map(([value,label])=>new Option(label,value)));if(options.some(([v])=>String(v)===current))select.value=current;}
function categories(){return [...new Set(products.map(p=>p.category))].sort((a,b)=>a.localeCompare(b,'pt-BR'));}
async function refreshProducts(){
  products=await api('/products');
  selectOptions($('categoryFilter'),[['','Todas as categorias'],...categories().map(c=>[c,c])]);
  $('categoryList').replaceChildren(...categories().map(c=>new Option(c,c)));
  selectOptions($('movementProduct'),[['','Todos os produtos'],...products.map(p=>[p.id,p.name+' — '+p.sku])]);
  selectOptions($('movementSelect'),products.filter(p=>p.active).map(p=>[p.id,p.name+' — '+p.sku]));
  renderProductList();
}
function range(){
  if($('period').value==='all')return {};
  if($('period').value==='custom')return {from:$('dateFrom').value,to:$('dateTo').value};
  return {from:isoDate(Number($('period').value)-1),to:isoDate(0)};
}
function query(params){return new URLSearchParams(Object.entries(params).filter(([,v])=>v)).toString();}
function metric(title,value,subtitle,symbol,emphasis=false){
 return `<article class="metric${emphasis?' emphasis':''}"><div class="metric-title">${escape(title)}<span class="metric-icon" aria-hidden="true">${escape(symbol)}</span></div><strong>${escape(value)}</strong><small>${escape(subtitle)}</small></article>`;
}
async function renderDashboard(){
  const version=++dashboardVersion;
  try{
    const d=await api('/dashboard?'+query(range()));
    if(version!==dashboardVersion)return;
    $('metrics').innerHTML=[metric('Receita de vendas',brl(d.revenue),num(d.salesCount)+' unidades vendidas','↗',true),metric('Lucro bruto',brl(d.profit),d.margin.toFixed(1).replace('.',',')+'% margem de lucro','%'),metric('Custo das vendas',brl(d.cost),'Custo registrado no momento da venda','↘'),metric('Valor do estoque',brl(d.inventoryValue),num(d.stockCount)+' unidades · '+num(d.productCount)+' produtos','□')].join('');
    salesChart(d.daily);
    const sum=d.categories.reduce((s,c)=>s+c.value,0);
    if(!sum)showEmpty($('categoryChart'),'Sem receita neste período.');
    else $('categoryChart').innerHTML=d.categories.map((c,i)=>{
      const colors=['#367c58','#70ab82','#9dcaa5','#486c59','#cadfcd'],percentage=c.value/sum*100;
      return `<div class="category-row"><div class="category-label"><span>${escape(c.name)}</span><strong>${brl(c.value)} · ${percentage.toFixed(0)}%</strong></div><svg viewBox="0 0 100 3" preserveAspectRatio="none" role="img" aria-label="${escape(c.name)}: ${percentage.toFixed(0)}%"><rect width="100" height="3" rx="1.5" fill="#e8efe8"/><rect width="${percentage}" height="3" rx="1.5" fill="${colors[i%colors.length]}"/></svg></div>`;
    }).join('');
    if(!d.recent.length)showEmpty($('recentMovements'),'Nenhuma movimentação neste período.');
    else $('recentMovements').innerHTML=d.recent.map(m=>`<div class="recent-row"><div class="recent-left"><span class="movement-icon ${m.type}">${icon[m.type]}</span><div><strong>${escape(m.product_name)}</strong><small>${typeName[m.type]} · ${escape(dateFmt(m.created_at))}</small></div></div><div class="recent-right"><strong>${m.type==='entry'?'+':'−'}${num(m.quantity)} un.</strong><small>${m.type==='sale'?brl(m.quantity*m.unit_price):escape(m.sku)}</small></div></div>`).join('');
    $('lowBadge').textContent=d.lowStock.length+' '+(d.lowStock.length===1?'item':'itens');
    if(!d.lowStock.length)showEmpty($('lowStock'),'✓ Nenhum produto abaixo do estoque mínimo.');
    else $('lowStock').innerHTML=d.lowStock.map(p=>`<div class="low-row"><div><strong>${escape(p.name)}</strong><small>${escape(p.sku)} · Mín. ${num(p.minimum)} un.</small></div><div class="stock-number"><strong>${num(p.stock)} un.</strong><small>${p.stock===0?'Sem estoque':'Repor estoque'}</small></div></div>`).join('');
  }catch(e){if(version===dashboardVersion)toast(e.message,true);}
}
function salesChart(days){
  const container=$('salesChart');
  if(!days.length){showEmpty(container,'Sem vendas no período selecionado.');return;}
  // Group into evenly sized ranges for readable dense histories.
  if(days.length>28){
    const group=Math.ceil(days.length/28),arr=[];
    for(let i=0;i<days.length;i+=group){
      const slice=days.slice(i,i+group);arr.push({date:slice[0].date,end:slice.at(-1).date,revenue:slice.reduce((s,d)=>s+d.revenue,0),cost:slice.reduce((s,d)=>s+d.cost,0)});
    }
    days=arr;
  }
  const W=600,H=230,L=48,R=10,T=13,B=30,plotW=W-L-R,plotH=H-T-B;
  let max=Math.max(...days.flatMap(d=>[d.revenue,d.cost]),1);max=Math.ceil(max/10000)*10000;
  const step=plotW/days.length,bw=Math.min(18,step*.34);
  let svg=`<svg viewBox="0 0 ${W} ${H}" role="img"><title>Receita e custo por data de venda (BRL)</title>`;
  for(let i=0;i<=4;i++){
    const y=T+plotH*i/4,value=max*(1-i/4);
    svg+=`<line class="axis" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+4}" text-anchor="end">${new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(value/100)}</text>`;
  }
  for(const [i,d] of days.entries()){
    const x=L+step*i+step/2,rev=plotH*d.revenue/max,cost=plotH*d.cost/max;
    const label=d.date.slice(8,10)+'/'+d.date.slice(5,7);
    svg+=`<rect class="rev" x="${x-bw-1}" y="${T+plotH-rev}" width="${bw}" height="${rev}" rx="3"><title>${escape(label)}: receita ${brl(d.revenue)}</title></rect><rect class="cost" x="${x+1}" y="${T+plotH-cost}" width="${bw}" height="${cost}" rx="3"><title>${escape(label)}: custo ${brl(d.cost)}</title></rect>`;
    if(days.length<=12||i%Math.ceil(days.length/10)===0||i===days.length-1)svg+=`<text x="${x}" y="${H-9}" text-anchor="middle">${label}</text>`;
  }
  container.innerHTML=svg+'</svg>';
}
function renderProductList(){
  const q=$('productSearch').value.trim().toLocaleLowerCase('pt-BR'),category=$('categoryFilter').value,state=$('productState').value;
  const filtered=products.filter(p=>(!q||(p.name+' '+p.sku).toLocaleLowerCase('pt-BR').includes(q))&&(!category||p.category===category)
    &&(state==='all'||state==='active'&&p.active||state==='archived'&&!p.active||state==='low'&&p.active&&p.stock<=p.minimum));
  $('productRows').innerHTML=filtered.length?filtered.map(p=>`<tr><td><strong>${escape(p.name)}</strong><small>${escape(p.sku)}</small></td><td>${escape(p.category)}</td><td><strong>${num(p.stock)}</strong> un.<small>Mín.: ${num(p.minimum)}</small></td><td>${brl(p.cost)}</td><td>${brl(p.price)}</td><td>${!p.active?badge('Arquivado','neutral'):p.stock<=p.minimum?badge(p.stock===0?'Sem estoque':'Estoque baixo','warning'):badge('Disponível','success')}</td><td><div class="row-actions">${p.active?`<button data-edit="${p.id}">Editar</button><button data-move="${p.id}">Mover</button><button class="archive" data-archive="${p.id}">Arquivar</button>`:`<button data-restore="${p.id}">Restaurar</button>`}</div></td></tr>`).join(''):'<tr><td colspan="7" class="empty">Nenhum produto encontrado.</td></tr>';
  $('productCount').textContent=num(filtered.length)+' produto(s) encontrado(s).';
}
function movementParams(){return {from:$('movementFrom').value,to:$('movementTo').value,product_id:$('movementProduct').value,type:$('movementType').value};}
async function renderMovements(){
  const version=++movementVersion;
  const params=query(movementParams());
  try {
    const movements=await api('/movements?'+params);if(version!==movementVersion)return;
    const csv=await api('/movements.csv?'+params);if(version!==movementVersion)return;
    if(csvUrl)URL.revokeObjectURL(csvUrl);
    csvUrl=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));$('exportCsv').href=csvUrl;
    $('movementRows').innerHTML=movements.length?movements.map(m=>`<tr><td>${escape(dateFmt(m.created_at))}</td><td><strong>${escape(m.product_name)}</strong><small>${escape(m.sku)}</small></td><td>${badge(typeName[m.type],m.type==='entry'?'success':m.type==='exit'?'danger':'neutral')}</td><td class="delta ${m.type==='entry'?'plus':'minus'}">${m.type==='entry'?'+':'−'}${num(m.quantity)} un.</td><td>${brl(m.unit_cost)}</td><td>${m.type==='sale'?brl(m.unit_price):'—'}</td><td class="note-cell">${escape(m.note)||'—'}</td></tr>`).join(''):'<tr><td colspan="7" class="empty">Nenhuma movimentação encontrada.</td></tr>';
    $('movementCount').textContent=num(movements.length)+' movimentação(ões) encontrada(s).';
  }catch(e){if(version===movementVersion)toast(e.message,true);}
}
function showView(view){
  activeView=view;
  for(const v of ['dashboard','products','movements'])$('view-'+v).hidden=v!==view;
  document.querySelectorAll('[data-view]').forEach(el=>{el.classList.toggle('active',el.dataset.view===view);if(el.dataset.view===view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  $('breadcrumb').textContent={dashboard:'Visão geral',products:'Produtos',movements:'Movimentações'}[view];
  if(view==='dashboard')renderDashboard();if(view==='products')renderProductList();if(view==='movements')renderMovements();
}
function openProduct(p=null){
  $('productForm').reset();$('productForm').querySelector('.dialog-error').textContent='';
  $('productId').value=p?.id||'';$('productTitle').textContent=p?'Editar produto':'Novo produto';
  $('productName').value=p?.name||'';$('productSku').value=p?.sku||'';$('productCategory').value=p?.category||'';
  $('productCost').value=p?p.cost/100:0;$('productPrice').value=p?p.price/100:0;$('productMinimum').value=p?.minimum??5;
  $('productDialog').showModal();$('productName').focus();
}
function movementDefaults(){
  const p=products.find(p=>p.id===Number($('movementSelect').value));
  const type=$('movementKind').value;
  $('stockHint').textContent=p?'Estoque disponível: '+num(p.stock)+' unidades':'Nenhum produto selecionado.';
  $('unitCostLabel').hidden=type!=='entry';$('unitPriceLabel').hidden=type!=='sale';
  $('movementCost').required=type==='entry';$('movementPrice').required=type==='sale';
  if(p){$('movementCost').value=p.cost/100;$('movementPrice').value=p.price/100;}
}
function openMovement(id){
 if(!products.some(p=>p.active)){toast('Cadastre um produto primeiro.',true);return;}
 $('movementForm').reset();$('movementForm').querySelector('.dialog-error').textContent='';
 if(id)$('movementSelect').value=id;
 movementDefaults();$('movementDialog').showModal();
}
async function afterChange(message){
  await refreshProducts();if(activeView==='dashboard')renderDashboard();if(activeView==='movements')renderMovements();toast(message);
}
async function productSubmit(e){
 e.preventDefault();const form=e.currentTarget,btn=form.querySelector('[type=submit]'),id=$('productId').value;
 const payload={name:$('productName').value,sku:$('productSku').value,category:$('productCategory').value,cost:Math.round(Number($('productCost').value)*100),price:Math.round(Number($('productPrice').value)*100),minimum:Number($('productMinimum').value)};
 btn.disabled=true;try{await api('/products'+(id?'/'+id:''),{method:id?'PUT':'POST',body:JSON.stringify(payload)});$('productDialog').close();await afterChange(id?'Produto atualizado.':'Produto cadastrado.');}
 catch(err){form.querySelector('.dialog-error').textContent=err.message;}finally{btn.disabled=false;}
}
async function movementSubmit(e){
 e.preventDefault();const form=e.currentTarget,btn=form.querySelector('[type=submit]');
 const type=$('movementKind').value,payload={product_id:Number($('movementSelect').value),type,quantity:Number($('movementQty').value),note:$('movementNote').value};
 if(type==='entry')payload.unit_cost=Math.round(Number($('movementCost').value)*100);
 if(type==='sale')payload.unit_price=Math.round(Number($('movementPrice').value)*100);
 btn.disabled=true;try{await api('/movements',{method:'POST',body:JSON.stringify(payload)});$('movementDialog').close();await afterChange('Movimentação registrada.');}
 catch(err){form.querySelector('.dialog-error').textContent=err.message;}finally{btn.disabled=false;}
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');if(!el)return;
 const d=el.dataset;
 if(d.view)showView(d.view);
 if(d.goto)showView(d.goto);
 if(d.open==='product')openProduct();
 if(d.open==='movement')openMovement();
 if(d.close)$(d.close).close();
 if(d.edit)openProduct(products.find(p=>p.id===+d.edit));
 if(d.move)openMovement(d.move);
 if(d.archive||d.restore){
   const p=products.find(p=>p.id===Number(d.archive||d.restore));
   if(d.archive&&!window.confirm('Arquivar '+p.name+'? O histórico será preservado. O estoque precisa estar zerado.'))return;
   el.disabled=true;
   try{await api('/products/'+p.id,d.archive?{method:'DELETE'}:{method:'PATCH',body:JSON.stringify({active:true})});await afterChange(d.archive?'Produto arquivado.':'Produto restaurado.');}
   catch(err){toast(err.message,true);el.disabled=false;}
 }
});
$('productForm').addEventListener('submit',productSubmit);$('movementForm').addEventListener('submit',movementSubmit);
for(const id of ['productSearch','categoryFilter','productState'])$(id).addEventListener(id==='productSearch'?'input':'change',renderProductList);
$('period').addEventListener('change',()=>{$('customDates').hidden=$('period').value!=='custom';renderDashboard();});
for(const id of ['dateFrom','dateTo'])$(id).addEventListener('change',renderDashboard);
for(const id of ['movementProduct','movementType','movementFrom','movementTo'])$(id).addEventListener('change',renderMovements);
for(const id of ['movementSelect','movementKind'])$(id).addEventListener('change',movementDefaults);
$('dateToday').textContent=new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',year:'numeric'}).format(new Date());
$('dateFrom').value=isoDate(29);$('dateTo').value=isoDate(0);
$('resetDemo').addEventListener('click',async()=>{if(!window.confirm('Restaurar os dados fictícios? As alterações deste navegador serão apagadas.'))return;try{resetDemo();await afterChange('Dados demo restaurados.');}catch(err){toast(err.message,true);}});
try{await refreshProducts();await renderDashboard();}catch(err){toast(err.message,true);}
