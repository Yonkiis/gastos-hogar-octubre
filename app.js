const SB_URL='https://xnexfqbcxvrloirhrteo.supabase.co',SB_KEY='sb_publishable_S50gnzXMiYfh0O3IyqM6DQ_Kjqvdhlp';
const db=window.supabase.createClient(SB_URL,SB_KEY,
 {auth:{persistSession:true,autoRefreshToken:true,storageKey:'gastos-hogar-v3'}}
);

let expenses=[];let settlements=[];
let incomes={toto:0,rocio:0};
// Fechas siempre en hora local (Argentina), nunca en UTC
const pad=n=>String(n).padStart(2,'0');
const localDay=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const localMonth=d=>d.getFullYear()+'-'+pad(d.getMonth()+1);
const todayISO=()=>localDay(new Date());
let currentMonth=localMonth(new Date());
let editingId=null;
let incomeHistoryRows=[];
// Usuario que inició sesión: se detecta solo (Toto o Rocío) con la tabla household_members
let me={id:null,name:null};
let personal=[],pEditingId=null;

const $=id=>document.getElementById(id);
const login=$('login'),app=$('app'),email=$('email'),password=$('password'),loginForm=$('loginForm'),loginMsg=$('loginMsg');
const incomeForm=$('incomeForm'),incomeMsg=$('incomeMsg'),incomeSummary=$('incomeSummary'),incomeHistory=$('incomeHistory'),modifyIncome=$('modifyIncome');
const totoIncome=$('totoIncome'),rocioIncome=$('rocioIncome');
const expenseForm=$('expenseForm'),expenseMsg=$('expenseMsg');
const date=$('date'),dateDisplay=$('dateDisplay'),editDateDisplay=$('editDateDisplay'),category=$('category'),amount=$('amount'),detail=$('detail'),paidBy=$('paidBy');
const list=$('list'),count=$('count'),totalEl=$('total'),balance=$('balance'),logout=$('logout');
const monthPicker=$('monthPicker'),monthTitle=$('monthTitle'),expenseTitle=$('expenseTitle'),historyTitle=$('historyTitle');
const editBox=$('editBox'),editDate=$('editDate'),editCategory=$('editCategory'),editAmount=$('editAmount'),editDetail=$('editDetail'),editPaidBy=$('editPaidBy'),cancelEdit=$('cancelEdit');

const money=n=>'$'+Math.round(Number(n)||0).toLocaleString('es-AR');
const percent=n=>Number(n||0).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
const parse=v=>{const t=String(v||'').replace(/[^0-9,]/g,'');const [i,d='']=t.split(',');return Math.round(Number((i||'0')+'.'+(d.slice(0,2)||'0')))||0};
const monthName=m=>new Date(m+'-01T12:00:00').toLocaleDateString('es-AR',{month:'long',year:'numeric'});
const monthRange=m=>({start:m+'-01',end:localDay(new Date(Number(m.slice(0,4)),Number(m.slice(5,7)),0))});
// Traduce los errores más comunes de Supabase al español
function errorText(err){
 const m=String(err?.message||err||'');
 if(/invalid login credentials/i.test(m))return 'Correo o contraseña incorrectos.';
 if(/email not confirmed/i.test(m))return 'El correo todavía no fue confirmado.';
 if(/failed to fetch|network|load failed/i.test(m))return 'Sin conexión. Revisá internet e intentá de nuevo.';
 if(/jwt|session|token/i.test(m))return 'La sesión venció. Cerrá sesión y volvé a ingresar.';
 if(/row-level security|permission denied/i.test(m))return 'No tenés permiso para realizar esta acción.';
 if(/rate limit|too many/i.test(m))return 'Demasiados intentos. Esperá unos minutos.';
 return 'Ocurrió un error: '+m;
}
function formatField(el){const t=el.value.replace(/[^0-9,]/g,'');if(!t){el.value='';return}const k=t.indexOf(',');const i=(k<0?t:t.slice(0,k)).replace(/,/g,'');const d=k<0?null:t.slice(k+1).replace(/,/g,'').slice(0,2);el.value='$'+Number(i||'0').toLocaleString('es-AR')+(d!==null?','+d:'')}
function prettyDate(v){return v?"📅 "+new Date(v+"T12:00:00").toLocaleDateString("es-AR",{weekday:"short",day:"numeric",month:"long"}).replace(/^./,x=>x.toUpperCase()):"📅 Elegir fecha"}function syncDateDisplay(){if(dateDisplay)dateDisplay.textContent=prettyDate(date.value)}function setMonth(m){currentMonth=m;['incomeMsg','expenseMsg','editMsg','personalMsg','inboxMsg'].forEach(id=>{const el=$(id);if(el)el.textContent=''});monthPicker.value=m;monthTitle.textContent=monthName(m).split(' ')[0];$('monthBarText').textContent=monthName(m).replace(' de ',' ');historyTitle.textContent='Gastos de '+monthName(m).split(' ')[0];const r=monthRange(m);date.min=r.start;date.max=r.end;const t=todayISO();date.value=(t>=r.start&&t<=r.end)?t:r.start;syncDateDisplay();setPersonalMonth(m);loadMonth()}
function resetEdit(){editingId=null;editBox.classList.add('hide')}
async function loadIncome(){
 const m0=currentMonth;
 const r=await db.from('household_incomes').select('*').eq('month_key',currentMonth).maybeSingle();
 if(m0!==currentMonth)return;
 if(r.error){incomeMsg.textContent=errorText(r.error);return}
 incomes={toto:Number(r.data?.toto_income)||0,rocio:Number(r.data?.rocio_income)||0};
 totoIncome.value=incomes.toto?money(incomes.toto):'';
 rocioIncome.value=incomes.rocio?money(incomes.rocio):'';
 const hasIncome=!!r.data && (incomes.toto>0 || incomes.rocio>0);
 incomeForm.classList.toggle('hide',hasIncome);
 modifyIncome.classList.toggle('hide',!hasIncome);
 const h=await db.from('household_income_history').select('*').eq('month_key',currentMonth).order('modified_at',{ascending:false});
 if(m0!==currentMonth)return;
 incomeHistoryRows=h.error?[]:(h.data||[]);
 if(h.error) incomeHistory.innerHTML='';
 renderIncome();
 renderIncomeHistory();
}
async function loadExpenses(){
 const m0=currentMonth,rr=monthRange(currentMonth);
 const r=await db.from('household_expenses').select('*').gte('expense_date',rr.start).lte('expense_date',rr.end).order('expense_date',{ascending:false}).order('created_at',{ascending:false});
 if(m0!==currentMonth)return;
 if(r.error){expenseMsg.textContent=errorText(r.error);return}
 expenses=r.data||[];
 const st=await db.from('household_settlements').select('*').gte('settle_date',rr.start).lte('settle_date',rr.end).order('settle_date');
 if(m0!==currentMonth)return;
 settlements=st.error?[]:(st.data||[]);
 render();loadTrend()
}
async function loadMonth(){resetEdit();resetPersonalEdit();await Promise.all([loadIncome(),loadExpenses(),loadPersonal(),loadInbox()])}
function renderIncome(){
 const totalIncome=incomes.toto+incomes.rocio;
 if(!totalIncome){renderMyMonth();incomeSummary.innerHTML='<b>Cargá los dos sueldos para calcular automáticamente el porcentaje de cada uno.</b>';balance.innerHTML='';balance.classList.add('hide');return}
 balance.classList.remove('hide');
 const tp=incomes.toto/totalIncome*100,rp=incomes.rocio/totalIncome*100;
 incomeSummary.innerHTML='<div class="split" role="img" aria-label="Toto aporta '+percent(tp)+' y Rocío '+percent(rp)+'">'+
  '<div class="splitBar"><i class="t" style="width:'+tp+'%"></i><i class="r" style="width:'+rp+'%"></i></div>'+
  '<div class="splitLegend"><div><span class="name t">Toto · '+percent(tp)+'</span><span class="amt">'+money(incomes.toto)+'</span></div>'+
  '<div><span class="name r">Rocío · '+percent(rp)+'</span><span class="amt">'+money(incomes.rocio)+'</span></div></div>'+
  '<div class="meta" style="text-align:center;margin-top:10px">Entre los dos: '+money(totalIncome)+'</div></div>';
 renderBalance(expenses.reduce((s,x)=>s+(Number(x.amount)||0),0));renderMyMonth()
}
function renderIncomeHistory(){
 if(!incomeHistory)return;
 if(!incomeHistoryRows.length){incomeHistory.innerHTML='';return}
 const rows=incomeHistoryRows.map(x=>{
  const when=new Date(x.modified_at).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'});
  return '<div style="margin-top:8px"><b>'+when+'</b> · Toto '+money(x.toto_income)+' · Rocío '+money(x.rocio_income)+'</div>';
 }).join('');
 incomeHistory.innerHTML='<div style="margin-top:12px"><b>Registro de modificaciones</b>'+rows+'</div>';
}

