if(!window.__profileView){
window.__profileView=true;
function pvTok(){try{return (window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''));}catch(e){return '';}}
function pvName(u){var n=((u.firstName||'')+' '+(u.lastName||'')).trim();return n||u.username||u.name||'User';}
function pvInitials(u){u=u||{};var fn=(u.firstName||u.first_name||'').trim();var ln=(u.lastName||u.last_name||'').trim();if(fn&&ln)return (fn[0]+ln[0]).toUpperCase();var n=pvName(u).replace(/\(.*?\)/g,'').trim();var p=n.split(/\s+/).filter(Boolean);if(p.length>=2)return (p[0][0]+p[p.length-1][0]).toUpperCase();if(p.length===1)return p[0].slice(0,2).toUpperCase();return '?';}
function pvPick(u){for(var i=1;i<arguments.length;i++){var v=u[arguments[i]];if(v!==undefined&&v!==null&&v!=='')return v;}return '';}
function pvAvatarHtml(u,size){var s=size||48;if(pvPick(u,'avatar_url','avatarUrl','avatar'))return '<img src="'+pvPick(u,'avatar_url','avatarUrl','avatar')+'" style="width:100%;height:100%;object-fit:cover">';return '<div style="width:100%;height:100%;background:#C1272D;display:flex;align-items:center;justify-content:center;font-weight:800">'+pvInitials(u)+'</div>';}
function pvEsc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function pvTime(ts){try{return new Date(ts).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});}catch(e){return '';}}
window.__pvCurrent=null;
function pvShow(u,isMe){
window.__pvCurrent={user:u,isMe:isMe};
var m=document.getElementById('profileViewModal'); if(!m) return;
document.getElementById('pvName').textContent=pvName(u);
document.getElementById('pvSub').textContent='';document.getElementById('pvSub').style.display='none';
document.getElementById('pvBio').textContent=pvPick(u,'bio','selfNote','note','about')||'No bio yet.';
document.getElementById('pvHome').textContent=pvPick(u,'home_base','homeBase','home_base','base','station')||'--';
document.getElementById('pvShift').textContent=pvPick(u,'shift')||'--';
document.getElementById('pvPhone').textContent=pvPick(u,'phone')||'--';
document.getElementById('pvEmail').textContent=pvPick(u,'email')||'--';
var _rb2=document.getElementById('pvRoleBadge'); _rb2.textContent=(u.position||''); _rb2.style.display=u.position?'':'none';
document.getElementById('pvStatusBadge').textContent=(u.status||'active');
var av=document.getElementById('pvAvatar'); av.innerHTML=pvAvatarHtml(u);
var cover=document.getElementById('pvCover'); var cu=pvPick(u,'cover_url','coverUrl','cover');
if(cu){cover.style.backgroundImage='url('+cu+')';cover.style.backgroundSize='cover';cover.style.backgroundPosition='center';}else{cover.style.backgroundImage='';cover.style.background='linear-gradient(135deg,var(--agency-primary,#C1272D),#0A1628 60%,var(--agency-accent,#FFD100))';}
var _eb=document.getElementById('pvEditBtn'); if(_eb) _eb.style.display='none';
document.getElementById('pvChangeCoverBtn').style.display=isMe?'block':'none'; var _rb=document.getElementById('pvRemoveCoverBtn'); if(_rb) _rb.style.display='none';
document.getElementById('pvChangeAvatarBtn').style.display=isMe?'block':'none'; var _ra=document.getElementById('pvRemoveAvatarBtn'); if(_ra) _ra.style.display='none';

document.getElementById('pvAboutEdit').style.display='none'; window.pvSetEditMode(false);
document.getElementById('pvComposer').style.display='block';
document.getElementById('pvComposerText').value='';
document.getElementById('pvComposerTitle').textContent=isMe?'What\'s on your mind?':'Write on '+pvName(u).split(' ')[0]+'\'s wall';

 var _mb=document.getElementById('pvMsgBtn');
 if(!_mb){var _sv=document.getElementById('pvSaveProfileBtn'); if(_sv){_mb=document.createElement('button');_mb.id='pvMsgBtn';_mb.textContent='\uD83D\uDCAC Message';_mb.style.cssText='background:#1877F2;color:#fff;border:0;padding:8px 16px;border-radius:8px;font-weight:800;cursor:pointer';_sv.parentNode.appendChild(_mb);}}
 if(_mb){var _un=u.username||''; _mb.style.display=(!isMe&&_un)?'inline-block':'none'; _mb.onclick=function(){var m2=document.getElementById('profileViewModal'); if(m2)m2.style.display='none'; var dr=document.getElementById('msgDrawer'); if(dr)dr.style.display='flex'; if(window.loadMsgConvs)window.loadMsgConvs(); if(window.openMsgChat)window.openMsgChat(_un);};}
m.style.display='flex';
pvLoadPosts(u.id);
}
window.pvEditAbout=function(){
var cur=window.__pvCurrent; if(!cur||!cur.isMe) return;
var u=cur.user;
document.getElementById('pvAboutEdit').style.display='block';
document.getElementById('pvBioInput').value=pvPick(u,'bio','selfNote')||'';
document.getElementById('pvHomeInput').value=pvPick(u,'home_base','homeBase')||'';
document.getElementById('pvShiftInput').value=u.shift||'';
document.getElementById('pvPhoneInput').value=u.phone||'';
};
window.pvSaveAbout=async function(){
var cur=window.__pvCurrent; if(!cur) return;
var body={bio:document.getElementById('pvBioInput').value,home_base:document.getElementById('pvHomeInput').value,shift:document.getElementById('pvShiftInput').value,phone:document.getElementById('pvPhoneInput').value};
try{var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify(body)});var d=await r.json();
if(d.ok&&d.user){var u2=d.user; window.__pvCurrent.user=u2; document.getElementById('pvBio').textContent=u2.bio||'No bio yet.'; document.getElementById('pvHome').textContent=u2.home_base||'--'; document.getElementById('pvShift').textContent=u2.shift||'--'; document.getElementById('pvPhone').textContent=u2.phone||'--'; document.getElementById('pvAboutEdit').style.display='none'; window.pvSetEditMode(false); alert('About saved');}else{alert(d.msg||'Could not save');}}catch(e){alert('Could not save');}
};
window.pvUploadPhoto=async function(kind,input){
var f=input.files&&input.files[0]; if(!f) return; input.value='';
if(!f.type.startsWith('image/')){alert('Pick an image file');return;}
var reader=new FileReader(); reader.onload=async function(){try{var r=await fetch('/api/profile/'+kind,{method:'POST',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify({image:reader.result})});var d=await r.json(); if(!d.ok){alert(d.msg||'Upload failed');return;}
var cur=window.__pvCurrent; if(cur){if(kind==='avatar')cur.user.avatar_url=d.avatar_url; if(kind==='cover')cur.user.cover_url=d.cover_url; pvShow(cur.user,cur.isMe);} }catch(e){alert('Upload failed');}}; reader.readAsDataURL(f);
};
window.pvRemovePhoto=async function(kind){ var cur=window.__pvCurrent; if(!cur||!cur.isMe) return; var label=kind==='avatar'?'profile photo':'cover photo'; if(!confirm('Remove '+label+'?')) return; try{ var r=await fetch('/api/profile/'+kind,{method:'DELETE',headers:{Authorization:'Bearer '+pvTok()}}); var d=await r.json(); if(!d.ok){ alert(d.msg||'Could not remove'); return; } if(kind==='avatar'){ cur.user.avatar_url=''; cur.user.avatarUrl=''; cur.user.avatar=''; try{ localStorage.removeItem('als_avatar_url'); }catch(e){} window._headerAvatarUrl=null; if(window.__currentUser){window.__currentUser.avatar_url='';window.__currentUser.avatarUrl='';window.__currentUser.avatar='';} if(window.__user){window.__user.avatar_url='';window.__user.avatarUrl='';window.__user.avatar='';} if(window.renderAvatar) window.renderAvatar(); } else { cur.user.cover_url=''; cur.user.coverUrl=''; cur.user.cover=''; } pvShow(cur.user,true); }catch(e){ alert('Could not remove'); } };
window.pvLoadPosts=async function(uid){
var list=document.getElementById('pvPostsList'); if(!list) return; list.innerHTML='<div style="color:#B0C4DE;font-size:13px">Loading posts...</div>';
try{var r=await fetch('/api/profile/'+uid+'/posts',{headers:{Authorization:'Bearer '+pvTok()}});var d=await r.json();var posts=d.posts||[];
if(!posts.length){list.innerHTML='<div style="color:#B0C4DE;font-size:13px;text-align:center;padding:16px">No posts yet. Be the first to post.</div>';return;}
var meId=null; try{var mu=window.__pvCurrent&&window.__pvCurrent.user; }catch(e){}
list.innerHTML=posts.map(function(p){return '<div style="background:#12233D;border:1px solid #1E3A5F;border-radius:12px;padding:14px"><div style="display:flex;gap:10px;align-items:center"><div style="width:36px;height:36px;border-radius:50%;overflow:hidden;flex-shrink:0">'+(p.authorAvatar?'<img src="'+p.authorAvatar+'" style="width:100%;height:100%;object-fit:cover">':'<div style="width:100%;height:100%;background:#C1272D;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px">'+pvEsc((p.authorName||'?').split(' ').map(function(s){return s[0]||'';}).join('').slice(0,2))+'</div>')+'</div><div style="flex:1"><div style="font-weight:800;font-size:14px">'+pvEsc(p.authorName||'')+'</div><div style="color:#B0C4DE;font-size:11px">'+pvTime(p.createdAt)+'</div></div><button onclick="window.pvDeletePost('+p.id+')" style="background:none;border:0;color:#7A8FA8;cursor:pointer;font-size:16px">✕</button></div><div style="margin-top:10px;font-size:14px;line-height:1.5;white-space:pre-wrap">'+pvEsc(p.text)+'</div><button onclick="window.pvLikePost('+p.id+')" style="background:none;border:1px solid #2A3F5F;color:#fff;padding:6px 12px;border-radius:20px;cursor:pointer;margin-top:10px;font-size:13px">❤️ '+(p.likes?p.likes.length:0)+'</button></div>';}).join('');}catch(e){list.innerHTML='<div style="color:#FF6B6B">Could not load posts</div>';}
};
window.pvPost=async function(){
var cur=window.__pvCurrent; if(!cur) return; var txt=document.getElementById('pvComposerText').value.trim(); if(!txt){alert('Write something first');return;}
try{var r=await fetch('/api/profile/'+cur.user.id+'/posts',{method:'POST',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify({text:txt})});var d=await r.json(); if(!d.ok){alert(d.msg||'Could not post');return;} document.getElementById('pvComposerText').value=''; pvLoadPosts(cur.user.id);}catch(e){alert('Could not post');}
};
window.pvLikePost=async function(id){var cur=window.__pvCurrent; try{await fetch('/api/profile/posts/'+id+'/like',{method:'POST',headers:{Authorization:'Bearer '+pvTok()}}); if(cur) pvLoadPosts(cur.user.id);}catch(e){}};
window.pvDeletePost=async function(id){if(!confirm('Delete this post?'))return; var cur=window.__pvCurrent; try{var r=await fetch('/api/profile/posts/'+id,{method:'DELETE',headers:{Authorization:'Bearer '+pvTok()}});var d=await r.json(); if(!d.ok){alert(d.msg||'Could not delete');return;} if(cur) pvLoadPosts(cur.user.id);}catch(e){alert('Could not delete');}};
window.openMyProfileView=async function(){
var headers={Authorization:'Bearer '+pvTok()};
try{
var r1=await fetch('/api/profile/me',{headers:headers}); if(r1.ok){var d1=await r1.json(); var u1=d1.user||d1.me||d1; if(u1&&(u1.username||u1.firstName||u1.email)){pvShow(u1,true);return;}}
var r2=await fetch('/api/me',{headers:headers}); if(r2.ok){var d2=await r2.json(); var u2=d2.user||d2.me||d2.data||d2; if(u2&&(u2.username||u2.firstName||u2.email)){pvShow(u2,true);return;}}
var r3=await fetch('/api/people',{headers:headers}); if(r3.ok){var d3=await r3.json(); var list=d3.users||d3.list||d3||[]; window.__pvUsers=list; var me=null; var an=''; try{an=(document.getElementById('avatarName')||{}).textContent||'';}catch(e){} for(var i=0;i<list.length;i++){if(an&&pvName(list[i]).toLowerCase()===an.toLowerCase()){me=list[i];break;}} if(me){pvShow(me,true);return;}}
}catch(e){console.log('profileView me failed',e);}
alert('Could not load your profile. Try People > your card.');
};
window.openPeopleDirectory=async function(){
var dm=document.getElementById('peopleDirectoryModal'); if(!dm) return; dm.style.display='flex';
var g=document.getElementById('pvDirGrid'); g.innerHTML='Loading people...';
try{var r=await fetch('/api/people',{headers:{Authorization:'Bearer '+pvTok()}});var d=await r.json();var list=d.users||d.list||d||[];window.__pvUsers=list;
window.pvFilterDir=function(q){var f=list.filter(function(u){return (pvName(u)+' '+(u.username||'')+' '+(u.position||'')).toLowerCase().indexOf((q||'').toLowerCase())!==-1;});
g.innerHTML=f.map(function(u){var idx=list.indexOf(u);return '<div onclick="window.pvOpenUser('+idx+')" style="background:#12233D;border:1px solid #1E3A5F;border-radius:12px;padding:14px;cursor:pointer;display:flex;gap:12px;align-items:center"><div style="width:48px;height:48px;border-radius:50%;background:#C1272D;display:flex;align-items:center;justify-content:center;font-weight:800;overflow:hidden">'+(pvPick(u,'avatar_url')?'<img src="'+pvPick(u,'avatar_url')+'" style="width:100%;height:100%;object-fit:cover">':pvInitials(u))+'</div><div><div style="font-weight:800">'+pvName(u)+'</div><div style="color:#B0C4DE;font-size:12px">@'+(u.username||'')+'</div><div style="font-size:12px;margin-top:4px">'+(u.position||'')+' '+(pvPick(u,'home_base','homeBase')||'')+'</div></div></div>';}).join('')||'No people found.';};
window.pvFilterDir('');
}catch(e){g.innerHTML='Could not load people.';}
};
window.pvOpenUser=async function(idx){var u=(window.__pvUsers||[])[idx]; if(!u) return; document.getElementById('peopleDirectoryModal').style.display='none';
try{var r=await fetch('/api/users/'+u.id,{headers:{Authorization:'Bearer '+pvTok()}}); if(r.ok){var d=await r.json(); var fu=d.user||d; if(fu&&fu.username) u=Object.assign({},u,fu);}}catch(e){}
pvShow(u,false);};
}

