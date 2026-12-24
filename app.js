/* Учёт СИ · версия 6.2 */
'use strict';
const F=[['name','Наименование'],['type','Тип'],['sn','Заводской номер'],['year','Год выпуска'],['range','Диапазон измерений'],['cls','Класс точности'],['place','Место установки СИ'],['object','Объект установки'],['dept','Подразделение'],['inst','Дата установки'],['interval','Межповерочный интервал, мес.'],['date','Дата последней поверки / калибровки'],['kind','Поверка (П) / Калибровка (К)']];
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const S={sheets:{},me:null,cur:'*',q:'',open:null,lim:40};
const norm=s=>String(s||'').toLowerCase().replace(/[\s\-_.\/\\]/g,'');
const group=r=>/термоманометр|манометр/i.test(r.name)?'Манометры':'Термометры';
/* ---------- срок поверки ---------- */
/* Срок. due() = первый день, когда СИ уже НЕ годен (4К25 → 01.10.2026 для манометра; 25ДЯУ: манометр → 01.01.2026, термометр → 01.01.2027).
   «По правилам»: манометры и термоманометры 12 мес., термометры 24 мес. (П или К — не важно). «По столбцу таблицы»: столбец «Межповерочный интервал».
   Форматы даты: 4К25, 3К25дяу, 25ДЯУ3к, дяу253к, 25ДЯУ, дд.мм.гггг, мм.гггг */
function ivOf(r){if(S.cfg&&S.cfg.intervalMode==='table'){const t=parseInt(r.interval);if(t>0)return t}return /термометр/i.test(r.name)?24:12}
const addm=(y,m0,k)=>{const t=y*12+m0+k;return[Math.floor(t/12),((t%12)+12)%12]};
const today0=()=>{const t=new Date();t.setHours(0,0,0,0);return t};
function due(r){
  const raw=String(r.date||'').replace(/[\\\s]/g,'');if(!raw)return null;const iv=ivOf(r);let m;
  if(m=raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)){const[y,mo]=addm(+m[3],+m[2]-1,iv),d=Math.min(+m[1],new Date(y,mo+1,0).getDate());return new Date(y,mo,d+1)}
  if(m=raw.match(/^(\d{1,2})\.(\d{4})$/)){const[y,mo]=addm(+m[2],+m[1]-1,iv+1);return new Date(y,mo,1)}
  const t=raw.toLowerCase().replace(/[-_.,\/]/g,'');
  for(const[p,qi,yi]of[[/^([1-4])[кk](\d{2})(?:дяу)?$/,1,2],[/^(\d{2})дяу([1-4])[кk]$/,2,1],[/^дяу(\d{2})([1-4])[кk]$/,2,1]])if(m=t.match(p)){const[y,mo]=addm(2000+ +m[yi],(+m[qi]-1)*3,iv);return new Date(y,mo,1)}
  if(m=t.match(/^(?:(\d{2})дяу|дяу(\d{2}))$/)){const[y,mo]=addm(2000+ +(m[1]||m[2]),0,iv);return new Date(y,mo,1)}
  return null}
function status(r){const d=due(r);if(!d)return{c:'',d:null};const t=today0(),[y,mo]=addm(t.getFullYear(),t.getMonth(),3),lim=new Date(y,mo,Math.min(t.getDate(),new Date(y,mo+1,0).getDate()));
  return{c:d<=t?'red':d<=lim?'yel':'grn',d:d.toLocaleDateString('ru')}}
const dys=d=>Math.round((d-today0())/864e5);
function ymd(d){const t=today0();let m=(d.getFullYear()-t.getFullYear())*12+d.getMonth()-t.getMonth(),a=new Date(t.getFullYear(),t.getMonth()+m,t.getDate());if(a>d){m--;a=new Date(t.getFullYear(),t.getMonth()+m,t.getDate())}return`${m} мес. ${Math.round((d-a)/864e5)} дн.`}
function leftText(r,c){const d=due(r);if(!d)return'';const n=dys(d);
  return c==='red'?(n<0?`Просрочено на ${-n} дн.`:'Срок истёк сегодня'):c==='yel'?`Осталось ${n} дн.`:`Годен ещё ${ymd(d)}`}
