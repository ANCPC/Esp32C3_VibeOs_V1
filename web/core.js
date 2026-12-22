'use strict';
/* ===== helpers ===== */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
function h(tag,a,...kids){const e=document.createElement(tag);for(const k in a||{}){const v=a[k];if(v==null||v===false)continue;if(k==='class')e.className=v;else if(k==='style')e.style.cssText=v;else if(k==='html')e.innerHTML=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v===true?'':v);}
 for(const c of kids.flat(9))if(c!=null&&c!==false)e.append(c.nodeType?c:document.createTextNode(c));return e;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fmtB=b=>b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(2)+' MB';
const join=(d,n)=>d==='/'?'/'+n:d+'/'+n,base=p=>p.slice(p.lastIndexOf('/')+1),parent=p=>{const i=p.lastIndexOf('/');return i<=0?'/':p.slice(0,i)};
const EXT={txt:'📄',md:'📝',log:'📄',json:'🧾',csv:'📊',png:'🖼️',jpg:'🖼️',jpeg:'🖼️',gif:'🖼️',webp:'🖼️',svg:'🖼️',bmp:'🖼️',mp3:'🎵',wav:'🎵',pdf:'📕',zip:'🗜️',html:'🌐',js:'📜',c:'📜',cpp:'📜',h:'📜',py:'📜',sh:'📜',ini:'⚙️',cfg:'⚙️'};
const ext=n=>(n.includes('.')?n.split('.').pop():'').toLowerCase();
const fileIcon=n=>EXT[ext(n)]||'📄';
const TEXTX=['txt','md','log','json','csv','ini','cfg','c','cpp','h','py','sh','html','js','css','xml','yml','yaml','conf','ino'],IMGX=['png','jpg','jpeg','gif','webp','svg','bmp','ico'],AUDX=['mp3','wav'];
function uniq(name,set){if(!set.has(name))return name;const d=name.lastIndexOf('.'),st=d>0?name.slice(0,d):name,ex=d>0?name.slice(d):'';for(let i=2;i<100;i++){const c=st+' ('+i+')'+ex;if(!set.has(c))return c}return name}

/* ===== api ===== */
let TOKEN=localStorage.getItem('ctok')||'',S=null,D={},LASTLOGIN=0;
async function api(path,params={},opt={}){
 const p=new URLSearchParams(params);p.set('t',TOKEN);let url=path,init={};
 if(opt.get)url+='?'+p;else if(opt.body!==undefined){url+='?'+p;init={method:'POST',headers:{'Content-Type':'text/plain'},body:opt.body}}
 else init={method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:p.toString()};
 let r;try{r=await fetch(url,init)}catch(e){throw new Error('connection lost')}
 if(r.status===401){needLogin();throw new Error('auth')}
 let j;try{j=await r.json()}catch(e){throw new Error('bad response')}
 if(j.err)throw new Error(j.err);return j}
const G=(p,a)=>api(p,a,{get:true}),P=(p,a)=>api(p,a);
const rd=(p,dl)=>'/api/read?p='+encodeURIComponent(p)+'&t='+TOKEN+(dl?'&dl=1':'');
async function T(f){try{return await f()}catch(e){if(e.message!=='auth')toast(e.message,'err');return null}}

/* ===== toast / dialogs / menus ===== */
function toast(msg,kind='',ms=3600){const t=h('div',{class:'toast '+kind},msg);$('#toasts').append(t);setTimeout(()=>t.remove(),ms)}
function modal(title,body,btns){return new Promise(res=>{const ov=h('div',{class:'ov'});const done=v=>{ov.remove();res(v)};
 const box=h('div',{class:'dlg'},h('div',{class:'dt'},title),body,h('div',{class:'db'},btns.map(b=>h('button',{class:b.c||'',onclick:()=>done(typeof b.v==='function'?b.v():b.v)},b.t))));
 ov.append(box);document.body.append(ov);const f=$('input',box)||$('button.pri',box);f&&(f.focus(),f.select&&f.select());
 ov.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')done(null);if(e.key==='Enter'&&e.target.tagName==='INPUT'){const pb=btns.find(b=>b.c==='pri'||b.c==='dng');if(pb)done(typeof pb.v==='function'?pb.v():pb.v)}});
 ov.addEventListener('pointerdown',e=>{if(e.target===ov)done(null)})})}
async function prompt2(title,label,def='',type='text'){const i=h('input',{type,value:def});return modal(title,h('div',{},h('div',{class:'dim',style:'margin-bottom:6px'},label),i),[{t:'Cancel',v:null},{t:'OK',c:'pri',v:()=>i.value}])}
async function confirm2(title,msg,danger){return !!(await modal(title,h('div',{style:'max-width:380px'},msg),[{t:'Cancel',v:false},{t:danger?'Yes':'OK',c:danger?'dng':'pri',v:true}]))}
const alert2=(title,msg)=>modal(title,h('div',{style:'max-width:420px;white-space:pre-wrap'},msg),[{t:'OK',c:'pri',v:true}]);
const closeMenus=()=>$$('.menu').forEach(e=>e.remove());
function ctx(x,y,items){closeMenus();const m=h('div',{class:'menu'});
 const build=(box,its)=>its.forEach(it=>{if(it==='-'){box.append(h('div',{class:'sep'}));return}
  const el=h('div',{class:'mi'+(it.dis?' dis':'')},h('span',{class:'mic'},it.i||''),it.t,it.k?h('span',{class:'mk'},it.k):null,it.sub?h('span',{class:'mk'},'▸'):null);
  if(it.sub){const sm=h('div',{class:'menu sub'});build(sm,it.sub);el.append(sm)}else el.onclick=()=>{closeMenus();it.fn()};box.append(el)});
 build(m,items);document.body.append(m);const r=m.getBoundingClientRect();m.style.left=Math.max(2,Math.min(x,innerWidth-r.width-4))+'px';m.style.top=Math.max(2,Math.min(y,innerHeight-r.height-4))+'px'}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.menu'))closeMenus();if(!e.target.closest('#start,#startbtn'))$('#start').classList.remove('open'),$('#startbtn').classList.remove('on');if(!e.target.closest('#cal,#clock'))$('#cal').classList.remove('open')},true);

