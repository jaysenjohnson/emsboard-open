(function(){
if(window.LM) return;
var LM=window.LM={map:null,mk:{},fit:false,units:[]};
function tok(){ try{ return (typeof getToken==='function'?getToken():'')||localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
function api(path,opts){ opts=opts||{}; opts.headers=Object.assign({'Content-Type':'application/json',Authorization:'Bearer '+tok()},opts.headers||{}); return fetch(path,opts).then(function(r){ return r.json(); }); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
LM.api=api;
var st=document.createElement('style'); st.textContent='.lmPinWrap{background:none;border:none}.lmPin{background:#0B5ED7;color:#fff;border:2px solid #fff;border-radius:14px;padding:2px 8px;font:700 13px system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.5);white-space:nowrap}'; document.head.appendChild(st);
function loadLeaflet(cb){ if(window.L&&window.L.map) return cb(); if(LM._ll){ LM._ll.push(cb); return; } LM._ll=[cb]; var c=document.createElement('link'); c.rel='stylesheet'; c.href='/vendor/leaflet/leaflet.css'; document.head.appendChild(c); var s=document.createElement('script'); s.src='/vendor/leaflet/leaflet.js'; s.onload=function(){ var q=LM._ll; LM._ll=null; q.forEach(function(f){ f(); }); }; document.head.appendChild(s); }
function popupHtml(u){ return '<b>Unit '+esc(u.unit)+'</b><br>'+esc((u.crew||[]).join(', '))+'<br><span style="color:#667">updated '+u.ageSec+'s ago'+(u.acc?' \u00b7 \u00b1'+Math.round(u.acc)+' m':'')+'</span>'; }
function sync(){ var L=window.L; if(!LM.map||!L) return; var seen={}, pts=[]; LM.units.forEach(function(u){ seen[u.unit]=1; pts.push([u.lat,u.lng]); var m=LM.mk[u.unit]; if(m){ m.setLatLng([u.lat,u.lng]); m.getPopup().setContent(popupHtml(u)); } else { LM.mk[u.unit]=L.marker([u.lat,u.lng],{icon:L.divIcon({className:'lmPinWrap',html:'<div class="lmPin">'+esc(u.unit)+'</div>',iconSize:[48,28],iconAnchor:[24,14]})}).bindPopup(popupHtml(u)).addTo(LM.map); } });
  Object.keys(LM.mk).forEach(function(k){ if(!seen[k]){ LM.map.removeLayer(LM.mk[k]); delete LM.mk[k]; } });
  if(pts.length&&!LM.fit){ LM.fit=true; if(pts.length===1) LM.map.setView(pts[0],14); else LM.map.fitBounds(pts,{padding:[40,40],maxZoom:15}); } }
function note(){ var n=LM.units.length, b=document.getElementById('lmHdrCount'); if(b){ b.textContent=n; b.style.display=n?'':'none'; } var o=document.getElementById('lmOvNote'); if(o) o.textContent=n?(n+' unit'+(n>1?'s':'')+' on shift sharing location'):'No units are sharing location right now'; }
LM.refresh=function(){ if(!tok()) return Promise.resolve(); return api('/api/location/units').then(function(d){ LM.units=(d&&d.ok&&d.units)||[]; note(); sync(); }).catch(function(){}); };
LM.mount=function(el){ loadLeaflet(function(){ api('/api/location/config').then(function(c){ var L=window.L; if(LM.map){ LM.map.remove(); LM.map=null; } LM.mk={}; LM.fit=false; el.innerHTML=''; LM.map=L.map(el).setView([39.5,-98.35],4); L.tileLayer(c.tileUrl,{attribution:c.attribution||'',maxZoom:19,referrerPolicy:'origin'}).addTo(LM.map); LM.refresh(); setTimeout(function(){ if(LM.map) LM.map.invalidateSize(); },250); }); }); };
LM.openOverlay=function(){ var o=document.getElementById('lmOv');
 if(!o){ var sv={}; try{ sv=JSON.parse(localStorage.getItem('lmWin')||'{}'); }catch(e){}
  var w=Math.max(280,Math.min(sv.w||460,innerWidth-20)), h=Math.max(220,Math.min(sv.h||380,innerHeight-20));
  var x=Math.max(0,Math.min(sv.x==null?innerWidth-w-16:sv.x,innerWidth-w)), y=Math.max(0,Math.min(sv.y==null?innerHeight-h-16:sv.y,innerHeight-h));
  o=document.createElement('div'); o.id='lmOv';
  o.setAttribute('style','position:fixed;left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px;min-width:280px;min-height:220px;max-width:96vw;max-height:96vh;z-index:9000;display:flex;flex-direction:column;background:#0A1628;border:1px solid #2A3F5F;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.6);overflow:hidden;resize:both');
  o.innerHTML='<div id="lmOvBar" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;color:#fff;cursor:move;user-select:none;touch-action:none"><b style="font-size:14px">\uD83D\uDDFA\uFE0F Live Unit Map</b><span id="lmOvNote" style="font-size:12px;color:#9FB0C9;flex:1;text-align:right"></span><button type="button" id="lmOvClose" class="gray" style="margin:0;padding:3px 9px">\u2715</button></div><div id="lmOvMap" style="flex:1;min-height:150px"></div>';
  document.body.appendChild(o);
  var save=function(){ var r=o.getBoundingClientRect(); if(r.width<50) return; try{ localStorage.setItem('lmWin',JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height})); }catch(e){} };
  var bar=document.getElementById('lmOvBar'), dx=0, dy=0, dg=false;
  bar.onpointerdown=function(e){ if(e.target.id==='lmOvClose') return; dg=true; var r=o.getBoundingClientRect(); dx=e.clientX-r.left; dy=e.clientY-r.top; bar.setPointerCapture(e.pointerId); };
  bar.onpointermove=function(e){ if(!dg) return; o.style.left=Math.max(0,Math.min(e.clientX-dx,innerWidth-80))+'px'; o.style.top=Math.max(0,Math.min(e.clientY-dy,innerHeight-40))+'px'; };
  bar.onpointerup=function(){ if(dg){ dg=false; save(); } };
  document.getElementById('lmOvClose').onclick=LM.closeOverlay;
  if(window.ResizeObserver) new ResizeObserver(function(){ if(LM.map) LM.map.invalidateSize(); clearTimeout(LM._rsT); LM._rsT=setTimeout(save,400); }).observe(o);
 }
 o.style.display='flex'; LM.mount(document.getElementById('lmOvMap')); clearInterval(LM._ovT); LM._ovT=setInterval(LM.refresh,10000); };
LM.closeOverlay=function(){ var o=document.getElementById('lmOv'); if(o) o.style.display='none'; clearInterval(LM._ovT); };
document.addEventListener('keydown',function(e){ if(e.key==='Escape') LM.closeOverlay(); });
function addBtn(){ var m=document.getElementById('msgBtn'); if(!m||document.getElementById('lmHdrBtn')) return; var w=m.parentElement, nw=w.cloneNode(false); nw.removeAttribute('id'); var b=document.createElement('button'); b.type='button'; b.id='lmHdrBtn'; b.className='msg-btn'; b.title='Live unit map'; b.innerHTML='\uD83D\uDDFA\uFE0F<span class="msg-badge" id="lmHdrCount" style="display:none">0</span>'; b.onclick=LM.openOverlay; nw.appendChild(b); w.parentElement.insertBefore(nw,w); }
addBtn(); setTimeout(LM.refresh,2500); setInterval(function(){ if(!document.hidden&&document.getElementById('lmHdrBtn')) LM.refresh(); },30000);
LM.cfgLoad=function(){ if(!document.getElementById('lmTileUrl')) return; api('/api/location/config').then(function(c){ document.getElementById('lmTileUrl').value=c.isDefault?'':(c.tileUrl||''); document.getElementById('lmAttr').value=c.isDefault?'':(c.attribution||''); }); };
LM.cfgSave=function(reset){ var m=document.getElementById('lmCfgMsg'); var body=reset?{tileUrl:'',attribution:''}:{tileUrl:document.getElementById('lmTileUrl').value,attribution:document.getElementById('lmAttr').value}; api('/api/location/config',{method:'PUT',body:JSON.stringify(body)}).then(function(d){ m.textContent=d.ok?(reset?'Reset to the OpenStreetMap default.':'Saved.'):(d.msg||'Could not save'); m.style.color=d.ok?'#4CAF50':'#FF8A80'; if(d.ok&&reset){ document.getElementById('lmTileUrl').value=''; document.getElementById('lmAttr').value=''; } }); };
if(typeof window.openSettings==='function'&&!window._lmHooked){ window._lmHooked=1; var _o=window.openSettings; window.openSettings=function(){ var r=_o.apply(this,arguments); setTimeout(LM.cfgLoad,150); return r; }; }
})();