// --- Edit Profile mode (must exist outside __profileView guard) ---
window.pvSetEditMode=function(on){
var cur=window.__pvCurrent; var isMe=cur&&cur.isMe;
var eb=document.getElementById('pvEditProfileBtn'); var sb=document.getElementById('pvSaveProfileBtn');
if(eb) eb.style.display=(isMe&&!on)?'block':'none';
if(sb) sb.style.display=(isMe&&on)?'block':'none';
var ce=document.getElementById('pvChangeCoverBtn'); if(ce) ce.style.display=(isMe&&on)?'block':'none';
var ca=document.getElementById('pvChangeAvatarBtn'); if(ca) ca.style.display=(isMe&&on)?'block':'none'; var _rc2=document.getElementById('pvRemoveCoverBtn'); if(_rc2) _rc2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'cover_url','coverUrl','cover'))?'block':'none'; var _ra2=document.getElementById('pvRemoveAvatarBtn'); if(_ra2) _ra2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'avatar_url','avatarUrl','avatar'))?'block':'none';
var ae=document.getElementById('pvAboutEdit'); if(ae) ae.style.display=on?'block':'none';
};
window.pvEditProfile=function(){
var cur=window.__pvCurrent; if(!cur||!cur.isMe) return;
var u=cur.user;
document.getElementById('pvBioInput').value=(u.bio||'');
document.getElementById('pvHomeInput').value=(u.home_base||u.homeBase||'');
document.getElementById('pvShiftInput').value=(u.shift||'');
document.getElementById('pvPhoneInput').value=(u.phone||'');
window.pvSetEditMode(true);
};
window.pvSaveProfile=async function(){
var cur=window.__pvCurrent; if(!cur) return;
function pvTok2(){try{return (window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''));}catch(e){return '';}}
var body={bio:document.getElementById('pvBioInput').value,home_base:document.getElementById('pvHomeInput').value,shift:document.getElementById('pvShiftInput').value,phone:document.getElementById('pvPhoneInput').value};
try{var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+pvTok2(),'Content-Type':'application/json'},body:JSON.stringify(body)});var d=await r.json();
if(d.ok&&d.user){var u2=d.user; window.__pvCurrent.user=u2; document.getElementById('pvBio').textContent=u2.bio||'No bio yet.'; document.getElementById('pvHome').textContent=u2.home_base||'--'; document.getElementById('pvShift').textContent=u2.shift||'--'; document.getElementById('pvPhone').textContent=u2.phone||'--'; window.pvSetEditMode(false);}else{alert(d.msg||'Could not save');}}catch(e){alert('Could not save');}
};

// --- V3: Edit in place - use existing fields, no duplicate inputs ---
window.pvSetEditMode=function(on){
var cur=window.__pvCurrent; var isMe=cur&&cur.isMe;
var eb=document.getElementById('pvEditProfileBtn'); var sb=document.getElementById('pvSaveProfileBtn');
if(eb) eb.style.display=(isMe&&!on)?'block':'none';
if(sb) sb.style.display=(isMe&&on)?'block':'none';
var ce=document.getElementById('pvChangeCoverBtn'); if(ce) ce.style.display=(isMe&&on)?'block':'none';
var ca=document.getElementById('pvChangeAvatarBtn'); if(ca) ca.style.display=(isMe&&on)?'block':'none'; var _rc2=document.getElementById('pvRemoveCoverBtn'); if(_rc2) _rc2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'cover_url','coverUrl','cover'))?'block':'none'; var _ra2=document.getElementById('pvRemoveAvatarBtn'); if(_ra2) _ra2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'avatar_url','avatarUrl','avatar'))?'block':'none';
var ae=document.getElementById('pvAboutEdit'); if(ae) ae.style.display='none';
['pvBio','pvHome','pvShift','pvPhone'].forEach(function(id){
  var el=document.getElementById(id); if(!el) return;
  el.contentEditable=on?'true':'false';
  if(on){
    if(el.textContent==='No bio yet.'||el.textContent==='--') el.textContent='';
    el.style.background='#0A1628'; el.style.border='1px solid #FFD100'; el.style.borderRadius='8px'; el.style.padding='6px 8px'; el.style.outline='none'; el.style.minHeight='20px';
  } else {
    el.style.background=''; el.style.border=''; el.style.borderRadius=''; el.style.padding=''; el.style.outline=''; el.style.minHeight='';
  }
});
};
window.pvEditProfile=function(){
var cur=window.__pvCurrent; if(!cur||!cur.isMe) return;
window.pvSetEditMode(true);
var b=document.getElementById('pvBio'); if(b) b.focus();
};
window.pvSaveProfile=async function(){
var cur=window.__pvCurrent; if(!cur) return;
function pvTok2(){try{return (window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''));}catch(e){return '';}}
function pvTxt(id){var el=document.getElementById(id); if(!el) return ''; var t=el.textContent.trim(); if(t==='No bio yet.'||t==='--') return ''; return t;}
var body={bio:pvTxt('pvBio'),home_base:pvTxt('pvHome'),shift:pvTxt('pvShift'),phone:pvTxt('pvPhone')};
try{var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+pvTok2(),'Content-Type':'application/json'},body:JSON.stringify(body)});var d=await r.json();
if(d.ok&&d.user){var u2=d.user; window.__pvCurrent.user=u2; document.getElementById('pvBio').textContent=u2.bio||'No bio yet.'; document.getElementById('pvHome').textContent=u2.home_base||'--'; document.getElementById('pvShift').textContent=u2.shift||'--'; document.getElementById('pvPhone').textContent=u2.phone||'--'; window.pvSetEditMode(false);}else{alert(d.msg||'Could not save');}}catch(e){alert('Could not save');}
};