// Tarjeta plegable: se ve el resumen y al tocar se despliega el detalle
function collapsible(summaryEls,bodyEls,label){
 const d=document.createElement('details');d.className='expense';
 const sm=document.createElement('summary');sm.setAttribute('aria-label',label);
 const main=document.createElement('div');main.className='sumMain';main.append(...summaryEls);
 const chev=document.createElement('span');chev.className='chev';chev.setAttribute('aria-hidden','true');chev.textContent='⌄';
 sm.append(main,chev);
 const body=document.createElement('div');body.className='expBody';body.append(...bodyEls);
 d.append(sm,body);return d;
}
function render(){
 list.innerHTML='';let total=0;
 expenses.forEach(x=>{
  const av=Number(x.amount)||0;total+=av;
  const top=document.createElement('div');top.className='top';
  const c=document.createElement('b');c.textContent=x.category;
  const a=document.createElement('b');a.textContent=money(av);top.append(c,a);
  const det=document.createElement('div');det.className='detail';det.textContent=x.description||'Sin detalle';
  const meta=document.createElement('div');meta.className='meta';meta.append(prettyDate(x.expense_date).replace('📅 ','')+' · Pagó ');
  const who=document.createElement('span');who.className='who '+(x.paid_by==='Toto'?'toto':'rocio');who.textContent=x.paid_by;meta.append(who);
  const ti=incomes.toto+incomes.rocio,parts=document.createElement('div');parts.className='meta';
  parts.textContent=(ti||SPLITS[x.split])?(SPLITS[x.split]?SPLITS[x.split]+'. ':'')+'Parte Toto: '+money(totoPart(x))+' · Parte Rocío: '+money(av-totoPart(x)):'Cargá los sueldos para calcular las partes.';
  const actions=document.createElement('div');actions.style.marginTop='10px';
  const edit=document.createElement('button');edit.className='editBtn';edit.textContent='Editar';edit.onclick=()=>startEdit(x);
  const del=document.createElement('button');del.className='delete';del.textContent='Eliminar';del.style.marginLeft='8px';
  del.onclick=async()=>{if(!confirm('¿Eliminar este gasto?'))return;const r=await db.from('household_expenses').delete().eq('id',x.id);if(r.error){expenseMsg.textContent=errorText(r.error);return}await loadExpenses()};
  actions.append(edit,del);list.append(collapsible([top,meta],[det,parts,actions],x.category+' '+money(av)+', ver detalle'));
 });
 renderCatChart();
 count.textContent=expenses.length+(expenses.length===1?' gasto':' gastos');totalEl.textContent=money(total);renderBalance(total);renderMyMonth()
}
// Cuánto de un gasto le toca a Toto, según cómo se divide. Sin dato, se reparte por sueldo.
const SPLITS={mitad:'Mitad y mitad',toto:'Le toca todo a Toto',rocio:'Le toca todo a Rocío'};
function totoPart(x){const v=Number(x.amount)||0,ti=incomes.toto+incomes.rocio;if(x.split==='mitad')return v/2;if(x.split==='toto')return v;if(x.split==='rocio')return 0;return ti?v*incomes.toto/ti:0}
// Elegir la división: solo si la base ya tiene esa columna (si no, todo queda como antes).
let splitReady=false,splitTouched=false;
const HALF_CATS=['Alquiler','Servicios'],NEW_CATS=['Alquiler','Servicios','Salidas','Farmacia','Mascotas'];
function proposeSplit(){if(!splitTouched)$('split').value=HALF_CATS.includes(category.value)?'mitad':'sueldo'}
async function loadSplit(){
 if(splitReady)return;
 const r=await db.from('household_expenses').select('split').limit(1);
 if(r.error)return;
 splitReady=true;
 ['splitField','editSplitField'].forEach(id=>$(id).classList.remove('hide'));
 [category,editCategory].forEach(sel=>NEW_CATS.forEach(c=>{if(![...sel.options].some(o=>o.value===c))sel.add(new Option(c),sel.options[sel.options.length-2])}));
 NEW_CATS.forEach(c=>{if(!SHARED_CATS.includes(c))SHARED_CATS.splice(SHARED_CATS.length-2,0,c)});
 category.addEventListener('change',proposeSplit);
 $('split').addEventListener('change',()=>{splitTouched=true});
 proposeSplit();
}
function renderBalance(total){
 const ti=incomes.toto+incomes.rocio;if(!ti){balance.innerHTML='<b>Faltan los sueldos del mes.</b>';return}
 const totoShare=expenses.reduce((s,x)=>s+totoPart(x),0);let totoPaid=0,rocioPaid=0;
 expenses.forEach(x=>{const v=Number(x.amount)||0;if(x.paid_by==='Toto')totoPaid+=v;if(x.paid_by==='Rocío')rocioPaid+=v});
 const sR2T=settlements.filter(z=>z.from_name==='Rocío').reduce((a,z)=>a+Number(z.amount),0);
 const sT2R=settlements.filter(z=>z.from_name==='Toto').reduce((a,z)=>a+Number(z.amount),0);
 const diff=totoPaid-totoShare-sR2T+sT2R;
 let verdict=Math.round(diff)===0?'<div class="verdict even">Están a mano 🤝</div>':(diff>0?'<div class="verdict">Rocío le debe a Toto '+money(diff)+'</div>':'<div class="verdict">Toto le debe a Rocío '+money(-diff)+'</div>');
 let html=verdict+'<hr><div class="line"><span>Total de gastos</span><b>'+money(total)+'</b></div>'+
 '<div class="line"><span>Toto debería pagar</span><b>'+money(totoShare)+'</b></div>'+
 '<div class="line"><span>Rocío debería pagar</span><b>'+money(total-totoShare)+'</b></div>'+
 '<div class="line"><span>Toto pagó realmente</span><b>'+money(totoPaid)+'</b></div>'+
 '<div class="line"><span>Rocío pagó realmente</span><b>'+money(rocioPaid)+'</b></div>';
 if(settlements.length){
  html+='<hr><div class="settleTitle">Pagos entre ustedes</div>'+settlements.map(z=>'<div class="settleRow"><span>'+esc(z.from_name)+' le pagó a '+esc(z.to_name)+' <b>'+money(z.amount)+'</b><small>'+esc(prettyDate(z.settle_date).replace('📅 ',''))+'</small></span><button type="button" class="settleUndo" data-undo="'+esc(z.id)+'">Deshacer</button></div>').join('');
 }
 if(Math.round(diff)!==0){
  const from=diff>0?'Rocío':'Toto',to=diff>0?'Toto':'Rocío',amt=Math.round(Math.abs(diff));
  html+='<button type="button" class="settleBtn" data-settle="'+from+'|'+to+'|'+amt+'">✓ Ya '+(from==='Rocío'?'le pagó Rocío':'le pagó Toto')+' '+money(amt)+'</button>';
 }
 
 balance.innerHTML=html
}
function startEdit(x){
 editingId=x.id;editDate.value=x.expense_date;if(editDateDisplay)editDateDisplay.textContent=prettyDate(x.expense_date);if(![...editCategory.options].some(o=>o.value===x.category))editCategory.add(new Option(x.category));editCategory.value=x.category;editAmount.value=money(x.amount);editDetail.value=x.description||'';editPaidBy.value=x.paid_by;$('editSplit').value=x.split||'sueldo';editBox.classList.remove('hide');editBox.scrollIntoView({behavior:'smooth',block:'center'})
}
loginForm.onsubmit=async e=>{e.preventDefault();loginMsg.textContent='';const r=await db.auth.signInWithPassword({email:email.value.trim(),password:password.value});if(r.error){loginMsg.textContent=errorText(r.error);return}show()};
async function show(){login.classList.add('hide');app.classList.remove('hide');await loadMe();await loadSplit();setMonth(currentMonth)}
async function loadMe(){
 me={id:null,name:null};
 const u=await db.auth.getUser();
 me.id=u.data?.user?.id||null;
 if(me.id){
  const r=await db.from('household_members').select('name').eq('user_id',me.id).maybeSingle();
  if(!r.error&&r.data)me.name=r.data.name;
 }
 applyMe();
}
function applyMe(){
 const hello=$('hello'),hint=$('paidHint');
 const greet={'Toto':'Bienvenido, Ezequiel 👋','Rocío':'Bienvenida, Rocío 👋'};
 hello.textContent=me.name?(greet[me.name]||'Hola, '+me.name):'';
 hello.classList.toggle('hide',!me.name);document.body.classList.toggle('me-toto',me.name==='Toto');document.body.classList.toggle('me-rocio',me.name==='Rocío');hello.classList.toggle('toto',me.name==='Toto');hello.classList.toggle('rocio',me.name==='Rocío');
 if(me.name){paidBy.value=me.name;paidBy.disabled=true}else{paidBy.disabled=false}
 hint.classList.toggle('hide',!me.name);
 $('personal').classList.toggle('hide',!me.id);
 $('navPersonal').classList.toggle('hide',!me.id);$('pStatsPanel').classList.toggle('hide',!me.id);
 {let t='inicio';try{t=localStorage.getItem('gastos-tab')||'inicio'}catch{};showTab(t)}
}
logout.onclick=async()=>{await db.auth.signOut();location.reload()};
expenseForm.onsubmit=async e=>{e.preventDefault();const row={expense_date:date.value,category:category.value,description:detail.value.trim(),amount:parse(amount.value),paid_by:me.name||paidBy.value};if(splitReady)row.split=$('split').value;if(!row.amount){expenseMsg.textContent='Ingresá un importe válido.';return}const r=await db.from('household_expenses').insert(row).select('*').single();if(r.error){expenseMsg.textContent=errorText(r.error);return}amount.value='';detail.value='';splitTouched=false;proposeSplit();{const rr=monthRange(currentMonth),t=todayISO();date.value=(t>=rr.start&&t<=rr.end)?t:rr.start;syncDateDisplay()}expenseMsg.textContent='Gasto guardado correctamente.';await loadExpenses()};
incomeForm.onsubmit=async e=>{
 e.preventDefault();
 const toto=parse(totoIncome.value),rocio=parse(rocioIncome.value);
 if(!toto && !rocio){incomeMsg.textContent='Ingresá al menos un sueldo.';return}
 const now=new Date().toISOString();
 const r=await db.from('household_incomes').upsert({month_key:currentMonth,toto_income:toto,rocio_income:rocio,updated_at:now},{onConflict:'month_key'});
 if(r.error){incomeMsg.textContent=errorText(r.error);return}
 const h=await db.from('household_income_history').insert({month_key:currentMonth,toto_income:toto,rocio_income:rocio,modified_at:now});
 if(h.error){incomeMsg.textContent=errorText(h.error);return}
 incomes={toto,rocio};
 incomeMsg.textContent='Ingresos guardados correctamente.';
 await loadIncome();
 render();
};
$('monthForm').onsubmit=e=>{e.preventDefault();setMonth(monthPicker.value)};
monthPicker.addEventListener('change',()=>{if(monthPicker.value)setMonth(monthPicker.value)});
$('prevMonth').onclick=()=>{const d=new Date(currentMonth+'-01T12:00:00');d.setMonth(d.getMonth()-1);setMonth(localMonth(d))};
$('nextMonth').onclick=()=>{const d=new Date(currentMonth+'-01T12:00:00');d.setMonth(d.getMonth()+1);setMonth(localMonth(d))};
modifyIncome.onclick=()=>{incomeForm.classList.remove('hide');modifyIncome.classList.add('hide');incomeMsg.textContent='Podés modificar los sueldos y guardar nuevamente.';totoIncome.focus()};
cancelEdit.onclick=resetEdit;
$('editForm').onsubmit=async e=>{e.preventDefault();if(!editingId)return;const row={expense_date:editDate.value,category:editCategory.value,description:editDetail.value.trim(),amount:parse(editAmount.value),paid_by:editPaidBy.value};if(splitReady)row.split=$('editSplit').value;if(!row.amount){$('editMsg').textContent='Ingresá un importe válido.';return}const r=await db.from('household_expenses').update(row).eq('id',editingId);if(r.error){$('editMsg').textContent=errorText(r.error);return}expenseMsg.textContent='Gasto actualizado.';resetEdit();await loadExpenses()};
['totoIncome','rocioIncome','amount','editAmount'].forEach(id=>$(id).addEventListener('input',e=>formatField(e.target)));
db.auth.getSession().then(r=>{if(r.data.session)show()});