/* ===== window manager ===== */
const WINS=[];let zTop=10,wid=0,ACT=null;
function dragger(el,move,start,end){el.addEventListener('pointerdown',e=>{if(e.button!==0)return;if(e.target.closest('button,input'))return;e.preventDefault();e.stopPropagation();el.setPointerCapture(e.pointerId);const sx=e.clientX,sy=e.clientY,st=start&&start(e);
 const mv=ev=>move(ev.clientX-sx,ev.clientY-sy,ev,st),up=ev=>{el.removeEventListener('pointermove',mv);el.removeEventListener('pointerup',up);end&&end(ev,st)};el.addEventListener('pointermove',mv);el.addEventListener('pointerup',up)})}
function maxRect(){return{x:0,y:0,w:innerWidth,h:innerHeight-48}}
function applyMax(w){const r=maxRect(),s=w.el.style;s.left=r.x+'px';s.top=r.y+'px';s.width=r.w+'px';s.height=r.h+'px'}
function toggleMax(w){if(w.max){w.max=false;w.el.classList.remove('max');Object.assign(w.el.style,w.prev)}else{const s=w.el.style;w.prev={left:s.left,top:s.top,width:s.width,height:s.height};w.max=true;w.el.classList.add('max');applyMax(w)}focusWin(w)}
function snapTo(w,mode){const s=w.el.style;if(!w.max&&!w.snapped)w.prev={left:s.left,top:s.top,width:s.width,height:s.height};
 if(mode==='max'){w.max=false;toggleMax(w);if(!w.max)toggleMax(w);return}const r=maxRect();w.snapped=true;s.top='0px';s.height=r.h+'px';s.width=r.w/2+'px';s.left=(mode==='left'?0:r.w/2)+'px'}
function openWin(o){
 if(o.single){const ex=WINS.find(w=>w.app===o.app);if(ex){if(ex.min)minWin(ex,false);focusWin(ex);return ex}}
 const W=Math.min(o.w||640,innerWidth-8),Hh=Math.min(o.h||440,innerHeight-56),off=(WINS.length%8)*26;
 const w={id:++wid,app:o.app,min:false,max:false,onclose:o.onclose,subs:[]};
 const el=h('div',{class:'win'});el.style.cssText=`left:${Math.max(2,(innerWidth-W)/2-90+off)}px;top:${Math.max(2,(innerHeight-48-Hh)/2-30+off)}px;width:${W}px;height:${Hh}px`;
 w.el=el;w.titleEl=h('span',{class:'wt'},o.title);w.iconEl=h('span',{},o.icon||'');
 const tb=h('div',{class:'tb'},w.iconEl,w.titleEl,h('span',{class:'sp'}),h('button',{class:'wb',title:'Minimize',onclick:()=>minWin(w,true)},'–'),h('button',{class:'wb',title:'Maximize',onclick:()=>toggleMax(w)},'▢'),h('button',{class:'wb x',title:'Close',onclick:()=>closeWin(w)},'✕'));
 w.body=h('div',{class:'wbody'});el.append(tb,w.body);
 ['n','s','e','w','ne','nw','se','sw'].forEach(d=>{const r=h('div',{class:'rz '+d});el.append(r);
  dragger(r,(dx,dy,ev,s)=>{if(w.max)return;let{x,y,W,H}=s;if(d.includes('e'))W=Math.max(280,s.W+dx);if(d.includes('s'))H=Math.max(160,s.H+dy);if(d.includes('w')){W=Math.max(280,s.W-dx);x=s.x+s.W-W}if(d.includes('n')){H=Math.max(160,s.H-dy);y=Math.max(0,s.y+s.H-H)}
   Object.assign(el.style,{left:x+'px',top:y+'px',width:W+'px',height:H+'px'});w.snapped=false},()=>({x:el.offsetLeft,y:el.offsetTop,W:el.offsetWidth,H:el.offsetHeight}),()=>w.onresize&&w.onresize())});
 dragger(tb,(dx,dy,ev,s)=>{if(w.max){if(Math.abs(dx)+Math.abs(dy)<6)return;const pw=w.prev?parseFloat(w.prev.width):640;toggleMax(w);s.x=ev.clientX-pw/2;s.y=0;s.sx=ev.clientX;s.sy=ev.clientY}
   if(w.snapped){w.snapped=false;Object.assign(el.style,{width:w.prev.width,height:w.prev.height})}
   el.style.left=(s.x+(s.sx!=null?ev.clientX-s.sx:dx))+'px';el.style.top=Math.max(0,s.y+(s.sy!=null?ev.clientY-s.sy:dy))+'px';
   const sn=$('#snap'),m=ev.clientY<5?'max':ev.clientX<5?'left':ev.clientX>innerWidth-5?'right':'';s.m=m;
   if(m){const r=maxRect();sn.style.cssText=`display:block;left:${m==='right'?r.w/2:0}px;top:0;width:${m==='max'?r.w:r.w/2}px;height:${r.h}px`}else sn.style.display='none'},
  e=>{focusWin(w);return{x:el.offsetLeft,y:el.offsetTop}},(ev,s)=>{$('#snap').style.display='none';if(s&&s.m)snapTo(w,s.m);w.onresize&&w.onresize()});
 tb.addEventListener('dblclick',e=>{if(!e.target.closest('button'))toggleMax(w)});
 el.addEventListener('pointerdown',()=>focusWin(w),true);
 w.setTitle=t=>{w.titleEl.textContent=t;renderTask()};w.refresh=null;
 document.body.append(el);WINS.push(w);focusWin(w);return w}
