'use strict';
{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),num=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const rid=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>'abcdefghijkmnpqrstuvwxyz23456789'[b%32]).join('');
const LS={get(k){try{return JSON.parse(localStorage.getItem('jg:'+k))}catch{return null}},set(k,v){try{localStorage.setItem('jg:'+k,JSON.stringify(v));return true}catch{return false}},del(k){try{localStorage.removeItem('jg:'+k)}catch{}}};
const COL=[['#c2185b','분홍'],['#1565c0','파랑'],['#2e7d32','초록'],['#c2390b','주황'],['#6a1b9a','보라'],['#00707d','청록'],['#6d4c41','갈색'],['#b71c1c','빨강'],['#37474f','회색'],['#827717','올리브'],['#283593','남색'],['#ad5c00','황토']];
const SB='스폿·부자재',KN=['원자재',SB,'블랭크','프레스품','프로품','완제품','부적합품'];
const LOT=/[A-Z]?\d{8}[A-Z0-9]{3}\d{6}/,now=()=>Date.now();

// ================= 접속 정보: 주소 # 뒤에 들어 있음 (데이터베이스 주소와 방 열쇠)
let conn=null;
function readHash(){const h=location.hash.slice(1);if(h==='demo'||window.DEMO)return{demo:1,room:'demo'};if(h){try{const [d,r,j]=atob(h.replace(/-/g,'+').replace(/_/g,'/')).split('|');if(/^https:\/\/[\w.-]+\.(firebasedatabase\.app|firebaseio\.com)$/.test(d)||/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(d))return{db:d,room:r,...(j?{j}:{})}}catch{}}return LS.get('conn')}
// 콘솔 주소나 데이터베이스 이름만 넣어도 지역별 주소를 차례로 찾아봄
function dbs(v){v=v.trim();const u=/^(https:\/\/[\w.-]+\.(?:firebasedatabase\.app|firebaseio\.com)|http:\/\/localhost:\d+)/.exec(v);if(u)return[u[1]];const n=(/\/database\/([\w-]+)/.exec(v)||/^([\w-]{4,})$/.exec(v)||[])[1];return n?[`https://${n}.asia-southeast1.firebasedatabase.app`,`https://${n}.firebaseio.com`,`https://${n}.europe-west1.firebasedatabase.app`]:[]}
const mkHash=c=>btoa(c.db+'|'+c.room+(c.j&&c.j!==c.room?'|'+c.j:'')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const linkOf=c=>location.origin+location.pathname+'#'+mkHash(c);

// ================= 서버: 파이어베이스 실시간 데이터베이스 (REST)
let pq=LS.get('pq')||[],S={},live=false,out=[],stream=null,sentAt=0,cur=null,stock=null,cfg={};
const url=p=>`${conn.db}/r/${conn.room}${p?'/'+p:''}.json`;
function setAt(o,path,v){const k=path.split('/').filter(Boolean),l=k.pop();if(l===undefined)return v||{};let x=o;for(const y of k){if(typeof x[y]!=='object'||!x[y]){if(v===null)return o;x[y]={}}x=x[y]}if(v===null||v===undefined)delete x[l];else x[l]=v;return o}
async function rq0(p,opt,q=''){const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);try{const r=await fetch(url(p)+q,{...opt,signal:c.signal,cache:'no-store'});if(!r.ok)throw Object.assign(Error('http '+r.status),{status:r.status});return await r.json()}finally{clearTimeout(t)}}
async function rq(p,opt,q=''){const go=async f=>{const t=await token(f);return rq0(p,opt,t?q+(q?'&':'?')+'auth='+t:q)};
  await pubReady();try{return await go()}catch(e){if(e.status!==401&&e.status!==403)throw e;if(!pub&&!await getPub())throw e;try{return await go(1)}catch(e2){if(e2.status===401||e2.status===403)e2.deny=1;throw e2}}}

// ================= 출입: 기기마다 보이지 않는 출입증을 받아 씀. 조사자는 이름만 누르면 됨
// pub = 서버에 출입 관리가 켜져 있으면 {k:열쇠 번호, a:관리자 계정}. 없으면 예전 방식 그대로 동작
let pub=null,pubP=null,dev=null,adm=null;
const GI=x=>{const L=/^http:\/\/(localhost|127\.0\.0\.1):/.test(conn.db)&&pub.e;return(L?pub.e+'/':'https://')+x+'?key='+encodeURIComponent(pub.k)};
async function gpost(x,b){const f=x[0]==='s',c=new AbortController(),t=setTimeout(()=>c.abort(),20000);try{const r=await fetch(GI(x),{method:'POST',headers:{'Content-Type':f?'application/x-www-form-urlencoded':'application/json'},body:f?new URLSearchParams(b).toString():JSON.stringify(b),signal:c.signal,cache:'no-store'}),j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error('auth'),{auth:String(j.error?.message||j.error||r.status),code:r.status});return j}finally{clearTimeout(t)}}
async function getPub(){const v=await rq0('pub').catch(e=>{if(e.status===401||e.status===403)return null;throw e});pub=v&&typeof v.k==='string'?v:null;pub?LS.set('pub',{room:conn.room,...pub}):LS.del('pub');return pub}
// 마지막으로 알던 방식을 먼저 쓰고, 처음이면 서버에 물어봄
const pubReady=()=>{if(pub||conn.demo)return;return pubP??=(async()=>{const o=LS.get('pub');if(o?.room===conn.room){pub=o;getPub().catch(()=>{});return}await getPub()})().catch(e=>{pubP=null;throw e})};
const pass=j=>({t:j.idToken||j.id_token,r:j.refreshToken||j.refresh_token,id:j.localId||j.user_id,x:now()+(+(j.expiresIn||j.expires_in)||3600)*1000});
const renew=r=>gpost('securetoken.googleapis.com/v1/token',{grant_type:'refresh_token',refresh_token:r}).then(pass),no401=e=>{if(e.status!==401&&e.status!==403)throw e};
async function token(force){if(!pub||conn.demo)return'';const s=adm||dev;if(s?.t&&!force&&s.x-now()>120000)return s.t;
  return(token.p??=(async()=>{if(adm)return(adm=await renew(adm.r)).t;let d=dev||LS.get('dev');if(d&&d.room!==conn.room)d=null;
    if(d?.r)try{d=await renew(d.r)}catch(e){if(!e.auth||e.code>=500||e.code===429)throw e;d=null}
    d??=pass(await gpost('identitytoolkit.googleapis.com/v1/accounts:signUp',{returnSecureToken:true}));dev={...d,room:conn.room};LS.set('dev',{room:conn.room,r:d.r,id:d.id});await seat();return dev.t})().finally(()=>token.p=null))}
// 기기마다 이름 하나가 서버에 등록됨. 이름을 누르면 바로 등록되고, 내보낸 기기는 새 QR이 있어야 다시 들어옴
let wait=false,ask=null,names=null,wt;const my=(p,o)=>rq0(p,o,'?auth='+dev.t),code=()=>conn.j||conn.room;
const join=u=>my('mem/'+dev.id,{method:'PUT',body:JSON.stringify({u,j:code(),t:now()})}).then(()=>{LS.del('xj');return true},e=>{no401(e);LS.set('xj',code());return false});
async function seat(){const m=await my('mem/'+dev.id),old=LS.get('me');let u=m?.u;if(!u&&!m?.x&&old&&LS.get('xj')!==code()&&await join(old))u=old;
  if(u){if(old!==u||!me){LS.set('me',u);setMe()}ask=null;if(wait){wait=false;clearTimeout(wt);setTimeout(()=>{watch();draw(1)})}return}
  if(m?.x&&!LS.get('xj'))LS.set('xj',code());ask=LS.get('xj')===code()?{x:1}:null;if(!adm)shut()}
// 이름을 고르기 전이거나 내보낸 기기: 재고를 휴대폰에서 지움. 아직 못 보낸 결과는 그대로 둠
function shut(){if(!wait){wait=true;stream?.close();stream=null;ln++;live=false;cur=null;stock=null;me=null;S={};items=[];byId={};lots={};page='';kind=open=null;if(!$('sc').hidden)stopCam();LS.del('base');LS.del('S');LS.del('me')}if(!page)draw();clearTimeout(wt);wt=setTimeout(waiting,names?document.hidden?15000:5000:0)}
async function waiting(){if(!wait||adm)return;try{if(!await getPub()){wait=false;setMe();watch();draw(1);return}if(!dev||dev.x-now()<120000)await token(1);names=await my('cfg/users')||[];await seat()}catch{names??=null}if(wait){if(!page)draw();clearTimeout(wt);wt=setTimeout(waiting,document.hidden?15000:5000)}}
async function pickMe(u){for(let i=0;out.length&&!wait&&i<20;i++)await new Promise(r=>setTimeout(r,150));if(out.length&&!wait)return toast('아직 보내는 중인 것이 있습니다. "저장됨"이 나오면 다시 누르세요','bad');
  try{await token();if(!await join(u)){ask={x:1};shut();return draw(1)}LS.set('me',u);await seat();setMe();draw(1);const n=(names||team()).find(x=>x[0]===u)?.[1];toast(`${n||u} 님으로 시작합니다. 아니면 오른쪽 위 이름을 누르세요`,'ok');if(cur)hello()}catch{toast('인터넷 연결을 확인해 주세요','bad')}}
const waitHtml=()=>ask?.x?'<h1>새 QR이 필요합니다</h1><p>이 주소는 바뀌었습니다. 관리자에게 새 QR을 받아 휴대폰 카메라로 찍어 주세요.</p>':`<h1>이름을 누르세요</h1>${names?.length?`<div class="tm">${names.map(([id,n],i)=>`<button data-u="${esc(id)}" style="--c:${COL[i%COL.length][0]}">${esc(n)}<small>${esc(id)}</small></button>`).join('')}</div><p class="mut">조사자마다 색이 다릅니다. 누가 조사했는지 색으로 표시됩니다.</p>`:'<p>불러오는 중입니다. 인터넷 연결을 확인하세요.</p>'}`;
const getp=p=>conn.demo?Promise.resolve(p.split('/').reduce((a,k)=>a?.[k],LS.get('demo')||{})??null):rq(p);
async function patch(o){if(conn.demo){const d=LS.get('demo')||{};for(const k in o)setAt(d,k,o[k]);LS.set('demo',d);return}await rq('',{method:'PATCH',body:JSON.stringify(o)})}
// 화면에 먼저 반영하고, 보낼 것은 휴대폰에 쌓아 두었다가 차례로 보냄
function send(o,log,any){
  if(RO()&&!any)return;
  const u={},b=`s/${cur.sid}/`;for(const k in o){u[b+k]=o[k];setAt(S,k,o[k])}
  if(log)u[`h/${cur.sid}/${now()}${rid(4)}`]={u:me.id,t:now(),...log};
  out.push(u);LS.set('out',{room:conn.room,out});flush();draw();
}
let busy=false,rt,bad=[];
async function flush(){
  if(busy||!conn||wait)return;busy=true;clearTimeout(rt);
  try{while(out.length){await patch(out[0]);out.shift();LS.set('out',{room:conn.room,out});net()}}
  catch(e){if(e.status===400||e.deny&&pub&&!wait){if(e.deny){bad.push(out[0]);LS.set('bad',{room:conn.room,bad});setTimeout(listen)}out.shift();LS.set('out',{room:conn.room,out})}rt=setTimeout(flush,4000);live=e.status?live:false}
  busy=false;net();
}
function listen(){
  stream?.close();stream=null;if(!cur)return;if(conn.demo){getp('s/'+cur.sid).then(x=>{S=x||{};live=true;draw()});return}
  const no=++ln,sid=cur.sid;Promise.resolve(pubReady()).then(()=>token(lf)).then(t=>{lf=0;if(no===ln&&cur?.sid===sid)open1(t)},()=>{live=false;net();setTimeout(()=>no===ln&&listen(),4000)})}
let ln=0,lf=0;
function open1(t){
  const es=stream=new EventSource(url('s/'+cur.sid)+(t?'?auth='+t:''));
  const on=(e,merge)=>{const {path,data}=JSON.parse(e.data);live=true;if(merge)for(const k in data)S=setAt(S,path+'/'+k,data[k]);else S=setAt(S,path,data);
    for(const u of out)for(const k in u){const b=`s/${cur.sid}/`;if(k.startsWith(b))setAt(S,k.slice(b.length),u[k])}LS.set('S',{sid:cur.sid,S});later();if(path==='/'&&page==='admin')bkUI()};
  es.addEventListener('put',e=>on(e));es.addEventListener('patch',e=>on(e,1));es.onopen=()=>{live=true;net();flush()};const again=()=>{if(stream!==es)return;es.close();live=false;lf=1;net();setTimeout(()=>stream===es&&listen(),300)};es.addEventListener('auth_revoked',again);es.addEventListener('cancel',again);es.onerror=()=>{live=false;net();if(es.readyState===2){lf=1;setTimeout(()=>stream===es&&listen(),4000)}};
}
// 서버가 거절했던 것(마감 뒤에 도착한 결과 등)을 다시 보내 봄
function unbad(){if(bad.length){out=[...bad,...out];bad=[];LS.set('out',{room:conn.room,out});LS.del('bad');flush()}}
let ct;async function watch(){ // 새 조사가 시작됐는지 확인
  clearTimeout(ct);if(wait&&!adm)return;try{const c=await getp('cur');if(!live&&c&&cur?.sid===c.sid&&!stream)listen();if(c&&(c.sid!==cur?.sid||(c.rev||0)!==(cur.rev||0)))await load(c);else if(c&&cur){if(!!c.end!==!!cur.end){cur=c;if(!c.end)unbad();draw()}const g=await getp('cfg');if(g&&JSON.stringify([g.users,g.dong])!==JSON.stringify([cfg.users,cfg.dong])){cfg.users=g.users;cfg.dong=g.dong;setMe();LS.set('base',{room:conn.room,cur,cfg,stock});draw(1)}}else if(!c&&!cur)draw()}catch{}ct=setTimeout(watch,cur?25000:6000)}
async function load(c){const [s,g]=await Promise.all([getp('stock/'+c.sid),getp('cfg')]);if(!s)return;cur=c;cfg=g||{};stock=JSON.parse(s);S={};open=null;kind=null;setMe();build(stock);LS.set('base',{room:conn.room,cur,cfg,stock});if(me)hello();listen();draw()}
addEventListener('online',()=>{listen();flush()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&conn){if(!conn.demo&&cur)listen();flush();watch();if(me&&cur)hello()}});
function net(){const n=$('net');n.className=(live||!cur)&&!bad.length?'':'off';const N=out.length+(pq?.length||0);n.textContent=!cur?'':bad.length&&!out.length?`저장 안 됨 ${bad.length}건`:N?(live?'보내는 중':`인터넷 끊김. ${N}건은 휴대폰에 저장됨`):live?(conn.demo?'연습용':'저장됨'):'인터넷 연결 중'}

// ================= 사람
// 명단(cfg.users = [[아이디,이름],...])에 있는 사람만 들어올 수 있음. 색은 명단 순서로 정해져 겹치지 않음
const team=()=>cfg.users||[],mem=id=>{const i=team().findIndex(x=>x[0]===id);return i<0?null:{id,n:team()[i][1],c:i%COL.length}};
let me=null;const setMe=()=>{me=mem(LS.get('me'))};
const RO=()=>!!cur?.end;
const U=()=>S.u||{},user=id=>mem(id)||U()[id]||null,color=u=>COL[(u?.c??8)%COL.length][0];
const who=id=>{const u=user(id);return u?`<span class="who" style="background:${color(u)}">${esc(u.n)}</span>`:''};
function hello(){if(!me||!cur||RO())return;send({[`u/${me.id}`]:{n:me.n,c:me.c,t:now(),i:open||''}})}
setInterval(()=>{if(me&&cur&&!document.hidden&&U()[me.id])hello();if(pub&&cur&&!document.hidden&&(adm||dev)?.x-now()<300000)token(1).then(()=>listen(),()=>{})},60000);

// ================= 재고 목록. 행=[품번,품명,LOT,수량,공정,창고,입고일,투입설비]
let items=[],byId={},lots={};
const pre=l=>(/^[A-Z]?(\d{8})/.exec(l)||[])[1];
function build(rows){
  const mst=cfg.mst||{},fw=new Set(rows.filter(r=>/완제품/.test(r[5])).map(r=>r[0]));
  const MS={};for(const [p,v] of mst.list||[])MS[p]=v;
  const kd=(p,nm,pr,wh)=>{if(/부적합/.test(wh))return'부적합품';if(/ COI?L?$/.test(p))return'원자재';if(pr==='블랭크')return'블랭크';if(!pr)return SB;
    const semi=/ PJ(-|$)/.test(p)?SB:pr==='PRO'?'프로품':'프레스품';if(MS[p]!==undefined)return MS[p]?'완제품':semi;if(/ PJ(-|$)/.test(p))return semi;return pr==='용접'||fw.has(p)?'완제품':semi};
  items=[];byId={};lots={};
  for(const r of rows){const [p,nm,l,q,pr,wh,dt,mc]=r,k=kd(p,nm,pr,wh);
    const id=(pre(l)||'p'+[...p].map(c=>/[A-Za-z0-9]/.test(c)?c:'_'+c.charCodeAt().toString(36)).join(''))+(k==='부적합품'?'Q':'');
    let it=byId[id];if(!it){it=byId[id]={id,p,nm,k,g:{},run:[],lots:[]};items.push(it)}
    const o={l,q,wh,dt,mc,it};lots[l]=o;it.lots.push(o);
    if(mc)it.run.push(o);else{const g=it.g[q]??={k:id+'_'+String(q).replace('.','-'),q,lots:[]};o.g=g;g.lots.push(o)}}
  items.sort((a,b)=>a.p.localeCompare(b.p,'ko'));for(const i of items){i.gs=Object.values(i.g).sort((a,b)=>b.lots.length-a.lots.length||b.q-a.q)}
  autoDong();
}
const unit=it=>it.k==='원자재'?'코일':'빠레트/박스';
const ut=unit,ea=it=>it.k==='원자재'?'kg':'개';
// ================= 상태. S.c[수량묶음][사람]={n,t}  S.l[LOT]={u,t,i,q}  S.x[id]={i,u,t} 못 읽는 태그  S.m[품목][id]={u,t,w}
const seen=l=>!!S.l?.[l],cnt=g=>{const c=S.c?.[g.k];return c?Object.values(c).reduce((a,x)=>a+(x.n||0),0):null},cby=g=>Object.keys(S.c?.[g.k]||{});
let EX={},XR={};
function calc(){EX={};XR={};for(const l in S.l||{})if(!lots[l])(EX[S.l[l].i]??=[]).push(l);for(const k in S.x||{})(XR[S.x[k].i]??=[]).push(k);for(const i of items)i.st=stat(i)}
// 모자란 묶음: 있는 것을 다 찍거나, 없는 LOT을 골라내면 끝. 많은 묶음: 전산 없는(더 있는) 박스만 찾아내면 끝.
function gst(g){const n=g.lots.length,ok=g.lots.filter(o=>seen(o.l)).length,c0=cnt(g),c=c0!==null&&c0<ok?ok:c0, // 없다고 했다가 나중에 찾아 찍으면 수량도 늘어남
  z=g.lots.filter(o=>S.z?.[o.l]&&!seen(o.l)).length,s=ok===n&&(c===null||c<=n)||c===n?'ok':c===null?(ok?'part':'todo'):'no';return{n,c,ok,z,s,over:s==='no'&&c>n?c-n:0,pick:s==='no'&&c<n&&z===n-c}}
