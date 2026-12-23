/* EMSBoard v2 mobile: theme + light-mode contrast pass. Classic look: localStorage.setItem('emsboard_ui','classic') + reload */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  var de=document.documentElement; de.classList.add('v2m');
  var OK=['light','dark','device'], pref=null, agencyDef='device', last=null, synced=false;
  try{ pref=localStorage.getItem('emsboard_theme_cache')||null; agencyDef=localStorage.getItem('emsboard_theme_agency')||'device'; }catch(e){}
  if(OK.indexOf(pref)<0) pref=null; if(OK.indexOf(agencyDef)<0) agencyDef='device';
  var mq=window.matchMedia?matchMedia('(prefers-color-scheme: light)'):null;
  function eff(){ var t=pref||agencyDef; if(t==='device') t=(mq&&mq.matches)?'light':'dark'; return t==='light'?'light':'dark'; }
  function token(){ try{ for(var i=0;i<localStorage.length;i++){ var v=localStorage.getItem(localStorage.key(i)); if(v&&/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(v)) return v; } }catch(e){} return null; }

  /* ---- light-mode contrast pass ---- */
  var SKIP='header,nav,svg,img,script,style,.leaflet-container,#avatarMenu,.safety-banner';
  var orig=new WeakMap();
  function rgba(s){ var m=s.match(/rgba?\(([^)]+)\)/), p;
    if(m){ p=m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1}; }
    m=s.match(/color\(srgb ([^)]+)\)/); if(m){ p=m[1].split(/[ \/]+/).filter(Boolean).map(parseFloat); return {r:p[0]*255,g:p[1]*255,b:p[2]*255,a:p.length>3?p[3]:1}; }
    return null; }
  function lum(c){ return (0.2126*c.r+0.7152*c.g+0.0722*c.b)/255; }
  function spread(c){ return Math.max(c.r,c.g,c.b)-Math.min(c.r,c.g,c.b); }
  function setI(el,prop,val){ var o=orig.get(el); if(!o){ o={}; orig.set(el,o); }
    if(!(prop in o)) o[prop]=[el.style.getPropertyValue(prop),el.style.getPropertyPriority(prop)];
    el.style.setProperty(prop,val,'important'); el.setAttribute('data-m2','1'); }
  function undo(el){ var o=orig.get(el); if(o){ for(var p in o){ if(o[p][0]) el.style.setProperty(p,o[p][0],o[p][1]); else el.style.removeProperty(p); } orig.delete(el); } el.removeAttribute('data-m2'); }
  function bgOf(el){ while(el&&el.nodeType===1){ var cs=getComputedStyle(el);
      if(cs.backgroundImage&&cs.backgroundImage!=='none') return {r:20,g:30,b:50,a:1};
      var c=rgba(cs.backgroundColor); if(c&&c.a>0.5) return c; el=el.parentElement; }
    return {r:244,g:246,b:248,a:1}; }
  function overlay(el,cs){ return cs.position==='fixed'&&el.offsetWidth>=innerWidth*0.9&&el.offsetHeight>=innerHeight*0.9; }
  function fix(el){
    if(el.nodeType!==1||el.closest(SKIP)) return;
    if(/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)&&!/^(checkbox|radio|range|button|submit|file|color|hidden)$/.test(el.type||'')){
      setI(el,'background','#FFFFFF'); setI(el,'color','#0F172A'); setI(el,'border-color','#CBD5E1'); return; }
    var cs=getComputedStyle(el), bg=rgba(cs.backgroundColor);
    if(bg&&bg.a>0.5&&lum(bg)<0.22&&!overlay(el,cs)&&spread(bg)<90&&(!cs.backgroundImage||cs.backgroundImage==='none')){
      var pb=el.parentElement?bgOf(el.parentElement):{r:244,g:246,b:248};
      setI(el,'background-color',lum(pb)>0.97?'#F1F5F9':'#FFFFFF');
      var bc=rgba(cs.borderTopColor);
      if(bc&&parseFloat(cs.borderTopWidth)>0&&cs.borderTopStyle!=='none'&&lum(bc)<0.3) setI(el,'border-color','#E3E8EE');
    }
    var bt=rgba(cs.borderTopColor), bb=rgba(cs.borderBottomColor);
    if((bt&&bt.a>0.5&&parseFloat(cs.borderTopWidth)>0&&cs.borderTopStyle!=='none'&&lum(bt)<0.3)||(bb&&bb.a>0.5&&parseFloat(cs.borderBottomWidth)>0&&cs.borderBottomStyle!=='none'&&lum(bb)<0.3)) setI(el,'border-color','#E3E8EE');
    var c=rgba(cs.color); if(!c) return;
    if(lum(c)<0.35){ var eb=bgOf(el); if(eb.a>0.5&&lum(eb)<0.5) setI(el,'color','#FFFFFF'); }
    if(lum(c)>0.5&&lum(bgOf(el))>0.6){
      if(spread(c)>60) setI(el,'color','rgb('+Math.round(c.r*.55)+','+Math.round(c.g*.55)+','+Math.round(c.b*.55)+')');
      else setI(el,'color',lum(c)<0.8?'#5B6B7B':'#0F172A');
    }
  }
  function fixTree(root){ if(root.nodeType!==1) return; fix(root); var l=root.querySelectorAll('*'); for(var i=0;i<l.length&&i<4000;i++) fix(l[i]); }
  function runAll(){ if(!document.body) return; var m=document.querySelectorAll('[data-m2]'); for(var i=0;i<m.length;i++) undo(m[i]);
    if(de.getAttribute('data-theme')==='light') fixTree(document.body); }

  function apply(){ var t=eff(); de.setAttribute('data-theme',t); if(t!==last){ last=t; runAll(); } markActive(); }

  /* ---- sync with the saved choice in the database ---- */
  function sync(){ var tk=token(); if(!tk||synced) return;
    fetch('/api/theme',{headers:{Authorization:'Bearer '+tk}}).then(function(r){return r.ok?r.json():null;}).then(function(d){
      if(!d) return; synced=true;
      var u=d.theme||d.user_theme||d.userTheme||null, a=d.agency_default||d.agencyDefault||d.default_theme||'device';
      pref=OK.indexOf(u)>=0?u:null; agencyDef=OK.indexOf(a)>=0?a:'device';
      try{ localStorage.setItem('emsboard_theme_cache',pref||''); localStorage.setItem('emsboard_theme_agency',agencyDef); }catch(e){}
      apply();
    }).catch(function(){}); }
  function setPref(t){ pref=t; try{ localStorage.setItem('emsboard_theme_cache',t); }catch(e){} apply();
    var tk=token(); if(tk) fetch('/api/theme',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tk},body:JSON.stringify({theme:t})}).catch(function(){}); }

  /* ---- nav icons + theme picker in the avatar menu ---- */
  var ICON={
    board:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    shifts:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    messages:'<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
    me:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    map:'<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'};
  function icons(){ var nav=document.getElementById('nav'); if(!nav) return;
    var bs=nav.querySelectorAll('button');
    for(var i=0;i<bs.length;i++){ var b=bs[i]; if(b.getAttribute('data-m2i')) continue;
      var sp=b.querySelector('span:not(#msgNavBadge)'); if(!sp||sp.classList.contains('m2i')) continue;
      var t=(b.textContent||'').toLowerCase(), k=t.indexOf('board')>=0?'board':t.indexOf('shift')>=0?'shifts':t.indexOf('message')>=0?'messages':t.indexOf('map')>=0?'map':t.indexOf('me')>=0?'me':null;
      if(!k) continue; sp.className='m2i'; sp.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[k]+'</svg>'; b.setAttribute('data-m2i','1'); } }
  function markActive(){ var row=document.getElementById('m2ThemeRow'); if(!row) return; var cur=pref||agencyDef;
    var bs=row.querySelectorAll('button'); for(var i=0;i<bs.length;i++) bs[i].classList.toggle('act',bs[i].getAttribute('data-t')===cur); }
  function themeRow(){ var m=document.getElementById('avatarMenu'); if(!m||document.getElementById('m2ThemeRow')) return;
    var row=document.createElement('div'); row.id='m2ThemeRow';
    row.innerHTML='<div class="m2t-l">Theme</div><div class="m2t-b"><button type="button" data-t="device">Auto</button><button type="button" data-t="light">Light</button><button type="button" data-t="dark">Dark</button></div>';
    row.addEventListener('click',function(e){ var b=e.target.closest('button'); if(b){ e.stopPropagation(); setPref(b.getAttribute('data-t')); } });
    var ref=m.querySelector('button[onclick*="location.href"]'); m.insertBefore(row,ref||null); markActive(); }

  apply();
  if(mq){ if(mq.addEventListener) mq.addEventListener('change',apply); else if(mq.addListener) mq.addListener(apply); }

  function boot(){
    icons(); themeRow(); sync(); runAll();
    new MutationObserver(function(muts){
      var light=de.getAttribute('data-theme')==='light';
      for(var i=0;i<muts.length;i++){ var a=muts[i].addedNodes; for(var j=0;j<a.length;j++){ if(light) fixTree(a[j]); } }
      icons(); themeRow();
    }).observe(document.body,{childList:true,subtree:true});
    var ao=new MutationObserver(function(recs){
      if(de.getAttribute('data-theme')!=='light') return;
      var seen=[]; for(var i=0;i<recs.length&&seen.length<300;i++){ var t=recs[i].target; if(t.nodeType===1&&seen.indexOf(t)<0) seen.push(t); }
      for(var j=0;j<seen.length;j++) fixTree(seen[j]);
      ao.takeRecords();
    });
    ao.observe(document.body,{attributes:true,attributeFilter:['style','class'],subtree:true});
    setInterval(function(){ sync(); if(de.getAttribute('data-theme')==='light') fixTree(document.body); },2500);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',function(){ setTimeout(boot,0); }); else setTimeout(boot,0);
})();