// --- V4: Bigger About Me box in edit mode ---
window.pvSetEditMode=function(on){
var cur=window.__pvCurrent; var isMe=cur&&cur.isMe;
var eb=document.getElementById('pvEditProfileBtn'); var sb=document.getElementById('pvSaveProfileBtn');
if(eb) eb.style.display=(isMe&&!on)?'block':'none';
if(sb) sb.style.display=(isMe&&on)?'block':'none';
var ce=document.getElementById('pvChangeCoverBtn'); if(ce) ce.style.display=(isMe&&on)?'block':'none';
var ca=document.getElementById('pvChangeAvatarBtn'); if(ca) ca.style.display=(isMe&&on)?'block':'none'; var _rc2=document.getElementById('pvRemoveCoverBtn'); if(_rc2) _rc2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'cover_url','coverUrl','cover'))?'block':'none'; var _ra2=document.getElementById('pvRemoveAvatarBtn'); if(_ra2) _ra2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'avatar_url','avatarUrl','avatar'))?'block':'none';
var ae=document.getElementById('pvAboutEdit'); if(ae) ae.style.display='none';
['pvHome','pvShift','pvPhone'].forEach(function(id){
  var el=document.getElementById(id); if(!el) return;
  el.contentEditable=on?'true':'false';
  if(on){ if(el.textContent==='--') el.textContent=''; el.style.background='#0A1628'; el.style.border='1px solid #FFD100'; el.style.borderRadius='8px'; el.style.padding='6px 8px'; el.style.outline='none'; el.style.minHeight='20px'; }
  else { el.style.background=''; el.style.border=''; el.style.borderRadius=''; el.style.padding=''; el.style.outline=''; el.style.minHeight=''; }
});
var b=document.getElementById('pvBio'); if(b){
  b.contentEditable=on?'true':'false';
  if(on){ if(b.textContent==='No bio yet.') b.textContent=''; b.style.background='#0A1628'; b.style.border='1px solid #FFD100'; b.style.borderRadius='8px'; b.style.padding='10px 12px'; b.style.outline='none'; b.style.minHeight='120px'; b.style.display='block'; b.style.width='100%'; b.style.boxSizing='border-box'; b.style.lineHeight='1.5'; }
  else { b.style.background=''; b.style.border=''; b.style.borderRadius=''; b.style.padding=''; b.style.outline=''; b.style.minHeight=''; b.style.display=''; b.style.width=''; b.style.boxSizing=''; b.style.lineHeight=''; }
}
};

// --- V5: Email editable + verification ---
// Override pvSetEditMode to include pvEmail
(function(){
var _origSet = window.pvSetEditMode;
window.pvSetEditMode=function(on){
  _origSet(on);
  var el=document.getElementById('pvEmail'); if(!el) return;
  el.contentEditable=on?'true':'false';
  if(on){ if(el.textContent==='--'||el.textContent==='Not set') el.textContent=''; el.style.background='#0A1628'; el.style.border='1px solid #FFD100'; el.style.borderRadius='8px'; el.style.padding='6px 8px'; el.style.outline='none'; el.style.minHeight='20px'; el.style.display='block'; }
  else { el.style.background=''; el.style.border=''; el.style.borderRadius=''; el.style.padding=''; el.style.outline=''; el.style.minHeight=''; }
};
})();
// Hook pvShow to fill email - wrap original openMyProfileView / pvShow if present
(function(){
var _oldShow = window.pvShow;
if(_oldShow){
  window.pvShow=function(user,isMe){
    _oldShow(user,isMe);
    var e=document.getElementById('pvEmail'); if(e) e.textContent=user.email||'Not set';
  };
}
})();
// Override Save to include email + handle verification
window.pvSaveProfile=async function(){
var cur=window.__pvCurrent; if(!cur) return;
function pvTok2(){try{return (window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''));}catch(e){return '';}}
function pvTxt(id){var el=document.getElementById(id); if(!el) return ''; var t=el.textContent.trim(); if(t==='No bio yet.'||t==='--'||t==='Not set') return ''; return t;}
var body={bio:pvTxt('pvBio'),home_base:pvTxt('pvHome'),shift:pvTxt('pvShift'),phone:pvTxt('pvPhone'),email:pvTxt('pvEmail')};
try{var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+pvTok2(),'Content-Type':'application/json'},body:JSON.stringify(body)});var d=await r.json();
if(d.ok&&d.user){var u2=d.user; window.__pvCurrent.user=u2; document.getElementById('pvBio').textContent=u2.bio||'No bio yet.'; document.getElementById('pvHome').textContent=u2.home_base||'--'; document.getElementById('pvShift').textContent=u2.shift||'--'; document.getElementById('pvPhone').textContent=u2.phone||'--'; var ee=document.getElementById('pvEmail'); if(ee) ee.textContent=u2.email||'Not set'; window.pvSetEditMode(false);
if(d.needsVerification){ var code=prompt('Verification code sent to '+d.pending_email+'. Enter the 6-digit code to make this email permanent:'); if(code){ var vr=await fetch('/api/profile/verify-email',{method:'POST',headers:{Authorization:'Bearer '+pvTok2(),'Content-Type':'application/json'},body:JSON.stringify({code:code})}); var vd=await vr.json(); if(vd.ok&&vd.user){ if(ee) ee.textContent=vd.user.email; window.__pvCurrent.user=vd.user; alert('Email verified and updated.'); } else { alert(vd.msg||'Verification failed. Your old email is still in place. Use Resend if needed.'); } } else { alert('Email NOT changed yet. Your old email is still in place. You will need to verify the new one to make it permanent.'); } }
}else{alert(d.msg||'Could not save');}}catch(e){alert('Could not save');}
};

// --- V6: Facebook-size cover ---
(function(){
var s=document.createElement('style'); s.id='pv-fb-cover-style';
s.textContent='#profileViewModal>div{max-width:1240px!important;width:96vw!important} #pvCover{height:320px!important;min-height:320px!important;object-fit:cover!important;width:100%!important;display:block!important;border-radius:12px 12px 0 0!important} #pvAvatar{width:160px!important;height:160px!important;font-size:64px!important;margin-top:-80px!important;border:4px solid #0A1628!important;position:relative;z-index:2} @media(max-width:700px){ #pvCover{height:200px!important;min-height:200px!important} #pvAvatar{width:120px!important;height:120px!important;margin-top:-60px!important} }';
if(!document.getElementById('pv-fb-cover-style')) document.head.appendChild(s);
})();

// --- V7: Even bigger cover ---
(function(){
var css='#profileViewModal>div{max-width:1240px!important;width:96vw!important} #pvCover{height:420px!important;min-height:420px!important;object-fit:cover!important;width:100%!important;display:block!important;border-radius:12px 12px 0 0!important} #pvAvatar{width:180px!important;height:180px!important;font-size:72px!important;margin-top:-90px!important;border:4px solid #0A1628!important;position:relative;z-index:2} @media(max-width:700px){ #pvCover{height:260px!important;min-height:260px!important} #pvAvatar{width:130px!important;height:130px!important;margin-top:-65px!important} }';
var s=document.getElementById('pv-fb-cover-style');
if(s){ s.textContent=css; } else { s=document.createElement('style'); s.id='pv-fb-cover-style'; s.textContent=css; document.head.appendChild(s); }
})();