// 투입중 LOT: '' 아직, y 있고 수량 맞음, q 수량 다름, n 없음, b 바코드만 확인(수량 확인 전)
const rst=o=>{const m=S.l?.[o.l];return m?(m.q!=null&&m.q!==o.q?'q':m.q!=null||m.v?'y':'b'):S.z?.[o.l]?'n':''},rok=o=>/[yqn]/.test(rst(o));
function stat(it){const G=it.gs.map(gst),ex=(EX[it.id]||[]).length+(XR[it.id]||[]).length,no=G.filter(x=>x.s==='no'),sh=no.filter(x=>x.c<x.n&&!x.pick),need=sh.reduce((a,x)=>a+x.c,0)+no.reduce((a,x)=>a+x.over,0),got=Math.min(need,sh.reduce((a,x)=>a+Math.min(x.ok,x.c),0)+ex);
  const rl=it.run.filter(o=>!rok(o)).length,rb=it.run.some(o=>/[qn]/.test(rst(o)));let s=!G.length?(ex?'done':rl===it.run.length?'todo':'ok'):G.every(x=>x.s==='todo')&&!ex?'todo':got<need?'scan':G.some(x=>x.s==='todo'||x.s==='part')?'part':no.length||ex?'done':'ok';
  if(it.run.length){if(s==='todo'&&it.run.some(rst))s='part';else if(/ok|done/.test(s)){if(rl)s='part';else if(rb)s='done'}}
  const by=new Set();it.gs.forEach(g=>cby(g).forEach(u=>by.add(u)));it.lots.forEach(o=>seen(o.l)?by.add(S.l[o.l].u):S.z?.[o.l]&&by.add(S.z[o.l].u));
  return{s,G,ex,need,got,rl,by:[...by]}}
// 실물에 없다고 확정된 LOT
const gone=(it,g)=>{const x=gst(g);return x.s!=='no'||x.c>=x.n?[]:x.pick?g.lots.filter(o=>S.z?.[o.l]&&!seen(o.l)):it.st.got>=it.st.need?g.lots.filter(o=>!seen(o.l)):[]};
const FIN=s=>s==='ok'||s==='done',SL={todo:'미조사',ok:'수량 일치',part:'조사 중',scan:'차이 확인 필요',done:'차이 확인 완료'};
const online=id=>Object.entries(U()).filter(([k,u])=>k!==me?.id&&u.i===id&&now()-u.t<180000).map(([k])=>k);

// ================= 화면
let kind=null,open=null,page='',flt='',dr;const later=()=>{clearTimeout(dr);dr=setTimeout(draw,120)};
function draw(f){
  if(!$('sc').hidden&&!f){net();return calc()}
  net();const M=$('m'),keepY=scrollY,ae=document.activeElement;
  $('me').innerHTML=me&&cur?`<button class="me" data-out style="background:${color(user(me.id)||me)}">${esc(me.n)}</button>`:'';
  $('bk').hidden=!(page||open||kind);$('hp').hidden=page==='help';$('cam').hidden=!cur||!me||!!page||RO();
  if(!f&&ae&&M.contains(ae)&&/INPUT|TEXTAREA/.test(ae.tagName)&&ae.value&&ae.id!=='q')return; // 쓰고 있는 글자를 지우지 않음
  if(page==='help')return void(M.innerHTML=help());
  if(page==='fb'&&me&&cur){if(f||!M.querySelector('#fbf'))fbDraw();return}
  if(!conn||page==='admin'){if(f||!M.querySelector('[data-ad]'))admin();else dashUI();return} // 파일을 고르는 중에 화면이 바뀌지 않게
  if(wait&&!adm&&!page){const h=waitHtml()+(out.length?`<p><b>아직 못 보낸 결과 ${out.length}건이 이 휴대폰에 있습니다.</b> 같은 이름으로 들어오면 보냅니다.</p>`:'')+'<p style="margin-top:28px"><button data-p="admin">관리자</button></p>';if(M.dataset.w!==h||!M.querySelector('[data-w]')){M.innerHTML='<div data-w>'+h+'</div>';M.dataset.w=h}return}
  if(!cur)return void(M.innerHTML=`<h1>아직 시작 전입니다</h1><p>담당자가 재고 파일을 올리면 자동으로 시작됩니다. 이 화면을 켜 두세요.</p><p><button data-p="admin">관리자</button></p>`);
  if(!me)return M.querySelector('.tm')&&!f?0:void(M.innerHTML=`<h1>이름을 누르세요</h1>${team().length?`<div class="tm">${team().map(([id,n])=>`<button data-u="${esc(id)}" style="--c:${color(mem(id))}">${esc(n)}<small>${esc(id)}</small></button>`).join('')}</div><p class="mut">조사자마다 색이 다릅니다. 누가 조사했는지 색으로 표시됩니다.</p>`:'<p class="tm">조사자 명단이 없습니다. 담당자에게 알려 주세요.</p>'}<p style="margin-top:28px"><button data-p="admin">관리자</button></p>`);
  calc();const it=byId[open];
  if(it)M.innerHTML=item(it);else if(kind){if(ae?.id==='q'&&ae.dataset.kd===kind){$('ls').innerHTML=list();return}M.innerHTML=`<h1>${kind==='!'?'차이 확인할 품목':kind==='%'?'스캔 중인 품목':kind==='^'?'조사 후 변동 품목':kind==='@'?'투입중':kind[0]==='@'?`투입중 ${esc(dn(kind.slice(1)))}`:kind}</h1>${kind[0]==='@'?`<p>${kind[1]?'확인할 설비를 누르세요.':'설비가 있는 동을 고르세요.'}</p>`:''}<input class="big" id="q" data-kd="${esc(kind)}" type="search" autocomplete="off" placeholder="품번 숫자로 찾기" value="${esc(flt)}"><div id="ls">${list()}</div>`}
  else M.innerHTML=home();
  scrollTo(0,keepY);
}
function home(){
  const on=Object.entries(U()).filter(([,u])=>now()-u.t<180000).map(([k])=>k),all=items.filter(i=>FIN(i.st.s)).length,bad=items.filter(i=>i.st.s==='scan').length,rn=items.reduce((a,i)=>a+i.run.length,0),rl=items.reduce((a,i)=>a+i.st.rl,0),pt=items.filter(sw).length,mv=items.filter(moved).length;
  return`<div id="pp">현재 접속자 ${on.map(who).join('')||'나 혼자'}</div>${cur.end?'<div class="box wa"><b>재고조사가 끝났습니다.</b><br>더 이상 수정할 수 없습니다.</div>'+(fbDone()?'<div class="box ok"><b>의견 고맙습니다.</b></div>':'<button class="p full" data-p="fb">써 보니 어땠나요?</button>'):''}<h1>조사할 구분을 고르세요</h1><div class="sum"><p><span>${items.length}개 품목 중 <b>${all}개 완료</b></span><em>${pct(all,items.length)}%</em></p><div class="bar"><i style="width:${all/items.length*100}%"></i></div></div>
${bad?`<button class="r full" data-k="!">차이 확인할 품목 ${bad}개</button>`:''}<div class="kinds">${KN.map(k=>{const a=items.filter(i=>i.k===k),d=a.filter(i=>FIN(i.st.s)).length;return a.length?`<button data-k="${k}" class="${d===a.length?'fin':''}">${ic(k)}<span>${k}<small>${d===a.length?'완료':`${a.length-d}개 남음`}</small></span>${d&&d<a.length?`<span class="bar"><i style="width:${d/a.length*100}%"></i></span>`:''}</button>`:''}).join('')}${rn?`<button class="rn" data-k="@">${ic('@')}<span>투입중 ${rn}개<small>${rl?`${rl}개 남음`:'확인 완료'}</small></span></button>`:''}</div>${mv?`<button class="r full" style="margin-top:14px" data-k="^">조사 후 변동 품목 ${mv}개</button>`:''}${pt?`<button class="full rn" data-k="%">스캔 중인 품목 ${pt}개<small>안 찍은 LOT 확인하기</small></button>`:''}<p style="margin-top:28px" class="ft"><button data-p="fb">의견 남기기</button> <button data-p="admin">관리자</button></p>`;
}
// 구분 그림
const IC={'원자재':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2"/>','스폿·부자재':'<path d="M7.5 4h9L21 12l-4.500 8h-9L3 12z"/><circle cx="12" cy="12" r="3.500"/>','블랭크':'<path d="M12 3 21 8l-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>','프레스품':'<path d="M4 3h16v5H4zM12 8v5M8 13h8M3 21h18M5 21v-4h4l1.500 2h3L15 17h4v4"/>','프로품':'<path d="M12 2v6M9.500 8h5M12 22v-6M9.500 16h5M3 12h18M6 8.500 7.500 10M18 8.500 16.500 10"/>','완제품':'<path d="M12 3 20 7.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>','부적합품':'<path d="M12 3.500 22 20.500H2zM12 10v5M12 17.600v.4"/>','@':'<path d="M3 21V10l6 4v-4l6 4V4h6v17zM7 17.500h2M12 17.500h2M17 17.500h1.500"/>'};
const ic=k=>IC[k]?`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`:'';
const mcs=i=>{const m={};i.run.forEach(o=>m[o.mc]=(m[o.mc]||0)+1);return Object.entries(m).map(([k,n])=>`${esc(k)} ${n}개`).join(', ')};
const runRow=(o,t)=>{const a=rst(o),m=S.l?.[o.l]||S.z?.[o.l],e=ea(o.it),dis=RO()?' disabled':'';
  return`<li class="rr ${a}"><i>${t?`<b>${esc(t)}</b><br>전산 ${num(o.q)}${e} · ${esc(o.l)}`:`<b>전산 ${num(o.q)}${e}</b><br>${esc(o.l)}`}</i><div class="rs">${/[yqn]/.test(a)?`<span class="st">${a==='y'?'실물 있음, 수량 일치':a==='n'?'실물 없음':`실물 ${num(S.l[o.l].q)}${e}`}</span> ${who(m.u)}<button data-rx="${esc(o.l)}"${dis}>고치기</button>`:`${a==='b'?`<span class="st">바코드 확인됨. 수량도 맞나요?</span> ${who(m.u)}`:''}<div class="three"><button class="g" data-ry="${esc(o.l)}"${dis}>${num(o.q)}${e}<br>맞음</button><button data-rq="${esc(o.l)}"${dis}>수량<br>다름</button><button class="r" data-rn="${esc(o.l)}"${dis}>실물<br>없음</button></div>`}</div></li>`};
const byMc=a=>{const m={};a.forEach(o=>(m[o.mc]??=[]).push(o));return Object.entries(m).sort((a,b)=>a[0].localeCompare(b[0],'ko'))};
// 투입중은 동 → 설비 → LOT 순서로 봄. 동은 관리자가 정한 것이 먼저, 없으면 그 설비 LOT이 가장 많이 있는 전산 창고의 동
const DN={'A동':'NC동','B동':'프레스동'},dn=d=>DN[d]||d; // 화면에 보이는 동 이름. 저장은 A동, B동 그대로
const DG=['A동','B동','C동','D동','E동','A/S동'];let auto={},mo=new Set();
const mcAll=()=>{const m={};for(const i of items)for(const o of i.run)(m[o.mc]??=[]).push(o);return m};
// 전산 창고와 실제 동이 다른 설비 (이름 대신 숫자로 적음)
const FIX={3994102343:'D동',377295986:'E동'},hs=t=>[...t].reduce((h,c)=>Math.imul(h^c.charCodeAt(),16777619)>>>0,2166136261);
// 투입 LOT이 없어도 재고 파일에 한 번이라도 나온 설비(cfg.mcs)는 같이 보여 줌
const mcEv=()=>{const m=mcAll();for(const k of cfg.mcs||[])m[k]??=[];return m};
function autoDong(){auto={};for(const[k,L]of Object.entries(mcAll())){const n={};for(const o of L){const d=/^([A-Z](?:\/S)?동)/.exec(o.wh)?.[1];if(d)n[d]=(n[d]||0)+1}auto[k]=FIX[hs(k)]||Object.entries(n).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]||'동 미정'}
  // 투입 LOT이 없는 설비는 이름 모양이 같은 설비(예: A1, B1 → D1)의 동을 따라감. 갈리면 미정
  const pt=k=>k.replace(/\d+/g,'0').replace(/[A-Z]+/g,'A'),kn=Object.keys(auto);for(const k of cfg.mcs||[])if(!auto[k]){const d=new Set(kn.filter(x=>pt(x)===pt(k)).map(dong));auto[k]=FIX[hs(k)]||(d.size===1?[...d][0]:'동 미정')}}
const dong=k=>(cfg.dong||[]).find(x=>x[0]===k)?.[1]||auto[k]||'동 미정';
const left=L=>L.filter(o=>!rok(o)).length,leftT=L=>(n=>n?`${L.length}개 중 ${n}개 남음`:'확인 완료')(left(L)),byN=(a,b)=>a.localeCompare(b,'ko');
function runs(){
  const n=x=>x.toUpperCase().replace(/[\s-]/g,''),f=n(flt.trim()),dg=kind.slice(1),m=mcEv();
  if(f){const a=Object.keys(m).filter(k=>!dg||dong(k)===dg).sort(byN).map(k=>[k,m[k].filter(o=>n(o.it.p+o.it.nm+k).includes(f))]).filter(x=>x[1].length);
    return a.map(([k,L])=>`<div class="box wa mc"><b>${dg?'':esc(dn(dong(k)))+' '}${esc(k)}</b> <span class="st">${leftT(L)}</span><ul>${L.map(o=>runRow(o,o.it.p)).join('')}</ul></div>`).join('')||'<p>해당하는 LOT이 없습니다.</p>'}
  if(dg)return Object.keys(m).filter(k=>dong(k)===dg).sort((a,b)=>!m[a].length-!m[b].length||byN(a,b)).map(k=>{const on=mo.has(k),L=m[k];return`<div class="mch${L.length?left(L)?'':' fin':' none'}${on?' on':''}"><button data-mo="${esc(k)}" aria-expanded="${on}"><b>${esc(k)}</b><span class="st">${L.length?leftT(L):'투입 없음'}</span></button>${on&&!L.length?'<p>전산에는 이 설비에 투입된 LOT이 없습니다. <b>설비에 소재나 단품이 있으면</b> 태그의 바코드를 찍고 관리자에게 알려 주세요.</p>':on?`<ul>${L.map(o=>runRow(o,o.it.p)).join('')}</ul>`:''}</div>`}).join('')||'<p>이 동에는 투입중인 설비가 없습니다.</p>';
  const g={};for(const k in m)(g[dong(k)]??=[]).push(k);
  const card=d=>{const L=g[d].flatMap(k=>m[k]),r=left(L);return`<button data-k="@${esc(d)}" class="dg${r||!L.length?'':' fin'}"><em>${d==='B동'?'프':esc(dn(d).replace(/동$/,'').replace('동 미정','?'))}</em><span>${esc(dn(d))}<small>설비 ${g[d].length}대</small><small>${r?`${r}개 남음`:L.length?'확인 완료':'투입 없음'}</small></span></button>`};
  const pr=d=>g[d].every(k=>/프레스/.test(k)),D=Object.keys(g).sort((a,b)=>(a==='동 미정')-(b==='동 미정')||byN(a,b)),W=D.filter(d=>!pr(d)),P=D.filter(pr);
  return(W.length?`<h3>용접</h3><div class="kinds">${W.map(card).join('')}</div>`:'')+(P.length?`<h3>프레스</h3><div class="kinds">${P.map(card).join('')}</div>`:'')||'<p>투입중인 LOT이 없습니다.</p>'}
function list(){
  if(kind[0]==='@')return runs();
  const f=flt.trim().toUpperCase().replace(/[\s-]/g,'');let a=kind==='^'?items.filter(moved):kind==='%'?items.filter(sw):kind==='!'?items.filter(i=>i.st.s==='scan'):items.filter(i=>i.k===kind);if(f)a=a.filter(i=>(i.p+i.nm).toUpperCase().replace(/[\s-]/g,'').includes(f));
  const c=i=>{const o=online(i.id),t=i.gs.map(g=>`${num(g.q)}${ea(i)} × ${g.lots.length}`);return`<button class="it ${i.st.s}" data-i="${i.id}"><b><i>${esc(i.p)}</i><span class="st">${SL[i.st.s]}${i.st.s==='scan'?` ${i.st.got}/${i.st.need}`:''}</span></b>${moved(i)?`<span class="mvt">${mvt(i)}</span><br>`:''}<span>${t.slice(0,3).join(', ')}${t.length>3?` 외 ${t.length-3}가지`:''}${i.run.length?`${t.length?', ':''}투입중: ${mcs(i)}`:''}</span><br>${i.st.by.map(who).join(' ')}${o.length?` <span class="st">지금 보는 사람</span> ${o.map(who).join(' ')}`:''}</button>`};
  const L=a.filter(i=>!FIN(i.st.s)),D=a.filter(i=>FIN(i.st.s));return(L.length?`<h3>남은 품목 ${L.length}개</h3>${L.map(c).join('')}`:a.length?'<div class="box ok"><b>이 구분은 조사 완료!</b></div>':'<p>찾는 품목이 없습니다.</p>')+(D.length?`<h3>완료 품목 ${D.length}개</h3>${D.map(c).join('')}`:'')}