if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js");

function openDatePicker(el){if(!el)return;el.showPicker?el.showPicker():el.click()}dateDisplay.onclick=()=>openDatePicker(date);date.onchange=syncDateDisplay;editDateDisplay.onclick=()=>openDatePicker(editDate);editDate.onchange=()=>{editDateDisplay.textContent=prettyDate(editDate.value)};
$('refreshPage').onclick=()=>location.reload();

// ================= Gastos personales (privados de cada usuario) =================
const pForm=$('personalForm'),pDate=$('pDate'),pDateDisplay=$('pDateDisplay'),pCategory=$('pCategory'),pAmount=$('pAmount'),pDetail=$('pDetail'),pSubmit=$('pSubmit'),pCancel=$('pCancel'),pMsg=$('personalMsg'),pSummary=$('personalSummary'),pList=$('personalList');
function syncPDate(){pDateDisplay.textContent=prettyDate(pDate.value)}
function setPersonalMonth(m){
 $('personalTitle').textContent='Mis gastos personales';
 const r=monthRange(m),t=todayISO();pDate.min=r.start;pDate.max=r.end;pDate.value=(t>=r.start&&t<=r.end)?t:r.start;syncPDate();
}
function resetPersonalEdit(){
 pEditingId=null;pSubmit.textContent='Agregar gasto personal';pCancel.classList.add('hide');$('pFormTitle').textContent='＋ Agregar gasto personal';
 pAmount.value='';pDetail.value='';setPersonalMonth(currentMonth);
}
async function loadPersonal(){
 if(!me.id){personal=[];return}
 const m0=currentMonth,rr=monthRange(currentMonth);
 const r=await db.from('personal_expenses').select('*').eq('user_id',me.id).gte('expense_date',rr.start).lte('expense_date',rr.end).order('expense_date',{ascending:false}).order('created_at',{ascending:false});
 if(m0!==currentMonth)return;
 if(r.error){
  personal=[];renderPersonal();
  pMsg.textContent=/does not exist|schema cache|relation/i.test(r.error.message||'')?'Falta crear la tabla de gastos personales en Supabase.':errorText(r.error);
  return;
 }
 personal=r.data||[];renderPersonal();
}
function renderPersonal(){
 pList.innerHTML='';
 const total=personal.reduce((s,x)=>s+(Number(x.amount)||0),0);
 const byCat={};personal.forEach(x=>{byCat[x.category]=(byCat[x.category]||0)+(Number(x.amount)||0)});
 let html='<div class="line"><span>Total del mes</span><b>'+money(total)+' · '+personal.length+' gasto'+(personal.length===1?'':'s')+'</b></div>';
 const cats=Object.entries(byCat).sort((a,b)=>b[1]-a[1]);
 if(cats.length)html+='<hr><div class="hbars" style="margin-top:12px">'+barRows(cats,total,'var(--me,var(--brand))')+'</div>';
 pSummary.innerHTML=html;renderMyMonth();
 $('pListCount').textContent=personal.length+(personal.length===1?' gasto':' gastos');$('pListTotal').textContent=money(total);$('pListTitle').textContent='Mis gastos personales de '+monthName(currentMonth).split(' ')[0];
 if(!personal.length){const e=document.createElement('p');e.className='meta';e.textContent='Todavía no cargaste gastos personales este mes.';pList.append(e);return}
 personal.forEach(x=>{
  const top=document.createElement('div');top.className='top';
  const c=document.createElement('b');c.textContent=x.category;
  const a=document.createElement('b');a.textContent=money(x.amount);top.append(c,a);
  const det=document.createElement('div');det.className='detail';det.textContent=x.description||'Sin detalle';
  const meta=document.createElement('div');meta.className='meta';meta.textContent=prettyDate(x.expense_date).replace('📅 ','');
  const actions=document.createElement('div');actions.style.marginTop='8px';
  const edit=document.createElement('button');edit.className='editBtn';edit.textContent='Editar';edit.onclick=()=>startPersonalEdit(x);
  const del=document.createElement('button');del.className='delete';del.textContent='Eliminar';del.style.marginLeft='8px';
  del.onclick=async()=>{if(!confirm('¿Eliminar este gasto personal?'))return;const r=await db.from('personal_expenses').delete().eq('id',x.id);if(r.error){pMsg.textContent=errorText(r.error);return}await loadPersonal()};
  const tag=document.createElement('span');tag.className='tagPersonal';tag.textContent='Personal';meta.append(tag);
  actions.append(edit,del);const card=collapsible([top,meta],[det,actions],x.category+' '+money(x.amount)+', gasto personal, ver detalle');card.classList.add('personal');pList.append(card);
 });
}
function startPersonalEdit(x){
 pEditingId=x.id;pDate.value=x.expense_date;syncPDate();if(![...pCategory.options].some(o=>o.value===x.category))pCategory.add(new Option(x.category));pCategory.value=x.category;pAmount.value=money(x.amount);pDetail.value=x.description||'';
 pSubmit.textContent='Guardar cambios';pCancel.classList.remove('hide');pMsg.textContent='';
 $('pFormBox').open=true;$('pFormTitle').textContent='✎ Editar gasto personal';
 pForm.scrollIntoView({behavior:'smooth',block:'center'});
}
pForm.onsubmit=async e=>{
 e.preventDefault();if(!me.id)return;
 const row={expense_date:pDate.value,category:pCategory.value,description:pDetail.value.trim(),amount:parse(pAmount.value)};
 if(!row.amount){pMsg.textContent='Ingresá un importe válido.';return}
 const r=pEditingId
  ?await db.from('personal_expenses').update(row).eq('id',pEditingId)
  :await db.from('personal_expenses').insert({...row,user_id:me.id});
 if(r.error){pMsg.textContent=/does not exist|schema cache|relation/i.test(r.error.message||'')?'Falta crear la tabla de gastos personales en Supabase.':errorText(r.error);return}
 pMsg.textContent=pEditingId?'Gasto personal actualizado.':'Gasto personal guardado.';
 resetPersonalEdit();await loadPersonal();
};
pCancel.onclick=()=>{resetPersonalEdit();pMsg.textContent='';$('pFormBox').open=false};
pAmount.addEventListener('input',e=>formatField(e.target));
pDateDisplay.onclick=()=>openDatePicker(pDate);pDate.onchange=syncPDate;


