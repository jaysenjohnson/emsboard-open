/* EMSBoard v2 - turns on the v2 look and swaps tab emoji for icons.
   To go back to the old look in this browser: localStorage.setItem('emsboard_ui','classic') then reload. */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  document.documentElement.classList.add('v2');
  var P={
    dashboard:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    units:'<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
    fleet:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    shifts:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
    calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    safety:'<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    training:'<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>'
  };
  function icons(){
    document.querySelectorAll('.tabs .tab').forEach(function(t){
      if(t.getAttribute('data-v2')) return;
      var m=(t.getAttribute('onclick')||'').match(/showTab\('([a-z]+)'/);
      if(!m||!P[m[1]]) return;
      var n=t.firstChild; while(n&&n.nodeType!==3) n=n.nextSibling;
      if(n) n.data=n.data.replace(/^[^A-Za-z0-9]+/,'');
      var s=document.createElement('span'); s.className='v2ico';
      s.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+P[m[1]]+'</svg>';
      t.insertBefore(s,t.firstChild); t.setAttribute('data-v2','1');
    });
  }
  document.addEventListener('DOMContentLoaded',icons);
})();

/* ---- theme: DB is the source of truth; localStorage only caches it to avoid a flash on load ---- */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  var root=document.documentElement, mq=window.matchMedia?matchMedia('(prefers-color-scheme: light)'):null;
  var pref=null, agencyDef='device';
  try{ pref=localStorage.getItem('emsboard_theme_cache')||null; agencyDef=localStorage.getItem('emsboard_theme_agency')||'device'; }catch(e){}
  function token(){ try{ return localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
  function eff(){ var t=pref||agencyDef; if(t==='device') t=(mq&&mq.matches)?'light':'dark'; return t; }
  function marks(){ document.querySelectorAll('.v2-theme-btn').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-t')===(pref||agencyDef)); }); }
  function apply(){ root.setAttribute('data-theme',eff()); marks(); }
  apply();
  if(mq&&mq.addEventListener) mq.addEventListener('change',apply);
  function load(){
    var tk=token(); if(!tk) return;
    fetch('/api/theme',{headers:{Authorization:'Bearer '+tk}}).then(function(r){return r.json();}).then(function(d){
      if(!d||!d.ok) return;
      pref=d.theme||null; agencyDef=d.agencyDefault||'device';
      try{ localStorage.setItem('emsboard_theme_cache',pref||''); localStorage.setItem('emsboard_theme_agency',agencyDef); }catch(e){}
      apply();
    }).catch(function(){});
  }
  function save(t){
    pref=t; try{ localStorage.setItem('emsboard_theme_cache',t); }catch(e){} apply();
    fetch('/api/theme',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify({theme:t})}).catch(function(){});
  }
  function addRow(dd){
    if(dd.getAttribute('data-v2t')) return; dd.setAttribute('data-v2t','1');
    var row=document.createElement('div'); row.className='v2-theme-row';
    [['light','Light'],['dark','Dark'],['device','Device']].forEach(function(o){
      var b=document.createElement('button'); b.type='button'; b.className='v2-theme-btn'; b.setAttribute('data-t',o[0]); b.textContent=o[1];
      b.addEventListener('click',function(e){ e.stopPropagation(); save(o[0]); }); row.appendChild(b);
    });
    var out=dd.querySelector('.av-item.danger'); if(out) dd.insertBefore(row,out); else dd.appendChild(row);
    marks();
  }
  function scan(){ document.querySelectorAll('.avatar-dropdown').forEach(addRow); }
  document.addEventListener('DOMContentLoaded',function(){ scan(); load(); new MutationObserver(scan).observe(document.body,{childList:true,subtree:true}); });
})();

