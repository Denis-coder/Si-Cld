/* Помощник · версия 6.0 — команды, проверка базы, планирование.
   Всё считается на телефоне по заложенным правилам: внешних сервисов и платных API нет, данные наружу не уходят. */
const HV={seg:'cmd',last:''};
const REFINE=/^\s*(а|и|ещё|еще|теперь|только|из них|среди них|то же|уточни|добавь|сузь|кроме)(?![а-я])/i;
function mergeP(prev,cur){const M={...prev,raw:cur.raw,_T:cur.raw,ai:cur.ai,intent:cur.intent==='count'?'count':'show',edit:null,clarify:'',aiAsk:''};
  if(cur.kinds.length)M.kinds=cur.kinds;if(cur.depts.length)M.depts=cur.depts;if(cur.sheets.length)M.sheets=cur.sheets;if(cur.status)M.status=cur.status;if(cur.scope!=='work')M.scope=cur.scope;
  if(cur.conds.length)M.conds=[...prev.conds.filter(c=>!cur.conds.some(x=>x.k===c.k)),...cur.conds];if(cur.empties.length)M.empties=[...new Set([...prev.empties,...cur.empties])];
  if(cur.until)M.until=cur.until;if(cur.neg&&(cur.neg.depts.length||cur.neg.sheets.length||cur.neg.kinds.length))M.neg=cur.neg;if(cur.group)M.group=cur.group;return M}
function newEx(q){const ex=document.createElement('div');ex.className='ex';ex.innerHTML=`<div class="qb">${esc(q)}</div><div class="ab"><p class="sub">Анализирую…</p></div>`;$('#cres').appendChild(ex);ex.scrollIntoView({behavior:'smooth',block:'start'});return ex.querySelector('.ab')}
const scrollEx=a=>{const e=a&&a.closest&&a.closest('.ex');if(e)e.scrollIntoView({behavior:'smooth',block:'start'})};
const harr=d=>Array.isArray(d)?d:(d&&d.entries)||[];
const lc=s=>String(s||'').toLowerCase().replace(/ё/g,'е');
const PH=/^(б\/н|бн|отсутствует|заглушка|нет|-|—|)$/i;
const KIND_NAMES={mano:'манометры',termomano:'термоманометры',bimetal:'биметаллические термометры',manotherm:'манометрические термометры',thermo_all:'термометры',electro:'электроконтактные манометры'};
function kindOk(k,r){const n=lc(r.name);
  switch(k){case'mano':return n.includes('манометр')&&!n.includes('термоманометр')&&!n.includes('термометр');case'termomano':return n.includes('термоманометр');
    case'bimetal':return n.includes('биметалл');case'manotherm':return n.includes('термометр')&&n.includes('манометр');case'thermo_all':return n.includes('термометр');case'electro':return n.includes('электроконтакт')}return false}
const deptNo=r=>{const m=lc(r.dept||'').match(/кц\s*№?\s*(\d+)/);return m?m[1]:''};
const deptKey=(sh,r)=>{const n=deptNo(r);if(n)return'КЦ № '+n;const m=lc(sh).match(/кц\s*(\d+)/);return m?'КЦ № '+m[1]:(String(r.dept||'').trim()||'прочие')};
const scopeRows=P=>allRows().filter(a=>P.scope==='all'||(P.scope==='res'?isRes(a.sh):!isRes(a.sh)));
const fmtD=d=>d.toLocaleDateString('ru');
/* ---------- разбор команды ---------- */
const FA=[['inst','дат[а-я\\w]+\\s+установк[а-я\\w]+'],['interval','межповерочн[а-я\\w]+\\s+интервал[а-я\\w]*|интервал[а-я\\w]*'],['date','дат[а-я\\w]+\\s+(?:последн[а-я\\w]+\\s+)?(?:поверк[а-я\\w]+|калибровк[а-я\\w]+)|клейм[а-я\\w]*|поверк[а-я\\w]+|калибровк[а-я\\w]+'],['kind','п\\/к|вид[а-я\\w]*\\s+(?:поверк[а-я\\w]+|калибровк[а-я\\w]+)'],['year','год[а-я\\w]*\\s+выпуск[а-я\\w]+'],['cls','класс[а-я\\w]*(?:\\s+точност[а-я\\w]+)?'],['range','диапазон[а-я\\w]*'],['sn','заводск[а-я\\w]+\\s+номер[а-я\\w]*|серийн[а-я\\w]+\\s+номер[а-я\\w]*|номер[а-я\\w]*'],['type','тип(?:а|у|ом|ы|ов|ам)?'],['name','наименован[а-я\\w]+'],['dept','подразделен[а-я\\w]+'],['object','объект[а-я\\w]*(?:\\s+установк[а-я\\w]+)?'],['place','мест[а-я\\w]*\\s+установк[а-я\\w]+|мест(?:о|а|у|ом)']];
function findField(t,from){let best=null;for(const[k,al]of FA){const re=new RegExp('(^|[^а-я0-9])('+al+')(?![а-я])','g');re.lastIndex=from>0?from-1:0;let m;
  while(m=re.exec(t)){const s=m.index+m[1].length;if(s<from)continue;if(!best||s<best.s||(s===best.s&&m[2].length>best.e-best.s))best={k,s,e:s+m[2].length};break}}return best}
function resolveDept(v){const m=lc(v).match(/(\d+)/);if(m&&/кц|цех/.test(lc(v))){const cnt=new Map();allRows().forEach(a=>{const d=String(a.r.dept||'').trim();if(d&&deptNo(a.r)===m[1])cnt.set(d,(cnt.get(d)||0)+1)});
  const best=[...cnt].sort((a,b)=>b[1]-a[1])[0];if(best)return best[0]}return v}
/* ---------- «умные» значения клейма: «на годное», «на 26 год», «+2 года» ---------- */
const CURY=()=>{const d=new Date();return{y:d.getFullYear(),q:Math.floor(d.getMonth()/3)+1}};
function parseStamp(raw){const t0=String(raw||'').replace(/[\\\s]/g,'');if(!t0)return null;let m;
  if(m=t0.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/))return{t:'d',d:+m[1],m:+m[2],y:+m[3]};
  if(m=t0.match(/^(\d{1,2})\.(\d{4})$/))return{t:'my',m:+m[1],y:+m[2]};
  const t=t0.toLowerCase().replace(/[-_.,\/]/g,'');
  if(m=t.match(/^([1-4])[кk](\d{2})(дяу)?$/))return{t:'qk',q:+m[1],y:2000+ +m[2],dya:!!m[3]};
  if(m=t.match(/^(\d{2})дяу([1-4])[кk]$/))return{t:'dq1',q:+m[2],y:2000+ +m[1]};
  if(m=t.match(/^дяу(\d{2})([1-4])[кk]$/))return{t:'dq2',q:+m[2],y:2000+ +m[1]};
  if(m=t.match(/^(?:(\d{2})дяу|дяу(\d{2}))$/))return{t:'dya',y:2000+ +(m[1]||m[2])};
  return null}
function fmtStamp(p,y){const yy=String(y).slice(-2);
  switch(p.t){case'qk':return p.q+'К'+yy+(p.dya?'ДЯУ':'');case'dq1':return yy+'ДЯУ'+p.q+'К';case'dq2':return'ДЯУ'+yy+p.q+'К';case'dya':return yy+'ДЯУ';
    case'd':{const dim=new Date(y,p.m,0).getDate();return String(Math.min(p.d,dim)).padStart(2,'0')+'.'+String(p.m).padStart(2,'0')+'.'+y}
    case'my':return String(p.m).padStart(2,'0')+'.'+y}}
