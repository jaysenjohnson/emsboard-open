(function(){
var CSS=".sf-chip{padding:6px 12px;border-radius:999px;border:1px solid #1E3A5F;background:#0A1628;color:#B0C4DE;font-weight:600;cursor:pointer;font-size:13px}\n.sf-chip.on{background:#C1272D;border-color:#C1272D;color:#fff;font-weight:800}\n.sf-row{border:1px solid #1E3A5F;border-radius:10px;background:#0A1628;margin-bottom:8px;overflow:hidden}\n.sf-main{display:grid;grid-template-columns:minmax(0,1fr) 84px 100px 120px;gap:12px;align-items:center;padding:12px;cursor:pointer}\n.sf-pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700}\n.sf-det{padding:0 12px 12px;border-top:1px solid #16294A;font-size:13px;color:#DCE6F2}\n.sf-det label{display:block;font-size:12px;font-weight:700;color:#B0C4DE;margin:10px 0 4px}\n.sf-det select,.sf-det textarea{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;background:#0A1628;color:#fff;border:1px solid #2A3F5F}\n@media(max-width:700px){.sf-main{grid-template-columns:minmax(0,1fr) auto}.sf-hide{display:none}}";
var CARD="<div id=\"sfMsgs\"></div><div class=\"card\" style=\"margin-top:12px\"><div style=\"display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap\"><div><h2 style=\"margin:0\">Incident log</h2><p style=\"font-size:13px;color:#B0C4DE;margin:4px 0 0\">Supervisors assign and close. Crew members see only their own reports.</p></div><button type=\"button\" onclick=\"window.INC&&INC.open()\" style=\"background:#C1272D;border:0;padding:10px 16px;border-radius:10px;color:#fff;font-weight:800;cursor:pointer\">Report incident</button></div>\n<div id=\"incFilterBar\" style=\"display:flex;gap:8px;flex-wrap:wrap;margin:14px 0\"></div><div id=\"incidentList\">Loading\u2026</div></div>";
if(!document.getElementById('sfCss')){var st=document.createElement('style');st.id='sfCss';st.textContent=CSS;document.head.appendChild(st);}

var F='all',OPEN=null,PEOPLE=null;
function g(i){return document.getElementById(i);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function H(j){var t=(window.getToken&&window.getToken())||localStorage.getItem('emsboard_token')||'';var h={Authorization:'Bearer '+t};if(j)h['Content-Type']='application/json';return h;}
function jwt(){try{var t=(window.getToken&&window.getToken())||localStorage.getItem('emsboard_token')||'';return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));}catch(e){return {};}}
function me(){var u={};try{u=(typeof getUser==='function'&&getUser())||{};}catch(e){}return u.role?u:jwt();}
function canManage(){return ['admin','agency_admin','supervisor'].indexOf(String(me().role||'').toLowerCase())>-1;}
function fmt(s){try{return new Date(s).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});}catch(e){return '';}}
var SEV={Critical:['#3A1418','#FF8A8F'],High:['#3A1418','#FF8A8F'],Medium:['#3A2A0C','#FFC24D'],Low:['#1E2D45','#B0C4DE']};
var STA={'New':['#12304F','#7FB8FF'],'In Review':['#3A2A0C','#FFC24D'],'Resolved':['#0E3220','#5BDB95']};
function pill(t,m){var c=m[t]||['#1E2D45','#B0C4DE'];return '<span class="sf-pill" style="background:'+c[0]+';color:'+c[1]+'">'+esc(t)+'</span>';}
function mine(x){var u=me();return String(x.reporter)===String(u.username)||String(x.reporterId)===String(u.id);}
function detail(x){
var d='<div class="sf-det"><label>What happened</label><div style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(x.description)+'</div>';
if(x.actionsTaken)d+='<label>Actions taken</label><div style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(x.actionsTaken)+'</div>';
if(x.peopleInvolved)d+='<label>People involved</label><div>'+esc(x.peopleInvolved)+'</div>';
d+='<label>Reported by</label><div>'+esc(x.reporterName)+' on '+esc(fmt(x.createdAt))+'</div>';
if(x.resolvedAt)d+='<label>Resolved</label><div>'+esc(fmt(x.resolvedAt))+'</div>';
if(!canManage()){return d+(x.adminNotes?'<label>Supervisor notes</label><div style="white-space:pre-wrap">'+esc(x.adminNotes)+'</div>':'')+'</div>';}
var ps=(PEOPLE||[]).slice();if(x.assignedTo&&!ps.some(function(p){return p.u===x.assignedTo;}))ps.push({u:x.assignedTo,n:x.assignedName||x.assignedTo});
d+='<label>Status</label><select id="sfSt">'+['New','In Review','Resolved'].map(function(s){return '<option'+(s===x.status?' selected':'')+'>'+s+'</option>';}).join('')+'</select>';
d+='<label>Assigned to</label><select id="sfAs"><option value="">Unassigned</option>'+ps.map(function(p){return '<option value="'+esc(p.u)+'"'+(p.u===x.assignedTo?' selected':'')+'>'+esc(p.n)+'</option>';}).join('')+'</select>';
d+='<label>Supervisor notes</label><textarea id="sfNt" rows="3">'+esc(x.adminNotes||'')+'</textarea>';
return d+'<div style="display:flex;align-items:center;gap:10px;margin-top:10px"><button type="button" data-save="'+x.id+'" style="background:#00843D;border:0;padding:9px 16px;border-radius:8px;color:#fff;font-weight:800;cursor:pointer">Save</button><span id="sfMsg" style="font-size:12px;color:#B0C4DE"></span></div></div>';}
function render(){var all=window._allIncidents||[],bar=g('incFilterBar'),el=g('incidentList');if(!el)return;
var n={all:all.length,'New':0,'In Review':0,'Resolved':0,mine:0};all.forEach(function(x){if(n[x.status]!==undefined)n[x.status]++;if(mine(x))n.mine++;});
if(bar){bar.innerHTML=[['all','All'],['New','New'],['In Review','In review'],['Resolved','Resolved'],['mine','My reports']].map(function(c){return '<button type="button" class="sf-chip'+(F===c[0]?' on':'')+'" data-f="'+c[0]+'">'+c[1]+' '+n[c[0]]+'</button>';}).join('');bar.onclick=function(e){var b=e.target.closest('button[data-f]');if(b)window.setIncFilter(b.dataset.f);};}
var list=all.filter(function(x){return F==='all'||(F==='mine'?mine(x):x.status===F);});
if(!list.length){el.innerHTML='<p style="color:#B0C4DE;font-size:13px">'+(all.length?'No incidents for this filter.':'No incidents reported yet.')+'</p>';return;}
var head='<div class="sf-main sf-hd" style="cursor:default;padding:0 12px 6px;font-size:12px;font-weight:700;color:#8FA6BF"><div>Incident</div><div class="sf-hide">Severity</div><div>Status</div><div class="sf-hide">Assigned to</div></div>';
el.innerHTML=head+list.map(function(x){var o=OPEN===String(x.id);return '<div class="sf-row"><div class="sf-main" data-id="'+x.id+'"><div style="min-width:0"><div style="font-weight:700;overflow-wrap:anywhere">'+esc(x.title)+'</div><div style="font-size:12px;color:#8FA6BF">'+esc(x.type)+' • '+esc(x.date)+(x.time?' '+esc(x.time):'')+(x.location?' • '+esc(x.location):'')+'</div></div><div class="sf-hide">'+pill(x.severity,SEV)+'</div><div>'+pill(x.status,STA)+'</div><div class="sf-hide" style="font-size:13px">'+esc(x.assignedName||'Unassigned')+'</div></div>'+(o?detail(x):'')+'</div>';}).join('');
el.onclick=function(e){var s=e.target.closest('[data-save]');if(s){save(s.dataset.save);return;}var m=e.target.closest('.sf-main');if(m&&!m.classList.contains('sf-hd')){OPEN=(OPEN===m.dataset.id?null:m.dataset.id);render();}};}
async function save(id){var st=g('sfSt'),as=g('sfAs'),nt=g('sfNt'),ms=g('sfMsg');if(!st)return;ms.textContent='Saving…';
try{var o=as.options[as.selectedIndex];var r=await fetch('/api/incidents/'+encodeURIComponent(id),{method:'PUT',headers:H(true),body:JSON.stringify({status:st.value,notes:nt.value,assignedTo:as.value,assignedName:as.value?o.text:''})});var d=await r.json();if(!d.ok){ms.textContent='Error: '+(d.msg||'failed');return;}OPEN=null;await window.loadIncidents();}catch(e){ms.textContent='Error: '+e.message;}}
window.setIncFilter=function(f){F=f;OPEN=null;render();};
window.renderIncidents=render;
window.loadIncidents=async function(){try{var r=await fetch('/api/incidents',{headers:H()});var d=await r.json();window._allIncidents=(d.ok&&d.incidents)||[];
if(canManage()&&!PEOPLE){PEOPLE=[];try{var pr=await fetch('/api/people',{headers:H()});var pj=await pr.json();PEOPLE=(pj.users||[]).map(function(p){return {u:p.username,n:((p.firstName||'')+' '+(p.lastName||'')).trim()||p.username};}).filter(function(p){return p.u;});}catch(e){}}
render();}catch(e){}};