function focusWin(w){ACT=w;el_z(w);WINS.forEach(x=>x.el.classList.toggle('act',x===w));renderTask()}
function el_z(w){w.el.style.zIndex=++zTop;if(zTop>8000){zTop=10;WINS.forEach(x=>x.el.style.zIndex=++zTop)}}
function minWin(w,on){w.min=on!==false;w.el.classList.toggle('min',w.min);if(w.min&&ACT===w)ACT=null;if(!w.min)focusWin(w);renderTask()}
function closeWin(w){if(w.onclose&&w.onclose()===false)return;w.el.remove();WINS.splice(WINS.indexOf(w),1);if(ACT===w)ACT=null;renderTask()}
function renderTask(){const t=$('#tasks');t.replaceChildren(...WINS.map(w=>h('button',{class:'tbtn open'+(w===ACT&&!w.min?' act':''),title:w.titleEl.textContent,onclick:()=>{if(w===ACT&&!w.min)minWin(w,true);else minWin(w,false)}},w.iconEl.textContent,h('span',{style:'overflow:hidden;text-overflow:ellipsis'},w.titleEl.textContent))))}
addEventListener('resize',()=>{WINS.forEach(w=>w.max&&applyMax(w));renderIcons()});

/* ===== apps registry ===== */
const APPS={
 files:{n:'File Explorer',i:'📁',o:()=>openFiles('/Desktop')},notepad:{n:'Notepad',i:'📝',o:()=>openNotepad()},terminal:{n:'Terminal',i:'⌨️',o:()=>openTerm()},
 settings:{n:'Settings',i:'⚙️',o:s=>openSettings(s)},monitor:{n:'System Monitor',i:'📈',o:()=>openMonitor()},gpio:{n:'GPIO Pins',i:'🔌',o:()=>openGpio()},
 led:{n:'LED Control',i:'💡',o:()=>openLed()},viz:{n:'Audio Visualizer',i:'🎚️',o:()=>openViz()},paint:{n:'Paint',i:'🎨',o:()=>openPaint()},
 calc:{n:'Calculator',i:'🧮',o:()=>openCalc()},trash:{n:'Recycle Bin',i:'🗑️',o:()=>openFiles('/Trash')},about:{n:'About Continuum',i:'ℹ️',o:()=>openAbout()},
 browser:{n:'Browser',i:'🌐',o:()=>openBrowser()},appmgr:{n:'App Manager',i:'🧩',o:()=>openAppMgr()}};
const openApp=(id,a)=>APPS[id]&&APPS[id].o(a);
function openFile(p){const e=ext(p);if(IMGX.includes(e))openImage(p);else if(AUDX.includes(e))openAudio(p);else if(TEXTX.includes(e)||!e)openNotepad(p);else openNotepad(p,true)}

/* ===== shared widgets ===== */
const SUBS=new Set();const HIST=[];SUBS.add(s=>{HIST.push(s.temp);if(HIST.length>180)HIST.shift()});
function sw(on,fn){const b=h('button',{class:'sw'+(on?' on':'')});b.onclick=()=>{const v=!b.classList.contains('on');b.classList.toggle('on',v);fn(v)};b.set=v=>b.classList.toggle('on',!!v);return b}
async function pickFile(o){let cur=o.dir||'/Documents';const list=h('div',{style:'height:240px;overflow:auto;border:1px solid var(--bd);border-radius:8px;min-width:min(380px,80vw)'}),pe=h('div',{class:'dim'}),nm=h('input',{type:'text',value:o.name||'',placeholder:o.save?'file name':'selected file'});
 const row=(ic,t,fn,dbl)=>h('div',{class:'net',onclick:fn,ondblclick:dbl},ic,t);
 async function load(p){const r=await T(()=>G('/api/ls',{p}));if(!r)return;cur=r.p;pe.textContent=cur;list.replaceChildren(...[cur!=='/'?row('⬆️','..',()=>load(parent(cur))):null,...r.items.sort((a,b)=>b.d-a.d||a.n.localeCompare(b.n)).filter(i=>!o.imgs||i.d||IMGX.includes(ext(i.n))).map(i=>row(i.d?'📁':fileIcon(i.n),i.n,()=>{if(!i.d)nm.value=i.n},()=>{if(i.d)load(join(cur,i.n));else{nm.value=i.n;const b=$('.ov button.pri');b&&b.click()}}))])}
 const body=h('div',{style:'display:flex;flex-direction:column;gap:8px'},pe,list,nm);setTimeout(()=>load(cur),0);
 return modal(o.title||(o.save?'Save as':'Open'),body,[{t:'Cancel',v:null},{t:o.save?'Save':'Open',c:'pri',v:()=>nm.value.trim()?join(cur,nm.value.trim()):null}])}
function ledPanel(){const modes=[['Auto (PC decides)',-1],['Idle comet',1],['Music',2],['Off',3],['Solid colour',4],['Passthrough',0]],box=h('div',{style:'display:flex;flex-direction:column;gap:12px'}),btns=h('div',{style:'display:flex;flex-wrap:wrap;gap:6px'});
 const mb=modes.map(([t,m])=>h('button',{onclick:async()=>{await T(()=>P('/api/led',m<0?{ov:0}:{ov:1,mode:m}))}},t));btns.append(...mb);
 const col=h('input',{type:'color',value:'#ff64c8',style:'width:60px;height:34px;padding:0;border:0;background:none'}),br=h('input',{type:'range',min:0,max:255,value:255}),info=h('div',{class:'dim'});let t1=0,t2=0;
 col.oninput=()=>{clearTimeout(t1);t1=setTimeout(()=>{const v=parseInt(col.value.slice(1),16);T(()=>P('/api/led',{r:v>>16,g:(v>>8)&255,b:v&255}))},120)};
 br.oninput=()=>{clearTimeout(t2);t2=setTimeout(()=>T(()=>P('/api/led',{br:br.value})),120)};
 box.append(h('div',{class:'card'},h('div',{class:'dim'},'Mode'),btns),h('div',{class:'card'},h('div',{class:'row'},h('span',{},'Solid colour'),col),h('div',{class:'dim'},'Brightness'),br),info,h('div',{class:'dim'},'These are the same commands your PC program sends over USB — the PC app can still take over at any time.'));
 let init=false;box.update=s=>{const names=['Passthrough','Idle comet','Music','Off','Solid'];info.textContent=`Now: ${names[s.mode]}${s.ov?' (manual)':' (auto)'}  ·  ${s.lock?'LOCKED DOWN (too hot)':'thermal OK'}`;
  mb.forEach((b,i)=>{const m=modes[i][1];b.className=(m<0?!s.ov:(s.ov&&s.fm===m))?'pri':''});if(!init){init=true;col.value='#'+s.rgb.map(x=>x.toString(16).padStart(2,'0')).join('');br.value=s.br}};return box}



