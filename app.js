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
let personal=[],pEditingId=null,pEditingGroup=false;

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
 if(r.error){loadFailed=true;incomeMsg.textContent=errorText(r.error);return}
 incomes={toto:Number(r.data?.toto_income)||0,rocio:Number(r.data?.rocio_income)||0};
 totoIncome.value=incomes.toto?money(incomes.toto):'';
 rocioIncome.value=incomes.rocio?money(incomes.rocio):'';
 const hasIncome=!!r.data && (incomes.toto>0 || incomes.rocio>0);
 if(!hasIncome){
  const p=await db.from('household_incomes').select('month_key,toto_income,rocio_income').lt('month_key',m0).order('month_key',{ascending:false}).limit(6);
  if(m0!==currentMonth)return;
  const last=(p.data||[]).find(x=>Number(x.toto_income)||Number(x.rocio_income));
  if(last){totoIncome.value=money(last.toto_income);rocioIncome.value=money(last.rocio_income);incomeMsg.textContent='Son los sueldos de '+monthName(last.month_key)+'. Revisalos y tocá Guardar.'}
 }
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
 if(r.error){loadFailed=true;expenseMsg.textContent=errorText(r.error);return}
 expenses=r.data||[];
 const st=await db.from('household_settlements').select('*').gte('settle_date',rr.start).lte('settle_date',rr.end).order('settle_date');
 if(m0!==currentMonth)return;
 settlements=st.error?[]:(st.data||[]);
 render();loadTrend()
}
async function loadMonth(){
 const m=currentMonth;resetEdit();resetPersonalEdit();loadedMonth='';loadFailed=false;lastLoad=Date.now();
 await Promise.all([loadIncome(),loadExpenses(),loadPersonal(),loadInbox(),loadFixed(),loadExtraIncome()]);
 if(m!==currentMonth)return;
 loadedMonth=m;renderMyMonth();renderFixed();renderCatChart();renderPersonal();
}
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
  const det=document.createElement('div');det.className='detail';det.textContent=shopName(x.description)||'Sin detalle';
  const meta=document.createElement('div');meta.className='meta';meta.append(prettyDate(x.expense_date).replace('📅 ','')+' · Pagó ');
  const who=document.createElement('span');who.className='who '+(x.paid_by==='Toto'?'toto':'rocio');who.textContent=x.paid_by;meta.append(who);
  const ti=incomes.toto+incomes.rocio,parts=document.createElement('div');parts.className='meta';
  parts.textContent=(ti||SPLITS[x.split])?(SPLITS[x.split]?SPLITS[x.split]+'. ':'')+'Parte Toto: '+money(totoPart(x))+' · Parte Rocío: '+money(av-totoPart(x)):'Cargá los sueldos para calcular las partes.';
  const actions=document.createElement('div');actions.style.marginTop='10px';
  const edit=document.createElement('button');edit.className='editBtn';edit.textContent='Editar';edit.onclick=()=>startEdit(x);
  const del=document.createElement('button');del.className='delete';del.textContent='Eliminar';del.style.marginLeft='8px';
  del.onclick=async()=>{const r=await deleteExpense('household_expenses',x);if(!r)return;if(r.error){expenseMsg.textContent=errorText(r.error);return}await loadExpenses()};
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
function proposeSplit(){if(!splitTouched)$('split').value=HALF_CATS.includes(category.value)||Number($('installments').value)>1?'mitad':'sueldo'}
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
async function show(){login.classList.add('hide');app.classList.remove('hide');await loadMe();await loadSplit();setMonth(currentMonth);quickAdd()}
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
expenseForm.onsubmit=async e=>{e.preventDefault();const row={expense_date:date.value,category:category.value,description:detail.value.trim(),amount:parse(amount.value),paid_by:me.name||paidBy.value};if(splitReady)row.split=$('split').value;if(!row.amount){expenseMsg.textContent='Ingresá un importe válido.';return}const n=Number($('installments').value)||1;if(row.amount<n){expenseMsg.textContent='El total es muy chico para tantas cuotas.';return}const r=await db.from('household_expenses').insert(installmentRows(row,n));if(r.error){expenseMsg.textContent=errorText(r.error);return}amount.value='';detail.value='';$('installments').value='1';$('installments').dispatchEvent(new Event('change'));splitTouched=false;proposeSplit();{const rr=monthRange(currentMonth),t=todayISO();date.value=(t>=rr.start&&t<=rr.end)?t:rr.start;syncDateDisplay()}expenseMsg.textContent='Gasto guardado correctamente.';await loadExpenses()};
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
 pEditingId=null;pEditingGroup=false;pSubmit.textContent='Agregar gasto personal';pCancel.classList.add('hide');$('pFormTitle').textContent='＋ Agregar gasto personal';
 pAmount.value='';pDetail.value='';setPersonalMonth(currentMonth);
 $('pInstField').classList.toggle('hide',!fixedReady);$('pInstallments').value='1';$('pInstallments').dispatchEvent(new Event('change'));
}
async function loadPersonal(){
 if(!me.id){personal=[];return}
 const m0=currentMonth,rr=monthRange(currentMonth);
 const r=await db.from('personal_expenses').select('*').eq('user_id',me.id).gte('expense_date',rr.start).lte('expense_date',rr.end).order('expense_date',{ascending:false}).order('created_at',{ascending:false});
 if(m0!==currentMonth)return;
 if(r.error){
  loadFailed=true;personal=[];renderPersonal();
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
 const caps=capsFor(true);$('capsMine').classList.toggle('hide',!fixedReady);
 if(cats.length||Object.keys(caps).length)html+='<hr><div class="hbars" style="margin-top:12px">'+barRows(cats,total,'var(--me,var(--brand))',caps)+'</div>';
 pSummary.innerHTML=html;renderMyMonth();
 $('pListCount').textContent=personal.length+(personal.length===1?' gasto':' gastos');$('pListTotal').textContent=money(total);$('pListTitle').textContent='Mis gastos personales de '+monthName(currentMonth).split(' ')[0];
 if(!personal.length){const e=document.createElement('p');e.className='meta';e.textContent='Todavía no cargaste gastos personales este mes.';pList.append(e);return}
 personal.forEach(x=>{
  const top=document.createElement('div');top.className='top';
  const c=document.createElement('b');c.textContent=x.category;
  const a=document.createElement('b');a.textContent=money(x.amount);top.append(c,a);
  const det=document.createElement('div');det.className='detail';det.textContent=shopName(x.description)||'Sin detalle';
  const meta=document.createElement('div');meta.className='meta';meta.textContent=prettyDate(x.expense_date).replace('📅 ','');
  const actions=document.createElement('div');actions.style.marginTop='8px';
  const edit=document.createElement('button');edit.className='editBtn';edit.textContent='Editar';edit.onclick=()=>startPersonalEdit(x);
  const del=document.createElement('button');del.className='delete';del.textContent='Eliminar';del.style.marginLeft='8px';
  del.onclick=async()=>{const r=await deleteExpense('personal_expenses',x);if(!r)return;if(r.error){pMsg.textContent=errorText(r.error);return}await loadPersonal()};
  const tag=document.createElement('span');tag.className='tagPersonal';tag.textContent='Personal';meta.append(tag);
  actions.append(edit,del);const card=collapsible([top,meta],[det,actions],x.category+' '+money(x.amount)+', gasto personal, ver detalle');card.classList.add('personal');pList.append(card);
 });
}
function startPersonalEdit(x){
 pEditingId=x.id;pDate.value=x.expense_date;syncPDate();if(![...pCategory.options].some(o=>o.value===x.category))pCategory.add(new Option(x.category));pCategory.value=x.category;pAmount.value=money(x.amount);pDetail.value=x.description||'';
 // Un gasto en un pago se puede pasar a cuotas al editarlo; uno que ya es una cuota, no
 pEditingGroup=!!x.group_id;$('pInstField').classList.toggle('hide',!fixedReady||pEditingGroup);$('pInstallments').value='1';$('pInstallments').dispatchEvent(new Event('change'));
 pSubmit.textContent='Guardar cambios';pCancel.classList.remove('hide');pMsg.textContent='';
 $('pFormBox').open=true;$('pFormTitle').textContent='✎ Editar gasto personal';
 pForm.scrollIntoView({behavior:'smooth',block:'center'});
}
pForm.onsubmit=async e=>{
 e.preventDefault();if(!me.id)return;
 const row={expense_date:pDate.value,category:pCategory.value,description:pDetail.value.trim(),amount:parse(pAmount.value)};
 if(!row.amount){pMsg.textContent='Ingresá un importe válido.';return}
 const n=pEditingId&&(pEditingGroup||!fixedReady)?1:Number($('pInstallments').value)||1;if(row.amount<n){pMsg.textContent='El total es muy chico para tantas cuotas.';return}
 const toInstallments=pEditingId&&n>1;
 if(toInstallments&&!confirm('Se va a reemplazar este gasto por '+n+' cuotas de '+money(splitInstallments(row.amount,n)[1])+', una por mes desde '+monthName(row.expense_date.slice(0,7))+'. ¿Seguir?'))return;
 const r=pEditingId&&!toInstallments
  ?await db.from('personal_expenses').update(row).eq('id',pEditingId)
  :await db.from('personal_expenses').insert(installmentRows({...row,user_id:me.id},n));
 if(r.error){pMsg.textContent=/does not exist|schema cache|relation/i.test(r.error.message||'')?'Falta crear la tabla de gastos personales en Supabase.':errorText(r.error);return}
 if(toInstallments){
  // Recién después de guardar las cuotas se borra el gasto original
  const d=await db.from('personal_expenses').delete().eq('id',pEditingId);
  if(d.error){pMsg.textContent='Se guardaron las cuotas pero no se pudo borrar el gasto original. Borralo a mano: '+errorText(d.error);resetPersonalEdit();await loadPersonal();return}
 }
 pMsg.textContent=toInstallments?'Listo: ahora son '+n+' cuotas. Cada mes vas a ver la que corresponde.':pEditingId?'Gasto personal actualizado.':'Gasto personal guardado.';
 resetPersonalEdit();await loadPersonal();
};
pCancel.onclick=()=>{resetPersonalEdit();pMsg.textContent='';$('pFormBox').open=false};
pAmount.addEventListener('input',e=>formatField(e.target));
pDateDisplay.onclick=()=>openDatePicker(pDate);pDate.onchange=syncPDate;


// ================= Tu sueldo del mes: cuánto te queda, descontando también lo que falta pagar =================
function renderMyMonth(){
 const box=$('myMonth');if(!box)return;
 renderFixed();
 if(!me.name){box.innerHTML='<b>No se pudo identificar tu usuario para calcular tu sueldo.</b>';return}
 if(loadedMonth!==currentMonth||loadFailed){box.innerHTML='<b>'+(loadFailed?'No se pudieron cargar los datos. Tocá ↻ para reintentar.':'Cargando…')+'</b>';return}
 const salary=me.name==='Toto'?incomes.toto:incomes.rocio;
 if(!salary){box.innerHTML='<b>Cargá los sueldos del mes en Inicio para ver cuánto te queda.</b>';return}
 const sum=(l,f)=>l.reduce((s,x)=>s+f(x),0),val=x=>Number(x.amount)||0;
 const totoShared=sum(expenses,totoPart),myShared=me.name==='Toto'?totoShared:sum(expenses,val)-totoShared;
 const myPersonal=sum(personal,val),due=pendingShare(),extra=sum(extras,val);
 const unreviewed=sum(inbox.filter(x=>localDayOf(x.paid_at).slice(0,7)===currentMonth),val);
 const have=salary+extra,used=myShared+myPersonal+due+unreviewed,left=have-used,rate=used/have*100;
 const color=left<=0||rate>=90?'var(--bad)':rate>=80?'var(--warn-ink)':'var(--ok)';
 const line=(t,v)=>'<div class="line"><span>'+t+'</span><b>'+money(v)+'</b></div>';
 let perDay='';
 if(currentMonth===thisMonth()&&left>0){const days=Number(monthRange(currentMonth).end.slice(8))-new Date().getDate()+1;perDay='<div class="meta">Son '+money(Math.floor(left/days))+' por día hasta fin de mes.</div>'}
 box.innerHTML='<h2 style="margin:0 0 6px">'+(left>=0?'Te queda del sueldo':'Te pasaste del sueldo')+'</h2>'+
  '<b class="fxBig" style="color:'+color+'">'+money(Math.abs(left))+'</b>'+perDay+
  '<div class="bar"><div style="width:'+Math.min(100,rate)+'%;background:'+color+'"></div></div>'+
  line('Tu sueldo',salary)+
  extras.map(x=>'<div class="line"><span>'+esc(x.description||'Ingreso extra')+' <button type="button" class="linkBtn" data-extra-del="'+esc(x.id)+'">Quitar</button></span><b>+ '+money(x.amount)+'</b></div>').join('')+
  line('Tu parte de lo compartido',myShared)+line('Tus gastos personales',myPersonal)+
  (due?line('Fijos que faltan pagar',due):'')+(unreviewed?line('Pagos sin revisar',unreviewed):'')+
  '<div class="line"><span>Usado</span><b>'+percent(rate)+'</b></div>'+
  '<div class="meta">De los fijos de la casa se descuenta solo tu parte. Los pagos sin revisar se descuentan enteros hasta que los clasifiques.</div>'+
  (extrasReady?'<button type="button" class="editBtn" data-extra-new style="margin-top:12px">＋ Ingreso extra</button>':'');
}


// ================= Pagos automáticos desde Apple Pay =================
const SHARED_CATS=['Supermercado','Limpieza','Gastos extra','Otro'];
const PERSONAL_CATS=['Comida','Transporte','Salidas','Ropa','Salud','Suscripciones','Préstamos','Regalos','Otro'];
let inbox=[],setupLoaded=false;
const localDayOf=ts=>localDay(new Date(ts));
async function loadInbox(){
 if(!me.id){$('inbox').classList.add('hide');return}
 const r=await db.from('card_inbox').select('*').eq('user_id',me.id).order('paid_at',{ascending:false});
 inbox=r.error?[]:(r.data||[]);if(r.error)loadFailed=true;
 if(inbox.length)await loadShopMemory();
 renderInbox();
}
function catSelect(kind){
 const sel=document.createElement('select');sel.setAttribute('aria-label','Categoría del gasto');
 sel.innerHTML=(kind==='p'?PERSONAL_CATS:SHARED_CATS).map(c=>'<option value="'+c+'">'+c+'</option>').join('');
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
  const m=document.createElement('b');m.textContent=shopName(x.merchant)||'Comercio sin nombre';
  const a=document.createElement('b');a.textContent=money(x.amount);top.append(m,a);
  const meta=document.createElement('div');meta.className='meta';
  meta.textContent=new Date(x.paid_at).toLocaleString('es-AR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+(x.card?' · '+x.card:'');
  const row=document.createElement('div');row.className='row';
  // Primero se elige compartido o personal; la lista de categorías cambia según eso
  const sug=shopMemory[shopKey(x.merchant)]?.value||'',[sugKind,sugCat]=sug.split('|');
  let kind=sugKind==='p'?'p':'s',sel=catSelect(kind);
  const pick=c=>{if([...sel.options].some(o=>o.value===c))sel.value=c};
  if(sugKind===kind)pick(sugCat);
  const kinds=document.createElement('div');kinds.className='kinds';kinds.setAttribute('role','group');kinds.setAttribute('aria-label','Tipo de gasto');
  const kBtn={s:document.createElement('button'),p:document.createElement('button')};
  kBtn.s.textContent='🏠 Compartido';kBtn.p.textContent='👤 Personal';
  const save=document.createElement('button');save.className='btn';
  const setKind=k=>{kind=k;const old=sel.value;const n=catSelect(k);sel.replaceWith(n);sel=n;pick(old);if(sugKind===k)pick(sugCat);
   for(const [kk,b] of Object.entries(kBtn)){b.type='button';b.className=kk===k?'on':'';b.setAttribute('aria-pressed',kk===k)}
   save.textContent=k==='p'?'Enviar a gasto personal':'Guardar como compartido'};
  kBtn.s.onclick=()=>setKind('s');kBtn.p.onclick=()=>setKind('p');kinds.append(kBtn.s,kBtn.p);
  const amt=document.createElement('input');amt.inputMode='decimal';amt.setAttribute('aria-label','Importe');amt.value=money(x.amount);amt.addEventListener('input',e=>formatField(e.target));
  row.append(sel,amt);setKind(kind);
  const acts=document.createElement('div');acts.className='acts';
  const drop=document.createElement('button');drop.className='delete';drop.textContent='Descartar';
  save.onclick=()=>classify(x,kind+'|'+sel.value,parse(amt.value),save);
  drop.onclick=async()=>{if(!confirm('¿Descartar este pago? No se va a registrar en ningún lado.'))return;await removeInbox(x.id)};
  acts.append(save,drop);
  d.append(top,meta,kinds,row,acts);list.append(d);
 });
}
async function removeInbox(id){
 const r=await db.from('card_inbox').delete().eq('id',id);
 if(r.error){$('inboxMsg').textContent=errorText(r.error);return false}
 inbox=inbox.filter(i=>i.id!==id);renderInbox();renderMyMonth();return true;
}
async function classify(x,choice,amountVal,btn){
 if(!choice){$('inboxMsg').textContent='Elegí si el gasto es compartido o personal, y la categoría.';return}
 if(!amountVal){$('inboxMsg').textContent='Ingresá un importe válido.';return}
 const [kind,cat]=choice.split('|'),day=localDayOf(x.paid_at),desc=x.merchant||'';
 btn.disabled=true;
 const rpc=await db.rpc('classify_inbox',{p_id:x.id,p_kind:kind==='s'?'shared':'personal',p_category:cat,p_amount:amountVal});
 if(!rpc.error){inbox=inbox.filter(i=>i.id!==x.id);renderInbox();$('inboxMsg').textContent=(kind==='s'?'Guardado como gasto compartido':'Guardado en tus gastos personales')+' ('+cat+', '+money(amountVal)+').';if(day.slice(0,7)===currentMonth){await Promise.all([loadExpenses(),loadPersonal()])}renderMyMonth();return}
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
  '<h3 style="margin:22px 0 6px;font-size:17px">Pagos con QR de Mercado Pago</h3><p class="meta">No mandan notificación. Con este atajo, al salir de Mercado Pago te pregunta y abre la carga de un gasto.</p>'+
  '<ol><li>Atajos → <b>Automatización</b> → <b>+</b> → <b>App</b>. Elegí Mercado Pago, marcá <b>Se cierra</b> y que se ejecute sin confirmar.</li><li>Agregá <b>Elegir del menú</b>, con dos opciones: Pagué con QR y No pagué.</li><li>Debajo de Pagué con QR, agregá <b>Abrir URL</b> con esta dirección:'+copyRow('URL',location.origin+location.pathname+'#nuevo')+'</li></ol>'+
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
function barRows(entries,total,color,caps={}){
 entries=entries.concat(Object.keys(caps).filter(c=>!entries.some(e=>e[0]===c)).map(c=>[c,0]));
 const max=Math.max(...entries.map(e=>e[1]),...Object.values(caps),1);
 return entries.map(([c,v])=>'<div class="hbar" title="'+esc(c)+': '+money(v)+' ('+percent(total?v/total*100:0)+')">'+
  '<span class="hbLabel">'+esc(c)+'</span>'+
  '<div class="hbTrack"><i style="width:'+(v/max*100).toFixed(1)+'%;background:'+(caps[c]?(v>caps[c]?'var(--bad)':v>=caps[c]*.8?'var(--warn)':color):color)+'"></i>'+(caps[c]?'<em style="left:'+(caps[c]/max*100).toFixed(1)+'%"></em>':'')+'</div>'+
  '<span class="hbVal">'+money(v)+'<span class="hbPct">'+(caps[c]?'de '+money(caps[c]):percent(total?v/total*100:0))+'</span></span></div>').join('');
}
function renderCatChart(){
 const box=$('catChart');if(!box)return;
 const by={};let total=0;expenses.forEach(x=>{const v=Number(x.amount)||0;by[x.category]=(by[x.category]||0)+v;total+=v});
 const cats=Object.entries(by).sort((a,b)=>b[1]-a[1]);
 const caps=capsFor(false);$('capsHome').classList.toggle('hide',!fixedReady);
 box.innerHTML=cats.length||Object.keys(caps).length?barRows(cats,total,'var(--brand)',caps):'<p class="hbEmpty">Cuando carguen gastos este mes, acá vas a ver en qué categorías se fue la plata.</p>';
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

// ================= Gastos fijos, cuotas, topes e ingresos extra =================
// Usan las mismas tablas que la app nativa: fixed_expenses, category_budgets y extra_incomes.
let fixed=[],budgets=[],extras=[],fixedReady=false,extrasReady=false,loadedMonth='',loadFailed=false;
const DIVISIONS={sueldo:'Según el sueldo',...SPLITS};
const moveMonth=(m,n)=>{const d=new Date(m+'-01T12:00:00');d.setMonth(d.getMonth()+n);return localMonth(d)};
const monthsBetween=(a,b)=>(Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7));
const dayInMonth=(m,day)=>{const end=monthRange(m).end;return m+'-'+pad(Math.min(Number(day)||1,Number(end.slice(8))))};
const missing=e=>/does not exist|schema cache|relation|could not find/i.test(e?.message||'');
const thisMonth=()=>localMonth(new Date());
const num=v=>Number(v)||0;
const shortDate=d=>prettyDate(d).replace('📅 ','');
const isMine=f=>f.owner_key!=='casa';
const fixedName=f=>f.description||f.category;
const planKey=(f,m)=>f.id+':'+m;
const installmentNo=(f,m)=>f.installments?(f.first_installment??1)+monthsBetween(f.start_month,m):null;
function fixedApplies(f,m){if(f.start_month>m)return false;return !f.installments||installmentNo(f,m)<=f.installments}
function installmentText(f,m){if(!f.installments)return '';const c=installmentNo(f,m);return c>f.installments?'Terminado':'Cuota '+c+' de '+f.installments}
function newId(){
 if(crypto.randomUUID)return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;
 const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}

async function loadFixed(){
 if(!me.id)return;
 const [f,b]=await Promise.all([db.from('fixed_expenses').select('*').order('day').order('created_at'),db.from('category_budgets').select('*')]);
 if(f.error||b.error){if(missing(f.error||b.error)){fixedReady=false;fixed=[];budgets=[]}else loadFailed=true;return}
 fixed=(f.data||[]).filter(x=>x.owner_key==='casa'||x.owner_key===me.id);budgets=b.data||[];fixedReady=true;enableInstallments();
}
async function loadExtraIncome(){
 if(!me.id)return;
 const m0=currentMonth,rr=monthRange(m0);
 const r=await db.from('extra_incomes').select('*').eq('user_id',me.id).gte('income_date',rr.start).lte('income_date',rr.end).order('income_date');
 if(m0!==currentMonth)return;
 if(r.error){extras=[];if(missing(r.error))extrasReady=false;else loadFailed=true;return}
 extras=r.data||[];extrasReady=true;
}

// Estado de los fijos en el mes que se ve. Los meses futuros todavía no se pagan.
function fixedState(mine){
 const m=currentMonth,out={pending:[],paid:[],skipped:[]};
 if(m>thisMonth())return out;
 const rows=expenses.concat(personal);
 fixed.filter(f=>isMine(f)===mine&&fixedApplies(f,m)).forEach(f=>{
  const row=rows.find(x=>x.plan_key===planKey(f,m));
  if(row)out.paid.push({f,row});else if((f.skipped_months||[]).includes(m))out.skipped.push(f);else out.pending.push(f);
 });
 return out;
}
// Lo que falta pagar y me toca a mí
function pendingShare(){
 return fixedState(true).pending.reduce((s,f)=>s+num(f.amount),0)+
  fixedState(false).pending.reduce((s,f)=>{const t=totoPart(f);return s+(me.name==='Toto'?t:num(f.amount)-t)},0);
}
// Lo que queda de las compras y préstamos en cuotas
function installmentDebt(mine){
 const now=thisMonth(),paid=new Set(expenses.concat(personal).map(x=>x.plan_key).filter(Boolean));
 return fixed.filter(f=>isMine(f)===mine&&f.installments).reduce((s,f)=>{
  const c=installmentNo(f,now);if(c>f.installments)return s;
  return s+(f.installments-c+(currentMonth===now&&paid.has(planKey(f,now))?0:1))*num(f.amount);
 },0);
}

function renderFixed(){
 const ready=loadedMonth===currentMonth&&!loadFailed;
 [['fixedHome',false],['fixedMine',true]].forEach(([id,mine])=>{
  const box=$(id);if(!box)return;
  if(!ready){box.innerHTML='<p class="meta">'+(loadFailed?'No se pudieron cargar los datos. Tocá ↻ para reintentar.':'Cargando…')+'</p>';return}
  if(!fixedReady){box.innerHTML='<p class="meta">Falta ejecutar en Supabase el archivo de gastos fijos.</p>';return}
  const s=fixedState(mine),paid=s.paid.reduce((a,x)=>a+num(x.row.amount),0),due=s.pending.reduce((a,f)=>a+num(f.amount),0),debt=installmentDebt(mine);
  let h='';
  if(currentMonth>thisMonth())h+='<p class="meta">Los gastos fijos de un mes futuro aparecen cuando empieza ese mes.</p>';
  if(s.pending.length||s.paid.length){
   h+='<div class="fxSum"><span class="meta">'+(due?'Falta pagar':'Todo pagado')+'</span><b class="fxBig">'+money(due||paid)+'</b>'+
    '<div class="bar"><div style="width:'+(paid/Math.max(paid+due,1)*100)+'%;background:var(--ok)"></div></div>'+
    '<div class="line"><span>Ya pagado</span><b>'+money(paid)+'</b></div><div class="line"><span>Total del mes</span><b>'+money(paid+due)+'</b></div>'+
    (debt&&currentMonth===thisMonth()?'<div class="line"><span>Cuotas que quedan, en total</span><b>'+money(debt)+'</b></div>':'')+'</div>';
  }
  if(s.pending.length)h+='<h3 class="fxTitle">Por pagar</h3>'+s.pending.map(f=>'<div class="fxRow"><div class="top"><b>'+esc(fixedName(f))+'</b><b>'+money(f.amount)+'</b></div><div class="meta">'+
   esc(['Día '+f.day,installmentText(f,currentMonth),mine?'':DIVISIONS[f.split||'sueldo']].filter(Boolean).join(' · '))+'</div><div class="fxActs">'+
   '<button type="button" class="editBtn pay" data-fx="pay" data-id="'+esc(f.id)+'">✓ Pagado</button><button type="button" class="ghostBtn" data-fx="other" data-id="'+esc(f.id)+'">Otro importe</button>'+
   '<button type="button" class="ghostBtn" data-fx="skip" data-id="'+esc(f.id)+'">Este mes no</button></div></div>').join('');
  if(s.paid.length)h+='<h3 class="fxTitle">Pagados</h3>'+s.paid.map(({f,row})=>'<div class="fxLine"><span><b>✓ '+esc(fixedName(f))+'</b><small>'+esc(shortDate(row.expense_date)+(mine?'':' · Pagó '+row.paid_by))+'</small></span><b>'+money(row.amount)+'</b>'+
   '<button type="button" class="linkBtn" data-fx="undo" data-id="'+esc(f.id)+'">Deshacer</button></div>').join('');
  if(s.skipped.length)h+='<h3 class="fxTitle">Este mes no</h3>'+s.skipped.map(f=>'<div class="fxLine"><span>'+esc(fixedName(f))+'</span><button type="button" class="linkBtn" data-fx="include" data-id="'+esc(f.id)+'">Volver a incluir</button></div>').join('');
  const all=fixed.filter(f=>isMine(f)===mine);
  if(!all.length)h+='<p class="meta">Los cargás una vez y todos los meses aparecen acá para marcarlos como pagados.</p>';
  h+='<button type="button" class="btn fxAdd" data-fx="new" data-mine="'+(mine?1:'')+'">＋ Agregar gasto fijo</button>';
  if(all.length)h+='<details class="setup"'+(box.querySelector('details.setup')?.open?' open':'')+'><summary>Cambiar o eliminar gastos fijos</summary>'+all.map(f=>'<div class="fxLine"><span><b>'+esc(fixedName(f))+'</b><small>'+
   esc([money(f.amount),'día '+f.day,installmentText(f,thisMonth())].filter(Boolean).join(' · '))+'</small></span><button type="button" class="linkBtn" data-fx="edit" data-id="'+esc(f.id)+'" aria-label="Editar '+esc(fixedName(f))+'">Editar</button></div>').join('')+'</details>';
  box.innerHTML=h;
 });
 const b=$('fixedBadge'),n=ready&&currentMonth===thisMonth()?fixedState(false).pending.length:0;
 b.textContent=n;b.classList.toggle('hide',!n);
}

async function payFixed(f,o={}){
 const m=currentMonth,mine=isMine(f),value=o.amount??Math.round(num(f.amount));
 const row={expense_date:o.date||dayInMonth(m,f.day),category:f.category,description:fixedName(f)+(f.installments?' (cuota '+installmentNo(f,m)+'/'+f.installments+')':''),amount:value,plan_key:planKey(f,m),client_id:newId()};
 if(mine)row.user_id=me.id;else{row.paid_by=o.paidBy||f.paid_by||me.name||'Toto';row.split=f.split||'sueldo'}
 const r=await db.from(mine?'personal_expenses':'household_expenses').insert(row);
 if(r.error&&r.error.code!=='23505')return errorText(r.error);
 // Si vino con otro importe, el mes que viene se propone el último
 if(!r.error&&m===thisMonth()&&value!==num(f.amount))await db.from('fixed_expenses').update({amount:value}).eq('id',f.id);
 await loadMonth();return '';
}
async function setSkipped(f,skip){
 const set=new Set(f.skipped_months||[]);skip?set.add(currentMonth):set.delete(currentMonth);
 const r=await db.from('fixed_expenses').update({skipped_months:[...set].sort()}).eq('id',f.id);
 if(r.error){alert(errorText(r.error));return}await loadMonth();
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-fx]');if(!b||b.disabled)return;
 const f=fixed.find(x=>String(x.id)===b.dataset.id),act=b.dataset.fx;
 if(act==='new')return openFixedForm(null,!!b.dataset.mine);
 if(!f)return;
 if(act==='edit')return openFixedForm(f,isMine(f));
 if(act==='other')return openPay(f);
 b.disabled=true;
 try{
  if(act==='pay'){const err=await payFixed(f);if(err)alert(err)}
  if(act==='skip')await setSkipped(f,true);
  if(act==='include')await setSkipped(f,false);
  if(act==='undo'&&confirm('¿Deshacer el pago de '+fixedName(f)+'? El gasto se borra y vuelve a "Por pagar".')){
   const r=await db.from(isMine(f)?'personal_expenses':'household_expenses').delete().eq('plan_key',planKey(f,currentMonth));
   if(r.error)alert(errorText(r.error));else await loadMonth();
  }
 }finally{b.disabled=false}
});