/* ---------- GitHub как хранилище ---------- */
const TE=new TextEncoder(),hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join(''),unhex=h=>Uint8Array.from(h.match(/../g),x=>parseInt(x,16));
const b64=u=>{let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
const rq=new URLSearchParams(location.search).get('repo');if(rq)localStorage.si_repo=rq;
const REPO=localStorage.si_repo||(location.hostname.split('.')[0]+'/'+location.pathname.split('/')[1]);
S.gh=localStorage.si_g||'';
const hd=()=>({Accept:'application/vnd.github+json',...(S.gh?{Authorization:'Bearer '+S.gh}:{})});
const gu=p=>`https://api.github.com/repos/${REPO}${p}`;
async function g(p,method,body){const r=await fetch(gu(p),{method:method||'GET',headers:hd(),body:body?JSON.stringify(body):undefined,cache:'no-store'});let j={};try{j=await r.json()}catch{}
  if(r.status===401&&S.gh){localStorage.removeItem('si_g');localStorage.removeItem('si_s');S.gh='';S.me=null;setTimeout(login,0);throw new Error('Токен недействителен — войдите заново и введите фразу бригады')}
  if(!r.ok){const e=new Error(j.message||'GitHub '+r.status);e.status=r.status;throw e}return j}
async function rd(p,ref){let j;try{j=await g('/contents/'+p+'?t='+Date.now()+(ref?'&ref='+ref:''))}catch(e){if(e.status===404)return{sha:null,json:null};throw e}
  let c=j.content;if(!c)c=(await g('/git/blobs/'+j.sha)).content;return{sha:j.sha,json:JSON.parse(new TextDecoder().decode(unb64(c)))}}
let BR='';
// Атомарный коммит нескольких файлов; при гонке (кто-то успел раньше) всё перечитывается и применяется заново
async function txn(build,msg){for(let i=0;i<6;i++){
  if(!BR)BR=(await g('')).default_branch;
  const head=(await g(`/git/ref/heads/${BR}`)).object.sha,cm=await g('/git/commits/'+head);
  const files=await build(async p=>(await rd(p,head)).json);if(!files)return null;
  const tree=await g('/git/trees','POST',{base_tree:cm.tree.sha,tree:Object.entries(files).map(([path,o])=>o===null?{path,mode:'100644',type:'blob',sha:null}:o.__blob?{path,mode:'100644',type:'blob',sha:o.__blob}:{path,mode:'100644',type:'blob',content:JSON.stringify(o)})});
  const c=await g('/git/commits','POST',{message:msg,tree:tree.sha,parents:[head]});
  try{await g(`/git/refs/heads/${BR}`,'PATCH',{sha:c.sha,force:false});return files}catch(e){if(e.status!==422&&e.status!==409)throw e}}
  throw new Error('Конфликт записи, повторите')}
const upd=async(p,fn,msg)=>(await txn(async rd=>({[p]:fn(await rd(p))}),msg))[p];
const hfile=async(rd,hs)=>{const p='data/history/'+new Date().toISOString().slice(0,7)+'.json',t=new Date().toISOString();return[p,[...hs.map(x=>({t,user:S.me.name||S.me.login,...x})),...((await rd(p))||[])]]};
const hist=hs=>txn(async rd=>{const[p,a]=await hfile(rd,hs);return{[p]:a}},'history');
/* ---------- загрузка таблицы: файл на лист, кэш по sha ---------- */
async function loadAll(){
  const[idx,dir,cf]=await Promise.all([rd('data/index.json'),g('/contents/data/s?t='+Date.now()),rd('data/config.json')]);S.cfg=cf.json||{};
  if(!idx.json)throw new Error('Данные не найдены. Запустите в репозитории Actions → seed (новая установка) или migrate (старый формат).');
  S.index=idx.json.sheets;localStorage.si_idx=JSON.stringify(S.index);const shaOf=Object.fromEntries(dir.map(f=>[f.name,f.sha])),out={};
  await Promise.all(S.index.map(async m=>{const k='si_c_'+m.file;let c=null;try{c=JSON.parse(localStorage[k]||'null')}catch{}
    if(!c||c.sha!==shaOf[m.file]){const r=await rd('data/s/'+m.file);c={sha:r.sha,rows:r.json.rows};try{localStorage[k]=JSON.stringify(c)}catch{}}out[m.name]=c.rows}));
  S.sheets=Object.fromEntries(S.index.map(m=>[m.name,out[m.name]]));S.lt=Date.now()}
const ALL={name:'Наименование',type:'Тип',sn:'Заводской номер',year:'Год выпуска',range:'Диапазон измерений',cls:'Класс точности',place:'Место установки СИ',object:'Объект установки',dept:'Подразделение',inst:'Дата установки',interval:'Межповерочный интервал, мес.',date:'Дата последней поверки / калибровки',kind:'Поверка (П) / Калибровка (К)',thread:'Тип резьбы',orient:'Ориентация штуцера'};
const STD=['name','type','sn','year','range','cls','place','object','dept','inst','interval','date','kind'];
const metaOf=n=>S.index.find(m=>m.name===n)||{},keysOf=n=>metaOf(n).keys||STD,fieldsOf=n=>keysOf(n).map(k=>[k,ALL[k]]),isRes=n=>!!metaOf(n).reserve,lbl=k=>ALL[k]||k;
// mk: только изменённые поля + прежние значения (для слияния с чужими правками)
const mk=(sheet,id,row)=>{const cur=S.sheets[sheet].find(x=>x.id===id),r={},w={};for(const k in row)if(row[k]!==cur[k]){r[k]=row[k];w[k]=cur[k]}return{op:'upd',sheet,id,row:r,was:w}};
async function ops(list,mt){
  list=list.filter(o=>o.op!=='upd'||Object.keys(o.row).length);if(!list.length)return;
  const names=[...new Set(list.map(o=>o.sheet))],meta=n=>S.index.find(x=>x.name===n),dec={},fresh={};
  for(const n of names)fresh[n]=(await rd('data/s/'+meta(n).file)).json.rows;
  for(const o of list.filter(o=>o.op==='upd')){const fr=fresh[o.sheet].find(x=>x.id===o.id);if(!fr)continue;
    for(const k in o.row)if(fr[k]!==o.was[k]&&fr[k]!==o.row[k])dec[o.id+'.'+k]=(mt&&mt.bid)?'theirs':confirm(`Поле «${lbl(k)}» только что изменил другой пользователь.\nСейчас в таблице: «${fr[k]}»\nВы хотите поставить: «${o.row[k]}»\n\nOK — поставить ваше значение, Отмена — оставить чужое`)?'mine':'theirs'}
  const hs=[],bulk={ch:[],del:[],add:[]},bm=!!(mt&&mt.bid);
  const files=await txn(async rd=>{hs.length=0;bulk.ch.length=bulk.del.length=bulk.add.length=0;const files={};
    for(const n of names){const p='data/s/'+meta(n).file,d=await rd(p),sh=d.rows,lab=r=>`${r.name} ${r.type} №${r.sn} (${r.place||'—'})`;
      for(const o of list.filter(o=>o.sheet===n)){
        if(o.op==='upd'){const r=sh.find(x=>x.id===o.id);if(!r)continue;const ch=[],sk=[];
          for(const k in o.row){if(r[k]===o.row[k])continue;if(r[k]!==o.was[k]&&dec[o.id+'.'+k]!=='mine'){sk.push(lbl(k));continue}ch.push(`${lbl(k)}: «${r[k]}» → «${o.row[k]}»`);if(bm)bulk.ch.push({s:n,id:o.id,k,o:r[k],n:o.row[k]});r[k]=o.row[k]}
          if(!bm&&(ch.length||sk.length))hs.push({action:'upd',sheet:n,text:lab(r)+(ch.length?' | '+ch.join('; '):'')+(sk.length?' | не применено (изменил другой): '+sk.join(', '):'')})}
        if(o.op==='add'){const r={id:o.nid,x:o.x==null?null:o.x};keysOf(n).forEach(k=>r[k]=String(o.row[k]??''));let i=o.afterId==='__first'?0:sh.findIndex(x=>x.id===o.afterId)+1;if(o.afterId!=='__first'&&i===0)i=sh.length;sh.splice(i,0,r);if(bm)bulk.add.push({s:n,id:r.id});else hs.push({action:'add',sheet:n,text:lab(r)})}
        if(o.op==='del'){const i=sh.findIndex(x=>x.id===o.id);if(i<0)continue;if(bm)bulk.del.push({s:n,snap:{...sh[i]},prev:i>0?sh[i-1].id:'__first'});else hs.push({action:'del',sheet:n,text:lab(sh[i])});sh.splice(i,1)}}
      files[p]=d}
    if(bm&&(bulk.ch.length||bulk.del.length||bulk.add.length))hs.push({action:'bulk',sheet:'',text:`${mt.cmd} — изменено ${bulk.ch.length}, удалено ${bulk.del.length}, добавлено ${bulk.add.length}`,bid:mt.bid,cmd:mt.cmd,of:mt.of,ch:bulk.ch,del:bulk.del,add:bulk.add});if(!hs.length)return null;const[hp,ha]=await hfile(rd,hs);files[hp]=ha;return files},'СИ: '+S.me.login);
  if(files)for(const n of names)S.sheets[n]=files['data/s/'+meta(n).file].rows;
  draw()}
const lib=(u,t)=>window[t]?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>no(new Error('Не удалось загрузить библиотеку (нужен интернет)'));document.head.appendChild(s)});
const QRL=()=>lib('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js','qrcode').then(()=>{qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8']});
const qrSvg=(r,sz=4,withId)=>{return qrMake(r,withId).createSvgTag({cellSize:sz,margin:2,scalable:true})};const _qrSvgOld=(r,sz=4)=>{const q=qrcode(0,'L');q.addData('SI1|'+[r.name,r.type,r.sn,r.range].map(x=>String(x||'').replace(/\|/g,'/')).join('|'));q.make();return q.createSvgTag({cellSize:sz,margin:2,scalable:true})};
function modal(html){const m=document.createElement('div');m.className='modal';m.innerHTML='<div class="mb">'+html+'</div>';m.onclick=e=>{if(e.target===m)m.remove()};document.body.appendChild(m);return m}
/* ---------- вход: личный логин/пароль (кто правит) + фраза бригады (открывает токен GitHub) ---------- */
async function kdf(pw,salt,it){const k=await crypto.subtle.importKey('raw',TE.encode(pw),'PBKDF2',false,['deriveBits']);const b=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:it||200000,hash:'SHA-256'},k,512));return{h:hex(b.slice(0,32)),k:b.slice(32)}}
const aes=k=>crypto.subtle.importKey('raw',k,'AES-GCM',false,['encrypt','decrypt']);
async function encTok(t,k){const iv=crypto.getRandomValues(new Uint8Array(12));return{iv:hex(iv),ct:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(k),TE.encode(t))))}}
async function decTok(o,k){return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(o.iv)},await aes(k),unb64(o.ct)))}
const salt16=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const AL='abcdefghjkmnpqrstuvwxyz23456789',newPhrase=()=>Array.from({length:5},()=>Array.from(crypto.getRandomValues(new Uint8Array(4)),b=>AL[b%31]).join('')).join('-');
const nph=p=>p.trim().toLowerCase().replace(/\s+/g,'');
async function mkVault(token,phrase){const salt=salt16(),d=await kdf(nph(phrase),salt,600000);return{salt,...await encTok(token,d.k)}}
async function openVault(v,phrase){return decTok(v,(await kdf(nph(phrase),v.salt,600000)).k)}
const phraseDlg=(ph,rot)=>modal(`<h3>Фраза бригады</h3><p style="font-size:21px;word-break:break-all"><b>${ph}</b></p><p>Запишите и передайте сотрудникам лично. Её вводят один раз на каждом телефоне, вместе с личным логином и паролем.${rot?'<br><br><b>Важно:</b> раньше токен лежал в репозитории в зашифрованном виде. Создайте на GitHub НОВЫЙ токен, затем «Люди» → «🔑 Фраза / токен» и введите его; старый токен удалите.':''}</p><div class="row"><button onclick="this.closest('.modal').remove()">Записал</button></div>`);
async function firstVault(){const ph=newPhrase();await txn(async rd=>{const u=(await rd('data/users.json'))||{users:[]};u.users.forEach(x=>delete x.tok);return{'data/vault.json':await mkVault(S.gh,ph),'data/users.json':u}},'vault');phraseDlg(ph,true)}
async function login(){
  let U,V;try{S.gh=localStorage.si_g||'';[U,V]=await Promise.all([rd('data/users.json'),rd('data/vault.json')]);U=U.json||{users:[]};V=V.json}catch(e){app.innerHTML='<main><p style="color:var(--red)">'+esc(e.message)+'<br>Репозиторий: '+esc(REPO)+'</p></main>';return}
  const setup=!U.users.length,needKey=!S.gh&&!setup;
  app.innerHTML=`<main><div class="hd" style="padding-top:36px"><img src="icon-192.png" alt=""><h1>Учёт средств измерений</h1><small>${setup?'первый запуск — создание администратора':'вход по логину и паролю'}</small></div><div class="mb" style="margin-top:18px">
  ${setup?'<div class="row"><input id="nm" placeholder="Ваше имя (для истории)"></div>':''}<div class="row"><input id="lg" placeholder="Логин" autocapitalize="none"></div><div class="row"><input id="pw" type="password" placeholder="Пароль (от 4 символов)"></div>
  ${setup?'<div class="row"><input id="tk" type="password" placeholder="Токен GitHub (Contents: Read and write)"></div>':''}
  ${needKey?(V?'<div class="row"><input id="ph" placeholder="Фраза бригады (один раз на этом телефоне)" autocapitalize="none"></div>':'<div class="row"><input id="tk" type="password" placeholder="Фраза бригады ещё не создана. Админ: введите токен GitHub"></div>'):''}
  <div class="row"><button id="go">${setup?'Создать и войти':'Войти'}</button></div><p id="er" style="color:var(--red)"></p></div></main>`;
  $('#go').onclick=async()=>{try{const lg=$('#lg').value.trim(),pw=$('#pw').value;if(!lg||pw.length<4)throw new Error('Введите логин и пароль (от 4 символов)');let admin,nm,ph;
    if(setup){const gh=$('#tk').value.trim();S.gh=gh;const rr=await g('');if(!rr.permissions?.push)throw new Error('Токен не даёт права записи в '+REPO);
      nm=$('#nm').value.trim()||lg;ph=newPhrase();const salt=salt16(),d=await kdf(pw,salt);
      await txn(async()=>({'data/users.json':{users:[{login:lg,name:nm,admin:true,salt,hash:d.h}]},'data/vault.json':await mkVault(gh,ph)}),'setup');admin=true;localStorage.si_g=gh;localStorage.si_ak=hex(d.k)}
    else{const u=U.users.find(x=>x.login===lg);if(!u)throw new Error('Неверный логин или пароль');const d=await kdf(pw,u.salt);if(d.h!==u.hash)throw new Error('Неверный логин или пароль');admin=!!u.admin;nm=u.name||u.login;if(admin)localStorage.si_ak=hex(d.k);else localStorage.removeItem('si_ak');
      if(needKey){if(V){try{S.gh=await openVault(V,$('#ph').value)}catch{throw new Error('Неверная фраза бригады')}}else{if(!admin)throw new Error('Фраза бригады ещё не создана — сначала войдите администратором');S.gh=$('#tk').value.trim()}localStorage.si_g=S.gh}}
    S.me={login:lg,name:nm,admin};localStorage.si_s=JSON.stringify(S.me);await start();if(ph){await hist([{action:'setup',sheet:'',text:'Создан администратор'}]);phraseDlg(ph)}}catch(e){$('#er').textContent=e.message}};
}
async function start(){try{S.tab='j';await loadAll();draw();if(S.me.admin&&!(await rd('data/vault.json')).json)await firstVault()}
  catch(e){let c;try{c=JSON.parse(localStorage.si_idx||'null')}catch{}
    if(c&&c.every(m=>localStorage['si_c_'+m.file])&&!S.sheets.length){S.index=c;S.sheets=Object.fromEntries(c.map(m=>[m.name,JSON.parse(localStorage['si_c_'+m.file]).rows]));draw();alert('Нет связи с GitHub — показаны данные, сохранённые на телефоне. Изменить таблицу сейчас нельзя.')}else alert(e.message)}}
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&S.me&&!S.open&&S.tab!=='p'&&!document.querySelector('.modal')&&Date.now()-(S.lt||0)>20000){try{await loadAll();draw()}catch{}}});
/* ---------- основной экран ---------- */
const VER='6.2';
const WORK=()=>Object.keys(S.sheets).filter(n=>!isRes(n)),RESV=()=>Object.keys(S.sheets).filter(isRes);
const inRes=()=>S.cur==='#res'||(S.cur!=='*'&&isRes(S.cur));
const items=()=>Object.entries(S.sheets).flatMap(([sh,rows])=>(S.cur==='@all'||(S.cur==='*'?!isRes(sh):S.cur==='#res'?isRes(sh):S.cur===sh))?rows.map(r=>({sh,r})):[]);
const KW=r=>/^[кk]/i.test(r.kind||'')?'Калибровка':/^п/i.test(r.kind||'')?'Поверка':'Срок';
const pillText=(r,c)=>{const k=KW(r),s=k==='Срок';return c==='red'?(s?'Срок истёк':k+' просрочена'):c==='yel'?(s?'Скоро истекает':k+' истекает'):c==='grn'?(s?'Годен':k+' действует'):'Нет даты'};
function dueText(r){const d=due(r);if(!d)return'';const t=String(r.date||'').replace(/[\\\s]/g,'').toLowerCase().replace(/[-_.,\/]/g,''),ds=d.toLocaleDateString('ru');
  if(/^[1-4][кk]\d{2}(дяу)?$|^\d{2}дяу[1-4][кk]$|^дяу\d{2}[1-4][кk]$/.test(t))return`до начала ${Math.floor(d.getMonth()/3)+1} кв. ${d.getFullYear()} (${ds})`;
  if(/дяу/.test(t))return`до начала ${d.getFullYear()} г.`;return'до '+new Date(d.getFullYear(),d.getMonth(),d.getDate()-1).toLocaleDateString('ru')}