/* ===== app loader: every built-in app is its own file, fetched on first use ===== */
const IMPL={},LOADING={};let APPINST=null;
async function loadApp(id){if(IMPL[id])return;if(!LOADING[id])LOADING[id]=(async()=>{const r=await fetch('/apps/'+id+'.js');if(!r.ok)throw new Error('app file missing: '+id);const code=await r.text();(0,eval)(code+'\n//# sourceURL=/apps/'+id+'.js')})();
 try{await LOADING[id]}catch(e){delete LOADING[id];throw e}}
const SINGLE=new Set(['monitor','gpio','led','viz','settings','about','browser','appmgr']);
function runApp(id,...a){const ex=SINGLE.has(id)&&WINS.find(w=>w.app===id);if(ex){minWin(ex,false);focusWin(ex);ex.reopen&&ex.reopen(...a);return ex}
 if(IMPL[id])return IMPL[id](...a);return loadApp(id).then(()=>IMPL[id](...a)).catch(e=>{toast(e.message,'err')})}
const openFiles=(...a)=>runApp('files',...a),openNotepad=(...a)=>runApp('notepad',...a),openTerm=()=>runApp('terminal'),openSettings=(...a)=>runApp('settings',...a),openMonitor=()=>runApp('monitor'),
 openGpio=()=>runApp('gpio'),openLed=()=>runApp('led'),openViz=()=>runApp('viz'),openPaint=()=>runApp('paint'),openCalc=()=>runApp('calc'),openImage=(...a)=>runApp('image',...a),
 openAudio=(...a)=>runApp('audio',...a),openAbout=()=>runApp('about'),openBrowser=(...a)=>runApp('browser',...a),openAppMgr=(...a)=>runApp('appmgr',...a);
async function installApp(src){await loadApp('appmgr');return APPINST.install(src)}
async function uploadTo(p,blob,name){const fd=new FormData();fd.append('file',blob,name||base(p));const r=await fetch('/api/upload?p='+encodeURIComponent(p)+'&t='+TOKEN,{method:'POST',body:fd});const j=await r.json();if(j.err)throw new Error(j.err);return true}
async function refreshUserApps(){Object.keys(APPS).filter(k=>k[0]==='u'&&k[1]===':').forEach(k=>delete APPS[k]);let r=null;try{r=await G('/api/ls',{p:'/Apps'})}catch(e){}if(!r)return;
 for(const it of r.items.filter(i=>i.d)){let m={};try{const x=await fetch(rd('/Apps/'+it.n+'/app.json'));if(x.ok)m=await x.json()}catch(e){}
  const man=Object.assign({name:it.n,icon:'🧩',entry:'index.html',w:640,h:440,perms:[],version:''},m,{dir:it.n});APPS['u:'+it.n]={n:man.name,i:man.icon,user:true,man,o:()=>runApp('uapp',man)}}
 buildStart&&buildStart();WINS.forEach(x=>x.onAppsChanged&&x.onAppsChanged())}

/* ===== desktop config ===== */
const DEFD=()=>({wall:{g:0},acc:'#4aa3ff',light:0,isz:1,pos:{},apps:['files','terminal','settings','browser','appmgr','monitor','trash'],perms:{},fview:'icons'});
const WALLS=[['Continuum','radial-gradient(1200px 700px at 18% 12%,#4636b788,transparent),radial-gradient(900px 600px at 88% 82%,#0e8fb566,transparent),linear-gradient(160deg,#0b1030,#1d0f40)'],
 ['Aurora','radial-gradient(900px 600px at 72% 18%,#16c79a77,transparent),radial-gradient(1000px 700px at 12% 88%,#5b3cc477,transparent),linear-gradient(#07131f,#0b1d2e)'],
 ['Sunset','linear-gradient(170deg,#2b1055 0%,#7a2f7a 45%,#e0566a 80%,#ffb36b 100%)'],['Midnight','linear-gradient(160deg,#04060d,#0e1530)'],
 ['Forest','radial-gradient(900px 600px at 30% 20%,#2f8f5a66,transparent),linear-gradient(160deg,#07140e,#0f2a1c)'],['Slate','linear-gradient(160deg,#323b4a,#141922)'],['Paper','linear-gradient(160deg,#eef2fa,#c9d4e8)']];
let saveT=0;function saveDesk(){clearTimeout(saveT);saveT=setTimeout(()=>T(()=>api('/api/desk',{},{body:JSON.stringify(D)})),500)}
function applyTheme(){document.body.classList.toggle('light',!!D.light);document.documentElement.style.setProperty('--acc',D.acc||'#4aa3ff');document.documentElement.style.setProperty('--is',D.isz||1);
 const w=$('#wall');if(D.wall&&D.wall.img){w.style.background=`url("${rd(D.wall.img)}") center/cover`}else w.style.background=WALLS[(D.wall&&D.wall.g)||0][1]}