// ---------- Ventanas ----------
const field=(label,html)=>'<div class="field"><label>'+label+'</label>'+html+'</div>';
const options=(list,sel)=>list.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(sel)?' selected':'')+'>'+esc(t)+'</option>').join('');
function openDialog(title,body,onSave,saveText='Guardar'){
 const d=$('dlg');
 d.innerHTML='<form class="dlgForm"><div class="dlgHead"><h2>'+esc(title)+'</h2><button type="button" class="iconBtn" data-close aria-label="Cerrar">✕</button></div>'+body+'<div class="dlgMsg" role="alert"></div>'+(onSave?'<button class="btn dlgSave">'+saveText+'</button>':'')+'</form>';
 d.querySelectorAll('.field').forEach((f,i)=>{const c=f.querySelector('input,select');if(c){c.id=c.id||'dlg'+i;f.querySelector('label').htmlFor=c.id}});
 d.querySelectorAll('[data-money]').forEach(i=>i.addEventListener('input',()=>formatField(i)));
 d.querySelector('[data-close]').onclick=()=>d.close();
 const form=d.querySelector('form');
 form.onsubmit=async e=>{
  e.preventDefault();const b=d.querySelector('.dlgSave');if(!onSave||b.disabled)return;b.disabled=true;
  try{const err=await onSave(form.elements);if(err)d.querySelector('.dlgMsg').textContent=err;else d.close()}
  catch(x){d.querySelector('.dlgMsg').textContent=errorText(x)}finally{b.disabled=false}
 };
 d.showModal();return form;
}
function openPay(f){
 const mine=isMine(f),rr=monthRange(currentMonth);
 openDialog(fixedName(f),field('Importe de este mes','<input name="amount" data-money inputmode="decimal" value="'+money(f.amount)+'">')+
  field('Fecha','<input name="date" type="date" required min="'+rr.start+'" max="'+rr.end+'" value="'+dayInMonth(currentMonth,f.day)+'">')+
  (mine?'':field('Pagó','<select name="paid">'+options([['Toto','Toto'],['Rocío','Rocío']],f.paid_by||me.name)+'</select>')),
  v=>{const a=parse(v.amount.value);if(!a)return 'Ingresá un importe válido.';return payFixed(f,{amount:a,date:v.date.value,paidBy:v.paid?.value})},'Marcar como pagado');
}
function openFixedForm(f,mine){
 const now=thisMonth(),cats=[...(mine?PERSONAL_CATS:SHARED_CATS)];if(f&&!cats.includes(f.category))cats.push(f.category);
 const cur=f?.installments?Math.min(Math.max(installmentNo(f,now),1),f.installments):1;
 const form=openDialog(f?'Editar gasto fijo':(mine?'Nuevo gasto fijo personal':'Nuevo gasto fijo de la casa'),
  field('Nombre','<input name="name" required maxlength="60" placeholder="Ej.: '+(mine?'Gimnasio':'Internet')+'" value="'+esc(f?.description||'')+'">')+
  '<div class="grid two">'+field('Importe por mes','<input name="amount" data-money inputmode="decimal" required placeholder="$10.000" value="'+(f?money(f.amount):'')+'">')+
  field('Día del mes','<input name="day" type="number" inputmode="numeric" min="1" max="31" required value="'+(f?.day||new Date().getDate())+'">')+'</div>'+
  field('Categoría','<select name="cat">'+options(cats.map(c=>[c,c]),f?.category||(mine?'Suscripciones':'Servicios'))+'</select>')+
  (mine?'':'<div class="grid two">'+field('Se divide','<select name="split">'+options(Object.entries(DIVISIONS),f?.split||'mitad')+'</select>')+
   field('Paga','<select name="paid">'+options([['','Quien lo marque'],['Toto','Toto'],['Rocío','Rocío']],f?.paid_by||'')+'</select>')+'</div>')+
  '<label class="check"><input type="checkbox" name="inst"'+(f?.installments?' checked':'')+'> Es en cuotas</label>'+
  '<div class="grid two instBox'+(f?.installments?'':' hide')+'">'+field('Cantidad de cuotas','<input name="total" type="number" inputmode="numeric" min="1" max="600" value="'+(f?.installments||6)+'">')+
  field('Este mes va la número','<input name="cur" type="number" inputmode="numeric" min="1" max="600" value="'+cur+'">')+'</div>'+
  (f?'<button type="button" class="delete" data-del>Eliminar gasto fijo</button>':''),
  async v=>{
   const a=parse(v.amount.value);if(!a)return 'Ingresá un importe válido.';
   const row={description:v.name.value.trim(),category:v.cat.value,amount:a,day:num(v.day.value)};
   if(!mine){row.split=v.split.value;row.paid_by=v.paid.value||null}
   let start=f?.start_month||(currentMonth<now?currentMonth:now);
   if(v.inst.checked){
    const t=num(v.total.value),c=num(v.cur.value);if(!t||!c||c>t)return 'La cuota de este mes no puede ser mayor que el total.';
    row.installments=t;row.first_installment=c-monthsBetween(start,start>now?start:now);
    if(!f&&row.first_installment<1){start=moveMonth(start,1-row.first_installment);row.first_installment=1}
   }else{row.installments=null;row.first_installment=1}
   const r=f?await db.from('fixed_expenses').update(row).eq('id',f.id):await db.from('fixed_expenses').insert({...row,owner_key:mine?me.id:'casa',start_month:start});
   if(r.error)return errorText(r.error);await loadMonth();return '';
  });
 form.elements.inst.onchange=e=>form.querySelector('.instBox').classList.toggle('hide',!e.target.checked);
 const del=form.querySelector('[data-del]');
 if(del)del.onclick=async()=>{
  if(!confirm('¿Eliminar '+fixedName(f)+'? Deja de proponerse. Los gastos que ya cargaste quedan.'))return;
  const r=await db.from('fixed_expenses').delete().eq('id',f.id);if(r.error){form.querySelector('.dlgMsg').textContent=errorText(r.error);return}
  $('dlg').close();await loadMonth();
 };
}