function item(it){
  const s=it.st,ro=RO()?' disabled':'',o=online(it.id),memo=Object.entries(S.m?.[it.id]||{}).sort((a,b)=>a[1].t-b[1].t);
  const q=(g,n)=>{const x=s.G[n],u=ut(it,g.q),by=cby(g),one=x.n===1;
    return`<div class="q ${x.s}" data-g="${esc(g.q)}"><b>${num(g.q)}${ea(it)} × <em>${x.n}${u}</em></b>${x.s==='ok'&&x.c===null?'':x.c===null?`<span>${x.ok?`바코드 ${x.ok}개 찍음. `:''}${one?'실물이 있나요?':`실물도 ${x.n}${u} 맞나요?`}</span>`:`<span class="st">${x.s==='ok'?(qd(g).length?`${u} 수 일치`:'일치'):`실물 ${x.c}${u} (${x.c>x.n?`${x.c-x.n}${u} 초과`:`${x.n-x.c}${u} 부족`})`}</span> ${by.map(b=>who(b)+(by.length>1?` ${S.c[g.k][b].n}`:'')).join(' ')}`}
${x.s==='ok'&&x.c===null?`<span class="st">바코드로 확인 완료</span>`:x.c===null?`<div class="two"><button class="g" data-y${ro}>${one?'있음':'맞음'}</button><button class="r" data-n${ro}>${one?'없음':'다름'}</button></div>`:`<div class="two"><button data-n${ro}>고치기</button><button data-z${ro}>다시 조사</button></div>${x.s!=='no'?'':x.c<x.n?`${gone(it,g).map(o=>`<div class="ms">실물 없는 LOT: <b>${esc(o.l)}</b> ${S.z?.[o.l]?who(S.z[o.l].u):''}${ro?'':`<button data-fd="${esc(o.l)}">실물 찾음</button>`}</div>`).join('')}${x.c?`<button class="full pk" data-pk${ro}>${x.pick?'없는 LOT 다시 고르기':'없는 LOT 고르기'}</button>`:''}`:s.got<s.need?`<button class="full pk" data-wr${ro}>초과 LOT 번호 입력</button>`:''}`}${qd(g).map(o=>`<div class="ms">수량 다름: <b>${esc(o.l)}</b> 실물 ${num(S.l[o.l].q)}${ea(it)} ${who(S.l[o.l].u)}${ro?'':`<button data-un="${esc(o.l)}">취소</button>`}</div>`).join('')}</div>`};
  const L=o=>{const m=S.l?.[o.l];return`<li class="${m?'y':''}"><i>${m?'✓ ':''}${esc(o.l)}<br><span class="mut">${m?.q!=null&&m.q!==o.q?`${num(o.q)} → 실물 ${num(m.q)}${ea(it)}`:num(o.q)+ea(it)}</span></i>${m?who(m.u):''}${ro?'':`<button data-qty="${esc(o.l)}">수량 다름</button>${m?`<button data-un="${esc(o.l)}">취소</button>`:''}`}</li>`};
  const xs=[...(EX[it.id]||[]).map(l=>`<li class="x"><i>${esc(l)}</i>${who(S.l[l].u)}${ro?'':`<button data-un="${esc(l)}">취소</button>`}</li>`),...(XR[it.id]||[]).map(k=>`<li class="x"><i>바코드 훼손</i>${who(S.x[k].u)}${S.x[k].p?`<button data-pv="${k}">사진 보기</button>`:''}${ro?'':`<button data-ux="${k}">취소</button>`}</li>`)];
  return`${o.length?`<div class="box wa">${o.map(who).join(' ')} 님도 이 품목을 조사하고 있습니다.</div>`:''}<h2>${esc(it.p)}</h2><p class="mut">${esc(it.nm)}</p>
${moved(it)?`<div class="box bad"><b>재조사가 필요합니다</b><br>${mvt(it)}. 변동된 칸만 다시 조사하세요.</div>`:''}${s.s==='scan'?`<div class="box bad"><b>차이 나는 LOT을 찾아 주세요.</b><br>${s.G.some(x=>x.s==='no'&&x.c<x.n&&!x.pick)?'<b>부족한 칸:</b> 있는 박스를 모두 찍거나, 없는 LOT을 고르세요.<br>':''}${s.G.some(x=>x.over)?'<b>초과한 칸:</b> <b>관리자를 부르세요.</b> 바코드가 없으면 발행해서 붙이고, 빨간색이 나올 때까지 찍으세요.<br>':''}${s.need}개 중 ${s.got}개 확인했습니다.<div class="bar" style="margin:10px 0"><i style="width:${s.need?s.got/s.need*100:0}%"></i></div></div>`:s.s==='done'?`<div class="box ok"><b>차이 확인이 끝났습니다.</b><br>차이 내용을 저장했습니다.</div>`:s.s==='ok'?`<div class="box ok">${it.gs.some(g=>qd(g).length)?'<b>조사 완료!</b><br>수량이 다른 LOT을 저장했습니다.':'<b>수량 일치. 조사 완료!</b>'}</div>`:''}
<div class="gs">${it.gs.map(q).join('')}</div>${it.gs.length>1&&s.s==='todo'&&!ro?`<button class="g full" data-all>전부 맞음</button>`:''}
${it.gs.length?`${sw(it)&&!ro?`<button class="full pk" data-sw>스캔 완료. 나머지는 실물 없음</button>`:''}<details${dopen?' open':''}><summary>LOT 번호 보기 (${it.gs.reduce((a,g)=>a+g.lots.length,0)}개)</summary><ul>${it.gs.flatMap(g=>g.lots).map(L).join('')}</ul></details>`:''}
${it.run.length?`<div class="box wa"><b>투입중 ${it.run.length}개</b> <span class="st">${s.rl?`${s.rl}개 남음`:'확인 완료'}</span><br>설비에 투입된 LOT입니다. 위 수량에는 넣지 말고, <b class="n">해당 설비에 가서</b> 실물과 수량을 확인하세요.<div class="mg">${byMc(it.run).map(([k,L])=>`<section><h4><i>${esc(k)}</i><span>${(n=>n?`${L.length}개 중 ${n}개 남음`:'확인 완료')(L.filter(o=>!rok(o)).length)}</span></h4><ul>${L.map(o=>runRow(o)).join('')}</ul></section>`).join('')}</div></div>`:''}
${xs.length?`<h3>전산에 없는 LOT</h3><ul>${xs.join('')}</ul>`:''}
<h3>메모</h3><ul>${memo.map(([k,m])=>`<li><i>${esc(m.w)}</i>${who(m.u)}${ro||m.u!==me.id?'':`<button data-dm="${k}">지우기</button>`}</li>`).join('')}</ul>${ro?'':'<button data-mm>메모 쓰기</button>'}
<p></p><button class="p full" data-next>${FIN(s.s)?'다음 품목':'목록으로'}</button>`;
}
let dopen=false;document.addEventListener('toggle',e=>{if(e.target.tagName==='DETAILS')dopen=e.target.open},true);
// 의견: 이름 없이 저장. 같은 기기에서 다시 내면 고쳐짐
const FE=['쉬웠어요','보통이에요','어려웠어요'],FB=['바코드가 잘 인식 안 됨','글씨가 작아요','무엇을 눌러야 할지 모르겠어요','품번 찾기가 어려워요','느리거나 끊겨요','설명서가 어려워요'];
let fb=null;const fbId=()=>{const o=LS.get('fb');if(o?.sid===cur.sid)return o.id;const id=rid(10);LS.set('fb',{sid:cur.sid,id});return id},fbDone=()=>{const o=LS.get('fb');return o?.sid===cur.sid&&S.f?.[o.id]};
function fbDraw(){const old=fbDone();fb??=old?{e:old.e,b:[...(old.b||[])],w:old.w||''}:{e:null,b:[],w:''};const w=$('fw')?$('fw').value:fb.w;fb.w=w;
  $('m').innerHTML=`<div id="fbf"><h1>써 보니 어땠나요?</h1><p>이름은 저장되지 않습니다. 편하게 눌러 주세요.</p><div class="fe">${FE.map((t,i)=>`<button data-fe="${i}" aria-pressed="${fb.e===i}" class="${fb.e===i?'on':''}">${t}</button>`).join('')}</div>
<h3>불편한 점을 모두 고르세요</h3><div class="fl">${FB.map((t,i)=>`<button data-fb="${i}" aria-pressed="${fb.b.includes(i)}" class="${fb.b.includes(i)?'on':''}">${fb.b.includes(i)?'✓ ':''}${t}</button>`).join('')}</div>
<h3>기타 의견 (선택)</h3><textarea id="fw" rows="3" maxlength="500" placeholder="예: 이런 기능이 있으면 좋겠어요">${esc(w)}</textarea><p></p><button class="g full" data-fs>${old?'고쳐서 보내기':'보내기'}</button></div>`}
function fbSend(){fb.w=$('fw').value.trim();if(fb.e===null&&!fb.b.length&&!fb.w)return toast('하나 이상 골라 주세요','bad');const id=fbId();document.activeElement?.blur();send({[`f/${id}`]:{e:fb.e??-1,b:fb.b.length?fb.b:null,w:fb.w}},null,true);fb=null;toast('고맙습니다. 의견을 보냈습니다','ok');history.back()}
const fbs=()=>Object.values(S.f||{});
function fbAdmin(){const L=fbs();if(!L.length)return'';const n=f=>L.filter(f).length;return`<h3>직원 의견 ${L.length}명</h3><div class="box" id="fa">${FE.map((t,i)=>`${t} <b>${n(x=>x.e===i)}</b>`).join(' · ')}${FB.map((t,i)=>[t,n(x=>Object.values(x.b||{}).includes(i))]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).map(([t,c])=>`<br>${t} <b>${c}</b>`).join('')}</div><ul>${L.filter(x=>x.w).map(x=>`<li><i>${esc(x.w)}</i></li>`).join('')}</ul>`}
const help=()=>`<h1>사용 방법</h1>${['내 <b>이름</b>을 누릅니다.','조사할 <b>구분</b>을 누릅니다. 예: <b>완제품</b>','박스 태그와 같은 <b>품번</b>을 누릅니다.','실물을 셉니다. 전산 수량과 <b>같으면 초록 "맞음"</b>을 누릅니다. 이 칸은 완료입니다.','<b>다르면 빨간 "다름"</b>을 누르고 <b>빠레트/박스 수가 다름</b>을 눌러 실물 수를 저장합니다.','빠레트/박스 수는 맞는데 <b>안에 든 수량이 다르면 "안에 든 수량이 다름"</b>을 누르고, LOT을 고른 뒤 실물 수량을 저장합니다.','<b>부족하면</b> 있는 박스의 바코드를 모두 찍습니다. LOT 번호가 잘 보이면 없는 LOT을 골라도 됩니다.','<b>초과하면 관리자를 부르세요.</b> 바코드가 없는 박스는 관리자가 바로 발행해서 붙입니다.','<b>"조사 완료"</b>가 나오면 다음 품목으로 갑니다.'].map((t,i)=>`<div class="step"><b>${i+1}</b><div>${t}</div></div>`).join('')}<div class="box wa"><b>투입중</b>은 설비에 투입된 LOT입니다. <b>동</b>을 누르고 <b>설비</b>를 누르면 나옵니다. 해당 설비에 가서 실물과 수량을 확인하고 누르세요.</div><div class="box"><b>잘못 눌렀을 때</b><br>"고치기"나 "취소"를 누르면 됩니다.</div><div class="box"><b>인터넷이 끊겼을 때</b><br>그대로 계속하세요. 휴대폰에 저장했다가 연결되면 자동으로 보냅니다. 화면은 닫지 마세요.</div><button class="p full" data-back>확인</button>`;

const go=(f)=>{f();dopen=false;draw();scrollTo(0,0)};
$('me').onclick=()=>me&&dlg(`<h2>${esc(me.n)}</h2><p>다른 사람이 이 기기를 쓰려면 이름을 바꾸세요. 지금까지 조사한 내용은 그대로 남습니다.</p>`,[['계속하기','p',()=>{}],['다른 사람으로 바꾸기','',()=>{send({[`u/${me.id}/t`]:0});me=null;LS.del('me');calc();page='';kind=open=null;history.replaceState({page:'',kind:null,open:null},'');draw(1)}]]);
$('bk').onclick=()=>history.back();$('hp').onclick=()=>nav({page:'help'});
// 휴대폰의 뒤로 버튼도 같은 동작
function nav(o){history.pushState({page:o.page||'',kind:o.kind??null,open:o.open??null},'');apply(history.state)}
function apply(s){const was=open;go(()=>{page=s?.page||'';if(kind!==(s?.kind||null))flt='';kind=s?.kind||null;open=s?.open||null;if(!kind)flt=''});if(me&&cur&&was!==open)hello()}
addEventListener('popstate',e=>{if(!$('sc').hidden){stopCam();history.pushState({page,kind,open},'');return}apply(e.state)});
$('m').addEventListener('input',e=>{if(e.target.id==='q'){flt=e.target.value;calc();$('ls').innerHTML=list()}});

function login(id){if(pub&&!adm)return void pickMe(id);const u=mem(id);if(!u)return;LS.set('me',id);setMe();draw(1);hello();toast(`${u.n} 님으로 시작합니다. 아니면 오른쪽 위 이름을 누르세요`,'ok')}
function setCount(it,g,n,mode){const b=`c/${g.k}`;const o=mode==='add'?{[`${b}/${me.id}`]:{n:(S.c?.[g.k]?.[me.id]?.n||0)+n,t:now()}}:{[b]:n===null?null:{[me.id]:{n,t:now()}}};g.lots.forEach(l=>{if(S.z?.[l.l])o[`z/${l.l}`]=null});send(o,{a:n===null?'수량 지움':mode==='add'?'수량 더함':'수량 입력',i:it.id,q:g.q,n})}
function memoTo(it,w){if(w)send({[`m/${it.id}/${now()}${rid(3)}`]:{u:me.id,t:now(),w}},{a:'메모',i:it.id,w})}
// 바코드로 훑은 품목: 수량을 안 적은 묶음 중 덜 찍힌 것
const sw=it=>{const G=it.gs.filter(g=>/todo|part/.test(gst(g).s));return G.length&&it.gs.some(g=>g.lots.some(o=>seen(o.l)))?G:null};
function sweepEnd(it){const G=sw(it);if(!G)return;const L=G.flatMap(g=>g.lots.filter(o=>!seen(o.l)));
  dlg(`<h2>안 찍은 LOT ${L.length}개는 실물이 없나요?</h2><p>실물 없음으로 저장합니다. 다른 창고에 있을 수 있으면 "더 찾아보기"를 누르세요.</p><div style="max-height:34dvh;overflow:auto"><ul>${L.map(o=>`<li><i>${esc(o.l)}<br>${num(o.q)}${ea(it)}</i></li>`).join('')}</ul></div>`,[['더 찾아보기','p',()=>{}],[`${L.length}개 실물 없음`,'r',()=>{const o={};for(const g of sw(it)||[])o[`c/${g.k}`]={[me.id]:{n:gst(g).ok,t:now()}};send(o,{a:'찍은 것만 있음',i:it.id,n:L.length});toast('저장했습니다','ok')}]])}
function how(it,g){const x=gst(g),u=ut(it,g.q);if(x.over)dlg(`<h2>${x.over}${u} 초과</h2><p><b>관리자를 불러 주세요.</b> 바코드가 없는 박스는 관리자가 바로 발행해서 붙입니다. 붙인 뒤 바코드를 찍으세요. <b>빨간색</b>이 나오는 것이 초과 LOT입니다.</p>`,[['바코드 찍기','p',()=>cam()],['LOT 번호 입력','',()=>setTimeout(wr,50)],['나중에 하기','',()=>{}]]);
  else dlg(`<h2>${x.n-x.c}${u} 부족</h2><p>있는 박스를 모두 찍으면 없는 LOT이 자동으로 나옵니다.</p>`,[['바코드 찍기','p',()=>cam()],['없는 LOT 고르기','',()=>setTimeout(()=>pickLot(it,g),50)],['나중에 하기','',()=>{}]])}
const wr=()=>dlg('<h2>LOT 번호를 입력하세요</h2><p>태그에 적힌 LOT 번호입니다.</p><input class="big" id="lt" autocomplete="off" autocapitalize="characters" style="font-size:20px">',[['저장','g',()=>{const v=$('lt').value;if(!v.trim())return;const r=hit(v);$('sc').hidden?toast(r[1]+(r[3]?' '+r[3]+' ':' ')+r[2],r[0]==='wa'?'':r[0]):say(r)}],['취소','',()=>{}]]);
function pickLot(it,g){const x=gst(g),n=x.n-x.c,sel=new Set(g.lots.filter(o=>S.z?.[o.l]&&!seen(o.l)).map(o=>o.l));
  dlg(`<h2>없는 LOT ${n}개를 누르세요</h2><p>${num(g.q)}${ea(it)}짜리 · <b id="pc"></b></p><div id="pl">${g.lots.map(o=>`<button class="lot" data-l="${esc(o.l)}"${seen(o.l)?' disabled':''}>${esc(o.l.slice(0,-6))}<b>${esc(o.l.slice(-6))}</b><small>${seen(o.l)?'찍은 LOT':o.dt?'입고일 '+esc(o.dt):''}</small></button>`).join('')}</div>`,[['저장','g',()=>{if(gst(g).c!==x.c)return toast('그 사이 다른 사람이 수량을 바꿨습니다. 다시 해 주세요','bad');const o={};g.lots.forEach(l=>{if(sel.has(l.l))o[`z/${l.l}`]={u:me.id,t:now(),i:it.id};else if(S.z?.[l.l])o[`z/${l.l}`]=null});send(o,{a:'없는 LOT 고름',i:it.id,q:g.q,n:sel.size,w:[...sel].join(', ')});toast('저장했습니다','ok')}],['취소','',()=>{}]]);
  const up=()=>{$('pc').textContent=`${n}개 중 ${sel.size}개 선택`;$('db').firstChild.disabled=sel.size!==n;$('pl').querySelectorAll('.lot').forEach(b=>{b.classList.toggle('on',sel.has(b.dataset.l));b.setAttribute('aria-pressed',sel.has(b.dataset.l))})};up();
  $('pl').onclick=e=>{const l=e.target.closest('.lot')?.dataset.l;if(!l)return;if(sel.has(l))sel.delete(l);else{if(n===1)sel.clear();if(sel.size<n)sel.add(l);else toast(`${n}개만 고를 수 있습니다. 선택한 것을 다시 누르면 취소됩니다`,'bad')}up()}}