function dateSpec(v){const t=lc(v).replace(/[«»"]/g,'').trim().replace(/^(?:на\s+)?(?:клейм[а-я]*|дат[а-я]*|значени[а-я]*)\s+/,'').replace(/^на\s+/,'');
  if(/^(?:годн[а-я]*|действующ[а-я]*|свеж[а-я]*|актуальн[а-я]*|нов[а-я]*|следующ[а-я]*)(?:\s+(?:клейм[а-я]*|значени[а-я]*|дат[а-я]*|срок[а-я]*))?$/.test(t))return{type:'fresh'};
  let m=t.match(/^(\d{4}|\d{2})\s*[-–]?\s*(?:й|го|ый|ого)?\s*(?:год[а-я]*|г\.?)$/);if(m)return{type:'year',year:m[1].length===2?2000+ +m[1]:+m[1]};
  if(m=t.match(/^(?:\+|плюс\s+|продл[а-я]*\s+(?:на\s+)?|добав[а-я]*\s+)?(\d+|один|одн[а-я]*|два|две|три)\s*(?:год[а-я]*|лет)(?:\s+вперед|\s+вперёд)?$/)){const w={один:1,одн:1,два:2,две:2,три:3};return{type:'shift',n:/^\d+$/.test(m[1])?+m[1]:(w[m[1]]||w[m[1].slice(0,3)]||1)}}
  if(/^(?:год|на\s+год)$/.test(t))return{type:'shift',n:1};return null}
const dynLabel=d=>d.type==='fresh'?'годное клеймо: к прежнему клейму прибавляется срок действия (манометры и термоманометры +1 год, термометры +2 года), квартал сохраняется':d.type==='year'?`клеймо ${d.year} года (квартал и формат записи сохраняются)`:`прежнее клеймо + ${d.n} г.`;
function dateStyle(r){const k=String(r.kind||'').trim().toLowerCase()[0];if(k==='п'||k==='p')return'ДЯУ';if(k==='к'||k==='k')return'К';return/дяу/i.test(r.date||'')?'ДЯУ':'К'}
function fallbackStamp(r,y){const c=CURY(),yy=String(y).slice(-2);if(dateStyle(r)==='ДЯУ')return{v:yy+'ДЯУ',fb:true};if(y===c.y)return{v:c.q+'К'+yy,fb:true};return{need:true}}
function dynNew(d,r){const p=parseStamp(r.date);
  if(d.type==='year')return p?{v:fmtStamp(p,d.year)}:fallbackStamp(r,d.year);
  if(!p)return fallbackStamp(r,CURY().y);
  if(d.type==='fresh'){const c=status(r).c;if(c==='grn'||c==='yel')return{v:String(r.date),skip:true}}   // уже годен — не меняем
  const step=d.type==='shift'?d.n:Math.max(1,Math.round(ivOf(r)/12));let y=p.y+step,v=fmtStamp(p,y);
  if(d.type==='fresh')for(let i=0;i<12&&status({...r,date:v}).c==='red';i++){y+=step;v=fmtStamp(p,y)}   // «годное» = не просроченное
  return{v}}
function normVal(k,v){v=String(v).trim();
  if(k==='interval'){const l=lc(v);if(/полгода/.test(l))return'6';const y=l.match(/(\d+)\s*(?:год|лет)/);if(y)return String(12*+y[1]);if(/^(?:один\s+)?год$/.test(l))return'12';if(/^два\s+года/.test(l))return'24';const m=v.match(/\d+/);return m?m[0]:v}
  if(k==='kind'){const l=lc(v);if(/калибр|^к$/.test(l))return'К';if(/повер|^п$/.test(l))return'П';return v}
  if(k==='date'||k==='inst'){v=v.replace(/^(?:клейм[а-я]*|дат[а-я]*|значени[а-я]*)\s+/i,'');return v.toUpperCase().replace(/\s+/g,'')}
  if(k==='dept')return resolveDept(v);return v}
function parseEdit(P,T,t,vs,ve){const f=findField(t,ve);let k=null,old=null,nv=null,selTxt='',mid='';
  const take=from=>{let s=t.slice(from);const lead=s.length-s.trimStart().length;from+=lead;s=t.slice(from);
    if(s[0]==='"'){const q=s.indexOf('"',1),end=q<0?s.length:q;return{v:T.slice(from+1,from+end),to:from+end+1}}
    const m=/[,;]|\sно\s|\sтолько\s|\sпри условии|\sу всех\s|\sво всех\s|\sгде\s/.exec(s),end=m?m.index:s.length;return{v:T.slice(from,from+end).replace(/[\s.]+$/,''),to:from+end}};
  if(f){k=f.k;const rest=t.slice(f.e);let m=/^\s*(?:с|со)\s+(.+?)\s+на\s+/.exec(rest),vstart=null;
    if(m){const i=f.e+rest.indexOf(m[1]);old=T.slice(i,i+m[1].length);vstart=f.e+m[0].length}
    else{m=/^\s*(?:его|ее|их)?\s*(?:на|=|:|—|-)\s*/.exec(rest);if(m)vstart=f.e+m[0].length;
      else{const li=rest.lastIndexOf(' на ');if(li>=0){vstart=f.e+li+4;mid=rest.slice(0,li)}}}   // «измени дату у манометров ГПА 61 на 4К26»
    if(vstart!=null){const v=take(vstart);nv=v.v;selTxt=t.slice(0,vs)+' '+t.slice(ve,f.s)+' '+mid+' '+t.slice(v.to)}}
  else{const before=t.slice(0,vs);let f0=null,pos=0,x;while(x=findField(before,pos)){f0=x;pos=x.e}
    const m=/^\s*(?:его|ее|их|это|значение)?\s*на\s+/.exec(t.slice(ve));
    if(f0&&m){k=f0.k;const tail=before.slice(f0.e),om=/^[\s,:=—-]*(?:указан[а-я\w]*|стоит|равен|равно)?\s*"?([^,;"]+?)"?\s*(?:,|;|$)/.exec(tail);
      if(om){const i=f0.e+tail.indexOf(om[1]);old=T.slice(i,i+om[1].length)}
      const v=take(ve+m[0].length);nv=v.v;selTxt=t.slice(0,f0.s)+' '+t.slice(v.to)}}
  if(k&&nv!=null&&nv!==''){let dyn=null;if(k==='date')dyn=dateSpec(nv);if(k==='inst'){const sp=dateSpec(nv);if(sp&&sp.type==='year')nv=String(sp.year);else if(sp&&sp.type==='fresh')nv=String(CURY().y)}
    P.edit={k,old:old!=null?normVal(k,old):null,nv:dyn?dynLabel(dyn):normVal(k,nv),dyn};if(P.edit.old!=null)P.conds.push({k,mode:'eq',v:P.edit.old})}
  return selTxt||t}
function kindsIn(w){const k=[],ts=w.replace(/термоманометр[а-я\w]*/g,' ').replace(/термометр[а-я\w]*\s+манометрическ[а-я\w]*|манометрическ[а-я\w]*\s+термометр[а-я\w]*/g,' ');
  if(/термоманометр/.test(w))k.push('termomano');if(/манометрическ/.test(w))k.push('manotherm');if(/биметалл/.test(w))k.push('bimetal');
  if(/термометр/.test(w.replace(/термометр[а-я\w]*\s+(?:биметалл|манометрическ)[а-я\w]*/g,' ').replace(/(?:биметалл|манометрическ)[а-я\w]*\s+термометр[а-я\w]*/g,' ')))k.push('thermo_all');
  if(/электроконтакт/.test(w))return['electro'];if(/манометр/.test(ts))k.push('mano');return[...new Set(k)]}