// ---------- Ingresos extra ----------
function openExtra(){
 const rr=monthRange(currentMonth),t=todayISO();
 openDialog('Ingreso extra','<p class="meta">Suma a lo que te queda. No cambia el reparto y solo lo ves vos.</p>'+field('Qué es','<input name="name" required maxlength="60" value="Aguinaldo">')+
  field('Importe','<input name="amount" data-money inputmode="decimal" required placeholder="$100.000">')+
  field('Fecha','<input name="date" type="date" required min="'+rr.start+'" max="'+rr.end+'" value="'+(t>=rr.start&&t<=rr.end?t:rr.start)+'">'),
  async v=>{const a=parse(v.amount.value);if(!a)return 'Ingresá un importe válido.';
   const r=await db.from('extra_incomes').insert({user_id:me.id,income_date:v.date.value,amount:a,description:v.name.value.trim()});
   if(r.error)return errorText(r.error);await loadMonth();return ''});
}
$('myMonth').addEventListener('click',async e=>{
 if(e.target.closest('[data-extra-new]'))return openExtra();
 const b=e.target.closest('[data-extra-del]');if(!b)return;
 const x=extras.find(i=>String(i.id)===b.dataset.extraDel);if(!x||!confirm('¿Eliminar el ingreso '+(x.description||'extra')+' de '+money(x.amount)+'?'))return;
 const r=await db.from('extra_incomes').delete().eq('id',x.id);if(r.error)alert(errorText(r.error));else await loadMonth();
});

