(function(){
if(window.LMM||!window.LM) return;
var R={w:null,t:null,pos:null,last:0,perm:'',unit:'',on:false};
var LMM=window.LMM={state:function(){ return {onShift:R.on,unit:R.unit,watching:R.w!==null,perm:R.perm,secure:!!window.isSecureContext}; }};
function $$(i){ return document.getElementById(i); }
function tok(){ try{ return localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
function papi(p,b){ return fetch(p,{method:b?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok()},body:b?JSON.stringify(b):undefined}).then(function(r){ return r.json(); }); }
function ui(){ var b=$$('lmLocBadge'), n=$$('lmNotice'); if(!b||!n) return; var bad=R.on&&R.perm==='denied';
 b.style.display=R.on?'':'none'; b.textContent=bad?'\uD83D\uDCCD Blocked':'\uD83D\uDCCD Live'; b.style.background=bad?'#C1272D':'#1E7B34';
 n.style.display=bad?'':'none'; n.textContent=window.isSecureContext?'Location is blocked for this site. You are on shift, but dispatch cannot see your unit. Allow location in your browser or phone settings.':'Location needs a secure (https) connection, so your unit cannot be shown to dispatch from this address.'; }
function build(){ if($$('lmLocBadge')) return; var ab=$$('avatarBtn'), mn=document.querySelector('main'); if(!ab||!mn) return;
 var w=ab.parentElement, b=document.createElement('span'); b.id='lmLocBadge'; b.title='Your location is shared with dispatch while you are on shift'; b.setAttribute('style','display:none;color:#fff;font:700 11px system-ui,sans-serif;padding:4px 8px;border-radius:12px;white-space:nowrap;margin-right:8px;flex-shrink:0'); w.parentElement.insertBefore(b,w);
 var n=document.createElement('div'); n.id='lmNotice'; n.setAttribute('style','display:none;background:#7A1F1F;color:#fff;font-size:13px;line-height:1.4;padding:10px 12px;border-radius:10px;margin:8px'); mn.insertBefore(n,mn.firstChild);
 var s=document.createElement('section'); s.id='tab-map'; s.className='hidden'; s.innerHTML='<div id="lmOvNote" style="font-size:13px;color:#9FB0C9;padding:4px 4px 8px"></div><div id="lmMobile" style="height:calc(100vh - 230px);height:calc(100dvh - 230px);min-height:260px;border-radius:12px;overflow:hidden"></div>'; var me=$$('tab-me'); me.parentElement.insertBefore(s,me.nextSibling);
 var nv=$$('nav'), nb=document.createElement('button'); nb.innerHTML='<span>\uD83D\uDDFA\uFE0F</span>Map'; nb.onclick=function(){ showMap(nb); }; nv.appendChild(nb); }
function showMap(btn){ ['board','shifts','messages','me'].forEach(function(x){ var e=$$('tab-'+x); if(e) e.classList.add('hidden'); }); $$('tab-map').classList.remove('hidden'); document.querySelectorAll('nav button').forEach(function(b){ b.classList.remove('on'); }); btn.classList.add('on'); LM.mount($$('lmMobile')); clearInterval(LM._mT); LM._mT=setInterval(function(){ if(!document.hidden) LM.refresh(); },10000); }
var _st=window.showTab; if(typeof _st==='function') window.showTab=function(t){ var m=$$('tab-map'); if(m) m.classList.add('hidden'); clearInterval(LM._mT); return _st.apply(this,arguments); };
function send(){ if(!R.pos||!R.on) return; R.last=Date.now(); var c=R.pos, b={lat:c.latitude,lng:c.longitude}; if(c.accuracy!=null) b.acc=c.accuracy; if(c.heading!=null&&!isNaN(c.heading)) b.hdg=c.heading; if(c.speed!=null&&!isNaN(c.speed)) b.spd=c.speed; papi('/api/location',b).then(function(d){ if(d&&d.tracking===false) stop(); }).catch(function(){}); }
function drop(){ if(R.w!==null){ try{ navigator.geolocation.clearWatch(R.w); }catch(e){} R.w=null; } clearInterval(R.t); R.t=null; }
function stop(){ drop(); R.pos=null; R.on=false; R.perm=''; ui(); }
function start(unit){ R.unit=unit||''; R.on=true; if(R.w===null){ if(!navigator.geolocation){ R.perm='denied'; ui(); return; }
  R.w=navigator.geolocation.watchPosition(function(p){ R.pos=p.coords; R.perm='ok'; ui(); if(Date.now()-R.last>14000) send(); },function(e){ if(e&&e.code===1){ R.perm='denied'; drop(); ui(); } },{enableHighAccuracy:true,maximumAge:10000,timeout:30000});
  R.t=setInterval(send,15000); } ui(); }
function check(){ if(!tok()){ if(R.on) stop(); return; } papi('/api/location/status').then(function(d){ if(d&&d.ok&&d.onShift) start(d.unit); else if(R.on) stop(); }).catch(function(){}); }
build(); setTimeout(check,3000); setInterval(check,60000); document.addEventListener('visibilitychange',function(){ if(!document.hidden) check(); });
})();
