/* ИИ-помощник (Cloudflare Workers AI через свой Worker) и установка приборов по фото с QR.
   ИИ только разбирает текст и подбирает места; данные меняются только после «Подтвердить». Фото обрабатываются на телефоне и не отправляются. */
const aiUrl=()=>(S.cfg&&S.cfg.aiUrl)||'';
async function callAI(mode,text,ctx){const url=aiUrl();if(!url)throw new Error('ИИ не подключён');
  const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),40000);
  try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+S.gh},body:JSON.stringify({mode,text,ctx}),signal:ac.signal});
    const j=await r.json().catch(()=>({}));
    if(r.status===403)throw new Error('нет доступа к ИИ (токен не подошёл Worker-у)');
    if(!r.ok||j.error)throw new Error((j.error||'ошибка '+r.status)+'. Возможно, исчерпан дневной лимит — встроенный разбор продолжает работать.');
    return j}
  catch(e){if(e.name==='AbortError')throw new Error('ИИ не ответил за 40 секунд');if(e instanceof TypeError)throw new Error('не удалось связаться с ИИ (сеть или блокировка)');throw e}
  finally{clearTimeout(tm)}}
function aiCtx(){const rows=allRows(),uq=(k,n)=>[...new Set(rows.map(a=>String(a.r[k]||'').trim()).filter(Boolean))].slice(0,n);
  return{today:new Date().toISOString().slice(0,10),sheets:Object.keys(S.sheets).filter(n=>!isRes(n)),res:Object.keys(S.sheets).filter(isRes),depts:uq('dept',12),types:uq('type',40),prev:HV.prevText||''}}
function similarSheets(name){const bg=s=>{s=lc(s).replace(/\s+/g,'');const a=new Set();for(let i=0;i<s.length-1;i++)a.add(s.slice(i,i+2));return a},b=bg(name);
  const sc=Object.keys(S.sheets).filter(n=>!isRes(n)).map(n=>{let m=0;bg(n).forEach(x=>{if(b.has(x))m++});return[n,m]}).filter(x=>x[1]>0).sort((x,y)=>y[1]-x[1]).slice(0,4).map(x=>x[0]);
  return sc.length?'Возможно, вы имели в виду: '+sc.join(', ')+'. Уточните команду.':'Укажите название листа так, как оно в таблице.'}
