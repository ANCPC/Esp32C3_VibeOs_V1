/* Continuum OS app: led  (loaded on first use) */
IMPL.led=function(){const w=openWin({app:'led',title:'LED Control',icon:'💡',w:520,h:470,single:true}),p=ledPanel();w.body.append(h('div',{class:'pane'},h('h2',{},'Lighting'),p));SUBS.add(p.update);w.onclose=()=>{SUBS.delete(p.update)};S&&p.update(S);return w};