const RK={red:0,yel:1,grn:2,'':3};
function setBadge(){const n=Object.entries(S.sheets).reduce((a,[sh,rows])=>a+(isRes(sh)?0:rows.filter(r=>status(r).c==='red').length),0);
  try{if(n){navigator.setAppBadge&&navigator.setAppBadge(n)}else{navigator.clearAppBadge&&navigator.clearAppBadge()}}catch{}}
async function setMode(md){if(!S.me.admin||(S.cfg&&S.cfg.intervalMode||'rules')===md)return;
  try{await upd('data/config.json',c=>({...(c||{}),intervalMode:md}),'config');await hist([{action:'setup',sheet:'',text:'Режим расчёта сроков: '+(md==='table'?'по столбцу таблицы':'по правилам')}]);S.cfg={...(S.cfg||{}),intervalMode:md};draw()}catch(e){alert(e.message)}}
function logout(){localStorage.removeItem('si_s');localStorage.removeItem('si_ak');S.me=null;login()}
async function hardUpdate(){try{(await navigator.serviceWorker.getRegistrations()).forEach(r=>r.unregister());(await caches.keys()).forEach(k=>caches.delete(k))}catch{}location.reload()}
function draw(){if(S.tab==='h')return drawHist();if(S.tab==='p')return drawPeople();if(S.tab==='a')return drawHelper();
  setBadge();const res=inRes(),mode=(S.cfg&&S.cfg.intervalMode)==='table'?'table':'rules';
  const all=items().map(x=>({...x,s:status(x.r)})),n={red:0,yel:0,grn:0,'':0},by={red:{},yel:{},grn:{},'':{}};
  all.forEach(({r,s})=>{n[s.c]++;if(by[s.c]){const g=r.name.trim();by[s.c][g]=(by[s.c][g]||0)+1}});
  const tchips=c=>Object.entries(by[c]).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<button class="tc ${S.tp===k&&S.flt===(c||'none')?'on':''}" data-t="${c||'none'}" data-tp="${esc(k)}">${esc(k)} <b>${v}</b></button>`).join('')||'<span class="sub">нет</span>';
  const rng=c=>{const a=all.filter(x=>x.s.c===c).map(x=>due(x.r)).filter(Boolean).sort((p,q)=>p-q);return a.length?[a[0],a[a.length-1]]:null},ry=rng('yel'),rg=rng('grn');
  const sub={yel:ry?(dys(ry[0])===dys(ry[1])?`осталось ${dys(ry[0])} дн.`:`осталось от ${dys(ry[0])} до ${dys(ry[1])} дн.`):'',grn:rg?`годны ещё от ${ymd(rg[0])} до ${ymd(rg[1])}`:'',red:'','':'дата поверки не указана'};
  const stat=(c,l)=>`<div class="stat ${c||'none'} ${S.flt===(c||'none')&&!S.tp?'on':''}" data-t="${c||'none'}"><div class="sn2">${n[c]}</div><div class="sb"><div class="sl">${l}</div>${sub[c]?`<div class="sub">${sub[c]}</div>`:''}<div class="tcs">${tchips(c)}</div></div></div>`;
  const tk=S.q.toLowerCase().split(/\s+/).filter(Boolean),fl=S.flt;
  const list=all.filter(x=>(!fl||(fl==='none'?x.s.c==='':x.s.c===fl))&&(!S.tp||x.r.name.trim()===S.tp)&&(!S.ids||S.ids.has(x.r.id))&&Object.entries(S.ff||{}).every(([k,v])=>!v||String(x.r[k]||'').trim()===v)&&tk.every(t=>(x.sh+' '+Object.values(x.r).join(' ')).toLowerCase().includes(t))).sort((a,b)=>(RK[a.s.c]-RK[b.s.c])||((due(a.r)||0)-(due(b.r)||0)));
  const scs=Object.keys(S.sheets).filter(sh=>S.cur==='@all'||(S.cur==='*'?!isRes(sh):S.cur==='#res'?isRes(sh):S.cur===sh)),oth=scs.reduce((a,sh)=>a+(metaOf(sh).other||0),0),hasOth=scs.some(sh=>metaOf(sh).other!==undefined);
  let rb='';if(!res&&RESV().length){const q={red:0,yel:0,grn:0,'':0},qb={};RESV().forEach(sh=>S.sheets[sh].forEach(r=>{const c=status(r).c;q[c]++;if(c==='red'){const g=r.name.trim();qb[g]=(qb[g]||0)+1}}));
    const tot=q.red+q.yel+q.grn+q[''],cc=(f,l,v)=>`<button class="tc" data-rg="${f}">${l} <b>${v}</b></button>`;
    rb=`<div class="stat res" data-go="res"><div class="sn2">${q.red}</div><div class="sb"><div class="sl">Резерв: срок истёк</div><div class="sub">всего в резерве: ${tot}</div><div class="tcs">${cc('red','Просрочено',q.red)}${cc('yel','Скоро',q.yel)}${cc('grn','Годны',q.grn)}${cc('none','Без даты',q[''])}</div><div class="sub" style="margin-top:8px">просрочены по типам:</div><div class="tcs">${Object.entries(qb).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<button class="tc" data-rg="red" data-tp="${esc(k)}">${esc(k)} <b>${v}</b></button>`).join('')||'<span class="sub">нет</span>'}</div></div></div>`}
  const chip=(f,l,v)=>`<button class="chip ${(fl||'')===f?'on':''}" data-t="${f}">${l}<em>${v}</em></button>`;
  const FFK=['dept','object','name','type','range','cls','year','kind','thread','orient'].filter(k=>scs.some(sh=>keysOf(sh).includes(k)));
  const FFv=k=>{const m=new Map();all.forEach(x=>{const v=String(x.r[k]??'').trim();if(v)m.set(v,(m.get(v)||0)+1)});const sl=(S.ff||{})[k];if(sl&&!m.has(sl))m.set(sl,0);return[...m.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ru',{numeric:true}))};
  const nff=Object.values(S.ff||{}).filter(Boolean).length;
  const ffh=`<div class="row"><button class="g" data-fo="1">⚙ Фильтры по полям${nff?' · выбрано '+nff:''}</button></div>${S.fo?`<div class="set"><div class="fm2">${FFK.map(k=>`<div><label>${ALL[k]}</label><select data-ff="${k}"><option value="">Любое</option>${FFv(k).map(([v,c])=>`<option value="${esc(v)}" ${(S.ff||{})[k]===v?'selected':''}>${esc(v)} (${c})</option>`).join('')}</select></div>`).join('')}</div><div class="row"><button class="g s" data-ffr="1">Сбросить все фильтры</button></div></div>`:''}`;
  const ffc=Object.entries(S.ff||{}).filter(([k,v])=>v).map(([k,v])=>`<button class="g s" data-ffx="${k}">${ALL[k]}: ${esc(v)} ✕</button>`).join('');
  const scopeName=S.cur==='*'?'все рабочие листы':S.cur==='#res'?'весь резерв':S.cur==='@all'?'все листы, включая резерв':S.cur;
  const dis=S.me.admin?'':'disabled';
  app.innerHTML=`<main><div class="hd"><img src="icon-192.png" alt=""><h1>Учёт средств измерений</h1><small>${esc(S.me.name||S.me.login)}${S.me.admin?' · администратор':''} · v${VER}</small></div>
  ${res?`<div class="acts2"><button class="big" data-x="scan">📷 Сканировать QR</button></div>`:`<div class="acts2"><button class="big" data-x="scan">📷 Сканировать QR</button><button class="g" data-x="batch">📦 Установка пачкой</button><button class="g" data-x="pr">🖨 Печать QR</button><button class="g" data-x="xl">⬇ Скачать Excel</button>${S.me.admin?'<button class="g" data-x="im">⬆ Загрузить Excel</button>':'<button class="g" data-x="nt">🔔 Уведомления</button>'}</div>
  <div class="set"><div class="sl">Как считать срок поверки / калибровки</div><div class="seg"><button class="${mode==='rules'?'on':''}" data-md="rules" ${dis}>По правилам</button><button class="${mode==='table'?'on':''}" data-md="table" ${dis}>По столбцу таблицы</button></div>
  </div>`}
  <div class="tot"><b>${all.length}</b> ${res?'в резерве':'манометров и термометров на учёте'}${hasOth&&!res?` · <b>${all.length+oth}</b> СИ всего (все типы)`:''}</div>
  ${stat('red','Просрочено')}${stat('yel','Скоро истекает')}${stat('grn','Годны')}${stat('','Без даты')}${rb}
  <div class="srch"><input id="q" type="search" placeholder="Поиск по всем полям: номер, тип, место…" value="${esc(S.q)}"></div>
  <select id="sh">${res?`<option value="#res">Весь резерв</option>${RESV().map(k=>`<option ${k===S.cur?'selected':''}>${esc(k)}</option>`).join('')}`:`<option value="*">Все рабочие листы</option><option value="@all" ${S.cur==='@all'?'selected':''}>Все листы, включая резерв</option>${WORK().map(k=>`<option ${k===S.cur?'selected':''}>${esc(k)}</option>`).join('')}`}</select>
  ${ffh}
  <div class="chips">${chip('','Все',all.length)}${chip('red','Просрочено',n.red)}${chip('yel','Скоро',n.yel)}${chip('grn','Годны',n.grn)}${chip('none','Без даты',n[''])}</div>
  <div class="cnt">Показано ${Math.min(S.lim,list.length)} из ${list.length} · ${esc(scopeName)}${S.tp?` · тип: ${esc(S.tp)}<button class="g s" data-clr="1">✕</button>`:''}${S.ids?` · <button class="g s" data-idx="1">${esc(S.idl||'Результат')} ✕</button>`:''}${fl||S.tp||S.ids?'':' · сверху просроченные'}${ffc?`<div class="ffc">${ffc}</div>`:''}</div>
  <div id="ls">${list.slice(0,S.lim).map(({sh,r})=>card(sh,r)).join('')}${list.length>S.lim?`<button class="g" style="width:100%" id="more">Показать ещё ${Math.min(40,list.length-S.lim)}</button>`:''}${list.length?'':'<p class="center sub">Ничего не найдено</p>'}</div></main>
  ${bar()}`;
  $('#sh').onchange=e=>{S.cur=e.target.value;S.ff={};S.ids=null;S.lim=40;draw()};
  $('#q').oninput=e=>{S.q=e.target.value;S.lim=40;clearTimeout(S.tm);S.tm=setTimeout(()=>{draw();const q=$('#q');q.focus();q.setSelectionRange(99,99)},250)};
  document.querySelectorAll('[data-t]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();const t=e.dataset.t,tp=e.dataset.tp||'';
    if(tp){const same=S.flt===t&&S.tp===tp;S.flt=same?'':t;S.tp=same?'':tp}else{S.flt=(S.flt===t&&!S.tp||t==='')?'':t;S.tp=''}
    S.lim=40;draw();if(S.flt)$('#ls').scrollIntoView({behavior:'smooth'})});
  document.querySelectorAll('[data-fo]').forEach(b=>b.onclick=()=>{S.fo=!S.fo;draw()});
  document.querySelectorAll('[data-ff]').forEach(s=>s.onchange=()=>{S.ff=S.ff||{};S.ff[s.dataset.ff]=s.value;S.lim=40;draw()});
  document.querySelectorAll('[data-ffx]').forEach(b=>b.onclick=()=>{S.ff[b.dataset.ffx]='';draw()});
  const fr=document.querySelector('[data-ffr]');if(fr)fr.onclick=()=>{S.ff={};draw()};
  const ix=document.querySelector('[data-idx]');if(ix)ix.onclick=()=>{S.ids=null;draw()};
  const cl=document.querySelector('[data-clr]');if(cl)cl.onclick=()=>{S.tp='';S.flt='';draw()};
  document.querySelectorAll('[data-rg]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();S.tab='j';S.cur='#res';S.flt=b.dataset.rg;S.tp=b.dataset.tp||'';S.ff={};S.q='';S.lim=40;draw();scrollTo(0,0)});
  const rs=document.querySelector('[data-go]');if(rs)rs.onclick=()=>{S.cur='#res';S.flt='';S.tp='';S.ff={};S.lim=40;draw();scrollTo(0,0)};
  const mo=$('#more');if(mo)mo.onclick=()=>{S.lim+=40;draw()};
  document.querySelectorAll('[data-o]').forEach(e=>e.onclick=()=>{S.open=S.open===e.dataset.o?null:e.dataset.o;draw()});
  document.querySelectorAll('[data-a]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();b.dataset.a==='place'?fromReserve(b.dataset.sh,b.dataset.id):act(b.dataset.a,b.dataset.sh,b.dataset.id)});
  document.querySelectorAll('[data-md]').forEach(b=>b.onclick=()=>setMode(b.dataset.md));
  document.querySelectorAll('.acts2 [data-x]').forEach(b=>b.onclick=()=>({scan:scanOne,batch,pr:printQR,xl:exportXlsx,im:importXlsx,nt:askNotify}[b.dataset.x]()));
  wireBar();
}
function card(sh,r){const s=status(r),c=s.c,o=S.open===sh+'|'+r.id,res=isRes(sh);
  const place=res?`Резерв${r.thread?' · резьба '+esc(r.thread):''}${r.orient?' · штуцер '+esc(r.orient):''}`:`${esc(r.place||'место не указано')}${r.object?' · '+esc(r.object):''}`;
  return `<div class="card ${c}"><div class="ch" data-o="${esc(sh+'|'+r.id)}"><div class="c1"><div><div class="nm">${esc(r.name)}</div><div class="ty">${esc(r.type)}</div></div><span class="pill">${pillText(r,c)}</span></div>
  <span class="sn">${esc(r.sn||'б/н')}</span><div class="pl">${place} · <span class="tag">${esc(sh)}</span></div><div class="pl">${esc(r.range)}</div>
  ${s.d?`<div class="pl">${esc(r.date)}${r.kind?' · '+esc(r.kind):''} · ${dueText(r)} · ${ivOf(r)} мес.</div><div class="du ${c}">${leftText(r,c)}</div>`:`<div class="du no">${r.date?esc(r.date)+' — формат даты не распознан':'Дата поверки не указана'}</div>`}</div>
  ${o?`<div class="fm">${fieldsOf(sh).map(([k,l])=>`<div><label>${l}</label><input data-f="${k}" value="${esc(r[k])}"></div>`).join('')}</div>
  <div class="acts"><button data-a="save" data-sh="${esc(sh)}" data-id="${r.id}">💾 Сохранить</button><button class="g" data-a="qr" data-sh="${esc(sh)}" data-id="${r.id}">QR</button>${res?`<button class="g" data-a="place" data-sh="${esc(sh)}" data-id="${r.id}">➜ Поставить на место</button>`:`<button class="g" data-a="swap" data-sh="${esc(sh)}" data-id="${r.id}">⇄ Поменять</button>`}<button class="r" data-a="del" data-sh="${esc(sh)}" data-id="${r.id}">Удалить</button></div>`:''}</div>`}
async function act(a,sh,id){const r=S.sheets[sh].find(x=>x.id===id);
  try{
  if(a==='save'){const row={};document.querySelectorAll('.card [data-f]').forEach(i=>row[i.dataset.f]=i.value.trim());await ops([mk(sh,id,row)])}
  if(a==='del'&&confirm(`Удалить из таблицы?\n${r.name} ${r.type} №${r.sn}`)){S.open=null;await ops([{op:'del',sheet:sh,id}])}
  if(a==='qr'){await QRL();const m=modal(`<div class="center" style="max-width:300px;margin:auto">${qrSvg(r,6,dupKeys().has(keyOf(r)))}<p>${esc(r.name)} ${esc(r.type)}<br>№${esc(r.sn)} · ${esc(r.range)}<br><b>${esc(r.place)}</b></p><p class="sub">В коде записано: ${esc(qrText(r,dupKeys().has(keyOf(r))))}</p><button class="g" onclick="this.closest('.modal').remove()">Закрыть</button></div>`)}
  if(a==='swap'){alert('Отсканируйте QR второго СИ, с которым нужно поменяться местами');const q=await scanCode();if(!q)return;const f=pick(q);if(!f||f.sh!==sh)return alert('Второй прибор не найден на этом листе');
    const P=['place','object','dept','inst'],a1={},b1={};P.forEach(k=>{a1[k]=f.r[k];b1[k]=r[k]});
    if(confirm(`Поменять местами:\n«${r.place}» ⇄ «${f.r.place}»?`))await ops([mk(sh,id,a1),mk(sh,f.r.id,b1)])}
  }catch(e){alert(e.message)}}
/* ---------- сканер ---------- */
/* ---------- формат QR и поиск СИ ----------
   Наш компактный код: S|<код вида СИ>|<тип>|<заводской номер>[|<id строки — только если тип+номер не уникальны>] (21×21 или 25×25 модулей).
   Понимаем и старые SI1|… и JSON, а для ЛЮБЫХ других QR (произвольный текст) ищем в таблице заводской номер внутри текста. */
const NAMES=['Манометр технический','Термометр биметаллический','Термоманометр технический','Термометр манометрический','Манометр электроконтактный','Электроконтактный манометр']; // порядок не менять: индекс записан в напечатанных QR
function parseQR(t){t=String(t).trim();
  if(t.startsWith('S|')){const a=t.split('|');return{name:NAMES[+a[1]]||'',type:a[2]||'',sn:a[3]||'',range:'',id:a[4]||''}}
  if(t.startsWith('SI1|')){const a=t.slice(4).split('|');return{name:a[0]||'',type:a[1]||'',sn:a[2]||'',range:a[3]||''}}
  try{const j=JSON.parse(t);if(j&&j.s!==undefined)return{name:j.n||'',type:j.t||'',sn:String(j.s),range:j.r||''}}catch{}
  return{raw:t}}
const allRows=()=>Object.entries(S.sheets).flatMap(([sh,rows])=>rows.map(r=>({sh,r})));
const NOSN=/^(б\/н|бн|отсутствует|заглушка|нет|-|—)$/;
function matchAll(q){if(!norm(q.sn))return[];const A=allRows();
  if(q.id){const x=A.filter(a=>a.r.id===q.id);if(x.length)return x}
  let x=A.filter(a=>norm(a.r.sn)===norm(q.sn)&&norm(a.r.type)===norm(q.type));
  if(!x.length)x=A.filter(a=>norm(a.r.sn)===norm(q.sn)&&norm(a.r.name)===norm(q.name));
  return x}
const find=q=>matchAll(q)[0]||null;
const hasTok=(t,s)=>{const e=s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return new RegExp('(^|[^0-9a-zа-я])'+e+'([^0-9a-zа-я]|$)').test(t)};
function findAny(q){const t=' '+q.raw.toLowerCase().replace(/ё/g,'е')+' ',out=[];
  for(const a of allRows()){const sn=String(a.r.sn||'').toLowerCase().replace(/ё/g,'е').trim();if(sn.length<3||NOSN.test(sn)||!hasTok(t,sn))continue;
    let sc=10;const ty=String(a.r.type||'').toLowerCase();if(ty&&t.includes(ty))sc+=5;if(a.r.name&&t.includes(a.r.name.toLowerCase()))sc+=2;out.push({...a,sc})}
  return out.sort((x,y)=>y.sc-x.sc)}
const cands=q=>q.raw!==undefined?findAny(q):matchAll(q).map(a=>({...a,sc:0}));
const pick=q=>{const c=cands(q);return c.length===1||(c.length>1&&(c[0].sc||0)>(c[1].sc||0))?c[0]:null};
function guessFromText(raw){const A=allRows(),low=raw.toLowerCase(),uq=k=>[...new Set(A.map(a=>String(a.r[k]||'').trim()).filter(Boolean))];
  const name=uq('name').sort((a,b)=>b.length-a.length).find(n=>low.includes(n.toLowerCase()))||'';
  const type=uq('type').filter(x=>x.length>=3).sort((a,b)=>b.length-a.length).find(n=>low.includes(n.toLowerCase()))||'';
  const rm=raw.match(/-?\d+(?:[.,]\d+)?\s*(?:\.{2,3}|…|-)\s*[+-]?\d+(?:[.,]\d+)?\s*(?:кгс\/см2|кгс\/см²|бар|bar|мпа|mpa|кпа|kpa|°c|°с)/i);
  const sn=raw.split(/[\s,;|()\[\]"']+/).find(x=>/^[0-9][0-9A-Za-zА-Яа-я\/\-]{3,}$/.test(x)&&!/^(19|20)\d\d$/.test(x)&&!(rm&&rm[0].includes(x))&&!(type&&type.includes(x)))||'';
  return{name,type,sn,range:rm?rm[0].replace(/\s+/g,' '):'',raw}}
const keyOf=r=>norm(r.type)+'|'+norm(r.sn);
const dupKeys=()=>{const m=new Map();allRows().forEach(a=>{const k=keyOf(a.r);m.set(k,(m.get(k)||0)+1)});return new Set([...m].filter(([k,v])=>v>1).map(([k])=>k))};
function qrText(r,withId){const i=NAMES.findIndex(n=>norm(n)===norm(r.name)),cl=s=>String(s||'').replace(/\|/g,'/').trim();return'S|'+(i<0?'-':i)+'|'+cl(r.type)+'|'+cl(r.sn)+(withId?'|'+r.id:'')}
function qrMake(r,withId){const q=qrcode(0,'L');q.addData(qrText(r,withId));q.make();return q}
const openDev=f=>{S.tab='j';S.cur=f.sh;S.flt='';S.tp='';S.ff={};const sn=String(f.r.sn||'');S.q=sn&&!NOSN.test(sn.toLowerCase())?sn:(f.r.place||f.r.type||'');S.open=f.sh+'|'+f.r.id;draw();scrollTo(0,0)};
function chooseDlg(c){const m=modal(`<h3>Найдено несколько приборов</h3><p class="sub">Выберите нужный:</p><div class="mlist">${c.slice(0,12).map((x,i)=>`<button class="g" data-i="${i}">${esc(x.r.name)} · ${esc(x.r.type)} · №${esc(x.r.sn||'б/н')}<small>${esc(x.r.place||x.r.thread||'')}${x.r.object?' · '+esc(x.r.object):''} · ${esc(x.sh)}</small></button>`).join('')}</div><div class="row"><button class="g" id="cc">Отмена</button></div>`);
  m.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{m.remove();openDev(c[+b.dataset.i])});m.querySelector('#cc').onclick=()=>m.remove()}
async function scanCode(cont){ // cont(q) вызывается на каждый код; без cont — вернёт первый
  await lib('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js','jsQR');
  const m=modal('<video playsinline muted autoplay></video><p id="msg" class="center">Наведите камеру на QR с 15–25 см, без бликов</p><div class="row"><button class="g" id="ph">📸 Снять фото QR</button><button class="g" id="cx">Закрыть</button></div><input type="file" accept="image/*" capture="environment" id="fi" hidden>'),v=m.querySelector('video'),msg=t=>{m.querySelector('#msg').textContent=t};
  m.onclick=null;
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}})}catch(e){m.remove();alert('Нет доступа к камере: '+e.message+'\nРазрешите камеру для сайта в настройках браузера.');return null}
  try{const tr=stream.getVideoTracks()[0],c=tr.getCapabilities&&tr.getCapabilities();if(c&&c.focusMode&&c.focusMode.includes('continuous'))await tr.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch{}
  v.srcObject=stream;try{await v.play()}catch{}
  const bd=window.BarcodeDetector?new BarcodeDetector({formats:['qr_code']}):null,cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
  const decode=async src=>{const w=src.videoWidth||src.naturalWidth,h=src.videoHeight||src.naturalHeight;if(!w)return'';
    if(bd){try{const c=await bd.detect(src);if(c[0]&&c[0].rawValue)return c[0].rawValue}catch{}}
    const k=Math.min(1,1600/Math.max(w,h));cv.width=Math.round(w*k);cv.height=Math.round(h*k);cx.drawImage(src,0,0,cv.width,cv.height);
    const im=cx.getImageData(0,0,cv.width,cv.height),c=jsQR(im.data,im.width,im.height,{inversionAttempts:'attemptBoth'});return c?c.data:''};
  return new Promise(res=>{let alive=true,last='',lt=0;
    const stop=val=>{alive=false;stream.getTracks().forEach(t=>t.stop());m.remove();res(val)};
    const handle=async txt=>{const q=parseQR(txt);if(!q){msg('QR прочитан, но это не код нашего формата: '+txt.slice(0,60));return}
      if(txt===last&&Date.now()-lt<3000)return;last=txt;lt=Date.now();if(cont){msg(await cont(q)||'');return}stop(q)};
    m.querySelector('#cx').onclick=()=>stop(null);
    m.querySelector('#ph').onclick=()=>m.querySelector('#fi').click();
    m.querySelector('#fi').onchange=e=>{const f=e.target.files[0];if(!f)return;const im=new Image();im.onload=async()=>{const t=await decode(im);if(t)await handle(t);else msg('На фото QR не найден. Снимите ближе и ровнее.')};im.src=URL.createObjectURL(f)};
    (async function tick(){if(!alive)return;try{const t=await decode(v);if(t)await handle(t)}catch{}if(alive)setTimeout(tick,120)})();});
}
async function scanOne(){const q=await scanCode();if(!q)return;const c=cands(q);
  if(c.length===1||(c.length>1&&(c[0].sc||0)>(c[1].sc||0)))return openDev(c[0]);
  if(c.length>1)return chooseDlg(c);
  addDlg(q.raw!==undefined?guessFromText(q.raw):q)}
/* ---------- добавление нового СИ: на выбранное место листа ---------- */
function addDlg(q){
  let best=null,bs=-1;
  for(const[sh,rows]of Object.entries(S.sheets)){if(isRes(sh))continue;let s=0;rows.forEach(r=>{const p=(norm(r.name)===norm(q.name)?2:0)+(norm(r.type)===norm(q.type)?3:0)+(norm(r.range)===norm(q.range)?1:0);if(p>=2)s+=p});if(s>bs){bs=s;best=sh}}
  const m=modal(`<h3>СИ не найдено в таблице</h3><p>${esc(q.name)} ${esc(q.type)} №${esc(q.sn)} ${esc(q.range)}</p>${q.raw?`<p class="sub">Текст из QR: «${esc(q.raw.slice(0,200))}»${q.sn?'':' — номер не распознан, впишите его вручную'}</p>`:''}<label>Лист</label><select id="as" style="width:100%">${Object.keys(S.sheets).map(k=>`<option ${k===best?'selected':''}>${esc(k)}</option>`).join('')}</select>
  <label>Куда устанавливается (место на листе)</label><select id="ap" style="width:100%"></select>
  <label>Если на этом месте уже записан другой прибор</label><select id="ao" style="width:100%"><option value="keep">Оставить его, добавить новую строку рядом</option><option value="del">Удалить старый прибор из таблицы (его заменили)</option></select>
  <div class="fm" id="af"></div><div class="row"><button id="ay">Добавить</button><button class="g" id="an">Отмена</button></div>`);
  const rowsOf=()=>S.sheets[m.querySelector('#as').value];
  const fillForm=()=>{const nb=rowsOf()[+m.querySelector('#ap').value]||{};
    m.querySelector('#af').innerHTML=fieldsOf(m.querySelector('#as').value).map(([k,l])=>{const v=q[k]??(['place','object','dept','inst','interval'].includes(k)?nb[k]||'':'');return`<div><label>${l}</label><input data-f="${k}" value="${esc(v)}"></div>`}).join('')};
  const fillPlaces=()=>{const rows=rowsOf();if(isRes(m.querySelector('#as').value)){m.querySelector('#ap').innerHTML='<option value="-1">— в конец листа резерва —</option>';fillForm();return}let a=-1;rows.forEach((r,i)=>{if(norm(r.name)===norm(q.name)&&norm(r.type)===norm(q.type))a=i});if(a<0)rows.forEach((r,i)=>{if(norm(r.name)===norm(q.name))a=i});
    m.querySelector('#ap').innerHTML='<option value="-1">— новое место (ввести вручную), в конец листа —</option>'+rows.map((r,i)=>`<option value="${i}" ${i===a?'selected':''}>${esc(r.place)} — ${esc(r.object)} · ${esc(r.type)} №${esc(r.sn)}</option>`).join('');fillForm()};
  m.querySelector('#as').onchange=fillPlaces;m.querySelector('#ap').onchange=fillForm;fillPlaces();m.querySelector('#an').onclick=()=>m.remove();
  m.querySelector('#ay').onclick=async()=>{const row={};m.querySelectorAll('[data-f]').forEach(i=>row[i.dataset.f]=i.value.trim());const sh=m.querySelector('#as').value,rows=S.sheets[sh],i=+m.querySelector('#ap').value,del=m.querySelector('#ao').value==='del'&&i>=0;m.remove();S.cur=sh;
    const nid='n'+Date.now().toString(36),list=[];
    if(i<0)list.push({op:'add',sheet:sh,row,nid});else if(del)list.push({op:'del',sheet:sh,id:rows[i].id},{op:'add',sheet:sh,row,nid,afterId:i>0?rows[i-1].id:'__first'});else list.push({op:'add',sheet:sh,row,nid,afterId:rows[i].id});
    try{await ops(list)}catch(e){alert(e.message)}}}
/* ---------- пакетная установка ---------- */
async function batch(){
  const L=[];const m=document.createElement('div');
  alert('Сканируйте приборы по очереди. Для каждого можно указать новое место и данные поверки/калибровки. Затем «Применить».');
  const q0=await scanCode(async q=>{const f=pick(q);if(!f)return 'Не найден или неоднозначно: '+(q.sn||(q.raw||'').slice(0,24));if(L.some(x=>x.f.r.id===f.r.id))return 'Уже в списке';L.push({f,place:'',date:f.r.date,kind:f.r.kind});return`Добавлено: ${f.r.type} №${f.r.sn} (всего ${L.length})`});
  if(!L.length)return;
  const mm=modal(`<h3>Установка: ${L.length} шт.</h3><div id="bl"></div><div class="row"><button id="ap">Применить</button><button class="g" id="ca">Отмена</button></div>`);
  mm.querySelector('#bl').innerHTML=L.map((x,i)=>{const r=x.f.r,pl=[...new Map(S.sheets[x.f.sh].filter(z=>z.name===r.name).map(z=>[z.place+'|'+z.object,z])).values()];
    return`<div class="card"><b>${esc(r.type)} №${esc(r.sn)}</b><div class="sub">Сейчас: ${esc(r.place)} (${esc(r.object)})</div><div class="fm"><div><label>Установить на место</label><select data-i="${i}" data-k="place"><option value="">— без изменения —</option>${pl.map(z=>`<option value="${esc(z.place+'|'+z.object)}">${esc(z.place)} — ${esc(z.object)}</option>`).join('')}</select></div>
    <div><label>Дата поверки/калибровки</label><input data-i="${i}" data-k="date" value="${esc(x.date)}"></div><div><label>П / К</label><input data-i="${i}" data-k="kind" value="${esc(x.kind)}"></div></div></div>`}).join('');
  mm.querySelectorAll('[data-i]').forEach(e=>e.onchange=()=>L[e.dataset.i][e.dataset.k]=e.value);
  mm.querySelector('#ca').onclick=()=>mm.remove();
  mm.querySelector('#ap').onclick=async()=>{const o=[],used=new Set(L.map(x=>x.f.r.id));
    for(const x of L){const r=x.f.r,row={date:x.date.trim(),kind:x.kind.trim()};
      if(x.place){const[p,ob]=x.place.split('|');if(p!==r.place||ob!==r.object){row.place=p;row.object=ob;
        const other=S.sheets[x.f.sh].find(z=>z.id!==r.id&&z.place===p&&z.object===ob&&!used.has(z.id));if(other)o.push(mk(x.f.sh,other.id,{place:r.place,object:r.object}))}}
      o.push(mk(x.f.sh,r.id,row))}
    mm.remove();try{await ops(o)}catch(e){alert(e.message)}}}
/* ---------- печать QR ---------- */
async function printQR(){await QRL();const all=items(),dk=dupKeys();let nmax=0;
  const cells=all.map(({r})=>{const q=qrMake(r,dk.has(keyOf(r))),n=q.getModuleCount()+4;nmax=Math.max(nmax,n);
    return `<div class="c">${q.createSvgTag({cellSize:1,margin:2,scalable:true}).replace('<svg','<svg style="--n:'+n+'"')}<div class="t"><b>${esc(r.place||'Резерв')}</b><br>${esc(r.object||r.thread||'')}</div></div>`}).join('');
  const w=window.open('','_blank');w.document.write(`<!doctype html><meta charset=utf-8><title>QR СИ</title><style>@page{size:A4;margin:8mm}body{margin:0;font:8pt Arial;--m:.75;--nmax:${nmax}}.g{display:grid;grid-template-columns:repeat(auto-fill,calc(var(--nmax)*var(--m)*1mm + 3mm));justify-content:start}.c{border:.3mm dashed #888;padding:1.2mm;text-align:center;break-inside:avoid;overflow:hidden}.c svg{width:calc(var(--n)*var(--m)*1mm);height:calc(var(--n)*var(--m)*1mm)}.t{font-size:6.5pt;line-height:1.12;margin-top:.6mm}.n{padding:8px;font-size:14px;background:#e8eefc}@media print{.n{display:none}}</style><div class=n>${all.length} наклеек. Размер QR: <select id=ms><option value=".6">мелкий</option><option value=".75" selected>средний</option><option value=".9">крупный</option></select> <span id=sz></span> <button onclick=print()>Печать / PDF</button></div><div class=g>${cells}</div><script>const ms=document.getElementById('ms'),sz=document.getElementById('sz'),N=${nmax-4};function u(){document.body.style.setProperty('--m',ms.value);sz.textContent='(сторона кода ≈ '+(N*ms.value).toFixed(1)+' мм + поля)'}ms.onchange=u;u()<\/script>`);w.document.close()}
/* ---------- вывод из резерва на рабочее место ---------- */
function fromReserve(sh,id){
  const R=S.sheets[sh].find(x=>x.id===id),work=WORK();
  const m=modal(`<h3>Поставить из резерва на место</h3><p><b>${esc(R.name)}</b> ${esc(R.type)} · № ${esc(R.sn||'б/н')}<br><span class="sub">${esc(R.date||'дата не указана')} ${dueText(R)}</span></p>
  <label class="sub">Лист, где прибор будет стоять</label><select id="fs">${work.map(k=>`<option>${esc(k)}</option>`).join('')}</select>
  <label class="sub">Место установки</label><select id="fp"></select>
  <label class="sub">Прибор, который стоял на этом месте</label><select id="fo"><option value="res">Убрать в резерв</option><option value="del">Удалить из таблицы</option></select>
  <div class="fm" id="ff"></div><div class="row"><button id="fy">Поставить</button><button class="g" id="fn">Отмена</button></div>`);
  const rowsOf=()=>S.sheets[m.querySelector('#fs').value];
  const form=()=>{const T=rowsOf()[+m.querySelector('#fp').value]||{},v={name:R.name,type:R.type,sn:R.sn,year:R.year,range:R.range,cls:R.cls,interval:R.interval,date:R.date,place:T.place||'',object:T.object||'',dept:T.dept||'',inst:String(new Date().getFullYear()),kind:T.kind||''};
    m.querySelector('#ff').innerHTML=STD.map(k=>`<div><label>${ALL[k]}</label><input data-f="${k}" value="${esc(v[k]??'')}"></div>`).join('')};
  const places=()=>{const rows=rowsOf();let a=rows.findIndex(r=>norm(r.name)===norm(R.name)&&norm(r.type)===norm(R.type));if(a<0)a=rows.findIndex(r=>norm(r.name)===norm(R.name));
    m.querySelector('#fp').innerHTML='<option value="-1">— новое место (в конец листа) —</option>'+rows.map((r,i)=>`<option value="${i}" ${i===a?'selected':''}>${esc(r.place)} — ${esc(r.object)} · ${esc(r.type)} №${esc(r.sn)}</option>`).join('');form()};
  m.querySelector('#fs').onchange=places;m.querySelector('#fp').onchange=form;places();m.querySelector('#fn').onclick=()=>m.remove();
  m.querySelector('#fy').onclick=async()=>{const row={};m.querySelectorAll('[data-f]').forEach(i=>row[i.dataset.f]=i.value.trim());const ws=m.querySelector('#fs').value,rows=S.sheets[ws],i=+m.querySelector('#fp').value,old=m.querySelector('#fo').value;m.remove();
    const t=Date.now().toString(36),list=[{op:'del',sheet:sh,id:R.id}];
    if(i<0)list.push({op:'add',sheet:ws,nid:'n'+t,row});
    else{const T=rows[i];if(old==='res'){const rs=RESV().includes('Резерв б|у')?'Резерв б|у':RESV()[0];list.push({op:'add',sheet:rs,nid:'n'+t+'r',row:{name:T.name,type:T.type,sn:T.sn,year:T.year,range:T.range,cls:T.cls,interval:T.interval,date:T.date}})}
      list.push({op:'del',sheet:ws,id:T.id},{op:'add',sheet:ws,nid:'n'+t,row,afterId:i>0?rows[i-1].id:'__first'})}
    try{await ops(list);S.tab='j';S.cur=ws;S.flt='';S.q=row.sn;draw();scrollTo(0,0)}catch(e){alert(e.message)}}}
/* ---------- загрузка новой таблицы Excel (админ): заменяет данные и оригинал для выгрузки ---------- */
const RXJ=/манометр|термометр\s+биметалл|термоманометр/i,RKJ=['name','type','sn','year','range','cls','thread','interval','date','orient'];
function parseBook(book){let ri=0,zi=0;const rows=[],metas=[];
  for(const{name,a,r0}of book){const res=name.startsWith('Резерв'),h=a[0]||[],c=i=>String(h[i]??'').trim();
    if(!(c(1)==='Наименование'&&c(7)===(res?'Тип резьбы':'Место установки СИ')))continue;
    const ks=res?RKJ:STD,out=[];let other=0;
    a.slice(1).forEach((r,i)=>{if(!r[1])return;if(!RXJ.test(r[1])){other++;return}const d={};ks.forEach((k,j)=>d[k]=String(r[j+1]??'').replace(/\s+/g,' ').trim());d.id=res?'z'+(++zi):'r'+(++ri);d.x=r0+i+2;out.push(d)});
    if(out.length){rows.push(out);metas.push({name,file:rows.length-1+'.json',keys:ks,reserve:res,other})}}
  return{rows,metas}}
function importXlsx(){const inp=document.createElement('input');inp.type='file';inp.accept='.xlsx,.xlsm';inp.onchange=async()=>{try{
  await lib('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js','XLSX');
  const buf=await inp.files[0].arrayBuffer(),wb=XLSX.read(buf);
  const book=wb.SheetNames.map(n=>{const ws=wb.Sheets[n];return{name:n,a:XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''}),r0:XLSX.utils.decode_range(ws['!ref']||'A1').s.r}});
  const p=parseBook(book);if(!p.metas.length)return alert('В файле не найдено листов в нужном формате');
  const wk=p.metas.filter(x=>!x.reserve),cnt=a=>a.reduce((s,m)=>s+p.rows[+m.file.split('.')[0]].length,0);
  if(!confirm(`Загрузить таблицу «${inp.files[0].name}»?\n\nЛистов: ${p.metas.length}\nНа учёте (манометры и термометры): ${cnt(wk)}\nВ резерве: ${cnt(p.metas.filter(x=>x.reserve))}\n\nВНИМАНИЕ: ВСЕ текущие данные таблицы будут заменены, правки бригады пропадут (журнал истории сохранится).`))return;
  const bl=await g('/git/blobs','POST',{content:b64(new Uint8Array(buf)),encoding:'base64'});
  await txn(async rd=>{const f={'source/original.xlsx':{__blob:bl.sha},'data/index.json':{sheets:p.metas}};
    p.rows.forEach((r,i)=>f[`data/s/${i}.json`]={rows:r});S.index.forEach(m=>{if(!(m.file in Object.fromEntries(p.metas.map(x=>[x.file,1]))))f['data/s/'+m.file]=null});
    const[hp,ha]=await hfile(rd,[{action:'import',sheet:'',text:`Загружена новая таблица: листов ${p.metas.length}, на учёте ${cnt(wk)}`}]);f[hp]=ha;return f},'Загрузка новой таблицы');
  Object.keys(localStorage).filter(k=>k.startsWith('si_c_')).forEach(k=>localStorage.removeItem(k));await loadAll();draw();alert('Готово. Excel с оформлением пересоберётся через 1–2 минуты.')}catch(e){alert(e.message)}};inp.click()}
