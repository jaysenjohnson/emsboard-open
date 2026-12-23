(function(){
function tok(){
  try{
    var v=localStorage.getItem('emsboard_token');
    if(v&&/^eyJ/.test(v)) return v;
    for(var j=0;j<localStorage.length;j++){
      var x=localStorage.getItem(localStorage.key(j));
      if(x&&/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(x)) return x;
    }
  }catch(e){}
  return '';
}
function api(m,p,b){
  return fetch(p,{
    method:m,
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok()},
    body:b?JSON.stringify(b):undefined
  }).then(function(r){return r.json();});
}
function esc(s){
  var map={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){return map[c];});
}
function secs(t){
  return t?Math.max(0,(Date.now()-new Date(t).getTime())/1000):null;
}
function ago(s){
  if(s<90) return 'just now';
  if(s<3600) return Math.round(s/60)+' min ago';
  if(s<86400) return Math.round(s/3600)+' hr ago';
  return Math.round(s/86400)+' days ago';
}
function el(id){ return document.getElementById(id); }
function status(d){
  var s=secs(d.last_seen);
  if(s==null) return '<span style="color:#B0C4DE">Waiting for first connection</span>';
  if(s<400) return '<span style="color:#34D399">&#9679; Online</span>';
  return '<span style="color:#F5B462">&#9679; Offline</span> last seen '+ago(s);
}
function render(list){
  var box=el('tvdList'); if(!box) return;
  if(!list.length){ box.innerHTML='<div style="font-size:14px">No TVs added yet.</div>'; return; }
  box.innerHTML=list.map(function(d){
    return '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;'
      +'padding:10px 0;border-top:1px solid rgba(255,255,255,.08)">'
      +'<div style="flex:1;min-width:160px"><b>'+esc(d.name)+'</b>'
      +'<div style="font-size:13px">'+status(d)+'</div></div>'
      +'<button type="button" data-act="reset" data-id="'+esc(d.id)+'">New link</button>'
      +'<button type="button" data-act="del" data-id="'+esc(d.id)+'" style="color:#EF4444">Remove</button>'
      +'</div>';
  }).join('');
}
function load(){
  api('GET','/api/tv-displays').then(function(d){
    var c=el('tvDisplaysCard'); if(!c) return;
    if(!d||!d.ok){ c.style.display='none'; return; }
    c.style.display='';
    render(d.displays||[]);
  }).catch(function(){});
}
function showLink(name,key){
  var url=location.origin+'/tv?key='+key, n=el('tvdNew'); if(!n) return;
  n.innerHTML='<div style="background:rgba(52,211,153,.12);border:1px solid rgba(52,211,153,.5);'
    +'border-radius:12px;padding:12px;margin:10px 0"><b>Link for '+esc(name)+'</b>'
    +'<div style="font-size:13px;margin:4px 0 8px">Open this link on the TV and set it as the '
    +'browser home page. It is shown only once. If you lose it, use New link.</div>'
    +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
    +'<input id="tvdUrl" type="text" readonly value="'+esc(url)+'" style="flex:1;min-width:220px">'
    +'<button type="button" id="tvdCopy">Copy</button></div></div>';
  el('tvdCopy').onclick=function(){
    var i=el('tvdUrl'); i.select(); i.setSelectionRange(0,9999);
    var ok=false;
    try{
      if(navigator.clipboard&&window.isSecureContext){ navigator.clipboard.writeText(url); ok=true; }
      else ok=document.execCommand('copy');
    }catch(e){}
    el('tvdCopy').textContent=ok?'Copied':'Press Ctrl+C';
  };
}
document.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('#tvDisplaysCard button'); if(!b) return;
  if(b.id==='tvdAdd'){
    var nm=el('tvdName'), name=(nm.value||'').trim();
    if(!name){ nm.focus(); return; }
    api('POST','/api/tv-displays',{name:name}).then(function(d){
      if(!d.ok){ alert(d.msg||'Could not add'); return; }
      nm.value=''; showLink(name,d.key); load();
    });
    return;
  }
  var act=b.getAttribute('data-act'), id=b.getAttribute('data-id');
  if(!act) return;
  if(act==='reset'){
    if(!confirm('Make a new link for this TV? The old link stops working.')) return;
    var nameEl=b.parentElement.querySelector('b');
    api('POST','/api/tv-displays/'+id+'/reset').then(function(d){
      if(!d.ok){ alert(d.msg||'Could not reset'); return; }
      showLink(nameEl?nameEl.textContent:'TV',d.key); load();
    });
  }
  if(act==='del'){
    if(!confirm('Remove this TV? Its link stops working right away.')) return;
    api('DELETE','/api/tv-displays/'+id).then(function(d){
      if(!d.ok) alert(d.msg||'Could not remove');
      load();
    });
  }
});
var o=window.openSettings;
if(typeof o==='function'){
  window.openSettings=function(){
    var r=o.apply(this,arguments);
    setTimeout(load,400);
    return r;
  };
}
setTimeout(load,2000);
})();