/* ===== desktop icons ===== */
let ICONS=[],SELK=new Set(),DRAG=null,CLIP=null,DESKITEMS=[],trashFull=false;
async function refreshDesktop(){const r=await T(()=>G('/api/ls',{p:'/Desktop'}));const t=await T(()=>G('/api/ls',{p:'/Trash'}));if(!r)return;trashFull=!!(t&&t.items.length);
 DESKITEMS=[...D.apps.filter(id=>APPS[id]).map(id=>({key:'app:'+id,app:id,label:APPS[id].n,icon:id==='trash'&&trashFull?'🗑️':APPS[id].i})),
  ...r.items.sort((a,b)=>b.d-a.d||a.n.localeCompare(b.n)).map(it=>({key:'/Desktop/'+it.n,path:'/Desktop/'+it.n,name:it.n,dir:!!it.d,label:it.n,icon:it.d?'📁':fileIcon(it.n)}))];renderIcons()}
function cell(){const s=D.isz||1;return{w:96*s,h:(94+ (s>1?14:0))*s*(s>1?.9:1)+6}}
function renderIcons(){const box=$('#icons');if(!box)return;const c=cell(),rows=Math.max(1,Math.floor(($('#desk').clientHeight-8)/c.h)),occ=new Map(),pos={};
 DESKITEMS.forEach(it=>{const p=D.pos[it.key];if(p){const k=Math.round((p[0]-8)/c.w)+','+Math.round((p[1]-8)/c.h);occ.set(k,it.key);pos[it.key]=[p[0],p[1]]}});
 let col=0,row=0;DESKITEMS.forEach(it=>{if(pos[it.key])return;while(occ.has(col+','+row)){row++;if(row>=rows){row=0;col++}}occ.set(col+','+row,it.key);pos[it.key]=[8+col*c.w,8+row*c.h]});
 box.replaceChildren(...DESKITEMS.map(it=>{const p=pos[it.key],el=h('div',{class:'ic'+(SELK.has(it.key)?' sel':''),draggable:true,'data-k':it.key,title:it.label,style:`left:${p[0]}px;top:${p[1]}px`},h('div',{class:'g'},it.icon),h('div',{class:'l'},it.label));return el}))}
function itemByKey(k){return DESKITEMS.find(i=>i.key===k)}
function openItem(it){if(it.app)openApp(it.app);else if(it.dir)openFiles(it.path);else openFile(it.path)}
function selPaths(){return[...SELK].map(itemByKey).filter(i=>i&&i.path)}
async function dropOnDir(dir,ev,at){const dt=ev.dataTransfer;
 if(dt&&dt.files&&dt.files.length&&!DRAG){await upload([...dt.files],dir);return}
 if(!DRAG)return;const paths=DRAG.paths;DRAG=null;await moveInto(paths,dir)}
async function moveInto(paths,dir){const ls=await T(()=>G('/api/ls',{p:dir}));if(!ls&&dir!=='/Trash')return;const names=new Set(ls?ls.items.map(i=>i.n):[]);let n=0;
 for(const p of paths){if(parent(p)===dir||dir===p||dir.startsWith(p+'/'))continue;
  if(dir==='/Trash'){if(await T(()=>P('/api/fs',{a:'trash',p})))n++;continue}
  const nn=uniq(base(p),names);names.add(nn);if(await T(()=>P('/api/fs',{a:'rename',p,to:join(dir,nn)})))n++}
 if(n)refreshAll();return n}
async function upload(files,dir){let n=0;for(const f of files){const p=join(dir,f.name);toast('Uploading '+f.name+' …');
 try{await uploadTo(p,f,f.name);n++}catch(e){toast(f.name+': '+e.message,'err')}}
 if(n)toast(n+' file(s) uploaded','ok');refreshAll()}
function refreshAll(){refreshDesktop();WINS.forEach(w=>w.refresh&&w.refresh())}
async function newItem(dir,kind){const nm=await prompt2(kind==='dir'?'New folder':'New text document','Name',kind==='dir'?'New folder':'New document.txt');if(!nm)return;
 await T(()=>P('/api/fs',{a:kind==='dir'?'mkdir':'touch',p:join(dir,nm.trim())}));refreshAll()}