/* ---------- Excel, история, пользователи, push ---------- */
async function exportXlsx(){const r=await fetch(gu('/contents/Perechen_SI.xlsx?ref=excel&t='+Date.now()),{headers:{...hd(),Accept:'application/vnd.github.raw'}});
  if(!r.ok)return alert('Excel ещё не сформирован. Он собирается через 1–2 минуты после последней правки. Первый раз: в репозитории Actions → export-xlsx → Run workflow.');
  const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download='Перечень_СИ.xlsx';a.click()}
/* ---------- вкладки «История» и «Люди» ---------- */
const NAV={j:()=>{S.tab='j';S.cur='*';S.q='';S.flt='';S.tp='';S.ff={};S.ids=null;S.open=null;S.lim=40;draw();scrollTo(0,0)},r:()=>{S.tab='j';S.cur='#res';S.q='';S.flt='';S.tp='';S.ff={};S.ids=null;S.open=null;S.lim=40;draw();scrollTo(0,0)},hist:()=>{S.tab='h';draw();scrollTo(0,0)},scan:()=>scanOne(),ai:()=>{S.tab='a';draw();scrollTo(0,0)},p:()=>{S.tab='p';draw();scrollTo(0,0)}};
function bar(){const tb=S.tab==='h'||S.tab==='p'||S.tab==='a'?S.tab:'j',res=tb==='j'&&inRes();
  return `<nav class="bar"><button data-n="j" class="${tb==='j'&&!res?'on':''}"><span>📋</span>Журнал</button><button data-n="r" class="${res?'on':''}"><span>📦</span>Резерв</button><button class="fab ${tb==='a'?'on':''}" data-n="ai" aria-label="Помощник"><span>✨</span></button><button data-n="hist" class="${tb==='h'?'on':''}"><span>🕘</span>История</button><button data-n="p" class="${tb==='p'?'on':''}"><span>👤</span>Люди</button></nav>`}
