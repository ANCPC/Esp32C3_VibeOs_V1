/* Continuum OS app: calc  (loaded on first use) */
IMPL.calc=function(){
 const w=openWin({app:'calc',title:'Calculator',icon:'🧮',w:300,h:420}),d=h('div',{class:'cdisp'},'0');let ex='';
 const press=k=>{if(k==='C')ex='';else if(k==='⌫')ex=ex.slice(0,-1);else if(k==='='){try{if(!/^[0-9+\-*/.()% ]+$/.test(ex))throw 0;const v=Function('"use strict";return ('+ex.replace(/%/g,'/100')+')')();ex=String(+(+v).toFixed(10))}catch(e){ex='Error'}}else{if(ex==='Error')ex='';ex+=k}d.textContent=ex||'0'};
 w.body.append(d,h('div',{class:'calc'},...['C','⌫','%','/','7','8','9','*','4','5','6','-','1','2','3','+','0','.','(',')','='].map(k=>h('button',{class:k==='='?'pri':'',style:k==='='?'grid-column:span 4':'',onclick:()=>press(k)},k))));
 w.el.tabIndex=0;w.el.addEventListener('keydown',e=>{if(/^[0-9+\-*/.()%]$/.test(e.key))press(e.key);else if(e.key==='Enter')press('=');else if(e.key==='Backspace')press('⌫');else if(e.key==='Escape')press('C')});return w};