async function trashPaths(paths){if(!paths.length)return;let n=0;for(const p of paths)if(await T(()=>P('/api/fs',{a:'trash',p})))n++;if(n)toast(n+' item(s) moved to Recycle Bin');refreshAll()}
async function props(p){const i=await T(()=>G('/api/info',{p}));if(!i)return;await alert2('Properties — '+base(p),`Location: ${parent(p)}\nType: ${i.dir?'Folder':(ext(p)||'file')+' file'}\nSize: ${fmtB(i.bytes)}${i.dir?`\nContains: ${i.files} file(s), ${i.dirs} folder(s)`:''}`)}
function renameInline(el,cur,commit){const l=$('.l,.fn,.n',el),inp=h('input',{type:'text',value:cur});l.replaceChildren(inp);inp.focus();inp.select();
 let done=false;const fin=ok=>{if(done)return;done=true;const v=inp.value.trim();if(ok&&v&&v!==cur)commit(v);else l.textContent=cur};
 inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')fin(true);if(e.key==='Escape')fin(false)};inp.onblur=()=>fin(true);inp.onpointerdown=e=>e.stopPropagation();inp.ondblclick=e=>e.stopPropagation()}
function iconMenu(it,x,y){const ps=selPaths();
 if(it.app)return ctx(x,y,[{t:'Open',i:'▶',fn:()=>openItem(it)},'-',{t:'Remove from desktop',i:'✖',fn:()=>{D.apps=D.apps.filter(a=>a!==it.app);delete D.pos[it.key];saveDesk();refreshDesktop()}}]);
 ctx(x,y,[{t:'Open',i:'▶',fn:()=>openItem(it)},'-',{t:'Cut',i:'✂',k:'Ctrl+X',fn:()=>{CLIP={mode:'cut',paths:ps.map(i=>i.path)}}},{t:'Copy',i:'⧉',k:'Ctrl+C',fn:()=>{CLIP={mode:'copy',paths:ps.map(i=>i.path)}}},'-',
  {t:'Rename',i:'✎',k:'F2',fn:()=>startRename(it)},{t:'Delete',i:'🗑',k:'Del',fn:()=>trashPaths(ps.map(i=>i.path))},...(it.dir?[]:['-',{t:'Download',i:'⬇',fn:()=>{location.href=rd(it.path,1)}}]),'-',{t:'Properties',i:'ℹ',fn:()=>props(it.path)}])}
function startRename(it){const el=$(`.ic[data-k="${CSS.escape(it.key)}"]`);if(!el||!it.path)return;renameInline(el,it.name,async v=>{await T(()=>P('/api/fs',{a:'rename',p:it.path,to:join('/Desktop',v)}));if(D.pos[it.key]){D.pos['/Desktop/'+v]=D.pos[it.key];delete D.pos[it.key];saveDesk()}refreshAll()})}
async function pasteInto(dir){if(!CLIP)return;const ls=await T(()=>G('/api/ls',{p:dir}));if(!ls)return;const names=new Set(ls.items.map(i=>i.n));
 for(const p of CLIP.paths){const nn=uniq(base(p),names);names.add(nn);const to=join(dir,nn);if(CLIP.mode==='cut'){if(parent(p)!==dir||nn!==base(p))await T(()=>P('/api/fs',{a:'rename',p,to}))}else await T(()=>P('/api/fs',{a:'copy',p,to}))}
 if(CLIP.mode==='cut')CLIP=null;refreshAll()}
function desktopMenu(x,y){ctx(x,y,[{t:'View',i:'👁',sub:[{t:'Large icons',fn:()=>{D.isz=1.25;saveDesk();applyTheme();refreshDesktop()}},{t:'Medium icons',fn:()=>{D.isz=1;saveDesk();applyTheme();refreshDesktop()}},{t:'Small icons',fn:()=>{D.isz=.8;saveDesk();applyTheme();refreshDesktop()}}]},
 {t:'Auto-arrange icons',i:'▦',fn:()=>{D.pos={};saveDesk();renderIcons()}},{t:'Refresh',i:'⟳',k:'F5',fn:refreshAll},'-',{t:'Paste',i:'📋',k:'Ctrl+V',dis:!CLIP,fn:()=>pasteInto('/Desktop')},'-',
 {t:'New',i:'✚',sub:[{t:'Folder',i:'📁',fn:()=>newItem('/Desktop','dir')},{t:'Text document',i:'📄',fn:()=>newItem('/Desktop','file')},'-',{t:'App shortcut',i:'🚀',sub:Object.keys(APPS).filter(a=>!D.apps.includes(a)).map(a=>({t:APPS[a].n,i:APPS[a].i,fn:()=>{D.apps.push(a);saveDesk();refreshDesktop()}}))}]},
 '-',{t:'Open Terminal here',i:'⌨️',fn:()=>openTerm()},{t:'Personalize',i:'🎨',fn:()=>openSettings('personal')},{t:'Settings',i:'⚙️',fn:()=>openSettings()}])}
(function wireDesktop(){const ic=$('#icons'),band=$('#band');let last=null;
 ic.addEventListener('pointerdown',()=>{ACT=null;WINS.forEach(x=>x.el.classList.remove('act'));renderTask()},true);
 const paint=()=>$$('.ic',ic).forEach(e=>e.classList.toggle('sel',SELK.has(e.dataset.k)));
 ic.addEventListener('pointerdown',e=>{const t=e.target.closest('.ic');if(e.button!==0)return;
  if(t){const k=t.dataset.k;if(e.ctrlKey||e.metaKey){SELK.has(k)?SELK.delete(k):SELK.add(k)}else if(!SELK.has(k))SELK=new Set([k]);paint();return}
  if(!(e.ctrlKey||e.metaKey))SELK=new Set();paint();const r0=ic.getBoundingClientRect(),sx=e.clientX-r0.left,sy=e.clientY-r0.top;let moved=false;
  const mv=ev=>{const x=ev.clientX-r0.left,y=ev.clientY-r0.top;if(Math.abs(x-sx)+Math.abs(y-sy)>4)moved=true;if(!moved)return;const L=Math.min(x,sx),Tp=Math.min(y,sy),W=Math.abs(x-sx),Hh=Math.abs(y-sy);
   Object.assign(band.style,{display:'block',left:L+'px',top:Tp+'px',width:W+'px',height:Hh+'px'});
   $$('.ic',ic).forEach(el=>{const b=el.getBoundingClientRect(),bx=b.left-r0.left,by=b.top-r0.top,hit=!(bx>L+W||bx+b.width<L||by>Tp+Hh||by+b.height<Tp);if(hit)SELK.add(el.dataset.k);else if(!ev.ctrlKey)SELK.delete(el.dataset.k)});paint()};
  const up=()=>{band.style.display='none';removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)});
 ic.addEventListener('dblclick',e=>{const t=e.target.closest('.ic');if(t){const it=itemByKey(t.dataset.k);it&&openItem(it)}});
 ic.addEventListener('contextmenu',e=>{e.preventDefault();const t=e.target.closest('.ic');if(t){const it=itemByKey(t.dataset.k);if(!SELK.has(it.key)){SELK=new Set([it.key]);paint()}iconMenu(it,e.clientX,e.clientY)}else{SELK=new Set();paint();desktopMenu(e.clientX,e.clientY)}});
 ic.addEventListener('dragstart',e=>{const t=e.target.closest('.ic');if(!t){e.preventDefault();return}const k=t.dataset.k;if(!SELK.has(k)){SELK=new Set([k]);paint()}
  const c=cell(),r=ic.getBoundingClientRect(),tr=t.getBoundingClientRect();DRAG={keys:[...SELK],paths:selPaths().map(i=>i.path),from:'desktop',ox:e.clientX-tr.left,oy:e.clientY-tr.top,k};e.dataTransfer.setData('text/plain','cont');e.dataTransfer.effectAllowed='move'});
 ic.addEventListener('dragover',e=>{e.preventDefault();$$('.ic.dropt',ic).forEach(x=>x.classList.remove('dropt'));const t=e.target.closest('.ic');if(t){const it=itemByKey(t.dataset.k);if(it&&(it.dir||it.app==='trash')&&!(DRAG&&DRAG.keys&&DRAG.keys.includes(it.key)))t.classList.add('dropt')}});
 ic.addEventListener('dragleave',e=>{if(e.target===ic)$$('.ic.dropt',ic).forEach(x=>x.classList.remove('dropt'))});
 ic.addEventListener('drop',async e=>{e.preventDefault();$$('.ic.dropt',ic).forEach(x=>x.classList.remove('dropt'));const t=e.target.closest('.ic'),it=t&&itemByKey(t.dataset.k);
  if(it&&(it.dir||it.app==='trash')&&!(DRAG&&DRAG.keys&&DRAG.keys.includes(it.key))){await dropOnDir(it.dir?it.path:'/Trash',e);DRAG=null;return}
  const r=ic.getBoundingClientRect(),c=cell();
  if(DRAG&&DRAG.from==='desktop'){const d=DRAG;DRAG=null;const dx=e.clientX-r.left-d.ox,dy=e.clientY-r.top-d.oy,first=itemByKey(d.k),fp=D.pos[d.k]||[...$$('.ic',ic)].filter(x=>x.dataset.k===d.k).map(x=>[parseFloat(x.style.left),parseFloat(x.style.top)])[0];
   d.keys.forEach(k=>{const el=$(`.ic[data-k="${CSS.escape(k)}"]`);const cur=el?[parseFloat(el.style.left),parseFloat(el.style.top)]:[8,8],base0=fp||cur;const nx=cur[0]+(dx-base0[0]),ny=cur[1]+(dy-base0[1]);
    const used=new Set(DESKITEMS.filter(i=>!d.keys.includes(i.key)).map(i=>{const p=D.pos[i.key]||[...$$('.ic',ic)].filter(x=>x.dataset.k===i.key).map(x=>[parseFloat(x.style.left),parseFloat(x.style.top)])[0];return Math.round((p[0]-8)/c.w)+','+Math.round((p[1]-8)/c.h)}));
    let cx=Math.max(0,Math.round((nx-8)/c.w)),cy=Math.max(0,Math.round((ny-8)/c.h)),n=0;while(used.has(cx+','+cy)&&n++<200)cy++;D.pos[k]=[8+cx*c.w,8+cy*c.h]});saveDesk();renderIcons();return}
  const files=e.dataTransfer.files;if(files&&files.length){await upload([...files],'/Desktop');return}
  if(DRAG){const ps=DRAG.paths;const at=[e.clientX-r.left-40,e.clientY-r.top-30];DRAG=null;await moveInto(ps,'/Desktop');const c2=cell();ps.forEach(p=>{D.pos['/Desktop/'+base(p)]=[8+Math.max(0,Math.round((at[0]-8)/c2.w))*c2.w,8+Math.max(0,Math.round((at[1]-8)/c2.h))*c2.h]});saveDesk();renderIcons()}});
 document.addEventListener('dragend',()=>{DRAG=null});
 addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('input,textarea,select'))return;if(ACT&&!ACT.min)return;const ps=selPaths();
  if(e.key==='F5'){e.preventDefault();refreshAll()}if(e.key==='Delete'&&ps.length)trashPaths(ps.map(i=>i.path));if(e.key==='F2'&&ps.length===1)startRename(ps[0]);
  if(e.key==='Enter'&&SELK.size){const it=itemByKey([...SELK][0]);it&&openItem(it)}
  if((e.ctrlKey||e.metaKey)&&e.key==='c'&&ps.length)CLIP={mode:'copy',paths:ps.map(i=>i.path)};if((e.ctrlKey||e.metaKey)&&e.key==='x'&&ps.length)CLIP={mode:'cut',paths:ps.map(i=>i.path)};
  if((e.ctrlKey||e.metaKey)&&e.key==='v'&&CLIP)pasteInto('/Desktop');if((e.ctrlKey||e.metaKey)&&e.key==='a'){e.preventDefault();SELK=new Set(DESKITEMS.map(i=>i.key));paint()}});
 $('#desk').addEventListener('dragover',e=>e.preventDefault())})();