const wireBar=()=>document.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>NAV[b.dataset.n]());
async function drawHist(){
  app.innerHTML=`<main><div class="hd"><h1>История</h1><small>кто, что и когда менял</small></div><div class="set" id="hl"><p class="sub center">Загрузка…</p></div><div class="row"><button class="g" id="hm" style="display:none">Показать более ранние записи</button></div></main>${bar()}`;wireBar();
  let dir=[];try{dir=await g('/contents/data/history?t='+Date.now())}catch{}
  const files=dir.map(f=>f.name).sort().reverse(),A={bulk:'массовая операция',import:'загрузил таблицу',upd:'изменил',add:'добавил',del:'удалил',user:'пользователи',setup:'настройка'};let n=0,first=true;
  const more=async()=>{if(S.tab!=='h')return;const f=files[n++];if(!f){if(first)$('#hl').innerHTML='<p class="sub center">Пока пусто</p>';$('#hm').style.display='none';return}
    const h=(await rd('data/history/'+f)).json||[];if(S.tab!=='h')return;if(first){$('#hl').innerHTML='';first=false}
    $('#hl').insertAdjacentHTML('beforeend','<div class="sub" style="margin-top:8px"><b>'+esc(f.slice(0,7))+'</b></div>'+h.map(x=>`<div class="hist"><small>${new Date(x.t).toLocaleString('ru')} · <b>${esc(x.user)}</b> ${A[x.action]||x.action}${x.sheet?' · '+esc(x.sheet):''}</small><br>${esc(x.text)}</div>`).join(''));$('#hm').style.display=n>=files.length?'none':''};
  $('#hm').onclick=more;try{await more()}catch(e){if($('#hl'))$('#hl').innerHTML='<p class="sub center">'+esc(e.message)+'</p>'}}