// ---------- Topes por categoría ----------
const capsFor=mine=>Object.fromEntries(budgets.filter(b=>mine?b.owner_key===me.id:b.owner_key==='casa').map(b=>[b.category,num(b.amount)]));
function openBudgets(mine){
 const caps=capsFor(mine),rows=mine?personal:expenses,owner=mine?me.id:'casa';
 const cats=[...new Set([...(mine?PERSONAL_CATS:SHARED_CATS),...Object.keys(caps),...rows.map(x=>x.category)])];
 openDialog(mine?'Mis topes por mes':'Topes de la casa por mes','<p class="meta">'+(mine?'Solo los ves vos.':'Los ven y los pueden cambiar los dos.')+' Dejá vacío lo que no tenga tope.</p>'+
  cats.map((c,i)=>'<div class="field capRow"><label>'+esc(c)+'</label><input name="c'+i+'" data-money inputmode="decimal" placeholder="Sin tope" value="'+(caps[c]?money(caps[c]):'')+'"></div>').join(''),
  async v=>{
   const set=[],drop=[];cats.forEach((c,i)=>{const a=parse(v['c'+i].value);if(a&&a!==caps[c])set.push({owner_key:owner,category:c,amount:a});if(!a&&caps[c])drop.push(c)});
   if(set.length){const r=await db.from('category_budgets').upsert(set,{onConflict:'owner_key,category'});if(r.error)return errorText(r.error)}
   for(const c of drop){const r=await db.from('category_budgets').delete().eq('owner_key',owner).eq('category',c);if(r.error)return errorText(r.error)}
   await loadMonth();return '';
  });
}
$('capsHome').onclick=()=>openBudgets(false);$('capsMine').onclick=()=>openBudgets(true);