/* ---- agency default theme picker (admins), inserted next to the agency colors in Settings ---- */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  function token(){ try{ return localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
  function build(box){
    if(document.getElementById('v2AgencyTheme')) return;
    var lab=document.createElement('label');
    lab.innerHTML='Default theme for new users<select id="v2AgencyTheme"><option value="device">Match the device</option><option value="light">Light</option><option value="dark">Dark</option></select>';
    var colors=box.querySelectorAll('input[type="color"]');
    var anchor=colors.length?colors[colors.length-1].closest('label'):null;
    if(anchor&&anchor.parentNode===box) anchor.insertAdjacentElement('afterend',lab); else box.appendChild(lab);
    var sel=lab.querySelector('select');
    try{ sel.value=localStorage.getItem('emsboard_theme_agency')||'device'; }catch(e){}
    fetch('/api/theme',{headers:{Authorization:'Bearer '+token()}}).then(function(r){return r.json();}).then(function(d){ if(d&&d.ok) sel.value=d.agencyDefault||'device'; }).catch(function(){});
    sel.addEventListener('change',function(){
      fetch('/api/theme/agency-default',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify({theme:sel.value})})
        .then(function(r){return r.json();}).then(function(d){
          if(d&&d.ok){ try{ localStorage.setItem('emsboard_theme_agency',sel.value); }catch(e){} sel.style.outline='2px solid #22C55E'; setTimeout(function(){ sel.style.outline=''; },1200); }
          else { sel.style.outline='2px solid #D92D20'; }
        }).catch(function(){ sel.style.outline='2px solid #D92D20'; });
    });
  }
  function scan(){ var box=document.getElementById('usersAdminOnly'); if(box) build(box); }
  document.addEventListener('DOMContentLoaded',function(){ scan(); new MutationObserver(scan).observe(document.body,{childList:true,subtree:true}); });
})();

/* ---- dashboard card titles: drop the leading emoji ---- */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  function clean(){
    document.querySelectorAll('#tab-dashboard .card h2:not([data-v2])').forEach(function(h){
      var n=h.firstChild; while(n&&n.nodeType!==3) n=n.nextSibling;
      if(n&&/^[^A-Za-z0-9]+/.test(n.data)) n.data=n.data.replace(/^[^A-Za-z0-9]+/,'');
      if(n) h.setAttribute('data-v2','1');
    });
  }
  document.addEventListener('DOMContentLoaded',function(){ clean(); new MutationObserver(clean).observe(document.body,{childList:true,subtree:true}); });
})();

/* ---- dashboard stat cards: fed by the page's own coverage numbers + the incidents route ---- */
(function(){
  try{ if(localStorage.getItem('emsboard_ui')==='classic') return; }catch(e){}
  var openInc=null,newInc=null,lastFetch=0;
  function token(){ try{ return localStorage.getItem('emsboard_token')||''; }catch(e){ return ''; } }
  function root(){
    var tab=document.getElementById('tab-dashboard'); if(!tab) return null;
    var box=document.getElementById('v2Stats');
    if(!box){
      box=document.createElement('div'); box.id='v2Stats'; box.className='v2-stats';
      box.innerHTML=['Units on shift','Available now','Open incidents','Crew gaps'].map(function(t,i){ return '<div class="v2-stat"><div class="l">'+t+'</div><div class="v" id="v2s'+i+'">–</div><div class="s" id="v2t'+i+'"></div></div>'; }).join('');
      tab.insertBefore(box,tab.firstChild);
    }
    return box;
  }
  function set(i,v,sub,cls){ var a=document.getElementById('v2s'+i), b=document.getElementById('v2t'+i); if(a) a.textContent=v; if(b){ b.textContent=sub||''; b.className='s'+(cls?' '+cls:''); } }
  function firstArray(d){ if(Array.isArray(d)) return d; if(d&&typeof d==='object'){ for(var k in d){ if(Array.isArray(d[k])) return d[k]; } } return []; }
  function loadIncidents(){
    if(Date.now()-lastFetch<30000) return; lastFetch=Date.now();
    fetch('/api/incidents',{headers:{Authorization:'Bearer '+token()}}).then(function(r){return r.json();}).then(function(d){
      var list=firstArray(d); openInc=0; newInc=0;
      list.forEach(function(x){ var st=String((x&&x.status)||''); if(!/resolved|closed/i.test(st)) openInc++; if(/^new$/i.test(st)) newInc++; });
      paintInc();
    }).catch(function(){});
  }
  function paintInc(){ if(openInc===null){ set(2,'–',''); return; } set(2,String(openInc),newInc?newInc+' new, awaiting review':(openInc?'All in review':'None open'),newInc?'warn':'ok'); }
  window.v2Stats=function(n){
    if(!root()) return;
    set(0,String(n.units),n.incoming?n.incoming+' starting later':'All started');
    set(1,String(n.avail),n.busy?n.busy+' on a call':'None on a call');
    set(3,n.gaps?String(n.gaps):'None',n.gaps?'Shifts with no crew':'Every shift is crewed',n.gaps?'bad':'ok');
    paintInc(); loadIncidents();
  };
})();

