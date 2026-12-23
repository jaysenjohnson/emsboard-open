(function(){
  if(!document.documentElement.classList.contains('v2tv')) return;
  var wxT,wxC,clkT,clkD;
  function mk(tag,parent){ var e=document.createElement(tag); parent.appendChild(e); return e; }
  function build(){
    var h=document.querySelector('header');
    if(!h||document.getElementById('v2hdr')) return !!document.getElementById('v2hdr');
    var box=document.createElement('div'); box.id='v2hdr';
    var w=mk('div',box); w.id='v2wx'; wxT=mk('b',w); wxC=mk('span',w);
    var c=mk('div',box); c.id='v2clk'; clkT=mk('b',c); clkD=mk('span',c);
    h.insertBefore(box,h.lastElementChild);
    return true;
  }
  function tick(){
    if(!build()) return;
    var d=new Date();
    clkT.textContent=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
    clkD.textContent=d.toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'});
    var big=document.querySelector('#weather .weather-big');
    if(big){
      var sm=big.querySelector('small');
      var cond=sm?sm.textContent:'';
      var m=/AQI:\s*(\d+)\s*-\s*(Unhealthy for Sensitive Groups|Very Unhealthy|Unhealthy|Moderate|Hazardous|Good)/.exec((document.getElementById('weather')||{}).textContent||'');
      wxC.textContent=cond+(m?'  \u00B7  AQI '+m[1]+' '+m[2].trim():'');
      wxT.textContent=(big.firstChild?big.firstChild.textContent:'').trim();
    }
  }
  tick();
  setInterval(tick,5000);
})();
