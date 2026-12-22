/* Continuum OS app: files  (loaded on first use) */
IMPL.files=function(start){
 const st={path:start||'/Desktop',back:[],fwd:[],sel:new Set(),view:D.fview||'icons',items:[],last:null};
 const w=openWin({app:'files',title:'File Explorer',icon:'📁',w:800,h:510});w.el.tabIndex=0;
 const pathI=h('input',{type:'text',class:'path'}),mk=(t,ti,fn)=>h('button',{title:ti,onclick:fn},t),up=h('input',{type:'file',multiple:true,style:'display:none'});
 const bBack=mk('◀','Back',()=>nav(-1)),bFwd=mk('▶','Forward',()=>nav(1)),bUp=mk('▲','Up one level',()=>go(parent(st.path)));
 const tool=h('div',{class:'tool'},bBack,bFwd,bUp,pathI,mk('⟳','Refresh',()=>go(st.path,false)));
 const inTrash=()=>st.path==='/Trash';
 const tool2=h('div',{class:'tool'});const side=h('div',{class:'side'}),list=h('div',{class:'fl'}),stat=h('div',{class:'status'});
 w.body.append(tool,tool2,h('div',{class:'split'},side,list),stat,up);
 const paths=()=>[...st.sel].map(n=>join(st.path,n)),isDir=n=>{const i=st.items.find(x=>x.n===n);return i&&i.d};
 function renderTools(){tool2.replaceChildren(...(inTrash()?[mk('↩ Restore','Restore selected',restore),mk('🗑 Empty Recycle Bin','',async()=>{if(await confirm2('Empty Recycle Bin','Permanently delete all items?',true)){await T(()=>P('/api/fs',{a:'emptytrash'}));refreshAll()}}),mk('✖ Delete permanently','',delSel)]
  :[mk('📁+ Folder','New folder',()=>newItem(st.path,'dir')),mk('📄+ File','New text file',()=>newItem(st.path,'file')),mk('⬆ Upload','Upload from your PC',()=>up.click()),mk('✂','Cut',()=>{CLIP={mode:'cut',paths:paths()}}),mk('⧉','Copy',()=>{CLIP={mode:'copy',paths:paths()}}),mk('📋','Paste',()=>pasteInto(st.path)),mk('🗑','Delete (Recycle Bin)',delSel)]),
  h('span',{class:'sp'}),mk(st.view==='icons'?'☰ List':'▦ Icons','Change view',()=>{st.view=st.view==='icons'?'list':'icons';D.fview=st.view;saveDesk();renderTools();render()}))}
 up.onchange=()=>{upload([...up.files],st.path);up.value=''};
 async function restore(){for(const n of st.sel){await T(()=>P('/api/fs',{a:'restore',p:join('/Trash',n)}))}refreshAll()}
 async function delSel(){const ps=paths();if(!ps.length)return;if(inTrash()){if(!await confirm2('Delete permanently',`Delete ${ps.length} item(s) forever?`,true))return;for(const p of ps)await T(()=>P('/api/fs',{a:'trash',p}));refreshAll()}else trashPaths(ps)}
 async function go(p,push=true){const r=await T(()=>G('/api/ls',{p}));if(!r)return;if(push&&r.p!==st.path){st.back.push(st.path);st.fwd=[]}st.path=r.p;st.items=r.items.sort((a,b)=>b.d-a.d||a.n.localeCompare(b.n));st.sel=new Set();renderTools();render()}
 function nav(d){const a=d<0?st.back:st.fwd,b=d<0?st.fwd:st.back;if(!a.length)return;b.push(st.path);const p=a.pop();go(p,false)}
 w.refresh=()=>go(st.path,false);
 const places=[['🖥️','Desktop','/Desktop'],['📄','Documents','/Documents'],['⬇️','Downloads','/Downloads'],['🖼️','Pictures','/Pictures'],['🗑️','Recycle Bin','/Trash'],['💾','This device','/']];
 function renderSide(){side.replaceChildren(...places.map(([i,n,p])=>{const e=h('div',{class:'it'+(st.path===p?' on':''),onclick:()=>go(p)},i+' '+n);e.ondragover=ev=>{ev.preventDefault();e.classList.add('dropt')};e.ondragleave=()=>e.classList.remove('dropt');e.ondrop=async ev=>{ev.preventDefault();ev.stopPropagation();e.classList.remove('dropt');await dropOnDir(p,ev)};return e}),h('div',{style:'flex:1'}),
  h('div',{class:'dim',style:'padding:6px 9px'},S?`${fmtB(S.fsu)} of ${fmtB(S.fst)} used`:''),h('div',{class:'meter',style:'margin:0 9px 6px'},h('i',{style:`width:${S?Math.round(S.fsu*100/S.fst):0}%`})))}
 function paintSel(){$$('[data-n]',list).forEach(e=>e.classList.toggle('sel',st.sel.has(e.dataset.n)));statusBar()}
 function statusBar(){let sz=0;st.sel.forEach(n=>{const i=st.items.find(x=>x.n===n);if(i&&!i.d)sz+=i.s});stat.replaceChildren(h('span',{},`${st.items.length} item(s)`+(st.sel.size?` · ${st.sel.size} selected${sz?' ('+fmtB(sz)+')':''}`:'')),h('span',{},CLIP?`clipboard: ${CLIP.paths.length} ${CLIP.mode}`:''))}
 function render(){pathI.value=st.path;w.setTitle(st.path==='/'?'File Explorer — This device':'File Explorer — '+base(st.path));renderSide();list.className='fl'+(st.view==='list'?' list':'');
  const when=m=>m>1e9?new Date(m*1000).toLocaleString([],{dateStyle:'short',timeStyle:'short'}):'—';
  if(st.view==='list')list.replaceChildren(h('div',{class:'fr hd'},h('span',{},'Name'),h('span',{},'Type'),h('span',{},'Size'),h('span',{},'Modified')),...st.items.map(i=>h('div',{class:'fr',draggable:true,'data-n':i.n},h('span',{class:'n'},(i.d?'📁 ':fileIcon(i.n)+' ')+i.n),h('span',{},i.d?'Folder':(ext(i.n)||'file')),h('span',{},i.d?'':fmtB(i.s)),h('span',{},when(i.m)))));
  else list.replaceChildren(...st.items.map(i=>h('div',{class:'ft',draggable:true,'data-n':i.n,title:i.n+(i.d?'':'\n'+fmtB(i.s))},h('div',{class:'fi'},i.d?'📁':fileIcon(i.n)),h('div',{class:'fn'},i.n))));
  if(!st.items.length)list.append(h('div',{class:'dim',style:'margin:auto;padding:30px'},inTrash()?'Recycle Bin is empty':'This folder is empty — drop files here'));paintSel()}
 const openN=n=>{if(isDir(n))go(join(st.path,n));else openFile(join(st.path,n))};
 const itemMenu=()=>{const one=st.sel.size===1,n=[...st.sel][0];if(inTrash())return[{t:'Restore',i:'↩',fn:restore},{t:'Delete permanently',i:'✖',fn:delSel}];
  return[{t:'Open',i:'▶',fn:()=>openN(n),dis:!one},'-',{t:'Cut',i:'✂',k:'Ctrl+X',fn:()=>{CLIP={mode:'cut',paths:paths()}}},{t:'Copy',i:'⧉',k:'Ctrl+C',fn:()=>{CLIP={mode:'copy',paths:paths()}}},'-',{t:'Rename',i:'✎',k:'F2',dis:!one,fn:rename},{t:'Delete',i:'🗑',k:'Del',fn:delSel},'-',
   {t:'Download',i:'⬇',dis:!one||isDir(n),fn:()=>{location.href=rd(join(st.path,n),1)}},{t:'Install as app…',i:'🧩',dis:!one||!['html','htm','zip'].includes(ext(n||'')),fn:()=>installApp({path:join(st.path,n)})},{t:'Set as wallpaper',i:'🖼',dis:!one||!IMGX.includes(ext(n||'')),fn:()=>{D.wall={img:join(st.path,n)};saveDesk();applyTheme()}},{t:'Properties',i:'ℹ',dis:!one,fn:()=>props(join(st.path,n))}]};
 const bgMenu=()=>[{t:'View',i:'👁',sub:[{t:'Icons',fn:()=>{st.view='icons';renderTools();render()}},{t:'List',fn:()=>{st.view='list';renderTools();render()}}]},{t:'Refresh',i:'⟳',fn:()=>go(st.path,false)},'-',{t:'Paste',i:'📋',k:'Ctrl+V',dis:!CLIP||inTrash(),fn:()=>pasteInto(st.path)},'-',
  {t:'New folder',i:'📁',dis:inTrash(),fn:()=>newItem(st.path,'dir')},{t:'New text file',i:'📄',dis:inTrash(),fn:()=>newItem(st.path,'file')},{t:'Upload files…',i:'⬆',dis:inTrash(),fn:()=>up.click()},'-',{t:'Properties',i:'ℹ',dis:st.path==='/',fn:()=>props(st.path)}];
 function rename(){const n=[...st.sel][0],el=$(`[data-n="${CSS.escape(n)}"]`,list);if(!el)return;renameInline(el,n,async v=>{await T(()=>P('/api/fs',{a:'rename',p:join(st.path,n),to:join(st.path,v)}));refreshAll()})}
 pathI.onkeydown=e=>{if(e.key==='Enter')go(pathI.value.trim()||'/')};
 list.onclick=e=>{const t=e.target.closest('[data-n]');if(!t){st.sel.clear();paintSel();return}const n=t.dataset.n;
  if(e.shiftKey&&st.last){const a=st.items.findIndex(i=>i.n===st.last),b=st.items.findIndex(i=>i.n===n);st.sel=new Set(st.items.slice(Math.min(a,b),Math.max(a,b)+1).map(i=>i.n))}
  else if(e.ctrlKey||e.metaKey){st.sel.has(n)?st.sel.delete(n):st.sel.add(n);st.last=n}else{st.sel=new Set([n]);st.last=n}paintSel()};
 list.ondblclick=e=>{const t=e.target.closest('[data-n]');if(t)openN(t.dataset.n)};
 list.oncontextmenu=e=>{e.preventDefault();const t=e.target.closest('[data-n]');if(t){if(!st.sel.has(t.dataset.n)){st.sel=new Set([t.dataset.n]);paintSel()}ctx(e.clientX,e.clientY,itemMenu())}else{st.sel.clear();paintSel();ctx(e.clientX,e.clientY,bgMenu())}};
 list.ondragstart=e=>{const t=e.target.closest('[data-n]');if(!t){e.preventDefault();return}if(!st.sel.has(t.dataset.n)){st.sel=new Set([t.dataset.n]);paintSel()}DRAG={paths:paths(),from:'files'};e.dataTransfer.setData('text/plain','cont');e.dataTransfer.effectAllowed='move'};
 list.ondragover=e=>{e.preventDefault();$$('.dropt',list).forEach(x=>x.classList.remove('dropt'));const t=e.target.closest('[data-n]');if(t&&isDir(t.dataset.n)&&!(DRAG&&DRAG.paths.includes(join(st.path,t.dataset.n))))t.classList.add('dropt');else if(!t)list.classList.add('dropt')};
 list.ondragleave=e=>{if(e.target===list)list.classList.remove('dropt')};
 list.ondrop=async e=>{e.preventDefault();e.stopPropagation();const t=e.target.closest('[data-n]');$$('.dropt',list).forEach(x=>x.classList.remove('dropt'));list.classList.remove('dropt');
  const dir=t&&isDir(t.dataset.n)?join(st.path,t.dataset.n):st.path;await dropOnDir(dir,e);DRAG=null};
 w.el.addEventListener('keydown',e=>{if(e.target.closest('input,textarea'))return;const c=e.ctrlKey||e.metaKey;
  if(e.key==='Delete')delSel();else if(e.key==='F2'&&st.sel.size===1)rename();else if(e.key==='F5'){e.preventDefault();go(st.path,false)}else if(e.key==='Enter'&&st.sel.size===1)openN([...st.sel][0]);
  else if(e.key==='Backspace'){e.preventDefault();go(parent(st.path))}else if(c&&e.key==='a'){e.preventDefault();st.sel=new Set(st.items.map(i=>i.n));paintSel()}
  else if(c&&e.key==='c')CLIP={mode:'copy',paths:paths()};else if(c&&e.key==='x')CLIP={mode:'cut',paths:paths()};else if(c&&e.key==='v')pasteInto(st.path)});
 const sub=s=>renderSide();SUBS.add(sub);const oc=w.onclose;w.onclose=()=>{SUBS.delete(sub)};
 renderTools();go(st.path,false);return w};