/* v2: make sure every tab panel lives inside .container (Training was outside it) */
(function(){
  function fix(){
    if(!document.documentElement.classList.contains('v2')) return;
    var c=document.querySelector('.container'); if(!c) return;
    ['dashboard','units','fleet','shifts','calendar','safety','training'].forEach(function(k){
      var s=document.getElementById('tab-'+k);
      if(s && !c.contains(s)) c.appendChild(s);
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',fix); else fix();
})();

/* v2: light-mode contrast pass (legacy inline-styled dark surfaces). Off: localStorage emsboard_autofix=off */
(function(){
  var SKIP={A:1,SPAN:1,LABEL:1,IMG:1,CANVAS:1,OPTION:1,I:1,B:1,STRONG:1,EM:1,SMALL:1,H1:1,H2:1,H3:1,H4:1,SCRIPT:1,STYLE:1};
  var FORM={INPUT:1,SELECT:1,TEXTAREA:1};
  var NOFORM={checkbox:1,radio:1,color:1,range:1,button:1,submit:1,file:1,hidden:1};
  var cache=new Map(), timer=null;
  function rgba(s){
    if(!s) return null;
    var m=/rgba?\(([^)]+)\)/.exec(s);
    if(m){var p=m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    m=/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(s);
    if(m) return {r:m[1]*255,g:m[2]*255,b:m[3]*255,a:m[4]===undefined?1:+m[4]};
    return null;
  }
  function lum(c){return (0.2126*c.r+0.7152*c.g+0.0722*c.b)/255;}
  function bgLum(el){
    if(cache.has(el)) return cache.get(el);
    var v,c=rgba(getComputedStyle(el).backgroundColor);
    if(c && c.a>=0.6) v=lum(c);
    else if(el.parentElement) v=bgLum(el.parentElement);
    else v=1;
    cache.set(el,v); return v;
  }
  function mark(el){
    if(el.style.getPropertyValue('--v2f')!=='1'){
      el.setAttribute('data-v2s',el.getAttribute('style')||'');
      el.style.setProperty('--v2f','1');
    }
  }
  function flipBg(el,isForm){
    var cs=getComputedStyle(el),c=rgba(cs.backgroundColor);
    if(!c||c.a<0.8) return;
    var btn=el.tagName==='BUTTON';
    if(!isForm){
      if(el.closest('.cal-day')) return;
      if(!(c.b>=c.r-4 && c.b>=c.g-10)) return;
      if(btn){ var slate=(c.r>=45&&c.r<=58&&c.g>=58&&c.g<=72&&c.b>=78&&c.b<=92); if(!slate){ if(lum(c)>0.14) return; if(el.parentElement&&bgLum(el.parentElement)<0.6) return; } }
    }
    if(lum(c)>0.28) return;
    mark(el);
    if(isForm){
      el.style.setProperty('background','#fff','important');
      el.style.setProperty('color','#0F1D2B','important');
      el.style.setProperty('border-color','#CBD5E1','important');
    }else{
      el.style.setProperty('background','#F1F4F8','important');
      if(btn) el.style.setProperty('border','1px solid #CBD5E1','important');
      var b=cs.borderTopColor;
      if(b===cs.borderLeftColor&&b===cs.borderRightColor&&b===cs.borderBottomColor){
        var bc=rgba(b); if(bc&&bc.a>0.3&&lum(bc)<0.3) el.style.setProperty('border-color','#E3E8EE','important');
      }
    }
  }
  function fixText(el){
    var has=false;
    for(var n=el.firstChild;n;n=n.nextSibling){ if(n.nodeType===3&&n.nodeValue.trim()){has=true;break;} }
    if(!has) return;
    var t=rgba(getComputedStyle(el).color); if(!t) return;
    var bl=bgLum(el),tl=lum(t);
    if(Math.abs(bl-tl)>=0.38) return;
    mark(el);
    var val;
    if(bl>0.5){
      if(t.r>200&&t.g>150&&t.b<120) val='#B45309';
      else if(t.b>t.r+30) val=(el.tagName==='A'?'#0B5ED7':'#5B6B7B');
      else val='#0F1D2B';
    }else val='#E8EEF5';
    el.style.setProperty('color',val,'important');
  }
  function targets(){
    var out=[],seen=new Set();
    document.querySelectorAll('.container, .modal, #dayDetailsModal, #profileViewModal').forEach(function(r){
      r.querySelectorAll('*').forEach(function(e){
        if(seen.has(e)) return; seen.add(e);
        if(e.closest('.container>.tabs,svg')) return;
        out.push(e);
      });
    });
    return out;
  }
  function restore(){
    document.querySelectorAll('[data-v2s]').forEach(function(e){
      var s=e.getAttribute('data-v2s');
      if(s) e.setAttribute('style',s); else e.removeAttribute('style');
      e.removeAttribute('data-v2s');
    });
  }
  function run(){
    try{
      var h=document.documentElement;
      if(!h.classList.contains('v2')) return;
      if(localStorage.getItem('emsboard_autofix')==='off') return;
      if(h.getAttribute('data-theme')!=='light'){ restore(); return; }
      var els=targets(); cache=new Map();
      els.forEach(function(e){ try{
        if(FORM[e.tagName]){ if(!(e.tagName==='INPUT'&&NOFORM[e.type])) flipBg(e,true); }
        else if(!SKIP[e.tagName]) flipBg(e,false);
      }catch(_e){} });
      cache=new Map();
      els.forEach(function(e){ try{ if(!FORM[e.tagName]) fixText(e); }catch(_e){} });
    }catch(_e){}
  }
  function fast(muts){
    try{
      var h=document.documentElement;
      if(!h.classList.contains('v2')||h.getAttribute('data-theme')!=='light') return;
      if(localStorage.getItem('emsboard_autofix')==='off') return;
      var list=[],seen=new Set();
      muts.forEach(function(m){ m.addedNodes.forEach(function(n){
        if(n.nodeType!==1||!n.closest('.container, .modal, #dayDetailsModal, #profileViewModal')) return;
        [n].concat([].slice.call(n.querySelectorAll('*'))).forEach(function(e){
          if(seen.has(e)||e.closest('.container>.tabs,svg')) return; seen.add(e); list.push(e);
        });
      }); });
      if(!list.length) return;
      cache=new Map();
      list.forEach(function(e){ try{
        if(FORM[e.tagName]){ if(!(e.tagName==='INPUT'&&NOFORM[e.type])) flipBg(e,true); }
        else if(!SKIP[e.tagName]) flipBg(e,false);
      }catch(_e){} });
      cache=new Map();
      list.forEach(function(e){ try{ if(!FORM[e.tagName]) fixText(e); }catch(_e){} });
    }catch(_e){}
  }
  function later(){ clearTimeout(timer); timer=setTimeout(run,60); }
  function boot(){
    run();
    setInterval(function(){ if(document.documentElement.getAttribute('data-theme')==='light') run(); },2500);
    new MutationObserver(later).observe(document.body,{childList:true,subtree:true});
    new MutationObserver(fast).observe(document.body,{childList:true,subtree:true});
    new MutationObserver(function(muts){
      try{
        var h=document.documentElement;
        if(!h.classList.contains('v2')||h.getAttribute('data-theme')!=='light') return;
        if(localStorage.getItem('emsboard_autofix')==='off') return;
        var list=[],seen=new Set();
        muts.forEach(function(m){
          var e=m.target;
          if(!e||e.nodeType!==1||seen.has(e)) return; seen.add(e);
          if(!e.closest('.container, .modal, #dayDetailsModal, #profileViewModal')||e.closest('.container>.tabs,svg')) return;
          list.push(e);
        });
        if(!list.length||list.length>400) return;
        cache=new Map();
        list.forEach(function(e){ try{
          if(FORM[e.tagName]){ if(!(e.tagName==='INPUT'&&NOFORM[e.type])) flipBg(e,true); }
          else if(!SKIP[e.tagName]) flipBg(e,false);
        }catch(_e){} });
        cache=new Map();
        list.forEach(function(e){ try{ if(!FORM[e.tagName]) fixText(e); }catch(_e){} });
      }catch(_e){}
    }).observe(document.body,{attributes:true,attributeFilter:['style'],subtree:true});
    new MutationObserver(run).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    document.addEventListener('click',function(){setTimeout(run,350);},true);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',function(){setTimeout(boot,0);}); else setTimeout(boot,0);
})();

/* move "Default theme for new users" into Settings -> Appearance */
(function(){
  function mv(){
    var s=document.getElementById('v2AgencyTheme'); if(!s) return;
    if(document.getElementById('v2ThemeCard')) return;
    var hdr=document.getElementById('sec-appearance'); if(!hdr) return;
    var card=document.createElement('div'); card.className='card'; card.id='v2ThemeCard';
    card.innerHTML='<h2>🎨 Theme</h2><p style="font-size:13px;color:#B0C4DE">Sets the look for people who have not chosen their own. Everyone can still pick Light, Dark or Device from their avatar menu.</p>';
    card.appendChild(s.parentElement);
    hdr.parentNode.insertBefore(card,hdr.nextSibling);
  }
  var t=null;
  function later(){ clearTimeout(t); t=setTimeout(mv,300); }
  function boot(){ mv(); new MutationObserver(later).observe(document.body,{childList:true,subtree:true}); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',function(){setTimeout(boot,900);}); else setTimeout(boot,900);
})();

/* keep the sticky header just below the weather banner (or at 0 when it is gone) */
(function(){
  var raf=0;
  function place(){
    raf=0;
    var h=document.querySelector('#app > header'); if(!h||!document.documentElement.classList.contains('v2')) return;
    var off=0, el=document.elementFromPoint(Math.floor(window.innerWidth/2),2);
    while(el&&el!==document.body&&el!==document.documentElement){
      if(el===h||h.contains(el)){ off=0; break; }
      var p=getComputedStyle(el).position;
      if(p==='fixed'||p==='sticky'){ var rc=el.getBoundingClientRect(); off=(rc.height>160)?0:Math.max(0,Math.round(rc.bottom)); break; }
      el=el.parentElement;
    }
    h.style.top=off+'px';
  }
  function kick(){ if(!raf) raf=requestAnimationFrame(place); }
  window.addEventListener('scroll',kick,{passive:true});
  window.addEventListener('resize',kick);
  document.addEventListener('click',function(){ setTimeout(kick,200); },true);
  setTimeout(place,900);
})();
