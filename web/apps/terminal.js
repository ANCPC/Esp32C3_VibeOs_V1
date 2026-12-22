/* Continuum OS app: terminal  (loaded on first use) */
IMPL.terminal=function(){
 const w=openWin({app:'terminal',title:'Terminal',icon:'⌨️',w:700,h:440});const out=h('div',{class:'term'}),hist=JSON.parse(sessionStorage.getItem('thist')||'[]');let cwd='/',hi=hist.length,busy=false;
 const prompt=()=>`admin@${S?S.host:'continuum'}:${cwd}$ `;const inp=h('input',{type:'text',spellcheck:'false',autocomplete:'off'}),pl=h('span',{class:'pr'},prompt()),line=h('div',{},pl,inp);
 const print=(t,c)=>{const d=h('div',{});if(c)d.style.color=c;d.textContent=t;out.insertBefore(d,line)};out.append(line);w.body.append(out);
 print('Continuum OS terminal — type "help" for commands.','#8fb4ff');
 const CMDS='help ver uname hostname whoami uptime date free df temp thermal status pins pin gpio led wifi ifconfig net ip nat apps ping traceroute nslookup nettest ntp curl wget bt neofetch reboot ls cd pwd cat mkdir touch rm mv cp trash du tree echo clear history exit'.split(' ');
 async function run(cmd){print(prompt()+cmd);if(!cmd.trim())return;hist.push(cmd);sessionStorage.setItem('thist',JSON.stringify(hist.slice(-60)));hi=hist.length;
  const c=cmd.trim().split(/\s+/)[0];if(c==='clear'){$$('div',out).forEach(d=>{if(d!==line)d.remove()});return}
  if(c==='history'){print(hist.map((x,i)=>String(i+1).padStart(3)+'  '+x).join('\n'));return}if(c==='exit'){closeWin(w);return}
  busy=true;try{const r=await P('/api/term',{cmd,cwd});if(r.out)print(r.out.replace(/\n$/,''),/not found|failed|cannot|refus|rejected|no such|invalid|usage/i.test(r.out)?'#ff8a95':'');cwd=r.cwd;if(/^(thermal|temp|status)/.test(cmd)&&S&&S.lock)print('⚠ controller is in thermal lockdown','#ffb020');if(c==='reboot')toast('Rebooting…','warn',6000)}catch(e){if(e.message!=='auth')print('error: '+e.message,'#ff8a95')}busy=false;pl.textContent=prompt();out.scrollTop=out.scrollHeight}
 async function complete(){const v=inp.value,parts=v.split(' ');if(parts.length===1){const m=CMDS.filter(c=>c.startsWith(v));if(m.length===1)inp.value=m[0]+' ';else if(m.length>1)print(prompt()+v+'\n'+m.join('  '));return}
  const last=parts[parts.length-1],i=last.lastIndexOf('/'),dir=i>=0?last.slice(0,i+1):'',stem=last.slice(i+1);const target=(dir.startsWith('/')?dir:(cwd==='/'?'':cwd)+'/'+dir)||'/';
  const r=await T(()=>G('/api/ls',{p:target}));if(!r)return;const m=r.items.filter(x=>x.n.startsWith(stem));if(m.length===1){parts[parts.length-1]=dir+m[0].n+(m[0].d?'/':'');inp.value=parts.join(' ')}else if(m.length>1)print(prompt()+v+'\n'+m.map(x=>x.n+(x.d?'/':'')).join('  '))}
 inp.onkeydown=async e=>{e.stopPropagation();if(e.key==='Enter'&&!busy){const v=inp.value;inp.value='';await run(v);out.scrollTop=out.scrollHeight}
  else if(e.key==='ArrowUp'){e.preventDefault();if(hi>0)inp.value=hist[--hi]}else if(e.key==='ArrowDown'){e.preventDefault();inp.value=hi<hist.length-1?hist[++hi]:(hi=hist.length,'')}
  else if(e.key==='Tab'){e.preventDefault();complete()}else if(e.key==='l'&&e.ctrlKey){e.preventDefault();run('clear')}};
 out.onclick=()=>{if(!getSelection().toString())inp.focus()};setTimeout(()=>inp.focus(),30);return w};