const DEPT_RES=[/(?:кц|цех[а-я\w]*)\s*(?:№|n)?\s*\d+(?:\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:,|и|или|\/)\s*(?:(?:кц|цех[а-я\w]*)\s*(?:№|n)?\s*)?\d+)*/g,/\d+(?:\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:,|и|или|\/)\s*\d+)*\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:цех[а-я\w]*|кц)(?![а-я])/g];
function negParse(P,ph){ph=' '+ph+' ';if(/резерв/.test(ph))P.neg.res=true;
  for(const re of DEPT_RES){ph=ph.replace(new RegExp(re.source,'g'),m=>{(m.match(/\d+/g)||[]).forEach(n=>{if(!P.neg.depts.includes(n))P.neg.depts.push(n)});return' '})}
  for(const n of Object.keys(S.sheets)){const nm=lc(n).trim();if(nm.length<3)continue;if(new RegExp('(^|[^а-я0-9])'+nm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s*')+'(?![а-я0-9])').test(ph))P.neg.sheets.push(n)}
  kindsIn(ph).forEach(k=>{if(!P.neg.kinds.includes(k))P.neg.kinds.push(k)})}
const NEGV=/(?:кроме|за\s+исключением|исключая|не\s+считая|не\s+включая|помимо)\s+/g;
function nextTarget(t){let m;
  if(m=/^\s*резерв[а-я\w]*/.exec(t))return{text:m[0],len:m[0].length};
  for(const re of DEPT_RES){const r=new RegExp('^\\s*(?:'+re.source+')');if(m=r.exec(t))return{text:m[0],len:m[0].length}}
  for(const n of Object.keys(S.sheets).sort((a,b)=>b.length-a.length)){const nm=lc(n).trim();if(nm.length<3)continue;const r=new RegExp('^\\s*'+nm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s*')+'(?![а-я0-9])');if(m=r.exec(t))return{text:m[0],len:m[0].length}}
  if(m=/^\s*(?:(?:биметалл|манометрическ)[а-я\w]*\s+термометр[а-я\w]*|(?:термоманометр|манометр|термометр|биметалл|электроконтакт)[а-я\w]*(?:\s+(?:биметалл|манометрическ|технич|электроконтакт)[а-я\w]*)?)/.exec(t))return{text:m[0],len:m[0].length};
  return null}
function stripNeg(P,w){let m;NEGV.lastIndex=0;   // «кроме КЦ 6, ГПА 61 и резерва»: перечисление целей, дальше — обычные условия
  while(m=NEGV.exec(w)){const start=m.index;let pos=m.index+m[0].length,taken='';
    for(;;){const t=nextTarget(w.slice(pos));if(!t)break;taken+=' '+t.text;pos+=t.len;const sep=/^\s*(?:,|;|и|или)\s*/.exec(w.slice(pos));if(sep&&nextTarget(w.slice(pos+sep[0].length)))pos+=sep[0].length;else break}
    if(taken){negParse(P,taken);w=w.slice(0,start)+' '.repeat(pos-start)+w.slice(pos);NEGV.lastIndex=0}}
  return w}
function parseSel(P,s){let w=' '+s+' ';{const ex=/(^|\s)(\d{1,5})\s+(?:просрочен|скоро|годн|прибор|манометр|термометр|термоманометр|си(?![а-я]))/.exec(w);if(ex)P.expect=+ex[2]}const eat=(re,fn)=>{w=w.replace(re,(...a)=>{fn(...a);return' '.repeat(a[0].length)})};
  eat(/не\s+в\s+резерв[а-я\w]*|без\s+резерв[а-я\w]*/,()=>P.neg.res=true);
  w=stripNeg(P,w);
  eat(/по\s+(?:цехам|подразделениям|кц)(?![а-я])/,()=>P.group='dept');eat(/по\s+(?:типам|видам|наименованиям)(?![а-я])/,()=>P.group='type');eat(/по\s+листам(?![а-я])/,()=>P.group='sheet');
  eat(/(?:во?\s+)?(?:всех\s+(?:приборов|си\b)|во\s+всей\s+базе)/,()=>P.all=true);
  eat(/без\s+дат[а-я\w]*|нет\s+дат[а-я\w]*|не\s+указан[а-я\w]*\s+дат[а-я\w]*|без\s+клейма/,()=>P.status='none');
  eat(/просрочен[а-я\w]*|истек[а-я\w]*\s+срок[а-я\w]*|просрочк[а-я\w]*/,()=>P.status='red');eat(/скоро\s+истека[а-я\w]*|истека[а-я\w]+|подходит\s+срок|подходящ[а-я\w]+\s+срок|(^|\s)скоро(?![а-я])/,()=>P.status='yel');eat(/(^|\s)годн[а-я\w]*/,()=>P.status='grn');
  eat(/(?:везде|все\s+листы|включая\s+резерв|и\s+резерв|и\s+в\s+резерве)/,()=>P.scope='all');if(P.scope!=='all')eat(/резерв[а-я\w]*/,()=>P.scope='res');
  const now=new Date(),td=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  eat(/до\s+конца\s+года/,()=>P.until=new Date(td.getFullYear(),11,31));eat(/до\s+конца\s+месяца|в\s+этом\s+месяце/,()=>P.until=new Date(td.getFullYear(),td.getMonth()+1,0));
  eat(/на\s+этой\s+неделе/,()=>P.until=new Date(td.getFullYear(),td.getMonth(),td.getDate()+7));
  eat(/(?:в\s+течение|в\s+ближайшие|за\s+ближайшие|через|ближайшие)\s+(\d+)\s*(дн[а-я\w]*|недел[а-я\w]*|мес[а-я\w]*)/,(m,n,u)=>{n=+n;P.until=/^дн/.test(u)?new Date(td.getFullYear(),td.getMonth(),td.getDate()+n):/^нед/.test(u)?new Date(td.getFullYear(),td.getMonth(),td.getDate()+7*n):new Date(td.getFullYear(),td.getMonth()+n,td.getDate())});
  for(const re of[/(?:кц|цех[а-я\w]*)\s*(?:№|n)?\s*\d+(?:\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:,|и|или|\/)\s*(?:(?:кц|цех[а-я\w]*)\s*(?:№|n)?\s*)?\d+)*/g,/\d+(?:\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:,|и|или|\/)\s*\d+)*\s*[-–]?\s*(?:й|го|м|ом|х|ых)?\s*(?:цех[а-я\w]*|кц)(?![а-я])/g])eat(re,m=>{(m.match(/\d+/g)||[]).forEach(n=>{if(!P.depts.includes(n))P.depts.push(n)})});   // «КЦ 6 и 7», «6 и 7 цехов», «КЦ 6, КЦ 7»
  for(const n of Object.keys(S.sheets)){const nm=lc(n).trim();if(nm.length<3)continue;const re=new RegExp('(^|[^а-я0-9])'+nm.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s*')+'(?![а-я0-9])');if(re.test(w)){P.sheets.push(n);w=w.replace(re,m=>' '.repeat(m.length))}}
  P.kinds=kindsIn(w);
  const re1=/(?:не\s+(?:указан[а-я\w]*|заполнен[а-я\w]*|задан[а-я\w]*)|пуст[а-я\w]*|отсутствует|отсутствуют|без)\s+(?:поле\s+)?/g;let m;
  while(m=re1.exec(w)){const e=m.index+m[0].length,f=findField(w,e);if(f&&f.s-e<=2){P.empties.push(f.k);w=w.slice(0,m.index)+' '.repeat(f.e-m.index)+w.slice(f.e)}}
  for(const[k,al]of FA){const re=new RegExp('('+al+')\\s+(?:не\\s+(?:указан[а-я\\w]*|заполнен[а-я\\w]*)|пуст[а-я\\w]*)','g');w=w.replace(re,()=>{P.empties.push(k);return' '})}
  P.empties=[...new Set(P.empties)];if(P.neg.res)P.scope='work';
  const used=[];for(const[k,al]of FA){const re=new RegExp('(^|[^а-я0-9])('+al+')(?![а-я])','g');let mm;
    while(mm=re.exec(w)){const s=mm.index+mm[1].length,e=s+mm[2].length;if(used.some(u=>s<u[1]&&e>u[0]))continue;
      const after=w.slice(e),vm=/^[,\s]*(?:(содержит|содержащ[а-я\w]*|начинающ[а-я\w]*\s*(?:ся|имся|имися)?\s*(?:на|с)|заканчивающ[а-я\w]*\s*(?:ся|имся)?\s*на|равен|равно|=|:|—|-|указан[а-я\w]*|стоит)\s*)?"?([^,;"]+?)"?\s*(?=$|[,;]|\s+(?:и|но|только)\s)/.exec(after);
      if(!vm||!vm[2].trim()||/^(у|в|на|по|и|или|все|всех)$/.test(vm[2].trim()))continue;
      if(['interval','year','cls','inst','date'].includes(k)&&!/\d/.test(vm[2]))continue;   // числовое поле без цифр — это не условие
      const vv=vm[2].trim(),md=vm[1]?(/начинающ/.test(vm[1])?'starts':/заканчивающ/.test(vm[1])?'ends':/содерж/.test(vm[1])?'contains':'eq'):(['interval','year','cls','kind','date','inst','sn'].includes(k)?'eq':'contains');
      const rawV=P._T.slice(e+vm[0].indexOf(vm[2]),e+vm[0].indexOf(vm[2])+vm[2].length-(vm[2].length-vv.length));
      P.conds.push({k,mode:md,v:k==='interval'?normVal(k,vv):vv});used.push([s,e+vm[0].length])}}
  used.forEach(u=>{w=w.slice(0,u[0])+' '.repeat(u[1]-u[0])+w.slice(u[1])});
  w=w.replace(/(?:термоманометр|манометр|термометр|биметалл|электроконтакт)[а-я\w]*/g,' ');
  P.rest=w.split(/[^а-яa-z0-9]+/).filter(x=>x.length>=4&&!STOP.has(x));
}
const STOP=new Set('покажи показать покажите найди найти выведи вывести отобрази дай дайте список сформируй сформировать сколько посчитай подсчитай количество мне нам пожалуйста приборы приборов прибор приборам средства средств измерений поверки поверка поверку поверить калибровки калибровка калибровку нужно надо нужны пора которые которых который какие какой какая какое есть этих таких такие только также ещё еще чтобы если когда после перед между рабочих рабочие листы листов лист всех все всё всего сейчас сегодня данных данные базе базы таблице таблицы'.split(' '));
const EDIT_VERB=/(^|[^а-я])(поменяй|поменять|замени|заменить|измени|изменить|установи|установить|поставь|поставить|задай|задать|присвой|присвоить|смени|сменить|исправь|исправить|обнови|обновить|впиши|вписать|проставь|проставить)(?![а-я])/;
function parseCmd(raw){const T=raw.trim(),t=lc(T).replace(/[«»“”]/g,'"');
  const P={raw:T,_T:T,rest:[],intent:'',kinds:[],depts:[],neg:{depts:[],sheets:[],kinds:[],res:false},sheets:[],status:null,scope:'work',conds:[],empties:[],until:null,group:null,edit:null,all:false};let sel=t;const vm=EDIT_VERB.exec(t);
  if(vm){P.intent='edit';const vs=vm.index+vm[1].length;sel=parseEdit(P,T,t,vs,vs+vm[2].length)}
  else if(/(^|[^а-я])(сколько|посчитай|подсчитай|количество)(?![а-я])/.test(t))P.intent='count';
  else if(/какие\s+изменени|что\s+(?:менял|изменил|делал|добавил|удалил)|кто\s+(?:менял|изменил|добавил|удалил)|история|изменени[а-я\w]+\s+внес|добавлен[а-я\w]*\s+в\s+этом|что\s+нового/.test(t))P.intent='hist';
  else if(/одинаков[а-я\w]+\s+(?:заводск[а-я\w]+\s+)?номер|дубл/.test(t))P.intent='dups';else P.intent='show';
  if(P.intent!=='hist'&&P.intent!=='dups'){parseSel(P,sel);const ab=unknownAbbr(T,sel);if(ab&&!P.sheets.length)P.clarify='Не нашёл в таблице лист или объект «'+ab+'». '+(typeof similarSheets==='function'?similarSheets(ab):'Уточните название.')}return P}
function unknownAbbr(T,sel){const up=(T.match(/[А-ЯЁ]/g)||[]).length,lo=(T.match(/[а-яё]/g)||[]).length;if(up>lo)return'';
  const known=new Set(['КЦ','ДЯУ','СИ','ГПА','АСУ','ТМ','ПЭБ','ОГ','АВО']);Object.keys(S.sheets).forEach(n=>n.split(/[\s\-_.,]+/).forEach(w=>known.add(w.toUpperCase())));allRows().forEach(a=>{const d=String(a.r.dept||'').toUpperCase().match(/[А-ЯЁ]{3,}/g);if(d)d.forEach(w=>known.add(w))});
  const bad=[...new Set(T.match(/[А-ЯЁ]{3,}/g)||[])].filter(w=>!known.has(w)&&lc(sel).includes(lc(w)));return bad[0]||''}
function rowOk(P,sh,r){const ks=keysOf(sh);
  if(P.kinds.length&&!P.kinds.some(k=>kindOk(k,r)))return false;
  if(P.depts.length&&!P.depts.some(d=>deptNo(r)===d||new RegExp('кц\\s*'+d+'(?!\\d)').test(lc(sh))))return false;
  if(P.sheets.length&&!P.sheets.includes(sh))return false;
  const N=P.neg;if(N){if(N.depts.length&&N.depts.some(d=>deptNo(r)===d||new RegExp('кц\\s*'+d+'(?!\\d)').test(lc(sh))))return false;if(N.sheets.includes(sh))return false;if(N.kinds.length&&N.kinds.some(k=>kindOk(k,r)))return false}
  if(P.status){const c=status(r).c;if(P.status==='none'?c!=='':c!==P.status)return false}
  for(const e of P.empties)if(!ks.includes(e)||String(r[e]||'').trim())return false;
  for(const c of P.conds){if(!ks.includes(c.k))return false;const v=norm(r[c.k]),w=norm(c.v);
    if(c.mode==='eq'){if(v!==w)return false}else if(c.mode==='starts'){if(!v.startsWith(w))return false}else if(c.mode==='ends'){if(!v.endsWith(w))return false}else if(!lc(r[c.k]).includes(lc(c.v).trim()))return false}
  if(P.until){const d=due(r);if(!d)return false;if(new Date(d.getFullYear(),d.getMonth(),d.getDate()-1)>P.until)return false}
  return true}
const hasSel=P=>P.kinds.length||P.depts.length||(P.neg&&(P.neg.depts.length||P.neg.sheets.length||P.neg.kinds.length))||P.sheets.length||P.status||P.conds.length||P.empties.length||P.until||P.all;
function describe(P){const a=[];if(P.inherit)a.push('как в прошлом запросе');if(P.ai)a.push('ИИ');
  a.push(P.kinds.length?P.kinds.map(k=>KIND_NAMES[k]).join(' + '):'все приборы');
  if(P.depts.length)a.push('подразделения: КЦ № '+P.depts.join(', '));if(P.sheets.length)a.push('листы: '+P.sheets.join(', '));
  if(P.status)a.push({red:'просроченные',yel:'скоро истекает',grn:'годные',none:'без даты'}[P.status]);
  P.conds.forEach(c=>a.push(`${ALL[c.k]} ${{eq:'=',starts:'начинается с',ends:'заканчивается на',contains:'содержит'}[c.mode]} «${c.v}»`));
  P.empties.forEach(k=>a.push(`не заполнено: ${ALL[k]}`));if(P.until)a.push('срок до '+fmtD(P.until));if(P.neg){const n=[];if(P.neg.depts.length)n.push('КЦ № '+P.neg.depts.join(', '));if(P.neg.sheets.length)n.push('листы '+P.neg.sheets.join(', '));if(P.neg.kinds.length)n.push(P.neg.kinds.map(k=>KIND_NAMES[k]).join(' + '));if(n.length)a.push('кроме: '+n.join('; '))}
  a.push(P.scope==='all'?'рабочие листы и резерв':P.scope==='res'?'только резерв':'рабочие листы (без резерва)');return a.join(' · ')}
function planEdit(P){const E=P.edit,rows=scopeRows(P).filter(a=>rowOk(P,a.sh,a.r)),ch=[];let same=0,na=0,fb=0,need=0;
  rows.forEach(a=>{if(!keysOf(a.sh).includes(E.k)){na++;return}const cur=String(a.r[E.k]||'');let nv=E.nv;
    if(E.dyn){const d=dynNew(E.dyn,a.r);if(d.need){need++;return}if(d.skip){same++;return}if(d.fb)fb++;nv=d.v}
    if(cur===nv){same++;return}ch.push({s:a.sh,id:a.r.id,k:E.k,o:cur,n:nv,r:a.r})});
  const plan={title:`Команда: ${P.raw}`,found:rows.length,ch,same,na,dels:[]};
  if(E.dyn){plan.sameLabel=E.dyn.type==='fresh'?'уже годны, не меняются':'уже так';plan.note=dynLabel(E.dyn)+(fb?`. У ${fb} приб. клейма не было — поставлен текущий период`:'');
    if(need)plan.error=`У ${need} приб. нет клейма, а для калибровки («К») квартал можно подобрать только в текущем году. Напишите клеймо явно, например «на 4К27».`;
    if(E.k==='date'){const af={grn:0,yel:0,red:0};ch.forEach(c=>{const x=status({...c.r,[c.k]:c.n}).c;if(af[x]!==undefined)af[x]++});plan.after=af}}
  if(P.expect!=null&&P.expect!==rows.length)plan.warn=`Вы написали ${P.expect}, а подходит приборов: ${rows.length}. Проверьте условия.`;
  return plan}
/* ---------- вывод ---------- */
function showIds(ids,label){const rows=allRows().filter(a=>ids.has(a.r.id)),res=rows.some(a=>isRes(a.sh)),wk=rows.some(a=>!isRes(a.sh));
  S.ids=ids;S.idl=label;S.tab='j';S.cur=res&&wk?'@all':res?'#res':'*';S.q='';S.flt='';S.tp='';S.ff={};S.open=null;S.lim=40;draw();scrollTo(0,0)}
const csvOf=rows=>[['Подразделение','Лист','Наименование','Тип','Заводской №','Место установки','Дата (клеймо)','Срок до','Осталось']].concat(rows.map(a=>{const d=due(a.r),s=status(a.r);return[deptKey(a.sh,a.r),a.sh,a.r.name,a.r.type,a.r.sn,a.r.place||'резерв',a.r.date||'',d?dueText(a.r):'',s.c?leftText(a.r,s.c):'']}));
function dlCsv(name,rows){const csv='\ufeff'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(';')).join('\r\n'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=name;a.click()}
function printHtml(title,body){const w=window.open('','_blank');w.document.write(`<!doctype html><meta charset=utf-8><title>${esc(title)}</title><style>body{font:12px Arial;margin:12mm}h1{font-size:17px;margin:0 0 4px}h2{font-size:13px;margin:14px 0 4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 5px;text-align:left;font-size:11px}.n{text-align:right}@media print{.np{display:none}}</style><div class=np style="margin-bottom:8px"><button onclick=print()>Печать / PDF</button></div><h1>${esc(title)}</h1><div>Дата: ${fmtD(new Date())}</div>${body}`);w.document.close()}
function tableHtml(rows){const g={};rows.forEach(a=>{(g[deptKey(a.sh,a.r)]=g[deptKey(a.sh,a.r)]||[]).push(a)});
  return Object.entries(g).sort((a,b)=>a[0].localeCompare(b[0],'ru',{numeric:true})).map(([d,l])=>`<h2>${esc(d)} — ${l.length}</h2><table><tr><th>Лист</th><th>Наименование</th><th>Тип</th><th>Зав. №</th><th>Место установки</th><th>Клеймо</th><th>Срок</th></tr>${l.map(a=>{const s=status(a.r);return`<tr><td>${esc(a.sh)}</td><td>${esc(a.r.name)}</td><td>${esc(a.r.type)}</td><td>${esc(a.r.sn)}</td><td>${esc(a.r.place||'резерв')}</td><td>${esc(a.r.date)}</td><td>${s.c?esc(leftText(a.r,s.c)):''}</td></tr>`}).join('')}</table>`).join('')}
const cnt=(rows,fn)=>{const m=new Map();rows.forEach(a=>{const k=fn(a);m.set(k,(m.get(k)||0)+1)});return[...m].sort((x,y)=>y[1]-x[1])};
const chipsHtml=a=>a.map(([k,v])=>`<span class="tc">${esc(k)} <b>${v}</b></span>`).join(' ');
const EXAMPLES=['Покажи просроченные манометры КЦ 7','Сколько термометров нужно поверить до конца года','Покажи приборы без даты поверки','Найди приборы с одинаковыми заводскими номерами','Список просроченных манометров по цехам','Найди приборы, у которых не заполнено место установки','Какие изменения внесли за последнюю неделю','Поменяй у всех манометров КЦ 7 межповерочный интервал с 12 на 6 месяцев'];
function showFind(P,out){
  if(!hasSel(P)){out.innerHTML=`<div class="set"><b>Не понял, что именно искать.</b><div class="sub">Укажите вид прибора (манометры, термометры…), подразделение (КЦ 7), лист (ГПА 61), статус (просроченные, скоро истекает, без даты) или условие («где место установки содержит насосная»). Примеры выше.</div></div>`;return}
  const rows=scopeRows(P).filter(a=>rowOk(P,a.sh,a.r)),G=[],GL=[];
  const grp=(label,pred)=>{G.push(new Set(rows.filter(pred).map(a=>a.r.id)));GL.push(label);return G.length-1};
  const chipsOf=fn=>cnt(rows,fn).map(([k,v])=>`<button class="tc" data-gi="${grp(k,a=>fn(a)===k)}">${esc(k)} <b>${v}</b></button>`).join(' ')||'—';
  const gfn=P.group==='dept'?(a=>deptKey(a.sh,a.r)):P.group==='sheet'?(a=>a.sh):null;
  out.innerHTML=`<div class="set"><div class="sub">Понял так: ${esc(describe(P))}</div>${P.expect!=null&&P.expect!==rows.length?`<div class="sub warn">Вы написали ${P.expect}, а найдено ${rows.length}.</div>`:''}${P.rest&&P.rest.length&&!P.ai?`<div class="sub warn">Не учтены слова: ${esc(P.rest.join(', '))}</div>`:''}<button class="num" data-r="show" title="Открыть в журнале">${rows.length}</button>${rows.length?'<div class="sub">нажмите на число, на группу или на прибор — откроется журнал</div>':''}
   ${gfn?`<table class="tbl"><tr><th>${P.group==='dept'?'Подразделение':'Лист'}</th><th class="n">Приборов</th></tr>${cnt(rows,gfn).map(([k,v])=>`<tr class="dv" data-gi="${grp(k,a=>gfn(a)===k)}"><td>${esc(k)}</td><td class="n">${v}</td></tr>`).join('')}</table>`:''}
   <div class="sub" style="margin-top:8px">по видам:</div><div class="tcs">${chipsOf(a=>a.r.name.trim())}</div>
   <div class="sub" style="margin-top:8px">по подразделениям:</div><div class="tcs">${chipsOf(a=>deptKey(a.sh,a.r))}</div>
   ${rows.length?`<div class="acts"><button data-r="show">Показать все в журнале</button><button class="g" data-r="print">🖨 Печать</button><button class="g" data-r="csv">⬇ CSV (Excel)</button></div>
   <div style="margin-top:10px">${rows.slice(0,15).map(a=>{const s=status(a.r);return`<div class="hist dv" data-dv="${esc(a.sh)}|${a.r.id}"><b>${esc(a.r.name)}</b> ${esc(a.r.type)} · №${esc(a.r.sn||'б/н')}<br><small>${esc(a.r.place||'резерв')} · ${esc(a.sh)}${s.c?' · '+esc(leftText(a.r,s.c)):''}</small></div>`}).join('')}${rows.length>15?`<p class="sub">…и ещё ${rows.length-15}. Остальное — «Показать все в журнале».</p>`:''}</div>`:'<p class="sub">Ничего не найдено.</p>'}</div>`;
  const ids=new Set(rows.map(a=>a.r.id));
  out.querySelectorAll('[data-r=show]').forEach(b=>b.onclick=()=>showIds(ids,'Результат: '+P.raw.slice(0,40)));
  const pr=out.querySelector('[data-r=print]');if(pr)pr.onclick=()=>printHtml(P.raw,`<div>${esc(describe(P))}. Найдено: ${rows.length}</div>`+tableHtml(rows));const cv=out.querySelector('[data-r=csv]');if(cv)cv.onclick=()=>dlCsv('Список_СИ.csv',csvOf(rows));
  out.querySelectorAll('[data-gi]').forEach(b=>b.onclick=()=>showIds(G[+b.dataset.gi],GL[+b.dataset.gi]));
  out.querySelectorAll('[data-dv]').forEach(d=>d.onclick=()=>{const v=d.dataset.dv,i=v.lastIndexOf('|'),sh=v.slice(0,i),id=v.slice(i+1),a=rows.find(x=>x.sh===sh&&x.r.id===id);if(a)openDev(a)})}
async function showHist(P,out){const t=lc(P.raw),now=new Date(),td=new Date(now.getFullYear(),now.getMonth(),now.getDate());let since=new Date(td.getTime()-7*864e5),lab='за последнюю неделю';
  if(/сегодня/.test(t)){since=td;lab='за сегодня'}else if(/вчера/.test(t)){since=new Date(td.getTime()-864e5);lab='со вчерашнего дня'}else if(/в\s+этом\s+месяце|с\s+начала\s+месяца/.test(t)){since=new Date(td.getFullYear(),td.getMonth(),1);lab='в этом месяце'}
  else if(/месяц/.test(t)){since=new Date(td.getTime()-30*864e5);lab='за 30 дней'}else{const m=t.match(/(\d+)\s*дн/);if(m){since=new Date(td.getTime()-m[1]*864e5);lab='за '+m[1]+' дн.'}}
  let dir=[];try{dir=harr(await g('/contents/data/history'))}catch{}const files=dir.map(f=>f.name).sort().reverse().slice(0,3);let E=[];for(const f of files)E.push(...((await rd('data/history/'+f)).json||[]));
  E=E.filter(e=>new Date(e.t)>=since);const users=[...new Set(E.map(e=>e.user))].filter(u=>{const f=lc(u).split(/[\s.]+/)[0];return f.length>=3&&t.includes(f)});if(users.length){E=E.filter(e=>users.includes(e.user));lab+=' · '+users.join(', ')}
  const act=/добавил|добавлен/.test(t)?['add']:/удалил|удален/.test(t)?['del']:null;if(act)E=E.filter(e=>act.includes(e.action));
  const A={import:'загрузил таблицу',upd:'изменил',add:'добавил',del:'удалил',bulk:'массовая операция',user:'пользователи',setup:'настройка'};
  out.innerHTML=`<div class="set"><div class="sl">Изменения ${esc(lab)}: ${E.length}</div>${E.slice(0,60).map(x=>`<div class="hist"><small>${new Date(x.t).toLocaleString('ru')} · <b>${esc(x.user)}</b> ${A[x.action]||x.action}${x.sheet?' · '+esc(x.sheet):''}</small><br>${esc(x.text)}</div>`).join('')||'<p class="sub">Записей нет.</p>'}${E.length>60?`<p class="sub">Показаны 60 из ${E.length}. Полный список — на вкладке «История».</p>`:''}</div>`}
function showEdit(P,out){
  if(!S.me.admin){out.innerHTML='<div class="set"><b>Массовые изменения может выполнять только администратор.</b><div class="sub">Поиск, подсчёты и отчёты доступны всем.</div></div>';return}
  if(!P.edit){out.innerHTML=`<div class="set"><b>Не понял, что и на что менять.</b><div class="sub">Формулы: «Поменяй у всех манометров КЦ 7 межповерочный интервал с 12 на 6», «Во всех термометрах ГПА 61 измени место установки на насосная № 2», «У манометров с заводскими номерами, начинающимися на 123, измени подразделение на КЦ 6», «Везде, где указан интервал 12, замени его на 6, но только у манометров».</div></div>`;return}
  if(!hasSel(P)){out.innerHTML='<div class="set"><b>Уточните, у каких приборов менять.</b><div class="sub">Укажите вид, подразделение, лист или условие. Чтобы изменить всё, напишите «у всех приборов».</div></div>';return}
  previewPlan(planEdit(P),out,describe(P),P.edit)}
function previewPlan(plan,out,desc,E){HV.plan=plan;const n=plan.ch.length+plan.dels.length+(plan.adds||[]).length;
  const warnInt=E&&E.k==='interval'&&!(S.cfg&&S.cfg.intervalMode==='table')?'<br><b class="warn">Внимание: сейчас срок считается «По правилам», поэтому столбец интервала на сроки не влияет. Чтобы он учитывался, включите режим «По столбцу таблицы» на «Журнале».</b>':'';
  const aiWarn=HV.aiNote&&E?'<br><b class="warn">Команду разобрал ИИ — внимательно проверьте, что и у каких приборов изменится.</b>':'';
  const eLine=E?`<br>Поле «${esc(ALL[E.k])}»: ${E.old!=null?'«'+esc(E.old)+'» → ':'→ '}<b>${E.dyn?esc(E.nv):'«'+esc(E.nv)+'»'}</b>${warnInt}`:'';
  const body=plan.lines?`<div>${plan.lines.map(l=>`<div class="hist">${esc(l)}</div>`).join('')}</div>`
    :`<table class="tbl"><tr><th>Прибор</th><th>Было → станет</th></tr>${plan.ch.slice(0,12).map(c=>`<tr><td>${esc(c.r?c.r.type:'')} №${esc(c.r?c.r.sn:'')}<br><small>${esc(c.s)}</small></td><td>«${esc(c.o)}» → «${esc(c.n)}»</td></tr>`).join('')}${plan.dels.slice(0,12).map(d=>`<tr><td>${esc(d.r.type)} №${esc(d.r.sn)}<br><small>${esc(d.s)}</small></td><td>удалить запись</td></tr>`).join('')}</table>${n>12?`<p class="sub">…и ещё ${n-12}</p>`:''}`;
  out.innerHTML=`<div class="set"><div class="sl">Предпросмотр — данные пока не изменены</div><div class="sub">Понял так: ${esc(desc)}${aiWarn}${eLine}</div>
   ${plan.note?`<div class="sub">${esc(plan.note)}</div>`:''}${plan.after?`<div class="sub">После замены: годны <b>${plan.after.grn}</b>, скоро истекает <b>${plan.after.yel}</b>, просрочены <b>${plan.after.red}</b></div>`:''}${plan.warn?`<div class="warn"><b>${esc(plan.warn)}</b></div>`:''}${plan.error?`<div class="warn"><b>${esc(plan.error)}</b></div>`:''}<div class="tcs" style="margin:8px 0"><span class="tc">найдено приборов <b>${plan.found??n}</b></span><span class="tc">${plan.lines?'записей в таблице':'изменится'} <b>${n}</b></span>${plan.same?`<span class="tc">${esc(plan.sameLabel||'уже так')} <b>${plan.same}</b></span>`:''}${plan.na?`<span class="tc">нет такого поля (резерв) <b>${plan.na}</b></span>`:''}</div>
   ${n&&!plan.error?`${body}${n>200?'<p class="warn"><b>Изменений много — проверьте условия ещё раз.</b></p>':''}<div class="acts"><button id="pok">Подтвердить (${n})</button><button class="g" id="pno">Отмена</button></div>`:'<p class="sub">Менять нечего.</p>'}</div>`;
  const ok=out.querySelector('#pok');if(ok){ok.onclick=()=>runPlan(plan,out);out.querySelector('#pno').onclick=()=>{out.innerHTML=''}}}
async function runPlan(plan,out){if(!S.me.admin&&!plan.userOk)return alert('Только администратор');out.innerHTML='<p class="sub">Выполняю…</p>';
  try{await loadAll();const by=new Map();plan.ch.forEach(c=>{const key=c.s+'|'+c.id;if(!by.has(key))by.set(key,{op:'upd',sheet:c.s,id:c.id,row:{},was:{}});by.get(key).row[c.k]=c.n;by.get(key).was[c.k]=c.o});
    const list=[...by.values()];plan.dels.forEach(d=>list.push({op:'del',sheet:d.s,id:d.id}));(plan.adds||[]).forEach(a=>list.push({op:'add',sheet:a.s,nid:a.id,row:a.row}));
    await ops(list,{bid:'b'+Date.now().toString(36),cmd:plan.title});HV.plan=null;
    out.innerHTML='<div class="set"><b class="ok">✓ Готово.</b> Изменения записаны в общую таблицу и в историю. Передумали — нажмите «Отменить последнюю массовую операцию» на вкладке «Команда».</div>'}catch(e){out.innerHTML='<p class="warn">'+esc(e.message)+'</p>'}}
async function lastBulk(){let dir=[];try{dir=harr(await g('/contents/data/history'))}catch{}const files=dir.map(f=>f.name).sort().reverse().slice(0,2);let E=[];for(const f of files)E.push(...((await rd('data/history/'+f)).json||[]));
  const undone=new Set(E.filter(e=>e.of).map(e=>e.of));return E.find(e=>e.action==='bulk'&&!e.of&&!undone.has(e.bid))||null}
async function undoLast(out){try{const e=await lastBulk();if(!e)return alert('Нет массовых операций, которые можно отменить (смотрю последние 2 месяца).');
  if(!confirm(`Отменить операцию?\n«${e.cmd}»\n${new Date(e.t).toLocaleString('ru')}, ${e.user}\nИзменено: ${(e.ch||[]).length}, удалено: ${(e.del||[]).length}`))return;
  await loadAll();const list=[],m=new Map();let skipped=0;
  (e.ch||[]).forEach(c=>{const row=(S.sheets[c.s]||[]).find(r=>r.id===c.id);if(!row||String(row[c.k]||'')!==c.n){skipped++;return}const key=c.s+'|'+c.id;if(!m.has(key))m.set(key,{op:'upd',sheet:c.s,id:c.id,row:{},was:{}});m.get(key).row[c.k]=c.o;m.get(key).was[c.k]=c.n});
  list.push(...m.values());(e.del||[]).forEach(d=>{const sh=S.sheets[d.s];if(sh&&!sh.some(r=>r.id===d.snap.id))list.push({op:'add',sheet:d.s,nid:d.snap.id,x:d.snap.x,afterId:d.prev,row:d.snap})});
  (e.add||[]).forEach(a=>{if((S.sheets[a.s]||[]).some(r=>r.id===a.id))list.push({op:'del',sheet:a.s,id:a.id})});
  await ops(list,{bid:'u'+Date.now().toString(36),cmd:'Отмена: '+e.cmd,of:e.bid});
  if(out)out.innerHTML=`<div class="set"><b class="ok">✓ Операция отменена.</b>${skipped?` Пропущено ${skipped} записей: их уже изменили после операции.`:''}</div>`}catch(x){alert(x.message)}}
/* ---------- вкладка «Помощник» ---------- */
function drawHelper(){
  app.innerHTML=`<main><div class="hd"><h1>Помощник</h1><small>команды, проверка базы и планирование · всё считается на вашем телефоне, данные никуда не уходят</small></div>
  <div class="seg" style="margin:6px 0 12px">${[['cmd','Команда'],['chk','Проверка'],['plan','Планирование']].map(([k,l])=>`<button class="${HV.seg===k?'on':''}" data-hs="${k}">${l}</button>`).join('')}</div><div id="hp"></div></main>${bar()}`;
  wireBar();document.querySelectorAll('[data-hs]').forEach(b=>b.onclick=()=>{HV.seg=b.dataset.hs;drawHelper()});({cmd:hCmd,chk:hChk,plan:hPlan}[HV.seg])()}
function hCmd(){const el=$('#hp');
  el.innerHTML=`<div class="set"><div class="sl">Диалог с помощником</div><div class="sub">Пишите обычными словами. Можно уточнять предыдущий вопрос: «а в КЦ 7?», «из них только термометры», «сколько их?». Нажмите на число, группу или прибор в ответе — откроется журнал.</div>
   <div class="tcs" style="margin-top:8px">${EXAMPLES.map((x,i)=>`<button class="tc" data-ex="${i}" style="text-align:left">${esc(x)}</button>`).join('')}</div>
   <div class="row" style="margin-top:8px"><button class="g s" id="ccl">Очистить диалог</button>${S.me.admin?'<button class="g s" id="cun">↶ Отменить последнюю массовую операцию</button>':''}</div>
   ${aiUrl()?`<label class="sub" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="aiall" style="width:auto" ${HV.aiAlways?'checked':''}> ✨ Всегда спрашивать ИИ (иначе — только если встроенный разбор не справился)</label>`:'<div class="sub">ИИ не подключён (администратор: «Люди» → «ИИ-помощник»).</div>'}</div>
  <div id="cphoto"></div><div id="cres"></div>
  <div class="cmdbar"><button class="g" id="cph" aria-label="Фото приборов с QR">📎</button><input id="cmd" placeholder="Напишите команду…" autocomplete="off"><button id="cgo" aria-label="Отправить">➤</button></div><input type="file" id="cfi" accept="image/*" multiple hidden>`;
  el.classList.add('cmdpad');
  const go=v=>{v=(v??$('#cmd').value).trim();if(!v)return;$('#cmd').value='';HV.last=v;runCmd(v)};$('#cgo').onclick=()=>go();$('#cmd').onkeydown=e=>{if(e.key==='Enter')go()};
  el.querySelectorAll('[data-ex]').forEach(b=>b.onclick=()=>go(EXAMPLES[+b.dataset.ex]));
  $('#ccl').onclick=()=>{$('#cres').innerHTML='';HV.prev=null;HV.prevText=''};
  const u=$('#cun');if(u)u.onclick=()=>{const o=newEx('Отменить последнюю массовую операцию');undoLast(o).then(()=>{if(o.textContent.includes('Анализирую'))o.innerHTML='<p class="sub">Отменять нечего или отмена не подтверждена.</p>';scrollEx(o)})};
  $('#cph').onclick=()=>$('#cfi').click();$('#cfi').onchange=e=>{const f=[...e.target.files];e.target.value='';photoStart(f)};const ai=$('#aiall');if(ai)ai.onchange=()=>HV.aiAlways=ai.checked}
/* ---------- проверка базы ---------- */
function runChecks(){const A=allRows(),W=A.filter(a=>!isRes(a.sh)),out=[];const ids=l=>new Set(l.map(a=>a.r.id));
  const key=a=>norm(a.r.type)+'|'+norm(a.r.sn),good=A.filter(a=>!PH.test(String(a.r.sn).trim()));
  const g=new Map();good.forEach(a=>{const k=key(a);(g.get(k)||g.set(k,[]).get(k)).push(a)});const dg=[...g.values()].filter(x=>x.length>1);
  const wr=dg.filter(x=>x.some(a=>isRes(a.sh))&&x.some(a=>!isRes(a.sh))),other=dg.filter(x=>!wr.includes(x));
  out.push({t:'Прибор записан и на месте, и в резерве',d:'Одинаковые тип и заводской номер на рабочем листе и в резерве — скорее всего, прибор поставили на место, а из резерва не убрали.',n:wr.length,ids:ids(wr.flat()),fixL:'Убрать эти записи из резерва…',fix:()=>({title:'Проверка: убрать из резерва приборы, которые уже стоят на местах',found:wr.length,ch:[],same:0,na:0,dels:wr.flatMap(x=>x.filter(a=>isRes(a.sh))).map(a=>({s:a.sh,id:a.r.id,r:a.r}))})});
  out.push({t:'Повторяющиеся приборы (тип + номер)',d:'Одна и та же пара тип + заводской номер встречается несколько раз внутри рабочих листов или внутри резерва.',n:other.length,ids:ids(other.flat())});
  const sg=new Map();good.forEach(a=>{const k=norm(a.r.sn);(sg.get(k)||sg.set(k,[]).get(k)).push(a)});const sd=[...sg.values()].filter(x=>x.length>1&&new Set(x.map(a=>norm(a.r.type))).size>1);
  out.push({t:'Один номер у приборов разных типов',d:'Возможна опечатка в заводском номере или в типе.',n:sd.length,ids:ids(sd.flat())});
  const nosn=A.filter(a=>PH.test(String(a.r.sn).trim()));out.push({t:'Нет заводского номера',d:'Пусто или записано «заглушка», «отсутствует», «б/н».',n:nosn.length,ids:ids(nosn)});
  const nod=W.filter(a=>!String(a.r.date||'').trim()),bad=A.filter(a=>String(a.r.date||'').trim()&&!due(a.r));
  out.push({t:'Нет даты поверки (рабочие листы)',d:'Для таких приборов срок не считается.',n:nod.length,ids:ids(nod)});out.push({t:'Дата не распознана',d:'Например «отсутствует» или «нет» в поле даты (рабочие листы и резерв).',n:bad.length,ids:ids(bad)});
  const tg=new Map();A.forEach(a=>{const t=String(a.r.type||'').trim();if(!t)return;const k=norm(t).replace(/[a-z]/g,c=>({a:'а',b:'в',c:'с',e:'е',h:'н',k:'к',m:'м',o:'о',p:'р',t:'т',x:'х',y:'у'}[c]||c));(tg.get(k)||tg.set(k,[]).get(k)).push(a)});
  const tv=[...tg.values()].filter(x=>new Set(x.map(a=>a.r.type.trim())).size>1);
  out.push({t:'Один тип записан по-разному',d:'Например «ТБ-2» и «ТБ2». Исправление приведёт всё к самому частому написанию.',n:tv.length,ids:ids(tv.flat()),fixL:'Привести к единому написанию…',fix:()=>{const ch=[];tv.forEach(x=>{const c=cnt(x,a=>a.r.type.trim()),best=c[0][0];x.forEach(a=>{if(a.r.type.trim()!==best)ch.push({s:a.sh,id:a.r.id,k:'type',o:a.r.type,n:best,r:a.r})})});return{title:'Проверка: единое написание типов',found:ch.length,ch,same:0,na:0,dels:[]}}});
  const im=W.filter(a=>{const t=parseInt(a.r.interval);return t>0&&t!==ivOfRule(a.r)});
  out.push({t:'Интервал в таблице не совпадает с правилом',d:'В столбце «Межповерочный интервал» стоит не то, что по правилам (манометры 12, термометры 24). В режиме «По правилам» столбец не используется, но в самой таблице он вводит в заблуждение.',n:im.length,ids:ids(im),fixL:'Привести столбец к правилу…',fix:()=>({title:'Проверка: интервал по правилу',found:im.length,ch:im.map(a=>({s:a.sh,id:a.r.id,k:'interval',o:String(a.r.interval),n:String(ivOfRule(a.r)),r:a.r})),same:0,na:0,dels:[]})});
  const em=A.filter(a=>keysOf(a.sh).includes('range')&&!String(a.r.range||'').trim()||keysOf(a.sh).includes('cls')&&!String(a.r.cls||'').trim());out.push({t:'Не заполнен диапазон или класс точности',d:'',n:em.length,ids:ids(em)});
  const pl=new Map();W.forEach(a=>{const p=norm(a.r.place);if(!p)return;const k=a.sh+'|'+p+'|'+norm(a.r.object);(pl.get(k)||pl.set(k,[]).get(k)).push(a)});const pd=[...pl.values()].filter(x=>x.length>1);
  out.push({t:'Одно место установки занято дважды',d:'Две записи на одном месте листа: возможно, старый прибор не удалён после замены (а возможно, так и задумано).',n:pd.length,ids:ids(pd.flat())});
  const nk=W.filter(a=>a.r.date&&!String(a.r.kind||'').trim());out.push({t:'Не указано «П» или «К»',d:'Дата есть, а вид (поверка или калибровка) не указан.',n:nk.length,ids:ids(nk)});return out}
const ivOfRule=r=>/термометр/i.test(r.name)?24:12;
function hChk(){const el=$('#hp');const C=runChecks(),bad=C.filter(c=>c.n);
  el.innerHTML=`<div class="set"><div class="sl">Проверка базы: ${bad.length?`замечаний — ${bad.length} из ${C.length} проверок`:'замечаний нет'}</div><div class="sub">Проверяются рабочие листы и резерв. Исправления выполняются только после предпросмотра и подтверждения.</div></div>`+
  C.map((c,i)=>`<div class="set"><div class="sl">${esc(c.t)} <span class="${c.n?'warn':'ok'}">${c.n||'✓ нет'}</span></div>${c.d?`<div class="sub">${esc(c.d)}</div>`:''}${c.n?`<div class="acts"><button class="g" data-cs="${i}">Показать</button>${c.fix&&S.me.admin?`<button data-cf="${i}">${esc(c.fixL)}</button>`:''}</div>`:''}</div>`).join('')+'<div id="cres"></div>';
  el.querySelectorAll('[data-cs]').forEach(b=>b.onclick=()=>showIds(C[+b.dataset.cs].ids,C[+b.dataset.cs].t));
  el.querySelectorAll('[data-cf]').forEach(b=>b.onclick=()=>{const c=C[+b.dataset.cf],o=$('#cres');previewPlan(c.fix(),o,c.t);o.scrollIntoView({behavior:'smooth'})})}
/* ---------- планирование ---------- */
function hPlan(){const el=$('#hp'),W=allRows().filter(a=>!isRes(a.sh)),td=today0(),lastD=r=>{const d=due(r);return d?new Date(d.getFullYear(),d.getMonth(),d.getDate()-1):null};
  const H=HV.hz||90,mon=[];for(let i=0;i<12;i++)mon.push(new Date(td.getFullYear(),td.getMonth()+i,1));
  const rowsFor=i=>W.filter(a=>{const d=lastD(a.r);if(!d)return false;if(i<0)return d<td;const m=mon[i];return d>=td&&d.getFullYear()===m.getFullYear()&&d.getMonth()===m.getMonth()});
  const dk=['КЦ № 6','КЦ № 7'],line=(lab,rows,i)=>{const c=k=>rows.filter(a=>deptKey(a.sh,a.r)===k).length,oth=rows.length-c(dk[0])-c(dk[1]);return`<tr data-pm="${i}"><td>${esc(lab)}</td><td class="n"><b>${rows.length}</b></td><td class="n">${c(dk[0])}</td><td class="n">${c(dk[1])}</td><td class="n">${oth}</td></tr>`};
  const send=W.filter(a=>{const d=lastD(a.r);return d&&d<=new Date(td.getTime()+H*864e5)}).sort((x,y)=>lastD(x.r)-lastD(y.r));
  const sum=cnt(W,a=>deptKey(a.sh,a.r)).map(([k])=>k).sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));
  const srow=k=>{const l=W.filter(a=>deptKey(a.sh,a.r)===k),c=s=>l.filter(a=>status(a.r).c===s).length;return`<tr><td>${esc(k)}</td><td class="n">${l.length}</td><td class="n">${c('red')}</td><td class="n">${c('yel')}</td><td class="n">${c('grn')}</td><td class="n">${c('')}</td></tr>`};
  el.innerHTML=`<div class="set"><div class="sl">График поверок на 12 месяцев</div><div class="sub">Срок указан по последнему дню действия. Нажмите на строку — откроется список приборов.</div>
   <table class="tbl"><tr><th>Период</th><th class="n">Всего</th><th class="n">КЦ 6</th><th class="n">КЦ 7</th><th class="n">прочие</th></tr>${line('Просрочено',rowsFor(-1),-1)}${mon.map((m,i)=>line(m.toLocaleDateString('ru',{month:'long',year:'numeric'}),rowsFor(i),i)).join('')}</table></div>
  <div class="set"><div class="sl">К отправке на поверку</div><div class="row"><select id="hz"><option value="30">просрочены и истекают за 30 дней</option><option value="60">… за 60 дней</option><option value="90">… за 90 дней</option><option value="180">… за 180 дней</option></select></div>
   <div class="sub">Приборов: <b>${send.length}</b></div><div class="acts"><button class="g" data-pa="show">Показать в журнале</button><button class="g" data-pa="print">🖨 Печать списка</button><button class="g" data-pa="csv">⬇ CSV (Excel)</button></div></div>
  <div class="set"><div class="sl">Сводка по подразделениям</div><table class="tbl"><tr><th>Подразделение</th><th class="n">Всего</th><th class="n">Просроч.</th><th class="n">Скоро</th><th class="n">Годны</th><th class="n">Без даты</th></tr>${sum.map(srow).join('')}</table><div class="acts"><button class="g" data-pa="sprint">🖨 Печать сводки</button></div></div>`;
  $('#hz').value=String(H);$('#hz').onchange=e=>{HV.hz=+e.target.value;hPlan()};
  el.querySelectorAll('[data-pm]').forEach(tr=>tr.style.cursor='pointer');el.querySelectorAll('[data-pm]').forEach(tr=>tr.onclick=()=>{const i=+tr.dataset.pm,rows=rowsFor(i);if(rows.length)showIds(new Set(rows.map(a=>a.r.id)),i<0?'Просрочено':mon[i].toLocaleDateString('ru',{month:'long',year:'numeric'}))});
  const pa=k=>el.querySelector(`[data-pa=${k}]`);pa('show').onclick=()=>send.length&&showIds(new Set(send.map(a=>a.r.id)),'К отправке на поверку');
  pa('print').onclick=()=>printHtml('К отправке на поверку: просрочены и истекают за '+H+' дн.',tableHtml(send));pa('csv').onclick=()=>dlCsv('К_отправке_на_поверку.csv',csvOf(send));
  pa('sprint').onclick=()=>printHtml('Сводка по подразделениям',`<table><tr><th>Подразделение</th><th>Всего</th><th>Просрочено</th><th>Скоро</th><th>Годны</th><th>Без даты</th></tr>${sum.map(srow).join('')}</table>`)}
