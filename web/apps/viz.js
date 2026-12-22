/* Continuum OS app: viz  (loaded on first use) */
IMPL.viz=function(){
 const w=openWin({app:'viz',title:'Audio Visualizer',icon:'🎚️',w:640,h:380,single:true}),cv=h('canvas',{style:'flex:1;width:100%;background:#060913'}),stat=h('div',{class:'status'});w.body.append(cv,stat);const sm=new Array(16).fill(0);let run=true;pollFast=1;
 const col=i=>{const b=i%8;return b<=2?['#ff3b3b','#ff5a2e','#ff8a2e'][b]:b<=5?['#2eff6a','#6aff2e','#d6ff2e'][b-3]:['#2e8aff','#4a5aff','#8a4aff'][b-6]};
 (function frame(){if(!run)return;requestAnimationFrame(frame);const c=cv.getContext&&cv.getContext('2d');if(!c)return;const W=cv.clientWidth,Hh=cv.clientHeight,dpr=devicePixelRatio||1;if(cv.width!==W*dpr){cv.width=W*dpr;cv.height=Hh*dpr}c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,Hh);
  const bands=S?S.bands:new Array(16).fill(0),bw=(W-60)/16;for(let i=0;i<16;i++){const v=(S&&S.audio?bands[i]:0)/255;sm[i]+=(v-sm[i])*(v>sm[i]?.6:.14);const bh=sm[i]*(Hh-50),x=20+i*bw+(i>=8?20:0);c.fillStyle=col(i);c.shadowColor=col(i);c.shadowBlur=12;c.fillRect(x,Hh-26-bh,bw-6,bh);c.shadowBlur=0}
  c.fillStyle='#93a0bd';c.font='12px sans-serif';c.fillText('LEFT',20,Hh-8);c.fillText('RIGHT',W/2+20,Hh-8)})();
 const upd=s=>stat.replaceChildren(h('span',{},s.audio?'🎵 PC audio link active (USB)':'PC audio link idle — play music on your PC with Continuum running'),h('span',{},'system volume '+s.vol+'%'));SUBS.add(upd);S&&upd(S);
 w.onclose=()=>{run=false;SUBS.delete(upd);pollFast=0};return w};