// --- V8: Profile photo upload also updates avatar everywhere ---
window.pvSyncAvatar=function(url){
  if(!url) return;
  if(window.__pvCurrent && window.__pvCurrent.user) window.__pvCurrent.user.avatar_url=url; if(window.__currentUser) window.__currentUser.avatar_url=url; if(window.__user) window.__user.avatar_url=url; if(window.renderAvatar) window.renderAvatar();
  // Big profile avatar
  var pa=document.getElementById('pvAvatar'); if(pa){ if(pa.tagName==='IMG') pa.src=url; else { pa.style.backgroundImage='url('+url+')'; pa.style.backgroundSize='cover'; pa.style.backgroundPosition='center'; pa.textContent=''; } }
  // Any other avatar img on page with same user - header, sidebar, people list
  document.querySelectorAll('img[src*="/uploads/avatar-"], img[data-avatar], .avatar img, #headerAvatar, #myAvatar').forEach(function(img){ try{ if(img.closest('#profileViewModal') || img.id==='headerAvatar' || img.id==='myAvatar') img.src=url; }catch(e){} });
  // Header JA circle - often a div with initials
  document.querySelectorAll('#headerAvatar, #myAvatar, .my-avatar').forEach(function(el){ if(el && el.tagName!=='IMG'){ el.style.backgroundImage='url('+url+')'; el.style.backgroundSize='cover'; el.style.backgroundPosition='center'; el.textContent=''; } });
  try{ localStorage.setItem('als_avatar_url', url); }catch(e){}
};
(function(){
if(window.__pvFetchWrapped) return; window.__pvFetchWrapped=true;
var _origFetch=window.fetch;
window.fetch=async function(url, opts){
  var res=await _origFetch(url, opts);
  try{
    var s=String(url||'');
    if(s.indexOf('/api/profile/avatar')!==-1){
      var clone=res.clone(); var d=await clone.json().catch(function(){return null;});
      if(d && d.ok){
        // Avatar only - cover must NEVER sync to avatar
        var newUrl=d.avatar_url || (d.user && d.user.avatar_url);
        if(newUrl) window.pvSyncAvatar(newUrl);
      }
    }
  }catch(e){}
  return res;
};
})();

