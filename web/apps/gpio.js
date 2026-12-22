/* Continuum OS app: gpio  (loaded on first use) */
IMPL.gpio=function(){
 const w=openWin({app:'gpio',title:'GPIO Pins',icon:'🔌',w:600,h:480,single:true}),body=h('div',{class:'pane'});w.body.append(body);let alive=true,busy=false;
 const MN=['—','input','output','in ↑','in ↓'];
 async function load(){if(busy)return;busy=true;const r=await T(()=>G('/api/pins'));busy=false;if(!r||!alive)return;
  body.replaceChildren(h('div',{class:'dim'},'Live pin levels. Reserved pins (LED output, signal input, flash, USB) are locked so you cannot break the controller or your LED strip.'),
   h('table',{class:'t'},h('thead',{},h('tr',{},...['Pin','Level','Role','Mode',''].map(x=>h('th',{},x)))),h('tbody',{},...r.map(p=>{
   const sel=h('select',{disabled:!!p.l},...[['0','—'],['1','input'],['3','input pull-up'],['4','input pull-down'],['2','output']].map(([v,t])=>h('option',{value:v,selected:(p.m||0)==v||(p.m==0&&v==='0')},t)));
   sel.onchange=async()=>{if(sel.value!=='0')await T(()=>P('/api/pins',{n:p.n,m:sel.value,v:0}));load()};
   const tg=h('button',{disabled:p.l||p.m!==2,onclick:async()=>{await T(()=>P('/api/pins',{n:p.n,m:2,v:p.v?0:1}));load()}},'toggle');
   return h('tr',{},h('td',{},'GPIO'+p.n),h('td',{},h('span',{class:'dot'+(p.v===1?' h':'')}),' ',p.v<0?'n/a':p.v),h('td',{},p.r?h('span',{class:'chip'},p.r):''),h('td',{},sel),h('td',{},tg))}))))}
 const iv=setInterval(load,1500);load();w.onclose=()=>{alive=false;clearInterval(iv)};return w};
