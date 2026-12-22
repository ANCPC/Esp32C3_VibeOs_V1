/* Continuum OS app: image  (loaded on first use) */
IMPL.image=function(p){const w=openWin({app:'img:'+p,title:base(p),icon:'🖼️',w:640,h:480});
 w.body.append(h('div',{class:'tool'},h('button',{onclick:()=>{D.wall={img:p};saveDesk();applyTheme();toast('Wallpaper set','ok')}},'Set as wallpaper'),h('button',{onclick:()=>{location.href=rd(p,1)}},'⬇ Download')),h('div',{style:'flex:1;display:flex;align-items:center;justify-content:center;background:#000;overflow:auto'},h('img',{src:rd(p),style:'max-width:100%;max-height:100%',onerror:()=>toast('Cannot display image','err')})));return w};