// 다름: 빠레트/박스 수가 다른지, 그중 하나의 수량이 다른지
const qd=g=>g.lots.filter(o=>{const q=S.l?.[o.l]?.q;return q!=null&&q!==o.q});
function differ(it,g){const u=ut(it,g.q),n=g.lots.length,t=`<h2>무엇이 다른가요?</h2><p>전산은 ${num(g.q)}${ea(it)} × ${n}${u}</p>`,c=['취소','',()=>{}],q=()=>setTimeout(()=>pickQty(it,g),50);
  if(n===1&&cnt(g)===null)dlg(t,[['실물 없음','r',()=>{setCount(it,g,0);toast('실물 없음으로 저장했습니다','ok')}],[`${num(g.q)}${ea(it)}가 아님`,'r',q],['실물이 더 많음','',()=>askCount(it,g)],c]);
  else dlg(t,[[`${u} 수가 다름<small>${n}${u}가 아님</small>`,'r',()=>setTimeout(()=>askCount(it,g),50)],[`안에 든 수량이 다름<small>${num(g.q)}${ea(it)}가 아닌 ${u} 있음</small>`,'r',q],c])}
let want=null; // 수량이 다른 LOT 하나를 고르는 중
function pickQty(it,g){const u=ut(it,g.q),f=l=>{want=null;setTimeout(()=>askQty(it,g,lots[l]),50)};
  if(g.lots.length===1)return f(g.lots[0].l);
  dlg(`<h2>수량이 다른 ${u}의 LOT을 고르세요</h2><p>태그의 바코드를 찍거나 아래에서 고르세요.</p><div id="pl">${g.lots.map(o=>`<button class="lot" data-l="${esc(o.l)}">${esc(o.l.slice(0,-6))}<b>${esc(o.l.slice(-6))}</b><small>${qd(g).includes(o)?`실물 ${num(S.l[o.l].q)}${ea(it)}`:o.dt?'입고일 '+esc(o.dt):''}</small></button>`).join('')}</div>`,[['바코드로 고르기','p',()=>{want={g,f};cam()}],['취소','',()=>{want=null}]]);
  want={g,f};$('pl').onclick=e=>{const l=e.target.closest('.lot')?.dataset.l;if(l){$('ds').close();f(l)}}}
$('ds').addEventListener('cancel',()=>want=null);
function wanted(raw){const l=pick(raw);if(!l)return;const w=want;if(!w.g.lots.some(o=>o.l===l)){beep(0);const r=['wa','이 칸의 LOT이 아닙니다','수량이 다른 것의 바코드를 찍으세요.'];return $('sc').hidden?toast(r[1]):say(r)}
  beep(1);if($('ds').open)$('ds').close();if(!$('sc').hidden)stopCam();w.f(l)}
function askQty(it,g,o){const u=ut(it,g.q);pad(`이 ${u}의 실물 수량은 몇 개인가요?`,`${o.l} · 전산은 ${num(o.q)}${ea(it)}`,n=>{
  if(n===0)return toast(`실물이 없으면 "${g.lots.length>1?u+' 수가 다름':'실물 없음'}"을 누르세요`,'bad');if(n===o.q)return toast('전산과 같은 수량입니다. 다시 확인하세요','bad');
  send({[`l/${o.l}`]:{u:me.id,t:now(),i:it.id,q:n},[`z/${o.l}`]:null},{a:'수량 수정',l:o.l,n});calc();const k=g.lots.length-qd(g).length;
  if(cnt(g)!==null)return toast('저장했습니다','ok');if(k<=0){setCount(it,g,g.lots.length);return toast('저장했습니다','ok')}
  setTimeout(()=>dlg(`<h2>나머지 ${k}${u}는 맞나요?</h2><p>${esc(o.l)}은 ${num(n)}${ea(it)}로 저장했습니다. 나머지는 ${num(g.q)}${ea(it)}씩 있어야 합니다.</p>`,[[`${k}${u} 맞음`,'g',()=>{setCount(it,g,g.lots.length);toast('저장했습니다','ok')}],['수량 다른 것이 더 있음','r',()=>setTimeout(()=>pickQty(it,g),50)],[`${u} 수가 다름`,'r',()=>setTimeout(()=>askCount(it,g),50)]]),50)})}
function askCount(it,g){const u=ut(it,g.q),x=gst(g),oth=cby(g).filter(k=>k!==me.id);
  const f=mode=>pad(mode==='add'?`추가로 찾은 것은 몇 ${u}인가요?`:`실물은 몇 ${u}인가요?`,`${num(g.q)}${ea(it)}짜리 · 전산은 ${x.n}${u}`,(n,w)=>{setCount(it,g,n,mode);memoTo(it,w);calc();const s=it.st;if(gst(g).s==='no'&&s.s==='scan')setTimeout(()=>how(it,g),50);else toast('저장했습니다','ok')},true);
  if(oth.length&&x.c)dlg(`<h2>${oth.map(who).join(' ')} 님이 이미 ${x.c}${u} 입력했습니다</h2><p>다른 창고에서 더 찾았으면 "찾은 수량 더하기"를 누르세요.</p>`,[['찾은 수량 더하기','g',()=>f('add')],['처음부터 다시 입력','',()=>f()]]);else f()}
$('m').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset,it=byId[open],G=()=>it.g[b.closest('[data-g]').dataset.g];
  if(d.fe!==undefined){fb.e=+d.fe;fbDraw()}else if(d.fb!==undefined){const i=+d.fb;fb.b=fb.b.includes(i)?fb.b.filter(x=>x!==i):[...fb.b,i];fbDraw()}else if(d.fs!==undefined)fbSend();
  else if(d.go)$(d.go)?.scrollIntoView({behavior:'smooth'});else if(d.p)nav({page:d.p});else if(d.back!==undefined)history.back();else if(d.u)login(d.u);
  else if(d.mo){mo.has(d.mo)?mo.delete(d.mo):mo.add(d.mo);draw();[...document.querySelectorAll('[data-mo]')].find(x=>x.dataset.mo===d.mo)?.focus({preventScroll:true})}
  else if(d.k){if(d.k[0]==='@')mo.clear();nav({kind:d.k})}else if(d.i)nav({kind,open:d.i});
  else if(d.ry||d.rn||d.rq||d.rx){if(RO())return;const l=d.ry||d.rn||d.rq||d.rx,o=lots[l],i=o.it.id,ok=n=>{send({[`l/${l}`]:{u:me.id,t:now(),i,v:1,...(n==null?{}:{q:n})},[`z/${l}`]:null},{a:n==null?'투입중 맞음':'투입중 수량 다름',l,...(n==null?{}:{n})});toast('저장했습니다','ok')},no=()=>{send({[`z/${l}`]:{u:me.id,t:now(),i},[`l/${l}`]:null},{a:'투입중 없음',l});toast('실물 없음으로 저장했습니다','ok')};
    if(d.ry)ok();else if(d.rn)no();else if(d.rx)send({[`l/${l}`]:null,[`z/${l}`]:null},{a:'투입중 확인 취소',l});else pad('실물은 몇 개인가요?',`${o.mc} · 전산은 ${num(o.q)}${ea(o.it)}`,n=>n===0?no():ok(n))}
  else if(d.pv)seePic(d.pv);
  else if(d.ux){if(RO())return;const k=d.ux,q=`pic/${cur.sid}/${k}`,f=()=>{const h=S.x?.[k]?.p,i=S.x?.[k]?.i||'etc';pq=pq.filter(x=>x[1]!==q);pqKeep();send({[`x/${k}`]:null,},{a:'바코드 훼손 취소',i});if(h)patch({[q]:null}).catch(()=>{});if(page==='admin')draw(1)};if(it)f();else dlg('<h2>이 사진을 지울까요?</h2><p>바코드를 재발행했거나 잘못 찍은 사진일 때만 지우세요. 되돌릴 수 없습니다.</p>',[['지우기','r',f],['취소','',()=>{}]])}
  else if(!it||RO()&&d.next===undefined)return;
  else if(d.y!==undefined){const g=G();setCount(it,g,g.lots.length);toast('저장했습니다','ok')}
  else if(d.n!==undefined)differ(it,G());
  else if(d.fd){send({[`l/${d.fd}`]:{u:me.id,t:now(),i:it.id,v:1},[`z/${d.fd}`]:null},{a:'없다가 찾음',l:d.fd});toast('실물 찾음으로 저장했습니다','ok')}
  else if(d.sw!==undefined)sweepEnd(it);else if(d.pk!==undefined)pickLot(it,G());else if(d.wr!==undefined)wr();
  else if(d.z!==undefined)setCount(it,G(),null);
  else if(d.all!==undefined){const o={};it.gs.forEach(g=>o[`c/${g.k}`]={[me.id]:{n:g.lots.length,t:now()}});send(o,{a:'전부 맞음',i:it.id});toast('저장했습니다. 조사 완료!','ok');scrollTo(0,0)}
  else if(d.un)send({[`l/${d.un}`]:null},{a:'바코드 취소',l:d.un});
  else if(d.dm)send({[`m/${it.id}/${d.dm}`]:null});
  else if(d.qty&&lots[d.qty].g){const o=lots[d.qty];askQty(it,o.g,o)}
  else if(d.qty){const o=lots[d.qty];pad('이 박스의 실물 수량은 몇 개인가요?',`${o.l} · 전산은 ${num(o.q)}${ea(it)}`,n=>{send({[`l/${o.l}`]:{u:me.id,t:now(),i:it.id,q:n}},{a:'수량 수정',l:o.l,n});toast('저장했습니다','ok')})}
  else if(d.mm!==undefined){dlg(`<h2>메모를 입력하세요</h2><textarea id="mt" rows="3" maxlength="1000"></textarea>`,[['저장','g',()=>memoTo(it,$('mt').value.trim())],['취소','',()=>{}]])}
  else if(d.next!==undefined){const a=items.filter(i=>(kind==='^'?moved(i):kind==='%'?sw(i):kind==='!'?i.st.s==='scan':i.k===it.k)&&!FIN(i.st.s)&&i.id!==it.id),n=a.find(i=>i.p.localeCompare(it.p,'ko')>0)||a[0];if(FIN(it.st.s)&&n){history.replaceState({page:'',kind,open:n.id},'');apply(history.state)}else history.back()}
});
let tt;function toast(t,c=''){const x=$('to');x.hidden=false;x.className=c;x.textContent=t;clearTimeout(tt);tt=setTimeout(()=>x.hidden=true,3000)}
function dlg(h,bs){$('dt').innerHTML=h;const B=$('db');B.innerHTML='';bs.forEach(([t,c,f])=>{const b=document.createElement('button');b.className=c+' full';b.style.marginTop='10px';b.innerHTML=t;b.onclick=()=>{const r=f;$('ds').close();r()};B.append(b)});if(!$('ds').open)$('ds').showModal()}
let kv='',kf;function pad(t,s,f,memo){kv='';kf=f;$('kt').innerHTML=`<span style="font-size:25px">${esc(t)}</span><br><span class="mut">${esc(s)}</span>`;$('kv').textContent='';$('km').value='';$('kmw').hidden=!memo;$('ko').disabled=true;$('kp').showModal()}
$('kk').innerHTML=[1,2,3,4,5,6,7,8,9,'지움',0,'←'].map(x=>`<button type="button">${x}</button>`).join('');
$('kk').onclick=e=>{const t=e.target.closest('button')?.textContent;if(!t)return;kv=t==='지움'?'':t==='←'?kv.slice(0,-1):(kv+t).replace(/^0+(?=\d)/,'').slice(0,5);$('kv').textContent=kv;$('ko').disabled=!kv};
$('kx').onclick=()=>$('kp').close();$('ko').onclick=()=>{if(!kv)return;const f=kf,w=$('km').value.trim();$('kp').close();f(+kv,w)};

// ================= 바코드
let ac;function beep(ok){try{ac??=new AudioContext();ac.resume?.();const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=ok?1200:300;g.gain.value=.35;o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+(ok?.12:.45))}catch{}try{navigator.vibrate?.(ok?80:[200,80,200])}catch{}}
// LOT 9~11번째 글자 = 발행일(연·월·일, 36진수). 재고 파일의 가장 최근 발행일과 같거나 뒤면 새로 발행된 LOT으로 봄
const fresh=l=>{const c=l.slice(8,11),[,m,d]=[...c].map(x=>parseInt(x,36));if(!LOT.test(l)||!(m>=1&&m<=12&&d>=1&&d<=31))return false;let x='';for(const k in lots){const e=k.slice(8,11);if(LOT.test(k)&&parseInt(e[1],36)<=12&&parseInt(e[2],36)<=31&&e>x)x=e}return!!x&&c>=x};
const pick=raw=>{raw=String(raw).trim().toUpperCase();if(lots[raw])return raw;let l=(LOT.exec(raw)||[])[0];if(l&&!lots[l]&&lots[l.slice(1)])l=l.slice(1);return l};
const tag=l=>{const o=lots[l],it=o?o.it:byId[pre(l)];return(it?.p||'')+(o?` · ${num(o.q)}${ea(it)}`:'')}; // 품번 · 수량
const hit=raw=>{const r=hit0(raw),l=pick(raw);if(l)r[3]=l;return r};
function hit0(raw){ // 결과: [색, 큰 글씨, 작은 글씨]
  const l=pick(raw);if(!l)return beep(0),['wa','LOT 바코드가 아닙니다','LOT 바코드를 찍으세요.'];
  const o=lots[l],it=o?o.it:byId[pre(l)],was=S.l?.[l],here=byId[open];
  if(was){beep(0);return['wa','이미 찍은 LOT입니다',`${user(was.u)?.n||''} 님이 찍었습니다. ${tag(l)}`]}
  const lost=o&&(o.g?gone(o.it,o.g).includes(o):rst(o)==='n');
  send({[`l/${l}`]:{u:me.id,t:now(),i:it?it.id:'etc'},...(S.z?.[l]?{[`z/${l}`]:null}:{})},{a:'바코드',l});calc();beep(!!o);
  const t=here||it,s=t?.st,pg=s?.need?` ${s.got} / ${s.need}`:'';
  const fin=s?.need&&s.got>=s.need;
  if(!o&&fresh(l))return['wa',fin?'확인 완료!':'새로 발행된 LOT입니다',(fin?'재고 갱신 전에 새로 발행된 LOT입니다. "찍기 종료"를 누르세요.':'저장했습니다. 재고를 갱신하면 전산에 나옵니다. 다음 박스를 찍으세요.')+pg];
  if(!o)return['bad',fin?'확인 완료!':'전산에 없는 LOT입니다',(fin?'전산에 없는 LOT입니다. 관리자에게 알리고 "찍기 종료"를 누르세요.':'저장했습니다. 관리자에게 알리고 다음 박스를 찍으세요.')+pg];
  if(here&&it!==here)return['wa','다른 품목 LOT입니다',`${it.p} 로 저장했습니다.`];
  if(here&&o.g&&s.need&&gst(o.g).over)return['wa','전산에 있는 LOT입니다','초과 LOT을 찾는 중입니다. 다른 박스를 찍으세요.'+pg];
  if(here&&o.g&&s.need&&gst(o.g).s!=='no')return['wa','수량이 맞는 LOT입니다',`${num(o.q)}${ea(it)}짜리는 이상 없습니다. ${here.gs.filter(g=>gst(g).s==='no').map(g=>num(g.q)+ea(it)+'짜리').join(', ')}를 찍어 주세요.${pg}`];
  if(lost&&!o.mc)return['ok','실물 찾음!',`${it.p} · 실물 없음에서 뺐습니다.`];
  if(o.mc)return['wa','투입중 LOT입니다',`${o.mc}에 투입된 ${it.p}입니다. 수량 확인도 꼭 눌러 주세요.`];
  return['ok',fin?'스캔 완료!':'찍혔습니다!'+pg,`${it.p} · ${num(o.q)}${ea(it)}${o.mc?` · 투입중(${o.mc})`:''}`]}
let ms=null,det=null,loop=0,lastT=0,tor=false;
const lot=l=>`${esc(l.slice(0,-6))}<em>${esc(l.slice(-6))}</em>`;
const say=(r)=>{const x=$('sr'),l=r[3],o=lots[l],it=l&&(o?o.it:byId[pre(l)]),sub=l&&tag(l)?r[2].replace(tag(l),'').trim():r[2];x.className=r[0];
  x.innerHTML=`<b>${esc(r[1])}</b>${l?`<dl>${it?`<dt>품번</dt><dd>${esc(it.p)}</dd>`:''}<dt>LOT</dt><dd>${lot(l)}</dd>${o?`<dt>수량</dt><dd>${num(o.q)}${ea(it)}</dd>`:''}</dl>`:''}${sub?`<span>${esc(sub)}</span>`:''}`;
  if(r[0]){const f=$('fl');f.className='';void f.offsetWidth;f.className=r[0]}};
async function detector(){if(det)return det;const F=['code_128','code_39','qr_code','data_matrix','code_93','itf','codabar'];
  try{if(window.BarcodeDetector){const s=await BarcodeDetector.getSupportedFormats();if(s.includes('code_128')&&s.includes('qr_code'))return det=new BarcodeDetector({formats:F.filter(f=>s.includes(f))})}}catch{}
  const Z=window.ZXingWASM;await Z.prepareZXingModule({overrides:{locateFile:(p,x)=>p.endsWith('.wasm')?window.WASM||new URL('lib/zxing_reader.wasm',document.baseURI).href:x+p},fireImmediately:true});
  // 사진은 꼼꼼하게, 카메라는 태그 바코드(Code128)만 빠르게
  const all=['Code128','Code39','QRCode','DataMatrix','Code93','ITF','Codabar'],out=r=>r.map(x=>({rawValue:x.text}));
  return det={soft:1,detect:async b=>out(await Z.readBarcodes(b,{formats:all,tryHarder:true,maxNumberOfSymbols:8})),
    fast:async(im,wide)=>out(await Z.readBarcodes(im,wide?{formats:all,tryHarder:true,maxNumberOfSymbols:8}:{formats:['Code128'],tryHarder:true,tryRotate:false,tryInvert:false,tryDownscale:false,maxNumberOfSymbols:4}))}}
