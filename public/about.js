(function(){
var MODE='mit', VER='1.0.0', YEAR='2026', HOLDER='Jaysen Johnson';
var A='style="color:#7FB7FF" target="_blank" rel="noopener"';
var REPO='https://github.com/jaysenjohnson/emsboard-open';
var LINE='&copy; '+YEAR+' '+HOLDER+(MODE==='mit'?'. MIT License.':'. All rights reserved.');
var LIC=(MODE==='mit')
 ? 'Released under the <a '+A+' href="'+REPO+'/blob/main/LICENSE">MIT License</a>. Source code: <a '+A+' href="'+REPO+'">emsboard-open</a>.'
 : 'All rights reserved. Unauthorized copying, modification or distribution is prohibited.';
var DATA='Data sources: weather alerts and forecasts from the National Weather Service (weather.gov); air quality from AirNow (airnow.gov, U.S. EPA); road conditions from WSDOT and the state 511 or TripCheck feeds you enable. Each remains the property of its provider and is used under the terms of that provider.';
var NOTE='EMSBoard is a situational-awareness display. It does not replace official dispatch, CAD or agency protocols, and data from outside sources may be delayed or incomplete. Agency names and logos belong to their respective owners.';
var LOCN='Location: while you are on shift, the EMSBoard mobile page shares your unit\'s position with dispatch so it appears on the live map. Sharing stops when your shift ends.';
var SHORT='EMSBoard is a situational-awareness display and does not replace official dispatch, CAD or agency protocols.';
function d(t){return '<div style="font-size:14px;color:#B0C4DE;margin:10px 0;line-height:1.6">'+t+'</div>';}
function full(){return d('<b style="color:#fff">EMSBoard</b> &middot; Version '+VER)+d(LINE)+d(LIC)+d(DATA)+d(NOTE)+d(LOCN);}
var cs='text-align:center;font-size:12px;color:#8A9BB5;line-height:1.5;margin:14px auto 0;max-width:340px;padding:0 8px';
var tg=[document.getElementById('login'),document.getElementById('tab-login')];
if(/request-access/.test(location.pathname)) tg.push(document.body);
tg.forEach(function(t){ if(t && !t.querySelector('.cpLogin')){
  var e=document.createElement('div'); e.className='cpLogin'; e.setAttribute('style',cs);
  e.innerHTML=LINE+'<br>'+SHORT; t.appendChild(e); } });
var m=document.querySelector('#settingsModal .modal-box > .grid');
if(m && !document.getElementById('aboutCard')){
  var ref=document.getElementById('sec-integrations');
  if(ref){var h=ref.cloneNode(false); h.id='sec-about'; h.innerHTML='&#8505;&#65039; About'; m.appendChild(h);}
  var c=document.createElement('div'); c.className='card'; c.id='aboutCard';
  c.innerHTML='<h2>&#128196; About &amp; Copyright</h2>'+full(); m.appendChild(c);
  var bs=document.querySelectorAll('#settingsModal button[onclick*="scrollSettingsTo"]');
  if(bs.length){var last=bs[bs.length-1], b=document.createElement('button');
    b.type='button'; b.className=last.className; b.textContent='\u2139\uFE0F About';
    b.setAttribute('onclick',"scrollSettingsTo('sec-about')"); last.insertAdjacentElement('afterend',b);}
}
var ap=document.getElementById('app');
if(ap && document.getElementById('settingsModal') && !ap.querySelector('.cpFoot'))
  ap.insertAdjacentHTML('beforeend','<div class="cpFoot" style="text-align:center;font-size:11px;color:#6F86A6;padding:10px 8px">'+LINE+'</div>');
var am=document.getElementById('avatarMenu');
if(am && !document.getElementById('cpMenuAbout')){
  var lo=null, bl=am.querySelectorAll('button');
  for(var i=0;i<bl.length;i++){ if((bl[i].getAttribute('onclick')||'').indexOf('doLogout')>-1) lo=bl[i]; }
  var ab=document.createElement('button'); ab.id='cpMenuAbout'; ab.type='button';
  ab.setAttribute('style','display:block;width:100%;text-align:left;background:none;border:none;padding:12px 16px;font-size:15px;color:#111;border-top:1px solid #eee;');
  ab.textContent='\u2139\uFE0F About & Copyright';
  ab.onclick=function(){
    am.style.display='none';
    var o=document.createElement('div'); o.id='cpAboutOv';
    o.setAttribute('style','position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.7);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px');
    o.innerHTML='<div style="background:#13233F;border:1px solid #2A3F5F;border-radius:14px;padding:18px 20px;max-width:420px;width:100%;max-height:85vh;overflow-y:auto;color:#D6DEEB"><h2 style="margin:0 0 6px;font-size:18px;color:#fff">&#128196; About &amp; Copyright</h2>'+full()+'<button type="button" style="width:100%;margin-top:8px">Close</button></div>';
    o.onclick=function(ev){ if(ev.target===o||ev.target.tagName==='BUTTON') o.remove(); };
    document.body.appendChild(o);
  };
  if(lo) am.insertBefore(ab,lo); else am.appendChild(ab);
}
})();