/* ===== start menu / tray / clock ===== */
function buildStart(filter=''){const g=$('#sgrid'),f=filter.toLowerCase();g.replaceChildren(...Object.keys(APPS).filter(a=>APPS[a].n.toLowerCase().includes(f)).map(a=>h('div',{class:'app',onclick:()=>{$('#start').classList.remove('open');$('#startbtn').classList.remove('on');openApp(a)}},h('div',{class:'g'},APPS[a].i),h('div',{class:'l'},APPS[a].n))))}
$('#startbtn').onclick=()=>{const s=$('#start');s.classList.toggle('open');$('#startbtn').classList.toggle('on',s.classList.contains('open'));if(s.classList.contains('open')){$('#ssearch').value='';buildStart();$('#ssearch').focus()}};
$('#ssearch').oninput=e=>buildStart(e.target.value);$('#ssearch').onkeydown=e=>{if(e.key==='Enter'){const a=$('#sgrid .app');a&&a.click()}};
$('#slock').onclick=()=>{$('#start').classList.remove('open');needLogin(true)};
$('#sreboot').onclick=async()=>{$('#start').classList.remove('open');if(await confirm2('Restart ESP32','The controller restarts. LEDs and the USB link go down for a few seconds, then recover by themselves.',true)){await T(()=>P('/api/sys',{a:'reboot'}));toast('Restarting…','warn',8000)}};
$('#twifi').onclick=()=>openSettings('wifi');$('#tbt').onclick=()=>openSettings('bt');$('#ttemp').onclick=()=>openMonitor();$('#taudio').onclick=()=>openViz();
$('#lset').onclick=()=>openSettings('thermal',true);
function tickClock(){const d=new Date();$('#clock').innerHTML=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'<br>'+d.toLocaleDateString([],{day:'2-digit',month:'short',year:'numeric'})}
$('#clock').onclick=()=>{const c=$('#cal');c.classList.toggle('open');if(!c.classList.contains('open'))return;const d=new Date(),y=d.getFullYear(),m=d.getMonth(),f=new Date(y,m,1).getDay(),n=new Date(y,m+1,0).getDate();let rows='',day=1-((f+6)%7);
 for(let r=0;r<6;r++){rows+='<tr>';for(let k=0;k<7;k++,day++)rows+=day<1||day>n?'<td></td>':`<td class="${day===d.getDate()?'today':''}">${day}</td>`;rows+='</tr>'}
 c.innerHTML=`<div style="font-weight:600;margin-bottom:6px">${d.toLocaleDateString([],{month:'long',year:'numeric'})}</div><table><tr><th>Mo</th><th>Tu</th><th>We</th><th>Th</th><th>Fr</th><th>Sa</th><th>Su</th></tr>${rows}</table>`};