// ================= Tu sueldo del mes: sueldo − (tu parte de compartidos + personales) =================
function renderMyMonth(){
 const box=$('myMonth');if(!box)return;
 if(!me.name){box.innerHTML='<b>No se pudo identificar tu usuario para calcular tu sueldo.</b>';return}
 const salary=me.name==='Toto'?incomes.toto:incomes.rocio;
 const ti=incomes.toto+incomes.rocio;
 if(!salary||!ti){box.innerHTML='<b>Cargá los sueldos del mes en "Ingresos del hogar" para ver cuánto te queda.</b>';return}
 const sharedTotal=expenses.reduce((s,x)=>s+(Number(x.amount)||0),0);
 const totoShared=expenses.reduce((s,x)=>s+totoPart(x),0);
 const myShared=me.name==='Toto'?totoShared:sharedTotal-totoShared;
 const myPersonal=personal.reduce((s,x)=>s+(Number(x.amount)||0),0);
 const spent=myShared+myPersonal,left=salary-spent;
 const pct=Math.min(100,spent/salary*100);
 const color=pct<70?'var(--ok)':pct<90?'var(--warn)':'var(--bad)';
 box.innerHTML='<h2 style="margin:0 0 10px;font-size:18px">Tu sueldo del mes</h2>'+
  '<div class="line"><span>Tu sueldo</span><b>'+money(salary)+'</b></div>'+
  '<div class="line"><span>Tu parte de gastos compartidos</span><b>'+money(myShared)+'</b></div>'+
  '<div class="line"><span>Tus gastos personales</span><b>'+money(myPersonal)+'</b></div>'+
  '<div class="line"><span>Venís gastando</span><b>'+money(spent)+' · '+percent(spent/salary*100)+'</b></div>'+
  '<div class="bar"><div style="width:'+pct+'%;background:'+color+'"></div></div>'+
  '<div class="line"><span>'+(left>=0?'Te queda del sueldo':'Te pasaste del sueldo')+'</span><b class="big" style="color:'+(left>=0?'var(--ok)':'var(--bad)')+'">'+money(Math.abs(left))+'</b></div>'+
  '<div class="meta">Lo compartido se cuenta según cómo se divide cada gasto, no según quién lo pagó.</div>';
}


