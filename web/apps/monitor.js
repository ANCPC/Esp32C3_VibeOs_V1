/* Continuum OS app: monitor  (loaded on first use) */
IMPL.monitor=function(){
 const w=openWin({app:'monitor',title:'System Monitor',icon:'📈',w:680,h:520,single:true}),cv=h('canvas',{style:'width:100%;height:210px;background:var(--bg);border:1px solid var(--bd);border-radius:10px'}),stats=h('div',{class:'stats'});
 const pane=h('div',{class:'pane'},h('h2',{},'Chip temperature'),cv,stats);w.body.append(pane);
 function draw(){const c=cv.getContext&&cv.getContext('2d');if(!c||!S)return;const W=cv.clientWidth,Hh=cv.clientHeight,dpr=devicePixelRatio||1;cv.width=W*dpr;cv.height=Hh*dpr;c.scale(dpr,dpr);
  const lo=20,hi=Math.max(S.tt+5,70),y=t=>Hh-8-(t-lo)/(hi-lo)*(Hh-20),cs=getComputedStyle(document.body);c.font='11px sans-serif';
  [[S.ts,'#3ddc84','safe'],[S.tw,'#ffb020','warn'],[S.tt,'#ff4d5e','lockdown']].forEach(([t,col,n])=>{c.strokeStyle=col;c.setLineDash([5,4]);c.globalAlpha=.7;c.beginPath();c.moveTo(0,y(t));c.lineTo(W,y(t));c.stroke();c.setLineDash([]);c.globalAlpha=1;c.fillStyle=col;c.fillText(n+' '+t+'°',6,y(t)-3)});
  c.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--acc')||'#4aa3ff';c.lineWidth=2;c.beginPath();HIST.forEach((v,i)=>{const x=W-(HIST.length-1-i)*(W/180);i?c.lineTo(x,y(v)):c.moveTo(x,y(v))});c.stroke();c.lineWidth=1}
 const st=(l,v,sub)=>h('div',{class:'stat'},h('div',{class:'dim'},l),h('b',{},v),h('div',{class:'dim'},sub||''));
 const upd=s=>{draw();const u=s.up;stats.replaceChildren(st('Temperature',s.temp.toFixed(1)+' °C',s.lock?'LOCKDOWN':(s.raw>=s.tw?'warm':'normal')),st('Free heap',fmtB(s.heap),'min '+fmtB(s.heapmin)),st('Uptime',Math.floor(u/3600)+'h '+Math.floor(u/60)%60+'m',s.chip+' @ '+s.mhz+' MHz'),
  st('Storage',Math.round(s.fsu*100/s.fst)+'%',fmtB(s.fsu)+' / '+fmtB(s.fst)),st('Wi-Fi',s.wifi.sta?s.wifi.rssi+' dBm':'—',s.wifi.sta?s.wifi.ssid:'hotspot '+s.wifi.cl+' client(s)'),st('PC link (USB)',s.audio?'active':'idle','system volume '+s.vol+'%'),
  st('LED mode',['Passthrough','Idle','Music','Off','Solid'][s.mode],s.ov?'manual':'auto'),st('Lockdowns',s.ev,'since boot'))};
 SUBS.add(upd);w.onclose=()=>{SUBS.delete(upd)};w.onresize=()=>S&&draw();if(S)upd(S);return w};
