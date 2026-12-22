/* Continuum OS app: notepad  (loaded on first use) */
IMPL.notepad=function(path,binaryWarn){
 const w=openWin({app:'notepad',title:'Notepad',icon:'📝',w:640,h:460});const ta=h('textarea',{class:'np',spellcheck:'false'}),stat=h('div',{class:'status'});let cur=path||null,dirty=false;
 const upd=()=>{w.setTitle((dirty?'● ':'')+(cur?base(cur):'Untitled')+' — Notepad');stat.replaceChildren(h('span',{},cur||'(not saved yet)'),h('span',{},`${ta.value.length} chars · ${ta.value.split('\n').length} lines`))};
 async function save(as){let p=cur;if(!p||as){p=await pickFile({save:true,dir:cur?parent(cur):'/Documents',name:cur?base(cur):'untitled.txt'});if(!p)return false}
  const r=await T(()=>api('/api/save',{p},{body:ta.value}));if(!r)return false;cur=p;dirty=false;upd();toast('Saved '+base(p),'ok');refreshAll();return true}
 async function open(p){const q=p||await pickFile({dir:'/Documents'});if(!q)return;if(dirty&&!await confirm2('Unsaved changes','Discard changes?'))return;
  try{const r=await fetch(rd(q));if(!r.ok)throw 0;ta.value=await r.text();cur=q;dirty=false;upd()}catch(e){toast('Cannot open file','err')}}
 const mk=(t,fn)=>h('button',{onclick:fn},t);
 w.body.append(h('div',{class:'tool'},mk('New',()=>{if(!dirty||confirm('Discard changes?')){ta.value='';cur=null;dirty=false;upd()}}),mk('Open…',()=>open()),mk('💾 Save',()=>save(false)),mk('Save as…',()=>save(true))),ta,stat);
 ta.oninput=()=>{dirty=true;upd()};ta.onkeydown=e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();save(false)}if(e.key==='Tab'){e.preventDefault();document.execCommand('insertText',false,'  ')}};
 w.onclose=()=>{if(dirty&&!confirm('Close without saving?'))return false};upd();if(path)open(path);ta.focus();return w};