async function rotateKey(){const t=prompt('Новый токен GitHub (оставьте пустым, чтобы сменить только фразу):');if(t===null)return;const old=S.gh,tok=t.trim()||S.gh,ph=newPhrase();
  try{S.gh=tok;const v=await mkVault(tok,ph);await upd('data/vault.json',()=>v,'vault');if(t.trim())localStorage.si_g=tok;await hist([{action:'user',sheet:'',text:t.trim()?'Заменены токен и фраза бригады':'Заменена фраза бригады'}]);phraseDlg(ph)}catch(e){S.gh=old;alert(e.message)}}
const mkPw=async p=>{const ak=localStorage.si_ak;return ak?await encTok(p,unhex(ak)):undefined};
async function showPass(lg,U){const x=U.users.find(y=>y.login===lg);if(!localStorage.si_ak)return alert('Чтобы видеть пароли, выйдите и войдите заново администратором.');
  if(!x||!x.pw)return alert('Для «'+lg+'» пароль не сохранён (пользователь создан до этой функции). Нажмите «Новый пароль», задайте его и сообщите сотруднику.');
  try{alert('Логин: '+lg+'\nПароль: '+await decTok(x.pw,unhex(localStorage.si_ak))+'\n\nНа новом телефоне ещё понадобится фраза бригады.')}catch{alert('Не удалось расшифровать пароль. Выйдите и войдите заново администратором.')}}