// ================= Pagos automáticos desde Apple Pay =================
const SHARED_CATS=['Supermercado','Limpieza','Gastos extra','Otro'];
const PERSONAL_CATS=['Comida','Transporte','Salidas','Ropa','Salud','Suscripciones','Regalos','Otro'];
let inbox=[],setupLoaded=false;
const localDayOf=ts=>localDay(new Date(ts));
async function loadInbox(){
 if(!me.id){$('inbox').classList.add('hide');return}
 const r=await db.from('card_inbox').select('*').eq('user_id',me.id).order('paid_at',{ascending:false});
 inbox=r.error?[]:(r.data||[]);
 renderInbox();
}
function catSelect(){
 const sel=document.createElement('select');sel.setAttribute('aria-label','Tipo y categoría del gasto');
 sel.innerHTML='<option value="" selected disabled>Elegí categoría</option>'+'<optgroup label="🏠 Compartido">'+SHARED_CATS.map(c=>'<option value="s|'+c+'">'+c+'</option>').join('')+'</optgroup>'+
  '<optgroup label="👤 Personal">'+PERSONAL_CATS.map(c=>'<option value="p|'+c+'">'+c+'</option>').join('')+'</optgroup>';
 return sel;
}
function renderInbox(){
 const box=$('inbox'),list=$('inboxList');
 box.classList.toggle('hide',!inbox.length);
 $('inboxCount').textContent=inbox.length||'';const nb=$('navBadge');nb.textContent=inbox.length;nb.classList.toggle('hide',!inbox.length);
 list.innerHTML='';
 inbox.forEach(x=>{
  const d=document.createElement('div');d.className='inboxItem';
  const top=document.createElement('div');top.className='top';
  const m=document.createElement('b');m.textContent=x.merchant||'Comercio sin nombre';
  const a=document.createElement('b');a.textContent=money(x.amount);top.append(m,a);
  const meta=document.createElement('div');meta.className='meta';
  meta.textContent=new Date(x.paid_at).toLocaleString('es-AR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+(x.card?' · '+x.card:'');
  const row=document.createElement('div');row.className='row';
  const sel=catSelect();
  const amt=document.createElement('input');amt.inputMode='decimal';amt.setAttribute('aria-label','Importe');amt.value=money(x.amount);amt.addEventListener('input',e=>formatField(e.target));
  row.append(sel,amt);
  const acts=document.createElement('div');acts.className='acts';
  const save=document.createElement('button');save.className='btn';save.textContent='Guardar';
  const drop=document.createElement('button');drop.className='delete';drop.textContent='Descartar';
  save.onclick=()=>classify(x,sel.value,parse(amt.value),save);
  drop.onclick=async()=>{if(!confirm('¿Descartar este pago? No se va a registrar en ningún lado.'))return;await removeInbox(x.id)};
  acts.append(save,drop);
  d.append(top,meta,row,acts);list.append(d);
 });
}
async function removeInbox(id){
 const r=await db.from('card_inbox').delete().eq('id',id);
 if(r.error){$('inboxMsg').textContent=errorText(r.error);return false}
 inbox=inbox.filter(i=>i.id!==id);renderInbox();return true;
}
async function classify(x,choice,amountVal,btn){
 if(!choice){$('inboxMsg').textContent='Elegí si el gasto es compartido o personal, y la categoría.';return}
 if(!amountVal){$('inboxMsg').textContent='Ingresá un importe válido.';return}
 const [kind,cat]=choice.split('|'),day=localDayOf(x.paid_at),desc=x.merchant||'';
 btn.disabled=true;
 const rpc=await db.rpc('classify_inbox',{p_id:x.id,p_kind:kind==='s'?'shared':'personal',p_category:cat,p_amount:amountVal});
 if(!rpc.error){inbox=inbox.filter(i=>i.id!==x.id);renderInbox();$('inboxMsg').textContent=(kind==='s'?'Guardado como gasto compartido.':'Guardado como gasto personal.');if(day.slice(0,7)===currentMonth){await Promise.all([loadExpenses(),loadPersonal()])}return}
 if(!/function|schema cache|does not exist/i.test(rpc.error.message||'')){btn.disabled=false;$('inboxMsg').textContent=errorText(rpc.error);return}
 const r=kind==='s'
  ?await db.from('household_expenses').insert({expense_date:day,category:cat,description:desc,amount:amountVal,paid_by:me.name||paidBy.value})
  :await db.from('personal_expenses').insert({expense_date:day,category:cat,description:desc,amount:amountVal,user_id:me.id});
 if(r.error){btn.disabled=false;$('inboxMsg').textContent=errorText(r.error);return}
 await removeInbox(x.id);
 $('inboxMsg').textContent=(kind==='s'?'Guardado como gasto compartido.':'Guardado como gasto personal.');
 if(day.slice(0,7)===currentMonth){await Promise.all([loadExpenses(),loadPersonal()])}
}

// Instrucciones para armar el atajo, con los datos de cada uno
async function loadSetup(){
 if(setupLoaded)return;
 const body=$('setupBody');
 const r=await db.rpc('my_api_token');
 if(r.error||!r.data){body.innerHTML='<p class="meta">Todavía falta correr en Supabase el SQL de pagos automáticos.</p>';return}
 setupLoaded=true;
 const url=SB_URL+'/rest/v1/rpc/log_wallet_payment';
 const copyRow=(label,val)=>'<div class="meta" style="margin-top:8px">'+label+'</div><div class="copyRow"><code>'+val+'</code><button type="button" class="editBtn" data-copy="'+val+'">Copiar</button></div>';
 body.innerHTML='<p class="meta">Se configura una sola vez en cada iPhone, en la app <b>Atajos</b>. Esta clave es solo tuya: no la compartas.</p>'+
  '<ol>'+
  '<li>Atajos → <b>Automatización</b> → <b>+</b> → <b>Wallet</b> (en iOS más viejos: <b>Transacción</b>). Elegí tus tarjetas, marcá <b>Ejecutar inmediatamente</b> y tocá <b>Siguiente</b> → <b>Nueva automatización en blanco</b>.</li>'+
  '<li>Agregá la acción <b>Obtener contenido de URL</b> y pegá la URL:'+copyRow('URL',url)+'</li>'+
  '<li>Tocá la flecha de la acción: <b>Método</b> = POST.</li>'+
  '<li><b>Encabezados</b>: agregá dos.'+copyRow('Clave: apikey · Valor:',SB_KEY)+'<div class="meta">y otro con Clave <b>Content-Type</b> y Valor <b>application/json</b>.</div></li>'+
  '<li><b>Cuerpo de la solicitud</b> = JSON, con cuatro campos de tipo Texto:'+
   copyRow('p_token',r.data)+
   '<div class="meta">• <b>p_amount</b> → tocá el valor, elegí la variable <b>Entrada del atajo</b> y después <b>Importe</b>.<br>• <b>p_merchant</b> → Entrada del atajo → <b>Comercio</b>.<br>• <b>p_card</b> → Entrada del atajo → <b>Tarjeta</b>.</div></li>'+
  '<li>Opcional: agregá <b>Mostrar notificación</b> con el resultado de la URL, para ver "Registrado: $…" después de cada pago.</li>'+
  '</ol><p class="meta">Funciona con los pagos hechos con el iPhone o el Apple Watch (Apple Pay). Los pagos con la tarjeta de plástico no pasan por el iPhone, así que esos hay que cargarlos a mano.</p>'+
  '<h3 style="margin:22px 0 6px;font-size:17px">💙 Pagos de Mercado Pago</h3>'+
  '<p class="meta">Usa la notificación que te manda Mercado Pago después de cada pago. Tenés que tener activadas las notificaciones de Mercado Pago en el iPhone.</p>'+
  '<ol>'+
  '<li>Atajos → <b>Automatización</b> → <b>+</b> → <b>Notificación</b>. En <b>App</b> elegí <b>Mercado Pago</b>. No agregues filtros. Dejá <b>Confirmar antes de ejecutar</b> desactivado.</li>'+
  '<li>Agregá <b>Obtener contenido de URL</b> con esta URL (es distinta a la de Apple Pay):'+copyRow('URL',SB_URL+'/rest/v1/rpc/log_notification_payment')+'</li>'+
  '<li><b>Método</b> = POST. <b>Encabezado</b>: Clave <b>apikey</b>, con el mismo valor de arriba.</li>'+
  '<li><b>Cuerpo</b> = JSON, con tres campos de tipo Texto:'+copyRow('p_token',r.data)+
   '<div class="meta">• <b>p_title</b> → Seleccionar variable → <b>Notificación</b> → tocá la burbuja → <b>Título</b>.<br>• <b>p_body</b> → Seleccionar variable → <b>Notificación</b> → tocá la burbuja → <b>Cuerpo</b> (o <b>Mensaje</b>).</div></li>'+
  '<li>Opcional: <b>Mostrar notificación</b> con el <b>Contenido de URL</b>.</li>'+
  '</ol><p class="meta">Solo entran los pagos y transferencias que hacés vos. La plata que recibís y las promociones se ignoran solas.</p>'+
  '<p class="meta" style="margin-top:18px">¿Se filtró tu clave? Generá una nueva y reemplazala en tus dos atajos.</p><button type="button" class="ghostBtn" id="rotateToken">Generar clave nueva</button>';
 body.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(b.dataset.copy);b.textContent='¡Copiado!';setTimeout(()=>b.textContent='Copiar',1500)}catch{prompt('Copiá manualmente:',b.dataset.copy)}});
}
$('setupBox').addEventListener('toggle',e=>{if(e.target.open)loadSetup()});
document.addEventListener('click',async e=>{
 if(e.target.id!=='rotateToken')return;
 if(!confirm('Vas a generar una clave nueva. Tus atajos dejan de funcionar hasta que pegues la nueva en los dos. ¿Seguir?'))return;
 const r=await db.rpc('rotate_my_token');
 if(r.error){alert(/function|schema cache|does not exist/i.test(r.error.message||'')?'Falta correr en Supabase el SQL de seguridad.':errorText(r.error));return}
 setupLoaded=false;await loadSetup();$('setupBox').open=true;
});