setInterval(function(){var l=g('incidentList');if(l&&l.getClientRects().length&&OPEN===null&&!document.hidden)window.loadIncidents();},30000);

var LV={INFO:['#12304F','#7FB8FF'],WARNING:['#3A2A0C','#FFC24D'],ALERT:['#3A1418','#FF8A8F']},MSG=null,WHO=null,EARL=false,CUR=null,LOADED=false,TM=null;
function tokOK(){return !!((window.getToken&&window.getToken())||localStorage.getItem('emsboard_token'));}
function canPost(){return ['admin','agency_admin','dispatcher','supervisor'].indexOf(String(me().role||'').toLowerCase())>-1;}
function shell(el){ var h='<div class="card" style="margin-top:12px"><h2 style="margin:0 0 4px">Safety messages</h2><p style="font-size:13px;color:#B0C4DE;margin:0 0 4px">The newest message shows as a banner on the dashboard until it is cleared.</p>';
if(canPost()) h+='<div style="display:flex;flex-direction:column;gap:8px;margin:12px 0"><textarea id="sfMsgT" maxlength="500" rows="3" placeholder="Write a safety message for your crews..." style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;background:#0A1628;color:#fff;border:1px solid #2A3F5F"></textarea><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><select id="sfMsgL" style="padding:8px;border-radius:8px;background:#0A1628;color:#fff;border:1px solid #2A3F5F"><option>INFO</option><option>WARNING</option><option>ALERT</option></select><button type="button" data-post="1" style="background:#C1272D;border:0;padding:9px 16px;border-radius:8px;color:#fff;font-weight:800;cursor:pointer">Post message</button><button type="button" data-clear="1" style="background:none;border:1px solid #2A3F5F;padding:8px 12px;border-radius:8px;color:#B0C4DE;font-weight:700;cursor:pointer">Clear banner</button><span id="sfMsgM" style="font-size:12px;color:#B0C4DE"></span></div></div>';
el.innerHTML=h+'<div id="sfMsgList" style="margin-top:8px"></div></div>';
el.onclick=function(e){ var t; if(e.target.closest('[data-earlier]')){ EARL=!EARL; renderMsgs(); return; } if(e.target.closest('[data-post]')) return postMsg(); if(e.target.closest('[data-clear]')) return clearMsg(); }; }
function renderMsgs(){ var el=g('sfMsgList'); if(!el)return; var L=(MSG&&MSG.messages)||[];
if(!L.length){ el.innerHTML='<p style="color:#B0C4DE;font-size:13px">No safety messages posted yet.</p>'; return; }
var card=function(m){ var c=LV[m.level]||LV.INFO, pct=MSG.total?Math.min(100,Math.round(100*m.readCount/MSG.total)):0;
var h='<div style="background:#12233D;border:1px solid #1E3555;border-radius:10px;padding:12px;margin-bottom:8px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><span class="sf-pill" style="background:'+c[0]+';color:'+c[1]+'">'+esc(m.level)+'</span><span style="font-size:12px;color:#8FA6BF">'+esc(fmt(m.postedAt))+' • '+esc(m.postedBy||'')+(m.active?' • Showing now':'')+'</span></div><div style="margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere">'+esc(m.text)+'</div>';
return h+'</div>'; }; var rest=L.slice(1,11); el.innerHTML=card(L[0])+(rest.length?'<button type="button" data-earlier="1" style="background:none;border:1px solid #2A3F5F;color:#B0C4DE;font-weight:700;font-size:13px;padding:8px 12px;border-radius:8px;cursor:pointer;margin:2px 0 10px">'+(EARL?'Hide':'Show')+' earlier messages ('+rest.length+')</button>'+(EARL?rest.map(card).join(''):''):''); }
window.loadSafetyMsgs=async function(){ var el=g('sfMsgs'); if(!el)return; if(!g('sfMsgList')) shell(el); try{ var r=await fetch('/api/safety-messages',{headers:H()}); var d=await r.json(); MSG=d.ok?d:{messages:[],total:0}; }catch(e){ MSG={messages:[],total:0}; } renderMsgs(); };
async function postMsg(){ var t=g('sfMsgT'),ms=g('sfMsgM'); if(!t)return; if(!t.value.trim()){ ms.textContent='Enter a message first.'; return; } ms.textContent='Posting…';
try{ var r=await fetch('/api/safety-message',{method:'PUT',headers:H(true),body:JSON.stringify({text:t.value.trim(),level:g('sfMsgL').value})}); var d=await r.json(); if(!d.ok){ ms.textContent='Error: '+(d.msg||'failed'); return; } t.value=''; ms.textContent='Posted.'; await window.loadSafetyMsgs(); if(window.loadData)window.loadData(); }catch(e){ ms.textContent='Error: '+e.message; } }
async function clearMsg(){ var ms=g('sfMsgM'); try{ var r=await fetch('/api/safety-message',{method:'DELETE',headers:H()}); var d=await r.json(); if(ms)ms.textContent=(d&&d.ok===false)?('Error: '+(d.msg||'failed')):'Banner cleared.'; await window.loadSafetyMsgs(); if(window.loadData)window.loadData(); }catch(e){ if(ms)ms.textContent='Error: '+e.message; } }
document.addEventListener('DOMContentLoaded',function(){ setInterval(function(){ var m=g('sfMsgList'); if(m&&m.getClientRects().length&&!document.hidden) window.loadSafetyMsgs(); },30000);
});

