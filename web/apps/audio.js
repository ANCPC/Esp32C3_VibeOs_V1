/* Continuum OS app: audio  (loaded on first use) */
IMPL.audio=function(p){const w=openWin({app:'aud:'+p,title:base(p),icon:'🎵',w:420,h:190});w.body.append(h('div',{style:'padding:24px;display:flex;flex-direction:column;gap:14px;align-items:center'},h('div',{style:'font-size:40px'},'🎵'),h('div',{},base(p)),h('audio',{controls:true,src:rd(p),style:'width:100%'})));return w};