// ---------- Compras en cuotas ----------
// Reparte el total en cuotas enteras; la diferencia del redondeo va en la primera
function splitInstallments(total,n){const base=Math.floor(total/n),r=Array(n).fill(base);r[0]+=total-base*n;return r}
function installmentRows(row,n){
 if(!fixedReady)return [row];
 if(n<2)return [{...row,client_id:newId()}];
 const group=newId(),m=row.expense_date.slice(0,7),day=Number(row.expense_date.slice(8));
 return splitInstallments(row.amount,n).map((a,i)=>({...row,amount:a,expense_date:dayInMonth(moveMonth(m,i),day),description:(row.description||row.category)+' (cuota '+(i+1)+'/'+n+')',group_id:group,client_id:newId()}));
}
function installmentHint(amountEl,selectEl,hintEl,dateEl){
 const n=num(selectEl.value),t=parse(amountEl.value);
 hintEl.textContent=n<2?'Si es en cuotas, poné el importe total de la compra.':(t<n?'Poné el importe total de la compra.':n+' cuotas de '+money(splitInstallments(t,n)[1])+', hasta '+monthName(moveMonth(dateEl.value.slice(0,7),n-1))+'.');
}
function enableInstallments(){
 ['instField','pInstField'].forEach(id=>$(id).classList.remove('hide'));
}
[['installments','amount','instHint','date'],['pInstallments','pAmount','pInstHint','pDate']].forEach(([s,a,h,d])=>{
 $(s).innerHTML='<option value="1">En un pago</option>'+Array.from({length:35},(_,i)=>'<option value="'+(i+2)+'">'+(i+2)+' cuotas</option>').join('');
 const go=()=>installmentHint($(a),$(s),$(h),$(d));[s,a,d].forEach(id=>$(id).addEventListener('input',go));$(s).addEventListener('change',go);go();
});
$('installments').addEventListener('change',proposeSplit);
// Borrar una cuota: se puede borrar también las que siguen
async function deleteExpense(table,x){
 const label=table==='personal_expenses'?'¿Eliminar este gasto personal?':'¿Eliminar este gasto?';
 if(!confirm(label))return null;
 if(x.group_id&&confirm('Es una compra en cuotas. ¿Eliminar también las cuotas que siguen?\n\nAceptar: esta y las siguientes. Cancelar: solo esta.'))
  return db.from(table).delete().eq('group_id',x.group_id).gte('expense_date',x.expense_date);
 return db.from(table).delete().eq('id',x.id);
}