// 초점이 덜 맞거나 손이 흔들린 바코드: 세로 4줄씩 평균 내고 가로로 또렷하게
function sharp(im){const W=im.width,H=im.height>>2,s=new Uint32Array(im.data.buffer),o=new Uint32Array(W*H),g=new Int32Array(W),d=new Uint8ClampedArray(W),r=Math.max(3,Math.round(W/480));
  for(let y=0;y<H;y++){let p=y*4*W;for(let x=0;x<W;x++,p++)g[x]=(s[p]>>8&255)+(s[p+W]>>8&255)+(s[p+2*W]>>8&255)+(s[p+3*W]>>8&255);
    let t=0,n=r;for(let x=0;x<r;x++)t+=g[x];for(let x=0;x<W;x++){if(x+r<W){t+=g[x+r];n++}if(x-r-1>=0){t-=g[x-r-1];n--}d[x]=g[x]-.75*t/n}
    for(let x=0,k=y*W;x<W;x++)o[k++]=d[x]*0x10101|0xff000000}
  return new ImageData(new Uint8ClampedArray(o.buffer),W,H)}
async function cam(){
  if(RO())return;$('sc').hidden=false;$('cam').hidden=true;$('s1').hidden=!!want;const it=byId[open];
  seenAt=new Map();nHit=0;tally();say(['','가까이 대고 하나씩 찍으세요','멀리서는 안 찍힙니다. 흐리게 보이면 한 뼘 정도 떼세요.']);tor=false;$('s2').hidden=$('s4').hidden=true;try{ac??=new AudioContext();ac.resume()}catch{}
  const me2=++loop;
  // 아이폰은 바코드 읽는 기능이 없어 직접 읽음. 화소를 높여야 가는 줄이 보임
  const hi=!window.BarcodeDetector,size=hi?{width:{ideal:3840},height:{ideal:2160}}:{width:{ideal:1920},height:{ideal:1080}},open1=id=>navigator.mediaDevices.getUserMedia({video:{...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'environment'}}),...size},audio:false});
  try{detector().catch(()=>{});const id=LS.get('cam')||LS.get('cam2');try{ms=await open1(id)}catch(e){if(!id||e?.name==='NotAllowedError')throw e;LS.del('cam');LS.del('cam2');ms=await open1()}
    // 가까이 대면 접사 렌즈로 자동으로 바뀌는 카메라(트리플·듀얼 와이드)가 있으면 그것을 씀
    if(hi&&!LS.get('cam')&&!LS.get('cam2')&&me2===loop){const d=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='videoinput'),b=d.find(x=>/triple|트리플/i.test(x.label))||d.find(x=>/dual wide|듀얼 와이드/i.test(x.label));if(b&&b.deviceId!==ms.getVideoTracks()[0].getSettings().deviceId){const old=ms;try{old.getTracks().forEach(t=>t.stop());ms=await open1(b.deviceId);LS.set('cam2',b.deviceId)}catch{ms=await open1()}}}}
  catch(e){if(me2!==loop)return;say(['bad',e?.name==='NotAllowedError'?'카메라를 쓸 수 없습니다':'카메라가 안 켜집니다','아래 "사진으로 찍기"를 눌러도 됩니다. 카메라 허용을 물으면 "허용"을 누르세요.']);$('s2').hidden=false;$('s2').textContent='사진으로 찍기';$('s2').onclick=()=>$('ph').click();return}
  if(me2!==loop){ms.getTracks().forEach(t=>t.stop());return}
  const v=$('vd'),tr=ms.getVideoTracks()[0],cp=tr.getCapabilities?.()||{};v.srcObject=ms;await v.play().catch(()=>{});
  const adv={};if(cp.focusMode?.includes('continuous'))adv.focusMode='continuous';if(cp.zoom&&cp.zoom.max>=2)adv.zoom=Math.min(2,cp.zoom.max);if(Object.keys(adv).length)tr.applyConstraints({advanced:[adv]}).catch(()=>{});
  if(cp.torch){$('s2').hidden=false;$('s2').textContent='불 켜기';$('s2').onclick=()=>{tor=!tor;tr.applyConstraints({advanced:[{torch:tor}]}).catch(()=>{});$('s2').textContent=tor?'불 끄기':'불 켜기'}}
  navigator.mediaDevices.enumerateDevices().then(d=>{d=d.filter(x=>x.kind==='videoinput');if(me2!==loop||d.length<2)return;$('s4').hidden=false;$('s4').onclick=()=>{const i=d.findIndex(x=>x.deviceId===tr.getSettings().deviceId);LS.set('cam',d[(i+1)%d.length].deviceId);const w=want;stopCam();want=w;cam()}}).catch(()=>{});
  try{wl=await navigator.wakeLock?.request('screen')}catch{}
  const c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:true});let D,nf=0;try{D=await detector()}catch{say(['bad','바코드 읽기를 불러오지 못했습니다','인터넷을 확인하고 다시 눌러 주세요.']);return}
  while(me2===loop){
    try{if(v.videoWidth){const W=v.videoWidth,H=v.videoHeight,w=Math.min(W,2160),up=H>W,h0=Math.round(H*(up?.36:.5)),h=Math.round(Math.min(h0*w/W,640));if(c.width!==w||c.height!==h){c.width=w;c.height=h}x.drawImage(v,0,Math.round(H*(up?.26:.2)),W,h0,0,0,w,h);
      // 번갈아 읽음: 그대로 / 또렷하게. 가끔 다른 종류의 바코드도 확인
      let r;if(D.soft){nf++;const im=x.getImageData(0,0,w,h);r=await D.fast(nf%2?im:sharp(im),nf%16===9)}else r=await D.detect(c);if(me2!==loop)break;for(const b of r)got(b.rawValue)}}catch(e){}
    await new Promise(r=>setTimeout(r,D.soft?12:60))}
}
let wl,seenAt=new Map(),nHit=0; // 한 화면에 바코드가 여러 개 보여도 하나씩 다 저장. 계속 보이는 것은 한 번만
function got(raw){if(shot||now()<hold)return;if(want)return wanted(raw);const t=now(),p=seenAt.get(raw);if(p&&t-p.t<2500&&p.d){p.t=t;return}
  if(!lots[pick(raw)]&&!(p&&t-p.t<2500)){seenAt.set(raw,{t,d:0});return} // 목록에 없는 값은 두 번 똑같이 읽혀야 인정
  const l=pick(raw),had=S.l?.[l];if(had&&t-lastT<700)return;seenAt.set(raw,{t,d:1}); // 방금 찍은 안내를 덮지 않게 잠깐만 미룸
  lastT=t;const r=hit(raw);if(!had&&l){nHit++;tally()}say(r);$('fr').className='hit';setTimeout(()=>$('fr').className='',500)}
const tally=()=>{$('sm').textContent=byId[open]?byId[open].p:nHit?`이번에 ${nHit}개 찍음`:'가까이서 하나씩 찍으세요'};
function stopCam(){if(shot)shotEnd();want=null;loop++;ms?.getTracks().forEach(t=>t.stop());ms=null;$('vd').srcObject=null;$('sc').hidden=true;wl?.release?.().catch(()=>{});draw()}
// 훼손된 바코드: 사진을 찍어 같이 저장. 사진은 크므로 모든 휴대폰에 보내지 않고 pic/ 에 따로 두고 볼 때만 받음
let shot=null,hold=0; // hold: 저장 안내를 읽을 동안 옆 태그가 바로 찍히지 않게
function dmg(){shot={i:byId[open]?.id||'etc'};$('sc').classList.add('shot');shotUI()}
function shotUI(){const p=shot.img;$('sb').hidden=true;$('pb').hidden=false;$('pv').hidden=!p;if(p)$('pv').src=p;$('p1').textContent=p?'다시 찍기':'취소';$('p2').textContent=p?'저장':'사진 찍기';$('p3').hidden=!!(p||ms);
  say(p?['','바코드가 사진에 잘 나왔나요?','흐리면 "다시 찍기"를 누르세요.']:['','훼손된 바코드를 사진으로 찍으세요','LOT 번호가 보이면 번호까지 보이게 찍어 주세요.'])}
function shotEnd(){shot=null;$('sc').classList.remove('shot');$('sb').hidden=false;$('pb').hidden=true;$('pv').hidden=true;$('pv').removeAttribute('src')}
function snap(src,w,h){if(!w)return;const f=Math.min(1,1400/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*f);c.height=Math.round(h*f);c.getContext('2d').drawImage(src,0,0,c.width,c.height);let d=c.toDataURL('image/jpeg',.65);if(d.length>4e5)d=c.toDataURL('image/jpeg',.4);shot.img=d;shotUI()}
function shotSave(){const{i,img}=shot,k=now()+rid(4);shotEnd();send({[`x/${k}`]:{i,u:me.id,t:now(),...(img?{p:1}:{})}},{a:'바코드 훼손',i});if(img){pq.push([conn.room,`pic/${cur.sid}/${k}`,img]);pqKeep();sendPics()}
  calc();hold=now()+2000;const s=byId[i]?.st;beep(1);say(['wa','바코드 훼손으로 저장했습니다'+(s?.need?` ${s.got} / ${s.need}`:''),'관리자를 불러 바코드를 재발행하세요.'])}
$('p1').onclick=()=>{if(shot.img){shot.img=null;shotUI()}else{shotEnd();say(['','가까이 대고 하나씩 찍으세요','멀리서는 안 찍힙니다. 흐리게 보이면 한 뼘 정도 떼세요.'])}};
$('p2').onclick=()=>shot.img?shotSave():ms?snap($('vd'),$('vd').videoWidth,$('vd').videoHeight):$('ph').click();$('p3').onclick=shotSave;
// 사진 보내기: 조사 결과를 먼저 보내고 사진은 뒤에. 인터넷이 끊기면 휴대폰에 두었다가 다시 보냄
let pb=false,pt;
function pqKeep(){let n=0;const a=pq.filter(x=>(n+=x[2].length)<12e5);a.length?LS.set('pq',a):LS.del('pq')}
async function sendPics(){if(pb||!conn||wait)return;pb=true;clearTimeout(pt);
  try{while(pq.length){const[r,k,d]=pq[0];if(r===conn.room)await patch({[k]:d});pq.shift();pqKeep();net()}}catch(e){if(e.status===400){pq.shift();pqKeep()}else if(e.deny&&pub&&!wait){pq.push(pq.shift());pqKeep()}pt=setTimeout(sendPics,5000)}
  pb=false;net()}
addEventListener('online',()=>sendPics());
function seePic(k){const x=S.x?.[k];if(!x)return;dlg(`<h2>훼손된 바코드 사진</h2><p>${esc(byId[x.i]?.p||'품목 모름')} · ${who(x.u)} ${new Date(x.t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})}</p><div id="pi">사진을 불러오는 중입니다.</div>`,[['닫기','p',()=>{}]]);
  const no=()=>{if($('pi'))$('pi').textContent='사진이 아직 안 왔습니다. 찍은 휴대폰이 인터넷에 연결되면 옵니다. 잠시 뒤 다시 눌러 주세요.'},own=pq.find(q=>q[1]===`pic/${cur.sid}/${k}`);
  Promise.resolve(own?own[2]:getp(`pic/${cur.sid}/${k}`)).then(d=>{const e=$('pi');if(!e)return;if(typeof d!=='string'||!/^data:image\/jpeg;base64,[\w+/=]+$/.test(d))return no();const m=new Image;m.alt='훼손된 바코드 사진';m.src=d;e.replaceChildren(m)}).catch(no)}
$('cb').onclick=cam;$('s3').onclick=stopCam;
$('ph').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(shot){try{const b=await createImageBitmap(f);if(shot)snap(b,b.width,b.height)}catch{toast('사진을 읽지 못했습니다. 다시 찍어 주세요','bad')}return}say(['','읽는 중입니다','잠깐만 기다려 주세요.']);try{const b=await createImageBitmap(f),r=await(await detector()).detect(b);const g=r.map(x=>x.rawValue).find(pick);g&&want?wanted(g):say(g?hit(g):['bad','바코드를 못 읽었습니다','더 가까이에서 흔들리지 않게 다시 찍어 주세요.'])}catch{say(['bad','바코드를 못 읽었습니다','다시 찍어 주세요.'])}};
$('s1').onclick=()=>{const it=byId[open];dlg('<h2>바코드 인식이 안 됩니다</h2><p>밝은 곳에서 더 가까이 대 보세요. 그래도 안 되면 아래에서 고르세요.</p>',[['다시 찍기','p',()=>{}],['바코드 훼손','r',dmg],['LOT 번호 직접 입력','',()=>setTimeout(()=>dlg('<h2>LOT 번호를 입력하세요</h2><input class="big" id="lt" autocomplete="off" autocapitalize="characters" style="font-size:20px">',[['저장','g',()=>{const v=$('lt').value;v.trim()&&say(hit(v))}],['취소','',()=>{}]]),30)]])};
// USB·블루투스 스캐너: 키보드처럼 들어옴. 한글 상태여도 e.code로 영문을 읽음
let buf='',bt=0;addEventListener('keydown',e=>{if(!cur||!me||page||cur.end||e.ctrlKey||e.altKey||e.metaKey)return;const t=now();if(t-bt>500)buf='';bt=t;
  if(/Enter/.test(e.code)){if(LOT.test(buf)){e.preventDefault();e.stopPropagation();const b=buf;buf='';if(shot)return;if(want)return wanted(b);if(document.activeElement?.id==='q'){document.activeElement.value='';flt=''}if($('kp').open)$('kp').close();const r=hit(b);if($('sc').hidden){toast(r[1]+(r[3]?' '+r[3]+' ':' ')+r[2],r[0]==='wa'?'':r[0]);const o=lots[pick(b)];if(o?.mc&&!open&&kind?.[0]==='@'){mo.add(o.mc);const k='@'+dong(o.mc);if(kind!==k){if(kind==='@')nav({kind:k});else{history.replaceState({page:'',kind:k,open:null},'');apply(history.state)}}else draw()}else if(o&&!open)nav({kind:o.it.k,open:o.it.id});else draw();if(o?.mc)document.querySelector(`[data-ry="${o.l}"]`)?.closest('li').scrollIntoView({block:'center'})}else say(r)}buf='';return}
  const m=/^(?:Key([A-Z])|(?:Digit|Numpad)(\d))$/.exec(e.code);if(m)buf+=m[1]||m[2]},true);