var TR=null;
function canTrends(){ return ['admin','agency_admin','supervisor','dispatcher'].indexOf(String(me().role||'').toLowerCase())>-1; }
function mlab(k){ var p=String(k).split('-'); try{ return new Date(+p[0],+p[1]-1,1).toLocaleString([],{month:'short'}); }catch(e){ return k; } }
function drawTrends(){ var el=g('sfTrends'); if(!el||!TR)return; var M=TR.months||[],T=TR.types||[],mx=Math.max.apply(null,[1].concat(M.map(function(x){return x.c;}))),tx=Math.max.apply(null,[1].concat(T.map(function(x){return x.c;})));
var bars=M.map(function(x,i){ var hh=Math.round(x.c/mx*110); return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%"><div style="font-size:12px;font-weight:700">'+x.c+'</div><div style="width:100%;height:'+hh+'px;min-height:2px;background:'+(i===M.length-1?'#C1272D':'#2A5FA8')+';border-radius:4px 4px 0 0"></div></div>'; }).join('');
var labs=M.map(function(x){ return '<div style="flex:1;text-align:center">'+esc(mlab(x.m))+'</div>'; }).join('');
var types=T.length?T.map(function(x){ return '<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px"><span>'+esc(x.type)+'</span><b>'+x.c+'</b></div><div style="height:6px;border-radius:3px;background:#1E3555"><div style="width:'+Math.round(x.c/tx*100)+'%;height:6px;border-radius:3px;background:#2A5FA8"></div></div></div>'; }).join(''):'<p style="color:#8FA6BF;font-size:13px">No incidents in the last 6 months.</p>';
var a=TR.avgDays, avg=(a==null)?'No data yet':(a<1?Math.max(1,Math.round(a*24))+' hours':a.toFixed(1)+' days');
function tile(l,v){ return '<div style="background:#12233D;border:1px solid #1E3555;border-radius:10px;padding:14px;margin-bottom:10px"><div style="font-size:12px;font-weight:700;color:#8FA6BF">'+l+'</div><div style="font-size:26px;font-weight:800">'+v+'</div></div>'; }
var panel=function(t,b){ return '<div style="min-width:0"><div style="font-size:14px;font-weight:800;margin-bottom:12px">'+t+'</div>'+b+'</div>'; };
el.innerHTML='<div class="card" style="margin-top:12px"><h2 style="margin:0 0 12px">Trends</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px">'+panel('Incidents by month','<div style="display:flex;align-items:flex-end;gap:10px;height:140px">'+bars+'</div><div style="display:flex;gap:10px;font-size:12px;color:#8FA6BF;margin-top:6px">'+labs+'</div>')+panel('By type, last 6 months',types)+'<div>'+tile('Average time to resolve',avg)+tile('Open right now',TR.open)+tile('Resolved, last 6 months',TR.resolved)+'</div></div></div>'; }
window.loadTrends=async function(){ var el=g('sfTrends'); if(!el)return; if(!canTrends()){ el.innerHTML=''; return; } try{ var tz=window.__TZ||(Intl.DateTimeFormat().resolvedOptions().timeZone)||'UTC'; var r=await fetch('/api/incidents/trends?tz='+encodeURIComponent(tz),{headers:H()}); var d=await r.json(); if(d.ok){ TR=d; drawTrends(); } }catch(e){} };
var _li=window.loadIncidents; window.loadIncidents=async function(){ await _li(); if(g('sfTrends')) window.loadTrends(); };

function mount(el){ F='all'; OPEN=null; el.innerHTML=CARD+'<div id="sfTrends"></div>'; window.loadIncidents(); window.loadSafetyMsgs(); if(g('msgBtn')){ var rb=el.querySelector('button[onclick*="INC.open"]'); if(rb) rb.remove(); } }
var Y=0;
function lock(){ var b=document.body.style; if(b.position==='fixed')return; Y=window.pageYOffset||0; b.position='fixed'; b.top=(-Y)+'px'; b.left='0'; b.right='0'; }
function unlock(){ var b=document.body.style; b.position=''; b.top=''; b.left=''; b.right=''; window.scrollTo(0,Y); }
function close(){ var o=g('sfOv'); if(!o)return; o.remove(); unlock(); }
function open(){ if(g('sfOv'))return; var o=document.createElement('div'); o.id='sfOv'; o.style.cssText='position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147482000;background:#0A1628;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch';
o.innerHTML='<div style="position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:#12233D;border-bottom:1px solid #1E3555"><b style="font-size:18px;color:#fff">Safety</b><button type="button" id="sfX" aria-label="Close" style="background:none;border:0;color:#B0C4DE;font-size:22px;padding:4px 10px;cursor:pointer">&#10005;</button></div><div id="sfBody" style="padding:0 12px 24px"></div>';
document.body.appendChild(o); lock(); mount(g('sfBody')); g('sfX').onclick=close; }
document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&g('sfOv')&&!g('incOv')) close(); });
window.SAFETY={mount:mount,open:open,close:close};
document.addEventListener('DOMContentLoaded',function(){ var r=g('sfRoot'); if(r) mount(r); });
})();