async function setPass(lg){const np=prompt('Новый пароль для «'+lg+'» (от 4 символов):');if(np===null)return;if(np.length<4)return alert('Пароль — от 4 символов');
  try{const salt=salt16(),d=await kdf(np,salt),pwenc=await mkPw(np);await upd('data/users.json',u=>{const x=u.users.find(y=>y.login===lg);x.salt=salt;x.hash=d.h;if(pwenc)x.pw=pwenc;else delete x.pw;return u},'user pass');
    await hist([{action:'user',sheet:'',text:'Новый пароль для '+lg}]);alert('Пароль для «'+lg+'» изменён. Сообщите его сотруднику.');drawPeople()}catch(e){alert(e.message)}}
async function drawPeople(){const adm=S.me.admin;
  app.innerHTML=`<main><div class="hd"><h1>Люди</h1><small>${esc(S.me.name||S.me.login)}${adm?' · администратор':' · сотрудник'} · v${VER}</small></div>
  <div class="set"><div class="sl">Мой профиль</div><div class="sub">Логин: ${esc(S.me.login)}</div><div id="acc" class="sub" style="margin-top:8px">Проверяю подключение…</div><div class="mlist"><button class="g" data-p="nt">🔔 Push-уведомления<small>включить сообщения о просроченных СИ на этом телефоне</small></button><button class="g" data-p="up">⟳ Обновить приложение<small>скачать последнюю версию программы; данные и вход не затрагиваются</small></button><button class="r" data-p="lo">Выйти</button></div></div>
  ${adm?'<div class="set"><div class="sl">Пользователи</div><div id="ul"><p class="sub">Загрузка…</p></div></div><div id="aiset"></div><div class="set"><div class="sl">Доступ к таблице</div><div class="sub">Вставлять токен или фразу бригады при работе не нужно: после первого входа токен хранится на телефоне, и правки уходят в общую таблицу сами. Фраза нужна только сотруднику при входе с нового телефона. Кнопка ниже нужна редко: если вы меняете токен GitHub (истёк срок, ушёл сотрудник) или хотите выдать новую фразу.</div><div class="mlist"><button class="g" data-p="kk">🔑 Сменить токен / фразу бригады</button></div></div>':''}</main>${bar()}`;wireBar();
  document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>({nt:askNotify,up:hardUpdate,lo:logout,kk:rotateKey}[b.dataset.p]()));
  g('').then(r=>{const e=$('#acc');if(e)e.innerHTML=r.permissions&&r.permissions.push?'✓ <b>Подключено.</b> Правки с этого телефона уходят в общую таблицу автоматически, ничего вставлять не нужно.':'⚠ Токен этого телефона не даёт права записи. Выйдите и войдите заново (понадобится фраза бригады).'}).catch(()=>{const e=$('#acc');if(e)e.textContent='⚠ Нет связи с GitHub: правки сейчас не уйдут. Проверьте интернет.'});
  if(!adm)return;aiSettings();let U;try{U=(await rd('data/users.json')).json}catch(e){if($('#ul'))$('#ul').innerHTML='<p class="sub">'+esc(e.message)+'</p>';return}
  if(S.tab!=='p'||!$('#ul'))return;
  $('#ul').innerHTML=U.users.map(x=>`<div class="hist"><b>${esc(x.name||x.login)}</b> <small>логин: ${esc(x.login)}${x.admin?' · админ':''}</small><div class="row" style="margin:6px 0 0"><button class="g s" data-r="${esc(x.login)}">изменить имя</button>${x.admin?'':`<button class="g s" data-v="${esc(x.login)}">👁 Показать пароль</button><button class="g s" data-np="${esc(x.login)}">Новый пароль</button><button class="r s" data-d="${esc(x.login)}">удалить</button>`}</div></div>`).join('')+(localStorage.si_ak?'':'<p class="sub">Чтобы видеть пароли, выйдите и войдите заново (администратором).</p>')+`<div class="row"><input id="nn" placeholder="Имя (например: Иванов И.)"></div><div class="row"><input id="nl" placeholder="Логин" autocapitalize="none"><input id="np" placeholder="Пароль"></div><div class="row"><button id="na">Создать пользователя</button></div>`;
  $('#na').onclick=async()=>{try{const nl=$('#nl').value.trim(),np=$('#np').value,nn=$('#nn').value.trim()||nl;if(!nl||np.length<4)throw new Error('Логин и пароль (от 4 символов)');const salt=salt16(),d=await kdf(np,salt),pwenc=await mkPw(np);
    await upd('data/users.json',u=>{if(u.users.some(x=>x.login===nl))throw new Error('Логин занят');u.users.push({login:nl,name:nn,salt,hash:d.h,pw:pwenc});return u},'user '+nl);await hist([{action:'user',sheet:'',text:'Создан пользователь '+nn+' ('+nl+')'}]);drawPeople()}catch(e){alert(e.message)}};
  document.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>showPass(b.dataset.v,U));
  document.querySelectorAll('[data-np]').forEach(b=>b.onclick=()=>setPass(b.dataset.np));
  document.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{const lg=b.dataset.r,cur=U.users.find(x=>x.login===lg),n=(prompt('Имя для «'+lg+'»',cur.name||lg)||'').trim();if(!n)return;
    try{await upd('data/users.json',u=>{u.users.find(x=>x.login===lg).name=n;return u},'user name');await hist([{action:'user',sheet:'',text:'Имя пользователя '+lg+' → '+n}]);if(lg===S.me.login){S.me.name=n;localStorage.si_s=JSON.stringify(S.me)}drawPeople()}catch(e){alert(e.message)}});
  document.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{if(!confirm('Удалить '+b.dataset.d+'?'))return;try{await upd('data/users.json',u=>({users:u.users.filter(x=>x.login!==b.dataset.d)}),'user del');await hist([{action:'user',sheet:'',text:'Удалён пользователь '+b.dataset.d}]);drawPeople()}catch(e){alert(e.message)}})}
