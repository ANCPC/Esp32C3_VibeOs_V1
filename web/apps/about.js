/* Continuum OS app: about  (loaded on first use) */
IMPL.about=function(){const w=openWin({app:'about',title:'About Continuum',icon:'ℹ️',w:430,h:330,single:true});
 w.body.append(h('div',{style:'padding:26px;display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center'},h('div',{style:'font-size:46px;font-weight:200;letter-spacing:5px'},'CONTINUUM'),h('div',{class:'chip'},'OS '+(S?S.ver:'')),
  h('div',{class:'dim'},`${S?S.chip:''} @ ${S?S.mhz:''} MHz · host ${S?S.host:''}`),h('div',{},'Music-reactive lighting controller + pocket desktop.'),h('div',{class:'dim'},'The USB link to your PC is unchanged — this desktop runs next to it over Wi-Fi.')));return w};