// ================= Pestañas =================
function showTab(name){
 let persist=true;if(name==='personal'&&!me.id){name='inicio';persist=false}
 document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('offtab',el.dataset.tab!==name));
 document.querySelectorAll('#mobileNav [data-go]').forEach(b=>{const on=b.dataset.go===name;b.classList.toggle('on',on);b.setAttribute('aria-current',on?'page':'false')});
 if(persist)try{localStorage.setItem('gastos-tab',name)}catch{}
 window.scrollTo({top:0});
}
document.querySelectorAll('#mobileNav [data-go]').forEach(b=>b.onclick=()=>showTab(b.dataset.go));
{let t='inicio';try{t=localStorage.getItem('gastos-tab')||'inicio'}catch{};showTab(t)}


// ================= Gráficos =================
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Barras horizontales: una fila por categoría, valor en la punta
function barRows(entries,total,color){
 const max=Math.max(...entries.map(e=>e[1]),1);
 return entries.map(([c,v])=>'<div class="hbar" title="'+esc(c)+': '+money(v)+' ('+percent(total?v/total*100:0)+')">'+
  '<span class="hbLabel">'+esc(c)+'</span>'+
  '<div class="hbTrack"><i style="width:'+(v/max*100).toFixed(1)+'%;background:'+color+'"></i></div>'+
  '<span class="hbVal">'+money(v)+'<span class="hbPct">'+percent(total?v/total*100:0)+'</span></span></div>').join('');
}
function renderCatChart(){
 const box=$('catChart');if(!box)return;
 const by={};let total=0;expenses.forEach(x=>{const v=Number(x.amount)||0;by[x.category]=(by[x.category]||0)+v;total+=v});
 const cats=Object.entries(by).sort((a,b)=>b[1]-a[1]);
 box.innerHTML=cats.length?barRows(cats,total,'var(--brand)'):'<p class="hbEmpty">Cuando carguen gastos este mes, acá vas a ver en qué categorías se fue la plata.</p>';
}
// Columnas: total compartido de los últimos 6 meses (terminando en el mes elegido)
let trendData=[];
async function loadTrend(){
 const box=$('trendChart');if(!box)return;
 const m0=currentMonth,end=new Date(currentMonth+'-01T12:00:00'),months=[];
 for(let i=5;i>=0;i--){const d=new Date(end);d.setMonth(d.getMonth()-i);months.push(localMonth(d))}
 const r=await db.from('household_expenses').select('expense_date,amount').gte('expense_date',months[0]+'-01').lte('expense_date',monthRange(months[5]).end);
 if(m0!==currentMonth)return;
 if(r.error){box.innerHTML='';$('trendCaption').textContent='No se pudieron cargar los meses anteriores.';return}
 const tot={};months.forEach(m=>tot[m]=0);(r.data||[]).forEach(x=>{const m=String(x.expense_date).slice(0,7);if(m in tot)tot[m]+=Number(x.amount)||0});
 trendData=months.map(m=>({m,v:tot[m]}));renderTrend();
}
function renderTrend(sel){
 const box=$('trendChart'),cap=$('trendCaption');
 const max=Math.max(...trendData.map(d=>d.v),1);
 const short=m=>new Date(m+'-01T12:00:00').toLocaleDateString('es-AR',{month:'short'}).replace('.','');
 const maxIdx=trendData.reduce((bi,d,i,a)=>d.v>a[bi].v?i:bi,0);
 box.innerHTML='';document.querySelectorAll('#trendPanel .colLabels').forEach(el=>el.remove());
 const labels=document.createElement('div');labels.className='colLabels';
 trendData.forEach((d,i)=>{
  const b=document.createElement('button');b.type='button';b.className='col'+(d.m===currentMonth?' current':'')+(sel===i?' sel':'');
  b.setAttribute('aria-label',monthName(d.m)+': '+money(d.v));
  const h=d.v/max*100;
  const bar=document.createElement('span');bar.className='bar';bar.style.height=h+'%';
  if(d.m===currentMonth||i===maxIdx||sel===i){const v=document.createElement('span');v.className='val';v.textContent=money(d.v);v.style.bottom=h+'%';b.append(v)}
  b.append(bar);b.onclick=()=>{renderTrend(i)};box.append(b);
  const l=document.createElement('span');l.textContent=short(d.m);if(d.m===currentMonth)l.className='current';labels.append(l);
 });
 box.after(labels);
 const avg=trendData.reduce((s,d)=>s+d.v,0)/trendData.length;
 if(sel!=null){const d=trendData[sel];cap.innerHTML=esc(monthName(d.m).replace(/^./,c=>c.toUpperCase()))+': <b>'+money(d.v)+'</b>'}
 else cap.innerHTML='Promedio de los 6 meses: <b>'+money(avg)+'</b>';
}