/* ответ ИИ → обычный разобранный запрос; всё лишнее и неизвестное отбрасывается */
function aiToP(j,raw){j=j||{};const P={raw,_T:raw,intent:'show',kinds:[],depts:[],rest:[],neg:{depts:[],sheets:[],kinds:[],res:false},sheets:[],status:null,scope:'work',conds:[],empties:[],until:null,group:null,edit:null,all:false,ai:true,clarify:'',aiAsk:''};
  const it=String(j.intent||'');P.intent=it==='history'?'hist':['show','count','edit'].includes(it)?it:'show';if(it==='unknown')P.intent='show';
  P.kinds=(Array.isArray(j.kinds)?j.kinds:[]).filter(k=>KIND_NAMES[k]);
  P.depts=[...new Set(String(j.dept||'').match(/\d+/g)||[])];
  const bad=[];(Array.isArray(j.sheets)?j.sheets:[]).forEach(s=>{const n=Object.keys(S.sheets).find(x=>lc(x).replace(/\s+/g,'')===lc(s).replace(/\s+/g,''));n?P.sheets.push(n):bad.push(String(s))});
  if(bad.length)P.clarify='Не нашёл лист «'+bad.join('», «')+'». '+similarSheets(bad[0]);
  const ex=j.exclude||{};P.neg.depts=[...new Set(String(ex.dept||'').match(/\d+/g)||[])];P.neg.kinds=(Array.isArray(ex.kinds)?ex.kinds:[]).filter(k=>KIND_NAMES[k]);
  (Array.isArray(ex.sheets)?ex.sheets:[]).forEach(s=>{const n=Object.keys(S.sheets).find(x=>lc(x).replace(/\s+/g,'')===lc(s).replace(/\s+/g,''));if(n)P.neg.sheets.push(n)});
  if(['red','yel','grn','none'].includes(j.status))P.status=j.status;if(['work','res','all'].includes(j.scope))P.scope=j.scope;if(ex.reserve===true)P.scope='work';
  (Array.isArray(j.conds)?j.conds:[]).forEach(c=>{if(c&&ALL[c.k]&&['eq','contains','starts','ends'].includes(c.mode)&&String(c.v||'').trim())P.conds.push({k:c.k,mode:c.mode,v:c.k==='interval'?normVal('interval',c.v):String(c.v).trim()})});
  P.empties=(Array.isArray(j.empties)?j.empties:[]).filter(k=>ALL[k]);
  const um=String(j.until||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(um)P.until=new Date(+um[1],+um[2]-1,+um[3]);
  if(['dept','type','sheet'].includes(j.group))P.group=j.group;
  if(j.edit&&ALL[j.edit.k]&&String(j.edit.nv||'').trim()){const k=j.edit.k,old=String(j.edit.old||'').trim();let nvr=String(j.edit.nv),dyn=null;if(k==='date')dyn=dateSpec(nvr);if(k==='inst'){const sp=dateSpec(nvr);if(sp&&sp.type==='year')nvr=String(sp.year)}
    P.edit={k,old:old?normVal(k,old):null,nv:dyn?dynLabel(dyn):normVal(k,nvr),dyn};if(P.edit.old!=null)P.conds.push({k,mode:'eq',v:P.edit.old});P.intent='edit'}
  else if(P.intent==='edit'&&!P.clarify)P.clarify=String(j.clarify||'Не понял, какое поле и на какое значение менять. Уточните команду.').slice(0,300);
  if(j.clarify)P.aiAsk=String(j.clarify).slice(0,300);return P}
const understood=P=>(P.rest||[]).length<2&&(P.intent==='hist'||P.intent==='dups'||((P.intent==='show'||P.intent==='count')&&hasSel(P))||(P.intent==='edit'&&P.edit&&hasSel(P)));
const inheritEdit=P=>{if(P.intent==='edit'&&P.edit&&!hasSel(P)&&!P.clarify&&HV.prev){const q=HV.prev;return{...P,kinds:q.kinds,depts:q.depts,sheets:q.sheets,status:q.status,scope:q.scope,conds:[...q.conds,...P.conds],empties:q.empties,until:q.until,neg:q.neg,inherit:true}}return P};   // «поменяй клеймо на годное» без условий — к результату прошлого запроса
async function runCmd(v){const out=newEx(v);HV.aiNote=false;
  try{await loadAll();let P=parseCmd(v),aiErr='';const sh=p=>p.intent==='show'||p.intent==='count',wantMerge=p=>HV.prev&&sh(p)&&!p.clarify&&(REFINE.test(v)||(!hasSel(p)&&(p.intent==='count'||/(^|[^а-я])(их|них|эти|этих|таких|такие)(?![а-я])/i.test(v))));   // уточнение прошлого запроса — только по явному признаку
    if(wantMerge(P))P=mergeP(HV.prev,P);P=inheritEdit(P);
    if((!understood(P)||HV.aiAlways)&&aiUrl()){out.innerHTML='<p class="sub">✨ Спрашиваю ИИ…</p>';
      try{const j=await callAI('command',v,aiCtx());let P2=aiToP(j.result,v);if(wantMerge(P2))P2=mergeP(HV.prev,P2);P=inheritEdit(P2);HV.aiNote=true}catch(e){aiErr=e.message}}
    if(P.aiAsk&&sh(P)&&!hasSel(P)&&!P.clarify)P.clarify=P.aiAsk;   // вопрос ИИ принимаем только если запрос совсем не ясен
    if(P.clarify){out.innerHTML=`<div class="set"><b>Нужно уточнение</b><div class="sub" style="margin-top:6px">${esc(P.clarify)}</div></div>`;scrollEx(out);return}
    if(P.intent==='dups'){HV.seg='chk';return drawHelper()}
    if(P.intent==='hist')await showHist(P,out);else if(P.intent==='edit')showEdit(P,out);else{showFind(P,out);if(hasSel(P)){HV.prev=P;HV.prevText=v}}
    if(aiErr)out.insertAdjacentHTML('afterbegin',`<p class="sub">✨ ИИ не помог: ${esc(aiErr)}</p>`);scrollEx(out)}
  catch(e){out.innerHTML='<p class="warn">'+esc(e.message)+'</p>';scrollEx(out)}}
/* ---------- настройка ИИ (вкладка «Люди», администратор) ---------- */
function aiSettings(){const el=$('#aiset');if(!el)return;
  el.innerHTML=`<div class="set"><div class="sl">✨ ИИ-помощник (Cloudflare)</div><div class="sub">Адрес вашего Worker (инструкция в README). ИИ только разбирает текст команд и подбирает места; данные меняются после подтверждения пользователя.</div><div class="row"><input id="aiu" placeholder="https://si-ai.ваше-имя.workers.dev" value="${esc(aiUrl())}" autocapitalize="none"></div><div class="acts"><button id="ais">Сохранить</button><button class="g" id="ait">Проверить связь</button></div><div id="aist" class="sub" style="margin-top:8px"></div></div>`;
  $('#ais').onclick=async()=>{const v=$('#aiu').value.trim().replace(/\/+$/,'');if(v&&!/^https:\/\//.test(v))return alert('Адрес должен начинаться с https://');
    try{await upd('data/config.json',c=>{c=c||{};if(v)c.aiUrl=v;else delete c.aiUrl;return c},'config');S.cfg={...(S.cfg||{}),aiUrl:v};if(!v)delete S.cfg.aiUrl;$('#aist').textContent=v?'Сохранено для всех пользователей.':'ИИ отключён.'}catch(e){alert(e.message)}};
  $('#ait').onclick=async()=>{const st=$('#aist');st.textContent='Проверяю…';const old=S.cfg.aiUrl;S.cfg={...(S.cfg||{}),aiUrl:$('#aiu').value.trim().replace(/\/+$/,'')};
    try{const j=await callAI('ping','',{});st.innerHTML='<b class="ok">✓ Связь есть.</b> Модели: '+esc((j.models||[]).map(m=>m.split('/').pop()).join(' → '))}catch(e){st.innerHTML='<span class="warn">'+esc(e.message)+'</span>'}finally{S.cfg.aiUrl=old}}}
/* ---------- чтение нескольких QR с фото (на телефоне) ---------- */
async function decodeImg(file){const texts=new Set(),bmp=await createImageBitmap(file).catch(()=>null);if(!bmp)return[];
  await lib('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js','jsQR');
  if(window.BarcodeDetector){try{(await new BarcodeDetector({formats:['qr_code']}).detect(bmp)).forEach(c=>c.rawValue&&texts.add(c.rawValue))}catch{}}
  const sc=Math.min(1,2400/Math.max(bmp.width,bmp.height)),W=Math.round(bmp.width*sc),H=Math.round(bmp.height*sc),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
  const region=(sx,sy,sw,sh,up)=>{cv.width=Math.max(8,Math.round(sw*up));cv.height=Math.max(8,Math.round(sh*up));cx.drawImage(bmp,sx/sc,sy/sc,sw/sc,sh/sc,0,0,cv.width,cv.height);
    for(let i=0;i<25;i++){const im=cx.getImageData(0,0,cv.width,cv.height),r=jsQR(im.data,im.width,im.height,{inversionAttempts:'attemptBoth'});if(!r)break;texts.add(r.data);
      const L=r.location,pts=[L.topLeftCorner,L.topRightCorner,L.bottomRightCorner,L.bottomLeftCorner];cx.fillStyle='#fff';cx.strokeStyle='#fff';cx.lineWidth=14;cx.beginPath();pts.forEach((p,j)=>j?cx.lineTo(p.x,p.y):cx.moveTo(p.x,p.y));cx.closePath();cx.fill();cx.stroke()}};
  region(0,0,W,H,1);   // весь кадр: найденный код закрашивается и поиск идёт дальше
  for(const n of[2,3]){const tw=W/n,th=H/n;for(let i=0;i<=2*(n-1);i++)for(let j=0;j<=2*(n-1);j++)region(i*tw/2,j*th/2,tw,th,Math.min(2,1600/Math.max(tw,th)))}   // фрагменты — для мелких кодов
  return[...texts]}
async function photoStart(files){const out=$('#cphoto');if(!files.length)return;out.innerHTML='<p class="sub">Читаю QR на фото…</p>';
  try{await loadAll();const devs=[],seen=new Set(),unk=[];let k=0;
    for(const f of files){out.innerHTML=`<p class="sub">Читаю фото ${++k} из ${files.length}…</p>`;const texts=await decodeImg(f);
      for(const t of texts){if(seen.has(t))continue;seen.add(t);const q=parseQR(t),c=pick(q);
        if(c){if(!devs.some(d=>d.row&&d.row.id===c.r.id))devs.push({q,row:c.r,sh:c.sh,res:isRes(c.sh)})}
        else if(q.sn&&q.type)devs.push({q,row:null,sh:null,res:false,isNew:true});else unk.push(t)}}
    if(!devs.length){out.innerHTML=`<div class="set"><b>На фото не нашлось QR-кодов приборов.</b><div class="sub">${unk.length?'Прочитано кодов не из нашей системы: '+unk.length+'. ':''}Снимите ближе и ровнее, по 3–6 приборов в кадре, без бликов.</div></div>`;return}
    HV.ph={devs,unk,sheet:'',asg:{},oldTo:'reserve',text:''};renderPhoto(out);out.scrollIntoView({behavior:'smooth',block:'start'})}catch(e){out.innerHTML='<p class="warn">'+esc(e.message)+'</p>'}}
function guessSheet(ph){const W=Object.keys(S.sheets).filter(n=>!isRes(n));let best=null,bs=-1;
  W.forEach(n=>{let s=0;S.sheets[n].forEach(r=>ph.devs.forEach(d=>{if(norm(r.type)===norm(d.q.type||(d.row&&d.row.type)))s++}));if(s>bs){bs=s;best=n}});return best||W[0]}
const devLabel=d=>`${d.q.name||(d.row&&d.row.name)||''} ${d.q.type||(d.row&&d.row.type)||''} №${d.q.sn||(d.row&&d.row.sn)||'б/н'}`.trim();
const devOk=d=>d.res||d.isNew;
function renderPhoto(out){const ph=HV.ph,W=Object.keys(S.sheets).filter(n=>!isRes(n));if(!ph.sheet)ph.sheet=guessSheet(ph);
  const rows=S.sheets[ph.sheet]||[],opts=(sel)=>'<option value="">— не ставить —</option>'+rows.map(r=>`<option value="${r.id}" ${sel===r.id?'selected':''}>${esc(r.place||'—')} — ${esc(r.object||'')} · ${esc(r.type)} №${esc(r.sn||'б/н')}</option>`).join('');
  out.innerHTML=`<div class="set"><div class="sl">Распознано приборов: ${ph.devs.length}${ph.unk.length?` · кодов не из нашей системы: ${ph.unk.length}`:''}</div><div class="sub">Фото прочитаны на телефоне и никуда не отправлялись.</div>
   <label class="sub" style="display:block;margin-top:8px">Лист, на который ставим</label><select id="phs">${W.map(n=>`<option ${n===ph.sheet?'selected':''}>${esc(n)}</option>`).join('')}</select>
   ${ph.devs.map((d,i)=>`<div class="hist"><b>${i+1}. ${esc(devLabel(d))}</b><br><small>${d.res?'из резерва':d.isNew?'нет в таблице — будет записан как новый (дата поверки не указана)':'уже стоит на месте «'+esc(d.row.place||'')+'» ('+esc(d.sh)+') — не меняется; для перестановки используйте «⇄ Поменять»'}</small>${devOk(d)?`<select data-pd="${i}" style="margin-top:6px">${opts(ph.asg[i])}</select>`:''}</div>`).join('')}
   <div class="sub" style="margin-top:10px">Что сделать со старыми приборами на этих местах:</div><select id="pho"><option value="reserve" ${ph.oldTo!=='delete'?'selected':''}>Переместить в резерв</option><option value="delete" ${ph.oldTo==='delete'?'selected':''}>Удалить из таблицы</option></select>
   ${aiUrl()?`<div class="sub" style="margin-top:10px">Скажите словами, что куда (необязательно):</div><input id="phi" placeholder="например: первый на P газа перед КШ, второй на P газа после КРД" value="${esc(ph.text||'')}"><div class="row"><button class="g" id="pha">✨ Подобрать места с помощью ИИ</button></div><div id="phc" class="sub"></div>`:'<div class="sub" style="margin-top:8px">Выберите место для каждого прибора вручную. Чтобы места подбирал ИИ, подключите его: «Люди» → «ИИ-помощник».</div>'}
   <div class="acts"><button id="php">Предпросмотр</button><button class="g" id="phx">Закрыть</button></div></div><div id="pprev"></div>`;
  $('#phs').onchange=e=>{ph.sheet=e.target.value;ph.asg={};renderPhoto(out)};$('#pho').onchange=e=>{ph.oldTo=e.target.value};
  out.querySelectorAll('[data-pd]').forEach(s=>s.onchange=()=>{if(s.value)ph.asg[s.dataset.pd]=s.value;else delete ph.asg[s.dataset.pd]});
  const a=$('#pha');if(a)a.onclick=()=>phAI(out);$('#php').onclick=photoPreview;$('#phx').onclick=()=>{out.innerHTML='';HV.ph=null}}
async function phAI(out){const ph=HV.ph,txt=$('#phi').value.trim();if(!txt)return alert('Напишите, что куда ставить');ph.text=txt;const st=$('#phc');st.textContent='✨ ИИ подбирает места…';
  try{const rows=S.sheets[ph.sheet],ctx={devices:ph.devs.map((d,i)=>({i,label:devLabel(d),ok:devOk(d)})).filter(d=>d.ok).map(d=>({i:d.i,label:d.label})),places:rows.slice(0,250).map((r,i)=>({i,label:`${r.place||''} — ${r.object||''}`.trim()}))};
    const r=(await callAI('assign',txt,ctx)).result||{};ph.asg={};const used=new Set();
    (Array.isArray(r.assignments)?r.assignments:[]).forEach(x=>{const d=ph.devs[x.dev],row=rows[x.place];if(d&&devOk(d)&&row&&!used.has(row.id)&&ph.asg[x.dev]==null){ph.asg[x.dev]=row.id;used.add(row.id)}});
    if(r.old_to==='delete')ph.oldTo='delete';renderPhoto(out);const c=$('#phc');
    c.innerHTML=(Object.keys(ph.asg).length?'✨ Места подобраны — проверьте выбор в списках. ':'ИИ не смог подобрать места. ')+(r.clarify?'<b>Вопрос ИИ:</b> '+esc(r.clarify):'')}
  catch(e){st.innerHTML='<span class="warn">'+esc(e.message)+'</span>'}}
function photoPlan(){const ph=HV.ph,sh=ph.sheet,rows=S.sheets[sh],rs=Object.keys(S.sheets).find(n=>isRes(n)&&/б\|у/.test(n))||Object.keys(S.sheets).find(isRes),ks=keysOf(sh),ch=[],dels=[],adds=[],lines=[],used=new Set();let t=Date.now();
  for(const[di,rid]of Object.entries(ph.asg)){const d=ph.devs[+di],T=rows.find(r=>r.id===rid);if(!d||!devOk(d)||!T)continue;
    if(used.has(rid))throw new Error('Два прибора выбраны на одно место: «'+T.place+'». Исправьте выбор.');used.add(rid);
    const src=d.row?{name:d.row.name,type:d.row.type,sn:d.row.sn,year:d.row.year,range:d.row.range,cls:d.row.cls,interval:d.row.interval,date:d.row.date}:{name:d.q.name||T.name,type:d.q.type,sn:d.q.sn,year:'',range:T.range,cls:T.cls,interval:T.interval,date:''};
    for(const k of Object.keys(src)){if(!ks.includes(k))continue;const nv=String(src[k]??'');if(String(T[k]||'')!==nv)ch.push({s:sh,id:T.id,k,o:String(T[k]||''),n:nv,r:T})}
    if(ph.oldTo!=='delete'&&rs)adds.push({s:rs,id:'n'+(t++).toString(36),row:{name:T.name,type:T.type,sn:T.sn,year:T.year,range:T.range,cls:T.cls,interval:T.interval,date:T.date}});
    if(d.res)dels.push({s:d.sh,id:d.row.id,r:d.row});
    lines.push(`${src.type} №${src.sn||'б/н'} → «${T.place}»${T.object?' · '+T.object:''}. Было: ${T.type} №${T.sn||'б/н'} → ${ph.oldTo==='delete'?'удалить из таблицы':'в резерв'}${d.isNew?' · новый прибор, дата поверки не указана':''}`)}
  return{title:`Установка по фото: ${lines.length} приб. на лист «${sh}»`,found:lines.length,ch,dels,adds,lines,same:0,na:0,userOk:true}}
function photoPreview(){try{const plan=photoPlan();if(!plan.found)return alert('Выберите место хотя бы для одного прибора');const o=$('#pprev');previewPlan(plan,o,'установка приборов по фото на лист «'+HV.ph.sheet+'»');o.scrollIntoView({behavior:'smooth'})}catch(e){alert(e.message)}}