// ================= 관리자
let au=false;
async function admin(){
  const M=$('m');
  if(!conn){M.innerHTML=`<h1 data-ad>처음 설정</h1><div class="box wa"><b>조사자는 이 화면이 아닙니다.</b><br>담당자에게 받은 QR이나 긴 주소로 다시 열어 주세요.</div><p>처음 한 번만 하면 됩니다. 데이터베이스 주소를 확인하고, 관리자 비밀번호를 새로 정하세요.</p><input class="big" id="dbu" style="font-size:18px" placeholder="https://....firebasedatabase.app" value="${esc(/^#setup:([\w-]+)$/.exec(location.hash)?.[1]||'')}"><p>관리자 비밀번호 (숫자 4자리 이상)</p><input class="big" id="pw" type="password" inputmode="numeric"><p></p><button class="p full" id="mk">만들기</button><p><button id="dm">연습용으로 둘러보기</button></p>`;
    $('dm').onclick=()=>{location.hash='demo';location.reload()};
    $('mk').onclick=async()=>{const p=$('pw').value.trim(),room=rid(28);if(p.length<4)return toast('비밀번호를 4자리 이상 입력하세요','bad');const L=dbs($('dbu').value);if(!L.length)return toast('데이터베이스 주소를 다시 확인해 주세요','bad');
      $('mk').disabled=true;toast('서버를 찾는 중입니다. 잠깐만 기다려 주세요');cfg={at:now()};const o={pin:await sha(p),cfg};let er='';
      for(const db of L){conn={db,room};try{await patch(o);if((await getp('pin'))!==o.pin)throw Error('저장 확인 실패');history.replaceState(null,'','#'+mkHash(conn));LS.set('conn',conn);au=true;page='admin';draw(1);watch();return}catch(e){if(e.status===401||e.status===403)er='서버는 찾았는데 규칙이 막고 있습니다. 규칙을 붙여 넣고 게시를 눌렀는지 확인해 주세요.'}}
      conn=null;cfg={};$('mk').disabled=false;toast(er||'서버를 찾지 못했습니다. 데이터 탭 위쪽의 https 주소를 넣어 주세요.','bad')};return}
  if(!au){M.innerHTML=`<h1 data-ad>관리자 비밀번호</h1><input class="big" id="pw" type="password"${pub?' autocomplete="current-password"':' inputmode="numeric"'}><p></p><button class="p full" id="in">들어가기</button>`;$('in').onclick=async()=>{try{if(!conn.demo){await pubReady();await getPub()}if(pub)return await admIn();const p=await getp('pin');if(!p&&conn.demo||p===await sha($('pw').value.trim())){au=true;$('pw').blur();$('pw').value='';admin()}else toast('비밀번호가 다릅니다','bad')}catch{toast('인터넷 연결을 확인해 주세요','bad')}};return}
  M.innerHTML=`<h1 data-ad>관리자</h1><button id="rf">새로 보기</button>${cur?`${dmenu()}<div id="dash"></div><h3 id="d4">엑셀과 마감</h3><button class="g full" id="xl">결과 엑셀 받기</button><p></p><button class="full" id="en">${cur.end?'다시 열기':'재고조사 마감하기'}</button>
${bkBox()}
${fbAdmin()}`:bkBox()}
<h3 id="d6">조사자 명단</h3><p>한 줄에 한 명씩 "M_02 홍길동"처럼 쓰세요.</p><textarea id="tu" rows="9">${esc(team().map(x=>x.join(' ')).join('\n'))}</textarea><p></p><button id="ts">명단 저장</button>${items.some(i=>i.run.length)?`<details id="dgs"><summary>설비별 동 바꾸기</summary><p>처음에는 전산 창고를 보고 자동으로 나눕니다. 실제와 다른 설비만 바꾸세요. 고르면 바로 저장됩니다.</p>${Object.keys(mcEv()).sort((a,b)=>byN(dong(a),dong(b))||byN(a,b)).map(k=>`<label class="dgl"><span>${esc(k)}</span><select data-dg="${esc(k)}">${[...new Set([dong(k),...DG])].sort(byN).map(d=>`<option value="${esc(d)}"${d===dong(k)?' selected':''}>${esc(dn(d))}</option>`).join('')}</select></label>`).join('')}</details>`:''}<h3>재고 파일 올리기</h3><p>현재고조회 엑셀을 고르세요. 미리 조사한 결과가 있으면 남길지 묻습니다. 처음에는 품목기준.json도 같이 고르세요.</p><input type="file" id="f" multiple accept=".xlsx,.xls,.json"><p id="fe" class="mut">${cfg.mst?'품목기준이 들어 있습니다.':'품목기준이 아직 없습니다.'}</p>
${secBox()}${conn.demo?'':`<h3>직원에게 보낼 주소</h3><div id="qr"></div><p style="overflow-wrap:anywhere" class="mut">${esc(linkOf(conn))}</p><button id="cp">주소 복사</button><p class="mut">이 주소를 아는 사람은 재고를 볼 수 있으니 직원에게만 보내세요.</p>${pub?'<button id="nk">주소 새로 만들기</button>':''}`}`;
  if(!conn.demo&&window.qrcode){const q=qrcode(0,'M');q.addData(linkOf(conn));q.make();$('qr').innerHTML=q.createSvgTag({cellSize:4,margin:4,scalable:true});$('cp').onclick=()=>navigator.clipboard.writeText(linkOf(conn)).then(()=>toast('복사했습니다','ok'),()=>toast('주소를 길게 눌러 복사해 주세요','bad'))}
  $('ts').onclick=async()=>{const a=$('tu').value.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const m=/^(\w+)\s+(.+)$/.exec(l);return m&&[m[1],m[2].trim()]});if(!a.length||a.includes(null)||new Set(a.map(x=>x&&x[0])).size!==a.length)return toast('아이디와 이름을 다시 확인해 주세요. 같은 아이디는 두 번 쓸 수 없습니다','bad');try{await saveUsers(a);cfg.users=a;setMe();$('tu').blur();if(pub)draw(1);toast('명단을 저장했습니다','ok')}catch{toast('저장하지 못했습니다','bad')}};
  if($('dgs'))$('dgs').onchange=async e=>{const k=e.target.dataset.dg,v=e.target.value,was=dong(k),a=[...(cfg.dong||[]).filter(x=>x[0]!==k),[k,v]];try{await patch({'cfg/dong':a});cfg.dong=a;LS.set('base',{room:conn.room,cur,cfg,stock});toast(`${k}: ${dn(v)}으로 저장했습니다`,'ok')}catch{e.target.value=was;toast('저장하지 못했습니다','bad')}};
  dhtml='';dashUI();bkUI();secUI();$('rf').onclick=()=>draw(1);$('f').onchange=e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)upload(fs)};
  if(cur){$('xl').onclick=result;$('en').onclick=()=>dlg(`<h2>${cur.end?'다시 열까요?':'마감할까요?'}</h2><p>${cur.end?'직원들이 다시 고칠 수 있게 됩니다.':'마감하면 직원들이 더 고칠 수 없고, 첫 화면에 의견 남기기가 크게 나옵니다.'}</p>`,[[cur.end?'다시 열기':'마감하기','p',async()=>{try{const c={...cur,end:!cur.end};curSame(await getp('cur'));await patch({cur:c});cur=c;draw(1);if(c.end)dlg('<h2>마감했습니다</h2><p>최종 결과와 사진을 백업 파일로 받아 두세요.</p>',[['백업 파일 받기','g',()=>bkFile()],['나중에 하기','',()=>{}]])}catch{toast('저장하지 못했습니다','bad')}}],['취소','',()=>{}]])}
}
// 서버가 관리자 계정을 확인함. 여러 번 틀리면 서버가 잠시 막음
async function admIn(){const b=$('in');b.disabled=true;try{const a=pass(await gpost('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword',{email:pub.a,password:$('pw').value.trim(),returnSecureToken:true}));const j=await rq0('jk',null,'?auth='+a.t);
    adm=a;if(j){conn={...conn,j};LS.set('conn',conn)}au=true;$('pw').blur();$('pw').value='';wait=false;lf=1;if(!cur)await watch();else listen();page='admin';draw(1);flush()}
  catch(e){toast(/TOO_MANY/.test(e.auth)?'여러 번 틀려 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요':e.auth&&e.code<500?'비밀번호가 다릅니다':e.status===401||e.status===403?'이 계정은 관리자가 아닙니다':'인터넷 연결을 확인해 주세요','bad')}
  finally{if($('in'))$('in').disabled=false}}
const secBox=()=>pub?`<h3 id="d7">접속한 휴대폰</h3><div id="scd"><p class="mut">불러오는 중입니다.</p></div>`:'';
// 내보내면 그 기기를 막고, 예전 주소로 다시 들어오지 못하게 주소도 바꿈
async function outMem(ids,more={}){const j=rid(28),o={...more,jk:j};for(const k of ids)o['mem/'+k]={x:1,t:now()};await patch(o);conn={...conn,j};LS.set('conn',conn)}
let sct;async function secUI(){clearTimeout(sct);const B=$('scd');if(!B)return;const redo=async(f,t)=>{try{await f();draw(1);toast(t,'ok')}catch{toast('저장하지 못했습니다','bad')}};
  if($('nk'))$('nk').onclick=()=>dlg('<h2>직원용 주소를 새로 만들까요?</h2><p>예전 QR로는 새로 들어올 수 없게 됩니다. <b>지금 쓰고 있는 휴대폰은 그대로 쓸 수 있습니다.</b></p>',[['새로 만들기','p',()=>redo(()=>outMem([]),'주소를 새로 만들었습니다. 새 휴대폰에는 새 QR을 보내세요')],['취소','',()=>{}]]);
  try{const m=await getp('mem')||{};if($('scd')!==B)return;const nm=u=>mem(u)?.n,L=Object.entries(m).filter(([,v])=>v.u).sort((a,b)=>(nm(a[1].u)||'').localeCompare(nm(b[1].u)||'','ko')||b[1].t-a[1].t);
    const h=L.length?`<p>모르는 휴대폰이 있으면 내보내세요.</p><details data-do="mem"${dop.has('mem')?' open':''}><summary>접속한 휴대폰 ${L.length}대</summary><ul id="cl2">${L.map(([k,v])=>`<li><i><b>${esc(nm(v.u)||v.u+' (명단에 없음)')}</b><br><span class="mut">${bkT(v.t)} 접속${k===dev?.id?' · 이 기기':''}</span></i><button data-kk="${esc(k)}">내보내기</button></li>`).join('')}</ul></details>`:'<p class="mut">접속한 휴대폰이 없습니다.</p>';
    if(B.dataset.h!==h){B.dataset.h=h;B.innerHTML=h}
    B.onclick=e=>{const k=e.target.closest('[data-kk]')?.dataset.kk;if(k)dlg(`<h2>${esc(nm(m[k].u)||'이')} 님 휴대폰을 내보낼까요?</h2><p>그 휴대폰은 바로 못 쓰게 되고, <b>직원용 주소도 새로 만듭니다.</b> 다른 휴대폰은 그대로 쓸 수 있습니다. 이미 저장한 조사 결과는 남습니다.</p>`,[['내보내기','r',()=>redo(()=>outMem([k]),'내보냈습니다. 새 휴대폰에는 새 QR을 보내세요')],['취소','',()=>{}]])}}
  catch{if($('scd')===B&&!B.dataset.h)B.innerHTML='<p>불러오지 못했습니다. "새로 보기"를 누르세요.</p>'}
  if($('scd')===B)sct=setTimeout(secUI,10000)}
// 명단 저장. 명단에서 뺀 직원의 휴대폰은 같이 내보냄
async function saveUsers(a){const o={'cfg/users':a};if(!pub)return patch(o);const m=await getp('mem')||{},ids=Object.keys(m).filter(k=>m[k].u&&!a.some(x=>x[0]===m[k].u));return ids.length?outMem(ids,o):patch(o)}
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('jaego'+s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
function parse(ab){
  const wb=XLSX.read(ab,{cellDates:true}),a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''}),h=a.findIndex(r=>r.some(c=>String(c).trim()==='LOT-NO'));if(h<0)throw Error('LOT-NO 칸이 없습니다. 현재고조회 파일인지 확인해 주세요.');
  const H=a[h].map(c=>String(c).trim()),N=['PART-NO','품명','LOT-NO','수량','공정명','창고명','입고일','스캔설비명'],ix=N.map(n=>H.indexOf(n)),mk=H.indexOf('설비명'),mcs=new Set(),miss=N.filter((n,i)=>ix[i]<0&&i!==6);if(miss.length)throw Error(miss.join(', ')+' 칸이 없습니다.');
  const dt=v=>v instanceof Date?new Date(v.getTime()+43200000).toISOString().slice(0,10):String(v).slice(0,10),had=new Set(),rows=[],s=(r,i)=>String(r[ix[i]]??'').trim();
  for(const r of a.slice(h+1)){for(const k of[mk<0?'':String(r[mk]??'').trim(),s(r,7)])if(k)mcs.add(k);const l=s(r,2).toUpperCase();if(!l||!s(r,0)||had.has(l))continue;had.add(l);rows.push([s(r,0),s(r,1),l,Math.round(+r[ix[3]]*100)/100||0,s(r,4),s(r,5),ix[6]<0?'':dt(r[ix[6]]),s(r,7)])}
  if(!rows.length)throw Error('재고 행이 없습니다.');rows.mcs=[...mcs];return rows}
async function upload(fs){
  try{let rows,g;for(const f of fs){if(/\.json$/i.test(f.name)){g=JSON.parse(await f.text());if(!Array.isArray(g.list)||!Array.isArray(g.box))throw Error('품목기준 파일이 아닙니다.')}else rows=parse(await f.arrayBuffer())}
    if(g&&!rows){cfg={...cfg,mst:{list:g.list,box:g.box},...(g.users?{users:g.users}:{})};await patch({cfg});if(cur){build(stock)}toast('품목기준을 저장했습니다','ok');return draw(1)}if(!rows)return;
    const mst=g?{...cfg,mst:{list:g.list,box:g.box},...(g.users?{users:g.users}:{})}:null,mcs=[...new Set([...(cfg.mcs||[]),...rows.mcs])],addCfg=o=>{if(mst)o.cfg={...mst,mcs};else o['cfg/mcs']=mcs};
    const fresh=()=>bkGate(()=>dlg(`<h2>처음부터 새로 시작할까요?</h2><p>${num(rows.length)}개 LOT. 모든 휴대폰이 새 조사로 바뀝니다. ${cur?'<b>지금까지 조사한 결과는 화면에서 사라집니다.</b> 되돌리려면 관리자 화면의 "복원하기"를 쓰세요.':''}</p>`,[['시작하기','p',()=>{const n=new Date(),z=x=>String(x).padStart(2,'0');bkFresh({sid:rid(10),name:`${n.getFullYear()}-${z(n.getMonth()+1)}-${z(n.getDate())} ${z(n.getHours())}:${z(n.getMinutes())}`,at:now()},rows,addCfg,fresh)}],['취소','',()=>{}]]));
    calc();if(!cur||cur.end||now()-cur.at>10*864e5||!items.some(i=>i.st.by.length))return fresh();
    if(!live||out.length)return toast('인터넷 연결을 확인하고 다시 해 주세요','bad');
    const m0=merge(rows);dlg(`<h2>미리 조사한 결과를 남길까요?</h2><p>재고가 그대로인 <b>${m0.keep}개 품목은 조사 결과를 남기고</b>, 조사 후 재고가 변동된 <b>${m0.re}개 품목만 재조사</b>로 표시합니다.</p>`,[['조사 결과는 두고 재고만 갱신','p',async()=>{try{calc();const m=merge(rows),b=`s/${cur.sid}/`,c={...cur,rev:(cur.rev||0)+1},o={['stock/'+cur.sid]:JSON.stringify(rows),cur:c};addCfg(o);for(const k in m.del)o[b+k]=m.del[k];curSame(await getp('cur'));await patch(o);page='admin';await load(c);draw(1);toast(`갱신했습니다. ${m.keep}개는 그대로, ${m.re}개는 재조사`,'ok')}catch(e){toast('올리지 못했습니다. '+e.message,'bad')}}],['먼저 백업 파일 받기','',()=>setTimeout(()=>bkFile(()=>upload(fs)),50)],['처음부터 새로 시작','r',()=>setTimeout(fresh,50)],['취소','',()=>{}]])
  }catch(e){$('fe').textContent=e.message}}
// 관리자가 가서 바코드를 확인하거나 새로 붙일 박스
function calls(){const L=[];for(const it of items){it.gs.forEach(g=>{const x=gst(g);if(x.over)L.push([it,`${num(g.q)}${ea(it)}짜리 ${x.over}${ut(it,g.q)} 초과`,cby(g)])});for(const l of EX[it.id]||[])L.push([it,`${fresh(l)?'새로 발행된 LOT(재고 갱신 필요)':'전산에 없는 LOT'} ${l}`,[S.l[l].u]]);for(const k of XR[it.id]||[])L.push([it,'바코드 훼손',[S.x[k].u],k])}for(const k of XR.etc||[])L.push([{p:'품목 모름'},'바코드 훼손',[S.x[k].u],k]);for(const l of EX.etc||[])L.push([{p:'품목 모름'},`${fresh(l)?'새로 발행된 LOT(재고 갱신 필요)':'전산에 없는 LOT'} ${l}`,[S.l[l].u]]);
  return L.length?`<h3>바코드 확인·재발행 필요 ${L.length}건</h3><ul id="cl">${L.map(([i,t,u,k])=>`<li><i><b>${esc(i.p)}</b><br>${esc(t)}</i>${u.map(who).join(' ')}${k?`${S.x[k].p?`<button data-pv="${k}">사진 보기</button>`:''}${i.id||RO()||!me?'':`<button data-ux="${k}">지우기</button>`}`:''}</li>`).join('')}</ul><p></p>`:''}
// ===== 미리 센 것은 두고 재고만 새 파일로 바꾸기
// 그대로인 묶음은 결과를 남기고, LOT이 나가거나 들어온 묶음만 수량을 지워 다시 세게 함
function merge(rows){
  const old={items,byId,lots};build(rows);const nw={items,byId,lots};({items,byId,lots}=old);
  const del={},same=(l)=>{const a=old.lots[l],b=nw.lots[l];return a&&b&&a.q===b.q&&a.mc===b.mc},sg=g=>g?g.lots.map(o=>o.l).sort().join():'',G=x=>{const m={};for(const i of x.items)for(const g of i.gs)m[g.k]=g;return m},og=G(old),ng=G(nw);
  for(const l in S.l||{})if(old.lots[l]&&!same(l))del[`l/${l}`]=null;
  for(const k in S.c||{})if(sg(og[k])!==sg(ng[k]))del[`c/${k}`]=null;
  for(const l in S.z||{}){const g=nw.lots[l]?.g;if(!same(l)||g&&sg(og[g.k])!==sg(g))del[`z/${l}`]=null}
  let keep=0,re=0;
  for(const i of nw.items){const o=old.byId[i.id];if(!o||!o.st.by.length)continue;
    const A=new Set(o.lots.map(x=>x.l)),B=new Set(i.lots.map(x=>x.l)),out=o.lots.filter(x=>!B.has(x.l)).length,inn=i.lots.filter(x=>!A.has(x.l)).length,ch=o.lots.filter(x=>B.has(x.l)&&!same(x.l)).length;
    if(out||inn||ch){re++;del[`g/${i.id}`]={t:now(),o:out,n:inn,c:ch}}else if(FIN(o.st.s))keep++}
  for(const o of old.items)if(o.st.by.length&&!nw.byId[o.id])del[`g/${o.id}`]=null;
  return{del,keep,re}}
const mvt=i=>{const g=S.g[i.id];return'조사 후 '+[g.o&&`${g.o}개 LOT 출고·사용`,g.n&&`${g.n}개 LOT 입고`,g.c&&`${g.c}개 수량·투입 변동`].filter(Boolean).join(', ')};
const moved=i=>S.g?.[i.id]&&!FIN(i.st.s);
function diffs(){const r=[],nm=u=>user(u)?.n||'';for(const it of items){const s=it.st;for(const o of it.run)if(rst(o)==='n')r.push(['투입중인데 없음',it.k,it.p,it.nm,o.l,o.q,0,o.mc,nm(S.z[o.l].u)]);for(const g of it.gs)for(const o of gone(it,g))r.push(['실물 없음',it.k,it.p,it.nm,o.l,o.q,0,o.wh,S.z?.[o.l]?nm(S.z[o.l].u):cby(g).map(nm).join(', ')]);
  for(const o of it.lots){const m=S.l?.[o.l];if(m&&m.q!=null&&m.q!==o.q)r.push([o.mc?'투입중 수량 다름':'수량 다름',it.k,it.p,it.nm,o.l,o.q,m.q,o.mc||o.wh,nm(m.u)])}
  for(const l of EX[it.id]||[])r.push(['전산 없음',it.k,it.p,it.nm,l,'','','',nm(S.l[l].u)]);for(const k of XR[it.id]||[])r.push(['태그 못 읽음',it.k,it.p,it.nm,'','','','',nm(S.x[k].u)])}
  for(const k of XR.etc||[])r.push(['태그 못 읽음','','품목 모름','','','','','',nm(S.x[k].u)]);for(const l of EX.etc||[])r.push(['전산 없음','','품목 모름','',l,'','','',nm(S.l[l].u)]);return r}
