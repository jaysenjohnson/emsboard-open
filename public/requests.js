/* Shift requests: trades, time off, pick-ups of open shifts. Used by the desktop and phone pages. */
(function(){
if(window.__REQ) return; window.__REQ=1;
var D=document, ST={tab:'mine',data:null,opts:null,type:'TRADE',msg:''}, POLL=null;
function tok(){ return (window.getToken&&window.getToken())||localStorage.getItem('emsboard_token')||''; }
function g(id){ return D.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
async function api(path,method,body){
  var o={method:method||'GET',headers:{Authorization:'Bearer '+tok()}};
  if(body){ o.headers['Content-Type']='application/json'; o.body=JSON.stringify(body); }
  var r=await fetch(path,o); return r.json();
}
function today(){ try{ return new Date().toLocaleDateString('en-CA',{timeZone:window.__TZ||undefined}); }catch(e){ return new Date().toISOString().slice(0,10); } }
function dlabel(d){ try{ return new Date(d+'T12:00:00').toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'}); }catch(e){ return d; } }
function fs(s){ return s&&s.unit ? s.unit+' '+dlabel(s.date)+' '+s.time : 'a shift that no longer exists'; }
var CSS='#reqOv{position:fixed;inset:0;z-index:2147481000;background:var(--v2-bg,#0A1628);color:var(--v2-text,#fff);overflow:auto;-webkit-overflow-scrolling:touch}'+
'#reqOv .rq-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:var(--v2-surface,#12233D);border-bottom:1px solid var(--v2-border,#1E3555)}'+
'#reqOv .rq-body{max-width:760px;margin:0 auto;padding:12px 12px 40px}'+
'#reqOv .rq-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px}'+
'#reqOv .rq-tab,#reqOpen{border:1px solid var(--v2-border,#2A3F5F);background:var(--v2-surface,#12233D);color:var(--v2-text,#fff);padding:9px 14px;border-radius:10px;font-weight:700;cursor:pointer;font-size:14px}'+
'#reqOv .rq-tab.on{background:var(--agency-primary,#0B5ED7);border-color:var(--agency-primary,#0B5ED7);color:#fff}'+
'#reqOv .rq-card{background:var(--v2-surface,#12233D);border:1px solid var(--v2-border,#1E3555);border-radius:12px;padding:12px;margin-bottom:10px}'+
'#reqOv .rq-pill{display:inline-block;font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:#2A3F5F;color:#fff}'+
'#reqOv .rq-muted{color:var(--v2-muted,#8FA6BF);font-size:13px}'+
'#reqOv select,#reqOv input,#reqOv textarea{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid var(--v2-border,#2A3F5F);background:var(--v2-bg,#0A1628);color:var(--v2-text,#fff);font-size:15px;margin:4px 0 10px}'+
'#reqOv label{font-size:13px;font-weight:700}'+
'#reqOv .rq-btn{border:0;border-radius:8px;padding:9px 14px;font-weight:800;cursor:pointer;color:#fff;background:#0B5ED7;margin:6px 8px 0 0}'+
'#reqOv .rq-btn.g{background:#00843D}#reqOv .rq-btn.r{background:#C1272D}#reqOv .rq-btn.x{background:#2A3F5F}'+
'#reqBar{margin:8px 0 12px}#reqBadge{display:inline-block;min-width:18px;padding:0 6px;margin-left:6px;border-radius:999px;background:#C1272D;color:#fff;font-size:12px;line-height:18px;text-align:center}';
function css(){ if(g('reqCss')) return; var s=D.createElement('style'); s.id='reqCss'; s.textContent=CSS; D.head.appendChild(s); }
var STAT={PENDING_PEER:['Waiting for the other person','#B7791F'],PENDING:['Waiting for a supervisor','#B7791F'],APPROVED:['Approved','#00843D'],DENIED:['Denied','#C1272D'],CANCELLED:['Cancelled','#52637A']};
var TYPE={TRADE:'Shift trade',TIME_OFF:'Time off',PICKUP:'Pick up an open shift'};
function describe(r){
  if(r.type==='TRADE') return esc(r.requesterName)+' gives <b>'+esc(fs(r.shift))+'</b> and takes <b>'+esc(fs(r.peerShift))+'</b> from '+esc(r.peerName);
  if(r.type==='PICKUP') return esc(r.requesterName)+' wants to pick up <b>'+esc(fs(r.shift))+'</b>';
  return esc(r.requesterName)+' asks for <b>'+esc(dlabel(r.startDate))+(r.endDate&&r.endDate!==r.startDate?' to '+esc(dlabel(r.endDate)):'')+'</b> off';
}
function card(r,mode){
  var s=STAT[r.status]||[r.status,'#52637A'], h='<div class="rq-card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><b>'+esc(TYPE[r.type]||r.type)+'</b><span class="rq-pill" style="background:'+s[1]+'">'+esc(s[0])+'</span></div><div style="margin:8px 0">'+describe(r)+'</div>';
  if(r.reason) h+='<div class="rq-muted">Note: '+esc(r.reason)+'</div>';
  if(r.decisionNote) h+='<div class="rq-muted">Decision note: '+esc(r.decisionNote)+(r.decidedBy?' ('+esc(r.decidedBy)+')':'')+'</div>';
  if(mode==='forMe') h+='<button class="rq-btn g" data-a="accept" data-id="'+r.id+'">Accept the trade</button><button class="rq-btn r" data-a="decline" data-id="'+r.id+'">Decline</button>';
  else if(mode==='approve'){
    h+='<input data-note="'+r.id+'" maxlength="200" placeholder="Note (optional)">';
    if(r.type==='TIME_OFF') h+='<div class="rq-muted">Approving turns this person\'s shifts on those days into open shifts.</div>';
    h+='<button class="rq-btn g" data-a="approve" data-id="'+r.id+'">Approve</button><button class="rq-btn r" data-a="deny" data-id="'+r.id+'">Deny</button>';
  } else if(mode==='mine' && (r.status==='PENDING'||r.status==='PENDING_PEER') && r.mine) h+='<button class="rq-btn x" data-a="cancel" data-id="'+r.id+'">Cancel request</button>';
  return h+'</div>';
}
function opt(v,t){ return '<option value="'+esc(v)+'">'+esc(t)+'</option>'; }
function formHtml(){
  var o=ST.opts||{mine:[],open:[],others:[]}, h='<div class="rq-card"><label>What do you need?</label><select id="rqType"><option value="TRADE"'+(ST.type==='TRADE'?' selected':'')+'>Trade shifts with someone</option><option value="TIME_OFF"'+(ST.type==='TIME_OFF'?' selected':'')+'>Ask for time off</option><option value="PICKUP"'+(ST.type==='PICKUP'?' selected':'')+'>Pick up an open shift</option></select>';
  if(ST.type==='TRADE'){
    h+='<label>Your shift to give away</label><select id="rqShift">'+(o.mine.length?o.mine.map(function(s){ return opt(s.id,fs(s)); }).join(''):opt('','You have no upcoming shifts'))+'</select>';
    h+='<label>Shift you want in return</label><select id="rqPeer">'+(o.others.length?o.others.map(function(s){ return opt(s.id,(s.crew||'Someone')+' - '+fs(s)); }).join(''):opt('','No one else has upcoming shifts'))+'</select>';
    h+='<div class="rq-muted">The other person has to accept first. Then a supervisor approves.</div>';
  } else if(ST.type==='PICKUP'){
    h+='<label>Open shift</label><select id="rqShift">'+(o.open.length?o.open.map(function(s){ return opt(s.id,fs(s)+' ('+(s.type==='WHEELCHAIR'?'Wheelchair':'Ambulance')+')'); }).join(''):opt('','There are no open shifts right now'))+'</select><div class="rq-muted">A supervisor approves pick-ups.</div>';
  } else {
    h+='<label>First day off</label><input type="date" id="rqStart" min="'+today()+'" value="'+today()+'"><label>Last day off</label><input type="date" id="rqEnd" min="'+today()+'" value="'+today()+'">';
  }
  h+='<label>Note (optional)</label><textarea id="rqReason" rows="2" maxlength="500"></textarea><button class="rq-btn" data-a="submit">Send request</button></div>';
  return h;
}
function render(){
  var b=g('rqBody'); if(!b) return; var d=ST.data||{mine:[],forMe:[],toApprove:[],history:[],isManager:false};
  var tabs='<div class="rq-tabs"><button class="rq-tab'+(ST.tab==='mine'?' on':'')+'" data-tab="mine">My requests'+(d.forMe.length?' ('+d.forMe.length+' for you)':'')+'</button><button class="rq-tab'+(ST.tab==='new'?' on':'')+'" data-tab="new">New request</button>'+(d.isManager?'<button class="rq-tab'+(ST.tab==='appr'?' on':'')+'" data-tab="appr">To approve ('+d.toApprove.length+')</button>':'')+'</div>';
  var h=tabs+(ST.msg?'<div class="rq-card" style="border-color:#00843D">'+esc(ST.msg)+'</div>':'');
  if(ST.tab==='new') h+=formHtml();
  else if(ST.tab==='appr'){ h+=d.toApprove.length?d.toApprove.map(function(r){ return card(r,'approve'); }).join(''):'<p class="rq-muted">Nothing is waiting for approval.</p>'; if(d.history.length) h+='<h3 style="margin:18px 0 8px">Recent decisions</h3>'+d.history.map(function(r){ return card(r,'view'); }).join(''); }
  else { if(d.forMe.length) h+='<h3 style="margin:0 0 8px">Waiting for your answer</h3>'+d.forMe.map(function(r){ return card(r,'forMe'); }).join(''); h+='<h3 style="margin:14px 0 8px">Your requests</h3>'+(d.mine.length?d.mine.map(function(r){ return card(r,'mine'); }).join(''):'<p class="rq-muted">You have not made any requests yet.</p>'); }
  b.innerHTML=h;
}
async function load(){ try{ var d=await api('/api/shift-requests'); if(d.ok){ ST.data=d; badge(d); } }catch(e){} render(); }
async function loadOpts(){ try{ var d=await api('/api/shift-requests/shifts'); if(d.ok) ST.opts=d; }catch(e){} }
function badge(d){ var n=(d.forMe||[]).length+(d.toApprove||[]).length, e=g('reqBadge'); if(e){ e.textContent=n||''; e.style.display=n?'inline-block':'none'; } }
async function act(a,id){
  var res;
  if(a==='accept'||a==='decline') res=await api('/api/shift-requests/'+id+'/respond','POST',{accept:a==='accept'});
  else if(a==='cancel') res=await api('/api/shift-requests/'+id+'/cancel','POST',{});
  else if(a==='approve'||a==='deny'){ var n=D.querySelector('[data-note="'+id+'"]'); res=await api('/api/shift-requests/'+id+'/decide','POST',{approve:a==='approve',note:n?n.value:''}); }
  ST.msg=res&&res.ok?(res.msg||'Done.'):('Could not do that: '+((res&&res.msg)||'error')); await load(); if(window.loadData) try{ window.loadData(); }catch(e){}
}
async function submit(){
  var t=ST.type, body={type:t,reason:(g('rqReason')||{}).value||''};
  if(t==='TRADE'){ body.shiftId=(g('rqShift')||{}).value; body.peerShiftId=(g('rqPeer')||{}).value; }
  else if(t==='PICKUP'){ body.shiftId=(g('rqShift')||{}).value; }
  else { body.startDate=(g('rqStart')||{}).value; body.endDate=(g('rqEnd')||{}).value; }
  var res=await api('/api/shift-requests','POST',body);
  if(res.ok){ ST.msg=res.msg||'Request sent.'; ST.tab='mine'; await load(); } else { ST.msg='Could not send: '+(res.msg||'error'); render(); }
}
function openOv(){
  if(g('reqOv')) return; css();
  var o=D.createElement('div'); o.id='reqOv';
  o.innerHTML='<div class="rq-top"><b style="font-size:18px">Shift requests</b><button type="button" id="rqX" aria-label="Close" style="background:none;border:0;color:inherit;font-size:22px;padding:4px 10px;cursor:pointer">&#10005;</button></div><div class="rq-body" id="rqBody"><p class="rq-muted">Loading...</p></div>';
  D.body.appendChild(o); D.body.style.overflow='hidden';
  g('rqX').onclick=closeOv;
  o.addEventListener('click',function(e){
    var t=e.target.closest('[data-tab]'); if(t){ ST.tab=t.dataset.tab; ST.msg=''; if(ST.tab==='new') loadOpts().then(render); render(); return; }
    var b=e.target.closest('[data-a]'); if(!b) return; if(b.dataset.a==='submit') return submit(); act(b.dataset.a,b.dataset.id);
  });
  o.addEventListener('change',function(e){ if(e.target.id==='rqType'){ ST.type=e.target.value; render(); } });
  ST.msg=''; load(); loadOpts();
}
function closeOv(){ var o=g('reqOv'); if(o) o.remove(); D.body.style.overflow=''; load(); }
D.addEventListener('keydown',function(e){ if(e.key==='Escape'&&g('reqOv')) closeOv(); });
function ensureBar(){
  if(g('reqBar')||!tok()) return; var host=null, tab=g('tab-shifts');
  if(!tab) return;
  var bar=D.createElement('div'); bar.id='reqBar'; bar.innerHTML='<button type="button" id="reqOpen">Shift requests <span id="reqBadge" style="display:none"></span></button>';
  if(tab.tagName==='SECTION'){ tab.insertBefore(bar,tab.firstChild); }
  else { var h2=tab.querySelector('.card > h2'); if(!h2) return; h2.parentNode.insertBefore(bar,h2.nextSibling); }
  bar.querySelector('button').onclick=openOv; css();
}
function tick(){ if(!tok()||D.hidden) return; ensureBar(); if(g('reqBar')||g('reqOv')) load(); }
D.addEventListener('DOMContentLoaded',function(){ var t=0; new MutationObserver(function(){ clearTimeout(t); t=setTimeout(ensureBar,300); }).observe(D.body,{childList:true,subtree:true}); setTimeout(tick,1500); POLL=setInterval(tick,60000); });
window.REQ={open:openOv,close:closeOv};
})();