// --- V9: Edit Profile shows no matter how you open your own profile ---
window.pvGetMeId=function(){
  try{
    if(window.__pvMeId) return window.__pvMeId;
    if(window.currentUser && window.currentUser.id) return window.currentUser.id;
    if(window.__currentUser && window.__currentUser.id) return window.__currentUser.id;
    var t=''; try{ t=(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')); }catch(e){}
    if(t){ var parts=t.split('.'); if(parts.length>=2){ var payload=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/'))); if(payload && (payload.id||payload.userId)) return (payload.id||payload.userId); } }
  }catch(e){}
  return null;
};
(function(){
var _origShow = window.pvShow;
if(_origShow && !window.__pvShowPatched){
  window.__pvShowPatched=true;
  window.pvShow=function(user, isMe){
    var meId=window.pvGetMeId();
    // If this profile's id matches mine, it's me - regardless of caller
    if(user && meId && String(user.id)===String(meId)) isMe=true;
    // Also: if username matches mine from localStorage
    try{ var myName=localStorage.getItem('als_username')||localStorage.getItem('username'); if(user && myName && user.username===myName) isMe=true; }catch(e){}
    _origShow(user, isMe);
    // Force edit buttons after show, in case pvSetEditMode ran before __pvCurrent was set
    setTimeout(function(){
      if(isMe){
        var eb=document.getElementById('pvEditProfileBtn'); if(eb) eb.style.display='block';
        if(window.__pvCurrent) window.__pvCurrent.isMe=true;
      }
    }, 50);
  };
}
})();



// --- NEW: open NEW profile by user id (for People cards) ---
window.pvOpenUserById = async function(id){
  var tok = '';
  try { tok = window.getToken ? window.getToken() : (window.__token || localStorage.getItem('emsboard_token') || ''); } catch(e) {}
  try {
    var r = await fetch('/api/users/' + id, {headers: {Authorization: 'Bearer ' + tok}});
    if (r.ok) { var d = await r.json(); var u = d.user || d; if (u && u.username) { window.pvShow(u, false); return; } }
  } catch(e) {}
  try {
    var list = window.__pvUsers || [];
    var u2 = null;
    for (var i=0;i<list.length;i++) { if (String(list[i].id) === String(id)) { u2 = list[i]; break; } }
    if (u2) window.pvShow(u2, false);
  } catch(e) {}
};

// --- FINAL: single authoritative Edit/Save + isMe - wins over all V3-V19 ---
(function(){
  function getMeId(){
    try{
      if(window.__pvMeId) return window.__pvMeId;
      if(window.currentUser && window.currentUser.id) return window.currentUser.id;
      var t=''; try{ t=window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''); }catch(e){}
      if(t){ var p=t.split('.'); if(p.length>=2){ var pl=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/'))); if(pl && (pl.id||pl.userId)) return (pl.id||pl.userId); } }
      var myName=''; try{ myName=localStorage.getItem('als_username')||localStorage.getItem('username')||''; }catch(e){}
      if(myName) return 'name:'+myName;
    }catch(e){}
    return null;
  }
  window.pvSetEditMode = function(on){
    var cur = window.__pvCurrent || {};
    var isMe = cur.isMe;
    // Re-compute isMe from current user if missing
    if(!isMe && cur.user){
      var meId = getMeId();
      if(meId && cur.user){
        if(String(cur.user.id)===String(meId)) isMe=true;
        try{ var mn=localStorage.getItem('als_username')||localStorage.getItem('username'); if(mn && cur.user.username===mn) isMe=true; }catch(e){}
      }
      if(isMe){ cur.isMe=true; window.__pvCurrent=cur; }
    }
    var eb=document.getElementById('pvEditProfileBtn');
    var sb=document.getElementById('pvSaveProfileBtn');
    if(eb) eb.style.display = (isMe && !on) ? 'inline-block' : 'none';
    if(sb) sb.style.display = (isMe && on) ? 'inline-block' : 'none';
    var ce=document.getElementById('pvChangeCoverBtn'); if(ce) ce.style.display=(isMe&&on)?'block':'none';
    var ca=document.getElementById('pvChangeAvatarBtn'); if(ca) ca.style.display=(isMe&&on)?'block':'none'; var _rc2=document.getElementById('pvRemoveCoverBtn'); if(_rc2) _rc2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'cover_url','coverUrl','cover'))?'block':'none'; var _ra2=document.getElementById('pvRemoveAvatarBtn'); if(_ra2) _ra2.style.display=(isMe&&on&&cur&&cur.user&&pvPick(cur.user,'avatar_url','avatarUrl','avatar'))?'block':'none';
    ['pvHome','pvShift','pvPhone','pvEmail'].forEach(function(id){
      var el=document.getElementById(id); if(!el) return;
      el.contentEditable=on?'true':'false';
      if(on){ if(el.textContent==='--'||el.textContent==='Not set') el.textContent=''; el.style.background='#0A1628'; el.style.border='1px solid #FFD100'; el.style.borderRadius='8px'; el.style.padding='6px 8px'; el.style.outline='none'; }
      else { el.style.background=''; el.style.border=''; el.style.borderRadius=''; el.style.padding=''; el.style.outline=''; }
    });
    var b=document.getElementById('pvBio'); if(b){
      b.contentEditable=on?'true':'false';
      if(on){ if(b.textContent==='No bio yet.') b.textContent=''; b.style.background='#0A1628'; b.style.border='1px solid #FFD100'; b.style.borderRadius='8px'; b.style.padding='10px 12px'; b.style.outline='none'; b.style.minHeight='120px'; b.style.display='block'; b.style.width='100%'; b.style.boxSizing='border-box'; }
      else { b.style.background=''; b.style.border=''; b.style.borderRadius=''; b.style.padding=''; b.style.outline=''; b.style.minHeight=''; b.style.display=''; b.style.width=''; b.style.boxSizing=''; }
    }
  };
  // Make pvShow always compute isMe, no matter who calls it
  var _origShow = window.pvShow;
  if(_origShow && !window.__pvShowFinal){
    window.__pvShowFinal = true;
    window.pvShow = function(user, isMe){
      var meId = getMeId();
      if(user && meId){
        if(String(user.id)===String(meId)) isMe=true;
        if(String(meId).indexOf('name:')===0 && user.username===meId.slice(5)) isMe=true;
      }
      try{ var mn=localStorage.getItem('als_username')||localStorage.getItem('username'); if(user && mn && user.username===mn) isMe=true; }catch(e){}
      _origShow(user, isMe);
      // Force buttons after show - in case __pvCurrent was set late
      setTimeout(function(){
        if(window.__pvCurrent) window.__pvCurrent.isMe = !!isMe;
        var eb=document.getElementById('pvEditProfileBtn'); if(eb) eb.style.display = isMe ? 'inline-block' : 'none';
        var sb=document.getElementById('pvSaveProfileBtn'); if(sb){ var ae=window.__pvCurrent&&window.__pvCurrent.adminEditing; if(ae){ sb.style.display='inline-block'; } else { sb.style.display='none'; } }
      }, 60);
    };
  }
  window.pvEditProfile = function(){
    var cur=window.__pvCurrent; if(!cur||!cur.isMe) return;
    window.pvSetEditMode(true);
    var b=document.getElementById('pvBio'); if(b) b.focus();
  };
})();

// --- FINAL: header name/avatar from profile user ---
(function(){
  var _o = window.pvShow;
  if(_o && !window.__pvShowHeaderFix){
    window.__pvShowHeaderFix = true;
    window.pvShow = function(user, isMe){
      _o(user, isMe);
      setTimeout(function(){
        try{
          var u = (window.__pvCurrent && window.__pvCurrent.user) || user || {};
          var name = ((u.firstName||u.first_name||'')+' '+(u.lastName||u.last_name||'')).trim() || u.full_name || u.name || u.username || '';
          if(!name) return;
          var an = document.getElementById('avatarName'); if(an) an.textContent = name;
          var who = document.getElementById('who'); if(who) who.textContent = name;
          var ab=document.getElementById('avatarBtn'); if(ab){ if(ab.querySelector('img')){ } else if(u.avatar_url||u.avatarUrl||u.avatar){ var _url=u.avatar_url||u.avatarUrl||u.avatar; ab.innerHTML='<img src="'+_url+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block">'; ab.style.padding='0'; ab.style.overflow='hidden'; ab.style.background='transparent'; try{localStorage.setItem('als_avatar_url',_url);}catch(e){} } else if(ab.textContent.trim()==='?'||ab.textContent.trim()===''){ var parts=name.split(' ').filter(Boolean); ab.textContent=parts.length>=2?(parts[0][0]+parts[parts.length-1][0]).toUpperCase():name.slice(0,2).toUpperCase(); } }
        }catch(e){}
      }, 90);
    };
  }
})();

// --- FINAL: update ALL copies of profile fields (fixes duplicate modal) ---
(function(){
  function setAll(id, text){
    try{ document.querySelectorAll('#'+id).forEach(function(el){ el.textContent = text; }); }catch(e){}
  }
  function setAllHtml(id, html){
    try{ document.querySelectorAll('#'+id).forEach(function(el){ el.innerHTML = html; }); }catch(e){}
  }
  var _o = window.pvShow;
  if(_o && !window.__pvShowAllFix){
    window.__pvShowAllFix = true;
    window.pvShow = function(user, isMe){
      _o(user, isMe);
      setTimeout(function(){
        try{
          var u = (window.__pvCurrent && window.__pvCurrent.user) || user || {};
          var name = ((u.firstName||u.first_name||'')+' '+(u.lastName||u.last_name||'')).trim() || u.full_name || u.name || u.username || 'User';
          setAll('pvName', name);
          setAll('pvSub','');
          setAll('pvHome', u.home_base||u.homeBase||'--');
          setAll('pvShift', u.shift||'--');
          setAll('pvPhone', u.phone||'--');
          setAll('pvEmail', u.email||'Not set');
          setAll('pvBio', u.bio||'No bio yet.');
          // Avatar initials on all copies
          var parts = name.split(' ').filter(Boolean);
          var initials = pvInitials(u);
          document.querySelectorAll('#pvAvatar').forEach(function(av){
            if(!av.querySelector('img') && !u.avatar_url && !u.avatarUrl) av.textContent = initials;
          });
          // Header too
          var an = document.getElementById('avatarName'); if(an) an.textContent = name;
          var who = document.getElementById('who'); if(who) who.textContent = name;
        }catch(e){}
      }, 100);
    };
  }
})();

// --- FINAL PERMANENT: pvName visibility - same 7 styles that worked in Console ---
(function(){
  function fixName(){
    document.querySelectorAll('#pvName').forEach(function(e){
      e.style.display='block';
      e.style.visibility='visible';
      e.style.opacity='1';
      e.style.color='#FFFFFF';
      e.style.fontSize='26px';
      e.style.position='relative';
      e.style.zIndex='9999';
    });
  }
  var _o = window.pvShow;
  if(_o && !window.__pvShowNamePermFix){
    window.__pvShowNamePermFix = true;
    window.pvShow = function(user, isMe){
      _o(user, isMe);
      setTimeout(fixName, 100);
      setTimeout(fixName, 400);
    };
  }
})();

// --- FINAL PERMANENT V2: CSS rule, not timeouts - survives re-render ---
(function(){
  if(document.getElementById('pvNameFixStyle')) return;
  var st = document.createElement('style');
  st.id = 'pvNameFixStyle';
  st.textContent = '#pvName{ display:block !important; visibility:visible !important; opacity:1 !important; color:#FFFFFF !important; font-size:26px !important; font-weight:800 !important; position:relative !important; z-index:9999 !important; }';
  document.head.appendChild(st);
  // Belt + suspenders: keep re-applying inline style if something strips it
  setInterval(function(){
    try{
      document.querySelectorAll('#pvName').forEach(function(e){
        if(e.textContent && e.textContent.trim()){
          e.style.display='block'; e.style.visibility='visible'; e.style.opacity='1'; e.style.color='#FFFFFF'; e.style.fontSize='26px'; e.style.position='relative'; e.style.zIndex='9999';
        }
      });
    }catch(e){}
  }, 500);
})();

// --- FIX: pvName was covering Change Cover button - make name click-through ---
(function(){
  if(document.getElementById('pvNameCoverFixStyle')) return;
  var st = document.createElement('style');
  st.id = 'pvNameCoverFixStyle';
  st.textContent = '#pvName{ pointer-events:none !important; } #pvChangeCoverBtn{ position:relative !important; z-index:10000 !important; pointer-events:auto !important; }';
  document.head.appendChild(st);
  // Also fix already-injected style if present
  try{
    var old=document.getElementById('pvNameFixStyle');
    if(old && old.textContent.indexOf('pointer-events')===-1) old.textContent += ' #pvName{ pointer-events:none !important; }';
  }catch(e){}
})();

// --- FIX V2: do NOT touch button position - only make pvName click-through ---
(function(){
  function apply(){
    var st = document.getElementById('pvNameCoverFixStyle');
    if(st) st.textContent = '#pvName{ pointer-events:none !important; }';
    var old=document.getElementById('pvNameFixStyle');
    if(old && old.textContent.indexOf('pointer-events:none')===-1) old.textContent += ' #pvName{ pointer-events:none !important; }';
    var btn=document.getElementById('pvChangeCoverBtn');
    if(btn){ btn.style.position=''; btn.style.zIndex=''; btn.style.pointerEvents=''; }
  }
  apply();
  setInterval(apply, 500);
})();

// --- FIX V3: restore Change Cover to bottom-right of cover ---
(function(){
  function fixBtn(){
    var btn=document.getElementById('pvChangeCoverBtn');
    if(btn){
      btn.style.position='absolute';
      btn.style.bottom='10px';
      btn.style.right='10px';
      btn.style.top='auto';
      btn.style.left='auto';
      btn.style.zIndex='10';
    }
    var cover=document.getElementById('pvCover');
    if(cover && getComputedStyle(cover).position==='static') cover.style.position='relative';
  }
  fixBtn();
  setInterval(fixBtn, 500);
})();

// --- FIX V4: stop flicker - CSS !important wins, no more inline tug-of-war ---
(function(){
  if(document.getElementById('pvCoverBtnNoFlicker')) return;
  var st=document.createElement('style');
  st.id='pvCoverBtnNoFlicker';
  st.textContent='#pvCover{ position:relative !important; } #pvChangeCoverBtn{ position:absolute !important; bottom:10px !important; right:10px !important; top:auto !important; left:auto !important; z-index:10 !important; }';
  document.head.appendChild(st);
})();


// --- FACEBOOK-STYLE ADMIN EDIT: reuses pvShow ---
window.__pvAdminMode=false;
window.pvAdminOpenUser=async function(id){
  try{ var r=await fetch('/api/users/'+id,{headers:{Authorization:'Bearer '+pvTok()}}); var d=await r.json(); var u=d.user||d; if(!u||!u.username){ alert('User not found'); return; }
    window.__pvAdminMode=true;
    var meId=null; try{ meId=localStorage.getItem('als_user_id')||''; }catch(e){}
    var isMe = String(u.id)===String(meId);
    pvShow(u, isMe);
    window.__pvCurrent.isMe=true; window.__pvCurrent.adminEditing=true;
    
   
   
    window.pvSetEditMode(true);
    var sb=document.getElementById('pvSaveProfileBtn'); if(sb) sb.onclick=function(){ window.pvAdminSaveProfile(); }; sb.style.display='inline-block'; setTimeout(function(){ var sb2=document.getElementById('pvSaveProfileBtn'); if(sb2 && window.__pvCurrent && window.__pvCurrent.adminEditing){ sb2.style.display='inline-block'; sb2.onclick=function(){ window.pvAdminSaveProfile(); }; } },150);
    var rb=document.getElementById('pvRemoveCoverBtn'); if(rb&&pvPick(u,'cover_url','coverUrl','cover')) rb.style.display='block';
    var ra=document.getElementById('pvRemoveAvatarBtn'); if(ra&&pvPick(u,'avatar_url','avatarUrl','avatar')) ra.style.display='block';
  }catch(e){ alert('Could not load user'); }
};
window.pvAdminSaveRole=function(){return;};
var _origRemove = window.pvRemovePhoto;
window.pvRemovePhoto=async function(kind){
  var cur=window.__pvCurrent;
  if(cur&&cur.adminEditing){
    if(!confirm('Remove '+(kind==='avatar'?'profile photo':'cover photo')+' for '+pvName(cur.user)+'?')) return;
    try{ var r=await fetch('/api/admin/users/'+cur.user.id+'/'+kind,{method:'DELETE',headers:{Authorization:'Bearer '+pvTok()}}); var d=await r.json(); if(!d.ok){ alert(d.msg||'Could not remove'); return; } if(kind==='avatar'){ cur.user.avatar_url=''; cur.user.avatarUrl=''; cur.user.avatar=''; } else { cur.user.cover_url=''; cur.user.coverUrl=''; cur.user.cover=''; } pvShow(cur.user,true); window.__pvCurrent.adminEditing=true; window.pvSetEditMode(true); }catch(e){ alert('Could not remove'); } return;
  }
  return _origRemove(kind);
};

// --- ADMIN SAVE + ADMIN UPLOAD (appended, overrides for adminEditing) ---
window.pvAdminSaveProfile=async function(){
  var cur=window.__pvCurrent; if(!cur) return;
  function pvTxt(id){var el=document.getElementById(id); if(!el) return ''; var t=el.textContent.trim(); if(t==='No bio yet.'||t==='--') return ''; return t;}
  var body={bio:pvTxt('pvBio'),home_base:pvTxt('pvHome'),shift:pvTxt('pvShift'),phone:pvTxt('pvPhone'),email:pvTxt('pvEmail')};
  try{ var r=await fetch('/api/admin/users/'+cur.user.id,{method:'PATCH',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify(body)}); var d=await r.json(); if(d.ok){ alert('Saved'); window.pvSetEditMode(false);  window.__pvCurrent.adminEditing=false; } else alert(d.msg||'Could not save'); }catch(e){ alert('Could not save'); }
};
var _origUpload = window.pvUploadPhoto;
window.pvUploadPhoto=async function(kind,input){
  var cur=window.__pvCurrent;
  if(cur&&cur.adminEditing){
    var f=input.files&&input.files[0]; if(!f) return; input.value='';
    if(!f.type.startsWith('image/')){ alert('Pick an image file'); return; }
    var reader=new FileReader();
    reader.onload=async function(){
      try{ var r=await fetch('/api/admin/users/'+cur.user.id+'/'+kind,{method:'POST',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify({image:reader.result})}); var d=await r.json(); if(!d.ok){ alert(d.msg||'Upload failed'); return; } if(kind==='avatar') cur.user.avatar_url=d.avatar_url||(d.user&&d.user.avatar_url); if(kind==='cover') cur.user.cover_url=d.cover_url||(d.user&&d.user.cover_url); pvShow(cur.user,true); window.__pvCurrent.adminEditing=true;  window.pvSetEditMode(true); }catch(e){ alert('Upload failed'); }
    };
    reader.readAsDataURL(f); return;
  }
  return _origUpload(kind,input);
};

// --- Change Password inside Profile View (migrated from old profileModal) ---
window.pvChangePassword=async function(){
  var cp=document.getElementById('stCurrentPw')||document.getElementById('pvCurrentPw'); var np=document.getElementById('stNewPw')||document.getElementById('pvNewPw'); var msg=document.getElementById('stPwMsg')||document.getElementById('pvPwMsg');
  var curPw=cp?cp.value:''; var newPw=np?np.value:'';
  if(!newPw||newPw.length<8){ if(msg) msg.textContent='New password must be 8+ characters'; return; }
  try{ var r=await fetch('/api/users/me',{method:'PUT',headers:{Authorization:'Bearer '+pvTok(),'Content-Type':'application/json'},body:JSON.stringify({currentPassword:curPw,newPassword:newPw})}); var d=await r.json(); if(msg) msg.textContent=d.msg||(d.ok?'Password changed':'Failed'); if(d.ok){ if(cp) cp.value=''; if(np) np.value=''; } }catch(e){ if(msg) msg.textContent='Failed'; }
};


window.pvClearAdminOnClose=function(){ if(window.__pvCurrent) window.__pvCurrent.adminEditing=false; };

// --- Position on profile (admin-editable) ---
(function(){
 var OPTS=['Driver','EMT','AEMT','Paramedic','Trainee','EMT/FTO','Paramedic/FTO','FTO','EMT/Supervisor','Paramedic/Supervisor','Supervisor','Operations Manager','General Manager','Ride-Along','Admin','Dispatch','Dispatcher'];
 function ensureCard(){
  if(document.getElementById('pvPosition')) return;
  var sh=document.getElementById('pvShift'); if(!sh||!sh.parentNode) return;
  var card=document.createElement('div');
  card.style.cssText='background:#12233D;border:1px solid #1E3A5F;border-radius:12px;padding:12px';
  card.innerHTML='<div style="color:#B0C4DE;font-size:11px">POSITION</div><div id="pvPosition" style="font-weight:700;margin-top:4px">--</div><select id="pvPositionSel" style="display:none;width:100%;margin-top:4px;background:#0A1628;color:#fff;border:1px solid #FFD100;border-radius:8px;padding:6px 8px"></select>';
  sh.parentNode.parentNode.insertBefore(card, sh.parentNode.nextSibling);
  var sel=document.getElementById('pvPositionSel');
  sel.innerHTML=OPTS.map(function(o){return '<option value="'+o+'">'+o+'</option>';}).join('');
  sel.onchange=async function(){
   var cur=window.__pvCurrent; if(!cur||!cur.user) return;
   try{
    var r=await fetch('/api/admin/users/'+cur.user.id,{method:'PATCH',headers:{Authorization:'Bearer '+(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')),'Content-Type':'application/json'},body:JSON.stringify({position:sel.value})});
    var d=await r.json();
    if(d.ok){ cur.user.position=sel.value; document.getElementById('pvPosition').textContent=sel.value; if(window.loadUsers) loadUsers(); }
    else alert(d.msg||'Could not save position');
   }catch(e){ alert('Could not save position'); }
  };
 }
 function fill(u){
  ensureCard();
  var pos=(u&&u.position)||((window.__user&&u&&String(window.__user.id)===String(u.id))?(window.__user.position||''):'')||(u?localStorage.getItem('pvPos_'+u.id)||'':'');
  var el=document.getElementById('pvPosition'); if(el) el.textContent=pos||'--';
  var sel=document.getElementById('pvPositionSel');
  if(sel){ if(pos && OPTS.indexOf(pos)===-1){ var o=document.createElement('option'); o.value=pos; o.textContent=pos; sel.appendChild(o); } sel.value=pos||'EMT'; }
 }
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){ _show(u,isMe); fill((window.__pvCurrent&&window.__pvCurrent.user)||u); };
 var _edit=window.pvSetEditMode;
 if(_edit) window.pvSetEditMode=function(on){
  _edit(on); ensureCard();
  var admin=!!(window.__pvCurrent&&window.__pvCurrent.adminEditing);
  var sel=document.getElementById('pvPositionSel'), el=document.getElementById('pvPosition');
  if(sel) sel.style.display=(on&&admin)?'block':'none';
  if(el) el.style.display=(on&&admin)?'none':'block';
 };
 ensureCard();
})();

// --- Privacy controls + HIPAA notice ---
(function(){
 function sel(id,label,opts){ return '<label style="display:block;margin-top:8px;color:#B0C4DE;font-size:12px">'+label+'<select id="'+id+'" style="display:block;width:100%;margin-top:4px;background:#0A1628;color:#fff;border:1px solid #1E3A5F;border-radius:8px;padding:7px 8px">'+opts+'</select></label>'; }
 var contactOpts='<option value="agency">Everyone in my agency</option><option value="supervisors">Supervisors and admins</option><option value="admins">Admins only</option>';
 function ensure(){
  if(!document.getElementById('pvPrivacyCard')){
   var em=document.getElementById('pvEmail'); if(em&&em.parentNode&&em.parentNode.parentNode){
    var card=document.createElement('div'); card.id='pvPrivacyCard';
    card.style.cssText='display:none;background:#12233D;border:1px solid #1E3A5F;border-radius:12px;padding:12px;margin-top:12px';
    card.innerHTML='<div style="color:#B0C4DE;font-size:11px">PRIVACY</div>'
     +sel('pvPrivPhone','Who can see my phone',contactOpts)
     +sel('pvPrivEmail','Who can see my email',contactOpts)
     +sel('pvPrivWall','Who can post on my wall','<option value="agency">Everyone in my agency</option><option value="none">Nobody</option>')
     +'<div id="pvPrivMsg" style="color:#7EE2A0;font-size:12px;margin-top:6px"></div>';
    em.parentNode.parentNode.parentNode.insertBefore(card, em.parentNode.parentNode.nextSibling);
    ['pvPrivPhone','pvPrivEmail','pvPrivWall'].forEach(function(id){ document.getElementById(id).onchange=save; });
   }
  }
  if(!document.getElementById('pvHipaaNote')){
   var ct=document.getElementById('pvComposerText');
   if(ct&&ct.parentNode){ var n=document.createElement('div'); n.id='pvHipaaNote';
    n.style.cssText='color:#8FA8C8;font-size:11px;margin-top:6px';
    n.textContent='Do not post patient information, run details, or anything covered by HIPAA. Posts are visible to your agency.';
    ct.parentNode.insertBefore(n, ct.nextSibling); }
  }
 }
 async function save(){
  var body={privacy:{phone:document.getElementById('pvPrivPhone').value,email:document.getElementById('pvPrivEmail').value,wall:document.getElementById('pvPrivWall').value}};
  try{ var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')),'Content-Type':'application/json'},body:JSON.stringify(body)});
   var d=await r.json(); var m=document.getElementById('pvPrivMsg');
   if(d.ok){ if(window.__pvCurrent) window.__pvCurrent.user.privacy=body.privacy; if(m){m.textContent='Privacy saved'; setTimeout(function(){m.textContent='';},2500);} }
   else if(m) m.textContent=d.msg||'Could not save';
  }catch(e){}
 }
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){ _show(u,isMe); setTimeout(function(){
   ensure();
   var cur=window.__pvCurrent||{}; var user=cur.user||u||{}; var mine=!!cur.isMe;
   var card=document.getElementById('pvPrivacyCard'); if(card) card.style.display=mine?'block':'none';
   var p=user.privacy||{};
   if(mine){ var a=document.getElementById('pvPrivPhone'),b=document.getElementById('pvPrivEmail'),c=document.getElementById('pvPrivWall');
    if(a)a.value=p.phone||'agency'; if(b)b.value=p.email||'agency'; if(c)c.value=p.wall||'agency'; }
   var comp=document.getElementById('pvComposer');
   if(comp && !mine && p.wall==='none') comp.style.display='none';
  },140); };
 ensure();
})();

// --- Privacy UI: Facebook-style audience selectors ---
(function(){
 var AUD={
  agency:{icon:'🌐',label:'Agency',desc:'Everyone in your agency'},
  supervisors:{icon:'👥',label:'Supervisors',desc:'Supervisors and admins'},
  admins:{icon:'🔒',label:'Admins',desc:'Admins only'},
  none:{icon:'🚫',label:'Nobody',desc:'Only you can post'}
 };
 var ROWS=[
  {key:'phone',title:'Phone number',sub:'Who can see your phone number',opts:['agency','supervisors','admins']},
  {key:'email',title:'Email address',sub:'Who can see your email address',opts:['agency','supervisors','admins']},
  {key:'wall',title:'Wall posts',sub:'Who can post on your wall',opts:['agency','none']}
 ];
 function cur(){ var u=(window.__pvCurrent&&window.__pvCurrent.user)||{}; return u.privacy||{}; }
 function pill(key){ var v=cur()[key]||'agency'; var a=AUD[v]||AUD.agency;
  return '<button type="button" data-aud="'+key+'" style="display:flex;align-items:center;gap:6px;background:#1E3A5F;color:#fff;border:0;border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer;white-space:nowrap"><span>'+a.icon+'</span><span>'+a.label+'</span><span style="font-size:10px;opacity:.8">▼</span></button>'; }
 function build(card){
  card.dataset.fb='1';
  card.innerHTML='<div style="font-weight:800;font-size:16px">Privacy</div><div style="color:#8FA8C8;font-size:12px;margin:2px 0 6px">Admins can always see your contact info.</div>'
   +ROWS.map(function(r){
     return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid #1E3A5F;position:relative">'
      +'<div><div style="font-weight:700">'+r.title+'</div><div style="color:#8FA8C8;font-size:12px">'+r.sub+'</div></div>'
      +pill(r.key)
      +'<div data-menu="'+r.key+'" style="display:none;position:absolute;right:0;top:calc(100% - 6px);z-index:50;background:#0F2138;border:1px solid #2A4A73;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.5);min-width:260px;padding:6px">'
      +r.opts.map(function(o){ var a=AUD[o]; var sel=(cur()[r.key]||'agency')===o;
        return '<button type="button" data-set="'+r.key+':'+o+'" style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:'+(sel?'#1E3A5F':'transparent')+';color:#fff;border:0;border-radius:8px;padding:9px 10px;cursor:pointer">'
         +'<span style="font-size:18px">'+a.icon+'</span><span style="flex:1"><span style="display:block;font-weight:700">'+a.label+'</span><span style="display:block;color:#8FA8C8;font-size:12px">'+a.desc+'</span></span>'
         +(sel?'<span style="color:#FFD100;font-weight:900">✓</span>':'')+'</button>'; }).join('')
      +'</div></div>';
   }).join('')
   +'<div id="pvPrivMsg" style="color:#7EE2A0;font-size:12px;min-height:16px"></div>';
  card.querySelectorAll('[data-aud]').forEach(function(btn){
   btn.onclick=function(e){ e.stopPropagation();
    var m=card.querySelector('[data-menu="'+btn.dataset.aud+'"]');
    var open=m.style.display!=='none';
    card.querySelectorAll('[data-menu]').forEach(function(x){x.style.display='none';});
    m.style.display=open?'none':'block'; };
  });
  card.querySelectorAll('[data-set]').forEach(function(btn){
   btn.onclick=function(){ var parts=btn.dataset.set.split(':'); save(parts[0],parts[1]); };
  });
 }
 async function save(key,val){
  var p=Object.assign({phone:'agency',email:'agency',wall:'agency'},cur()); p[key]=val;
  try{ var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')),'Content-Type':'application/json'},body:JSON.stringify({privacy:p})});
   var d=await r.json();
   if(d.ok){ if(window.__pvCurrent) window.__pvCurrent.user.privacy=p;
    var card=document.getElementById('pvPrivacyCard'); if(card) build(card);
    var m=document.getElementById('pvPrivMsg'); if(m){m.textContent='Saved'; setTimeout(function(){m.textContent='';},2000);} }
   else alert(d.msg||'Could not save');
  }catch(e){ alert('Could not save'); }
 }
 document.addEventListener('click',function(){
  var card=document.getElementById('pvPrivacyCard');
  if(card) card.querySelectorAll('[data-menu]').forEach(function(x){x.style.display='none';});
 });
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){ _show(u,isMe); setTimeout(function(){
   var card=document.getElementById('pvPrivacyCard');
   if(card && window.__pvCurrent && window.__pvCurrent.isMe) build(card);
  },220); };
})();

// --- Privacy: per-field audience icons (Facebook style) ---
(function(){
 var st=document.createElement('style'); st.textContent='#pvPrivacyCard{display:none !important}'; document.head.appendChild(st);
 var AUD={agency:{icon:'🌐',label:'Agency',desc:'Everyone in your agency'},
  supervisors:{icon:'👥',label:'Supervisors',desc:'Supervisors and admins'},
  admins:{icon:'🔒',label:'Admins',desc:'Admins only'},
  none:{icon:'🚫',label:'Nobody',desc:'Only you can post'}};
 var FIELDS=[{key:'phone',el:'pvPhone',opts:['agency','supervisors','admins']},
             {key:'email',el:'pvEmail',opts:['agency','supervisors','admins']},
             {key:'wall',el:'pvComposer',opts:['agency','none']}];
 function cur(){ var u=(window.__pvCurrent&&window.__pvCurrent.user)||{}; return Object.assign({phone:'agency',email:'agency',wall:'agency'},u.privacy||{}); }
 function menuEl(){
  var m=document.getElementById('pvAudMenu');
  if(!m){ m=document.createElement('div'); m.id='pvAudMenu';
   m.style.cssText='display:none;position:fixed;z-index:20000;background:#0F2138;border:1px solid #2A4A73;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.55);min-width:250px;padding:6px';
   document.body.appendChild(m);
   document.addEventListener('click',function(e){ if(e.target.closest&&(e.target.closest('[data-audbtn]')||e.target.closest('#pvAudMenu'))) return; m.style.display='none'; });
  } return m;
 }
 function openMenu(btn,f){
  var m=menuEl(); var p=cur();
  m.innerHTML='<div style="color:#8FA8C8;font-size:11px;font-weight:700;padding:6px 10px">WHO CAN '+(f.key==='wall'?'POST ON YOUR WALL':'SEE THIS')+'</div>'
   +f.opts.map(function(o){ var a=AUD[o],sel=p[f.key]===o;
     return '<button type="button" data-set="'+o+'" style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:'+(sel?'#1E3A5F':'transparent')+';color:#fff;border:0;border-radius:8px;padding:9px 10px;cursor:pointer">'
      +'<span style="font-size:18px">'+a.icon+'</span><span style="flex:1"><span style="display:block;font-weight:700">'+a.label+'</span><span style="display:block;color:#8FA8C8;font-size:12px">'+a.desc+'</span></span>'
      +(sel?'<span style="color:#FFD100;font-weight:900">✓</span>':'')+'</button>'; }).join('');
  var r=btn.getBoundingClientRect();
  m.style.display='block';
  m.style.left=Math.max(8,Math.min(r.right-260,window.innerWidth-268))+'px';
  m.style.top=(r.bottom+6)+'px';
  m.querySelectorAll('[data-set]').forEach(function(b){
   b.onclick=function(e){ e.stopPropagation(); m.style.display='none'; save(f.key,b.dataset.set); };
  });
 }
 async function save(key,val){
  var p=cur(); p[key]=val;
  try{ var r=await fetch('/api/profile/me',{method:'PATCH',headers:{Authorization:'Bearer '+(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')),'Content-Type':'application/json'},body:JSON.stringify({privacy:p})});
   var d=await r.json();
   if(d.ok){ if(window.__pvCurrent) window.__pvCurrent.user.privacy=p; refresh(); }
   else alert(d.msg||'Could not save');
  }catch(e){ alert('Could not save'); }
 }
 function refresh(){
  var mine=!!(window.__pvCurrent&&window.__pvCurrent.isMe); var p=cur();
  FIELDS.forEach(function(f){
   var host=document.getElementById(f.el); if(!host) return;
   var card=f.key==='wall'?host:host.parentNode; if(!card) return;
   if(getComputedStyle(card).position==='static') card.style.position='relative';
   var btn=card.querySelector('[data-audbtn="'+f.key+'"]');
   if(!btn){ btn=document.createElement('button'); btn.type='button'; btn.dataset.audbtn=f.key;
    btn.title='Privacy'; btn.style.cssText='position:absolute;top:8px;right:8px;z-index:5;background:rgba(30,58,95,.85);border:0;border-radius:999px;width:28px;height:28px;font-size:14px;line-height:1;cursor:pointer;padding:0';
    btn.onclick=function(e){ e.stopPropagation(); openMenu(btn,f); };
    card.appendChild(btn); }
   btn.textContent=(AUD[p[f.key]]||AUD.agency).icon;
   btn.style.display=mine?'block':'none';
  });
 }
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){ _show(u,isMe); refresh(); }; window.__pvAudRefresh=refresh; window.__pvAudOpen=function(btn,key){ var f=FIELDS.filter(function(x){return x.key===key;})[0]; if(f) openMenu(btn,f); };
 setTimeout(refresh,400);
})();

// --- Fix: recognize own profile however it was opened ---
(function(){
 function myId(){
  try{ if(window.__user&&window.__user.id!=null) return String(window.__user.id); }catch(e){}
  try{ var t=(window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||'')); var p=JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
   var id=p.id!=null?p.id:(p.userId!=null?p.userId:p.sub); return id!=null?String(id):null; }catch(e){ return null; }
 }
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){
  var me=myId();
  if(u&&me&&String(u.id)===me) isMe=true;
  var r=_show(u,isMe);
  try{
   var pos=(u&&u.position)||((window.__user&&u&&String(window.__user.id)===String(u.id))?(window.__user.position||''):'')||(u?localStorage.getItem('pvPos_'+u.id)||'':'');
   var el=document.getElementById('pvPosition');
   if(el&&pos) el.textContent=pos;
   if(window.__pvAudRefresh) window.__pvAudRefresh();
  }catch(e){}
  return r;
 };
})();

// --- Privacy icons: delegated clicks (survive re-renders) ---
(function(){
 document.addEventListener('click',function(e){
  var btn=e.target.closest?e.target.closest('[data-audbtn]'):null;
  if(!btn) return;
  e.stopPropagation();
  if(window.__pvAudOpen) window.__pvAudOpen(btn,btn.dataset.audbtn);
 },true);
 setInterval(function(){
  var m=document.getElementById('profileViewModal');
  if(m&&m.style.display!=='none'&&window.__pvAudRefresh) window.__pvAudRefresh();
 },900);
})();

// --- Fresh profile data on open (position/privacy not stale) ---
(function(){
 var lastKey='';
 function tok(){ return window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''); }
 setInterval(async function(){
  var m=document.getElementById('profileViewModal');
  var cur=window.__pvCurrent;
  if(!m||m.style.display==='none'||!cur||!cur.user){ lastKey=''; return; }
  var key=String(cur.user.id);
  if(key===lastKey) return; lastKey=key;
  try{
   var r=await fetch('/api/users/'+cur.user.id,{headers:{Authorization:'Bearer '+tok()}});
   var d=await r.json(); var u=d.user||d;
   if(u&&u.username&&window.__pvCurrent&&String(window.__pvCurrent.user.id)===key){
    Object.assign(window.__pvCurrent.user,u);
    try{localStorage.setItem('pvPos_'+u.id,u.position||'');}catch(e){}
    var el=document.getElementById('pvPosition');
    if(el) el.textContent=u.position||'--';
    var sel=document.getElementById('pvPositionSel');
    if(sel&&u.position) sel.value=u.position;
    if(window.__pvAudRefresh) window.__pvAudRefresh();
   }
  }catch(e){}
 },700);
})();

// --- Privacy icons: pointerdown + guaranteed clickable ---
(function(){
 var st=document.createElement('style');
 st.textContent='[data-audbtn]{pointer-events:auto !important;z-index:999 !important;position:absolute !important}';
 document.head.appendChild(st);
 document.addEventListener('pointerdown',function(e){
  var btn=e.target.closest?e.target.closest('[data-audbtn]'):null;
  if(!btn) return;
  e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  if(window.__pvAudOpen) window.__pvAudOpen(btn,btn.dataset.audbtn);
 },true);
})();

// --- Route profile opens through window.pvShow (sync paint) ---
(function(){
 function tok(){ return window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''); }
 window.openMyProfileView=async function(){
  try{
   var r=await fetch('/api/profile/me',{headers:{Authorization:'Bearer '+tok()}});
   var d=await r.json(); var u=d.user||d.me||d;
   if(u&&(u.username||u.firstName)){ window.pvShow(u,true); return; }
  }catch(e){}
  if(window.__user) window.pvShow(window.__user,true);
 };
 window.pvOpenUser=async function(idx){
  var u=(window.__pvUsers||[])[idx]; if(!u) return;
  var dm=document.getElementById('peopleDirectoryModal'); if(dm) dm.style.display='none';
  try{
   var r=await fetch('/api/users/'+u.id,{headers:{Authorization:'Bearer '+tok()}});
   if(r.ok){ var d=await r.json(); var fu=d.user||d; if(fu&&fu.username) u=Object.assign({},u,fu); }
  }catch(e){}
  window.pvShow(u,false);
 };
})();

// --- Close audience menu on scroll/resize ---
(function(){
 function hide(){ var m=document.getElementById('pvAudMenu'); if(m) m.style.display='none'; }
 document.addEventListener('scroll',function(e){
  var m=document.getElementById('pvAudMenu');
  if(!m||m.style.display==='none') return;
  if(e.target&&e.target.closest&&e.target.closest('#pvAudMenu')) return;
  hide();
 },true);
 window.addEventListener('resize',hide);
})();

// --- Hide username/role subline on profiles ---
(function(){
 var st=document.createElement('style');
 st.textContent='#pvSub{display:none !important}';
 document.head.appendChild(st);
})();
// --- Employment status (admin only) ---
(function(){
 var OPTS=[['active','Active'],['suspended','Suspended'],['on_leave','On leave'],['terminated','Terminated'],['resigned','Resigned'],['retired','Retired']];
 function tok(){ return window.getToken?window.getToken():(window.__token||localStorage.getItem('emsboard_token')||''); }
 function ensureCard(){
  if(document.getElementById('pvEmpCard')) return;
  var sh=document.getElementById('pvShift'); if(!sh||!sh.parentNode||!sh.parentNode.parentNode) return;
  var card=document.createElement('div'); card.id='pvEmpCard';
  card.style.cssText='display:none;background:#12233D;border:1px solid #1E3A5F;border-radius:12px;padding:12px';
  card.innerHTML='<div style="color:#B0C4DE;font-size:11px">EMPLOYMENT STATUS (ADMIN ONLY)</div>'
   +'<div id="pvEmpVal" style="font-weight:700;margin-top:4px">--</div>'
   +'<select id="pvEmpSel" style="display:none;width:100%;margin-top:4px;background:#0A1628;color:#fff;border:1px solid #1E3A5F;border-radius:8px;padding:8px">'
   +OPTS.map(function(o){return '<option value="'+o[0]+'">'+o[1]+'</option>';}).join('')+'</select>'
   +'<div id="pvEmpDate" style="color:#8FA8C8;font-size:11px;margin-top:4px"></div>'
   +'<textarea id="pvEmpNote" placeholder="Admin note (optional)" style="display:none;width:100%;margin-top:6px;background:#0A1628;color:#fff;border:1px solid #1E3A5F;border-radius:8px;padding:8px;min-height:56px"></textarea>'
   +'<div id="pvEmpMsg" style="color:#7EE2A0;font-size:12px;margin-top:4px"></div>';
  sh.parentNode.parentNode.insertBefore(card, sh.parentNode.nextSibling);
  document.getElementById('pvEmpSel').onchange=function(){ save({employment_status:this.value}); };
  document.getElementById('pvEmpNote').onchange=function(){ save({employment_note:this.value}); };
 }
 async function save(body){
  var cur=window.__pvCurrent; if(!cur||!cur.user) return;
  var m=document.getElementById('pvEmpMsg');
  try{
   var r=await fetch('/api/admin/users/'+cur.user.id,{method:'PATCH',headers:{Authorization:'Bearer '+tok(),'Content-Type':'application/json'},body:JSON.stringify(body)});
   var d=await r.json();
   if(d.ok){ Object.assign(cur.user,body); if(body.employment_status) cur.user.employment_status_date=new Date().toISOString().slice(0,10); fill(cur.user); if(m){m.textContent='Saved'; setTimeout(function(){m.textContent='';},2500);} if(window.loadUsers) loadUsers(); }
   else if(m) m.textContent=d.msg||'Could not save';
  }catch(e){ if(m) m.textContent='Could not save'; }
 }
 function badge(u){
  var b=document.getElementById('pvStatusBadge'); if(!b) return;
  var emp=u.employment_status, acct=u.status||'active';
  var colors={active:'#1E7A4A',on_leave:'#B7791F',suspended:'#C05621',terminated:'#C1272D',resigned:'#4A5568',retired:'#4A5568',inactive:'#4A5568'};
  if(emp && emp!=='active'){ b.textContent=label(emp).toLowerCase(); b.style.background=colors[emp]||'#4A5568'; }
  else { b.textContent=acct; b.style.background=colors[acct]||'#1E7A4A'; }
 }
 function label(v){ for(var i=0;i<OPTS.length;i++) if(OPTS[i][0]===v) return OPTS[i][1]; return v||'Active'; }
 function fill(u){
  ensureCard();
  var admin=!!(window.__pvCurrent&&window.__pvCurrent.adminEditing);
  var card=document.getElementById('pvEmpCard'); if(!card) return;
  card.style.display=admin?'block':'none';
  if(u) badge(u);
  if(!admin||!u) return;
  var v=u.employment_status||'active';
  document.getElementById('pvEmpVal').textContent=label(v);
  document.getElementById('pvEmpSel').value=v;
  document.getElementById('pvEmpDate').textContent=u.employment_status_date?('Since '+u.employment_status_date):'';
  var note=document.getElementById('pvEmpNote'); if(document.activeElement!==note) note.value=u.employment_note||'';
 }
 var _show=window.pvShow;
 if(_show) window.pvShow=function(u,isMe){ _show(u,isMe); setTimeout(function(){ fill((window.__pvCurrent&&window.__pvCurrent.user)||u); },50); };
 var _edit=window.pvSetEditMode;
 if(_edit) window.pvSetEditMode=function(on){ _edit(on); ensureCard(); var admin=!!(window.__pvCurrent&&window.__pvCurrent.adminEditing);
  var sel=document.getElementById('pvEmpSel'), val=document.getElementById('pvEmpVal'), note=document.getElementById('pvEmpNote');
  if(sel) sel.style.display=(on&&admin)?'block':'none';
  if(note) note.style.display=(on&&admin)?'block':'none';
  if(val) val.style.display=(on&&admin)?'none':'block';
  fill(window.__pvCurrent&&window.__pvCurrent.user);
 };
 ensureCard();
})();