async function result(){
  calc();let H={};try{H=await getp('h/'+cur.sid)||{}}catch{toast('기록을 못 불러와 기록 없이 만듭니다','bad')}
  const nm=u=>user(u)?.n||'',wb=XLSX.utils.book_new(),add=(n,a,w)=>{const s=XLSX.utils.aoa_to_sheet(a);s['!cols']=w.map(x=>({wch:x}));s['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:a.length-1,c:a[0].length-1}})};XLSX.utils.book_append_sheet(wb,s,n)};
  add('차이목록',[['차이','구분','PART-NO','품명','LOT-NO','전산 수량','실물 수량','전산 창고 / 투입 설비','확인한 사람'],...diffs()],[12,10,30,32,22,10,10,22,14]);
  const RL={'':'확인 안 함',b:'바코드만 확인',y:'실물 있음(일치)',q:'수량 다름',n:'실물 없음'},X={todo:'미조사',part:'조사 중',scan:'차이 미확인',ok:'일치',done:'차이 확정'};
  add('품목별',[['구분','PART-NO','품명','전산 빠레트/박스 수(투입중 제외)','실물 빠레트/박스 수','차이','투입중 LOT','투입중 확인 남음','상태','확인한 사람','메모','최종 조사 시각'],...items.map(i=>{const at=Math.max(0,...i.gs.flatMap(g=>Object.values(S.c?.[g.k]||{}).map(x=>x.t)),...i.lots.flatMap(o=>[S.l?.[o.l]?.t||0,S.z?.[o.l]?.t||0]));const s=i.st,n=i.gs.reduce((a,g)=>a+g.lots.length,0),v=['ok','done','scan'].includes(s.s)?s.G.reduce((a,x)=>a+(x.c??x.n),0):'';return[i.k,i.p,i.nm,n,v,v===''?'':v-n,i.run.length||'',i.run.length?s.rl:'',X[s.s],s.by.map(nm).join(', '),Object.values(S.m?.[i.id]||{}).map(m=>`${nm(m.u)}: ${m.w}`).join(' / '),at?new Date(at).toLocaleString('ko-KR'):'']})],[10,30,32,14,13,8,11,11,14,18,50,22]);
  add('수량별',[['구분','PART-NO','빠레트/박스당 수량','전산 빠레트/박스 수','실물 빠레트/박스 수','차이','확인한 사람'],...items.flatMap(i=>i.gs.map(g=>{const x=gst(g),v=x.c??(x.s==='ok'?x.n:'');return[i.k,i.p,g.q,x.n,v,v===''?'':v-x.n,cby(g).map(u=>nm(u)+(cby(g).length>1?` ${S.c[g.k][u].n}`:'')).join(', ')]}))],[10,30,12,13,13,8,20]);
  add('투입중',[['투입 설비','구분','PART-NO','품명','LOT-NO','전산 수량','실물 수량','확인 결과','확인한 사람','전산 창고','입고일'],...items.flatMap(i=>i.run.map(o=>{const a=rst(o),m=S.l?.[o.l]||S.z?.[o.l];return[o.mc,i.k,i.p,i.nm,o.l,o.q,a==='y'?o.q:a==='q'?S.l[o.l].q:a==='n'?0:'',RL[a],m?nm(m.u):'',o.wh,o.dt]})).sort((a,b)=>a[0].localeCompare(b[0],'ko')||a[2].localeCompare(b[2]))],[20,12,30,32,22,10,10,16,12,22,12]);
  add('LOT별',[['구분','PART-NO','LOT-NO','전산 수량','실물 수량','확인 방법','투입 설비','전산 창고','입고일','찍은 사람'],...items.flatMap(i=>i.lots.map(o=>{const m=S.l?.[o.l],X2=o.g?gst(o.g):{},x=X2.s==='no'&&gone(i,o.g).includes(o)?'gone':X2.over&&i.st.got>=i.st.need?'over':X2.pick?'ok':X2.s||'';return[i.k,i.p,o.l,o.q,o.mc?({y:o.q,q:m?.q,n:0})[rst(o)]??'':m?m.q??o.q:x==='ok'||x==='over'?o.q:x==='gone'?0:'',o.mc?'투입중 '+RL[rst(o)]:m?'바코드':x==='ok'||x==='over'?'수량로 확인':x==='gone'?(S.z?.[o.l]?'실물 없음(번호로 선택)':'실물 없음'):'미확인',o.mc,o.wh,o.dt,m||o.mc&&S.z?.[o.l]?nm((m||S.z[o.l]).u):'']}))],[10,30,22,10,10,12,16,22,12,12]);
  add('기록',[['시각','이름','한 일','PART-NO','수량 묶음','입력값','LOT-NO','메모'],...Object.values(H).sort((a,b)=>a.t-b.t).map(h=>[new Date(h.t).toLocaleString('ko-KR'),nm(h.u),h.a,byId[h.i]?.p||lots[h.l]?.it.p||'',h.q??'',h.n??'',h.l||'',h.w||''])],[22,12,14,30,10,8,22,40]);
  if(fbs().length)add('의견',[['쓰기 어땠나요','불편한 점','하고 싶은 말'],...fbs().map(x=>[FE[x.e]||'',Object.values(x.b||{}).map(i=>FB[i]).join(', '),x.w||''])],[14,60,60]);
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})]));a.download=`재고조사 결과_${cur.name.replace(/[:\/]/g,'.')}.xlsx`;document.body.append(a);a.click();a.remove()}

// ================= 관리자 대시보드. 조사 결과가 들어올 때마다 자동으로 바뀜
let dhtml='',bkt=0,bkGap=10000;const dop=new Set(); // 펼쳐 둔 칸은 새로 그려도 그대로 둠
const pct=(a,b)=>b?Math.floor(a/b*100):0,hm=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
function dash(){
  calc();const D=diffs(),n=k=>D.filter(x=>x[0]===k).length,is=s=>items.filter(i=>i.st.s===s),dn1=items.filter(i=>FIN(i.st.s)).length,per={},P=u=>per[u]??={l:0,g:0,t:0};
  for(const l in S.l||{}){const m=S.l[l],x=P(m.u);x.l++;x.t=Math.max(x.t,m.t||0)}for(const g in S.c||{})for(const u in S.c[g]){const x=P(u);x.g++;x.t=Math.max(x.t,S.c[g][u].t||0)}for(const l in S.z||{}){const x=P(S.z[l].u);x.t=Math.max(x.t,S.z[l].t||0)}
  const go=(i,t)=>`<li><i><b>${esc(i.p)}</b><br><span class="mut">${t}</span></i>${i.st.by.map(who).join(' ')}${me?`<button data-i="${esc(i.id)}">보기</button>`:''}</li>`,
    det=(k,t,h)=>`<details data-do="${k}"${dop.has(k)?' open':''}><summary>${t}</summary>${h}</details>`,row=(t,a,b,x='')=>`<div class="dr"><span>${esc(t)}</span><em>${num(a)} / ${num(b)}${x}</em><div class="bar"><i style="width:${pct(a,b)}%"></i></div></div>`,
    cell=(s,a,t)=>`<div class="${a.length?s:''}"><b>${num(a.length)}</b>${t}</div>`;
  const m=mcEv(),g={};for(const k in m)(g[dong(k)]??=[]).push(k);const ids=[...new Set([...team().map(x=>x[0]),...Object.keys(U())])],todo=is('todo'),part=is('part'),scan=is('scan');
  return`<h3 id="d1">진행 현황</h3><p>${esc(cur.name)} · ${items.length}개 중 ${dn1}개 끝남${cur.end?' · <b>마감됨</b>':''}</p>
<div class="dp"><b>${pct(dn1,items.length)}%</b><div class="bar"><i style="width:${pct(dn1,items.length)}%"></i></div></div>
<div class="dt">${cell('tn',todo,'미조사')}${cell('tp',part,'조사 중')}${cell('ts',scan,'차이 확인 필요')}<div class="td"><b>${num(dn1)}</b>완료</div></div>
<div class="dg2"><section><h4>구분별 완료 품목</h4>${KN.map(k=>{const a=items.filter(i=>i.k===k);return a.length?row(k,a.filter(i=>FIN(i.st.s)).length,a.length):''}).join('')}</section>
<section><h4>투입중 확인 (동별 LOT)</h4>${Object.keys(g).sort((a,b)=>(a==='동 미정')-(b==='동 미정')||byN(a,b)).map(d=>{const L=g[d].flatMap(k=>m[k]);return row(dn(d),L.length-left(L),L.length)+det('mc'+d,`${esc(dn(d))} 설비 ${g[d].length}대 보기`,`<ul>${g[d].sort(byN).map(k=>`<li><i>${esc(k)}</i><b class="${m[k].length&&left(m[k])?'nl':''}">${m[k].length?leftT(m[k]):'투입 없음'}</b></li>`).join('')}</ul>`)}).join('')||'<p>투입중인 LOT이 없습니다.</p>'}</section></div>
<h3 id="d2">확인 필요</h3><div class="box">차이 확인할 품목 <b>${scan.length}</b><br>실물 없음 <b>${n('실물 없음')}</b> · 전산 없음 <b>${n('전산 없음')}</b> · 태그 못 읽음 <b>${n('태그 못 읽음')}</b> · 수량 다름 <b>${n('수량 다름')}</b><br>투입중 확인 남음 <b>${items.reduce((a,i)=>a+i.st.rl,0)}</b> · 투입중인데 없음 <b>${n('투입중인데 없음')}</b> · 투입중 수량 다름 <b>${n('투입중 수량 다름')}</b></div>
${scan.length?det('scan',`차이 확인할 품목 ${scan.length}개`,`<ul>${scan.map(i=>go(i,`${i.st.need}개 중 ${i.st.got}개 확인`)).join('')}</ul>`):''}
${D.length?det('diff',`불일치 목록 ${D.length}건`,`<div class="sc"><table class="adm"><tr><th>차이</th><th>품번</th><th>LOT</th><th>전산</th><th>실물</th><th>확인한 사람</th></tr>${D.map(x=>`<tr><td>${esc(x[0])}</td><td>${esc(x[2])}</td><td>${esc(x[4])}</td><td>${x[5]===''?'':num(x[5])}</td><td>${x[6]===''?'':num(x[6])}</td><td>${esc(x[8])}</td></tr>`).join('')}</table></div>`):''}
${todo.length+part.length?det('todo',`아직 안 끝난 품목 ${todo.length+part.length}개`,`<ul>${[...part.map(i=>[i,'조사 중']),...todo.map(i=>[i,'미조사'])].map(([i,t])=>go(i,`${esc(i.k)} · ${t}${i.st.rl?` · 투입중 ${i.st.rl}개 남음`:''}`)).join('')}</ul>`):''}
${calls()}<h3 id="d3">조사자별</h3><div class="sc"><table class="adm"><tr><th>이름</th><th>조사 건수</th><th>확인한 LOT</th><th>마지막 조사</th><th>지금</th></tr>${ids.map(u=>{const x=U()[u],on=x&&now()-x.t<180000;return`<tr><td>${who(u)}</td><td>${per[u]?.g||0}</td><td>${per[u]?.l||0}</td><td>${per[u]?.t?hm(per[u].t):'-'}</td><td>${on?`<b class="on">접속 중</b>${byId[x.i]?`<br>${esc(byId[x.i].p)}`:''}`:x?.t?hm(x.t)+' 접속':x?'나감':'접속 안 함'}</td></tr>`}).join('')}</table></div>`}
function dashUI(){const B=$('dash');if(!B||!cur)return;const h=dash();if(h!==dhtml||!B.firstChild){if(!bkt)bkt=setTimeout(()=>{bkt=0;bkUI()},bkGap);dhtml=h;const y=scrollY;B.innerHTML=h;scrollTo(0,y)}}
document.addEventListener('toggle',e=>{const k=e.target.dataset?.do;if(k)e.target.open?dop.add(k):dop.delete(k)},true);
const dmenu=()=>`<nav class="dm">${[['d1','진행 현황'],['d2','확인 필요'],['d3','조사자별'],['d4','엑셀·마감'],['d5','백업·복원'],['d6','설정'],...(pub?[['d7','접속한 휴대폰']]:[])].map(([k,t])=>`<button data-go="${k}">${t}</button>`).join('')}</nav>`;

// ================= 백업과 복원 (관리자 화면에서만 씀)
// 서버: cfg0/<조사> = 복원하면서 명단·설정을 바꿨을 때 그 전 것. bk/<조사> = 마지막 백업 기록, past/<조사> = 새로 시작하기 전의 지난 조사 (재고·결과·사진은 원래 자리에 그대로 있음)
const BKV=1,BKG=['u','c','l','z','x','m','g','f'];
// 결과가 바뀌었는지 비교하는 값. 접속 시간(u)은 빼고, 칸 순서가 달라도 같은 값이 나옴
const canon=v=>{if(!v||typeof v!=='object')return JSON.stringify(v);const a=[];for(const k of Object.keys(v).sort()){const x=v[k]==null?'':canon(v[k]);if(x&&x!=='{}')a.push(JSON.stringify(k)+':'+x)}return`{${a.join()}}`}; // 빈 칸은 서버가 저장하지 않으므로 뺌
// 다섯 가지를 따로 비교해서 무엇이 바뀌었는지 알려 줌. 작업 기록과 사진은 한 번 쓰면 고치지 않고 지우거나 새로 넣기만 하므로 번호 목록으로 비교함
const BKP={s:'조사 결과',t:'재고',h:'작업 기록',p:'훼손 사진',c:'명단·설정'},cfgOf=g=>({users:g?.users||[],mst:g?.mst||{},dong:g?.dong||[],mcs:g?.mcs||[]}),same=(a,b)=>canon(a)===canon(b);
const bkSig=async d=>{const s={...(d.s||{})};delete s.u;const f=async x=>(await sha(x)).slice(0,20),k=o=>Object.keys(o||{}).sort().join();
  return{s:await f(canon(s)+!!d.end),t:await f(JSON.stringify(JSON.parse(d.stock||'[]'))),h:await f(k(d.h)),p:await f(k(d.pic)),c:await f(canon(cfgOf(d.cfg)))}};
const bkCh=(a,b)=>Object.keys(BKP).filter(k=>a?.[k]!==b[k]).map(k=>BKP[k]);
// 내용은 빼고 번호만 받음 (사진을 다 받지 않아도 됨)
const keys=async p=>{if(conn.demo)return await getp(p)||{};return await rq(p,null,'?shallow=true')||{}};
// 서버의 지금 상태. full이면 작업 기록 내용까지
async function bkLook(full,i=cur.sid,past){const[c,stock,s,h,pic,g]=await Promise.all([getp('cur'),getp('stock/'+i),getp('s/'+i),full?getp('h/'+i):keys('h/'+i),keys('pic/'+i),getp('cfg')]);
  if(!past)curSame(c);if(!stock)throw Error('서버에서 재고를 읽지 못했습니다.');return{cur:c,end:c.end,stock,s:s||{},h:h||{},pic,cfg:g||{}}}
const bkN=(s,st)=>({r:(()=>{try{return JSON.parse(st).length}catch{return 0}})(),c:Object.keys(s?.c||{}).length,l:Object.keys(s?.l||{}).length,z:Object.keys(s?.z||{}).length,x:Object.keys(s?.x||{}).length,p:Object.values(s?.x||{}).filter(x=>x.p).length});
const bkHas=s=>['c','l','z','x','m','f'].some(k=>s?.[k]&&Object.keys(s[k]).length);
const bkT=t=>new Date(t).toLocaleString('ko-KR',{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});
const bkTxt=n=>`재고 LOT <b>${num(n.r)}개</b> · 수량 입력 <b>${num(n.c)}칸</b> · 확인한 LOT <b>${num(n.l)}개</b> · 실물 없음 <b>${num(n.z)}개</b> · 바코드 훼손 <b>${num(n.x)}개</b> (사진 ${num(n.p)}장)`;
// 다른 관리자가 이미 다른 조사로 바꿨으면 멈춤
const curSame=c=>{if((c?.sid||'')!==(cur?.sid||''))throw Error('그 사이 다른 조사로 바뀌었습니다. "새로 보기"를 누르고 다시 하세요.')};
let bkBusy=false;const bkErr=e=>e.status||/TypeError|AbortError/.test(e.name)?'인터넷 연결을 확인해 주세요.':e.message;

// 서버에 있는 지금 조사를 통째로 읽음. 화면이 아니라 서버 것을 백업해야 모두의 결과가 들어감
// 다 받은 뒤 서버를 한 번 더 읽어, 받는 동안 바뀐 것이 있으면 다시 받음. 세 번 해도 계속 바뀌면 최신 백업으로 기록하지 않음
async function bkRead(say=()=>{}){const got={};
  for(let n=1;;n++){const d=await bkLook(1),pic={},ks=[...new Set([...Object.keys(d.pic),...Object.keys(d.s.x||{}).filter(k=>d.s.x[k].p)])];let miss=0;
    for(let i=0;i<ks.length;i++){const k=ks[i];if(!got[k]){say(`사진 ${i+1} / ${ks.length}장 받는 중입니다`);got[k]=await getp(`pic/${d.cur.sid}/${k}`)}if(got[k])pic[k]=got[k];else miss++}
    const r={...d,pic,miss},sig=await bkSig(r),ch=bkCh(sig,await bkSig(await bkLook()));if(!ch.length||n===3)return{...r,sig,ch};say('받는 동안 자료가 바뀌어 다시 받는 중입니다')}}
async function bkFile(done){
  if(bkBusy)return;if(!cur)return toast('백업할 조사가 없습니다','bad');
  if(out.length||pq.length)return toast('아직 보내는 중인 것이 있습니다. 위에 "저장됨"이 나오면 다시 누르세요','bad');
  bkBusy=true;toast('백업 파일을 만드는 중입니다');
  try{const d=await bkRead(t=>toast(t)),body={cur:d.cur,cfg:cfgOf(d.cfg),stock:d.stock,s:d.s,h:d.h,pic:d.pic},at=now();
    const z=x=>String(x).padStart(2,'0'),n=new Date(at),name=`${d.ch.length?'재고조사중간자료_':'재고조사백업_'}${n.getFullYear()}-${z(n.getMonth()+1)}-${z(n.getDate())}_${z(n.getHours())}${z(n.getMinutes())}${z(n.getSeconds())}.json`;
    const text=JSON.stringify({app:'stock-count-backup',v:BKV,at,...(d.ch.length?{mid:1}:{}),sum:await sha(canon(body)),body}),cn=bkN(d.s,d.stock);
    const save=()=>{const a=document.createElement('a'),u=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)};
    const moved=()=>dlg(`<h2>최신 백업으로 기록하지 않았습니다</h2><p>받는 동안 다른 조사자가 계속 저장하고 있습니다. (바뀐 것: ${d.ch.join(', ')})</p><p>파일 <b>${esc(name)}</b>은 받는 중간의 자료라서 참고용입니다. 조사자들이 잠깐 멈추거나 마감한 뒤 다시 백업하세요.</p>`,[['다시 백업하기','g',()=>setTimeout(()=>bkFile(done),50)],['닫기','',()=>{}]]),ask=()=>dlg(`<h2>백업 파일이 저장됐나요?</h2><p>다운로드 폴더에 <b>${esc(name)}</b> 파일이 있는지 확인하세요.</p><p>${bkTxt(cn)}</p>${d.miss?`<p><b>사진 ${d.miss}장은 아직 서버에 없습니다.</b> 찍은 휴대폰을 인터넷에 연결한 뒤 다시 백업하세요.</p>`:''}`,[['저장됨 확인','g',async()=>{try{await patch({[`bk/${d.cur.sid}`]:{t:at,sig:d.sig,n:cn,...(d.miss?{miss:d.miss}:{})}});toast('백업을 기록했습니다','ok');bkUI();done&&setTimeout(done,50)}catch{toast('백업 기록을 저장하지 못했습니다. 다시 해 주세요','bad')}}],['파일 다시 받기','',()=>{save();setTimeout(ask,50)}],['저장 안 됨','',()=>{}]]);
    save();d.ch.length?moved():ask()}
  catch(e){toast('백업하지 못했습니다. '+bkErr(e),'bad')}
  finally{bkBusy=false}}