// ---------- Nombres de comercios y sugerencia de categoría ----------
const shopKey=t=>String(t||'').toLowerCase().trim().split(/\s+/).join(' ');
function shopName(t){
 const s=String(t||''),k=s.indexOf('*');if(k<0)return s;
 if(!['merpago','mercadopago','mercpago','mpago','mp'].includes(shopKey(s.slice(0,k)).replace(/ /g,'')))return s;
 const rest=s.slice(k+1).trim().toLowerCase().split(/\s+/).map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
 return rest?rest+' (Mercado Pago)':'Mercado Pago';
}
let shopMemory={};
async function loadShopMemory(){
 const cols='description,category,created_at';
 const [a,b]=await Promise.all([db.from('household_expenses').select(cols).order('created_at',{ascending:false}).limit(500),db.from('personal_expenses').select(cols).eq('user_id',me.id).order('created_at',{ascending:false}).limit(500)]);
 const mem={};
 [[a,'s'],[b,'p']].forEach(([r,k])=>(r.data||[]).forEach(x=>{const key=shopKey(x.description);if(key&&(!mem[key]||mem[key].when<x.created_at))mem[key]={when:x.created_at,value:k+'|'+x.category}}));
 shopMemory=mem;
}

// ---------- Buscar y exportar ----------
async function allRows(table,from,to){
 const out=[];
 for(let i=0;;i+=1000){
  let q=db.from(table).select('*').order('expense_date',{ascending:false}).order('id').range(i,i+999);
  if(table==='personal_expenses')q=q.eq('user_id',me.id);if(from)q=q.gte('expense_date',from);if(to)q=q.lte('expense_date',to);
  const r=await q;if(r.error)throw r.error;out.push(...r.data);if(r.data.length<1000)return out;
 }
}
async function everyExpense(withMine,from,to){
 const [a,b]=await Promise.all([allRows('household_expenses',from,to),withMine?allRows('personal_expenses',from,to):[]]);
 return a.map(x=>({...x,mine:false})).concat(b.map(x=>({...x,mine:true}))).sort((x,y)=>y.expense_date<x.expense_date?-1:y.expense_date>x.expense_date?1:0);
}
const plain=t=>String(t).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
$('openSearch').onclick=async()=>{
 const form=openDialog('Buscar gastos',field('Comercio, detalle, categoría, monto o mes','<input name="q" type="search" autocomplete="off" placeholder="Ej.: coto diciembre">')+'<div class="results meta">Cargando…</div>');
 const box=form.querySelector('.results');let rows;
 try{rows=await everyExpense(true)}catch(x){box.textContent=errorText(x);return}
 rows.forEach(x=>{x.find=plain([x.category,x.description,shopName(x.description),money(x.amount),monthName(x.expense_date.slice(0,7))].join(' '))});
 const go=()=>{
  const words=plain(form.elements.q.value).split(/\s+/).filter(Boolean);
  if(!words.length){box.textContent='Escribí algo para buscar en todos los meses.';return}
  const hit=rows.filter(x=>words.every(w=>x.find.includes(w)));
  box.innerHTML='<b>'+hit.length+(hit.length===1?' gasto, ':' gastos, ')+money(hit.reduce((s,x)=>s+num(x.amount),0))+'</b>'+hit.slice(0,100).map(x=>'<div class="fxLine"><span><b>'+esc(shopName(x.description)||x.category)+'</b><small>'+
   esc([x.category,x.expense_date.split('-').reverse().join('/'),x.mine?'Personal':'Pagó '+x.paid_by].join(' · '))+'</small></span><b>'+money(x.amount)+'</b></div>').join('')+(hit.length>100?'<p>Se muestran los 100 más nuevos.</p>':'');
 };
 form.elements.q.oninput=go;go();form.elements.q.focus();
};
function csvCell(t){let s=String(t??'').replace(/[\r\n]+/g,' ');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
$('openExport').onclick=()=>{
 const y=currentMonth.slice(0,4);let file=null;
 const form=openDialog('Exportar a Excel',field('Qué exportar','<select name="range">'+options([['m',monthName(currentMonth)],['y','Todo '+y]],'m')+'</select>')+
  '<label class="check"><input type="checkbox" name="mine"> Incluir mis gastos personales</label><p class="meta">Es un archivo CSV: se abre con Excel, Numbers o Google Sheets.</p>',
  async v=>{
   if(file){
    if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(x){if(x.name!=='AbortError')return 'No se pudo compartir el archivo.'}return ''}
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return '';
   }
   const year=v.range.value==='y',rr=year?{start:y+'-01-01',end:y+'-12-31'}:monthRange(currentMonth);
   const rows=await everyExpense(v.mine.checked,rr.start,rr.end);
   const text='﻿Fecha;Tipo;Categoría;Detalle;Importe;Pagó;División\r\n'+rows.map(x=>[x.expense_date,x.mine?'Personal':'Compartido',csvCell(x.category),csvCell(shopName(x.description)),Math.round(num(x.amount)),x.mine?'':csvCell(x.paid_by),x.mine?'':DIVISIONS[x.split||'sueldo']].join(';')+'\r\n').join('');
   file=new File([text],'gastos-'+(year?y:currentMonth)+'.csv',{type:'text/csv'});
   form.querySelector('.dlgSave').textContent='Compartir o guardar';return rows.length+(rows.length===1?' gasto listo.':' gastos listos.');
  },'Preparar archivo');
 form.addEventListener('change',()=>{file=null;form.querySelector('.dlgSave').textContent='Preparar archivo';form.querySelector('.dlgMsg').textContent=''});
};

// ---------- Carga rápida desde un atajo (dirección terminada en #nuevo) y vuelta a la app ----------
function quickAdd(){
 if(location.hash!=='#nuevo'||!me.id)return;
 history.replaceState(null,'',location.pathname+location.search);
 if(currentMonth!==thisMonth())setMonth(thisMonth());
 showTab('compartidos');$('sFormBox').open=true;amount.focus();
}
window.addEventListener('hashchange',quickAdd);
let lastLoad=Date.now();
document.addEventListener('visibilitychange',()=>{
 if(document.hidden||!me.id||Date.now()-lastLoad<20000)return;
 // No se recarga si hay algo a medio escribir
 if($('dlg').open||editingId||pEditingId||amount.value||pAmount.value||document.activeElement?.matches('input,select'))return;
 loadMonth();
});