setInterval(tickClock,10000);

/* ===== status polling ===== */
let polling=false,warned=false,offline=0,pollFast=0;
async function poll(){if(polling||!TOKEN)return;polling=true;
 try{S=await G('/api/status');offline=0;S.t=Date.now();updateTray();SUBS.forEach(f=>{try{f(S)}catch(e){}})}catch(e){if(e.message!=='auth'&&++offline===3)toast('Connection to the ESP32 lost — retrying…','err',6000);if(offline>0)$('#ttemp').textContent='offline'}
 polling=false}
function updateTray(){const t=$('#ttemp');t.textContent=S.temp.toFixed(0)+'°C';t.className=S.lock?'hot':(S.raw>=S.tw?'warn':'');t.title=`Chip ${S.temp.toFixed(1)}°C · warn ${S.tw} · lockdown ${S.tt} · safe ${S.ts}`;
 $('#taudio').style.display=S.audio?'':'none';const w=S.wifi;$('#twifi').textContent=w.sta?'📶':(w.ap?'📡':'🚫');$('#twifi').title=w.sta?`${w.ssid} · ${w.ip} · ${w.rssi} dBm`:(w.ap?`Hotspot: ${w.apssid}`:'Wi-Fi off');
 $('#tbt').style.opacity=S.bt.on?1:.35;$('#suser').textContent='👤 admin · '+S.host;
 const L=$('#lock');if(S.lock){L.classList.add('on');$('#ltemp').textContent=S.temp.toFixed(1)+'°C';const pr=Math.max(0,Math.min(1,(S.temp-S.ts)/Math.max(1,S.tt-S.ts)));$('#lbar').style.width=(pr*100)+'%';
  $('#ltxt').textContent=`The controller reached ${S.tt}°C and locked down. All LEDs blink red 3× until the chip cools to ${S.ts}°C. The PC link will resume automatically.`}else L.classList.remove('on');
 if(S.raw>=S.tw&&!S.lock){if(!warned){warned=true;toast(`Chip is hot: ${S.raw.toFixed(0)}°C (lockdown at ${S.tt}°C)`,'warn',6000)}}else if(S.raw<S.tw-3)warned=false}
(function loop(){poll();setTimeout(loop,SUBS.size&&pollFast?350:1000)})();

/* ===== login / boot ===== */
function needLogin(lock){TOKEN=lock?TOKEN:'';if(!lock)localStorage.removeItem('ctok');const l=$('#login');l.style.display='flex';$('#pw').value='';$('#lerr').textContent='';$('#lhost').textContent=location.host;setTimeout(()=>$('#pw').focus(),50);l.dataset.lock=lock?'1':''}
async function doLogin(){const pw=$('#pw').value;if(!pw)return;$('#lgo').disabled=true;
 try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({pw,ts:Math.floor(Date.now()/1000)}).toString()});const j=await r.json();
  if(j.err){$('#lerr').textContent=j.err==='locked'?'Too many attempts — wait 30 s':'Wrong password';$('#pw').select()}
  else{TOKEN=j.t;localStorage.setItem('ctok',TOKEN);$('#login').style.display='none';if(!window.__started)await startDesktop();else poll();if(j.def)setTimeout(()=>toast('You are using the default password — change it in Settings → Security','warn',9000),800)}}
 catch(e){$('#lerr').textContent='Cannot reach the ESP32'}$('#lgo').disabled=false}
$('#lgo').onclick=doLogin;$('#pw').onkeydown=e=>{if(e.key==='Enter')doLogin()};
async function startDesktop(){window.__started=true;
 try{const d=await G('/api/desk');D=Object.assign(DEFD(),d)}catch(e){D=DEFD()}
 if(!Array.isArray(D.apps))D.apps=DEFD().apps;D.pos=D.pos||{};applyTheme();tickClock();buildStart();await poll();await refreshUserApps();await refreshDesktop();
 $('#bbar').style.width='100%';setTimeout(()=>{$('#boot').style.opacity=0;setTimeout(()=>$('#boot').remove(),600)},250)}
(async function boot(){$('#bbar').style.width='55%';await sleep(350);
 if(TOKEN){try{await G('/api/status');await startDesktop();return}catch(e){}}
 $('#boot').style.opacity=0;setTimeout(()=>$('#boot').remove(),600);needLogin()})();