// 지금 서버 상태가 마지막 백업과 같은가: none 결과 없음, ok 같음, old 바뀜, no 백업 없음
// 화면 표시는 이미 받아 둔 결과로 비교하고(통신량 절약), 새로 시작할 때는 서버에서 다시 받아 비교함
async function bkState(mine){const[d,b]=await Promise.all([mine?Promise.all([keys('h/'+cur.sid),keys('pic/'+cur.sid)]).then(([h,pic])=>({s:S,stock:JSON.stringify(stock),end:cur.end,h,pic,cfg})):bkLook(),getp('bk/'+cur.sid)]);
  const ch=b?bkCh(b.sig,await bkSig(d)):[];return{b,ch,n:bkN(d.s,d.stock),k:!bkHas(d.s)&&!Object.keys(d.h).length&&!Object.keys(d.pic).length?'none':!b?'no':b.miss||ch.length?'old':'ok'}}
// 처음부터 새로 시작하기 전에 반드시 거침. 확인창을 열 때 한 번, "시작하기"를 누른 뒤 바꾸기 직전에 한 번 더 봄
const bkWait=()=>{if(out.length||pq.length)throw Error('아직 보내는 중인 것이 있습니다. 위에 "저장됨"이 나오면 다시 하세요.')};
function bkNeed(r,next){dlg(`<h2>먼저 백업하세요</h2><p>${r.k==='no'?'지금 조사는 아직 백업하지 않았습니다.':r.b.miss?`마지막 백업에 사진 ${r.b.miss}장이 빠져 있습니다. 찍은 휴대폰을 인터넷에 연결한 뒤 다시 백업하세요. 사진을 살릴 수 없으면 그 바코드 훼손 기록을 지우고 백업하세요.`:`마지막 백업(${bkT(r.b.t)}) 뒤에 바뀐 내용이 있습니다. (${r.ch.join(', ')})`} 백업해야 새로 시작할 수 있습니다.</p><p>${bkTxt(r.n)}</p>`,[['백업 파일 받기','g',()=>bkFile(next)],['취소','',()=>{}]])}
async function bkGate(next){if(!cur)return next();let r;try{bkWait();r=await bkState()}catch(e){return toast(bkErr(e),'bad')}
  if(r.k==='none'||r.k==='ok')next();else bkNeed(r,next)}
// 새 재고를 먼저 올려 두고, 서버의 백업 상태를 마지막으로 확인한 다음 바로 바꿈. 그 사이가 짧을수록 다른 사람 입력과 겹치지 않음
async function bkFresh(c,rows,addCfg,again){let sw=false;const k='stock/'+c.sid,drop=()=>patch({[k]:null}).catch(()=>{});
  try{bkWait();toast('올리는 중입니다');await patch({[k]:JSON.stringify(rows)});const o=await bkPast({cur:c});addCfg(o);bkWait();
    if(cur){const r=await bkState();if(r.k!=='none'&&r.k!=='ok'){drop();return bkNeed(r,again)}}else curSame(await getp('cur'));
    sw=true;await patch(o);page='admin';await load(c);draw(1);toast('시작했습니다','ok')}
  catch(e){if(!sw)drop();dlg(`<h2>새로 시작하지 못했습니다</h2><p>${esc(bkErr(e))} ${sw?'바뀌었는지 확인하지 못했습니다. 연결된 뒤 "새로 보기"를 눌러 확인하세요.':'지금 조사는 바뀌지 않았습니다.'}</p>`,[['확인','p',()=>{}]])}}
// 새로 시작하는 순간이나 그 뒤에 늦게 도착한 결과는 지난 조사 자리에 저장됨. 하루 동안 백업과 비교해 알려 줌
const late={};async function bkLate(L){for(const[k,v]of L){if(now()-v.t>864e5||now()-(late[k]?.t||0)<60000)continue;late[k]={...late[k],t:now()};
  try{const[d,b]=await Promise.all([bkLook(0,k,1),getp('bk/'+k)]);late[k].x=b?bkCh(b.sig,await bkSig({...d,end:v.c.end})).filter(x=>x!==BKP.c):bkHas(d.s)?[BKP.s]:[]}catch{late[k].t=0}}}

// 지금 조사를 지난 조사로 옮김. 사진은 용량이 커서 최근 3번 것만 서버에 둠. 그보다 오래된 것도 백업에 모두 들어 있을 때만 지움
async function bkPast(o,skip){if(!cur)return o;const p=await getp('past')||{},s=await getp('s/'+cur.sid),st=await getp('stock/'+cur.sid);
  o['past/'+cur.sid]={c:cur,t:now(),n:bkN(s,st)};
  for(const[k,v]of Object.entries(p).filter(([k])=>k!==skip&&k!==cur.sid).sort((a,b)=>b[1].t-a[1].t).slice(2))if(!v.np&&v.n?.p){
    const[b,pic]=await Promise.all([getp('bk/'+k),keys('pic/'+k)]);if(b&&!b.miss&&b.sig?.p===(await bkSig({pic})).p){o['pic/'+k]=null;o[`past/${k}/np`]=1}}return o}
// 지난 명단·설정이 지금과 다르면 어느 쪽을 쓸지 고르게 함. 바꾸기 전 것은 cfg0에 남겨 되돌릴 수 있음
function cfgAsk(old,g,t,f){const a=old&&cfgOf(old),b=cfgOf(g),d=(k,n)=>same(a[k],b[k])?'':n;if(!a||!a.users.length||same(a,b))return['',[[t,'p',()=>f(false)]]];
  if(!b.mst.list)return['<p>서버에 명단과 설정이 없어 백업에 있는 것으로 함께 복원합니다.</p>',[[t,'p',()=>f(true)]]];
  return[`<div class="box wa"><b>명단이나 설정이 지금과 다릅니다.</b><br>다른 것: ${[d('users',`명단(지금 ${b.users.length}명, 그때 ${a.users.length}명)`),d('mst','품목기준'),d('dong','설비별 동'),d('mcs','설비 목록')].filter(Boolean).join(', ')}</div>`,[[`${t}<small>명단·설정은 지금 그대로</small>`,'p',()=>f(false)],[`명단·설정까지 ${t}`,'',()=>f(true)]]]}
const cfgPut=(o,x,g)=>{const a=cfgOf(x);for(const k in a)o['cfg/'+k]=a[k];if(cur&&g?.mst)o['cfg0/'+cur.sid]=cfgOf(g)};
async function bkBack(sid){
  try{const[p,old,g]=await Promise.all([getp('past/'+sid),getp('cfg0/'+sid),getp('cfg')]);if(!p||!await getp('stock/'+sid))return toast('이 조사의 재고가 서버에 없습니다. 백업 파일로 복원하세요','bad');
    const[ct,cb]=cfgAsk(old,g,'되돌리기',async all=>{try{const c={...p.c,rev:(p.c.rev||0)+1},o=await bkPast({cur:c},sid);o['past/'+sid]=null;if(all){cfgPut(o,old,g);o['cfg0/'+sid]=null}curSame(await getp('cur'));await patch(o);page='admin';await load(c);draw(1);toast('되돌렸습니다','ok')}catch(e){toast('되돌리지 못했습니다. '+bkErr(e),'bad')}});
    dlg(`<h2>이 조사로 되돌릴까요?</h2><p><b>${esc(p.c.name)}</b> 조사로 모든 휴대폰이 바뀝니다.</p><p>${bkTxt(p.n)}</p>${p.np?'<p>사진은 오래되어 서버에서 지워졌습니다. 사진이 필요하면 백업 파일로 복원하세요.</p>':''}${cur?`<p>지금 조사(${esc(cur.name)})는 지워지지 않고 "지난 조사"에 남습니다.</p>`:''}${ct}`,[...cb,['취소','',()=>{}]])}
  catch{toast('인터넷 연결을 확인해 주세요','bad')}}

// 파일이 잘리거나 실수로 바뀌지 않았는지 확인. 검사값은 손상을 찾는 용도이고, 일부러 고친 파일을 막는 보안 기능은 아님
async function bkCheck(text){let d;const no=t=>{throw Error(t)};try{d=JSON.parse(text)}catch{no('파일이 잘렸거나 백업 파일이 아닙니다.')}
  if(d?.app!=='stock-count-backup'||!d.body)no('재고조사 백업 파일이 아닙니다.');if(d.v>BKV)no('더 새로운 버전에서 만든 파일입니다. 화면을 닫았다가 다시 열어 주세요.');
  const b=d.body;if(d.sum!==await sha(canon(b)))no('파일 내용이 바뀌었거나 손상됐습니다. 다른 백업 파일을 고르세요.');
  const key=(o,n)=>{if(o&&typeof o==='object'&&n<6)for(const k in o){if(/[.#$[\]\/"'<>&`]/.test(k))no('파일에 잘못된 값이 있습니다.');key(o[k],n+1)}};key(b.s,0);key(b.h,0);key(b.pic,0);
  if(typeof b.stock!=='string'||!Array.isArray(JSON.parse(b.stock))||!b.cur?.name||Object.keys(b.s).some(k=>!BKG.includes(k))||Object.values(b.s.c||{}).some(c=>Object.values(c).some(x=>typeof x.n!=='number'))||Object.values(b.pic).some(p=>!/^data:image\/jpeg;base64,[\w+/=]+$/.test(p)))no('백업 파일의 형식이 맞지 않습니다.');
  return d}
async function bkRestore(f){if(!f||bkBusy)return;if(out.length||pq.length)return toast('아직 보내는 중인 것이 있습니다. 위에 "저장됨"이 나오면 다시 하세요','bad');let d;try{d=await bkCheck(await f.text())}catch(e){return dlg(`<h2>복원할 수 없습니다</h2><p>${esc(e.message)}</p>`,[['확인','p',()=>{}]])}
  const b=d.body,n=bkN(b.s,b.stock);let g;try{g=await getp('cfg')}catch(e){return toast(bkErr(e),'bad')}
  const[ct,cb]=cfgAsk(b.cfg,g,'복원하기',all=>bkWrite(d,g,all));
  dlg(`<h2>이 백업으로 복원할까요?</h2><p><b>${esc(b.cur.name)}</b> 조사 · ${bkT(d.at)}에 백업</p>${d.mid?'<p><b>조사 중에 받은 중간 자료입니다.</b> 빠진 내용이 있을 수 있습니다.</p>':''}<p>${bkTxt(n)}</p><p>모든 휴대폰이 이 조사로 바뀝니다.${cur?` 지금 조사(${esc(cur.name)})는 지워지지 않고 "지난 조사"에 남습니다.`:''}</p>${ct}`,[...cb,['취소','',()=>{}]])}
// 새 자리에 먼저 다 쓰고, 재고·결과·작업 기록·사진을 모두 다시 읽어 파일과 같을 때만 마지막에 바꿈. 중간에 끊기거나 하나라도 다르면 지금 조사는 그대로임
async function bkWrite(d,g,all){const b=d.body,n=bkN(b.s,b.stock),sid=rid(10),old='지금 조사는 바뀌지 않았습니다.';let sw=false;bkBusy=true;
  try{const c={...b.cur,sid,rev:0,at:b.cur.at||d.at,name:/ \(복원\)$/.test(b.cur.name)?b.cur.name:b.cur.name+' (복원)'};toast('복원하는 중입니다. 화면을 닫지 마세요');
    const base={['stock/'+sid]:b.stock};if(Object.keys(b.s).length)base['s/'+sid]=b.s;if(Object.keys(b.h).length)base['h/'+sid]=b.h;await patch(base);
    const ps=Object.keys(b.pic);for(let i=0;i<ps.length;i++){toast(`사진 ${i+1} / ${ps.length}장 넣는 중입니다`);await patch({[`pic/${sid}/${ps[i]}`]:b.pic[ps[i]]})}
    toast('빠진 것이 없는지 확인하는 중입니다');const bad=[],[st2,s2,h2,pk]=await Promise.all([getp('stock/'+sid),getp('s/'+sid),getp('h/'+sid),keys('pic/'+sid)]);
    if(st2!==b.stock)bad.push('재고');if(!same(s2||{},b.s))bad.push('조사 결과');if(!same(h2||{},b.h))bad.push('작업 기록');
    let pm=Object.keys(pk).length!==ps.length;for(let i=0;i<ps.length&&!pm;i++){toast(`사진 ${i+1} / ${ps.length}장 확인하는 중입니다`);pm=await getp(`pic/${sid}/${ps[i]}`)!==b.pic[ps[i]]}if(pm)bad.push('훼손 사진');
    if(bad.length)throw Error(`파일과 다르게 저장된 것이 있습니다: ${bad.join(', ')}. ${old}`);
        const o=await bkPast({cur:c});if(all)cfgPut(o,b.cfg,g);o['bk/'+sid]={t:d.at,sig:await bkSig({...b,end:c.end}),n};
    curSame(await getp('cur'));sw=true;await patch(o);const[c2,g2]=await Promise.all([getp('cur'),getp('cfg')]);if(c2?.sid!==sid||all&&!same(cfgOf(g2),cfgOf(b.cfg)))throw Error('바꾼 결과가 다릅니다. "새로 보기"를 누르고 확인하세요.');
    page='admin';await load(c);draw(1);toast(all?'명단·설정까지 복원했습니다':'복원했습니다','ok')}
  catch(e){ // 아직 바꾸기 전이면 쓰다 만 새 자리만 치움. 바꾸는 중이었으면 이미 쓰이고 있을 수 있으므로 건드리지 않음
    if(!sw)patch({['stock/'+sid]:null,['s/'+sid]:null,['h/'+sid]:null,['pic/'+sid]:null}).catch(()=>{});
    const m=bkErr(e);dlg(`<h2>복원하지 못했습니다</h2><p>${esc(m)}${m.includes('조사')||m.includes('새로 보기')?'':sw?' 바뀌었는지 확인하지 못했습니다. 연결된 뒤 "새로 보기"를 눌러 확인하세요.':' '+old}</p>`,[['확인','p',()=>{}]])}
  finally{bkBusy=false}}

const bkBox=()=>`<h3 id="d5">백업 및 복원</h3><div id="bkb" class="box">백업 상태를 확인하는 중입니다.</div>${cur?'<button class="full" id="bkf">백업 파일 받기</button>':''}<details id="bkd"><summary>복원하기</summary><p>실수로 새로 시작했거나 결과가 사라졌을 때만 쓰세요. 지금 조사는 지워지지 않고 "지난 조사"에 남습니다.</p><div id="bkl"></div><p><b>백업 파일로 복원</b></p><input type="file" id="bkr" accept=".json,application/json"></details>`;
async function bkUI(){const B=$('bkb');if(!B)return;if($('bkf'))$('bkf').onclick=()=>bkFile();$('bkr').onchange=e=>{const f=e.target.files[0];e.target.value='';bkRestore(f)};
  try{const[r,p]=await Promise.all([cur?bkState(1):null,getp('past')]);if($('bkb')!==B)return;
    const last=r?.b?`마지막 백업: <b>${bkT(r.b.t)}</b>`:'';
    B.className='box'+(r?.k==='ok'?' ok':r?.k==='old'||r?.k==='no'?' wa':'');
    B.innerHTML=!r?'진행 중인 조사가 없습니다.':r.k==='none'?`아직 조사한 결과가 없습니다.${last?'<br>'+last:''}`:`<b>${r.k==='ok'?'모두 백업했습니다.':r.k==='no'?'아직 백업하지 않았습니다.':r.b.miss?'지난 백업에 빠진 사진이 있습니다.':`백업 뒤에 바뀐 내용이 있습니다. (${r.ch.join(', ')})`}</b><br>${last?last+'<br>':''}${bkTxt(r.n)}`;
    const L=Object.entries(p||{}).sort((a,b)=>b[1].t-a[1].t);await bkLate(L);if($('bkb')!==B)return;$('bkl').innerHTML=L.length?`<p><b>지난 조사</b></p><ul>${L.map(([k,v])=>`<li><i><b>${esc(v.c?.name)}</b><br><span class="mut">확인한 LOT ${num(v.n?.l||0)}개 · 수량 입력 ${num(v.n?.c||0)}칸</span>${late[k]?.x?.length?`<br><b class="nl">백업 뒤에 저장된 것이 있습니다. (${late[k].x.join(', ')})</b>`:''}</i><button data-bk="${esc(k)}">되돌리기</button></li>`).join('')}</ul>`:'<p class="mut">서버에 남아 있는 지난 조사가 없습니다.</p>';
    $('bkl').onclick=e=>{const k=e.target.closest('[data-bk]')?.dataset.bk;if(k)bkBack(k)}}
  catch{if($('bkb')===B)B.textContent='백업 상태를 확인하지 못했습니다. 인터넷 연결을 확인하고 "새로 보기"를 누르세요.'}}

// ================= 시작
(async()=>{
  conn=readHash();if(!conn)return draw();if(!conn.demo)LS.set('conn',conn);
  const b=LS.get('base');if(b?.room===conn.room){cur=b.cur;cfg=b.cfg;stock=b.stock;setMe();build(stock);const s=LS.get('S');if(s?.sid===cur.sid)S=s.S}
  const o=LS.get('out');if(o?.room===conn.room)out=o.out;const bd=LS.get('bad');if(bd?.room===conn.room)bad=bd.bad;
  history.replaceState({page:'',kind:null,open:null},'');draw();if(cur){listen();if(me)hello()}flush();sendPics();watch();unbad();
  if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