// ================= Accesibilidad y protección contra doble toque =================
// Cada etiqueta queda asociada a su campo (los lectores de pantalla la leen)
document.querySelectorAll('.field').forEach(f=>{const l=f.querySelector('label:not(.datePicker)'),c=f.querySelector('input,select');if(l&&c&&c.id&&!l.htmlFor)l.htmlFor=c.id});
// Mientras se guarda, el botón queda desactivado: un doble toque no duplica el gasto
['expenseForm','incomeForm','editForm','personalForm'].forEach(id=>{
 const f=$(id);if(!f||!f.onsubmit)return;const h=f.onsubmit;
 f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button:not([type=button])');if(b&&b.disabled)return;if(b)b.disabled=true;try{await h(e)}finally{if(b)b.disabled=false}};
});


// ================= Saldar cuentas entre ustedes =================
balance.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.settle){
  const [from,to,amt]=b.dataset.settle.split('|');
  if(!confirm('¿Confirmás que '+from+' ya le pagó '+money(amt)+' a '+to+'? La cuenta del mes queda en cero.'))return;
  const r0=monthRange(currentMonth),t=todayISO(),day=(t>=r0.start&&t<=r0.end)?t:r0.end;
  b.disabled=true;
  const r=await db.from('household_settlements').insert({settle_date:day,from_name:from,to_name:to,amount:Number(amt)});
  if(r.error){b.disabled=false;alert(/does not exist|schema cache|relation/i.test(r.error.message||'')?'Falta correr en Supabase el SQL para saldar cuentas.':errorText(r.error));return}
  await loadExpenses();
 }else if(b.dataset.undo){
  if(!confirm('¿Deshacer este pago entre ustedes? La deuda vuelve a aparecer.'))return;
  b.disabled=true;
  const r=await db.from('household_settlements').delete().eq('id',b.dataset.undo);
  if(r.error){b.disabled=false;alert(errorText(r.error));return}
  await loadExpenses();
 }
});
