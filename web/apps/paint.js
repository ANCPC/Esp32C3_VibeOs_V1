/* Continuum OS app: paint  (loaded on first use) */
IMPL.paint=function(){
 const w=openWin({app:'paint',title:'Paint',icon:'🎨',w:700,h:520}),cv=h('canvas',{width:640,height:400,style:'background:#fff;cursor:crosshair;touch-action:none;max-width:100%'}),c=cv.getContext&&cv.getContext('2d');
 const col=h('input',{type:'color',value:'#d32f2f'}),sz=h('input',{type:'range',min:1,max:40,value:6,style:'width:110px'});let er=false,drawing=false,lx=0,ly=0;if(c){c.fillStyle='#fff';c.fillRect(0,0,640,400)}
 const pos=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
 cv.onpointerdown=e=>{drawing=true;[lx,ly]=pos(e);cv.setPointerCapture(e.pointerId);dot(lx,ly)};cv.onpointermove=e=>{if(!drawing||!c)return;const[x,y]=pos(e);c.strokeStyle=er?'#fff':col.value;c.lineWidth=sz.value;c.lineCap='round';c.beginPath();c.moveTo(lx,ly);c.lineTo(x,y);c.stroke();lx=x;ly=y};cv.onpointerup=()=>drawing=false;
 function dot(x,y){if(!c)return;c.fillStyle=er?'#fff':col.value;c.beginPath();c.arc(x,y,sz.value/2,0,7);c.fill()}
 const eb=h('button',{onclick:()=>{er=!er;eb.className=er?'pri':''}},'Eraser');
 w.body.append(h('div',{class:'tool'},col,sz,eb,h('button',{onclick:()=>{if(c){c.fillStyle='#fff';c.fillRect(0,0,640,400)}}},'Clear'),h('button',{class:'pri',onclick:async()=>{const nm=await prompt2('Save drawing','File name','drawing.png');if(!nm)return;cv.toBlob(async b=>{await upload([new File([b],nm.endsWith('.png')?nm:nm+'.png',{type:'image/png'})],'/Pictures')},'image/png')}},'💾 Save to Pictures')),h('div',{style:'flex:1;overflow:auto;padding:10px;background:var(--bg)'},cv));return w};