const u8=s=>{const p='='.repeat((4-s.length%4)%4);return unb64((s+p).replace(/-/g,'+').replace(/_/g,'/'))};
async function askNotify(){try{if(!('Notification' in window)||!('PushManager' in window)||!('serviceWorker' in navigator))return alert('Этот браузер не поддерживает push. На iPhone: откройте сайт в Safari → «Поделиться» → «На экран Домой», запустите приложение с иконки и нажмите 🔔 снова (нужен iOS 16.4 и новее). На Android используйте Chrome.');if(await Notification.requestPermission()!=='granted')return alert('Уведомления запрещены в настройках браузера');
  const cfg=(await rd('data/config.json')).json,reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(cfg.vapid)});
  await upd('data/subs.json',s=>{s=s||{subs:[]};s.subs=s.subs.filter(x=>x.endpoint!==sub.endpoint);s.subs.push({...sub.toJSON(),login:S.me.login});return s},'push sub');alert('Push-уведомления включены для этого устройства')}catch(e){alert(e.message)}}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
try{const ss=JSON.parse(localStorage.si_s||'null');if(ss){if(ss.gh){localStorage.si_g=ss.gh;delete ss.gh;localStorage.si_s=JSON.stringify(ss)}if(localStorage.si_g){S.gh=localStorage.si_g;S.me={login:ss.login,name:ss.name||ss.login,admin:ss.admin}}}}catch{}
S.me?start():login();
