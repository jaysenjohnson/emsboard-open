(function(){
if(window.INC) return;
var INC=window.INC={};
function tok(){ try{ return localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
function g(i){ return document.getElementById(i); }
function pad(n){ return (n<10?'0':'')+n; }
function opts(a){ return a.map(function(x){ return '<option>'+x+'</option>'; }).join(''); }
var TRI='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17v.5"/></svg>';
var IS='width:100%;box-sizing:border-box;padding:10px;border-radius:8px;background:#0A1628;color:#fff;border:1px solid #1E3A5F;font:16px system-ui,sans-serif;color-scheme:dark';
function fld(label,inner,span){ return '<label style="display:flex;flex-direction:column;gap:4px;font-size:13px;color:#B0C4DE;'+(span?'grid-column:1/-1':'')+'">'+label+inner+'</label>'; }
function build(){
 var o=document.createElement('div'); o.id='incOv'; o.setAttribute('style','position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:rgba(0,0,0,.72);display:none;align-items:flex-start;justify-content:center;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:4vh 12px');
 o.innerHTML='<form id="incF" role="dialog" aria-modal="true" aria-label="Report an incident" style="background:#14213D;border:1px solid #1E3A5F;border-radius:14px;width:100%;max-width:580px;box-sizing:border-box;padding:18px;color:#fff;font-family:system-ui,sans-serif">'
 +'<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px"><b style="font-size:19px">Report an incident</b><button type="button" id="incX" aria-label="Close" style="background:none;border:none;color:#B0C4DE;font-size:24px;cursor:pointer;padding:4px 8px">&times;</button></div>'
 +'<div style="font-size:13px;color:#B0C4DE;margin-bottom:12px">Supervisors are notified immediately.</div>'
 +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">'
 +fld('Incident title *','<input id="incT" maxlength="120" style="'+IS+'">',1)
 +fld('Date','<input id="incD" type="date" style="'+IS+'">')+fld('Time','<input id="incTm" type="time" style="'+IS+'">')
 +fld('Location','<input id="incL" maxlength="120" style="'+IS+'">')
 +fld('Type','<select id="incTy" style="'+IS+'">'+opts(['Patient / Medical','Vehicle / Accident','Workplace Injury','Equipment Failure','Security / Threat','Other'])+'</select>')
 +fld('Severity','<select id="incS" style="'+IS+'">'+opts(['Low','Medium','High','Critical'])+'</select>')
 +fld('People involved','<input id="incP" maxlength="500" style="'+IS+'">',1)
 +fld('What happened? *','<textarea id="incDe" maxlength="5000" style="'+IS+';min-height:100px"></textarea>',1)
 +fld('Actions taken','<textarea id="incA" maxlength="2000" style="'+IS+';min-height:60px"></textarea>',1)
 +'</div><div id="incMsg" role="status" style="font-size:13px;min-height:18px;margin-top:10px"></div>'
 +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button type="button" id="incC" style="padding:10px 16px;border-radius:8px;border:1px solid #1E3A5F;background:#0A1628;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer">Cancel</button><button type="submit" id="incSub" style="padding:10px 18px;border-radius:8px;border:none;background:#C1272D;color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer">Submit report</button></div></form>';
 document.body.appendChild(o); g('incX').onclick=g('incC').onclick=function(){ INC.close(); }; g('incF').onsubmit=function(e){ return INC.submit(e); }; return o; }
INC.open=function(){ var o=g('incOv')||build(); var d=new Date(); g('incD').value=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); g('incTm').value=pad(d.getHours())+':'+pad(d.getMinutes());
 ['incT','incL','incP','incDe','incA'].forEach(function(i){ g(i).value=''; }); g('incTy').selectedIndex=0; g('incS').selectedIndex=0; g('incMsg').textContent=''; g('incSub').disabled=false;
 o.style.display='flex'; if(!INC._lk){ INC._lk=1; INC._y=window.pageYOffset||0; var bs=document.body.style; bs.position='fixed'; bs.top='-'+INC._y+'px'; bs.left='0'; bs.right='0'; bs.width='100%'; } setTimeout(function(){ g('incT').focus(); },50); };
INC.close=function(){ var o=g('incOv'); if(o) o.style.display='none'; if(INC._lk){ INC._lk=0; var bs=document.body.style; bs.position=''; bs.top=''; bs.left=''; bs.right=''; bs.width=''; window.scrollTo(0,INC._y||0); } };
INC.submit=function(e){ e.preventDefault(); var m=g('incMsg'), b=g('incSub'), t=g('incT').value.trim(), de=g('incDe').value.trim();
 if(!t||!de){ m.style.color='#FF8A80'; m.textContent='Title and "What happened?" are required.'; return false; }
 b.disabled=true; m.style.color='#B0C4DE'; m.textContent='Sending...';
 fetch('/api/incidents',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok()},body:JSON.stringify({title:t,date:g('incD').value,time:g('incTm').value,location:g('incL').value,type:g('incTy').value,severity:g('incS').value,peopleInvolved:g('incP').value,description:de,actionsTaken:g('incA').value})})
 .then(function(r){ return r.json(); }).then(function(d){
  if(d&&d.ok){ m.style.color='#4CAF50'; m.textContent='Incident reported. Supervisors have been notified.'; try{ if(window.loadIncidents) window.loadIncidents(); }catch(x){} setTimeout(INC.close,1500); }
  else { b.disabled=false; m.style.color='#FF8A80'; m.textContent=(d&&d.msg)||'Could not send the report'; } })
 .catch(function(){ b.disabled=false; m.style.color='#FF8A80'; m.textContent='Network error. Try again.'; });
 return false; };
document.addEventListener('keydown',function(e){ var o=g('incOv'); if(e.key==='Escape'&&o&&o.style.display==='flex') INC.close(); });
function pill(){ if(g('incHdrBtn')) return; var ref=g('lmHdrBtn')||g('msgBtn'); if(!ref) return;
 var w=ref.parentElement, nw=w.cloneNode(false); nw.removeAttribute('id'); var b=document.createElement('button'); b.type='button'; b.id='incHdrBtn'; b.title='Report an incident';
 b.setAttribute('style','height:38px;padding:0 14px;border-radius:10px;border:none;background:#C1272D;color:#fff;font:700 14px system-ui,sans-serif;display:flex;align-items:center;gap:8px;cursor:pointer;white-space:nowrap');
 b.innerHTML=TRI+'<span>Report incident</span>'; b.onclick=INC.open; nw.appendChild(b); w.parentElement.insertBefore(nw,w); }
function mob(){ if(g('msgBtn')) return; var mn=g('avatarMenu'); if(!mn||g('incMenuBtn')) return;
 var ref=mn.children[1]||mn.firstElementChild, mb=document.createElement('button'); mb.type='button'; mb.id='incMenuBtn'; mb.setAttribute('style',ref?ref.getAttribute('style'):'');
 mb.textContent='\uD83D\uDEA8 Report an incident'; mb.onclick=function(){ if(window.closeAvatarMenu) window.closeAvatarMenu(); INC.open(); }; mn.insertBefore(mb,mn.children[2]||null); }
var OFF=false;
function upd(){ var b=g('incHdrBtn'), w=b&&b.parentElement; if(w){ if(w.dataset.d===undefined) w.dataset.d=w.style.display; w.style.display=OFF?'none':w.dataset.d; } var m=g('incMenuBtn'); if(m) m.style.display=OFF?'none':'block'; var l=g('incLogBtn'); if(l) l.style.display=OFF?'none':'block'; }
function chk(){ if(!tok()) return; fetch('/api/features',{headers:{Authorization:'Bearer '+tok()}}).then(function(r){ return r.json(); }).then(function(j){ OFF=((j&&j.disabled)||[]).indexOf('safety')>=0; upd(); }).catch(function(){}); }
if(typeof window.applyFeatureToggles==='function'){ var _af=window.applyFeatureToggles; window.applyFeatureToggles=function(){ var r=_af.apply(this,arguments); try{ OFF=(window._disabledFeatures||[]).indexOf('safety')>=0; upd(); }catch(e){} return r; }; }
function mob2(){ if(g('msgBtn')) return; var mn=g('avatarMenu'), rep=g('incMenuBtn'); if(!mn||!rep||g('incLogBtn')) return; var bt=document.createElement('button'); bt.id='incLogBtn'; bt.className=rep.className; bt.setAttribute('style',rep.getAttribute('style')||''); bt.textContent='\uD83D\uDCCB Incident log'; bt.onclick=function(){ if(window.closeAvatarMenu) window.closeAvatarMenu(); if(window.SAFETY) SAFETY.open(); }; mn.insertBefore(bt,rep.nextSibling); if(OFF) bt.style.display='none'; }
setTimeout(mob2,300); setTimeout(mob2,1800); setTimeout(chk,800); setInterval(chk,60000);
pill(); mob(); setTimeout(function(){ pill(); mob(); },1500);
})();
