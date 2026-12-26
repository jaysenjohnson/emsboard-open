
require('dns').setDefaultResultOrder('ipv4first'); // outside calls try IPv4 first (some networks have no IPv6 route)
function countUniqueCrews(arr){
  if(!Array.isArray(arr)) return 0;
  var seen = new Set();
  arr.forEach(function(x){
    var k = (x && (x.unitNumber || x.unit || x.vehicle || x.shiftId || x.shift_id || x.id)) || JSON.stringify(x);
    seen.add(String(k));
  });
  return seen.size;
}


// Live-sync helper for message deletes
function broadcastMsgDelete(payload){
  try{
    var msg=JSON.stringify(payload);
    if(typeof wss!=='undefined' && wss.clients){
      wss.clients.forEach(function(c){ try{ if(c.readyState===1) c.send(msg); }catch(e){} });
    }
    if(typeof io!=='undefined' && io.emit){ io.emit(payload.type, payload); }
    if(typeof broadcast==='function'){ try{ broadcast(payload); }catch(e){} }
  }catch(e){}
}




const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const http = require('http');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const app = express()
// msg-delete-live-middleware: broadcast deletes live, regardless of handler
app.use(express.json({limit:'10mb'}));
app.disable('x-powered-by');
app.use((req,res,next)=>{ res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('X-Frame-Options','SAMEORIGIN'); res.setHeader('Referrer-Policy','same-origin'); next(); });
app.use((req,res,next)=>{ if(/\.(bak|old|orig|sql|env|log|json|zip|tar|gz|swp)(\.|-|$)/i.test(req.path)||/\.(BEFORE|BROKEN|V\d|GOOD)/.test(req.path)) return res.status(404).end(); next(); });
app.use(express.static(path.join(__dirname, 'public')));
// retire_classic: new app at root
app.use(express.static(path.join(__dirname,'web','dist'),{setHeaders:(res,p)=>{ if(/index\.html$/.test(p)) res.setHeader('Cache-Control','no-cache'); }}));

const JWT_SECRET = process.env.JWT_SECRET;
if(!JWT_SECRET || JWT_SECRET.length<16){ console.error('FATAL: set JWT_SECRET to a long random string (16+ characters)'); process.exit(1); }
const DEFAULT_AGENCY_ID = String(process.env.DEFAULT_AGENCY_ID || 'main').toLowerCase();
if(!/^[a-z0-9_-]{1,40}$/.test(DEFAULT_AGENCY_ID)){ console.error('FATAL: DEFAULT_AGENCY_ID may only use a-z, 0-9, - and _'); process.exit(1); }
const DEFAULT_AGENCY_NAME = process.env.DEFAULT_AGENCY_NAME || 'My Agency';
const APP_TZ = process.env.APP_TZ || 'America/Los_Angeles';
const DATABASE_URL = process.env.DATABASE_URL || '';
const PORT = process.env.PORT || 10000;

function agencyTime(d = new Date()){ return d.toLocaleTimeString('en-US', { timeZone: APP_TZ, hour: 'numeric', minute: '2-digit' }); }

let pgPool = null;
if (DATABASE_URL) {
  try {
    const { Pool } = require('pg');
    pgPool = new Pool({ connectionString: DATABASE_URL, ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 5000, query_timeout: 5000 });
    pgPool.on('error', (e)=>{ console.error('[pg] pool error:',e&&e.message); });
  } catch(e){ pgPool=null; }
}

const DATA_FILE = path.join(__dirname, 'data.json');
const DEFAULTS = {
  users: [],
    passes: [],
  weather: { temp: 34, condition: 'Loading...', details: '', aqi: null, aqiLabel: 'Loading...' },
  holidayThemes: { enabled: true, christmas: true, thanksgiving: true, halloween: true, valentines: true, easter: true, memorial: true, independence: true },
      shifts: [],
  safetyMessage: { text: '', level: 'INFO', updatedBy: 'System', updatedAt: '' },
  events: [],
  nextUserId: 5, nextShiftId: 1, nextEventId: 1,
};

function safeStr(v, fallback=''){ if(v==null) return fallback; if(typeof v==='object'){ if(v.Description) return String(v.Description); if(v.RestrictionText) return String(v.RestrictionText); return fallback; } return String(v).replace('[object Object]','').trim() || fallback; }

let USERS = JSON.parse(JSON.stringify(DEFAULTS.users));
// --- users table (dual-write phase: blob still written, table is load source) ---
const USER_COLS={username:'username',agencyId:'agency_id',role:'role',status:'status',email:'email',password:'password',firstName:'first_name',lastName:'last_name',phone:'phone',position:'position',shift:'shift',home_base:'home_base',bio:'bio',must_change_password:'must_change_password',employment_status:'employment_status',employment_status_date:'employment_status_date',employment_note:'employment_note',avatar_color:'avatar_color',isTrainee:'is_trainee',isFto:'is_fto',avatar_url:'avatar_url',cover_url:'cover_url'};
const _LEGACY_USER_KEYS=['avatarUrl','avatar','coverUrl','cover','isSuperAdmin'];
async function ensureUsersTable(){ await pgPool.query(`CREATE TABLE IF NOT EXISTS users (id INT PRIMARY KEY, username TEXT, agency_id TEXT, role TEXT, status TEXT, email TEXT, password TEXT, first_name TEXT, last_name TEXT, phone TEXT, position TEXT, shift TEXT, home_base TEXT, bio TEXT, must_change_password BOOLEAN, privacy JSONB, extra JSONB DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ DEFAULT NOW())`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status TEXT DEFAULT 'active'`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status_date TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_note TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_color TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_trainee BOOLEAN NOT NULL DEFAULT false`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_fto BOOLEAN NOT NULL DEFAULT false`); await pgPool.query(`ALTER TABLE users DROP COLUMN IF EXISTS permissions`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS cover_url TEXT`); await pgPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (lower(username))`); }
async function syncUsersToTable(){ if(!pgPool) return; try{ await ensureUsersTable(); const ids=[]; for(const u of USERS){ if(u.id==null) continue; ids.push(+u.id); const extra={}; for(const k of Object.keys(u)){ if(k!=='id'&&!(k in USER_COLS)&&k!=='privacy'&&!_LEGACY_USER_KEYS.includes(k)) extra[k]=u[k]; }
 await pgPool.query(`INSERT INTO users (id,username,agency_id,role,status,email,password,first_name,last_name,phone,position,shift,home_base,bio,must_change_password,privacy,extra,employment_status,employment_status_date,employment_note,avatar_color,is_trainee,is_fto,avatar_url,cover_url,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,NOW()) ON CONFLICT (id) DO UPDATE SET username=EXCLUDED.username,agency_id=EXCLUDED.agency_id,role=EXCLUDED.role,status=EXCLUDED.status,email=EXCLUDED.email,password=EXCLUDED.password,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,phone=EXCLUDED.phone,position=EXCLUDED.position,shift=EXCLUDED.shift,home_base=EXCLUDED.home_base,bio=EXCLUDED.bio,must_change_password=EXCLUDED.must_change_password,privacy=EXCLUDED.privacy,extra=EXCLUDED.extra,employment_status=EXCLUDED.employment_status,employment_status_date=EXCLUDED.employment_status_date,employment_note=EXCLUDED.employment_note,avatar_color=EXCLUDED.avatar_color,is_trainee=EXCLUDED.is_trainee,is_fto=EXCLUDED.is_fto,avatar_url=EXCLUDED.avatar_url,cover_url=EXCLUDED.cover_url,updated_at=NOW()`,
 [+u.id,u.username||null,u.agencyId||null,u.role||null,u.status||null,u.email||null,u.password||null,u.firstName||null,u.lastName||null,u.phone||null,u.position||null,u.shift==null?null:String(u.shift),u.home_base||null,u.bio||null,!!u.must_change_password,u.privacy?JSON.stringify(u.privacy):null,JSON.stringify(extra),u.employment_status||'active',u.employment_status_date||null,u.employment_note||null,u.avatar_color==null?null:String(u.avatar_color),!!u.isTrainee,!!u.isFto,u.avatar_url==null?null:String(u.avatar_url),u.cover_url==null?null:String(u.cover_url)]); }
 if(ids.length) await pgPool.query(`DELETE FROM users WHERE id <> ALL($1::int[])`,[ids]);
 }catch(e){ console.error('[users sync]',e&&e.message); } }
async function loadUsersFromTable(){ if(!pgPool) return; var __roleFixed=0; try{ await ensureUsersTable(); const r=await pgPool.query(`SELECT * FROM users ORDER BY id`); if(r.rows.length){ USERS=r.rows.map(row=>{ const u={...(row.extra||{}),id:row.id}; for(const k of Object.keys(USER_COLS)){ const v=row[USER_COLS[k]]; if(v!==null&&v!==undefined) u[k]=v; } if(row.privacy) u.privacy=row.privacy; if(!u.agencyId) u.agencyId=DEFAULT_AGENCY_ID; if(!u.employment_status) u.employment_status='active'; if(__roleFix(u)) __roleFixed++; return u; }); if(__roleFixed){ await syncUsersToTable(); console.log('[roles] converted '+__roleFixed+' people to the new roles'); } console.log('[users] loaded '+USERS.length+' from table'); } else { await syncUsersToTable(); console.log('[users] backfilled table from blob: '+USERS.length); } }catch(e){ console.error('[users load]',e&&e.message); } }

let weatherCfgByAgency = {}; let locationCfgByAgency = {};
let roadApiByAgency = {};
let passes = JSON.parse(JSON.stringify(DEFAULTS.passes));
let weather = JSON.parse(JSON.stringify(DEFAULTS.weather));
let shifts = JSON.parse(JSON.stringify(DEFAULTS.shifts));
let incidents = []; let nextIncidentId = 1;
let ftoRecords = [];
let unitStatuses = {};
let fleetUnits = [];
let nextFleetUnitId = 1; // { unitName: {status, note, updatedBy, updatedAt} }
let safetyMessagesByAgency = {};
let trainingLinksByAgency = {};
let roadSiteByAgency = {};
let safetyMessage = JSON.parse(JSON.stringify(DEFAULTS.safetyMessage));
let events = JSON.parse(JSON.stringify(DEFAULTS.events));

let holidayThemes = JSON.parse(JSON.stringify(DEFAULTS.holidayThemes));
let holidayThemesByAgency={}; var messageConfigByAgency={};
function getHolidayThemesFor(aid){ if(!holidayThemesByAgency[aid]) holidayThemesByAgency[aid]={...DEFAULTS.holidayThemes,...(aid===DEFAULT_AGENCY_ID?holidayThemes:{})}; return holidayThemesByAgency[aid]; }
let nextUserId = DEFAULTS.nextUserId;
let nextShiftId = DEFAULTS.nextShiftId;
let nextEventId = DEFAULTS.nextEventId;
let lastWsdotSync = null;
let lastWeatherSync = null;
let lastLookoutSync = null;
let lastAqiSync = null;
let lastCalSync = null;
let lastCalSyncMsg = '';
let dbReady = false;

// Postgres only: data.json is never loaded. DB is source of truth.


const _CFG_COUNTERS=['nextUserId','nextShiftId','nextEventId','nextFleetUnitId','nextMessageId','nextNotificationId','nextProfilePostId'];
const _CFG_SYNCS=['lastWsdotSync','lastWeatherSync','lastAqiSync','lastLookoutSync','lastCalSync','lastNwsSync','lastCoverageCheck'];
const _HT_KEYS=['enabled','christmas','thanksgiving','halloween','valentines','easter','memorial','independence'];
function _tsOrNull(v){ if(!v) return null; const d=new Date(v); return isNaN(d.getTime())?null:d.toISOString(); }
function _cfgGet(n){ switch(n){ case 'nextUserId':return nextUserId; case 'nextShiftId':return nextShiftId; case 'nextEventId':return nextEventId; case 'nextFleetUnitId':return nextFleetUnitId; case 'nextMessageId':return nextMessageId; case 'nextNotificationId':return nextNotificationId; case 'nextProfilePostId':return nextProfilePostId;
  case 'lastWsdotSync':return lastWsdotSync; case 'lastWeatherSync':return lastWeatherSync; case 'lastAqiSync':return lastAqiSync; case 'lastLookoutSync':return lastLookoutSync; case 'lastCalSync':return lastCalSync; case 'lastNwsSync':return lastNwsSync; case 'lastCoverageCheck':return lastCoverageCheck; } }
function _cfgSet(n,v){ switch(n){ case 'nextUserId':nextUserId=Math.max(nextUserId||0,v);break; case 'nextShiftId':nextShiftId=Math.max(nextShiftId||0,v);break; case 'nextEventId':nextEventId=Math.max(nextEventId||0,v);break; case 'nextFleetUnitId':nextFleetUnitId=Math.max(nextFleetUnitId||0,v);break; case 'nextMessageId':nextMessageId=Math.max(nextMessageId||0,v);break; case 'nextNotificationId':nextNotificationId=Math.max(nextNotificationId||0,v);break; case 'nextProfilePostId':nextProfilePostId=Math.max(nextProfilePostId||0,v);break;
  case 'lastWsdotSync':lastWsdotSync=v;break; case 'lastWeatherSync':lastWeatherSync=v;break; case 'lastAqiSync':lastAqiSync=v;break; case 'lastLookoutSync':lastLookoutSync=v;break; case 'lastCalSync':lastCalSync=v;break; case 'lastNwsSync':lastNwsSync=v;break; case 'lastCoverageCheck':lastCoverageCheck=v;break; } }
async function loadConfigsFromTable(){ if(!pgPool) return; try{
  const cv=await pgPool.query('SELECT * FROM agency_coverage_config');
  cv.rows.forEach(r=>{ const c={minAmbulances:r.min_ambulances,minWheelchairs:r.min_wheelchairs,minPerAmbulance:r.min_per_ambulance,minPerWheelchair:r.min_per_wheelchair}; coverageConfigsByAgency[r.agency_id]=c; if(r.agency_id===DEFAULT_AGENCY_ID) COVERAGE_CONFIG={...COVERAGE_CONFIG,...c}; });
  const ht=await pgPool.query('SELECT * FROM agency_holiday_themes');
  ht.rows.forEach(r=>{ const t={}; _HT_KEYS.forEach(k=>t[k]=r[k]!==false); holidayThemesByAgency[r.agency_id]=t; if(r.agency_id===DEFAULT_AGENCY_ID) holidayThemes={...holidayThemes,...t}; });
  const sm=await pgPool.query('SELECT * FROM agency_safety_messages');
  sm.rows.forEach(r=>{ const m={text:r.text||'',level:r.level||'INFO',updatedBy:r.updated_by||'',updatedAt:r.updated_at?new Date(r.updated_at).toISOString():'',agencyId:r.agency_id}; safetyMessagesByAgency[r.agency_id]=m; if(r.agency_id===DEFAULT_AGENCY_ID) safetyMessage=m; });
  const mc=await pgPool.query('SELECT * FROM agency_message_config');
  mc.rows.forEach(r=>{ const c={retentionDays:r.retention_days||0}; messageConfigByAgency[r.agency_id]=c; if(r.agency_id===DEFAULT_AGENCY_ID) MESSAGE_CONFIG=c; });
  const us=await pgPool.query('SELECT * FROM unit_statuses');
  if(us.rows.length){ unitStatuses={}; us.rows.forEach(r=>{ unitStatuses[r.unit_name]={status:r.status,note:r.note||'',updatedBy:r.updated_by||'',updatedAt:r.updated_at?new Date(r.updated_at).toISOString():'',agencyId:r.agency_id}; }); }
  const ct=await pgPool.query('SELECT * FROM app_counters');
  ct.rows.forEach(r=>{ if(_CFG_COUNTERS.includes(r.name)) _cfgSet(r.name,Number(r.value)); });
  const ss=await pgPool.query('SELECT * FROM sync_state');
  ss.rows.forEach(r=>{ if(_CFG_SYNCS.includes(r.name) && r.last_run) _cfgSet(r.name,new Date(r.last_run).toISOString()); });
  console.log('[configs] loaded from tables');
}catch(e){ console.error('[configs] load failed', e.message); } }
async function syncConfigsToTable(){ if(!pgPool) return; try{
  for(const [aid,c] of Object.entries(coverageConfigsByAgency||{})){ if(!c) continue; await pgPool.query('INSERT INTO agency_coverage_config (agency_id,min_ambulances,min_wheelchairs,min_per_ambulance,min_per_wheelchair) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (agency_id) DO UPDATE SET min_ambulances=EXCLUDED.min_ambulances,min_wheelchairs=EXCLUDED.min_wheelchairs,min_per_ambulance=EXCLUDED.min_per_ambulance,min_per_wheelchair=EXCLUDED.min_per_wheelchair',[aid,c.minAmbulances,c.minWheelchairs,c.minPerAmbulance,c.minPerWheelchair]); }
  for(const [aid,t] of Object.entries(holidayThemesByAgency||{})){ if(!t) continue; await pgPool.query('INSERT INTO agency_holiday_themes (agency_id,'+_HT_KEYS.join(',')+') VALUES ($1,'+_HT_KEYS.map((_,i)=>'$'+(i+2)).join(',')+') ON CONFLICT (agency_id) DO UPDATE SET '+_HT_KEYS.map(k=>k+'=EXCLUDED.'+k).join(','),[aid,..._HT_KEYS.map(k=>t[k]!==false)]); }
  for(const [aid,m] of Object.entries(safetyMessagesByAgency||{})){ if(!m) continue; await pgPool.query('INSERT INTO agency_safety_messages (agency_id,text,level,updated_by,updated_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (agency_id) DO UPDATE SET text=EXCLUDED.text,level=EXCLUDED.level,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at',[aid,m.text||'',m.level||'INFO',m.updatedBy||'',_tsOrNull(m.updatedAt)]); }
  for(const [aid,c] of Object.entries(messageConfigByAgency||{})){ if(!c) continue; await pgPool.query('INSERT INTO agency_message_config (agency_id,retention_days) VALUES ($1,$2) ON CONFLICT (agency_id) DO UPDATE SET retention_days=EXCLUDED.retention_days',[aid,Number(c.retentionDays)||0]); }
  const cl=await pgPool.connect(); try{ await cl.query('BEGIN'); await cl.query('DELETE FROM unit_statuses');
    for(const [name,v] of Object.entries(unitStatuses||{})){ if(!v) continue; await cl.query('INSERT INTO unit_statuses (agency_id,unit_name,status,note,updated_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6)',[v.agencyId||DEFAULT_AGENCY_ID,name,v.status||'AVAILABLE',v.note||'',v.updatedBy||'',_tsOrNull(v.updatedAt)]); }
    await cl.query('COMMIT'); }catch(e){ await cl.query('ROLLBACK'); throw e; } finally{ cl.release(); }
  { const _cr=_CFG_COUNTERS.map(n=>({name:n,value:Number(_cfgGet(n))})).filter(r=>Number.isFinite(r.value)); if(_cr.length) await pgPool.query('INSERT INTO app_counters (name,value) SELECT x.name,x.value FROM jsonb_to_recordset($1::jsonb) AS x(name text, value bigint) ON CONFLICT (name) DO UPDATE SET value=GREATEST(app_counters.value,EXCLUDED.value)',[JSON.stringify(_cr)]); }
  { const _sr=_CFG_SYNCS.map(n=>({name:n,last_run:_tsOrNull(_cfgGet(n))})).filter(r=>r.last_run); if(_sr.length) await pgPool.query('INSERT INTO sync_state (name,last_run) SELECT x.name,x.last_run FROM jsonb_to_recordset($1::jsonb) AS x(name text, last_run timestamptz) ON CONFLICT (name) DO UPDATE SET last_run=EXCLUDED.last_run',[JSON.stringify(_sr)]); }
}catch(e){ console.error('[configs] sync failed', e.message); } }

async function loadSeenGapsFromTable(){ if(!pgPool) return; try{
  await pgPool.query("DELETE FROM seen_coverage_gaps WHERE seen_at < NOW() - INTERVAL '7 days'");
  const r=await pgPool.query('SELECT gap_key FROM seen_coverage_gaps');
  if(r.rows.length){ seenCoverageGaps={}; r.rows.forEach(x=>{ seenCoverageGaps[x.gap_key]=true; }); }
  console.log('[coverage gaps] loaded', r.rows.length, 'from table');
}catch(e){ console.error('[coverage gaps] load failed', e.message); } }
async function syncSeenGapsToTable(){ if(!pgPool) return; try{
  const keys=Object.keys(seenCoverageGaps||{}).filter(k=>seenCoverageGaps[k]);
  if(keys.length) await pgPool.query('DELETE FROM seen_coverage_gaps WHERE gap_key <> ALL($1::text[])',[keys]);
  else await pgPool.query('DELETE FROM seen_coverage_gaps');
  for(const k of keys) await pgPool.query('INSERT INTO seen_coverage_gaps (gap_key) VALUES ($1) ON CONFLICT (gap_key) DO NOTHING',[k]);
}catch(e){ console.error('[coverage gaps] sync failed', e.message); } }

async function loadFtoFromTable(){ if(!pgPool) return; try{
  const rr=await pgPool.query('SELECT * FROM fto_records ORDER BY updated_at NULLS LAST, id');
  const _fr=await pgPool.query('SELECT * FROM fto_ratings'); const _fmap={}; _fr.rows.forEach(x=>{ (_fmap[x.record_id]=_fmap[x.record_id]||{})[x.phase+'-'+x.grp+'-'+x.item]={status:x.status,note:x.note||'',date:x.rated_at||''}; });
  if(rr.rows.length){ ftoRecords=rr.rows.map(r=>{ const o={id:r.id,type:r.type||'emt',trainee:r.trainee,fto:r.fto||'',date:r.date||'',data:_fmap[r.id]||{},notes:r.notes||'',updatedBy:r.updated_by||'',updatedAt:r.updated_at?new Date(r.updated_at).toISOString():'',agencyId:r.agency_id}; if(r.trainee_id!=null) o.traineeId=r.trainee_id; return o; }); }
  console.log('[fto] loaded', ftoRecords.length, 'records from tables');
}catch(e){ console.error('[fto] load failed', e.message); } }
const FTO_STATUSES=['Not Started','Observed','Assist','Independent','Competent','Remediation','N/A'];
function ftoCleanData(d){ const out={}; if(!d||typeof d!=='object') return out; for(const k of Object.keys(d).slice(0,600)){ if(!/^\d{1,2}-\d{1,2}-\d{1,2}$/.test(k)) continue; const v=d[k]||{}; const st=FTO_STATUSES.includes(v.status)?v.status:'Not Started'; const note=String(v.note||'').slice(0,300); if(st==='Not Started'&&!note) continue; out[k]={status:st,note:note,date:String(v.date||'').slice(0,40)}; } return out; }
async function syncFtoToTable(){ if(!pgPool) return; try{
  const ids=ftoRecords.map(r=>String(r.id));
  if(ids.length) await pgPool.query('DELETE FROM fto_records WHERE id <> ALL($1::text[])',[ids]); else await pgPool.query('DELETE FROM fto_records');
  for(const r of ftoRecords){ await pgPool.query('INSERT INTO fto_records (id,agency_id,type,trainee,trainee_id,fto,date,notes,updated_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,type=EXCLUDED.type,trainee=EXCLUDED.trainee,trainee_id=EXCLUDED.trainee_id,fto=EXCLUDED.fto,date=EXCLUDED.date,notes=EXCLUDED.notes,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at',
    [String(r.id),r.agencyId||DEFAULT_AGENCY_ID,r.type||'emt',r.trainee||'',(r.traineeId!=null&&r.traineeId!=='')?Number(r.traineeId):null,r.fto||'',r.date||'',r.notes||'',r.updatedBy||'',_tsOrNull(r.updatedAt)]);
    const _rk=Object.keys(r.data||{}).filter(k=>/^\d+-\d+-\d+$/.test(k)); await pgPool.query('DELETE FROM fto_ratings WHERE record_id=$1',[String(r.id)]);
    if(_rk.length) await pgPool.query('INSERT INTO fto_ratings (record_id,phase,grp,item,status,note,rated_at) SELECT $1,p,g,i,s,n,d FROM unnest($2::int[],$3::int[],$4::int[],$5::text[],$6::text[],$7::text[]) AS t(p,g,i,s,n,d)',[String(r.id),_rk.map(k=>+k.split('-')[0]),_rk.map(k=>+k.split('-')[1]),_rk.map(k=>+k.split('-')[2]),_rk.map(k=>String(r.data[k].status||'Not Started')),_rk.map(k=>String(r.data[k].note||'')),_rk.map(k=>String(r.data[k].date||''))]); }
}catch(e){ console.error('[fto] sync failed', e.message); } }

let _msgSig='', _postSig='';
async function loadMessagingFromTable(){ if(!pgPool) return; try{
  const mr=await pgPool.query('SELECT * FROM messages ORDER BY id');
  const rx=await pgPool.query('SELECT * FROM message_reactions');
  if(mr.rows.length){ const rmap={};
    rx.rows.forEach(r=>{ if(!rmap[r.message_id]) rmap[r.message_id]={}; if(!rmap[r.message_id][r.emoji]) rmap[r.message_id][r.emoji]=[]; rmap[r.message_id][r.emoji].push(r.username); });
    MESSAGES=mr.rows.map(r=>{ const m={id:r.id,from:r.from_user,to:r.to_user,text:r.body||'',createdAt:new Date(r.created_at).toISOString(),read:!!r.is_read,agencyId:r.agency_id,deletedFor:r.deleted_for||[],reactions:rmap[r.id]||{},replyTo:(r.reply_to_id!=null)?{id:r.reply_to_id,from:r.reply_to_from||'',text:r.reply_to_text||''}:null,forwarded:!!r.forwarded}; if(r.deleted){ m.deleted=true; m.deletedAt=r.deleted_at?new Date(r.deleted_at).toISOString():null; } return m; });
    nextMessageId=Math.max(nextMessageId||1, MESSAGES.reduce((a,m)=>Math.max(a,m.id||0),0)+1); }
  const pr=await pgPool.query('SELECT * FROM profile_posts ORDER BY id');
  const lr=await pgPool.query('SELECT * FROM profile_post_likes');
  if(pr.rows.length){ const lmap={}; lr.rows.forEach(r=>{ if(!lmap[r.post_id]) lmap[r.post_id]=[]; lmap[r.post_id].push(r.user_id); });
    profilePosts=pr.rows.map(r=>({id:r.id,profileUserId:r.profile_user_id,authorId:r.author_id,authorName:r.author_name||'',authorUsername:r.author_username||'',authorAvatar:r.author_avatar||'',text:r.body||'',likes:lmap[r.id]||[],createdAt:Number(r.created_at)}));
    nextProfilePostId=Math.max(nextProfilePostId||1, profilePosts.reduce((a,x)=>Math.max(a,x.id||0),0)+1); }
  console.log('[messaging] loaded', MESSAGES.length, 'messages,', profilePosts.length, 'posts from tables');
}catch(e){ console.error('[messaging] load failed', e.message); } }
async function syncMessagingToTable(){ if(!pgPool) return; try{
  const mrows=MESSAGES.map(m=>({id:m.id,agency_id:m.agencyId||DEFAULT_AGENCY_ID,from_user:m.from,to_user:m.to,body:m.text||'',created_at:_tsOrNull(m.createdAt),is_read:!!m.read,deleted:!!m.deleted,deleted_at:_tsOrNull(m.deletedAt),reply_to_id:m.replyTo?m.replyTo.id:null,reply_to_from:m.replyTo?m.replyTo.from:null,reply_to_text:m.replyTo?m.replyTo.text:null,forwarded:!!m.forwarded,deleted_for:Array.isArray(m.deletedFor)?m.deletedFor:[]}));
  const rrows=[]; MESSAGES.forEach(m=>{ Object.entries(m.reactions||{}).forEach(([emoji,users])=>{ (users||[]).forEach(u=>rrows.push({message_id:m.id,username:u,emoji:emoji})); }); });
  const msig=JSON.stringify([mrows,rrows]);
  if(msig!==_msgSig){ const cl=await pgPool.connect(); try{ await cl.query('BEGIN');
    const ids=mrows.map(r=>r.id);
    if(ids.length) await cl.query('DELETE FROM messages WHERE id <> ALL($1::int[])',[ids]); else await cl.query('DELETE FROM messages');
    if(mrows.length) await cl.query(`INSERT INTO messages (id,agency_id,from_user,to_user,body,created_at,is_read,deleted,deleted_at,reply_to_id,reply_to_from,reply_to_text,forwarded,deleted_for)
      SELECT x.id, COALESCE(x.agency_id,'${DEFAULT_AGENCY_ID}'), x.from_user, x.to_user, COALESCE(x.body,''), COALESCE(x.created_at,NOW()), COALESCE(x.is_read,false), COALESCE(x.deleted,false), x.deleted_at, x.reply_to_id, x.reply_to_from, x.reply_to_text, COALESCE(x.forwarded,false), ARRAY(SELECT jsonb_array_elements_text(COALESCE(x.deleted_for,'[]'::jsonb)))
      FROM jsonb_to_recordset($1::jsonb) AS x(id int, agency_id text, from_user text, to_user text, body text, created_at timestamptz, is_read boolean, deleted boolean, deleted_at timestamptz, reply_to_id int, reply_to_from text, reply_to_text text, forwarded boolean, deleted_for jsonb)
      ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,from_user=EXCLUDED.from_user,to_user=EXCLUDED.to_user,body=EXCLUDED.body,created_at=EXCLUDED.created_at,is_read=EXCLUDED.is_read,deleted=EXCLUDED.deleted,deleted_at=EXCLUDED.deleted_at,reply_to_id=EXCLUDED.reply_to_id,reply_to_from=EXCLUDED.reply_to_from,reply_to_text=EXCLUDED.reply_to_text,forwarded=EXCLUDED.forwarded,deleted_for=EXCLUDED.deleted_for`,[JSON.stringify(mrows)]);
    await cl.query('DELETE FROM message_reactions');
    if(rrows.length) await cl.query(`INSERT INTO message_reactions (message_id,username,emoji) SELECT x.message_id,x.username,x.emoji FROM jsonb_to_recordset($1::jsonb) AS x(message_id int, username text, emoji text) ON CONFLICT DO NOTHING`,[JSON.stringify(rrows)]);
    await cl.query('COMMIT'); _msgSig=msig; }catch(e){ await cl.query('ROLLBACK'); throw e; } finally{ cl.release(); } }
  const prows=profilePosts.map(x=>({id:x.id,profile_user_id:x.profileUserId,author_id:x.authorId==null?null:x.authorId,author_name:x.authorName||'',author_username:x.authorUsername||'',author_avatar:x.authorAvatar||'',body:x.text||'',created_at:Number(x.createdAt)||Date.now()}));
  const lrows=[]; profilePosts.forEach(x=>{ (Array.isArray(x.likes)?x.likes:[]).forEach(u=>lrows.push({post_id:x.id,user_id:u})); });
  const psig=JSON.stringify([prows,lrows]);
  if(psig!==_postSig){ const cl=await pgPool.connect(); try{ await cl.query('BEGIN');
    const ids=prows.map(r=>r.id);
    if(ids.length) await cl.query('DELETE FROM profile_posts WHERE id <> ALL($1::int[])',[ids]); else await cl.query('DELETE FROM profile_posts');
    if(prows.length) await cl.query(`INSERT INTO profile_posts (id,profile_user_id,author_id,author_name,author_username,author_avatar,body,created_at)
      SELECT x.id,x.profile_user_id,x.author_id,x.author_name,x.author_username,x.author_avatar,x.body,x.created_at
      FROM jsonb_to_recordset($1::jsonb) AS x(id int, profile_user_id int, author_id int, author_name text, author_username text, author_avatar text, body text, created_at bigint)
      ON CONFLICT (id) DO UPDATE SET profile_user_id=EXCLUDED.profile_user_id,author_id=EXCLUDED.author_id,author_name=EXCLUDED.author_name,author_username=EXCLUDED.author_username,author_avatar=EXCLUDED.author_avatar,body=EXCLUDED.body,created_at=EXCLUDED.created_at`,[JSON.stringify(prows)]);
    await cl.query('DELETE FROM profile_post_likes');
    if(lrows.length) await cl.query(`INSERT INTO profile_post_likes (post_id,user_id) SELECT x.post_id,x.user_id FROM jsonb_to_recordset($1::jsonb) AS x(post_id int, user_id int) ON CONFLICT DO NOTHING`,[JSON.stringify(lrows)]);
    await cl.query('COMMIT'); _postSig=psig; }catch(e){ await cl.query('ROLLBACK'); throw e; } finally{ cl.release(); } }
}catch(e){ console.error('[messaging] sync failed', e.message); } }
async function initDB(){
  if(!pgPool) return;
  try{
    await (async()=>{
      await pgPool.query(`CREATE TABLE IF NOT EXISTS emsboard_app_data (id INT PRIMARY KEY, data JSONB)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS access_requests (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS public.shift_requests (id serial PRIMARY KEY, agency_id text NOT NULL, type text NOT NULL, status text NOT NULL DEFAULT 'PENDING', requester_id integer NOT NULL, requester_name text DEFAULT '', peer_id integer, peer_name text DEFAULT '', shift_id integer, peer_shift_id integer, start_date text DEFAULT '', end_date text DEFAULT '', reason text DEFAULT '', peer_response text DEFAULT '', decided_by text DEFAULT '', decided_at timestamp with time zone, decision_note text DEFAULT '', created_at timestamp with time zone DEFAULT now())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS incidents (id SERIAL PRIMARY KEY, agency TEXT NOT NULL, title TEXT NOT NULL, date TEXT, time TEXT, location TEXT DEFAULT '', type TEXT DEFAULT 'Other', severity TEXT DEFAULT 'Low', people_involved TEXT DEFAULT '', description TEXT DEFAULT '', actions_taken TEXT DEFAULT '', reporter TEXT, reporter_id TEXT, reporter_name TEXT, status TEXT DEFAULT 'New', admin_notes TEXT DEFAULT '', assigned_to TEXT DEFAULT '', assigned_name TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ, resolved_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS incidents_agency_idx ON incidents (agency, created_at DESC)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS agencies (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`ALTER TABLE agencies ADD COLUMN IF NOT EXISTS parent_id TEXT`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS parent_companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, logo TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS parent_admins (user_id INT PRIMARY KEY, parent_id TEXT NOT NULL)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS user_agencies (user_id INT NOT NULL, agency_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, agency_id))`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_user_agencies_agency ON user_agencies (agency_id)`);
try{ if(typeof __loadParentData==='function') await __loadParentData(); }catch(e){}
await pgPool.query(`CREATE TABLE IF NOT EXISTS fleet_check_items (id SERIAL PRIMARY KEY, agency TEXT NOT NULL, section TEXT NOT NULL CHECK (section IN ('VEHICLE','EQUIPMENT','SUPPLY')), name TEXT NOT NULL, sort INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true)`);
await pgPool.query(`ALTER TABLE fleet_check_items ADD COLUMN IF NOT EXISTS unit_type TEXT NOT NULL DEFAULT ''`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_fleet_check_items_scope ON fleet_check_items (agency, unit_type)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS fleet_checks (id SERIAL PRIMARY KEY, agency TEXT NOT NULL, unit TEXT NOT NULL, check_date DATE NOT NULL, checked_by_id INT, checked_by TEXT NOT NULL DEFAULT '', odometer INT, fuel INT, notes TEXT NOT NULL DEFAULT '', problems INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_fleet_checks_unit ON fleet_checks (agency, unit, check_date)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS fleet_check_results (id SERIAL PRIMARY KEY, check_id INT NOT NULL REFERENCES fleet_checks(id) ON DELETE CASCADE, section TEXT NOT NULL, item TEXT NOT NULL, status TEXT NOT NULL)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS user_mfa (user_id INT PRIMARY KEY, method TEXT, secret_enc TEXT, confirmed BOOLEAN NOT NULL DEFAULT false, pending_method TEXT, pending_secret_enc TEXT, last_step BIGINT NOT NULL DEFAULT 0, failed_count INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now(), confirmed_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS mfa_recovery_codes (id SERIAL PRIMARY KEY, user_id INT NOT NULL, code_hash TEXT NOT NULL, used_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_mfa_recovery_user ON mfa_recovery_codes (user_id)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS mfa_email_codes (id SERIAL PRIMARY KEY, user_id INT NOT NULL, code_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, attempts INT NOT NULL DEFAULT 0, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS mfa_trusted_devices (id SERIAL PRIMARY KEY, user_id INT NOT NULL, token_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, last_used_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS security_settings (id INT PRIMARY KEY CHECK (id=1), trust_days INT NOT NULL DEFAULT 30, max_attempts INT NOT NULL DEFAULT 5, lockout_minutes INT NOT NULL DEFAULT 10, email_code_minutes INT NOT NULL DEFAULT 10, recovery_code_count INT NOT NULL DEFAULT 10, issuer TEXT NOT NULL DEFAULT 'EMSBoard', required BOOLEAN NOT NULL DEFAULT true)`);
await pgPool.query(`ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS required BOOLEAN NOT NULL DEFAULT true`);
await pgPool.query(`INSERT INTO security_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
await pgPool.query(`ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS reset_enabled BOOLEAN NOT NULL DEFAULT true`);
await pgPool.query(`ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS reset_minutes INT NOT NULL DEFAULT 15`);
await pgPool.query(`ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS reset_per_account_hour INT NOT NULL DEFAULT 3`);
await pgPool.query(`ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS reset_per_ip_hour INT NOT NULL DEFAULT 10`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS password_resets (id SERIAL PRIMARY KEY, user_id INT, ip TEXT NOT NULL DEFAULT '', code_hash TEXT NOT NULL DEFAULT '', attempts INT NOT NULL DEFAULT 0, sent BOOLEAN NOT NULL DEFAULT false, used_at TIMESTAMPTZ, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id, created_at)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_password_resets_ip ON password_resets (ip, created_at)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, agency TEXT DEFAULT '', title TEXT DEFAULT '', date TEXT DEFAULT '', time TEXT DEFAULT '09:00', type TEXT DEFAULT 'GENERAL', notes TEXT DEFAULT '', source TEXT DEFAULT 'local', created_by TEXT DEFAULT '', updated_by TEXT DEFAULT '', updated_at TEXT DEFAULT '', agency_id TEXT DEFAULT '')`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS shifts (id SERIAL PRIMARY KEY, agency TEXT, unit TEXT NOT NULL, time TEXT, type TEXT, date TEXT, crew TEXT, user_id INTEGER, user_name TEXT, user_role TEXT, home_base TEXT, avatar_color TEXT, crew_role TEXT, is_guest BOOLEAN DEFAULT false, guest_name TEXT, shift_group TEXT, crew_team TEXT, location TEXT, room TEXT, status TEXT, instructor TEXT, attendees TEXT, priority TEXT, assigned_to TEXT, notes TEXT, description TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query('ALTER TABLE shifts ADD COLUMN IF NOT EXISTS draft BOOLEAN NOT NULL DEFAULT false');
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_shifts_agency ON shifts (agency)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts (date)`);
      const r=await pgPool.query(`SELECT data FROM emsboard_app_data WHERE id=1`);
      if(r.rows.length>0 && r.rows[0].data){
        const s=r.rows[0].data;
        if(s.users && s.users.length>=USERS.length){
          USERS=s.users; USERS.forEach(u=>{ if(!u.agencyId) u.agencyId=DEFAULT_AGENCY_ID; }); [events, shifts, incidents, fleetUnits, MESSAGES].forEach(arr=>{ (arr||[]).forEach(x=>{ if(!x.agencyId) x.agencyId=DEFAULT_AGENCY_ID; }); }); passes=s.passes||passes; if(s.messageConfigByAgency)messageConfigByAgency=s.messageConfigByAgency; if(s.coverageConfigsByAgency)coverageConfigsByAgency=s.coverageConfigsByAgency; if(s.holidayThemes) holidayThemes={...DEFAULTS.holidayThemes, ...s.holidayThemes}; if(s.holidayThemesByAgency) holidayThemesByAgency=s.holidayThemesByAgency; if(!holidayThemesByAgency[DEFAULT_AGENCY_ID]) holidayThemesByAgency[DEFAULT_AGENCY_ID]={...holidayThemes}; weather=s.weather||weather; shifts=s.shifts||shifts; unitStatuses=s.unitStatuses||{}; fleetUnits=s.fleetUnits||[]; nextFleetUnitId=s.nextFleetUnitId||(fleetUnits.reduce((m,u)=>Math.max(m,u.id||0),0)+1); safetyMessage=s.safetyMessage||safetyMessage; safetyMessagesByAgency=s.safetyMessagesByAgency||{}; trainingLinksByAgency=s.trainingLinksByAgency||{}; roadSiteByAgency=s.roadSiteByAgency||{}; roadApiByAgency=s.roadApiByAgency||{}; weatherCfgByAgency=s.weatherCfgByAgency||{}; locationCfgByAgency=s.locationCfgByAgency||{}; if(!safetyMessagesByAgency[DEFAULT_AGENCY_ID] && safetyMessage) safetyMessagesByAgency[DEFAULT_AGENCY_ID]=safetyMessage; events=s.events||events;
    if(Array.isArray(s.notifications)) notifications=s.notifications; if(s.userNotificationPrefs) userNotificationPrefs=s.userNotificationPrefs; if(s.notificationRead) notificationRead=s.notificationRead; if(s.notificationDeleted) notificationDeleted=s.notificationDeleted; if(s.nextNotificationId) nextNotificationId=s.nextNotificationId; if(Array.isArray(s.weatherAlerts)) weatherAlerts=s.weatherAlerts; if(s.seenWeatherAlertIds && typeof s.seenWeatherAlertIds==='object' && !Array.isArray(s.seenWeatherAlertIds)) seenWeatherAlertIds=s.seenWeatherAlertIds; if(s.lastNwsSync) lastNwsSync=s.lastNwsSync; if(s.seenCoverageGaps && typeof s.seenCoverageGaps==='object') seenCoverageGaps=s.seenCoverageGaps; if(s.lastCoverageCheck) lastCoverageCheck=s.lastCoverageCheck; if(s.coverageConfig) COVERAGE_CONFIG={...COVERAGE_CONFIG, ...s.coverageConfig}; if(s.coverageConfigs && typeof s.coverageConfigs==='object') coverageConfigsByAgency=s.coverageConfigs; if(Array.isArray(s.messages)) MESSAGES=s.messages; if(Array.isArray(s.profilePosts)) profilePosts=s.profilePosts; if(s.nextProfilePostId) nextProfilePostId=s.nextProfilePostId; if(s.nextMessageId) nextMessageId=s.nextMessageId; if(s.messageConfig) MESSAGE_CONFIG={...MESSAGE_CONFIG, ...s.messageConfig}; 
[shifts, events, incidents, fleetUnits, MESSAGES, notifications].forEach(arr=>{ (arr||[]).forEach(x=>{ if(x && !x.agencyId) x.agencyId=DEFAULT_AGENCY_ID; }); }); Object.keys(unitStatuses||{}).forEach(k=>{ if(unitStatuses[k] && !unitStatuses[k].agencyId) unitStatuses[k].agencyId=DEFAULT_AGENCY_ID; }); if(safetyMessage && !safetyMessage.agencyId) safetyMessage.agencyId=DEFAULT_AGENCY_ID;
          nextUserId=s.nextUserId||nextUserId; nextShiftId=s.nextShiftId||nextShiftId; nextEventId=s.nextEventId||nextEventId;
          if(s.lastWsdotSync) lastWsdotSync=s.lastWsdotSync;
          if(s.lastWeatherSync) lastWeatherSync=s.lastWeatherSync;
          if(s.lastAqiSync) lastAqiSync=s.lastAqiSync;
          if(s.lastLookoutSync) lastLookoutSync=s.lastLookoutSync;
          if(s.lastCalSync) lastCalSync=s.lastCalSync;
        }
      } else {
        await pgPool.query(`INSERT INTO emsboard_app_data (id,data) VALUES (1,$1) ON CONFLICT (id) DO NOTHING`,[JSON.stringify({users:USERS,passes,weather,shifts,safetyMessage,safetyMessagesByAgency,trainingLinksByAgency,roadSiteByAgency,roadApiByAgency,weatherCfgByAgency,locationCfgByAgency,events,unitStatuses,fleetUnits,nextFleetUnitId,holidayThemes,holidayThemesByAgency,messageConfigByAgency,coverageConfigsByAgency,nextUserId,nextShiftId,nextEventId,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,notifications,userNotificationPrefs,notificationRead,notificationDeleted,nextNotificationId,weatherAlerts,seenWeatherAlertIds,lastNwsSync,seenCoverageGaps,lastCoverageCheck,coverageConfig:COVERAGE_CONFIG,coverageConfigs:coverageConfigsByAgency})]);
      }
      await loadUsersFromTable(); await loadFleetPassesFromTable(); await loadNotificationsFromTable(); await loadConfigsFromTable(); await loadSeenGapsFromTable(); await loadFtoFromTable(); await loadMessagingFromTable(); dbReady=true;
    })(); }catch(e){ console.error('[initDB] failed, retrying in 10s:',e.message); setTimeout(initDB,10000); }
}


// --- Notifications Phase 1 ---
let notifications = [];
let userNotificationPrefs = {};
let notificationRead = {};
let notificationDeleted = {}; // {userId: {notifId: true}} - per-user delete // {userId: {notifId: true}}
let nextNotificationId = 1;
// --- Coverage + NWS Config - CHANGE THESE ANYTIME ---
let MESSAGES=[];
let profilePosts=[]; let nextProfilePostId=1; let nextMessageId=1; let MESSAGE_CONFIG={retentionDays:0};
let COVERAGE_CONFIG = { minAmbulances: 9, minWheelchairs: 4, minPerAmbulance: 2, minPerWheelchair: 1 };
let weatherAlerts = []; let weatherByAgency={}; let weatherAlertsByAgency={}; // active NWS alerts from api.weather.gov
let seenWeatherAlertIds = {}; // id -> true, prevents re-notify
let lastNwsSync = null;
let seenCoverageGaps = {};
let lastCoverageCheck = null;
const NOTIF_TYPES = ['fleet_issue','shift_posted','shift_changed','shift_deleted','coverage_gap','safety_message','event_new','event_changed','event_deleted','timeoff_request','weather_alert','user_added','role_changed','incident_new','access_request','message_new','shift_open'];
function defaultNotifPrefs(){ const o={}; NOTIF_TYPES.forEach(t=>o[t]=true); o.emailEnabled=true; o.emailTypes={}; NOTIF_TYPES.forEach(t=>o.emailTypes[t]=(t!=='message_new')); return o; }
function getUserNotifPrefs(uid){ if(!userNotificationPrefs[uid]) userNotificationPrefs[uid]=defaultNotifPrefs(); const pr=userNotificationPrefs[uid]; NOTIF_TYPES.forEach(t=>{ if(pr[t]===undefined) pr[t]=true; }); if(!pr.emailTypes) pr.emailTypes={}; NOTIF_TYPES.forEach(t=>{ if(pr.emailTypes[t]===undefined) pr.emailTypes[t]=(t!=='message_new'); }); const _u=USERS.find(x=>x.id===uid); if(!_u||!_u.email){ pr.emailEnabled=false; NOTIF_TYPES.forEach(t=>pr.emailTypes[t]=false); } return pr; }
function createNotificationOrig(type, title, body, opts={}){
  try{
    if(!NOTIF_TYPES.includes(type)) return null;
    const n={id:nextNotificationId++, type, title:String(title||'').slice(0,200), body:String(body||'').slice(0,500), target:opts.target||'all', targetUserId:opts.targetUserId||null, relatedId:opts.relatedId||null, agencyId:opts.agencyId||null, createdAt:new Date().toISOString()};
    notifications.unshift(n);
    notifications = notifications.slice(0,500); // keep last 500
    return n;
  }catch(e){ console.log('createNotification failed', e); return null; }
}
function visibleNotificationsFor(user){
  try{
    const prefs=getUserNotifPrefs(user.id);
    const readMap=notificationRead[user.id]||{}; const delMap=notificationDeleted[user.id]||{};
    return notifications.filter(n=>{ if(delMap[n.id]) return false; if(n.agencyId && n.agencyId!==(user.agencyId||DEFAULT_AGENCY_ID) && n.targetUserId!==user.id) return false;
      if(!prefs[n.type]) return false; // user toggled this type off
      if(n.target==='admins' && !['admin','agency_admin'].includes(user.role)) return false;
  if(n.target==='coverage' && !(['admin','agency_admin','dispatcher','supervisor'].includes(user.role)||user.isFto===true)) return false;
      if(n.type==='message_new' && n.targetUserId!==user.id) return false; if(n.target==='user' && n.targetUserId!==user.id && user.role!=='admin') return false;
      return true;
    }).map(n=>({...n, read:!!readMap[n.id]}));
  }catch(e){ return []; }
}
// SMTP2GO - real send via nodemailer
const nodemailer = require('nodemailer');
const SMTP_CONFIG={host:'mail.smtp2go.com',port:587,user:'',pass:'',from:''}; // loaded from app_settings.smtp_config
let _mailer=null;
function getMailer(){ if(_mailer) return _mailer; _mailer=nodemailer.createTransport({host:SMTP_CONFIG.host,port:SMTP_CONFIG.port,secure:!!SMTP_CONFIG.secure,requireTLS:!SMTP_CONFIG.secure,auth:{user:SMTP_CONFIG.user,pass:SMTP_CONFIG.pass}}); return _mailer; }

// --- WRAPPER: in-app + email fan-out ---
function createNotification(type, title, body, opts={}){
  if(!opts.agencyId){ if(opts.targetUserId){ const _tu=USERS.find(x=>String(x.id)===String(opts.targetUserId)); if(_tu) opts.agencyId=_tu.agencyId||DEFAULT_AGENCY_ID; } else if(opts.relatedId){ for(const _arr of [shifts,events,incidents,fleetUnits,ftoRecords]){ const _hit=(_arr||[]).find(x=>String(x.id)===String(opts.relatedId)); if(_hit && _hit.agencyId){ opts.agencyId=_hit.agencyId; break; } } } } const notif = createNotificationOrig(type, title, body, opts);
  if(!notif) return notif;
  try{
    // Figure out who should get email, matching the in-app target logic
    let recipients = [];
    if(opts.targetUserId){
      const u = USERS.find(x=>String(x.id)===String(opts.targetUserId));
      if(u) recipients = [u];
    } else if(opts.target === 'admins'){
      recipients = USERS.filter(u=>['admin','agency_admin'].includes(u.role) && u.status!=='inactive' && (!notif.agencyId || (u.agencyId||DEFAULT_AGENCY_ID)===notif.agencyId));
    } else if(opts.target === 'coverage'){
      recipients = USERS.filter(u=>['admin','agency_admin','dispatcher','supervisor'].includes(u.role) && u.status!=='inactive' && (!notif.agencyId || (u.agencyId||DEFAULT_AGENCY_ID)===notif.agencyId));
    } else {
      // 'all' or 'user' or default - all active users (sendEmailNotification checks their prefs)
      recipients = USERS.filter(u=>u.status!=='inactive'); if(notif && notif.agencyId) recipients = recipients.filter(u=>(u.agencyId||DEFAULT_AGENCY_ID)===notif.agencyId);
    }
    // SHIFT FIX: also email the assigned crew member, not just admins
    if(['shift_posted','shift_changed','shift_deleted'].includes(type) && opts.relatedId){
      const sh = (typeof shifts !== 'undefined' ? shifts : []).find(s=>String(s.id)===String(opts.relatedId));
      if(sh && sh.userId){
        const crewUser = USERS.find(u=>String(u.id)===String(sh.userId));
        if(crewUser && !recipients.find(r=>r.id===crewUser.id)) recipients.push(crewUser);
      }
    }
    // Fire-and-forget - don't block the API response
    for(const u of recipients){
      sendEmailNotification(u, {type, title, body, message: body}).catch(()=>{});
    }
  }catch(e){ console.error('createNotification email fan-out', e.message); }
  return notif;
}

function isRealEmail(e){ e=String(e||'').trim(); if(!e||e.length>100) return false; if(/^(not set|none|n\/a|na|unknown|tbd|no email|-+)$/i.test(e)) return false; return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;.]{2,}$/.test(e); }
async function sendEmailNotification(user, notif){ try{ 
  const _logSkip=(r)=>console.log(`[EMAIL-SKIP] user=${user.username||user.id} email=${user.email||'(none)'} type=${notif.type} reason=${r}`);
  if(!SMTP_CONFIG.host||!SMTP_CONFIG.user||!SMTP_CONFIG.pass){ _logSkip('smtp-not-configured'); return {skipped:true,reason:'smtp-not-configured'}; }
  if(!isRealEmail(user.email)){ var _er=user.email?'invalid-email':'no-email'; _logSkip(_er); return {skipped:true,reason:_er}; }
  const p=getUserNotifPrefs(user.id); if(!p.emailEnabled){ _logSkip('email-off'); return {skipped:true,reason:'email-off'}; }
  if(p.emailTypes && p.emailTypes[notif.type]===false){ _logSkip('email-type-off'); return {skipped:true,reason:'email-type-off'}; }
  if(!p[notif.type]){ _logSkip('type-off'); return {skipped:true,reason:'type-off'}; }
  console.log(`[EMAIL-SEND] user=${user.username||user.id} to=${user.email} type=${notif.type} title=${notif.title||''}`); const info=await getMailer().sendMail({from:SMTP_CONFIG.from,to:user.email,subject:notif.title||'EMSBoard Notification',text:notif.body||notif.message||'',html:'<p>'+(notif.body||notif.message||'').replace(/\n/g,'<br>')+'</p>'}); return {ok:true,messageId:info.messageId}; }catch(e){ console.error('SMTP2GO send fail',e.message); return {skipped:true,reason:'send-error:'+e.message}; } }


async function loadFleetPassesFromTable(){ if(!pgPool) return; try{
  const fr=await pgPool.query('SELECT * FROM fleet_units ORDER BY id');
  if(fr.rows.length){ fleetUnits=fr.rows.map(r=>({id:r.id,unitNumber:r.unit_number,type:r.type||'',year:r.year||'',make:r.make||'',model:r.model||'',vin:r.vin||'',plate:r.plate||'',station:r.station||'',odometer:Number(r.odometer)||0,fuel:Number(r.fuel)||0,lastService:r.last_service||'',nextServiceDate:r.next_service_date||'',nextServiceMiles:Number(r.next_service_miles)||0,maintenanceNotes:r.maintenance_notes||'',equipment:r.equipment||{},supplies:r.supplies||{},notes:r.notes||'',createdAt:r.created_at?new Date(r.created_at).toISOString():'',agencyId:r.agency_id||DEFAULT_AGENCY_ID}));
    nextFleetUnitId=Math.max(nextFleetUnitId, fleetUnits.reduce((m,u)=>Math.max(m,u.id||0),0)+1); }
  const pr=await pgPool.query('SELECT * FROM passes ORDER BY name');
  if(pr.rows.length){ passes=pr.rows.map(r=>({name:r.name,description:r.description||'',status:r.status||'',source:r.source||'',agencyId:r.agency_id||DEFAULT_AGENCY_ID})); }
  console.log('[fleet/passes] loaded', fleetUnits.length, passes.length, 'from tables');
}catch(e){ console.error('[fleet/passes] load failed', e.message); } }
async function syncFleetPassesToTable(){ if(!pgPool) return; try{
  if(fleetUnits.length) await pgPool.query('DELETE FROM fleet_units WHERE id <> ALL($1::int[])',[fleetUnits.map(u=>u.id)]);
  else await pgPool.query('DELETE FROM fleet_units');
  for(const u of fleetUnits){ await pgPool.query(`INSERT INTO fleet_units (id,agency_id,unit_number,type,year,make,model,vin,plate,station,odometer,fuel,last_service,next_service_date,next_service_miles,maintenance_notes,equipment,supplies,notes,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,NOW()) ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,unit_number=EXCLUDED.unit_number,type=EXCLUDED.type,year=EXCLUDED.year,make=EXCLUDED.make,model=EXCLUDED.model,vin=EXCLUDED.vin,plate=EXCLUDED.plate,station=EXCLUDED.station,odometer=EXCLUDED.odometer,fuel=EXCLUDED.fuel,last_service=EXCLUDED.last_service,next_service_date=EXCLUDED.next_service_date,next_service_miles=EXCLUDED.next_service_miles,maintenance_notes=EXCLUDED.maintenance_notes,equipment=EXCLUDED.equipment,supplies=EXCLUDED.supplies,notes=EXCLUDED.notes,updated_at=NOW()`,
    [u.id,u.agencyId||DEFAULT_AGENCY_ID,u.unitNumber,u.type||'',u.year||'',u.make||'',u.model||'',u.vin||'',u.plate||'',u.station||'',Number(u.odometer)||0,Number(u.fuel)||0,u.lastService||'',u.nextServiceDate||'',Number(u.nextServiceMiles)||0,u.maintenanceNotes||'',JSON.stringify(u.equipment||{}),JSON.stringify(u.supplies||{}),u.notes||'',u.createdAt||null]); }
  await pgPool.query('DELETE FROM passes');
  for(const x of passes){ await pgPool.query('INSERT INTO passes (agency_id,name,description,status,source,updated_at) VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT (agency_id,name) DO UPDATE SET description=EXCLUDED.description,status=EXCLUDED.status,source=EXCLUDED.source,updated_at=NOW()',[x.agencyId||DEFAULT_AGENCY_ID,x.name,x.description||'',x.status||'',x.source||'']); }
}catch(e){ console.error('[fleet/passes] sync failed', e.message); } }


async function loadNotificationsFromTable(){ if(!pgPool) return; try{
  const nr=await pgPool.query('SELECT * FROM notifications ORDER BY id DESC');
  if(nr.rows.length){ notifications=nr.rows.map(r=>({id:r.id,type:r.type,title:r.title||'',body:r.body||'',target:r.target||'all',targetUserId:r.target_user_id,relatedId:r.related_id,agencyId:r.agency_id,createdAt:r.created_at?new Date(r.created_at).toISOString():''}));
    nextNotificationId=Math.max(nextNotificationId, notifications.reduce((m,n)=>Math.max(m,n.id||0),0)+1); }
  const rr=await pgPool.query('SELECT * FROM notification_read');
  notificationRead={}; rr.rows.forEach(r=>{ if(!notificationRead[r.user_id]) notificationRead[r.user_id]={}; notificationRead[r.user_id][r.notification_id]=true; });
  const dr=await pgPool.query('SELECT * FROM notification_deleted');
  notificationDeleted={}; dr.rows.forEach(r=>{ if(!notificationDeleted[r.user_id]) notificationDeleted[r.user_id]={}; notificationDeleted[r.user_id][r.notification_id]=true; });
  const sr=await pgPool.query('SELECT * FROM user_notification_settings');
  if(sr.rows.length){ userNotificationPrefs={}; sr.rows.forEach(r=>{ userNotificationPrefs[r.user_id]={emailEnabled:r.email_enabled,emailTypes:{}}; });
    const tr=await pgPool.query('SELECT * FROM user_notification_type_prefs');
    tr.rows.forEach(r=>{ if(!userNotificationPrefs[r.user_id]) userNotificationPrefs[r.user_id]={emailEnabled:true,emailTypes:{}};
      userNotificationPrefs[r.user_id][r.notif_type]=r.enabled; userNotificationPrefs[r.user_id].emailTypes[r.notif_type]=r.email_enabled; }); }
  console.log('[notifications] loaded', notifications.length, 'prefs for', Object.keys(userNotificationPrefs).length, 'users from tables');
}catch(e){ console.error('[notifications] load failed', e.message); } }
async function syncNotificationsToTable(){ if(!pgPool) return; try{
  const _seen=new Set(); const nrows=[];
  for(const n of notifications){ const id=parseInt(n.id); if(!Number.isFinite(id)||_seen.has(id)) continue; _seen.add(id);
    nrows.push({id:id,agency_id:n.agencyId||null,type:n.type,title:n.title||'',body:n.body||'',target:n.target||'all',target_user_id:n.targetUserId||null,related_id:JSON.stringify(n.relatedId??null),created_at:n.createdAt||null}); }
  const pairs=function(obj){ const out=[]; for(const [uid,map] of Object.entries(obj||{})){ const u=parseInt(uid); if(!Number.isFinite(u)) continue; for(const nid of Object.keys(map||{})){ const k=parseInt(nid); if(map[nid]&&Number.isFinite(k)) out.push({user_id:u,notification_id:k}); } } return out; };
  const rrows=pairs(notificationRead), drows=pairs(notificationDeleted);
  const srows=[], trows=[];
  for(const [uid,pr] of Object.entries(userNotificationPrefs||{})){ if(!pr||typeof pr!=='object') continue; const u=parseInt(uid); if(!Number.isFinite(u)) continue;
    srows.push({user_id:u,email_enabled:pr.emailEnabled!==false});
    for(const t of NOTIF_TYPES){ if(typeof pr[t]!=='boolean' && !(pr.emailTypes&&typeof pr.emailTypes[t]==='boolean')) continue;
      trows.push({user_id:u,notif_type:t,enabled:pr[t]!==false,email_enabled:!(pr.emailTypes&&pr.emailTypes[t]===false)}); } }
  const cl=await pgPool.connect();
  try{ await cl.query('BEGIN');
    const ids=nrows.map(r=>r.id);
    if(ids.length) await cl.query('DELETE FROM notifications WHERE id <> ALL($1::int[])',[ids]); else await cl.query('DELETE FROM notifications');
    if(nrows.length) await cl.query(`INSERT INTO notifications (id,agency_id,type,title,body,target,target_user_id,related_id,created_at)
      SELECT x.id,x.agency_id,x.type,x.title,x.body,x.target,x.target_user_id,x.related_id::jsonb,x.created_at
      FROM jsonb_to_recordset($1::jsonb) AS x(id int, agency_id text, type text, title text, body text, target text, target_user_id int, related_id text, created_at timestamptz)
      ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,type=EXCLUDED.type,title=EXCLUDED.title,body=EXCLUDED.body,target=EXCLUDED.target,target_user_id=EXCLUDED.target_user_id,related_id=EXCLUDED.related_id,created_at=EXCLUDED.created_at`,[JSON.stringify(nrows)]);
    await cl.query('DELETE FROM notification_read');
    if(rrows.length) await cl.query('INSERT INTO notification_read (user_id,notification_id) SELECT x.user_id,x.notification_id FROM jsonb_to_recordset($1::jsonb) AS x(user_id int, notification_id int) ON CONFLICT DO NOTHING',[JSON.stringify(rrows)]);
    await cl.query('DELETE FROM notification_deleted');
    if(drows.length) await cl.query('INSERT INTO notification_deleted (user_id,notification_id) SELECT x.user_id,x.notification_id FROM jsonb_to_recordset($1::jsonb) AS x(user_id int, notification_id int) ON CONFLICT DO NOTHING',[JSON.stringify(drows)]);
    await cl.query('DELETE FROM user_notification_type_prefs'); await cl.query('DELETE FROM user_notification_settings');
    if(srows.length) await cl.query('INSERT INTO user_notification_settings (user_id,email_enabled) SELECT x.user_id,x.email_enabled FROM jsonb_to_recordset($1::jsonb) AS x(user_id int, email_enabled boolean) ON CONFLICT DO NOTHING',[JSON.stringify(srows)]);
    if(trows.length) await cl.query('INSERT INTO user_notification_type_prefs (user_id,notif_type,enabled,email_enabled) SELECT x.user_id,x.notif_type,x.enabled,x.email_enabled FROM jsonb_to_recordset($1::jsonb) AS x(user_id int, notif_type text, enabled boolean, email_enabled boolean) ON CONFLICT DO NOTHING',[JSON.stringify(trows)]);
    await cl.query('COMMIT');
  }catch(e){ try{ await cl.query('ROLLBACK'); }catch(_){} throw e; } finally{ cl.release(); }
}catch(e){ console.error('[notifications] sync failed', e.message); } }

var _syncSigs={};
var _errCount=0;
(function(){ var o=console.error; console.error=function(){ _errCount++; return o.apply(console,arguments); }; })();
async function _syncIf(name,stateFn,fn){
  var sig; try{ sig=require('crypto').createHash('sha1').update(JSON.stringify(stateFn())).digest('hex'); }catch(e){ return fn(); }
  if(_syncSigs[name]===sig) return;
  var before=_errCount;
  await fn();
  if(_errCount===before) _syncSigs[name]=sig;
}
async function _saveDataImpl(){ if(!dbReady){ console.warn('[saveData] blocked: DB not loaded yet'); return; }
  const payload={users:USERS,passes,weather,shifts,safetyMessage,safetyMessagesByAgency,trainingLinksByAgency,roadSiteByAgency,roadApiByAgency,weatherCfgByAgency,locationCfgByAgency,events,unitStatuses,fleetUnits,nextFleetUnitId,holidayThemes,holidayThemesByAgency,messageConfigByAgency,coverageConfigsByAgency,nextUserId,nextShiftId,nextEventId,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,notifications,userNotificationPrefs,notificationRead,notificationDeleted,nextNotificationId,weatherAlerts,seenWeatherAlertIds,lastNwsSync,seenCoverageGaps,lastCoverageCheck,coverageConfig:COVERAGE_CONFIG,messages:MESSAGES,nextMessageId,profilePosts,nextProfilePostId,messageConfig:MESSAGE_CONFIG};
  if(pgPool){ try{ await pgPool.query(`INSERT INTO emsboard_app_data (id,data) VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data`,[JSON.stringify(payload)]); }catch(e){ console.error('[saveData] pg error', e && e.message); } } await _syncIf('users',()=>[USERS],syncUsersToTable); await _syncIf('fleet',()=>[fleetUnits,nextFleetUnitId,passes],syncFleetPassesToTable); await _syncIf('notif',()=>[nextNotificationId,notificationDeleted,notificationRead,notifications,userNotificationPrefs],syncNotificationsToTable); await _syncIf('configs',()=>[coverageConfigsByAgency,holidayThemesByAgency,safetyMessagesByAgency,messageConfigByAgency,unitStatuses,_CFG_COUNTERS.map(_cfgGet),_CFG_SYNCS.map(_cfgGet)],syncConfigsToTable);
 await _syncIf('gaps',()=>[seenCoverageGaps],syncSeenGapsToTable); await _syncIf('fto',()=>[ftoRecords],syncFtoToTable); await syncMessagingToTable();
}
var _saveChain=null;
function saveData(){ var run=async function(){ var t=Date.now(); try{ return await _saveDataImpl(); } finally{ var ms=Date.now()-t; if(ms>250) console.log('[saveData] took '+ms+'ms'); } }; var p=(_saveChain||Promise.resolve()).then(run,run); _saveChain=p.catch(function(){}); return p; }

// Postgres only: weatherAlerts/messages/fto now load from DB in initDB().
function parseICS(icsText){
  const out=[];
  const blocks = icsText.split('BEGIN:VEVENT');
  for(let i=1;i<blocks.length;i++){
    const b = blocks[i].split('END:VEVENT')[0];
    const get = (k)=>{
      const m = b.match(new RegExp('^'+k+'(?:;[^:]*)?:(.*)$','m'));
      return m ? m[1].trim() : '';
    };
    let summary = get('SUMMARY').replace(/\\n/g,' ').replace(/\\,/g,',').replace(/\\;/g,';');
    let desc = get('DESCRIPTION').replace(/\\n/g,' ').replace(/\\,/g,',').replace(/\\;/g,';');
    let loc = get('LOCATION').replace(/\\n/g,' ');
    let dtstart = get('DTSTART').replace(/T/g,' ').replace(/Z/g,'');
    let date = '', time = 'All Day';
    if(dtstart){
      const clean = dtstart.replace(/[^0-9]/g,'');
      if(clean.length>=8){
        date = clean.slice(0,4)+'-'+clean.slice(4,6)+'-'+clean.slice(6,8);
        if(clean.length>=12) time = clean.slice(8,10)+':'+clean.slice(10,12);
      }
    }
    if(!date) continue;
    out.push({ title: summary || '(No title)', date, time, notes: ((desc||'')+' '+(loc?('📍 '+loc):'')).trim().slice(0,500) });
  }
  return out;
}

// app_version: reported by /api/health
const APP_VERSION=(()=>{ try{ return String(require('./package.json').version||''); }catch(e){ return ''; } })();
app.get('/api/health', (req,res)=>res.json({
  version:APP_VERSION, ok:true, time: agencyTime(), db: !!pgPool, dbReady, users: USERS.length, events: events.length,
  lastCalSync
}));

// ===== Live road feed (per-agency state API; keys saved in Settings, never in code) =====
const ROAD_API={
  WA:{name:'WSDOT',signup:'https://wsdot.wa.gov/traffic/api/',kind:'wsdot'},
  ID:{name:'Idaho 511',signup:'https://511.idaho.gov/developers/doc',kind:'511',host:'https://511.idaho.gov',paths:['/api/v3/get/winterroads','/api/v2/get/winterroads']},
  UT:{name:'UDOT Traffic',signup:'https://www.udottraffic.utah.gov/developers/doc',kind:'511',host:'https://www.udottraffic.utah.gov',paths:['/api/v2/get/winterroads','/api/v2/get/roadconditions']},
  WI:{name:'Wisconsin 511',signup:'https://511wi.gov/developers/doc',kind:'511',host:'https://511wi.gov',paths:['/api/v2/get/winterroads','/api/v2/get/roadconditions']},
  AK:{name:'Alaska 511',signup:'https://511.alaska.gov/developers/doc',kind:'511',host:'https://511.alaska.gov',paths:['/api/v2/get/roadconditions','/api/v2/get/winterroads']},
  OR:{name:'ODOT TripCheck',signup:'https://apiportal.odot.state.or.us',kind:'tripcheck',host:'https://api.odot.state.or.us',paths:['/tripcheck/Rweather/Reports']}
};
const roadCand={};
function roadApiFor(aid){ return roadApiByAgency[String(aid)]||{}; }
function roadApiSet(aid,patch){ const k=String(aid); roadApiByAgency[k]=Object.assign({},roadApiByAgency[k]||{},patch); return roadApiByAgency[k]; }
function isAutoRoad(p){ return /^[A-Z]{2} API /.test(String((p&&p.source)||'')); }
function roadUrlOk(u){
  try{ const x=new URL(u); const local=process.env.ROAD_API_ALLOW_LOCAL==='1';
    if(x.protocol!=='https:' && !(local && x.protocol==='http:')) return false;
    if(local) return true;
    const h=x.hostname.toLowerCase();
    if(h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||/^[0-9.]+$/.test(h)||h.indexOf(':')>=0) return false;
    return true;
  }catch(e){ return false; }
}
function roadStatus(t){
  t=String(t||'').toLowerCase();
  t=t.replace(/oversize[^,;\/]*/g,' ');
  if(/closed|impassable|no travel|not advised|prohibited/.test(t)) return 'CLOSED';
  if(/ice|icy|frost|freez|black/.test(t)) return 'FREEZE';
  if(/snow|slush|slick|packed|chain|traction|caution|drift|blowing|poor|hazard|advisory|reduced/.test(t)) return 'CAUTION';
  return 'CLEAR';
}
function roadFirstArray(d,depth){
  if(Array.isArray(d)) return d;
  if(d && typeof d==='object' && depth<3){ for(const k of Object.keys(d)){ const r=roadFirstArray(d[k],depth+1); if(r) return r; } }
  return null;
}
function roadKeys(o){ const m={}; for(const k of Object.keys(o||{})) m[k.toLowerCase().replace(/[^a-z0-9]/g,'')]=o[k]; return m; }
function roadPick(m,names){ for(const n of names){ const v=m[n]; if(v!=null && v!=='' && typeof v!=='object') return String(v).trim(); } return ''; }
function roadText(v){ if(v==null) return ''; if(typeof v==='object') return String(v.RestrictionText||''); return String(v); }
function roadNorm(kind,rec){
  const m=roadKeys(rec);
  if(kind==='wsdot'){
    const name=roadPick(m,['mountainpassname','passname','name']); if(!name) return null;
    const temp=roadPick(m,['temperatureinfahrenheit','temperature']);
    const cond=roadPick(m,['roadcondition','weathercondition','condition']);
    const restr=[roadText(m.restrictionone),roadText(m.restrictiontwo)].filter(Boolean).join(' / ');
    return {id:roadPick(m,['mountainpassid','id'])||name,name:name,description:(temp?temp+'°F • ':'')+(cond||'No report')+(restr?' • '+restr:''),status:roadStatus(cond+' '+restr)};
  }
  const loc=roadPick(m,['locationdescription','name','passname','title','location']);
  const way=roadPick(m,['roadwayname','highway']);
  let name=loc||way; if(loc && way && loc.indexOf(way)<0) name=way+' – '+loc;
  if(!name) return null;
  const st=roadPick(m,['overallstatus','status','roadcondition','condition','overallcondition']);
  const wx=roadPick(m,['weatherconditions','weathercondition']);
  const sp=roadPick(m,['specialconditions','restrictions']);
  const parts=[st,wx,sp].filter(Boolean);
  return {id:roadPick(m,['id','roadid','reportid'])||name,name:name,description:parts.join(' • ')||'No details',status:roadStatus(st?(st+' '+sp):(wx+' '+sp))};
}
function roadStates(aid){
  const c=roadApiFor(aid);
  if(!c.states){
    c.states={};
    const code=(roadSiteFor(aid)||{}).code||'';
    if(code && (c.key||c.endpoint||(c.selected&&c.selected.length))){
      c.states[code]={key:c.key||'',endpoint:c.endpoint||'',selected:c.selected||[],lastOk:c.lastOk===undefined?null:c.lastOk,lastMsg:c.lastMsg||'',lastAt:c.lastAt||''};
      delete c.key; delete c.endpoint; delete c.selected; delete c.lastOk; delete c.lastMsg; delete c.lastAt;
    }
    roadApiByAgency[String(aid)]=c;
  }
  return c.states;
}
function roadStateGet(aid,code){ return roadStates(aid)[code]||{}; }
function roadStateSet(aid,code,patch){ const st=roadStates(aid); st[code]=Object.assign({},st[code]||{},patch); return st[code]; }
function roadAnyKey(aid){ const st=roadStates(aid); return Object.keys(st).some(k=>st[k]&&st[k].key); }
async function roadFetch(aid,code){
  const cfg=roadStateGet(aid,code), A=ROAD_API[code];
  if(!A) return {ok:false,msg:'No live feed for this state yet'};
  if(!cfg.key) return {ok:false,msg:'No API key saved'};
  const key=cfg.key, urls=[], headers={Accept:'application/json'};
  if(A.kind==='tripcheck') headers['Ocp-Apim-Subscription-Key']=key;
  if(cfg.endpoint){
    let u=cfg.endpoint;
    if(/\{KEY\}/.test(u)) u=u.replace(/\{KEY\}/g,encodeURIComponent(key));
    else if(A.kind!=='tripcheck') u+=(u.indexOf('?')>=0?'&':'?')+(A.kind==='wsdot'?'AccessCode=':'key=')+encodeURIComponent(key);
    urls.push(u);
  }else if(A.kind==='wsdot'){
    ['https://wsdot.wa.gov','https://wsdot.com'].forEach(h=>urls.push(h+'/traffic/api/MountainPassConditions/MountainPassConditionsREST.svc/GetMountainPassConditionsAsJson?AccessCode='+encodeURIComponent(key)));
  }else if(A.kind==='tripcheck'){
    A.paths.forEach(p=>urls.push(A.host+p));
  }else{
    A.paths.forEach(p=>urls.push(A.host+p+'?key='+encodeURIComponent(key)+'&format=json'));
  }
  let last='No response';
  for(const u of urls){
    try{
      if(!roadUrlOk(u)){ last='Endpoint not allowed'; continue; }
      const r=await fetch(u,{headers:headers,signal:AbortSignal.timeout(15000)});
      const t=await r.text();
      if(r.status===401||r.status===403){ last='Key rejected (HTTP '+r.status+')'; continue; }
      if(!r.ok){ last='HTTP '+r.status; continue; }
      if(t.trim().charAt(0)==='<'){ last='Feed returned a web page or XML, not JSON'; continue; }
      const arr=roadFirstArray(JSON.parse(t),0);
      if(!arr||!arr.length){ last='Feed returned no records'; continue; }
      const seen={}, items=[];
      for(const rec of arr.slice(0,2000)){ const it=roadNorm(A.kind,rec); if(it && !seen[it.id]){ seen[it.id]=1; items.push(it); } }
      if(!items.length){ last='Could not read any roads from the feed'; continue; }
      return {ok:true,items:items,msg:'OK - '+items.length+' roads/passes from '+A.name};
    }catch(e){ last=String((e&&e.message)||e).split(key).join('***').slice(0,160); }
  }
  return {ok:false,msg:last};
}
async function syncRoadsFor(aid,doSave){
  const A=String(aid), mine=p=>String(p.agencyId||DEFAULT_AGENCY_ID)===A;
  const st=roadStates(aid), stamp=new Date().toISOString();
  const good=[], failed=new Set(), msgs=[]; let tried=0;
  for(const code of Object.keys(st)){
    if(!st[code]||!st[code].key) continue;
    tried++;
    const r=await roadFetch(aid,code);
    if(!r.ok){ failed.add(code); msgs.push(code+': '+r.msg); roadStateSet(aid,code,{lastOk:false,lastMsg:r.msg,lastAt:stamp}); continue; }
    roadCand[A+'|'+code]=r.items; good.push({code:code,items:r.items});
  }
  passes=passes.filter(p=>!(mine(p)&&isAutoRoad(p)&&!failed.has(String(p.source||'').slice(0,2))));
  const taken=new Set(passes.filter(mine).map(p=>p.name));
  let n=0;
  for(const g of good){
    const sel=new Set(roadStateGet(aid,g.code).selected||[]); let c=0;
    for(const it of g.items){
      if(!sel.has(String(it.id))) continue;
      const nmap=roadStateGet(aid,g.code).names||{}; const base=String(nmap[it.id]||it.name); let nm=base; if(taken.has(nm)) nm=base+' ('+it.id+')'; if(taken.has(nm)) continue;
      taken.add(nm);
      passes.push({name:nm,description:it.description,status:it.status,source:g.code+' API '+agencyTime(),agencyId:A});
      c++;
    }
    n+=c;
    roadStateSet(aid,g.code,{lastOk:true,lastMsg:'Updated '+c+' of '+g.items.length+' available',lastAt:stamp});
  }
  if(good.length) lastWsdotSync=stamp;
  if(doSave) await saveData();
  const ok=tried>0&&!failed.size;
  return {ok:ok,msg:tried===0?'No API key saved':(ok?('Updated '+n+' roads/passes'):msgs.join('; ')),count:n};
}
async function syncRoads(){
  const ids=Object.keys(roadApiByAgency).filter(k=>roadAnyKey(k));
  if(!ids.length) return {ok:false,msg:'No road feed configured'};
  let ok=true,n=0,msgs=[];
  for(const aid of ids){ const r=await syncRoadsFor(aid,false); if(!r.ok) ok=false; n+=r.count||0; if(!r.ok) msgs.push(aid+': '+r.msg); }
  await saveData();
  return {ok:ok,msg:ok?('Updated '+n+' roads/passes'):msgs.join('; '),count:n};
}
async function geocodeCity(name,state){
 try{
  const u='https://geocoding-api.open-meteo.com/v1/search?name='
   +encodeURIComponent(name)+'&count=10&language=en&format=json';
  const d=await (await fetch(u)).json();
  let res=(d.results||[]).filter(x=>x.country_code==='US');
  if(!res.length) res=d.results||[];
  if(state){ const st=String(state).toLowerCase();
   const m=res.filter(x=>String(x.admin1||'').toLowerCase().startsWith(st));
   if(m.length) res=m; }
  const x=res[0]; if(!x) return null;
  return {label:x.name+(x.admin1?', '+x.admin1:''),lat:x.latitude,
   lon:x.longitude,timezone:x.timezone||APP_TZ,
   state:x.admin1||''};
 }catch(e){ return null; } }
async function agencyLoc(id,a){
 { const wc=weatherCfgFor(id); if(wc.lat!=null&&wc.lon!=null) return {lat:wc.lat,lon:wc.lon,label:wc.label||(a&&a.city)||id,timezone:wc.timezone||(a&&a.timezone)||APP_TZ}; }
 if(a && a.weatherLat!=null && a.weatherLon!=null)
  return {lat:a.weatherLat,lon:a.weatherLon,
   label:a.weatherLabel||a.city||id,
   timezone:a.timezone||APP_TZ};
 if(a && a.city){ const g=await geocodeCity(a.city,a.state);
  if(g){ a.weatherLabel=g.label; a.weatherLat=g.lat; a.weatherLon=g.lon;
   a.timezone=g.timezone; if(!a.state) a.state=g.state;
   try{ await saveAgencies(); }catch(e){} return g; } }
 return null; }
async function syncWeather(onlyId){
 const attemptAt=new Date().toISOString();
 try{ if(!__agenciesLoaded) await loadAgencies(); }catch(e){}
 const ids=onlyId?[onlyId]:Object.keys(__agencies);
 let okCount=0;
 for(const id of ids){
  const loc=await agencyLoc(id,__agencies[id]||{});
  if(!loc) continue;
  try{
   const u='https://api.open-meteo.com/v1/forecast?latitude='+loc.lat
    +'&longitude='+loc.lon
    +'&current=temperature_2m,weather_code,wind_speed_10m'
    +'&temperature_unit='+(weatherCfgFor(id).units==='metric'?'celsius':'fahrenheit')+'&wind_speed_unit='+(weatherCfgFor(id).units==='metric'?'kmh':'mph')+'&timezone='
    +encodeURIComponent(loc.timezone||'auto');
   const d=await (await fetch(u)).json();
   if(!d.current) continue;
   const map={0:'Clear',1:'Mostly Clear',2:'Partly Cloudy',3:'Overcast',
    45:'Fog',48:'Fog',51:'Light Drizzle',53:'Drizzle',55:'Drizzle',
    61:'Light Rain',63:'Rain',65:'Heavy Rain',71:'Light Snow',73:'Snow',
    75:'Heavy Snow',80:'Light Rain',81:'Rain',82:'Heavy Rain',
    85:'Snow',86:'Heavy Snow',95:'Thunderstorm',96:'Thunderstorm',
    99:'Thunderstorm'};
   const wind=Math.round(d.current.wind_speed_10m||0);
   const w={temp:Math.round(d.current.temperature_2m),
    condition:map[d.current.weather_code]||'Partly Cloudy',
    label:loc.label,details:loc.label+' - Wind '+wind+(weatherCfgFor(id).units==='metric'?' km/h':' mph')+' - Auto '+agencyTime(),
    wind:wind,tempUnit:(weatherCfgFor(id).units==='metric'?'C':'F'),windUnit:(weatherCfgFor(id).units==='metric'?'km/h':'mph'),aqi:null,aqiLabel:'Loading...'};
   try{ if(await aqAirnow(id,loc,w)) lastAqiSync=attemptAt; }catch(e){}
   if(w.aqi==null) try{
    const aq='https://air-quality-api.open-meteo.com/v1/air-quality'
     +'?latitude='+loc.lat+'&longitude='+loc.lon+'&current=us_aqi,pm2_5';
    const aqj=await (await fetch(aq)).json();
    if(aqj.current && aqj.current.us_aqi!=null){
     w.aqi=Math.round(aqj.current.us_aqi); const v=w.aqi;
     w.aqiLabel=v<=50?'Good':v<=100?'Moderate'
      :v<=150?'Unhealthy for Sensitive':v<=200?'Unhealthy'
      :v<=300?'Very Unhealthy':'Hazardous';
     lastAqiSync=attemptAt; }
   }catch(e){}
   weatherByAgency[id]=w;
   if(id===DEFAULT_AGENCY_ID) weather=w;
   okCount++;
   try{ await pgPool.query(
    'INSERT INTO agency_weather(agency_id,temp,condition,details,'
    +'wind_mph,aqi,aqi_label,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW()) '
    +'ON CONFLICT(agency_id) DO UPDATE SET temp=EXCLUDED.temp,'
    +'condition=EXCLUDED.condition,details=EXCLUDED.details,'
    +'wind_mph=EXCLUDED.wind_mph,aqi=EXCLUDED.aqi,'
    +'aqi_label=EXCLUDED.aqi_label,updated_at=NOW()',
    [id,w.temp,w.condition,w.details,w.wind,w.aqi,w.aqiLabel]);
   }catch(e){ console.error('[weather] save',id,e.message); }
  }catch(e){ console.error('[weather]',id,e.message); } }
 lastWeatherSync=attemptAt; await saveData();
 return {ok:okCount>0,msg:'Weather synced for '+okCount+' agencies'}; }
async function syncNwsAlerts(onlyId){
 const attemptAt=new Date().toISOString();
 try{ if(!__agenciesLoaded) await loadAgencies(); }catch(e){}
 const ids=onlyId?[onlyId]:Object.keys(__agencies);
 let total=0,created=0;
 for(const id of ids){
  const loc=await agencyLoc(id,__agencies[id]||{});
  if(!loc) continue;
  try{
   if(weatherCfgFor(id).alerts===false){ weatherAlertsByAgency[id]=[]; continue; }
   const u='https://api.weather.gov/alerts/active?point='
    +loc.lat+','+loc.lon;
   const r=await fetch(u,{headers:{
    'User-Agent':'EMSBoard (github.com/jaysenjohnson/emsboard-open)',
    'Accept':'application/geo+json'}});
   if(!r.ok) throw new Error('NWS HTTP '+r.status);
   const feats=(await r.json()).features||[];
   const active=[]; const seen={};
   try{
    const sr=await pgPool.query(
     'SELECT * FROM seen_weather_alerts WHERE agency_id=$1',[id]);
    for(const row of sr.rows) seen[row.alert_id]={
     event:row.event,severity:row.severity,certainty:row.certainty};
   }catch(e){}
   for(const f of feats){
    const pr=f.properties||{}; const aid=pr.id||f.id;
    if(!aid) continue;
    const alert={id:aid,event:pr.event||'Weather Alert',
     severity:pr.severity||'',certainty:pr.certainty||'',
     headline:pr.headline||pr.event||'Weather Alert',
     description:(pr.description||'').slice(0,1000),
     instruction:(pr.instruction||'').slice(0,1000),
     senderName:pr.senderName||'NWS',
     messageType:pr.messageType||'',areaDesc:pr.areaDesc||'',
     references:(pr.references||[]).map(x=>x.identifier||x.id||x),
     effective:pr.effective,expires:pr.expires,ends:pr.ends};
    let notify=false;
    if(alert.messageType!=='Cancel'){
     active.push(alert);
     if(!seen[aid]){
      const ref=alert.references.find(x=>seen[x]);
      if(!ref) notify=true;
      else{
       const prev=seen[ref];
       const sev={Unknown:0,Minor:1,Moderate:2,Severe:3,Extreme:4};
       const cer={Unknown:0,Unlikely:1,Possible:2,Likely:3,Observed:4};
       if(alert.event!==prev.event
        ||(sev[alert.severity]||0)>(sev[prev.severity]||0)
        ||(cer[alert.certainty]||0)>(cer[prev.certainty]||0))
        notify=true; } } }
    seen[aid]={event:alert.event,severity:alert.severity,
     certainty:alert.certainty};
    try{ await pgPool.query(
     'INSERT INTO seen_weather_alerts'
     +'(agency_id,alert_id,event,severity,certainty,seen_at) '
     +'VALUES($1,$2,$3,$4,$5,NOW()) '
     +'ON CONFLICT(agency_id,alert_id) DO UPDATE SET '
     +'event=EXCLUDED.event,severity=EXCLUDED.severity,'
     +'certainty=EXCLUDED.certainty,seen_at=NOW()',
     [id,aid,alert.event,alert.severity,alert.certainty]);
    }catch(e){}
    if(notify){
     try{ createNotification('weather_alert',
      'Weather: '+alert.event,
      (alert.headline||alert.event).slice(0,200),
      {target:'all',relatedId:null,agencyId:id});
     }catch(e){}
     created++; } }
   weatherAlertsByAgency[id]=active;
   if(id===DEFAULT_AGENCY_ID) weatherAlerts=active;
   total+=active.length;
   try{
    await pgPool.query(
     'DELETE FROM agency_weather_alerts WHERE agency_id=$1',[id]);
    const ts=v=>{ const t=v?Date.parse(v):NaN;
     return isNaN(t)?null:new Date(t).toISOString(); };
    for(const al of active){
     await pgPool.query(
      'INSERT INTO agency_weather_alerts(agency_id,id,event,severity,'
      +'certainty,headline,description,instruction,sender_name,'
      +'message_type,area_desc,alert_references,effective,expires,ends) '
      +'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
      [id,al.id,al.event,al.severity,al.certainty,al.headline,
       al.description,al.instruction,al.senderName,al.messageType,
       al.areaDesc,al.references.map(String),
       ts(al.effective),ts(al.expires),ts(al.ends)]); }
    await pgPool.query('DELETE FROM seen_weather_alerts '
     +"WHERE seen_at < NOW() - INTERVAL '14 days'");
   }catch(e){ console.error('[NWS] save',id,e.message); }
   console.log('[NWS] '+id+' active='+active.length);
  }catch(e){ console.error('[NWS]',id,e.message); } }
 lastNwsSync=attemptAt; await saveData();
 return {ok:true,count:total,created:created}; }

var coverageConfigsByAgency = (typeof coverageConfigsByAgency !== 'undefined' ? coverageConfigsByAgency : {});
function getCoverageFor(aid){ try{ if(coverageConfigsByAgency[aid]) return coverageConfigsByAgency[aid]; }catch(e){} return COVERAGE_CONFIG; }
/* ---- Crew minimums: a unit stays OPEN until it has enough crew from the roster (guests do not count). Minimums are in Settings -> Coverage. ---- */
function crewMinFor(aid,s){ const c=getCoverageFor(aid)||{}; const ty=String((s&&s.type)||'').toUpperCase(), un=String((s&&s.unit)||'').toUpperCase();
  if(ty==='WHEELCHAIR'||un.indexOf('WHEELCHAIR')>=0||/\bWC\b/.test(un)) return Math.max(1,parseInt(c.minPerWheelchair)||1);
  if(ty===''||ty==='AMBULANCE') return Math.max(1,parseInt(c.minPerAmbulance)||2);
  return 0; }
// A crew row counts when it has a name and is not marked as a guest (older shifts may have names with no linked account).
function rowIsCrew(x){ return !!String(x.crew||'').trim() && !(x.is_guest||x.isGuest); }
function annotateNeeds(rows,aid){ const g=new Map(); const key=x=>[x.date||'',x.unit||'',x.time||'',x.type||''].join('|');
  for(const x of rows){ const k=key(x); if(!g.has(k)) g.set(k,{have:0,min:crewMinFor(aid,x)}); if(rowIsCrew(x)) g.get(k).have++; }
  for(const x of rows){ const e=g.get(key(x)); x.needs=Math.max(0,e.min-e.have); } return rows; }
async function groupRows(aid,sh){ return (await pgPool.query("SELECT id,user_id,crew,is_guest FROM shifts WHERE agency=$1 AND date=$2 AND unit=$3 AND COALESCE(time,'')=$4 AND COALESCE(type,'')=$5 ORDER BY id",[String(aid),sh.date,sh.unit,sh.time||'',sh.type||''])).rows; }
async function addCrewToGroup(aid,sh,u){
  const gr=await groupRows(aid,sh), min=crewMinFor(aid,sh), have=gr.filter(rowIsCrew).length;
  if(have>=min) return {ok:false,msg:'That shift already has its full crew'};
  if(gr.some(x=>x.user_id===u.id)) return {ok:false,msg:reqName(u)+' is already on that shift'};
  const name=reqName(u), opens=gr.filter(x=>x.user_id==null&&!String(x.crew||'').trim());
  let used=null;
  if(opens.length){ used=opens[0].id; await pgPool.query('UPDATE shifts SET '+REQ_PERSON_SET+' WHERE id=$1',[used,u.id,u.username,u.role,u.home_base||'',u.avatar_color||'#0084FF',name,'',false,'']); }
  else await pgInsertShift({agencyId:aid,unit:sh.unit,time:sh.time,type:sh.type,date:sh.date,crew:name,userId:u.id,userName:u.username,userRole:u.role,home_base:u.home_base||'',avatar_color:u.avatar_color||'#0084FF',crewRole:'',isGuest:false,guestName:''});
  const left=min-(have+1), spare=opens.filter(x=>x.id!==used);
  if(left>0&&!spare.length) await pgInsertShift({agencyId:aid,unit:sh.unit,time:sh.time,type:sh.type,date:sh.date,crew:'',userId:null,userName:'',userRole:'',home_base:'',avatar_color:'#64748b',crewRole:'',isGuest:false,guestName:''});
  if(left<=0&&spare.length) await pgPool.query('DELETE FROM shifts WHERE id=ANY($1::int[])',[spare.map(x=>x.id)]);
  return {ok:true,left:Math.max(0,left),ids:gr.map(x=>x.id)}; }
// How many more crew the unit needs before it can go on a call today (0 = ready or not on shift today).
async function unitStaffingGap(aid,unit){ try{
  const r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND unit=$2 AND date=$3 AND NOT draft',[String(aid),unit,reqToday()]); if(!r.rows.length) return 0;
  const rows=annotateNeeds(r.rows.map(pgShiftToJson),aid); const gaps=rows.map(x=>x.needs); return Math.min.apply(null,gaps); }catch(e){ return 0; } }

async function checkCoverage(aid){ try{ const _aid = aid || DEFAULT_AGENCY_ID; const _cfg = getCoverageFor(_aid); const today = new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); const _yest=new Date(new Date().toLocaleString('en-US',{timeZone:APP_TZ})); _yest.setDate(_yest.getDate()-1); const yesterday=_yest.toLocaleDateString('en-CA');
let _rows=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND NOT draft AND date IN ($2,$3)',[String(_aid),today,yesterday]); _rows=_r.rows.map(pgShiftToJson); }catch(e){ _rows=[]; }
const _nowLA=new Date(new Date().toLocaleString('en-US',{timeZone:APP_TZ})); const _nowMin=_nowLA.getHours()*60+_nowLA.getMinutes();
const _active=_rows.filter(x=>{ if(x.date===today) return true; if(x.date!==yesterday) return false; const m=String(x.time||'').match(/(\d{1,2}):?(\d{2})/g); if(!m||m.length<2) return false; const mins=t=>{const a=('0000'+t.replace(':','')).slice(-4); return (+a.slice(0,2))*60+(+a.slice(2));}; return mins(m[1])<=mins(m[0]) && _nowMin<mins(m[1]); });
const byUnit={}; for(const s of _active){ if(!s.unit) continue; const type=String(s.type||'').toUpperCase(); if(!byUnit[s.unit]) byUnit[s.unit]={type:type, crew:{}}; if(s.crew) byUnit[s.unit].crew[String(s.crew).trim()]=true; } let amb=0, wh=0; const gaps=[]; for(const unit of Object.keys(byUnit)){ const u=byUnit[unit]; const crewCount=Object.keys(u.crew).length; if(u.type==='AMBULANCE'){ amb++; if(crewCount < _cfg.minPerAmbulance) gaps.push({key:'unit:'+unit, label:'Unit '+unit+' short: '+crewCount+'/'+_cfg.minPerAmbulance+' (Ambulance)'}); } if(u.type==='WHEELCHAIR'){ wh++; if(crewCount < _cfg.minPerWheelchair) gaps.push({key:'unit:'+unit, label:'Unit '+unit+' short: '+crewCount+'/'+_cfg.minPerWheelchair+' (Wheelchair)'}); } } if(amb < _cfg.minAmbulances) gaps.push({key:'total:AMBULANCE', label:'Ambulances '+amb+'/'+_cfg.minAmbulances}); if(wh < _cfg.minWheelchairs) gaps.push({key:'total:WHEELCHAIR', label:'Wheelchairs '+wh+'/'+_cfg.minWheelchairs}); lastCoverageCheck = new Date().toISOString(); let created=[]; for(const g of gaps){ const key=_aid+'|'+today+'|'+g.key; if(seenCoverageGaps[key]) continue; seenCoverageGaps[key]=true; try{ createNotification('coverage_gap','Coverage Gap - '+today, g.label, {target:'coverage', agencyId:_aid}); created.push(g.label); }catch(e){} } saveData().catch(()=>{}); return {ok:true, ambulances:amb, wheelchairs:wh, gaps:gaps.map(g=>g.label), created}; }catch(e){ return {ok:false, msg:e.message}; } }

function agencyBlockReason(u){ try{ if(!u||isSuperAdmin(u)) return null; if(typeof __agencies==='undefined') return null; var a=__agencies[u.agencyId||DEFAULT_AGENCY_ID]; if(!a) return null; if(a.status==='suspended') return 'Agency suspended. Contact support.'; if(a.status==='pending') return 'Agency pending approval.'; if(a.trialEndsAt && !a.stripeSubscriptionId && Date.now()>Date.parse(a.trialEndsAt)) return 'Trial ended. Contact support to activate billing.'; }catch(e){} return null; }

/* ---- TV displays: never-expiring, revocable, read-only keys (hash stored in DB) ---- */
const TV_PATHS=['/api/dashboard','/api/agency','/api/weather-alerts'];
function tvNewKey(){ return 'tvk_'+require('crypto').randomBytes(24).toString('base64url'); }
function tvHash(k){ return require('crypto').createHash('sha256').update(String(k)).digest('hex'); }
async function tvKeyAuth(t,req,res,next){
  try{
    if(!(req.method==='GET' && TV_PATHS.includes(req.path))) return res.status(403).json({ok:false,msg:'TV key not permitted here'});
    const r=await pgPool.query('SELECT id,agency_id FROM tv_displays WHERE key_hash=$1 AND revoked_at IS NULL',[tvHash(t)]);
    if(!r.rows.length) return res.status(401).json({ok:false,msg:'TV key revoked or invalid'});
    req.user={id:'tv:'+r.rows[0].id,username:'tv',role:'tv',tv:true,agencyId:r.rows[0].agency_id};
    const br=agencyBlockReason(req.user); if(br) return res.status(403).json({ok:false,msg:br,agencyBlocked:true});
    pgPool.query('UPDATE tv_displays SET last_seen=now() WHERE id=$1',[r.rows[0].id]).catch(()=>{});
    next();
  }catch(e){ return res.status(500).json({ok:false,msg:'TV key check failed'}); }
}
// ---- View as: read-only preview of the site as another person ----
const __viewAsBlocked=/^\/api\/(messages|auto-sync)(\/|$)/;
function __viewAsCheck(real,targetId){
  const t=USERS.find(u=>String(u.id)===String(targetId)); if(!t) return {err:'Person not found'};
  if(!hasPerm(real,'users.manage')) return {err:'Only supervisors and above can use View as'};
  if(String(t.id)===String(real.id)) return {err:'That is you'};
  if(String(t.status||'active')==='inactive') return {err:'That account is inactive'};
  if(!isSuperAdmin(real) && (t.agencyId||DEFAULT_AGENCY_ID)!==(real.agencyId||DEFAULT_AGENCY_ID)) return {err:'Not in your agency'};
  if(ROLE_IDS.indexOf(String(t.role||'').toLowerCase())>ROLE_IDS.indexOf(String(real.role||'').toLowerCase())) return {err:'You cannot view as someone with a higher role than yours'};
  return {user:t};
}
function __viewAs(req){
  const h=req.headers['x-view-as']; if(!h) return null;
  if(req.method!=='GET') return {err:'Preview is read-only. Exit the preview to make changes.'};
  if(__viewAsBlocked.test(req.path)) return {err:'Not shown in preview'};
  const r=__viewAsCheck(req.user,h); if(r.err) return r;
  return {user:sanitizeUser(r.user)};
}
function auth(req,res,next){

  const t=((req.headers.authorization||'').replace('Bearer ','')||'');
  if(!t) return res.status(401).json({ok:false,msg:'Not logged in'});
  if(t.indexOf('tvk_')===0) return tvKeyAuth(t,req,res,next);
  try{ const d=jwt.verify(t,JWT_SECRET); if(d.tv) return res.status(401).json({ok:false,msg:'This TV link has been retired. Ask an administrator for a new one.'}); if(d.m!==1) return res.status(401).json({ok:false,msg:'Please sign in again'}); { const _rv=__mfaRevokedAt.get(d.id); if(_rv&&(d.iat||0)*1000<_rv) return res.status(401).json({ok:false,msg:'Please sign in again'}); } const fresh=USERS.find(u=>u.id===d.id); if(fresh && fresh.status==='inactive') return res.status(401).json({ok:false,msg:'Account deactivated'}); req.user=fresh?__effUser(fresh,d.ag):d; var _va=__viewAs(req); if(_va){ if(_va.err) return res.status(403).json({ok:false,msg:_va.err,viewAs:true}); req.viewAsBy=req.user; req.user=_va.user; } var _br=agencyBlockReason(req.user); if(_br) return res.status(403).json({ok:false,msg:_br,agencyBlocked:true}); next(); }catch(e){ return res.status(401).json({ok:false,msg:'Session expired'}); }
}
function requireAdmin(req,res,next){ if(req.user.role!=='admin') return res.status(403).json({ok:false,msg:'Admin only'}); next(); }
function __saveDataImage(prefix,uid,v){ try{ v=String(v||''); const m=v.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/); if(!m) return __imgUrl(v); const buf=Buffer.from(m[2],'base64'); if(buf.length>5*1024*1024) return ''; const fs=require('fs'),path=require('path'); const dir=path.join(__dirname,'public','uploads'); try{fs.mkdirSync(dir,{recursive:true});}catch(e){} const name=prefix+'-'+uid+'-'+Date.now()+'.'+(m[1]==='jpeg'?'jpg':m[1]); fs.writeFileSync(path.join(dir,name),buf); return '/uploads/'+name; }catch(e){ return ''; } }
function __imgUrl(v){ v=String(v||'').slice(0,500); return (/^\/uploads\/[\w.\-]+$/.test(v)||/^https:\/\/[^\s\"'<>]+$/.test(v)||v==='')?v:''; }
function isSuperAdmin(u){ return !!u && String(u.role||'').toLowerCase()==='admin'; }
function requireSuperAdmin(req,res,next){ if(!isSuperAdmin(req.user)) return res.status(403).json({ok:false,msg:'Super admin only'}); next(); }
function canManageAgency(req,id){ return isSuperAdmin(req.user) || (String(req.user.role||'').toLowerCase()==='agency_admin' && String(agencyOf(req)).toLowerCase()===String(id||'').trim().toLowerCase()); }
function canPerm(){ var ps=[].slice.call(arguments); return function(req,res,next){ if(ps.some(function(x){return hasPerm(req.user,x);})) return next(); return res.status(403).json({ok:false,msg:'No permission: '+ps.join(' or ')}); }; }
// --- PROFILE / PERMISSIONS UPGRADE ---
function checkPassword(user, pw){
  if(!user || !pw) return false;
  const stored = String(user.password||'');
  try{ if(stored.startsWith('$2a$') || stored.startsWith('$2b$')) return bcrypt.compareSync(String(pw), stored); }catch(e){}
  return stored === String(pw).trim();
}
function hashPw(pw){ return bcrypt.hashSync(String(pw), 10); }
const AUDIT_FILE = require('path').join(__dirname, 'audit.log');
function auditLog(actor, action, target, details){
  try{
    const e = { ts: new Date().toISOString(), actor: actor ? (actor.username + ' (id ' + actor.id + ', ' + actor.role + ')') : 'system', agency: (actor&&actor.agencyId)||'', action, target, details: details || {} };
    require('fs').appendFileSync(AUDIT_FILE, JSON.stringify(e) + '\n');
  }catch(_){}
}

function sanitizeUser(u){ if(!u) return null; return {id:u.id, username:u.username, firstName:u.firstName||'', lastName:u.lastName||'', role:u.role, email:u.email||'', phone:u.phone||'', avatar_color:u.avatar_color||'#0084FF', home_base:u.home_base||'', shift:u.shift||'', status:u.status||'active', agencyId:u.agencyId||DEFAULT_AGENCY_ID, caps:capsOf(u), isFto:!!u.isFto, must_change_password:!!u.must_change_password,isTrainee:!!u.isTrainee, hidden:isHiddenUser(u), isSuperAdmin:isSuperAdmin(u), position:u.position||'', bio:u.bio||'', avatar_url:u.avatar_url||'', cover_url:u.cover_url||'', privacy:privOf(u)}; } function privOf(u){ var p=(u&&u.privacy)||{}; return {phone:['agency','supervisors','admins'].includes(p.phone)?p.phone:'agency', email:['agency','supervisors','admins'].includes(p.email)?p.email:'agency', wall:p.wall==='none'?'none':'agency'}; } function canSeeContact(viewer,u,field){ if(!viewer||!u) return false; if(String(viewer.id)===String(u.id)) return true; if(isSuperAdmin(viewer)) return true; var lvl=privOf(u)[field]; if(lvl==='agency') return true; if(['admin','agency_admin'].includes(viewer.role)) return true; if(lvl==='supervisors' && viewer.role==='supervisor') return true; return false; } function publicUser(viewer,u){ var o=sanitizeUser(u); if(!canSeeContact(viewer,u,'email')) o.email=''; if(!canSeeContact(viewer,u,'phone')) o.phone=''; if(!viewer||(String(viewer.id)!==String(u.id)&&!hasPerm(viewer,'users.manage'))){ delete o.must_change_password; delete o.caps; delete o.isSuperAdmin; delete o.hidden; } return o; }
// ---- Roles: member < dispatcher < supervisor < agency_admin < admin (Site Admin). FTO and Trainee are tick boxes, not roles. ----
const ROLE_CAPS={};
ROLE_CAPS.member=['users.view','crew.view'];
ROLE_CAPS.dispatcher=ROLE_CAPS.member.concat(['crew.assign','dispatch.manage','events.manage']);
ROLE_CAPS.supervisor=ROLE_CAPS.dispatcher.concat(['users.manage','coverage.manage','holidays.manage','training.manage']);
ROLE_CAPS.agency_admin=ROLE_CAPS.supervisor.concat(['features.manage','agency.manage']);
ROLE_CAPS.admin=ROLE_CAPS.agency_admin.concat(['site.manage']);
const ROLE_IDS=['member','dispatcher','supervisor','agency_admin','admin'];
function capsOf(u){ return (u&&ROLE_CAPS[String(u.role||'').toLowerCase()])||[]; }
function hasPerm(user, perm){ if(!user) return false; if(String(user.role||'').toLowerCase()==='admin') return true; return capsOf(user).includes(perm); }
function __roleFix(u){ var r=String(u.role||'').toLowerCase(); var ch=false; if(r==='viewer'){ u.role='member'; ch=true; } else if(r==='fto'){ u.role='member'; u.isFto=true; ch=true; } if('permissions' in u){ delete u.permissions; ch=true; } return ch; }
function adminUser(u){ var o=sanitizeUser(u); o.employment_status=u.employment_status||'active'; o.employment_status_date=u.employment_status_date||''; o.employment_note=u.employment_note||''; return o; }
function requirePerm(perm){ return (req,res,next)=>{ if(!hasPerm(req.user, perm)) return res.status(403).json({ok:false,msg:'No permission: '+perm}); next(); }; }
USERS.forEach(u=>{ __roleFix(u); if(!u.status) u.status='active';
    // Normalize legacy UPPERCASE roles from bolt-on profile system
    var _rm={USER:'member',ADMIN:'admin',SUPERADMIN:'admin',VIEWER:'member',DISPATCHER:'dispatcher',FTO:'fto',SUPERVISOR:'supervisor'};
    if(_rm[u.role]) u.role=_rm[u.role]; __roleFix(u);
    var _sm={ACTIVE:'active',INACTIVE:'inactive',SUSPENDED:'inactive'};
    if(_sm[u.status]) u.status=_sm[u.status]; if(u.status==='suspended') u.status='inactive'; if(!u.avatar_color) u.avatar_color='#0084FF'; if(!u.home_base) u.home_base=''; if(u.must_change_password===undefined) u.must_change_password=false; });


const __loginFails=new Map();
app.post('/api/login',async(req,res)=>{
  try{
    const {username,password}=req.body||{};const _ip=String(req.headers['x-forwarded-for']||req.ip||'').split(',')[0].trim(); const _lk=_ip+'|'+String(username||'').toLowerCase(); const _uk='user|'+String(username||'').toLowerCase(); const _lf=__loginFails.get(_lk); const _uf=__loginFails.get(_uk); if((_lf&&_lf.until>Date.now())||(_uf&&_uf.until>Date.now())) return res.status(429).json({ok:false,msg:'Too many failed logins - try again in a few minutes'});
    const f=USERS.find(u=>u.username.toLowerCase()===(username||'').trim().toLowerCase());
    if(!f || !checkPassword(f, password)){ const _e=__loginFails.get(_lk)||{n:0,until:0}; _e.n++; if(_e.n>=10){ _e.until=Date.now()+15*60*1000; _e.n=0; } __loginFails.set(_lk,_e); const _ue=__loginFails.get(_uk)||{n:0,until:0}; _ue.n++; if(_ue.n>=30){ _ue.until=Date.now()+15*60*1000; _ue.n=0; } __loginFails.set(_uk,_ue); return res.json({ok:false,msg:'Invalid login'}); } __loginFails.delete(_lk);
  if(f.status==='inactive') return res.json({ok:false,msg:'Account deactivated'}); var _lbr=agencyBlockReason(sanitizeUser(f)); if(_lbr) return res.json({ok:false,msg:_lbr,agencyBlocked:true});
  if(!String(f.password||'').startsWith('$2')){ f.password=hashPw(password); saveData().catch(()=>{}); }
    const _mg=await mfaGate(f,req.body||{}); if(_mg) return res.json(_mg);
    const token=jwt.sign({id:f.id,username:f.username,role:f.role,m:1},JWT_SECRET,{expiresIn:'12h'});
    var _ag={...getAgencyForReq({user:sanitizeUser(f),headers:{}})}; delete _ag.stripeCustomerId; delete _ag.stripeSubscriptionId; delete _ag.billingEmail; res.json({ok:true,token,user:sanitizeUser(f),agency:_ag});
  }catch(e){ res.json({ok:false,msg:'Login error: '+e.message}); }
});

// --- AGENCY HELPERS (Phase 2) ---
function agencyOf(req){ return (req.user && req.user.agencyId) || DEFAULT_AGENCY_ID; }
function itemAgency(x){ return (x && x.agencyId) || DEFAULT_AGENCY_ID; }
function inAgency(x, aid){ return itemAgency(x) === aid; }
function filterAgency(list, aid){ return (list||[]).filter(x=>inAgency(x, aid)); }
function getSafetyFor(aid){ try{ if(typeof safetyMessagesByAgency!=='undefined' && safetyMessagesByAgency[aid]) return safetyMessagesByAgency[aid]; }catch(e){} if(safetyMessage && (!safetyMessage.agencyId || safetyMessage.agencyId===aid)) return safetyMessage; return {text:'',level:'INFO'}; }
function filterUnitStatuses(aid){ const out={}; Object.keys(unitStatuses||{}).forEach(k=>{ const v=unitStatuses[k]; if(!v || !v.agencyId || v.agencyId===aid) out[k]=v; }); return out; }

const _tvIdRe=/^[0-9a-f-]{36}$/i;
app.get('/api/tv-displays',auth,requirePerm('agency.manage'),async(req,res)=>{ try{ const r=await pgPool.query('SELECT id,name,created_at,last_seen FROM tv_displays WHERE agency_id=$1 AND revoked_at IS NULL ORDER BY created_at',[req.user.agencyId||DEFAULT_AGENCY_ID]); res.json({ok:true,displays:r.rows}); }catch(e){ res.status(500).json({ok:false,msg:'Could not load TV displays'}); } });
app.post('/api/tv-displays',auth,requirePerm('agency.manage'),async(req,res)=>{ try{ const name=String((req.body||{}).name||'').trim().slice(0,60); if(!name) return res.json({ok:false,msg:'Give the display a name'}); const key=tvNewKey(); const r=await pgPool.query('INSERT INTO tv_displays (agency_id,name,key_hash,created_by) VALUES ($1,$2,$3,$4) RETURNING id',[req.user.agencyId||DEFAULT_AGENCY_ID,name,tvHash(key),String(req.user.username||'')]); res.json({ok:true,id:r.rows[0].id,key}); }catch(e){ res.status(500).json({ok:false,msg:'Could not add display'}); } });
app.post('/api/tv-displays/:id/reset',auth,requirePerm('agency.manage'),async(req,res)=>{ try{ if(!_tvIdRe.test(req.params.id)) return res.json({ok:false,msg:'Bad id'}); const key=tvNewKey(); const r=await pgPool.query('UPDATE tv_displays SET key_hash=$1,last_seen=NULL WHERE id=$2 AND agency_id=$3 AND revoked_at IS NULL RETURNING id',[tvHash(key),req.params.id,req.user.agencyId||DEFAULT_AGENCY_ID]); if(!r.rows.length) return res.json({ok:false,msg:'Display not found'}); res.json({ok:true,id:r.rows[0].id,key}); }catch(e){ res.status(500).json({ok:false,msg:'Could not reset link'}); } });
app.delete('/api/tv-displays/:id',auth,requirePerm('agency.manage'),async(req,res)=>{ try{ if(!_tvIdRe.test(req.params.id)) return res.json({ok:false,msg:'Bad id'}); await pgPool.query('UPDATE tv_displays SET revoked_at=now() WHERE id=$1 AND agency_id=$2 AND revoked_at IS NULL',[req.params.id,req.user.agencyId||DEFAULT_AGENCY_ID]); res.json({ok:true}); }catch(e){ res.status(500).json({ok:false,msg:'Could not remove display'}); } });
/* ---- Two-step sign-in. Every account needs a code after the password: an authenticator app or an emailed code. ---- */
const MFA_KEYBUF=require('crypto').createHash('sha256').update('emsboard-mfa|'+(process.env.MFA_KEY||('derived|'+String(JWT_SECRET||'')))).digest();
const __mfaRevokedAt=new Map();
function mfaEnc(t){ const c=require('crypto'), iv=c.randomBytes(12), k=c.createCipheriv('aes-256-gcm',MFA_KEYBUF,iv), ct=Buffer.concat([k.update(String(t),'utf8'),k.final()]); return Buffer.concat([iv,k.getAuthTag(),ct]).toString('base64'); }
function mfaDec(b){ const c=require('crypto'), raw=Buffer.from(String(b),'base64'), k=c.createDecipheriv('aes-256-gcm',MFA_KEYBUF,raw.subarray(0,12)); k.setAuthTag(raw.subarray(12,28)); return Buffer.concat([k.update(raw.subarray(28)),k.final()]).toString('utf8'); }
function mfaHash(v){ return require('crypto').createHmac('sha256',MFA_KEYBUF).update(String(v)).digest('hex'); }
function mfaSame(a,b){ a=Buffer.from(String(a)); b=Buffer.from(String(b)); return a.length===b.length&&require('crypto').timingSafeEqual(a,b); }
const __B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf){ let bits='',out=''; for(const x of buf) bits+=x.toString(2).padStart(8,'0'); for(let i=0;i<bits.length;i+=5) out+=__B32[parseInt(bits.slice(i,i+5).padEnd(5,'0'),2)]; return out; }
function b32dec(str){ let bits=''; for(const ch of String(str).replace(/=+$/,'').toUpperCase()){ const v=__B32.indexOf(ch); if(v>=0) bits+=v.toString(2).padStart(5,'0'); } const out=[]; for(let i=0;i+8<=bits.length;i+=8) out.push(parseInt(bits.slice(i,i+8),2)); return Buffer.from(out); }
function totpAt(secret,step){ const c=require('crypto'), b=Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h=c.createHmac('sha1',secret).update(b).digest(), o=h[h.length-1]&15, n=((h[o]&127)<<24)|(h[o+1]<<16)|(h[o+2]<<8)|h[o+3]; return String(n%1000000).padStart(6,'0'); }
function totpCheck(secret,code,lastStep){ const now=Math.floor(Date.now()/30000); for(const d of [0,-1,1]){ const st=now+d; if(st<=lastStep) continue; if(mfaSame(totpAt(secret,st),code)) return st; } return 0; }
let __mfaCfgCache=null,__mfaCfgAt=0;
async function mfaCfg(){ if(__mfaCfgCache&&Date.now()-__mfaCfgAt<15000) return __mfaCfgCache; let r=null; try{ r=(await pgPool.query('SELECT * FROM security_settings WHERE id=1')).rows[0]; }catch(e){} __mfaCfgCache=r||{trust_days:30,max_attempts:5,lockout_minutes:10,email_code_minutes:10,recovery_code_count:10,issuer:'EMSBoard',required:true,reset_enabled:true,reset_minutes:15,reset_per_account_hour:3,reset_per_ip_hour:10}; __mfaCfgAt=Date.now(); return __mfaCfgCache; }
function mfaEmailOk(u){ return !!(SMTP_CONFIG.host&&SMTP_CONFIG.user&&SMTP_CONFIG.pass&&isRealEmail(u.email)); }
function mfaMask(e){ e=String(e||''); const i=e.indexOf('@'); return i<1?'':e[0]+'***'+e.slice(i); }
function mfaChallengeUser(t){ try{ const d=jwt.verify(String(t||''),JWT_SECRET); if(d.ch!==1) return null; const u=USERS.find(x=>x.id===d.id); return (u&&u.status!=='inactive')?u:null; }catch(e){ return null; } }
function mfaActor(u){ return sanitizeUser(u); }
function mfaPayload(f,token,extra){ var _ag={...getAgencyForReq({user:sanitizeUser(f),headers:{}})}; delete _ag.stripeCustomerId; delete _ag.stripeSubscriptionId; delete _ag.billingEmail; return Object.assign({ok:true,token,user:sanitizeUser(f),agency:_ag},extra||{}); }
function mfaToken(f){ return jwt.sign({id:f.id,username:f.username,role:f.role,m:1},JWT_SECRET,{expiresIn:'12h'}); }
async function mfaLocked(uid){ const r=(await pgPool.query('SELECT locked_until FROM user_mfa WHERE user_id=$1',[uid])).rows[0]; return (r&&r.locked_until&&new Date(r.locked_until)>new Date())?Math.max(1,Math.ceil((new Date(r.locked_until)-Date.now())/60000)):0; }
async function mfaFail(uid,cfg){ await pgPool.query("UPDATE user_mfa SET locked_until=CASE WHEN failed_count+1>=$2 THEN now()+make_interval(mins=>$3::int) ELSE locked_until END, failed_count=CASE WHEN failed_count+1>=$2 THEN 0 ELSE failed_count+1 END WHERE user_id=$1",[uid,cfg.max_attempts,cfg.lockout_minutes]); }
async function mfaSendEmailCode(u,cfg){
  const last=(await pgPool.query('SELECT created_at FROM mfa_email_codes WHERE user_id=$1 ORDER BY id DESC LIMIT 1',[u.id])).rows[0];
  if(last&&Date.now()-new Date(last.created_at)<30000) return {ok:false,msg:'Wait a few seconds before asking for another code'};
  const code=String(require('crypto').randomInt(0,1000000)).padStart(6,'0');
  await pgPool.query("DELETE FROM mfa_email_codes WHERE created_at<now()-interval '1 day'");
  await pgPool.query('UPDATE mfa_email_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[u.id]);
  await pgPool.query('INSERT INTO mfa_email_codes (user_id,code_hash,expires_at) VALUES ($1,$2,now()+make_interval(mins=>$3::int))',[u.id,mfaHash(code),cfg.email_code_minutes]);
  try{ await getMailer().sendMail({from:SMTP_CONFIG.from,to:u.email,subject:cfg.issuer+' sign-in code: '+code,text:'Your '+cfg.issuer+' sign-in code is '+code+'.\n\nIt works once and expires in '+cfg.email_code_minutes+' minutes. If you did not try to sign in, change your password.'}); return {ok:true}; }
  catch(e){ console.error('[MFA-EMAIL] send failed:',e.message); return {ok:false,msg:'We could not send the email. Try again, or use a recovery code.'}; }
}
// Checks a code for this person. pending=true checks the method being set up; otherwise the active method (or a recovery code).
async function mfaCheck(u,code,pending){
  const cfg=await mfaCfg(), lk=await mfaLocked(u.id); if(lk) return {ok:false,msg:'Too many wrong codes. Try again in '+lk+' minute'+(lk===1?'':'s')+'.'};
  const m=(await pgPool.query('SELECT * FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(!m) return {ok:false,msg:'Two-step sign-in is not set up yet'};
  const method=pending?m.pending_method:m.method, enc=pending?m.pending_secret_enc:m.secret_enc; code=String(code||'').trim(); const digits=code.replace(/\s/g,''); let good=false, how='';
  if(/^\d{6}$/.test(digits)){
    if(method==='totp'&&enc){ const st=totpCheck(b32dec(mfaDec(enc)),digits,Number(m.last_step)||0); if(st){ good=true; how='app'; await pgPool.query('UPDATE user_mfa SET last_step=$2 WHERE user_id=$1',[u.id,st]); } }
    else if(method==='email'){ const r=(await pgPool.query('SELECT * FROM mfa_email_codes WHERE user_id=$1 AND used_at IS NULL AND expires_at>now() ORDER BY id DESC LIMIT 1',[u.id])).rows[0];
      if(r){ if(mfaSame(mfaHash(digits),r.code_hash)){ good=true; how='email'; await pgPool.query('UPDATE mfa_email_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[u.id]); } else await pgPool.query('UPDATE mfa_email_codes SET attempts=attempts+1, used_at=CASE WHEN attempts+1>=$2 THEN now() ELSE used_at END WHERE id=$1',[r.id,cfg.max_attempts]); } }
  } else if(!pending){ const norm=code.toLowerCase().replace(/[^a-z0-9]/g,''); if(norm.length===10){ const r=await pgPool.query('UPDATE mfa_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING id',[u.id,mfaHash(norm)]); if(r.rows.length){ good=true; how='recovery'; } } }
  if(good){ await pgPool.query('UPDATE user_mfa SET failed_count=0, locked_until=NULL WHERE user_id=$1',[u.id]); return {ok:true,how}; }
  await mfaFail(u.id,cfg); return {ok:false,msg:'That code is not right'};
}
function mfaNewRecovery(n){ const al='abcdefghjkmnpqrstuvwxyz23456789', c=require('crypto'); return Array.from({length:n},()=>{ let x=''; for(let i=0;i<10;i++) x+=al[c.randomInt(al.length)]; return x; }); }
async function mfaStoreRecovery(uid,codes){ await pgPool.query('DELETE FROM mfa_recovery_codes WHERE user_id=$1',[uid]); for(const c of codes) await pgPool.query('INSERT INTO mfa_recovery_codes (user_id,code_hash) VALUES ($1,$2)',[uid,mfaHash(c)]); }
const mfaShow=c=>c.slice(0,5)+'-'+c.slice(5);
async function mfaTrust(uid,cfg,ua){ if(!(cfg.trust_days>0)) return null; const t=require('crypto').randomBytes(32).toString('base64url'); await pgPool.query('INSERT INTO mfa_trusted_devices (user_id,token_hash,label,expires_at) VALUES ($1,$2,$3,now()+make_interval(days=>$4::int))',[uid,mfaHash(t),String(ua||'').slice(0,120),cfg.trust_days]); return t; }
// Called by the password login. Returns null when the person may sign in now (trusted device), otherwise the next step.
async function mfaGate(f,body){
  const cfg=await mfaCfg(); if(cfg.required===false) return null; const m=(await pgPool.query('SELECT * FROM user_mfa WHERE user_id=$1',[f.id])).rows[0], ch=jwt.sign({id:f.id,ch:1},JWT_SECRET,{expiresIn:'10m'});
  const base={ok:true,challenge:ch,trustDays:cfg.trust_days>0?cfg.trust_days:0};
  if(!m||!m.confirmed) return Object.assign(base,{mfa:'setup',emailOk:mfaEmailOk(f),email:mfaMask(f.email)});
  const t=String(body.trustToken||''); if(t&&cfg.trust_days>0){ const r=await pgPool.query('SELECT id FROM mfa_trusted_devices WHERE user_id=$1 AND token_hash=$2 AND expires_at>now()',[f.id,mfaHash(t)]); if(r.rows.length){ await pgPool.query('UPDATE mfa_trusted_devices SET last_used_at=now() WHERE id=$1',[r.rows[0].id]); return null; } }
  if(m.method==='email'){ const s=await mfaSendEmailCode(f,cfg); base.sent=!!s.ok; if(!s.ok) base.note=s.msg; }
  return Object.assign(base,{mfa:'required',method:m.method,email:m.method==='email'?mfaMask(f.email):''});
}
async function mfaBegin(u,method,res){
  const cfg=await mfaCfg();
  if(method==='totp'){ const sec=b32enc(require('crypto').randomBytes(20));
    await pgPool.query("INSERT INTO user_mfa (user_id,pending_method,pending_secret_enc) VALUES ($1,'totp',$2) ON CONFLICT (user_id) DO UPDATE SET pending_method='totp', pending_secret_enc=$2",[u.id,mfaEnc(sec)]);
    return res.json({ok:true,secret:sec,uri:'otpauth://totp/'+encodeURIComponent(cfg.issuer+':'+u.username)+'?secret='+sec+'&issuer='+encodeURIComponent(cfg.issuer)+'&algorithm=SHA1&digits=6&period=30'}); }
  if(method==='email'){ if(!mfaEmailOk(u)) return res.json({ok:false,msg:'Email codes are not available for this account. Use an authenticator app.'});
    await pgPool.query("INSERT INTO user_mfa (user_id,pending_method,pending_secret_enc) VALUES ($1,'email',NULL) ON CONFLICT (user_id) DO UPDATE SET pending_method='email', pending_secret_enc=NULL",[u.id]);
    const s=await mfaSendEmailCode(u,cfg); if(!s.ok) return res.json(s); return res.json({ok:true,email:mfaMask(u.email)}); }
  return res.json({ok:false,msg:'Choose an authenticator app or email'});
}
// Moves the method just verified into place and makes a fresh set of recovery codes.
async function mfaActivate(u){ const cfg=await mfaCfg(); await pgPool.query("UPDATE user_mfa SET method=pending_method, secret_enc=pending_secret_enc, pending_method=NULL, pending_secret_enc=NULL, confirmed=true, confirmed_at=now(), failed_count=0, locked_until=NULL WHERE user_id=$1 AND pending_method IS NOT NULL",[u.id]); const codes=mfaNewRecovery(cfg.recovery_code_count); await mfaStoreRecovery(u.id,codes); return codes.map(mfaShow); }
app.post('/api/mfa/setup/begin',async(req,res)=>{ try{ const b=req.body||{}, u=mfaChallengeUser(b.challenge); if(!u) return res.json({ok:false,msg:'Your sign-in timed out. Please start again.',restart:true});
  const m=(await pgPool.query('SELECT confirmed FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(m&&m.confirmed) return res.json({ok:false,msg:'Two-step sign-in is already set up. Sign in with your code.',restart:true});
  await mfaBegin(u,String(b.method||''),res); }catch(e){ res.json({ok:false,msg:'Could not start setup'}); } });
app.post('/api/mfa/setup/confirm',async(req,res)=>{ try{ const b=req.body||{}, u=mfaChallengeUser(b.challenge); if(!u) return res.json({ok:false,msg:'Your sign-in timed out. Please start again.',restart:true});
  const m=(await pgPool.query('SELECT confirmed FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(!m||m.confirmed) return res.json({ok:false,msg:'Start setup again',restart:true});
  const c=await mfaCheck(u,b.code,true); if(!c.ok) return res.json(c);
  const codes=await mfaActivate(u); auditLog(mfaActor(u),'mfa.enrolled',u.username,{});
  const cfg=await mfaCfg(), trust=b.trust===true?await mfaTrust(u.id,cfg,req.headers['user-agent']):null;
  res.json(mfaPayload(u,mfaToken(u),{recoveryCodes:codes,trustToken:trust,trustDays:cfg.trust_days}));
}catch(e){ res.json({ok:false,msg:'Could not finish setup'}); } });
app.post('/api/login/mfa',async(req,res)=>{ try{ const b=req.body||{}, u=mfaChallengeUser(b.challenge); if(!u) return res.json({ok:false,msg:'Your sign-in timed out. Please sign in again.',restart:true});
  const m=(await pgPool.query('SELECT confirmed FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(!m||!m.confirmed) return res.json({ok:false,msg:'Please sign in again',restart:true});
  const c=await mfaCheck(u,b.code,false); if(!c.ok) return res.json(c);
  if(c.how==='recovery') auditLog(mfaActor(u),'mfa.recovery_code_used',u.username,{});
  const cfg=await mfaCfg(), trust=b.trust===true?await mfaTrust(u.id,cfg,req.headers['user-agent']):null;
  const left=(await pgPool.query('SELECT COUNT(*)::int n FROM mfa_recovery_codes WHERE user_id=$1 AND used_at IS NULL',[u.id])).rows[0].n;
  res.json(mfaPayload(u,mfaToken(u),{trustToken:trust,trustDays:cfg.trust_days,recoveryLeft:left,usedRecovery:c.how==='recovery'}));
}catch(e){ res.json({ok:false,msg:'Could not check the code'}); } });
app.post('/api/login/mfa/resend',async(req,res)=>{ try{ const u=mfaChallengeUser((req.body||{}).challenge); if(!u) return res.json({ok:false,msg:'Your sign-in timed out. Please sign in again.',restart:true});
  const m=(await pgPool.query('SELECT method,confirmed,pending_method FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(!m||!((m.confirmed&&m.method==='email')||(!m.confirmed&&m.pending_method==='email'))) return res.json({ok:false,msg:'This account does not use emailed codes'});
  const s=await mfaSendEmailCode(u,await mfaCfg()); res.json(s.ok?{ok:true,msg:'A new code is on its way'}:s);
}catch(e){ res.json({ok:false,msg:'Could not send a code'}); } });
// ---- Managing your own two-step sign-in (signed in, and a current code is needed for changes) ----
const mfaMe=(req,res)=>{ if(req.viewAsBy){ res.status(403).json({ok:false,msg:'Not available while previewing'}); return null; } return USERS.find(x=>x.id===req.user.id)||null; };
app.get('/api/mfa/status',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; const m=(await pgPool.query('SELECT method,confirmed FROM user_mfa WHERE user_id=$1',[u.id])).rows[0], cfg=await mfaCfg();
  const left=(await pgPool.query('SELECT COUNT(*)::int n FROM mfa_recovery_codes WHERE user_id=$1 AND used_at IS NULL',[u.id])).rows[0].n, td=(await pgPool.query('SELECT COUNT(*)::int n FROM mfa_trusted_devices WHERE user_id=$1 AND expires_at>now()',[u.id])).rows[0].n;
  res.json({ok:true,required:cfg.required!==false,enrolled:!!(m&&m.confirmed),method:(m&&m.confirmed)?m.method:'',recoveryLeft:left,trustedDevices:td,trustDays:cfg.trust_days,emailOk:mfaEmailOk(u),email:mfaMask(u.email)}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/mfa/stepup/send',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; const m=(await pgPool.query('SELECT method,confirmed FROM user_mfa WHERE user_id=$1',[u.id])).rows[0]; if(!m||!m.confirmed||m.method!=='email') return res.json({ok:false,msg:'Your sign-in uses an authenticator app. Open it for a code.'}); const s=await mfaSendEmailCode(u,await mfaCfg()); res.json(s.ok?{ok:true,msg:'A code is on its way to '+mfaMask(u.email)}:s); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/mfa/recovery/regenerate',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; const c=await mfaCheck(u,(req.body||{}).code,false); if(!c.ok) return res.json(c); const cfg=await mfaCfg(), codes=mfaNewRecovery(cfg.recovery_code_count); await mfaStoreRecovery(u.id,codes); auditLog(mfaActor(u),'mfa.recovery_regenerated',u.username,{}); res.json({ok:true,recoveryCodes:codes.map(mfaShow)}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/mfa/switch/begin',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; const b=req.body||{}, c=await mfaCheck(u,b.code,false); if(!c.ok) return res.json(c); await mfaBegin(u,String(b.method||''),res); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/mfa/switch/confirm',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; const c=await mfaCheck(u,(req.body||{}).code,true); if(!c.ok) return res.json(c); const codes=await mfaActivate(u); await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[u.id]); auditLog(mfaActor(u),'mfa.method_changed',u.username,{}); res.json({ok:true,recoveryCodes:codes}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/mfa/trusted/revoke',auth,async(req,res)=>{ try{ const u=mfaMe(req,res); if(!u) return; await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[u.id]); res.json({ok:true,msg:'Every trusted device will ask for a code again.'}); }catch(e){ res.json({ok:false,msg:e.message}); } });
// ---- Admins ----
app.get('/api/admin/mfa-status',auth,async(req,res)=>{ try{ if(!hasPerm(req.user,'users.manage')) return res.status(403).json({ok:false,msg:'Not allowed'}); const r=await pgPool.query('SELECT user_id,method FROM user_mfa WHERE confirmed'); const mine=new Set(USERS.filter(u=>isSuperAdmin(req.user)||inAgency(u,agencyOf(req))).map(u=>u.id)); res.json({ok:true,users:r.rows.filter(x=>mine.has(x.user_id)).map(x=>({id:x.user_id,method:x.method}))}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/admin/users/:id/mfa/reset',auth,async(req,res)=>{ try{
  if(!hasPerm(req.user,'users.manage')) return res.status(403).json({ok:false,msg:'Not allowed'});
  const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'});
  if(!isSuperAdmin(req.user)&&!inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'});
  if(u.id===req.user.id) return res.json({ok:false,msg:'Ask another administrator to reset your two-step sign-in'});
  if(String(u.role||'').toLowerCase()==='admin'&&!isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can reset a Site Admin'});
  await pgPool.query('DELETE FROM user_mfa WHERE user_id=$1',[u.id]); await pgPool.query('DELETE FROM mfa_recovery_codes WHERE user_id=$1',[u.id]); await pgPool.query('DELETE FROM mfa_email_codes WHERE user_id=$1',[u.id]); await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[u.id]);
  __mfaRevokedAt.set(u.id,Date.now()); auditLog(req.user,'mfa.reset',u.username,{id:u.id});
  res.json({ok:true,msg:'Two-step sign-in was reset for '+(((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username)+'. They will set it up again at their next sign-in.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.get('/api/security-settings',auth,async(req,res)=>{ try{ if(!hasPerm(req.user,'users.manage')) return res.status(403).json({ok:false,msg:'Not allowed'}); const c=await mfaCfg(); res.json({ok:true,settings:{trustDays:c.trust_days,maxAttempts:c.max_attempts,lockoutMinutes:c.lockout_minutes,emailCodeMinutes:c.email_code_minutes,recoveryCodeCount:c.recovery_code_count,issuer:c.issuer,required:c.required!==false,resetEnabled:c.reset_enabled!==false,resetMinutes:c.reset_minutes||15,resetPerAccountHour:c.reset_per_account_hour||3,resetPerIpHour:c.reset_per_ip_hour||10},canEdit:isSuperAdmin(req.user)}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/security-settings',auth,async(req,res)=>{ try{ if(!isSuperAdmin(req.user)) return res.status(403).json({ok:false,msg:'Only a Site Admin can change these'}); const b=req.body||{}, n=(v,lo,hi)=>{ v=parseInt(v,10); return Number.isInteger(v)&&v>=lo&&v<=hi?v:null; };
  const f={trust_days:n(b.trustDays,0,90),max_attempts:n(b.maxAttempts,3,10),lockout_minutes:n(b.lockoutMinutes,1,120),email_code_minutes:n(b.emailCodeMinutes,5,30),recovery_code_count:n(b.recoveryCodeCount,6,16),reset_minutes:n(b.resetMinutes,5,60),reset_per_account_hour:n(b.resetPerAccountHour,1,10),reset_per_ip_hour:n(b.resetPerIpHour,1,50)}, issuer=String(b.issuer||'').trim().slice(0,40); if(typeof b.required!=='boolean') return res.json({ok:false,msg:'Choose whether two-step sign-in is required'}); if(typeof b.resetEnabled!=='boolean') return res.json({ok:false,msg:'Choose whether password reset by email is on'});
  if(Object.values(f).some(v=>v===null)||!issuer) return res.json({ok:false,msg:'Check the numbers: trust 0-90 days, attempts 3-10, lockout 1-120 minutes, email code 5-30 minutes, recovery codes 6-16, reset code 5-60 minutes, reset requests 1-10 per account and 1-50 per address'});
  await pgPool.query('UPDATE security_settings SET trust_days=$1,max_attempts=$2,lockout_minutes=$3,email_code_minutes=$4,recovery_code_count=$5,issuer=$6,required=$7,reset_enabled=$8,reset_minutes=$9,reset_per_account_hour=$10,reset_per_ip_hour=$11 WHERE id=1',[f.trust_days,f.max_attempts,f.lockout_minutes,f.email_code_minutes,f.recovery_code_count,issuer,b.required,b.resetEnabled,f.reset_minutes,f.reset_per_account_hour,f.reset_per_ip_hour]); __mfaCfgCache=null; auditLog(req.user,'security.settings',issuer,Object.assign({required:b.required},f)); res.json({ok:true,msg:'Saved'}); }catch(e){ res.json({ok:false,msg:e.message}); } });
/* ---- Forgot password. A 6-digit code is emailed; the code plus the account sets a new password. Limits and lifetime are in Settings (security_settings). ---- */
const __RESET_SENT='If an account matches and has an email address on file, a code is on its way. It can take a minute. If nothing arrives, ask your supervisor or administrator to reset your password.';
const __RESET_OFF='Password reset by email is not available. Ask your supervisor or administrator to reset your password.';
const __RESET_BAD='That code is wrong or has expired. Check it, or ask for a new one.';
function __resetFind(ident){ ident=String(ident||'').trim().toLowerCase(); if(!ident||ident.length>120) return null; const act=USERS.filter(u=>u.status!=='inactive');
  const byName=act.filter(u=>String(u.username||'').toLowerCase()===ident); if(byName.length===1) return byName[0];
  const byMail=act.filter(u=>isRealEmail(u.email)&&String(u.email).trim().toLowerCase()===ident); return byMail.length===1?byMail[0]:null; }
function __resetIp(req){ return String(req.headers['cf-connecting-ip']||req.headers['x-forwarded-for']||req.ip||'').split(',')[0].trim().slice(0,64); }
function __resetEsc(v){ return String(v==null?'':v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
app.post('/api/password/forgot',async(req,res)=>{ try{
  const cfg=await mfaCfg(); if(cfg.reset_enabled===false) return res.json({ok:false,msg:__RESET_OFF});
  if(!SMTP_CONFIG.enabled||!SMTP_CONFIG.host) return res.json({ok:false,msg:'Email is not set up on this site, so a code cannot be sent. Ask your supervisor or administrator to reset your password.'});
  const ip=__resetIp(req), u=__resetFind((req.body||{}).identifier);
  try{ await pgPool.query("DELETE FROM password_resets WHERE created_at < now() - interval '2 days'"); }catch(e){}
  const ipN=(await pgPool.query("SELECT COUNT(*)::int n FROM password_resets WHERE ip=$1 AND created_at > now() - interval '1 hour'",[ip])).rows[0].n;
  if(ipN>=(cfg.reset_per_ip_hour||10)) return res.status(429).json({ok:false,msg:'Too many requests. Try again in an hour, or ask your supervisor or administrator to reset your password.'});
  const note=()=>pgPool.query('INSERT INTO password_resets (ip,expires_at) VALUES ($1,now())',[ip]);
  if(!u||!isRealEmail(u.email)){ await note(); return res.json({ok:true,msg:__RESET_SENT}); }
  const uN=(await pgPool.query("SELECT COUNT(*)::int n FROM password_resets WHERE user_id=$1 AND sent AND created_at > now() - interval '1 hour'",[u.id])).rows[0].n;
  if(uN>=(cfg.reset_per_account_hour||3)){ await note(); return res.json({ok:true,msg:__RESET_SENT}); }
  const code=String(require('crypto').randomInt(0,1000000)).padStart(6,'0'), mins=cfg.reset_minutes||15;
  await pgPool.query('UPDATE password_resets SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[u.id]);
  const id=(await pgPool.query('INSERT INTO password_resets (user_id,ip,code_hash,sent,expires_at) VALUES ($1,$2,$3,true,now()+make_interval(mins=>$4::int)) RETURNING id',[u.id,ip,mfaHash(code),mins])).rows[0].id;
  const nm=u.firstName||u.username;
  sendMail(u.email,'Your EMSBoard password reset code','Hi '+nm+',\n\nYour EMSBoard password reset code is '+code+'.\nIt works once and expires in '+mins+' minutes.\n\nIf you did not ask for this, ignore this email. Your password has not changed.',
    '<p>Hi '+__resetEsc(nm)+',</p><p>Your EMSBoard password reset code is:</p><p style="font-size:26px;font-weight:700;letter-spacing:4px">'+code+'</p><p>It works once and expires in '+mins+' minutes.</p><p>If you did not ask for this, ignore this email. Your password has not changed.</p>')
    .catch(e=>{ console.error('[password-reset] email failed:',e.message); pgPool.query('UPDATE password_resets SET used_at=now() WHERE id=$1',[id]).catch(()=>{}); });
  auditLog(u,'user.password_reset_requested',u.username,{id:u.id});
  res.json({ok:true,msg:__RESET_SENT}); }catch(e){ console.error('[password-reset]',e.message); res.json({ok:false,msg:'Could not start a reset. Try again, or ask your supervisor or administrator.'}); } });
app.post('/api/password/reset',async(req,res)=>{ try{
  const cfg=await mfaCfg(); if(cfg.reset_enabled===false) return res.json({ok:false,msg:__RESET_OFF});
  const b=req.body||{}, u=__resetFind(b.identifier), code=String(b.code||'').replace(/\D/g,''), pw=String(b.newPassword==null?'':b.newPassword);
  if(!u||code.length!==6) return res.json({ok:false,msg:__RESET_BAD});
  const row=(await pgPool.query('SELECT * FROM password_resets WHERE user_id=$1 AND sent AND used_at IS NULL AND expires_at>now() ORDER BY id DESC LIMIT 1',[u.id])).rows[0];
  if(!row) return res.json({ok:false,msg:__RESET_BAD});
  if(!mfaSame(mfaHash(code),row.code_hash)){ await pgPool.query('UPDATE password_resets SET attempts=attempts+1, used_at=CASE WHEN attempts+1>=$2 THEN now() ELSE used_at END WHERE id=$1',[row.id,cfg.max_attempts||5]); return res.json({ok:false,msg:__RESET_BAD}); }
  if(pw.length<8) return res.json({ok:false,msg:'New password must be 8 or more characters'});
  if(pw.length>200) return res.json({ok:false,msg:'That password is too long'});
  const used=await pgPool.query('UPDATE password_resets SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id',[row.id]); if(!used.rows.length) return res.json({ok:false,msg:__RESET_BAD});
  u.password=hashPw(pw); u.must_change_password=false; await saveData();
  try{ await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[u.id]); }catch(e){}
  __mfaRevokedAt.set(u.id,Date.now());
  const nm=String(u.username||'').toLowerCase(); for(const k of Array.from(__loginFails.keys())) if(k===('user|'+nm)||k.endsWith('|'+nm)) __loginFails.delete(k);
  auditLog(u,'user.password_reset_by_email',u.username,{id:u.id});
  if(isRealEmail(u.email)&&SMTP_CONFIG.enabled) sendMail(u.email,'Your EMSBoard password was changed','Hi '+(u.firstName||u.username)+',\n\nYour EMSBoard password was just changed using a reset code. If this was not you, tell your supervisor or administrator right away.','<p>Hi '+__resetEsc(u.firstName||u.username)+',</p><p>Your EMSBoard password was just changed using a reset code.</p><p>If this was not you, tell your supervisor or administrator right away.</p>').catch(()=>{});
  res.json({ok:true,msg:'Password changed. Sign in with your new password.'}); }catch(e){ console.error('[password-reset]',e.message); res.json({ok:false,msg:'Could not change the password. Try again.'}); } });
app.get('/api/dashboard',auth,async(req,res)=>{
  const cleanPasses=passes.filter(p=>String(p.agencyId||DEFAULT_AGENCY_ID)===String(agencyOf(req))).map(p=>({name:safeStr(p.name,''),description:safeStr(p.description,''),status:safeStr(p.status,'CLEAR'),source:safeStr(p.source,'')}));
  const _aid=agencyOf(req); let _myShifts=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND NOT draft ORDER BY date, time',[String(_aid)]); _myShifts=_r.rows.map(pgShiftToJson); }catch(e){ _myShifts=filterAgency(shifts,_aid); } try{ annotateNeeds(_myShifts,_aid); }catch(e){} let _myEvents=[];
    try{ _myEvents=await pgGetEvents(_aid); }catch(e){ _myEvents=filterAgency(events,_aid); } const _myFleet=filterAgency(fleetUnits,_aid); res.json({ok:true,user:req.user,passes:cleanPasses,roadSite:roadSiteFor(_aid),weather:(weatherByAgency[_aid]||weather),shifts:_myShifts,safetyMessage:getSafetyFor(_aid),events:_myEvents,unitStatuses:filterUnitStatuses(_aid),fleetUnits:_myFleet,crewMin:{ambulance:crewMinFor(_aid,{type:'AMBULANCE'}),wheelchair:crewMinFor(_aid,{type:'WHEELCHAIR'})},lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,lastCalSyncMsg,serverTime:agencyTime()});
});


app.get('/api/events',auth,async(req,res)=>res.json({ok:true,events:await pgGetEvents(agencyOf(req)), lastCalSync, lastCalSyncMsg}));
app.post('/api/events',auth,canPerm('events.manage'),async(req,res)=>{
  const {title,date,time,type,notes}=req.body||{};
  if(!title || !date) return res.json({ok:false,msg:'Title + date required'});
  const ev=await pgInsertEvent({title:String(title).trim().slice(0,120), date:String(date).slice(0,10), time:String(time||'09:00').slice(0,5), type:type||'GENERAL', notes:String(notes||'').slice(0,500), source:'local', createdBy:req.user.username, agencyId:agencyOf(req)}); try{ createNotification('event_new','New Event: '+ev.title, ev.date+' '+(ev.time||''), {target:'all', relatedId:ev.id, agencyId:ev.agencyId||agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:'Event added', event:ev});
});
app.put('/api/events/:id',auth,canPerm('events.manage'),async(req,res)=>{ const id=+req.params.id; let ev=null; try{ const r=await pgPool.query('SELECT * FROM events WHERE id=$1',[id]); ev=pgEventToJson(r.rows[0]); }catch(e){} if(!ev){ const i=events.findIndex(e=>e.id===id); if(i!==-1) ev=events[i]; } if(!ev || !inAgency(ev,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); if(ev.source==='google') return res.json({ok:false,msg:'Google events must be edited in Google Calendar, then Sync'}); if(ev.source==='microsoft' || ev.source==='outlook') return res.json({ok:false,msg:'Outlook events must be edited in Outlook, then Sync'}); const {title,date,time,type,notes}=req.body||{}; const upd={title:title?String(title).trim().slice(0,120):ev.title, date:date?String(date).slice(0,10):ev.date, time:time!==undefined?String(time).slice(0,5):ev.time, type:type||ev.type, notes:notes!==undefined?String(notes).slice(0,500):ev.notes, updatedBy:req.user.username, updatedAt:new Date().toISOString()}; try{ const r=await pgPool.query(`UPDATE events SET title=$2,date=$3,time=$4,type=$5,notes=$6,updated_by=$7,updated_at=$8 WHERE id=$1 RETURNING *`,[id,upd.title,upd.date,upd.time,upd.type,upd.notes,upd.updatedBy,upd.updatedAt]); ev=pgEventToJson(r.rows[0]); }catch(e){ Object.assign(ev,upd); } try{ createNotification('event_changed','Event Updated: '+ev.title, ev.date+' '+(ev.time||''), {target:'all', relatedId:ev.id, agencyId:ev.agencyId||agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:'Event updated',event:ev}); });
app.delete('/api/events/:id',auth,canPerm('events.manage'),async(req,res)=>{ const id=+req.params.id; let ev=null; try{ const r=await pgPool.query('SELECT * FROM events WHERE id=$1',[id]); ev=pgEventToJson(r.rows[0]); }catch(e){} if(!ev){ const i=events.findIndex(e=>e.id===+req.params.id); if(i!==-1) ev=events[i]; } if(!ev || !inAgency(ev,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); if(ev.source==='google') return res.json({ok:false,msg:'Google events must be deleted in Google Calendar, then Sync'}); if(ev.source==='microsoft' || ev.source==='outlook') return res.json({ok:false,msg:'Outlook events must be deleted in Outlook, then Sync'}); try{ await pgPool.query('DELETE FROM events WHERE id=$1',[id]); }catch(e){ const i=events.findIndex(e=>e.id===id); if(i!==-1) events.splice(i,1); } try{ createNotification('event_deleted','Event Deleted', 'Event ID '+req.params.id+' deleted', {target:'all', relatedId:parseInt(req.params.id), agencyId:ev.agencyId||agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:`Deleted ${ev.title}`}); });
// ADMIN ONLY - Calendar Sync
// --- INCIDENT REPORTS ---
function incRow(r){ return {id:r.id,agencyId:r.agency,title:r.title,date:r.date,time:r.time,location:r.location,type:r.type,severity:r.severity,peopleInvolved:r.people_involved,description:r.description,actionsTaken:r.actions_taken,reporter:r.reporter,reporterId:r.reporter_id,reporterName:r.reporter_name,status:r.status,adminNotes:r.admin_notes,assignedTo:r.assigned_to,assignedName:r.assigned_name,createdAt:r.created_at,updatedAt:r.updated_at,resolvedAt:r.resolved_at}; }
app.get('/api/incidents', auth, async (req, res) => {
  try{
    const isPriv = ['admin','agency_admin','supervisor','dispatcher'].includes((req.user.role||'').toLowerCase());
    const r = isPriv ? await pgPool.query('SELECT * FROM incidents WHERE agency=$1 ORDER BY created_at DESC, id DESC LIMIT 500',[String(agencyOf(req))]) : await pgPool.query('SELECT * FROM incidents WHERE agency=$1 AND (reporter=$2 OR reporter_id=$3) ORDER BY created_at DESC, id DESC LIMIT 500',[String(agencyOf(req)),String(req.user.username),String(req.user.id)]);
    res.json({ok:true, incidents: r.rows.map(incRow)});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});
app.post('/api/incidents', auth, async (req, res) => {
  try{
    const b = req.body || {};
    if(!b.title && !b.description) return res.json({ok:false, msg:'Title + description required'});
    const q = await pgPool.query('INSERT INTO incidents (agency,title,date,time,location,type,severity,people_involved,description,actions_taken,reporter,reporter_id,reporter_name,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *',[String(agencyOf(req)), String(b.title||'Incident').trim().slice(0,120), String(b.date||new Date().toISOString().slice(0,10)).slice(0,10), String(b.time||'').slice(0,5), String(b.location||'').trim().slice(0,120), String(b.type||'Other').slice(0,60), String(b.severity||'Low').slice(0,20), String(b.peopleInvolved||'').trim().slice(0,500), String(b.description||'').trim().slice(0,5000), String(b.actionsTaken||'').trim().slice(0,2000), req.user.username, String(req.user.id), ((req.user.firstName||'') + ' ' + (req.user.lastName||'')).trim() || req.user.username, 'New']);
    const inc = incRow(q.rows[0]);
    try{
      const emailBody = 'Type: '+inc.type+'\nSeverity: '+inc.severity+'\nLocation: '+inc.location+'\nDate: '+inc.date+' '+inc.time+'\nReporter: '+inc.reporterName+'\nPeople: '+inc.peopleInvolved+'\n\n'+inc.description+'\n\nActions Taken: '+inc.actionsTaken;
      // ONE notification - wrapper fans out email once. Do NOT also call sendEmailNotification here.
      createNotification('incident_new', '[EMSBoard] New Incident: ' + inc.title, emailBody, {target:'coverage', relatedId: inc.id, agencyId:inc.agencyId||agencyOf(req)});
    }catch(e){ console.log('incident notify failed', e.message); }
    res.json({ok:true, msg:'Incident reported', incident: inc});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});
app.put('/api/incidents/:id', auth, async (req, res) => {
  try{
    const isPriv = ['admin','agency_admin','supervisor'].includes((req.user.role||'').toLowerCase());
    if(!isPriv) return res.json({ok:false, msg:'Supervisor+ only'});
    const id=parseInt(req.params.id,10); if(!id) return res.json({ok:false, msg:'Not found'});
    const q0=await pgPool.query('SELECT * FROM incidents WHERE id=$1',[id]); const cur=q0.rows[0];
    if(!cur || (!isSuperAdmin(req.user) && String(cur.agency)!==String(agencyOf(req)))) return res.json({ok:false, msg:'Not found'});
    const b = req.body || {}; let status=cur.status, resolvedAt=cur.resolved_at, notes=cur.admin_notes, at=cur.assigned_to, an=cur.assigned_name;
    if(b.status){ const st=String(b.status).slice(0,40); if(['New','In Review','Resolved'].indexOf(st)<0) return res.json({ok:false,msg:'Bad status'}); if(st==='Resolved'&&cur.status!=='Resolved') resolvedAt=new Date(); if(st!=='Resolved') resolvedAt=null; status=st; }
    if(b.notes!==undefined) notes=String(b.notes).slice(0,2000);
    if(b.assignedTo!==undefined){ at=String(b.assignedTo||'').slice(0,60); an=at?String(b.assignedName||at).slice(0,80):''; }
    const q=await pgPool.query('UPDATE incidents SET status=$2, resolved_at=$3, admin_notes=$4, assigned_to=$5, assigned_name=$6, updated_at=NOW() WHERE id=$1 RETURNING *',[id,status,resolvedAt,notes,at,an]);
    res.json({ok:true, incident: incRow(q.rows[0])});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});

app.get('/api/incidents/trends', auth, async (req, res) => {
  try{
    if(!['admin','agency_admin','supervisor','dispatcher'].includes((req.user.role||'').toLowerCase())) return res.json({ok:false, msg:'Not allowed'});
    const aid=String(agencyOf(req)); let tz=String(req.query.tz||'UTC').slice(0,60);
    try{ await pgPool.query('SELECT NOW() AT TIME ZONE $1',[tz]); }catch(e){ tz='UTC'; }
    const W="(date_trunc('month', NOW() AT TIME ZONE $2) - interval '5 months') AT TIME ZONE $2";
    const mo=await pgPool.query("SELECT to_char(g,'YYYY-MM') AS m, COUNT(i.id)::int AS c FROM generate_series(date_trunc('month', NOW() AT TIME ZONE $2) - interval '5 months', date_trunc('month', NOW() AT TIME ZONE $2), interval '1 month') g LEFT JOIN incidents i ON i.agency=$1 AND date_trunc('month', i.created_at AT TIME ZONE $2)=g GROUP BY g ORDER BY g",[aid,tz]);
    const ty=await pgPool.query("SELECT type, COUNT(*)::int AS c FROM incidents WHERE agency=$1 AND created_at >= "+W+" GROUP BY type ORDER BY c DESC, type",[aid,tz]);
    const st=await pgPool.query("SELECT (COUNT(*) FILTER (WHERE status<>'Resolved'))::int AS open, (COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND created_at >= "+W+"))::int AS resolved, AVG(EXTRACT(EPOCH FROM (resolved_at-created_at))/86400) FILTER (WHERE resolved_at IS NOT NULL AND created_at >= "+W+") AS avg_days FROM incidents WHERE agency=$1",[aid,tz]);
    const s0=st.rows[0]||{};
    res.json({ok:true, months:mo.rows, types:ty.rows, open:s0.open||0, resolved:s0.resolved||0, avgDays:(s0.avg_days==null?null:Number(s0.avg_days))});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});
// ADMIN ONLY - ICS Export
app.get('/api/calendar.ics',auth,async(req,res)=>{ const aid=agencyOf(req); const meOnly=String(req.query.me||'')==='1'; let ics='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//EMSBoard//Calendar//EN\r\nCALSCALE:GREGORIAN\r\n'; const esc=(v)=>String(v||'').replace(/\n/g,' ').replace(/,/g,'\\,').replace(/;/g,'\\;'); const evs=filterAgency(events,aid); for(const e of evs){ const dt=(e.date||'').replace(/-/g,''); if(!dt) continue; const tm=(e.time||'09:00').replace(':','')+'00'; const dtstart = e.time==='All Day' ? dt : dt+'T'+tm; ics+=`BEGIN:VEVENT\r\nUID:event-${e.id}@emsboard\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z\r\nDTSTART:${dtstart}\r\nSUMMARY:${esc(e.title)}\r\nDESCRIPTION:${esc(e.notes)}\r\nEND:VEVENT\r\n`; } let myShifts=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND NOT draft ORDER BY date, time',[String(aid)]); myShifts=_r.rows.map(pgShiftToJson); }catch(e){ myShifts=filterAgency(shifts,aid); } if(meOnly){ myShifts=myShifts.filter(x=>String(x.userId)===String(req.user.id) || String(x.userName||'')===String(req.user.username) || String(x.username||'')===String(req.user.username)); } for(const sh of myShifts){ const dt=(sh.date||'').replace(/-/g,''); if(!dt) continue; const st=String(sh.startTime||sh.start||sh.time||'09:00').replace(':','')+'00'; const en=String(sh.endTime||sh.end||'17:00').replace(':','')+'00'; const title=esc(sh.title||sh.shift||'Shift')+' - '+esc(sh.userName||sh.username||''); ics+=`BEGIN:VEVENT\r\nUID:shift-${sh.id}@emsboard\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z\r\nDTSTART:${dt}T${st}\r\nDTEND:${dt}T${en}\r\nSUMMARY:${title}\r\nDESCRIPTION:${esc(sh.notes||sh.unit||'')}\r\nEND:VEVENT\r\n`; } ics+='END:VCALENDAR\r\n'; res.setHeader('Content-Type','text/calendar'); res.setHeader('Content-Disposition','attachment; filename="emsboard-calendar.ics"'); res.send(ics); }); app.get('/api/safety-message',auth,(req,res)=>res.json({ok:true,safetyMessage:getSafetyFor(agencyOf(req))}));
app.put('/api/safety-message',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const {text,level}=req.body||{};
  const _sm={text:String(text||'').trim().slice(0,500),level:level||'INFO',updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; safetyMessagesByAgency[agencyOf(req)]=_sm; if(agencyOf(req)===DEFAULT_AGENCY_ID) safetyMessage=_sm;
  try{ createNotification('safety_message','Safety: '+(level||'INFO'), String(text).trim().slice(0,200), {target:'all', agencyId:agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:'Safety message updated',safetyMessage:_sm});
});
app.delete('/api/safety-message',auth,canPerm('dispatch.manage'),async(req,res)=>{ const _sm={text:'',level:'INFO',updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; safetyMessagesByAgency[agencyOf(req)]=_sm; if(agencyOf(req)===DEFAULT_AGENCY_ID) safetyMessage=_sm; await saveData(); res.json({ok:true,msg:'Safety message cleared',safetyMessage:_sm}); });

/* ---- Shift requests: trades, time off, pick-ups of open shifts ---- */
const REQ_LABEL={TRADE:'Shift trade',TIME_OFF:'Time off',PICKUP:'Shift pick-up'};
function reqToday(){ return new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); }
function reqIsMgr(u){ try{ return hasPerm(u,'dispatch.manage'); }catch(e){ return false; } }
function reqName(u){ return ((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; }
function reqRange(date,time){ const m=String(time||'').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/); const d=String(date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); if(!m||!d) return null; const day=Date.UTC(+d[1],+d[2]-1,+d[3])/86400000; const s=+m[1]*60+(+m[2]), e0=+m[3]*60+(+m[4]); return {s:day*1440+s, e:day*1440+(e0<=s?e0+1440:e0)}; }
async function reqConflict(aid,userId,date,time,excludeIds){ const r0=reqRange(date,time); if(!r0) return null; const d=new Date(date+'T00:00:00Z'); const lo=new Date(d.getTime()-86400000).toISOString().slice(0,10), hi=new Date(d.getTime()+86400000).toISOString().slice(0,10); const q=await pgPool.query('SELECT id,unit,date,time FROM shifts WHERE agency=$1 AND NOT draft AND user_id=$2 AND date>=$3 AND date<=$4',[String(aid),userId,lo,hi]); for(const x of q.rows){ if((excludeIds||[]).includes(x.id)) continue; const r1=reqRange(x.date,x.time); if(r1&&r0.s<r1.e&&r1.s<r0.e) return x; } return null; }
function reqNotifyMgr(aid,title,body){ try{ createNotification('timeoff_request',title,body,{target:'coverage',agencyId:String(aid)}); }catch(e){} }
function reqNotifyUser(aid,uid,title,body){ try{ if(uid!=null) createNotification('timeoff_request',title,body,{target:'user',targetUserId:uid,agencyId:String(aid)}); }catch(e){} }
function reqFind(id){ return USERS.find(x=>String(x.id)===String(id)); }
function reqShiftJson(r,p){ return r[p+'_unit']?{unit:r[p+'_unit'],date:r[p+'_date'],time:r[p+'_time'],type:r[p+'_type']}:null; }
function reqToJson(r,me){ return {id:r.id,type:r.type,status:r.status,requesterId:r.requester_id,requesterName:r.requester_name||'',peerId:r.peer_id,peerName:r.peer_name||'',startDate:r.start_date||'',endDate:r.end_date||'',reason:r.reason||'',decidedBy:r.decided_by||'',decisionNote:r.decision_note||'',createdAt:r.created_at,mine:r.requester_id===me,shift:reqShiftJson(r,'s'),peerShift:reqShiftJson(r,'p')}; }
const REQ_SELECT='SELECT r.*, s.unit s_unit, s.date s_date, s.time s_time, s.type s_type, p.unit p_unit, p.date p_date, p.time p_time, p.type p_type FROM shift_requests r LEFT JOIN shifts s ON s.id=r.shift_id LEFT JOIN shifts p ON p.id=r.peer_shift_id';
app.get('/api/shift-requests',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), me=req.user.id, mgr=reqIsMgr(req.user);
  const q=await pgPool.query(REQ_SELECT+" WHERE r.agency_id=$1 AND r.created_at > now()-interval '90 days' ORDER BY r.created_at DESC LIMIT 300",[aid]);
  const all=q.rows, J=r=>reqToJson(r,me);
  const forMe=all.filter(r=>r.status==='PENDING_PEER'&&r.peer_id===me).map(J);
  const mine=all.filter(r=>r.requester_id===me||(r.peer_id===me&&r.status!=='PENDING_PEER')).map(J);
  const toApprove=mgr?all.filter(r=>r.status==='PENDING').map(J):[];
  const history=mgr?all.filter(r=>['APPROVED','DENIED'].includes(r.status)&&r.requester_id!==me).slice(0,30).map(J):[];
  res.json({ok:true,isManager:mgr,forMe,mine,toApprove,history});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.get('/api/shift-requests/shifts',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), today=reqToday(), hi=new Date(Date.now()+60*86400000).toLocaleDateString('en-CA',{timeZone:APP_TZ});
  const q=await pgPool.query('SELECT id,unit,date,time,type,user_id,crew,is_guest FROM shifts WHERE agency=$1 AND NOT draft AND date>=$2 AND date<=$3 ORDER BY date,time,unit',[aid,today,hi]);
  const mine=[],open=[],others=[];
  const _grp=new Map(); for(const x of q.rows){ const k=[x.date,x.unit,x.time||'',x.type||''].join('|'); if(!_grp.has(k)) _grp.set(k,[]); _grp.get(k).push(x); }
  for(const x of q.rows){ const o={id:x.id,unit:x.unit,date:x.date,time:x.time,type:x.type,crew:x.crew||''}; if(x.user_id===req.user.id) mine.push(o); else if(x.user_id!=null) others.push(o); }
  for(const rows of _grp.values()){ const f=rows[0], min=crewMinFor(aid,f), have=rows.filter(rowIsCrew).length; if(have>=min||rows.some(x=>x.user_id===req.user.id)) continue;
    const slot=rows.find(x=>x.user_id==null&&!String(x.crew||'').trim())||f; open.push({id:slot.id,unit:f.unit,date:f.date,time:f.time,type:f.type,crew:'',needs:min-have}); }
  res.json({ok:true,mine,open,others});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shift-requests',auth,async(req,res)=>{ try{
  const b=req.body||{}, type=String(b.type||'').toUpperCase(), aid=String(agencyOf(req)), me=req.user, today=reqToday(), myName=reqName(me);
  const reason=String(b.reason||'').trim().slice(0,500), bad=m=>res.json({ok:false,msg:m});
  const getShift=async id=>{ const n=parseInt(id,10); if(!n) return null; const r=await pgPool.query('SELECT * FROM shifts WHERE id=$1 AND agency=$2 AND NOT draft',[n,aid]); return r.rows[0]||null; };
  const pending=async(col,id)=>(await pgPool.query("SELECT 1 FROM shift_requests WHERE "+col+"=$1 AND requester_id=$2 AND status IN ('PENDING_PEER','PENDING')",[id,me.id])).rows.length>0;
  if(type==='TRADE'){
    const a=await getShift(b.shiftId), c=await getShift(b.peerShiftId);
    if(!a||!c) return bad('Pick both shifts');
    if(a.user_id!==me.id) return bad('You can only give away your own shift');
    if(c.user_id==null||c.user_id===me.id) return bad('Pick a shift that belongs to someone else');
    if(a.date<today||c.date<today) return bad('Past shifts cannot be traded');
    const peer=reqFind(c.user_id); if(!peer||peer.status==='inactive'||!inAgency(peer,aid)) return bad('That person is not available for trades');
    if(await pending('shift_id',a.id)) return bad('You already have a pending request for that shift');
    const c1=await reqConflict(aid,me.id,c.date,c.time,[a.id]); if(c1) return bad('You already work '+c1.unit+' '+c1.date+' '+c1.time+', which overlaps the shift you would take');
    const c2=await reqConflict(aid,peer.id,a.date,a.time,[c.id]); if(c2) return bad(reqName(peer)+' already works a shift that overlaps yours');
    await pgPool.query("INSERT INTO shift_requests (agency_id,type,status,requester_id,requester_name,peer_id,peer_name,shift_id,peer_shift_id,reason) VALUES ($1,'TRADE','PENDING_PEER',$2,$3,$4,$5,$6,$7,$8)",[aid,me.id,myName,peer.id,reqName(peer),a.id,c.id,reason]);
    reqNotifyUser(aid,peer.id,'Trade request from '+myName,myName+' wants to swap '+a.unit+' '+a.date+' '+a.time+' for your '+c.unit+' '+c.date+' '+c.time+'. Open Shift requests to answer.');
    return res.json({ok:true,msg:'Trade request sent to '+reqName(peer)+'.'});
  }
  if(type==='PICKUP'){
    const s=await getShift(b.shiftId);
    if(!s) return bad('Pick an open shift');
    { const _gr=await groupRows(aid,s), _need=crewMinFor(aid,s)-_gr.filter(rowIsCrew).length; if(_need<=0) return bad('That shift already has its full crew'); if(_gr.some(x=>x.user_id===me.id)) return bad('You are already on that shift'); }
    if(s.date<today) return bad('That shift is in the past');
    if(await pending('shift_id',s.id)) return bad('You already asked for that shift');
    const c1=await reqConflict(aid,me.id,s.date,s.time,[]); if(c1) return bad('You already work '+c1.unit+' '+c1.date+' '+c1.time+', which overlaps this shift');
    await pgPool.query("INSERT INTO shift_requests (agency_id,type,status,requester_id,requester_name,shift_id,reason) VALUES ($1,'PICKUP','PENDING',$2,$3,$4,$5)",[aid,me.id,myName,s.id,reason]);
    reqNotifyMgr(aid,'Pick-up request from '+myName,myName+' wants '+s.unit+' '+s.date+' '+s.time+'. Open Shift requests to approve.');
    return res.json({ok:true,msg:'Pick-up request sent. A supervisor will review it.'});
  }
  if(type==='TIME_OFF'){
    const sd=String(b.startDate||''), ed=String(b.endDate||b.startDate||''), re=/^\d{4}-\d{2}-\d{2}$/;
    if(!re.test(sd)||!re.test(ed)) return bad('Pick the first and last day');
    if(sd<today) return bad('Time off must start today or later');
    if(ed<sd) return bad('The last day cannot be before the first day');
    if((new Date(ed+'T00:00:00Z')-new Date(sd+'T00:00:00Z'))/86400000>60) return bad('Please keep a request to 60 days or less');
    await pgPool.query("INSERT INTO shift_requests (agency_id,type,status,requester_id,requester_name,start_date,end_date,reason) VALUES ($1,'TIME_OFF','PENDING',$2,$3,$4,$5,$6)",[aid,me.id,myName,sd,ed,reason]);
    reqNotifyMgr(aid,'Time-off request from '+myName,myName+' asks for '+sd+(ed!==sd?' to '+ed:'')+' off. Open Shift requests to review.');
    return res.json({ok:true,msg:'Time-off request sent. A supervisor will review it.'});
  }
  return bad('Unknown request type');
}catch(e){ console.error('[requests] create failed:',e.message); res.json({ok:false,msg:'Could not save the request'}); } });
async function reqLoad(id,aid){ const r=await pgPool.query('SELECT * FROM shift_requests WHERE id=$1 AND agency_id=$2',[parseInt(id,10)||0,String(aid)]); return r.rows[0]||null; }
app.get('/api/shift-requests/history',auth,async(req,res)=>{ try{
  if(!reqIsMgr(req.user)) return res.status(403).json({ok:false,msg:'Only supervisors can view request history'});
  const aid=String(agencyOf(req)), qs=req.query||{}, re=/^\d{4}-\d{2}-\d{2}$/;
  const from=re.test(String(qs.from||''))?String(qs.from):new Date(Date.now()-365*86400000).toISOString().slice(0,10);
  const to=re.test(String(qs.to||''))?String(qs.to):new Date(Date.now()+86400000).toISOString().slice(0,10);
  const st=String(qs.status||'').toUpperCase(), name=String(qs.q||'').trim().slice(0,60);
  const w=['r.agency_id=$1','r.created_at>=$2::date','r.created_at<($3::date+1)'], p=[aid,from,to];
  if(['PENDING_PEER','PENDING','APPROVED','DENIED','CANCELLED'].includes(st)){ p.push(st); w.push('r.status=$'+p.length); }
  if(name){ p.push('%'+name.replace(/[%_\\]/g,'')+'%'); w.push('(r.requester_name ILIKE $'+p.length+' OR r.peer_name ILIKE $'+p.length+')'); }
  const q=await pgPool.query(REQ_SELECT+' WHERE '+w.join(' AND ')+' ORDER BY r.created_at DESC LIMIT 201',p);
  res.json({ok:true,from,to,truncated:q.rows.length>200,items:q.rows.slice(0,200).map(r=>reqToJson(r,req.user.id))});
}catch(e){ res.json({ok:false,msg:e.message}); } });
async function reqPurge(){ try{
  const q=await pgPool.query("DELETE FROM shift_requests WHERE (status='CANCELLED' AND COALESCE(decided_at,created_at)<now()-interval '30 days') OR (status IN ('APPROVED','DENIED') AND COALESCE(decided_at,created_at)<now()-interval '12 months')");
  if(q.rowCount) console.log('[requests] purged '+q.rowCount+' old finished request(s)');
}catch(e){ console.error('[requests] purge failed:',e.message); } }
setTimeout(reqPurge,90000); setInterval(reqPurge,24*3600*1000);
app.delete('/api/shift-requests/:id',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), r=await reqLoad(req.params.id,aid);
  if(!r) return res.json({ok:false,msg:'Request not found'});
  if(!reqIsMgr(req.user)) return res.status(403).json({ok:false,msg:'Only supervisors and admins can delete requests. Cancel it instead.'});
  await pgPool.query('DELETE FROM shift_requests WHERE id=$1',[r.id]);
  res.json({ok:true,msg:'Request deleted.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shift-requests/:id/respond',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), r=await reqLoad(req.params.id,aid), accept=(req.body||{}).accept===true;
  if(!r||r.type!=='TRADE'||r.peer_id!==req.user.id||r.status!=='PENDING_PEER') return res.json({ok:false,msg:'This request is not waiting for you'});
  if(accept){
    await pgPool.query("UPDATE shift_requests SET status='PENDING', peer_response='ACCEPTED' WHERE id=$1",[r.id]);
    reqNotifyUser(aid,r.requester_id,'Trade accepted',r.peer_name+' accepted your trade. A supervisor still has to approve it.');
    reqNotifyMgr(aid,'Trade waiting for approval',r.requester_name+' and '+r.peer_name+' agreed to swap shifts. Open Shift requests to approve.');
    return res.json({ok:true,msg:'You accepted the trade. A supervisor will approve it.'});
  }
  await pgPool.query("UPDATE shift_requests SET status='DENIED', peer_response='DECLINED', decision_note='Declined by '||$2, decided_at=now() WHERE id=$1",[r.id,r.peer_name]);
  reqNotifyUser(aid,r.requester_id,'Trade declined',r.peer_name+' declined your trade request.');
  res.json({ok:true,msg:'You declined the trade.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shift-requests/:id/cancel',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), r=await reqLoad(req.params.id,aid);
  if(!r||r.requester_id!==req.user.id||!['PENDING_PEER','PENDING'].includes(r.status)) return res.json({ok:false,msg:'This request cannot be cancelled'});
  await pgPool.query("UPDATE shift_requests SET status='CANCELLED', decided_at=now() WHERE id=$1",[r.id]);
  res.json({ok:true,msg:'Request cancelled.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
const REQ_PERSON_SET='user_id=$2,user_name=$3,user_role=$4,home_base=$5,avatar_color=$6,crew=$7,crew_role=$8,is_guest=$9,guest_name=$10';
app.post('/api/shift-requests/:id/decide',auth,async(req,res)=>{ try{
  if(!reqIsMgr(req.user)) return res.status(403).json({ok:false,msg:'Only supervisors can decide requests'});
  const aid=String(agencyOf(req)), r=await reqLoad(req.params.id,aid), approve=(req.body||{}).approve===true, note=String((req.body||{}).note||'').trim().slice(0,200), by=reqName(req.user);
  if(!r||r.status!=='PENDING') return res.json({ok:false,msg:'This request is not waiting for a decision'});
  const label=REQ_LABEL[r.type]||'Request';
  if(!approve){
    await pgPool.query("UPDATE shift_requests SET status='DENIED', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1",[r.id,by,note]);
    reqNotifyUser(aid,r.requester_id,label+' denied',(note?note:'A supervisor denied your request.'));
    if(r.type==='TRADE') reqNotifyUser(aid,r.peer_id,'Trade denied','The trade with '+r.requester_name+' was not approved.');
    return res.json({ok:true,msg:'Request denied.'});
  }
  let msg='Approved.';
  if(r.type==='TRADE'){
    const cl=await pgPool.connect();
    try{
      await cl.query('BEGIN');
      const rows=(await cl.query('SELECT * FROM shifts WHERE id=ANY($1::int[]) AND agency=$2 FOR UPDATE',[[r.shift_id,r.peer_shift_id],aid])).rows;
      const A=rows.find(x=>x.id===r.shift_id), B=rows.find(x=>x.id===r.peer_shift_id);
      if(!A||!B||A.user_id!==r.requester_id||B.user_id!==r.peer_id) throw new Error('One of the shifts has changed since this was requested');
      const c1=await reqConflict(aid,r.requester_id,B.date,B.time,[A.id,B.id]); if(c1) throw new Error(r.requester_name+' already works a shift that overlaps');
      const c2=await reqConflict(aid,r.peer_id,A.date,A.time,[A.id,B.id]); if(c2) throw new Error(r.peer_name+' already works a shift that overlaps');
      const f=x=>[x.user_id,x.user_name,x.user_role,x.home_base,x.avatar_color,x.crew,x.crew_role,x.is_guest,x.guest_name];
      await cl.query('UPDATE shifts SET '+REQ_PERSON_SET+' WHERE id=$1',[A.id].concat(f(B)));
      await cl.query('UPDATE shifts SET '+REQ_PERSON_SET+' WHERE id=$1',[B.id].concat(f(A)));
      await cl.query('COMMIT');
    }catch(e){ await cl.query('ROLLBACK').catch(()=>{}); return res.json({ok:false,msg:e.message}); }
    finally{ cl.release(); }
    msg='Trade approved. The two shifts have been swapped.';
  } else if(r.type==='PICKUP'){
    const u=reqFind(r.requester_id); if(!u||u.status==='inactive') return res.json({ok:false,msg:'That person is not active'});
    const sh=(await pgPool.query('SELECT * FROM shifts WHERE id=$1 AND agency=$2',[r.shift_id,aid])).rows[0];
    if(!sh) return res.json({ok:false,msg:'The shift no longer exists'});
    const c1=await reqConflict(aid,u.id,sh.date,sh.time,[]); if(c1) return res.json({ok:false,msg:reqName(u)+' already works a shift that overlaps'});
    const add=await addCrewToGroup(aid,sh,u); if(!add.ok) return res.json({ok:false,msg:add.msg});
    if(add.left===0){ const others=await pgPool.query("UPDATE shift_requests SET status='DENIED', decided_by=$3, decided_at=now(), decision_note='The crew was filled by '||$4 WHERE shift_id=ANY($1::int[]) AND type='PICKUP' AND status='PENDING' AND id<>$2 RETURNING requester_id",[add.ids,r.id,by,r.requester_name]);
      others.rows.forEach(o=>reqNotifyUser(aid,o.requester_id,'Pick-up not approved','That shift was filled by someone else.')); }
    msg='Pick-up approved. '+reqName(u)+' is now on the shift.'+(add.left>0?' It stays open until it has '+add.left+' more crew.':' The crew is complete.');
  } else if(r.type==='TIME_OFF'){
    const up=await pgPool.query("UPDATE shifts SET user_id=NULL,user_name='',user_role='',home_base='',avatar_color='#64748b',crew='',crew_role='',is_guest=false,guest_name='' WHERE agency=$1 AND user_id=$2 AND date>=$3 AND date<=$4",[aid,r.requester_id,r.start_date,r.end_date]);
    msg='Time off approved. '+up.rowCount+' shift'+(up.rowCount===1?' is':'s are')+' now open.';
    try{ await checkCoverage(aid); }catch(e){}
  }
  await pgPool.query("UPDATE shift_requests SET status='APPROVED', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1",[r.id,by,note]);
  reqNotifyUser(aid,r.requester_id,label+' approved',(note?note+' - ':'')+(r.type==='TIME_OFF'?'Your time off was approved.':'Your request was approved.'));
  if(r.type==='TRADE') reqNotifyUser(aid,r.peer_id,'Trade approved','Your trade with '+r.requester_name+' was approved.');
  res.json({ok:true,msg:msg});
}catch(e){ console.error('[requests] decide failed:',e.message); res.json({ok:false,msg:e.message}); } });
app.get('/api/people',auth,(req,res)=>{ const list=__usersIn(agencyOf(req)).filter(u=>(u.status||'active')==='active'); res.json({ok:true,users:list.filter(u=>!isHiddenUser(u)).map(u=>__tagShared(publicUser(req.user,u),u))}); });
const HIDDEN_USERNAMES=[];
function isHiddenUser(u){ if(!u) return false; if(u.hidden===true) return true; if(u.hidden===false) return false; return HIDDEN_USERNAMES.indexOf(String(u.username||'').toLowerCase())>-1; }
function byFirstName(a,b){ var f=function(u){return String(u.firstName||u.username||'');}; var l=function(u){return String(u.lastName||'');}; return f(a).localeCompare(f(b),undefined,{sensitivity:'base'})||l(a).localeCompare(l(b),undefined,{sensitivity:'base'}); }
app.get('/api/users',auth,requirePerm('users.view'),(req,res)=>{
  const wantAll = req.query.agency==='all' && isSuperAdmin(req.user);
  const list = (wantAll ? USERS : __usersIn(agencyOf(req))).filter(function(u){return !isHiddenUser(u)||(req.query.hidden==='1'&&hasPerm(req.user,'users.manage'));});
  res.json({ok:true,users:list.slice().sort(byFirstName).map(function(u){return __tagShared(hasPerm(req.user,'users.manage')?adminUser(u):publicUser(req.user,u),u);})});
});
app.post('/api/users',auth,requirePerm('users.manage'),async(req,res)=>{
  const {username,password,role,email,phone,avatar_color,home_base,shift,firstName,lastName,position,agencyId,isTrainee,isFto}=req.body||{};
  if(!username||!password) return res.json({ok:false,msg:'Username + password required'}); if(String(role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant Site Admin'}); if(String(role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'});
  if(USERS.find(u=>u.username.toLowerCase()===username.trim().toLowerCase())) return res.json({ok:false,msg:'Username exists'});
  var _ta=((agencyId && isSuperAdmin(req.user) && typeof __agencies!=='undefined' && __agencies[agencyId]) ? String(agencyId) : agencyOf(req)); var _ag=(typeof __agencies!=='undefined'?__agencies[_ta]:null); if(_ag && _ag.status==='suspended') return res.json({ok:false,msg:'Agency suspended. Contact support.'}); if(_ag && !isSuperAdmin(req.user) && (USERS||[]).filter(u=>(u.agencyId||DEFAULT_AGENCY_ID)===_ta && String(u.status||'active').toLowerCase()!=='inactive').length >= (_ag.userLimit||50)) return res.json({ok:false,msg:'User limit reached ('+(_ag.userLimit||50)+'). Upgrade plan to add more users.'}); const n={id:nextUserId++,username:username.trim(),firstName:String(firstName||'').trim(),lastName:String(lastName||'').trim(),password:hashPw(password),role:(ROLE_IDS.includes(String(role||'').toLowerCase())?String(role).toLowerCase():'member'),email:String(email||'').trim(),phone:String(phone||'').trim(),avatar_color:avatar_color||'#0084FF',home_base:home_base||'',shift:shift||'',position:String(position||'EMT').slice(0,40),status:'active',agencyId:((agencyId && isSuperAdmin(req.user) && typeof __agencies!=='undefined' && __agencies[agencyId]) ? String(agencyId) : agencyOf(req)),must_change_password:true,isTrainee:!!isTrainee,isFto:!!isFto}; USERS.push(n); auditLog(req.user, 'user.created', n.username, { id: n.id, role: n.role }); try{ createNotification('user_added','New User: '+n.username, 'Role: '+(n.role||''), {target:'admins', targetUserId:n.id, agencyId:n.agencyId||agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:`Added ${n.username}`});
});
app.delete('/api/users/:id',auth,requirePerm('users.manage'),async(req,res)=>{
  const id=+req.params.id; const i=USERS.findIndex(u=>u.id===id);
  // users.manage admins can delete cross-agency users
  if(i===-1) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(USERS[i],agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'});
  if(USERS[i].username===req.user.username) return res.json({ok:false,msg:'Cannot delete yourself'}); if(String(USERS[i].role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can delete a Site Admin'}); if(String(USERS[i].role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can delete an Agency Admin'});
  const d=USERS.splice(i,1)[0]; auditLog(req.user, 'user.deleted', d.username, { id: d.id, role: d.role }); await __trPurgeUser(d.id); try{ await pgPool.query('DELETE FROM users WHERE id=$1',[d.id]); }catch(e){ console.error('[users] delete from table failed:',e.message); } await saveData(); res.json({ok:true,msg:`Deleted ${d.username}`});
});
app.put('/api/users/:id',auth,requirePerm('users.manage'),async(req,res)=>{
  try{
    var id=parseInt(req.params.id);
    var u=USERS.find(x=>x.id===id);
  if(!u) return res.json({ok:false,msg:'User not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'}); if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can edit a Site Admin'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can edit an Agency Admin'});
    const b=req.body||{}; var _old={role:u.role,status:u.status}; if(String(id)!==String(req.user.id) && ROLE_IDS.indexOf(String(u.role||'').toLowerCase())>ROLE_IDS.indexOf(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'You cannot change someone with a higher role than yours'}); var role=b.role; var roleChanging = role!==undefined; if(roleChanging && String(id)===String(req.user.id) && role!==u.role) return res.json({ok:false,msg:'Cannot change your own role'}); if(String(id)===String(req.user.id) && b.status!==undefined && b.status!==u.status) return res.json({ok:false,msg:'Cannot change your own status'}); if(String(id)===String(req.user.id) && b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot change your own agency'});
      if(String(id)===String(req.user.id) && b.username!==undefined && String(b.username).trim() && String(b.username).trim()!==u.username) return res.json({ok:false,msg:'Cannot change your own username'}); if(roleChanging && !ROLE_IDS.includes(role)) return res.json({ok:false,msg:'Invalid role'}); if(roleChanging && (role==='admin'||String(u.role||'').toLowerCase()==='admin') && role!==u.role && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant or remove Site Admin'}); if(roleChanging && role==='agency_admin' && u.role!=='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'}); if(roleChanging && u.role==='admin' && role!=='admin'){ var adminCount=USERS.filter(x=>x.role==='admin').length; if(adminCount<=1) return res.json({ok:false,msg:'Cannot demote last admin'}); } if(roleChanging && req.user && req.user.id===id && role!=='admin') return res.json({ok:false,msg:'Cannot demote your own account'}); if(req.body && req.body.status==='inactive' && req.user && req.user.id===id) return res.json({ok:false,msg:'Cannot deactivate your own account'});
  if(b.firstName!==undefined) u.firstName=String(b.firstName||'').trim(); if(b.lastName!==undefined) u.lastName=String(b.lastName||'').trim(); if(b.username!==undefined){ var nu=String(b.username).trim().slice(0,40); if(nu && nu!==u.username){ if(USERS.some(x=>x.id!==id && x.username.toLowerCase()===nu.toLowerCase())) return res.json({ok:false,msg:'Username already taken'}); u.username=nu; } }
        if(b.email!==undefined){ var _ne=String(b.email).slice(0,100).trim(); if(_ne && isRealEmail(_ne) && _ne!==u.email){ u.pending_email=_ne; u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code).catch(e=>console.error('[email-verify] send failed:',e.message)); else if(typeof sendEmail==='function') sendEmail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY] '+u.username+' -> '+_ne); } }
    var _needsVerify = !!u.pending_email;
  if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40);
  if(b.hidden!==undefined) u.hidden=!!b.hidden;
  if(b.avatar_color!==undefined) u.avatar_color=String(b.avatar_color).slice(0,20); if(b.avatarColor!==undefined) u.avatar_color=String(b.avatarColor).slice(0,20);
  if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,60); if(b.station!==undefined) u.home_base=String(b.station).slice(0,60);
  if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.avatar_url!==undefined) u.avatar_url=__imgUrl(b.avatar_url); if(b.cover_url!==undefined) u.cover_url=__imgUrl(b.cover_url); if(b.avatarUrl!==undefined) u.avatar_url=String(b.avatarUrl).slice(0,500); if(b.coverUrl!==undefined) u.cover_url=String(b.coverUrl).slice(0,500); if(b.position!==undefined) u.position=String(b.position||'').slice(0,40); if(b.isTrainee!==undefined) u.isTrainee=!!b.isTrainee; if(b.isFto!==undefined) u.isFto=!!b.isFto; if(b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot move user to another agency'});
  if(b.status!==undefined && ['active','inactive'].includes(b.status)) u.status=b.status; if(b.employment_status!==undefined && ['active','suspended','on_leave','terminated','resigned','retired'].includes(b.employment_status)){ if(b.employment_status!==u.employment_status) u.employment_status_date=new Date().toISOString().slice(0,10); u.employment_status=b.employment_status; } if(b.employment_status_date!==undefined) u.employment_status_date=String(b.employment_status_date).slice(0,10); if(b.employment_note!==undefined) u.employment_note=String(b.employment_note).slice(0,1000);
  if(roleChanging){ var oldRole=u.role; u.role=role; if(oldRole!==role){ try{ createNotification('role_changed','Role Changed: '+u.username, 'New role: '+role, {target:'admins', targetUserId:u.id, agencyId:u.agencyId||agencyOf(req)}); }catch(e){} } } await saveData();
    res.json({ok:true,user:sanitizeUser(u)});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});
app.put('/api/users/:id/password',auth,requirePerm('users.manage'),async(req,res)=>{
  const u=USERS.find(x=>x.id===+req.params.id); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'}); if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can reset a Site Admin password'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can reset an Agency Admin password'});
  try{ await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[u.id]); }catch(e){} u.password=hashPw((req.body.password||'').trim()); u.must_change_password=true; auditLog(req.user, 'user.password_reset', u.username, { id: u.id }); await saveData(); res.json({ok:true,msg:`Password updated for ${u.username}`});
});



// --- MY PROFILE ---
app.get('/api/me',auth,(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); res.json({ok:true,user:__meUser(req,u)}); });
app.get('/api/profile/me',auth,(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); res.json({ok:true,user:sanitizeUser(u),pending_email:u.pending_email||null}); });
app.patch('/api/profile/me',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); const _old={...u}; if(!u) return res.json({ok:false,msg:'Not found'}); const b=req.body||{}; if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40); if(b.email!==undefined){ var _ne=String(b.email).slice(0,100).trim(); if(_ne && isRealEmail(_ne) && _ne!==u.email){ u.pending_email=_ne; u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code).catch(e=>console.error('[email-verify] send failed:',e.message)); else if(typeof sendEmail==='function') sendEmail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY] '+u.username+' -> '+_ne); } }
    var _needsVerify = !!u.pending_email; if(b.avatar_color!==undefined) u.avatar_color=String(b.avatar_color).slice(0,20); if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,60); if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.privacy&&typeof b.privacy==='object'){ var _p=privOf(u); ['phone','email'].forEach(function(k){ if(['agency','supervisors','admins'].includes(b.privacy[k])) _p[k]=b.privacy[k]; }); if(['agency','none'].includes(b.privacy.wall)) _p.wall=b.privacy.wall; u.privacy=_p; } try{auditLog(req.user, 'profile.updated', u.username, { id: u.id });}catch(e){} await saveData(); res.json({ok:true,user:sanitizeUser(u),needsVerification:_needsVerify,pending_email:u.pending_email||null}); });
// --- PROFILE PHOTOS + POSTS ---
app.post('/api/profile/verify-email',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u||!u.pending_email) return res.json({ok:false,msg:'No pending email'}); var code=String((req.body||{}).code||'').trim(); if(code!==String(u.email_verification_code||'')){ u.email_verification_attempts=(u.email_verification_attempts||0)+1; if(u.email_verification_attempts>=5){ delete u.email_verification_code; delete u.pending_email; await saveData(); return res.json({ok:false,msg:'Too many attempts - start over'}); } await saveData(); return res.json({ok:false,msg:'Invalid code'}); } if(Date.now()>(u.email_verification_expires||0)) return res.json({ok:false,msg:'Code expired - resend a new one'}); u.email=u.pending_email; delete u.pending_email; delete u.email_verification_code; delete u.email_verification_expires; await saveData(); res.json({ok:true,user:sanitizeUser(u)}); });
app.post('/api/profile/resend-email-verification',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u||!u.pending_email) return res.json({ok:false,msg:'No pending email'}); if(Date.now()-(u.email_verification_last||0)<60000) return res.json({ok:false,msg:'Wait a minute before resending'}); u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(u.pending_email,'Verify your new email','Your verification code is: '+u.email_verification_code).catch(e=>console.error('[email-verify] send failed:',e.message)); else if(typeof sendEmail==='function') sendEmail(u.pending_email,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY RESEND] '+u.username+' -> '+u.pending_email); await saveData(); res.json({ok:true,msg:'Code resent'}); });

app.post('/api/profile/avatar',auth,async(req,res)=>{
  try{
    const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'});
    const img=String((req.body||{}).image||''); if(!img.startsWith('data:image/')) return res.json({ok:false,msg:'Invalid image'});
    const m=img.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/); if(!m) return res.json({ok:false,msg:'Invalid image format'});
    const ext=m[1]==='jpeg'?'jpg':m[1]; const buf=Buffer.from(m[2],'base64'); if(buf.length>5*1024*1024) return res.json({ok:false,msg:'Image too large (5MB max)'});
    const fs=require('fs'); const path=require('path'); const dir=path.join(__dirname,'public','uploads'); try{fs.mkdirSync(dir,{recursive:true});}catch(e){}
    const name='avatar-'+u.id+'-'+Date.now()+'.'+ext; fs.writeFileSync(path.join(dir,name),buf);
    u.avatar_url='/uploads/'+name; await saveData(); res.json({ok:true,avatar_url:u.avatar_url,user:sanitizeUser(u)});
  }catch(e){ res.json({ok:false,msg:'Upload failed'}); }
});
app.post('/api/profile/cover',auth,async(req,res)=>{
  try{
    const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'});
    const img=String((req.body||{}).image||''); if(!img.startsWith('data:image/')) return res.json({ok:false,msg:'Invalid image'});
    const m=img.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/); if(!m) return res.json({ok:false,msg:'Invalid image format'});
    const ext=m[1]==='jpeg'?'jpg':m[1]; const buf=Buffer.from(m[2],'base64'); if(buf.length>5*1024*1024) return res.json({ok:false,msg:'Image too large (5MB max)'});
    const fs=require('fs'); const path=require('path'); const dir=path.join(__dirname,'public','uploads'); try{fs.mkdirSync(dir,{recursive:true});}catch(e){}
    const name='cover-'+u.id+'-'+Date.now()+'.'+ext; fs.writeFileSync(path.join(dir,name),buf);
    u.cover_url='/uploads/'+name; await saveData(); res.json({ok:true,cover_url:u.cover_url,user:sanitizeUser(u)});
  }catch(e){ res.json({ok:false,msg:'Upload failed'}); }
});
app.delete('/api/profile/avatar',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); u.avatar_url=''; u.avatarUrl=''; u.avatar=''; await saveData(); res.json({ok:true,msg:'Profile photo removed'}); });
app.delete('/api/profile/cover',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); u.cover_url=''; u.coverUrl=''; u.cover=''; await saveData(); res.json({ok:true,msg:'Cover photo removed'}); });

app.patch('/api/admin/users/:id',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); /* users.manage can edit profile fields cross-agency (agency move still blocked below) */ if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can edit a Site Admin'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can edit an Agency Admin'}); const b=req.body||{}; if(b.firstName!==undefined) u.firstName=String(b.firstName).slice(0,60); if(b.lastName!==undefined) u.lastName=String(b.lastName).slice(0,60); if(b.username!==undefined){ var _nu=String(b.username).trim().slice(0,60); if(_nu && _nu.toLowerCase()!==String(u.username).toLowerCase()){ if(USERS.some(x=>x.id!==u.id && String(x.username).toLowerCase()===_nu.toLowerCase())) return res.json({ok:false,msg:'Username already taken'}); } if(_nu) u.username=_nu; } if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.selfNote!==undefined) u.selfNote=String(b.selfNote).slice(0,1000); if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,80); if(b.homeBase!==undefined) u.home_base=String(b.homeBase).slice(0,80); if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40); if(b.email!==undefined) u.email=String(b.email).slice(0,100); if(b.role!==undefined){ var _nr=String(b.role).toLowerCase(); if(!['viewer','dispatcher','admin','agency_admin','supervisor','fto'].includes(_nr)) return res.json({ok:false,msg:'Invalid role'}); if((_nr==='admin'||String(u.role||'').toLowerCase()==='admin') && _nr!==String(u.role||'').toLowerCase() && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant or remove Site Admin'}); if(_nr==='agency_admin' && String(u.role||'').toLowerCase()!=='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'}); u.role=_nr; } if(b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot move user to another agency'}); if(b.status!==undefined) u.status=String(b.status).toUpperCase(); if(b.position!==undefined) u.position=String(b.position).slice(0,80); if(b.isTrainee!==undefined) u.isTrainee=!!b.isTrainee; if(b.isFto!==undefined) u.isFto=!!b.isFto; if(b.employment_status!==undefined && ['active','suspended','on_leave','terminated','resigned','retired'].includes(b.employment_status)){ if(b.employment_status!==u.employment_status) u.employment_status_date=new Date().toISOString().slice(0,10); u.employment_status=b.employment_status; } if(b.employment_note!==undefined) u.employment_note=String(b.employment_note).slice(0,1000); if(b.station!==undefined) u.station=String(b.station).slice(0,80); await saveData(); res.json({ok:true,user:sanitizeUser(u)}); });
app.post('/api/admin/users/:id/avatar',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); const img=__saveDataImage('avatar',u.id,(req.body||{}).image||''); if(!img) return res.json({ok:false,msg:'Invalid image URL'}); u.avatar_url=img; u.avatarUrl=img; u.avatar=img; await saveData(); res.json({ok:true,avatar_url:img,user:sanitizeUser(u)}); });
app.post('/api/admin/users/:id/cover',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); const img=__saveDataImage('cover',u.id,(req.body||{}).image||''); if(!img) return res.json({ok:false,msg:'Invalid image URL'}); u.cover_url=img; u.coverUrl=img; u.cover=img; await saveData(); res.json({ok:true,cover_url:img,user:sanitizeUser(u)}); });
app.delete('/api/admin/users/:id/avatar',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); u.avatar_url=''; u.avatarUrl=''; u.avatar=''; await saveData(); res.json({ok:true}); });
app.delete('/api/admin/users/:id/cover',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); u.cover_url=''; u.coverUrl=''; u.cover=''; await saveData(); res.json({ok:true}); });
app.get('/api/profile/:id/posts',auth,(req,res)=>{
  const _t=USERS.find(x=>String(x.id)===String(req.params.id)); if(!_t||(!isSuperAdmin(req.user)&&!inAgency(_t,agencyOf(req)))) return res.json({ok:false,msg:'Not found',posts:[]}); const list=profilePosts.filter(p=>String(p.profileUserId)===String(req.params.id)).sort((a,b)=>b.createdAt-a.createdAt);
  res.json({ok:true,posts:list});
});
app.post('/api/profile/:id/posts',auth,async(req,res)=>{
  const target=USERS.find(x=>String(x.id)===String(req.params.id)); if(!target||(!isSuperAdmin(req.user)&&!inAgency(target,agencyOf(req)))) return res.json({ok:false,msg:'User not found'}); if(privOf(target).wall==='none' && String(target.id)!==String(req.user.id)) return res.json({ok:false,msg:'This user has turned off wall posts'});
  const text=String((req.body||{}).text||'').trim().slice(0,2000); if(!text) return res.json({ok:false,msg:'Write something first'});
  const me=USERS.find(x=>x.id===req.user.id);
  const post={id:nextProfilePostId++,profileUserId:target.id,authorId:req.user.id,authorName:((me.firstName||'')+' '+(me.lastName||'')).trim()||me.username,authorUsername:me.username,authorAvatar:me.avatar_url||'',text,likes:[],createdAt:Date.now()};
  profilePosts.push(post); await saveData(); res.json({ok:true,post});
});
app.post('/api/profile/posts/:id/like',auth,async(req,res)=>{
  const p=profilePosts.find(x=>String(x.id)===String(req.params.id)); if(!p) return res.json({ok:false,msg:'Post not found'}); const _lo=USERS.find(x=>String(x.id)===String(p.profileUserId)); if(_lo&&!isSuperAdmin(req.user)&&!inAgency(_lo,agencyOf(req))) return res.json({ok:false,msg:'Post not found'});
  if(!Array.isArray(p.likes)) p.likes=[]; const i=p.likes.indexOf(req.user.id);
  if(i>=0) p.likes.splice(i,1); else p.likes.push(req.user.id);
  await saveData(); res.json({ok:true,likes:p.likes});
});
app.delete('/api/profile/posts/:id',auth,async(req,res)=>{
  const idx=profilePosts.findIndex(x=>String(x.id)===String(req.params.id)); if(idx<0) return res.json({ok:false,msg:'Post not found'});
  const p=profilePosts[idx]; const _po2=USERS.find(x=>String(x.id)===String(p.profileUserId)); if(_po2 && !inAgency(_po2,agencyOf(req))) return res.json({ok:false,msg:'Post not found'}); if(p.authorId!==req.user.id && String(p.profileUserId)!==String(req.user.id) && !(req.user.role==='admin' && _po2 && inAgency(_po2,agencyOf(req)))) return res.status(403).json({ok:false,msg:'Only author, profile owner, or admin can delete'});
  profilePosts.splice(idx,1); await saveData(); res.json({ok:true});
});


// --- FORGOT PASSWORD (reuses sendMail + hashPw + USERS + saveData) ---
const _crypto = require('crypto');
function _hashToken(t){ return _crypto.createHash('sha256').update(String(t)).digest('hex'); }
function _randToken(){ return _crypto.randomBytes(32).toString('hex'); }

app.post('/api/change-password',auth,async(req,res)=>{ try{ await pgPool.query('DELETE FROM mfa_trusted_devices WHERE user_id=$1',[req.user.id]); }catch(e){} const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); const {currentPassword,newPassword}=req.body||{}; if(!checkPassword(u,currentPassword)) return res.json({ok:false,msg:'Current password wrong'}); if(!newPassword||String(newPassword).length<8) return res.json({ok:false,msg:'New password must be 8+ chars'}); u.password=hashPw(newPassword); u.must_change_password=false; auditLog(req.user, 'user.password_changed_self', u.username, { id: u.id }); await saveData(); res.json({ok:true,msg:'Password changed'}); });
// --- EMPLOYEES + CERTS (warn-only) ---

// --- MY PROFILE ---
// ---- v2 theme: stored in Postgres columns users.theme (NULL = agency default) and agencies.default_theme ----
const THEMES=['light','dark','device'];
app.get('/api/theme', auth, async (req,res)=>{
  try{
    const u=await pgPool.query('SELECT theme, agency_id FROM users WHERE id=$1',[req.user.id]);
    if(!u.rows.length) return res.json({ok:false,msg:'Not found'});
    const a=await pgPool.query('SELECT default_theme FROM agencies WHERE id=$1',[u.rows[0].agency_id]);
    res.json({ok:true,theme:u.rows[0].theme,agencyDefault:(a.rows[0]||{}).default_theme||'device'});
  }catch(e){ res.json({ok:false,msg:'Theme unavailable'}); }
});
app.put('/api/theme', auth, async (req,res)=>{
  const t=String((req.body||{}).theme||'');
  if(!THEMES.includes(t)) return res.json({ok:false,msg:'Invalid theme'});
  try{ await pgPool.query('UPDATE users SET theme=$1 WHERE id=$2',[t,req.user.id]); res.json({ok:true,theme:t}); }
  catch(e){ res.json({ok:false,msg:'Could not save'}); }
});
app.put('/api/theme/agency-default', auth, requirePerm('features.manage'), async (req,res)=>{
  const t=String((req.body||{}).theme||'');
  if(!THEMES.includes(t)) return res.json({ok:false,msg:'Invalid theme'});
  try{ await pgPool.query('UPDATE agencies SET default_theme=$1 WHERE id=$2',[t,agencyOf(req)]); res.json({ok:true,theme:t}); }
  catch(e){ res.json({ok:false,msg:'Could not save'}); }
});
app.get('/api/users/me', auth, (req,res)=>{
  const u = USERS.find(x=>x.id===req.user.id);
  if(!u) return res.json({ok:false,msg:'Not found'});
  const {password,...safe} = u; safe.isSuperAdmin=isSuperAdmin(u); res.json({ok:true,user:safe});
});
app.put('/api/users/me', auth, async (req,res)=>{
  const u = USERS.find(x=>x.id===req.user.id);
  if(!u) return res.json({ok:false,msg:'Not found'});
  const b = req.body||{};
  if(b.email!==undefined) u.email = String(b.email).slice(0,100);
  if(b.phone!==undefined) u.phone = String(b.phone).slice(0,40);
  if(b.home_base!==undefined) u.home_base = String(b.home_base).slice(0,60);
  if(b.shift!==undefined) u.shift = String(b.shift).slice(0,60);
  if(b.avatarColor!==undefined) u.avatarColor = String(b.avatarColor).slice(0,20);
  if(b.currentPassword && b.newPassword){
    if(!checkPassword(u,b.currentPassword)) return res.json({ok:false,msg:'Current password wrong'});
    if(String(b.newPassword).length<8) return res.json({ok:false,msg:'New password must be 8+ chars'});
    u.password = hashPw(b.newPassword); u.must_change_password = false;
  }
  await saveData();
  const {password,...safe} = u; res.json({ok:true,msg:'Profile saved',user:safe});
});
app.get('/api/users/:id', auth, (req,res)=>{
  const u = USERS.find(x=>String(x.id)===String(req.params.id));
  if(!u||(isHiddenUser(u)&&u.id!==req.user.id)) return res.json({ok:false,msg:'Not found'});
  if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'});
  
  res.json({ok:true,user:hasPerm(req.user,'users.manage')?adminUser(u):publicUser(req.user,u)});
});


function pgShiftToJson(r){
  if(!r) return null;
  return {id:r.id, draft:!!r.draft, agencyId:r.agency||'', agency:r.agency||'', unit:r.unit||'', time:r.time||'', type:r.type||'', date:r.date||'', crew:r.crew||'', userId:r.user_id, userName:r.user_name||'', userRole:r.user_role||'', home_base:r.home_base||'', avatar_color:r.avatar_color||'', crewRole:r.crew_role||'', isGuest:!!r.is_guest, guestName:r.guest_name||'', shiftGroup:r.shift_group||'', crewTeam:r.crew_team||'', location:r.location||'', room:r.room||'', status:r.status||'', instructor:r.instructor||'', attendees:r.attendees||'', priority:r.priority||'', assignedTo:r.assigned_to||'', assigned:r.assigned_to||'', notes:r.notes||'', description:r.description||'', createdAt:r.created_at};
}

function pgEventToJson(r){ if(!r) return null; return {id:r.id, agencyId:r.agency_id||r.agency||'', agency:r.agency_id||r.agency||'', title:r.title||'', date:r.date||'', time:r.time||'', type:r.type||'', notes:r.notes||'', source:r.source||'local', createdBy:r.created_by||'', updatedBy:r.updated_by||'', updatedAt:r.updated_at||''}; }
async function pgInsertEvent(o){ const r=await pgPool.query(`INSERT INTO events (agency,title,date,time,type,notes,source,created_by,agency_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [o.agencyId||'', o.title||'', o.date||'', o.time||'09:00', o.type||'GENERAL', o.notes||'', o.source||'local', o.createdBy||'', o.agencyId||'']); return pgEventToJson(r.rows[0]); }
async function pgGetEvents(aid){ try{ const r=await pgPool.query('SELECT * FROM events WHERE agency=$1 OR agency_id=$1 ORDER BY date, time',[String(aid)]); return r.rows.map(pgEventToJson); }catch(e){ return filterAgency(events, aid); } }
async function pgInsertShift(o){
  const r=await pgPool.query(`INSERT INTO shifts (agency,unit,time,type,date,crew,user_id,user_name,user_role,home_base,avatar_color,crew_role,is_guest,guest_name,shift_group,crew_team,location,room,status,instructor,attendees,priority,assigned_to,notes,description,draft) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
  [o.agencyId||o.agency||'', o.unit||'', o.time||'', o.type||'', o.date||'', o.crew||'', o.userId??null, o.userName||'', o.userRole||'', o.home_base||'', o.avatar_color||'', o.crewRole||'', !!o.isGuest, o.guestName||'', o.shiftGroup||'', o.crewTeam||'', o.location||'', o.room||'', o.status||'', o.instructor||'', o.attendees||'', o.priority||'', o.assignedTo||o.assigned||'', o.notes||'', o.description||'', !!o.draft]);
  return pgShiftToJson(r.rows[0]);
}
/* ---- Live unit positions: memory only, reported by crews on shift, never saved ---- */
const LIVE_POS=new Map(); const LIVE_STALE_MS=5*60*1000;
function _nowLocal(){ const d=new Date(new Date().toLocaleString('en-US',{timeZone:APP_TZ})); return {day:Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000, min:d.getHours()*60+d.getMinutes()}; }
function shiftActiveNow(sh,n){ try{ const m=String(sh.time||'').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/); const dm=String(sh.date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); if(!m||!dm) return false; const s=Number(m[1])*60+Number(m[2]), e=Number(m[3])*60+Number(m[4]); const start=Date.UTC(Number(dm[1]),Number(dm[2])-1,Number(dm[3]))/86400000*1440+s; const end=start+(e<=s?e+1440-s:e-s); n=n||_nowLocal(); const now=n.day*1440+n.min; return now>=start&&now<end; }catch(e){ return false; } }
function _dayStr(day){ return new Date(day*86400000).toISOString().slice(0,10); }
async function liveShifts(aid){ const n=_nowLocal(); const t=_dayStr(n.day), y=_dayStr(n.day-1); let rows=[]; try{ const r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND NOT draft AND date IN ($2,$3)',[String(aid),t,y]); rows=r.rows.map(function(x){ const j=pgShiftToJson(x); if(j.userId==null&&x.user_id!=null) j.userId=x.user_id; return j; }); }catch(e){ rows=shifts.filter(x=>inAgency(x,aid)); } return rows.filter(x=>shiftActiveNow(x,n)); }
async function activeShiftsFor(aid,userId){ return (await liveShifts(aid)).filter(x=>x.userId!=null&&String(x.userId)===String(userId)&&x.unit); }
async function livePosView(aid){ const out=[]; const now=Date.now(); const act=await liveShifts(aid); LIVE_POS.forEach((p,k)=>{ if(p.aid!==aid) return; const on=act.filter(x=>String(x.unit)===p.unit); if(now-p.ts>LIVE_STALE_MS||!on.length){ LIVE_POS.delete(k); return; } out.push({unit:p.unit,lat:p.lat,lng:p.lng,acc:p.acc,hdg:p.hdg,spd:p.spd,ageSec:Math.round((now-p.ts)/1000),crew:on.map(x=>x.crewName||x.crew||x.userName||x.user_name).filter(Boolean)}); }); return out; }
app.post('/api/location',auth,async(req,res)=>{ try{ const aid=agencyOf(req); const b=req.body||{}; const lat=Number(b.lat), lng=Number(b.lng);
  if(!isFinite(lat)||!isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return res.json({ok:false,msg:'Bad position'});
  const mine=await activeShiftsFor(aid,req.user.id);
  if(!mine.length){ LIVE_POS.forEach((p,k)=>{ if(p.userId===String(req.user.id)) LIVE_POS.delete(k); }); return res.json({ok:true,tracking:false,reason:'off-shift'}); }
  const num=(v)=>{ v=Number(v); return isFinite(v)?v:null; };
  mine.forEach(sh=>{ LIVE_POS.set(aid+'|'+sh.unit,{aid,unit:String(sh.unit),lat,lng,acc:num(b.acc),hdg:num(b.hdg),spd:num(b.spd),ts:Date.now(),userId:String(req.user.id)}); });
  res.json({ok:true,tracking:true,unit:String(mine[0].unit)});
}catch(e){ res.json({ok:false,msg:'Location error'}); } });
app.get('/api/location/units',auth,async(req,res)=>{ try{ res.json({ok:true,units:await livePosView(agencyOf(req))}); }catch(e){ res.json({ok:false,msg:'Location error'}); } });
const LOC_DEFAULT_CFG={tileUrl:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',attribution:'&copy; OpenStreetMap contributors'};
function locCfgFor(aid){ const c=locationCfgByAgency[String(aid)]||{}; return {tileUrl:c.tileUrl||LOC_DEFAULT_CFG.tileUrl,attribution:(c.tileUrl&&c.attribution)?c.attribution:(c.tileUrl?'':LOC_DEFAULT_CFG.attribution),isDefault:!c.tileUrl}; }
app.get('/api/location/config',auth,(req,res)=>{ res.json(Object.assign({ok:true},locCfgFor(agencyOf(req)))); });
app.put('/api/location/config',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const b=req.body||{}; const k=String(agencyOf(req)); const u=String(b.tileUrl||'').trim().slice(0,300); const at=String(b.attribution||'').replace(/[<>]/g,'').trim().slice(0,200);
  if(u && !(u.indexOf('https://')===0 && !/\s/.test(u) && ['{z}','{x}','{y}'].every(t=>u.includes(t)))) return res.json({ok:false,msg:'Tile URL must start with https:// and contain {z}, {x} and {y}'});
  if(u) locationCfgByAgency[k]={tileUrl:u,attribution:at}; else delete locationCfgByAgency[k];
  await saveData(); res.json(Object.assign({ok:true},locCfgFor(k))); }catch(e){ res.json({ok:false,msg:'Could not save'}); } });
app.get('/api/location/status',auth,async(req,res)=>{ try{ const mine=await activeShiftsFor(agencyOf(req),req.user.id); res.json({ok:true,onShift:mine.length>0,unit:mine.length?String(mine[0].unit):''}); }catch(e){ res.json({ok:false,onShift:false,unit:''}); } });
setInterval(async()=>{ try{ const now=Date.now(); const aids=new Set(); LIVE_POS.forEach(p=>aids.add(p.aid)); for(const aid of aids){ const act=await liveShifts(aid); LIVE_POS.forEach((p,k)=>{ if(p.aid===aid&&(now-p.ts>LIVE_STALE_MS||!act.some(x=>String(x.unit)===p.unit))) LIVE_POS.delete(k); }); } }catch(e){} },60000).unref();

/* ---- Crew taken off a shift (call-out or any change): the save reopens the shift; this cancels trades on it, tells people, and keeps units short of crew out of service ---- */
function notifyCallout(aid,g,names,by,needs){ try{
  const list=(names||[]).filter(Boolean).join(', '); if(!list) return;
  const when=g.unit+' ('+(g.time||'')+', '+g.date+')';
  createNotification('coverage_gap','Call-out: '+g.unit+' on '+g.date, list+' was taken off '+when+(by?' by '+by:'')+'. Needs '+needs+' more crew.', {target:'coverage', agencyId:String(aid)});
  createNotification('shift_open','Open shift: '+g.unit+' on '+g.date, when+' needs '+needs+' more crew. Open Shifts and tap Pick up to take it.', {target:'all', agencyId:String(aid)});
}catch(e){ console.error('notifyCallout:',e.message); } }
async function handleCrewRemoved(aid,g,removed,actor,needs){ try{
  const rm=(removed||[]).filter(x=>x&&x.name).slice(0,20), ids=rm.map(x=>parseInt(x.id,10)).filter(Boolean);
  if(ids.length) await pgPool.query("UPDATE shift_requests SET status='CANCELLED', decided_at=now(), decision_note='The shift changed: a crew member was taken off it' WHERE agency_id=$1 AND status IN ('PENDING_PEER','PENDING') AND type='TRADE' AND (shift_id=ANY($2::int[]) OR peer_shift_id=ANY($2::int[]))",[String(aid),ids]);
  rm.forEach(x=>auditLog(actor,'shift.crew_removed',String(x.name).slice(0,80),{unit:g.unit,date:g.date,time:g.time}));
  if(needs>0){
    notifyCallout(aid,g,rm.map(x=>String(x.name).slice(0,80)),reqName(actor),needs);
    const key=String(g.unit||'').trim().slice(0,80), cur=unitStatuses[key];
    if(g.date===reqToday()&&cur&&cur.status==='AVAILABLE'&&(!cur.agencyId||cur.agencyId===String(aid))){ unitStatuses[key]={status:'OFF_DUTY',note:'Short crew after a call-out',updatedBy:'system',updatedAt:new Date().toISOString(),agencyId:String(aid)}; try{ await saveData(); }catch(e){} }
  }
}catch(e){ console.error('handleCrewRemoved:',e.message); } }
/* ---- Drafts: copy a day's units and times as hidden drafts, fill in crews, then publish. Nobody but supervisors sees a draft and it sends no notifications. ---- */
app.get('/api/shifts/drafts',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{
  const aid=String(agencyOf(req)), r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND draft ORDER BY date,time,unit',[aid]);
  res.json({ok:true,shifts:annotateNeeds(r.rows.map(pgShiftToJson),aid)});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shifts/copy-day',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{
  const aid=String(agencyOf(req)), b=req.body||{}, re=/^\d{4}-\d{2}-\d{2}$/, from=String(b.from||''), to=String(b.to||'');
  if(!re.test(from)||!re.test(to)) return res.json({ok:false,msg:'Pick both days'});
  if(from===to) return res.json({ok:false,msg:'Pick two different days'});
  const key=x=>[x.unit||'',x.time||'',x.type||''].join('|');
  const src=(await pgPool.query('SELECT unit,time,type FROM shifts WHERE agency=$1 AND date=$2 ORDER BY time,unit',[aid,from])).rows;
  const have=new Set((await pgPool.query('SELECT unit,time,type FROM shifts WHERE agency=$1 AND date=$2',[aid,to])).rows.map(key));
  const want=Array.isArray(b.keys)?new Set(b.keys.map(String)):null, seen=new Set(); let made=0, skipped=0;
  for(const x of src){ const k=key(x); if(seen.has(k)) continue; seen.add(k); if(want&&!want.has(k)) continue; if(have.has(k)){ skipped++; continue; } if(made>=200) break;
    await pgInsertShift({agencyId:aid,unit:x.unit,time:x.time,type:x.type,date:to,crew:'',userId:null,userName:'',userRole:'',home_base:'',avatar_color:'#64748b',crewRole:'',isGuest:false,guestName:'',draft:true}); made++; }
  auditLog(req.user,'shift.copy_day',from+' to '+to,{created:made,skipped});
  res.json({ok:true,created:made,skipped,msg:made?'Copied '+made+' shift'+(made===1?'':'s')+' to '+to+' as drafts'+(skipped?' ('+skipped+' already there were skipped)':'')+'. Only supervisors can see them until you publish.':(skipped?'Everything on that day was already there.':'There was nothing to copy.')});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shifts/publish',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{
  const aid=String(agencyOf(req)), date=String((req.body||{}).date||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.json({ok:false,msg:'Pick a day'});
  const up=await pgPool.query('UPDATE shifts SET draft=false WHERE agency=$1 AND date=$2 AND draft RETURNING *',[aid,date]);
  if(!up.rows.length) return res.json({ok:false,msg:'There are no drafts on that day'});
  const rows=annotateNeeds(up.rows.map(pgShiftToJson),aid), byUser=new Map();
  rows.filter(x=>x.userId!=null&&rowIsCrew(x)).forEach(x=>{ if(!byUser.has(x.userId)) byUser.set(x.userId,[]); byUser.get(x.userId).push(x.unit+' ('+x.time+')'); });
  byUser.forEach((list,uid)=>{ try{ createNotification('shift_posted','You are scheduled on '+date, list.join(', '), {target:'user',targetUserId:uid,agencyId:aid}); }catch(e){} });
  const open=[...new Set(rows.filter(x=>x.needs>0).map(x=>x.unit))];
  if(open.length){ try{ createNotification('shift_open',open.length+' open shift'+(open.length===1?'':'s')+' on '+date, open.slice(0,12).join(', ')+(open.length>12?'…':'')+' need crew. Open Shifts and tap Pick up.', {target:'all',agencyId:aid}); }catch(e){} }
  auditLog(req.user,'shift.publish',date,{rows:up.rows.length,notified:byUser.size,open:open.length});
  res.json({ok:true,msg:'Published '+date+'. '+byUser.size+' '+(byUser.size===1?'person was':'people were')+' told their shift'+(open.length?', and the roster was told about '+open.length+' open shift'+(open.length===1?'':'s'):'')+'.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shifts/discard-drafts',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{
  const aid=String(agencyOf(req)), date=String((req.body||{}).date||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.json({ok:false,msg:'Pick a day'});
  const d=await pgPool.query('DELETE FROM shifts WHERE agency=$1 AND date=$2 AND draft',[aid,date]);
  auditLog(req.user,'shift.discard_drafts',date,{rows:d.rowCount});
  res.json({ok:true,msg:'Discarded the drafts for '+date+'.'});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shifts/batch',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b = req.body||{};
  const unit = safeStr(b.unit); const time = safeStr(b.time,'07:00 - 19:00'); const type = safeStr(b.type,'AMBULANCE');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date||'')) ? String(b.date) : new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ});
  const crew = Array.isArray(b.crew) ? b.crew : [];
  const _extra = {draft:b.draft===true, shiftGroup:safeStr(b.shiftGroup), crewTeam:safeStr(b.crewTeam)||safeStr(b.team)||safeStr(b.crewName), location:safeStr(b.location), room:safeStr(b.room), status:safeStr(b.status), instructor:safeStr(b.instructor), attendees:safeStr(b.attendees), priority:safeStr(b.priority), assignedTo:safeStr(b.assignedTo)||safeStr(b.assigned), assigned:safeStr(b.assignedTo)||safeStr(b.assigned), notes:safeStr(b.notes)||safeStr(b.description), description:safeStr(b.notes)||safeStr(b.description)};
  if(!unit) return res.json({ok:false,msg:'Unit required'});
  if(b.open===true && !crew.length){
    try{
      const _o = await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:'',userId:null,userName:'',userRole:'',home_base:'',avatar_color:'#64748b',crewRole:'',isGuest:false,guestName:''},_extra));
      if(!b.draft) try{ const _ed=!!b.edit; createNotification(_ed?'shift_changed':'shift_posted',(_ed?'Shift Updated: ':'New Shift: ')+unit+' - '+date, 'OPEN - needs crew - '+time+' ('+type+')', {target:'admins', relatedId:_o.id, agencyId:_o.agencyId||agencyOf(req)}); }catch(e){}
      const _rmN=(Array.isArray(b.removed)&&b.removed.length)?(await handleCrewRemoved(agencyOf(req),{unit,date,time,type},b.removed,req.user,crewMinFor(agencyOf(req),{type,unit})),b.removed.map(x=>x&&x.name).filter(Boolean).join(', ')+' taken off. The shift is open and needs '+crewMinFor(agencyOf(req),{type,unit})+' more crew. Supervisors and the roster have been notified.'):'';
      return res.json({ok:true,notice:_rmN,msg:'Open shift added'});
    }catch(e){ console.error('open shift error:', e.message); return res.json({ok:false,msg:'Could not save shift: '+e.message}); }
  }
  if(!crew.length) return res.json({ok:false,msg:'Pick a crew member'});
  const min = crewMinFor(agencyOf(req),{type,unit});
  const systemCount = crew.filter(c=>c && c.userId!==undefined && c.userId!==null && String(c.userId)!=='').length;
  const created = [];
try{
for(const c of crew){
    const role = safeStr(c.crewRole,'')||'';
    if(c.userId!==undefined && c.userId!==null && String(c.userId)!==''){
      const u = USERS.find(x=>String(x.id)===String(c.userId));
      if(!u) return res.json({ok:false,msg:'Pick a crew member'});
      if(u.status==='inactive') return res.json({ok:false,msg:'That user is inactive'});
      if(!inAgencyU(u,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'});
      const _dn = ((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username;
      created.push(await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:safeStr(_dn),userId:u.id,userName:u.username,userRole:u.role,home_base:u.home_base||'',avatar_color:u.avatar_color||'#0084FF',crewRole:role,isGuest:false,guestName:''},_extra)));
    } else if(c.crewName && String(c.crewName).trim()){
      const nm = String(c.crewName).trim().slice(0,80);
      created.push(await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:nm,userId:null,userName:nm,userRole:'guest',home_base:'',avatar_color:'#64748b',crewRole:role,isGuest:true,guestName:nm},_extra)));
    } else return res.json({ok:false,msg:'Pick a crew member or enter a guest name'});
  }
}catch(e){ console.error('batch shift error:', e.message); return res.json({ok:false,msg:'Could not save shift: '+e.message}); }
if(!b.draft) try{ const _ed=!!(req.body||{}).edit; createNotification(_ed?'shift_changed':'shift_posted',(_ed?'Shift Updated: ':'New Shift: ')+unit+' - '+date, created.map(s=>s.crew).join(', ')+' - '+time+' ('+type+')', {target:'admins', relatedId:created[0].id, agencyId:created[0].agencyId||agencyOf(req)}); }catch(e){}
  let _openLeft=Math.max(0,min-systemCount);
  if(Array.isArray(b.removed)&&b.removed.length) await handleCrewRemoved(agencyOf(req),{unit,date,time,type},b.removed,req.user,_openLeft);
  if(_openLeft>0){ try{ await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:'',userId:null,userName:'',userRole:'',home_base:'',avatar_color:'#64748b',crewRole:'',isGuest:false,guestName:''},_extra)); }catch(e){ console.error('open slot error:',e.message); } }
  const _rmMsg=(Array.isArray(b.removed)&&b.removed.length&&_openLeft>0)?b.removed.map(x=>x&&x.name).filter(Boolean).join(', ')+' taken off. The shift is open and needs '+_openLeft+' more crew. Supervisors and the roster have been notified.':'';
  res.json({ok:true,notice:_rmMsg,msg:_openLeft>0?'Shift added. It stays open until it has '+min+' crew from your roster (needs '+_openLeft+' more).':'Shift added'});
});
app.post('/api/shifts',auth,canPerm('dispatch.manage'),async(req,res)=>{ const {unit,crew,time,type,userId,crewName,crewRole,isGuest}=req.body||{}; const _date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date||'')) ? String(req.body.date) : new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); if(!unit) return res.json({ok:false,msg:'Unit required'}); const role=safeStr(crewRole,'')||''; let s; const _ex={shiftGroup:safeStr(req.body.shiftGroup),crewTeam:safeStr(req.body.crewTeam)||safeStr(req.body.team),location:safeStr(req.body.location),room:safeStr(req.body.room),status:safeStr(req.body.status),instructor:safeStr(req.body.instructor),attendees:safeStr(req.body.attendees),priority:safeStr(req.body.priority),assignedTo:safeStr(req.body.assignedTo)||safeStr(req.body.assigned),assigned:safeStr(req.body.assignedTo)||safeStr(req.body.assigned),notes:safeStr(req.body.notes)||safeStr(req.body.description),description:safeStr(req.body.notes)||safeStr(req.body.description)}; if(userId!==undefined && userId!==null && String(userId)!==''){ const u=USERS.find(x=>String(x.id)===String(userId)); if(!u) return res.json({ok:false,msg:'Pick a crew member'}); if(u.status==='inactive') return res.json({ok:false,msg:'That user is inactive'}); if(!inAgencyU(u,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'}); const _dn=((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; s=await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit:safeStr(unit),crew:safeStr(_dn),userId:u.id,userName:u.username,userRole:u.role,home_base:u.home_base||'',avatar_color:u.avatar_color||'#0084FF',time:safeStr(time,'07:00 - 19:00'),date:_date,type:safeStr(type,'AMBULANCE'),crewRole:role,isGuest:false,guestName:''},_ex)); } else if(crewName && String(crewName).trim()){ const nm=String(crewName).trim().slice(0,80); s=await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit:safeStr(unit),crew:nm,userId:null,userName:nm,userRole:'guest',home_base:'',avatar_color:'#64748b',time:safeStr(time,'07:00 - 19:00'),date:_date,type:safeStr(type,'AMBULANCE'),crewRole:role,isGuest:true,guestName:nm},_ex)); } else return res.json({ok:false,msg:'Pick a crew member or enter a guest name'}); try{ createNotification('shift_posted','New Shift: '+s.unit, (s.crew||'Crew')+' - '+s.time+' ('+s.type+')', {target:'admins', relatedId:s.id, agencyId:s.agencyId||agencyOf(req)}); }catch(e){} res.json({ok:true,msg:'Shift added'}); });
app.put('/api/shifts/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  try{
    const id=+req.params.id;
    let cur=null, usePg=false;
    try{
      const curR=await pgPool.query('SELECT * FROM shifts WHERE id=$1',[id]);
      if(curR.rows.length){ cur=pgShiftToJson(curR.rows[0]); usePg=true; }
    }catch(e){}
    if(!cur){
      const f=shifts.find(function(x){ return +x.id===id; });
      if(!f) return res.json({ok:false,msg:'Shift not found'});
      cur=f; usePg=false;
    }
    if(cur && !inAgency(cur,agencyOf(req))) return res.json({ok:false,msg:'Shift not found'});
    const {unit,crew,time,type}=req.body||{};
    {
      const newUnit = unit ? String(unit).trim() : cur.unit;
      const newTime = (req.body.time!==undefined) ? String(req.body.time).trim() : cur.time;
      const newType = (req.body.type!==undefined) ? String(req.body.type).trim() : cur.type;
      let prospectiveUserId = cur.userId;
      if(req.body.userId!==undefined) prospectiveUserId = (req.body.userId===''||req.body.userId===null) ? null : req.body.userId;
      if(req.body.crewName!==undefined && String(req.body.crewName).trim()) prospectiveUserId = null;
      const key = (x)=>String(x.unit||'').trim().toUpperCase()+'|'+String(x.time||'').trim()+'|'+String(x.type||'').trim().toUpperCase();
      const targetKey = String(newUnit).trim().toUpperCase()+'|'+String(newTime).trim()+'|'+String(newType).trim().toUpperCase();
      let sysCount = prospectiveUserId ? 1 : 0;
      let allShifts=[];
      try{
        const allR=await pgPool.query('SELECT * FROM shifts WHERE agency=$1',[agencyOf(req)]);
        allShifts=allR.rows.map(pgShiftToJson);
      }catch(e){ allShifts=shifts.filter(function(x){ return inAgency(x,agencyOf(req)); }); }
      allShifts.forEach((x)=>{ if(x.id!==id && key(x)===targetKey && x.userId) sysCount++; });
      const minPut = newType==='WHEELCHAIR' ? 1 : 2;
      if(sysCount < minPut) return res.json({ok:false,msg: newType==='WHEELCHAIR' ? 'Wheelchair needs at least 1 system crew (guests do not count)' : 'Ambulance needs at least 2 system crew (guests do not count)'});
    }
    const upd={...cur};
    if(unit) upd.unit=String(unit).trim().slice(0,80);
    if(req.body.userId!==undefined){
      const u2=USERS.find(x=>String(x.id)===String(req.body.userId));
      if(!u2) return res.json({ok:false,msg:'Pick a crew member'});
      if(!inAgencyU(u2,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'}); if(u2.status==='inactive') return res.json({ok:false,msg:'That user is inactive'});
      upd.userId=u2.id; upd.userName=u2.username; upd.userRole=u2.role; upd.home_base=u2.home_base||''; upd.avatar_color=u2.avatar_color||'#0084FF'; upd.crew=u2.username;
    }
    if(req.body.crewRole!==undefined) upd.crewRole=String(req.body.crewRole).trim().slice(0,40);
    if(req.body.crewName!==undefined && String(req.body.crewName).trim()){ upd.guestName=String(req.body.crewName).trim().slice(0,80); upd.crew=upd.guestName; upd.userName=upd.guestName; upd.isGuest=true; upd.userId=null; }
    if(time!==undefined) upd.time=String(time).trim().slice(0,80);
    if(type!==undefined) upd.type=String(type).trim().slice(0,40);
    if(req.body.date && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date))) upd.date=String(req.body.date);
    for(const k of ['shiftGroup','crewTeam','location','room','status','instructor','attendees','priority','assignedTo','assigned','notes','description']) if(req.body[k]!==undefined) upd[k]=safeStr(req.body[k]);
    upd.updatedBy=req.user.username; upd.updatedAt=new Date().toISOString();
    if(usePg){
      const r=await pgPool.query(`UPDATE shifts SET unit=$1,time=$2,type=$3,date=$4,crew=$5,user_id=$6,user_name=$7,user_role=$8,home_base=$9,avatar_color=$10,crew_role=$11,is_guest=$12,guest_name=$13,shift_group=$14,crew_team=$15,location=$16,room=$17,status=$18,instructor=$19,attendees=$20,priority=$21,assigned_to=$22,notes=$23,description=$24 WHERE id=$25 RETURNING *`,[upd.unit,upd.time,upd.type,upd.date,upd.crew,upd.userId??null,upd.userName,upd.userRole,upd.home_base,upd.avatar_color,upd.crewRole,!!upd.isGuest,upd.guestName,upd.shiftGroup,upd.crewTeam,upd.location,upd.room,upd.status,upd.instructor,upd.attendees,upd.priority,upd.assignedTo||upd.assigned,upd.notes,upd.description,id]);
      const out=pgShiftToJson(r.rows[0]);
      try{ createNotification('shift_changed','Shift Updated: '+out.unit, (out.crew||'')+' - '+out.time, {target:'admins', relatedId:out.id, agencyId:out.agencyId||agencyOf(req)}); }catch(e){}
      return res.json({ok:true,msg:'Shift updated',shift:out});
    } else {
      const idx=shifts.findIndex(function(x){ return +x.id===id; });
      shifts[idx]=upd;
      try{ if(typeof saveData==='function') await saveData(); }catch(e){}
      try{ createNotification('shift_changed','Shift Updated: '+upd.unit, (upd.crew||'')+' - '+upd.time, {target:'admins', relatedId:upd.id, agencyId:upd.agencyId||agencyOf(req)}); }catch(e){}
      return res.json({ok:true,msg:'Shift updated',shift:upd});
    }
  }catch(e){
    console.error('[PUT /api/shifts] ', e && e.message);
    return res.status(500).json({ok:false,msg:'Update failed: '+(e && e.message)});
  }
});
app.post('/api/shifts/delete-group',auth,canPerm('dispatch.manage'),async(req,res)=>{
  try{ const aid=agencyOf(req); const ids=(Array.isArray((req.body||{}).ids)?req.body.ids:[]).map(Number).filter(n=>Number.isInteger(n)).slice(0,50);
    if(!ids.length) return res.json({ok:false,msg:'No shifts'});
    const r=await pgPool.query('SELECT * FROM shifts WHERE id = ANY($1::bigint[])',[ids]);
    const rows=r.rows.map(pgShiftToJson).filter(d=>d && inAgency(d,aid));
    if(!rows.length) return res.json({ok:false,msg:'Not found'});
    await pgPool.query('DELETE FROM shifts WHERE id = ANY($1::bigint[])',[rows.map(d=>d.id)]);
    const groups={}; rows.forEach(d=>{ const k=d.unit+'|'+d.time+'|'+d.date; (groups[k]=groups[k]||[]).push(d); });
    if(!(req.body||{}).silent && !rows.every(d=>d.draft)) Object.keys(groups).forEach(k=>{ const g=groups[k], f=g[0]; const crew=g.map(x=>x.crew||'').filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ');
      try{ createNotification('shift_deleted','Shift Deleted: '+f.unit, crew+' - '+f.time, {target:'admins', relatedId:f.id, targetUserId:f.userId, agencyId:f.agencyId||aid}); }catch(e){}
      g.slice(1).forEach(x=>{ try{ const u=x.userId&&USERS.find(z=>String(z.id)===String(x.userId)); if(u&&typeof sendEmailNotification==='function') sendEmailNotification(u,{type:'shift_deleted',title:'Shift Deleted: '+f.unit,body:crew+' - '+f.time,message:crew+' - '+f.time}).catch(()=>{}); }catch(e){} }); });
    res.json({ok:true,deleted:rows.length});
  }catch(e){ res.json({ok:false,msg:'Delete failed'}); } });
app.delete('/api/shifts/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  try{
    const id=+req.params.id;
    try{
      const curR=await pgPool.query('SELECT * FROM shifts WHERE id=$1',[id]);
      if(curR.rows.length){
        const d=pgShiftToJson(curR.rows[0]);
        if(d && !inAgency(d,agencyOf(req))) return res.json({ok:false,msg:'Not found'});
        await pgPool.query('DELETE FROM shifts WHERE id=$1',[d.id]);
        try{ createNotification('shift_deleted','Shift Deleted: '+d.unit, (d.crew||'')+' - '+d.time, {target:'admins', relatedId:d.id, targetUserId:d.userId, agencyId:d.agencyId||agencyOf(req)}); }catch(e){}
        return res.json({ok:true,msg:'Deleted '+d.unit});
      }
    }catch(e){}
    const idx=shifts.findIndex(function(s){ return +s.id===id; });
    if(idx===-1) return res.json({ok:false,msg:'Not found'});
    const d=shifts[idx];
    if(d && !inAgency(d,agencyOf(req))) return res.json({ok:false,msg:'Not found'});
    shifts.splice(idx,1);
    try{ if(typeof saveData==='function') await saveData(); }catch(e){}
    try{ createNotification('shift_deleted','Shift Deleted: '+d.unit, (d.crew||'')+' - '+d.time, {target:'admins', relatedId:d.id, targetUserId:d.userId, agencyId:d.agencyId||agencyOf(req)}); }catch(e){}
    return res.json({ok:true,msg:'Deleted '+d.unit});
  }catch(e){
    console.error('[DELETE /api/shifts] ', e && e.message);
    return res.status(500).json({ok:false,msg:'Delete failed: '+(e && e.message)});
  }
});
const TRAINING_DEFAULTS=[
 {name:'\uD83D\uDE91 EMSconnect \u2014 CAPCE / NCCP Refreshers & CE',url:'https://emsconnect.org',note:'info@emsconnect.org \u2022 (509) 960-8603'},
 {name:'\uD83D\uDCDC NREMT \u2014 Recertification / NCCP',url:'https://www.nremt.org',note:''},
 {name:'\u2764\uFE0F AHA CPR / eCards',url:'https://cpr.heart.org',note:''}];
function tlSanitize(b){
  const name=String(b.name||'').trim().slice(0,80); const url=String(b.url||'').trim().slice(0,300); const note=String(b.note||'').trim().slice(0,120);
  if(!name) return {err:'Name required'};
  if(!/^https?:\/\/[^\s]+$/i.test(url)) return {err:'Link must start with http:// or https://'};
  return {v:{name:name,url:url,note:note}};
}
function tlList(aid){ if(!trainingLinksByAgency[aid]) trainingLinksByAgency[aid]=JSON.parse(JSON.stringify(TRAINING_DEFAULTS)); return trainingLinksByAgency[aid]; }
app.get('/api/training-links',auth,(req,res)=>{ res.json({ok:true,links:trainingLinksByAgency[agencyOf(req)]||TRAINING_DEFAULTS}); });
app.post('/api/training-links',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const c=tlSanitize(req.body||{}); if(c.err) return res.json({ok:false,msg:c.err});
  const L=tlList(agencyOf(req)); if(L.length>=20) return res.json({ok:false,msg:'Limit is 20 links'});
  L.push(c.v); await saveData(); res.json({ok:true});
});
app.put('/api/training-links',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const c=tlSanitize(req.body||{}); if(c.err) return res.json({ok:false,msg:c.err});
  const L=tlList(agencyOf(req)); const i=parseInt(req.query.i,10);
  if(!(i>=0&&i<L.length)) return res.json({ok:false,msg:'Not found'});
  L[i]=c.v; await saveData(); res.json({ok:true});
});
app.delete('/api/training-links',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const L=tlList(agencyOf(req)); const i=parseInt(req.query.i,10);
  if(!(i>=0&&i<L.length)) return res.json({ok:false,msg:'Not found'});
  L.splice(i,1); await saveData(); res.json({ok:true});
});
const ROAD_SITES={
AL:['Alabama','ALGO Traffic','https://algotraffic.com'],
AK:['Alaska','Alaska 511','https://511.alaska.gov'],
AZ:['Arizona','AZ511','https://az511.gov'],
AR:['Arkansas','IDriveArkansas','https://idrivearkansas.com'],
CA:['California','Caltrans QuickMap','https://quickmap.dot.ca.gov'],
CO:['Colorado','COtrip','https://cotrip.org'],
CT:['Connecticut','CTroads','https://ctroads.org'],
DE:['Delaware','DelDOT','https://deldot.gov/Traffic/'],
FL:['Florida','FL511','https://fl511.com'],
GA:['Georgia','511GA','https://511ga.org'],
HI:['Hawaii','Hawaii DOT Highways','https://hidot.hawaii.gov/highways/'],
ID:['Idaho','Idaho 511','https://511.idaho.gov'],
IL:['Illinois','Getting Around Illinois','https://gettingaroundillinois.com'],
IN:['Indiana','INDOT TrafficWise','https://511in.org'],
IA:['Iowa','Iowa 511','https://511ia.org'],
KS:['Kansas','KanDrive','https://kandrive.gov'],
KY:['Kentucky','GoKY','https://goky.ky.gov'],
LA:['Louisiana','511LA','https://511la.org'],
ME:['Maine','New England 511','https://newengland511.org'],
MD:['Maryland','CHART','https://chart.maryland.gov'],
MA:['Massachusetts','Mass511','https://mass511.com'],
MI:['Michigan','MiDrive','https://mdotjboss.state.mi.us/MiDrive/'],
MN:['Minnesota','511MN','https://511mn.org'],
MS:['Mississippi','MDOT Traffic','https://mdottraffic.com'],
MO:['Missouri','MoDOT Traveler Information','https://traveler.modot.org'],
MT:['Montana','511MT','https://511mt.net'],
NE:['Nebraska','Nebraska 511','https://511.nebraska.gov'],
NV:['Nevada','Nevada Roads','https://nvroads.com'],
NH:['New Hampshire','New England 511','https://newengland511.org'],
NJ:['New Jersey','511NJ','https://511nj.org'],
NM:['New Mexico','NMRoads','https://nmroads.com'],
NY:['New York','511NY','https://511ny.org'],
NC:['North Carolina','DriveNC','https://drivenc.gov'],
ND:['North Dakota','ND Travel Information','https://travel.dot.nd.gov'],
OH:['Ohio','OHGO','https://ohgo.com'],
OK:['Oklahoma','OK Traffic','https://oktraffic.org'],
OR:['Oregon','TripCheck','https://tripcheck.com'],
PA:['Pennsylvania','511PA','https://511pa.com'],
RI:['Rhode Island','RIDOT Travel','https://www.dot.ri.gov/travel/'],
SC:['South Carolina','511SC','https://511sc.org'],
SD:['South Dakota','SD511','https://sd511.org'],
TN:['Tennessee','TDOT SmartWay','https://smartway.tn.gov'],
TX:['Texas','DriveTexas','https://drivetexas.org'],
UT:['Utah','UDOT Traffic','https://udottraffic.utah.gov'],
VT:['Vermont','New England 511','https://newengland511.org'],
VA:['Virginia','511 Virginia','https://511virginia.org'],
WA:['Washington','WSDOT','https://wsdot.com/travel/real-time/mountainpasses'],
WV:['West Virginia','WV511','https://wv511.org'],
WI:['Wisconsin','511 Wisconsin','https://511wi.gov'],
WY:['Wyoming','WYDOT Travel Information','https://wyoroad.info']};
function roadSiteFor(aid){ const c=roadSiteByAgency[aid]; const x=c&&ROAD_SITES[c]; return x?{state:x[0],site:x[1],url:x[2],code:c}:null; }
app.get('/api/road-info',auth,(req,res)=>{ res.json({ok:true,selected:roadSiteByAgency[agencyOf(req)]||'',states:Object.keys(ROAD_SITES).map(k=>({code:k,state:ROAD_SITES[k][0],site:ROAD_SITES[k][1]}))}); });
app.put('/api/road-info',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const c=String((req.body||{}).state||'').toUpperCase();
  if(c && !ROAD_SITES[c]) return res.json({ok:false,msg:'Unknown state'});
  if(c) roadSiteByAgency[agencyOf(req)]=c; else delete roadSiteByAgency[agencyOf(req)];
  await saveData(); res.json({ok:true});
});
app.post('/api/passes',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b=req.body||{}; const name=String(b.name||'').trim().slice(0,80);
  if(!name) return res.json({ok:false,msg:'Name required'});
  const st=String(b.status||'CLEAR').toUpperCase();
  const okSt=['CLEAR','CAUTION','CLOSED','FREEZE'].indexOf(st)>=0?st:'CLEAR';
  let p=passes.find(x=>x.name===name);
  if(!p){ p={name:name,agencyId:DEFAULT_AGENCY_ID}; passes.push(p); }
  p.description=String(b.description||'').trim().slice(0,200); p.status=okSt; p.source='Updated '+agencyTime();
  await saveData(); await syncFleetPassesToTable();
  res.json({ok:true});
});
app.delete('/api/passes',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const name=String(req.query.name||'');
  const i=passes.findIndex(x=>x.name===name);
  if(i<0) return res.json({ok:false,msg:'Not found'});
  passes.splice(i,1);
  await saveData(); await syncFleetPassesToTable();
  res.json({ok:true});
});
function roadCodeOf(req){ const c=String((req.query&&req.query.code)||(req.body&&req.body.code)||'').toUpperCase().trim(); if(/^[A-Z]{2}$/.test(c)&&ROAD_SITES[c]) return c; const s=roadSiteFor(agencyOf(req)); return s?s.code:''; }
function roadDropAuto(aid,code){ const A=String(aid); passes=passes.filter(x=>!(String(x.agencyId||DEFAULT_AGENCY_ID)===A && isAutoRoad(x) && String(x.source||'').indexOf(code+' API ')===0)); delete roadCand[A+'|'+code]; }
function roadApiView(aid,code){
  const site=roadSiteFor(aid)||{}; code=code||site.code||'';
  const st=roadStates(aid), cfg=st[code]||{}, A=ROAD_API[code]||null, k=String(cfg.key||'');
  return {state:code,stateName:(ROAD_SITES[code]||[''])[0],primary:site.code||'',supported:!!A,feed:A?A.name:'',signup:A?A.signup:'',hasKey:!!k,keyHint:k.length>=12?('••••'+k.slice(-4)):(k?'••••':''),endpoint:cfg.endpoint||'',selected:cfg.selected||[],names:cfg.names||{},lastOk:cfg.lastOk===undefined?null:cfg.lastOk,lastMsg:cfg.lastMsg||'',lastAt:cfg.lastAt||'',candidates:(roadCand[String(aid)+'|'+code]||[]).map(i=>({id:i.id,name:i.name,description:i.description,status:i.status})),feeds:Object.keys(ROAD_API).map(c=>({code:c,name:((ROAD_SITES[c]||[c])[0])+' - '+ROAD_API[c].name})),configured:Object.keys(st).map(c=>({code:c,name:(ROAD_SITES[c]||[c])[0],hasKey:!!(st[c]&&st[c].key),supported:!!ROAD_API[c],count:((st[c]&&st[c].selected)||[]).length}))};
}
app.get('/api/road-api',auth,canPerm('dispatch.manage'),(req,res)=>{ res.json(Object.assign({ok:true},roadApiView(agencyOf(req),roadCodeOf(req)))); });
app.put('/api/road-api',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), b=req.body||{}, p={}, code=roadCodeOf(req);
  if(!code) return res.status(400).json({ok:false,error:'Pick a state first'});
  if(typeof b.key==='string' && b.key.trim()){ if(b.key.trim().length>300) return res.status(400).json({ok:false,error:'Key too long'}); p.key=b.key.trim(); }
  if(b.clearKey===true){ p.key=''; p.lastOk=null; p.lastMsg=''; }
  if(typeof b.endpoint==='string'){ const e=b.endpoint.trim(); if(e && (e.length>400 || !roadUrlOk(e.replace(/\{KEY\}/g,'x')))) return res.status(400).json({ok:false,error:'Endpoint must be a public https URL'}); p.endpoint=e; }
  if(Array.isArray(b.selected)) p.selected=b.selected.map(x=>String(x).slice(0,120)).slice(0,200);
  if(b.names&&typeof b.names==='object'&&!Array.isArray(b.names)){ const nn={}; Object.keys(b.names).slice(0,200).forEach(k=>{ const v=String(b.names[k]==null?'':b.names[k]).trim().slice(0,80); if(v) nn[String(k).slice(0,120)]=v; }); p.names=nn; }
  roadStateSet(aid,code,p);
  if(b.clearKey===true) roadDropAuto(aid,code);
  await saveData();
  res.json(Object.assign({ok:true},roadApiView(aid,code)));
});
app.post('/api/road-api/state',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), code=String((req.body||{}).code||'').toUpperCase().trim();
  if(!/^[A-Z]{2}$/.test(code)||!ROAD_SITES[code]) return res.status(400).json({ok:false,error:'Unknown state'});
  roadStateSet(aid,code,{}); await saveData();
  res.json(Object.assign({ok:true},roadApiView(aid,code)));
});
app.delete('/api/road-api/state',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), code=String(req.query.code||'').toUpperCase().trim(); const st=roadStates(aid);
  if(!st[code]) return res.json({ok:false,msg:'Not found'});
  roadDropAuto(aid,code); delete st[code]; await saveData();
  res.json(Object.assign({ok:true},roadApiView(aid,'')));
});
app.post('/api/road-api/test',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), code=roadCodeOf(req); const r=await roadFetch(aid,code);
  if(r.ok) roadCand[String(aid)+'|'+code]=r.items;
  roadStateSet(aid,code,{lastOk:r.ok,lastMsg:r.msg,lastAt:new Date().toISOString()}); await saveData();
  res.json(Object.assign({ok:r.ok,msg:r.msg,count:(r.items||[]).length},roadApiView(aid,code)));
});
app.post('/api/road-api/sync',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), code=roadCodeOf(req); const r=await syncRoadsFor(aid,true);
  res.json(Object.assign({ok:r.ok,msg:r.msg,count:r.count},roadApiView(aid,code)));
});
app.post('/api/refresh-passes',auth,canPerm('dispatch.manage'),async(req,res)=>{ const r=await syncRoads(); res.json(r); });
function weatherCfgFor(id){ return weatherCfgByAgency[String(id)]||{}; }
function wcSet(id,p){ const k=String(id); weatherCfgByAgency[k]=Object.assign({},weatherCfgByAgency[k]||{},p); return weatherCfgByAgency[k]; }
function aqiLabelFor(v){ return v<=50?'Good':v<=100?'Moderate':v<=150?'Unhealthy for Sensitive':v<=200?'Unhealthy':v<=300?'Very Unhealthy':'Hazardous'; }
async function aqAirnow(id,loc,w,force){
  const c=weatherCfgFor(id);
  if(!c.airnowKey||(!force&&c.aqSource!=='airnow')) return false;
  try{
    const base=process.env.AIRNOW_BASE||'https://www.airnowapi.org';
    const r=await fetch(base+'/aq/observation/current/ziplatlong/?format=application/json&latitude='+loc.lat+'&longitude='+loc.lon+'&distance=50&API_KEY='+encodeURIComponent(c.airnowKey),{signal:AbortSignal.timeout(15000)});
    if(r.status===401||r.status===403){ wcSet(id,{aqOk:false,aqMsg:'Key rejected (HTTP '+r.status+')'}); return false; }
    if(!r.ok){ wcSet(id,{aqOk:false,aqMsg:'AirNow HTTP '+r.status}); return false; }
    const j=await r.json(); let arr=Array.isArray(j)?j:null; if(!arr&&j&&typeof j==='object'){ for(const k of Object.keys(j)){ if(Array.isArray(j[k])){ arr=j[k]; break; } } } let best=null;
    if(arr) for(const o of arr){ if(!o) continue; const raw=o.nowcastAQI!=null?o.nowcastAQI:o.AQI; if(raw==null||raw==='') continue; const v=Number(raw); if(isFinite(v)&&v>=0&&(!best||v>best.v)) best={v:v,name:o.parameterName||o.ParameterName||''}; }
    if(!best){ wcSet(id,{aqOk:false,aqMsg:'No AirNow monitors reported near this location'}); return false; }
    w.aqi=Math.round(best.v); w.aqiLabel=aqiLabelFor(w.aqi); w.aqiSource='AirNow '+(best.name||'');
    wcSet(id,{aqOk:true,aqMsg:'AirNow '+(best.name||'')+' AQI '+w.aqi});
    return true;
  }catch(e){ wcSet(id,{aqOk:false,aqMsg:String((e&&e.message)||e).split(c.airnowKey).join('***').slice(0,120)}); return false; }
}
async function weatherCfgView(aid){
  const c=weatherCfgFor(aid), a=__agencies[aid]||{}; let loc=null;
  try{ loc=await agencyLoc(aid,a); }catch(e){}
  const k=String(c.airnowKey||'');
  return {aqSource:c.aqSource==='airnow'?'airnow':'openmeteo',hasKey:!!k,keyHint:k.length>=12?('••••'+k.slice(-4)):(k?'••••':''),units:c.units==='metric'?'metric':'imperial',alerts:c.alerts!==false,manual:c.lat!=null&&c.lon!=null,label:loc?loc.label:'',lat:loc?loc.lat:null,lon:loc?loc.lon:null,city:a.city||'',state:a.state||'',aqOk:c.aqOk===undefined?null:c.aqOk,aqMsg:c.aqMsg||'',lastWeatherSync:lastWeatherSync,lastAqiSync:lastAqiSync,lastNwsSync:lastNwsSync};
}
app.get('/api/weather-cfg',auth,canPerm('dispatch.manage'),async(req,res)=>{ res.json(Object.assign({ok:true},await weatherCfgView(agencyOf(req)))); });
app.put('/api/weather-cfg',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), b=req.body||{}, p={};
  if(b.aqSource==='airnow'||b.aqSource==='openmeteo') p.aqSource=b.aqSource;
  if(typeof b.airnowKey==='string'&&b.airnowKey.trim()){ if(b.airnowKey.trim().length>200) return res.status(400).json({ok:false,error:'Key too long'}); p.airnowKey=b.airnowKey.trim(); p.aqOk=null; p.aqMsg=''; }
  if(b.clearKey===true){ p.airnowKey=''; p.aqOk=null; p.aqMsg=''; }
  if(typeof b.alerts==='boolean') p.alerts=b.alerts;
  if(b.units==='metric'||b.units==='imperial') p.units=b.units;
  if(b.location&&typeof b.location==='object'){
    const la=Number(b.location.lat), lo=Number(b.location.lon);
    if(!isFinite(la)||!isFinite(lo)||Math.abs(la)>90||Math.abs(lo)>180) return res.status(400).json({ok:false,error:'Bad coordinates'});
    p.lat=la; p.lon=lo; p.label=String(b.location.label||'').slice(0,80); p.timezone=String(b.location.timezone||'').slice(0,60);
  }
  if(b.clearLocation===true){ p.lat=null; p.lon=null; p.label=''; p.timezone=''; }
  wcSet(aid,p); await saveData();
  try{ await syncWeather(aid); }catch(e){}
  syncNwsAlerts(aid).catch(()=>{});
  res.json(Object.assign({ok:true},await weatherCfgView(aid)));
});
app.post('/api/weather-cfg/lookup',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b=req.body||{}, city=String(b.city||'').trim().slice(0,80), st=String(b.state||'').trim().slice(0,40);
  if(!city) return res.status(400).json({ok:false,error:'Enter a city'});
  const g=await geocodeCity(city,st);
  if(!g) return res.json({ok:false,msg:'No match found'});
  res.json({ok:true,label:g.label,lat:g.lat,lon:g.lon,timezone:g.timezone||''});
});
app.post('/api/weather-cfg/test-airnow',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const aid=agencyOf(req), c=weatherCfgFor(aid);
  if(!c.airnowKey) return res.json(Object.assign({ok:false,msg:'No AirNow key saved'},await weatherCfgView(aid)));
  const loc=await agencyLoc(aid,__agencies[aid]||{});
  if(!loc) return res.json(Object.assign({ok:false,msg:'No location set'},await weatherCfgView(aid)));
  const w={}; const ok=await aqAirnow(aid,loc,w,true); await saveData();
  res.json(Object.assign({ok:ok,msg:weatherCfgFor(aid).aqMsg,aqi:w.aqi==null?null:w.aqi},await weatherCfgView(aid)));
});
app.post('/api/refresh-weather',auth,canPerm('dispatch.manage'),async(req,res)=>{ const r=await syncWeather(agencyOf(req)); syncNwsAlerts(agencyOf(req)).catch(()=>{}); res.json(r); });




// --- Notifications API ---


// ---- Feature Toggles (server-side only) ----
let DISABLED_FEATURES = []; let DISABLED_FEATURES_BY_AGENCY = {};
async function loadDisabledFeatures(){
  try{
    if(!pgPool) return;
    const r = await pgPool.query("SELECT value FROM app_settings WHERE key='disabled_features'");
    if(r.rows[0] && r.rows[0].value){ if(r.rows[0].value.byAgency) DISABLED_FEATURES_BY_AGENCY=r.rows[0].value.byAgency; if(Array.isArray(r.rows[0].value.disabled)){ DISABLED_FEATURES=r.rows[0].value.disabled.filter(x=>typeof x==='string'); if(!DISABLED_FEATURES_BY_AGENCY[DEFAULT_AGENCY_ID]) DISABLED_FEATURES_BY_AGENCY[DEFAULT_AGENCY_ID]=DISABLED_FEATURES; } }
  }catch(e){ console.error('load features failed', e.message); }
}
async function saveDisabledFeatures(){
  try{
    if(!pgPool) return;
    await pgPool.query("INSERT INTO app_settings(key,value,updated_at) VALUES('disabled_features',$1,NOW()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()", [JSON.stringify({disabled:DISABLED_FEATURES,byAgency:DISABLED_FEATURES_BY_AGENCY})]);
  }catch(e){ console.error('save features failed', e.message); }
}
loadDisabledFeatures();
const VALID_FEATURES = ['dashboard','units','fleet','shifts','calendar','safety','training'];

// --- SMTP SETTINGS (Admin UI) - reuses existing SMTP_CONFIG from line ~231 ---
const SMTP_FILE = require('path').join(__dirname, 'smtp.json');
SMTP_CONFIG.secure = SMTP_CONFIG.secure || false;
SMTP_CONFIG.fromName = SMTP_CONFIG.fromName || 'EMSBoard';
SMTP_CONFIG.enabled = SMTP_CONFIG.enabled !== undefined ? SMTP_CONFIG.enabled : true;
SMTP_CONFIG.port = SMTP_CONFIG.port || 587;
// smtp.json overrides env vars if admin saved via UI
// SMTP overrides load from Postgres (app_settings.smtp_config), .env is fallback
async function loadSmtp(){
  try{
    if(typeof pgPool === 'undefined' || !pgPool) return;
    var r = await pgPool.query("SELECT value FROM app_settings WHERE key='smtp_config'");
    if(r.rows && r.rows[0] && r.rows[0].value){
      Object.assign(SMTP_CONFIG, r.rows[0].value);
      if(typeof _mailer !== 'undefined') _mailer = null;
      console.log('[SMTP] loaded from Postgres');
    }
  }catch(e){ console.error('loadSmtp', e.message); }
}
loadSmtp();
async function saveSmtp(){
  try{
    if(typeof _mailer !== 'undefined') _mailer = null;
    if(typeof pgPool !== 'undefined' && pgPool){
      await pgPool.query("INSERT INTO app_settings (key, value) VALUES ('smtp_config', $1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()", [JSON.stringify(SMTP_CONFIG)]);
    }
  }catch(e){ console.error('saveSmtp', e.message); }
}
function smtpTransporter(){
  if(!SMTP_CONFIG.host) throw new Error('SMTP host not configured');
  return nodemailer.createTransport({ host: SMTP_CONFIG.host, port: Number(SMTP_CONFIG.port)||587, secure: !!SMTP_CONFIG.secure, auth: SMTP_CONFIG.user ? { user: SMTP_CONFIG.user, pass: SMTP_CONFIG.pass } : undefined, tls: { rejectUnauthorized: false } });
}
async function sendMail(to, subject, text, html){
  if(!SMTP_CONFIG.enabled) return {ok:false, msg:'SMTP not enabled'};
  const tr = smtpTransporter();
  const from = SMTP_CONFIG.from || SMTP_CONFIG.user;
  const fromStr = SMTP_CONFIG.fromName ? `"${SMTP_CONFIG.fromName}" <${from}>` : from;
  const info = await tr.sendMail({ from: fromStr, to, subject, text, html: html||text });
  return {ok:true, id: info.messageId};
}
app.get('/api/admin/smtp', auth, requireSuperAdmin, (req,res)=>{
  const {pass, ...safe} = SMTP_CONFIG;
  res.json({ok:true, smtp:{...safe, hasPass: !!pass}});
});
app.post('/api/admin/smtp', auth, requireSuperAdmin, async (req,res)=>{
  try{
    const b = req.body||{};
    SMTP_CONFIG.host = String(b.host||'').trim();
    SMTP_CONFIG.port = Number(b.port)||587;
    SMTP_CONFIG.secure = !!b.secure;
    SMTP_CONFIG.user = String(b.user||'').trim();
    if(b.pass !== undefined && b.pass !== '' && b.pass !== '********') SMTP_CONFIG.pass = String(b.pass);
    if(b.pass === '') SMTP_CONFIG.pass = '';
    SMTP_CONFIG.from = String(b.from||'').trim();
    SMTP_CONFIG.fromName = String(b.fromName||'EMSBoard').trim();
    SMTP_CONFIG.enabled = !!b.enabled;
    await saveSmtp();
    res.json({ok:true, msg:'SMTP saved'});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});
app.post('/api/admin/smtp/test', auth, requireSuperAdmin, async (req,res)=>{
  try{
    const to = (req.body||{}).to || SMTP_CONFIG.from || SMTP_CONFIG.user;
    if(!to) return res.json({ok:false, msg:'Enter a test email address'});
    await sendMail(to, 'EMSBoard SMTP Test', 'SMTP is working. This is a test from EMSBoard Admin > SMTP Settings.');
    res.json({ok:true, msg:'Test email sent to '+to});
  }catch(e){ res.json({ok:false, msg:'SMTP test failed: '+e.message}); }
});

app.get('/api/features', auth, (req,res)=> res.json({ok:true, disabled:DISABLED_FEATURES_BY_AGENCY[agencyOf(req)]||[]}));
app.post('/api/features', auth, requirePerm('features.manage'), async(req,res)=>{
  const d = req.body && req.body.disabled;
  if(!Array.isArray(d)) return res.json({ok:false, msg:'disabled must be an array'});
  DISABLED_FEATURES_BY_AGENCY[agencyOf(req)] = [...new Set(d.filter(x=>VALID_FEATURES.includes(x)))]; if(agencyOf(req)===DEFAULT_AGENCY_ID) DISABLED_FEATURES=DISABLED_FEATURES_BY_AGENCY[DEFAULT_AGENCY_ID];
  await saveDisabledFeatures();
  try{ auditLog(req.user,'features.updated', req.user.username, {disabled:DISABLED_FEATURES_BY_AGENCY[agencyOf(req)]||[]}); }catch(e){}
  res.json({ok:true, disabled:DISABLED_FEATURES_BY_AGENCY[agencyOf(req)]||[]});
});
app.get('/api/coverage-config',auth,(req,res)=>res.json({ok:true,config:getCoverageFor(agencyOf(req)),lastCoverageCheck}));
app.post('/api/coverage-config',auth,requirePerm('coverage.manage'),async(req,res)=>{
  try{
    const b=req.body||{};
    const cfg={minAmbulances:Math.max(0,parseInt(b.minAmbulances)),minWheelchairs:Math.max(0,parseInt(b.minWheelchairs)),minPerAmbulance:Math.max(1,parseInt(b.minPerAmbulance)),minPerWheelchair:Math.max(1,parseInt(b.minPerWheelchair))};
    if(Object.values(cfg).some(v=>isNaN(v))) return res.json({ok:false,msg:'All values must be numbers'});
    coverageConfigsByAgency[agencyOf(req)]=cfg; if(agencyOf(req)===DEFAULT_AGENCY_ID) COVERAGE_CONFIG=cfg;
    seenCoverageGaps={};
    await saveData();
    const r=await checkCoverage(agencyOf(req));
    res.json({ok:true,config:cfg,check:r});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});
app.get('/api/weather-alerts',auth,(req,res)=>{ const _a=weatherAlertsByAgency[agencyOf(req)]||[]; res.json({ok:true,alerts:_a,lastNwsSync,count:_a.length}); });

app.post('/api/refresh-nws',auth,canPerm('dispatch.manage'),async(req,res)=>{ const r=await syncNwsAlerts(); res.json(r); });
app.get('/api/notifications',auth,(req,res)=>{ try{ const list=visibleNotificationsFor(req.user); res.json({ok:true,notifications:list.slice(0,100), unread:list.filter(n=>!n.read).length}); }catch(e){ res.json({ok:false,notifications:[],unread:0}); } });
app.post('/api/notifications/read',auth,async(req,res)=>{ try{ const {id}=req.body||{}; if(!notificationRead[req.user.id]) notificationRead[req.user.id]={}; if(id) notificationRead[req.user.id][id]=true; await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });

app.delete('/api/notifications/:id',auth,async(req,res)=>{ try{ const id=parseInt(req.params.id); if(!notificationDeleted[req.user.id]) notificationDeleted[req.user.id]={}; notificationDeleted[req.user.id][id]=true; await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.post('/api/notifications/clear',auth,async(req,res)=>{ try{ if(!notificationDeleted[req.user.id]) notificationDeleted[req.user.id]={}; visibleNotificationsFor(req.user).forEach(n=>notificationDeleted[req.user.id][n.id]=true); await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.post('/api/notifications/read-all',auth,async(req,res)=>{ try{ if(!notificationRead[req.user.id]) notificationRead[req.user.id]={}; visibleNotificationsFor(req.user).forEach(n=>notificationRead[req.user.id][n.id]=true); await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.get('/api/notifications/prefs',auth,(req,res)=>res.json({ok:true,prefs:getUserNotifPrefs(req.user.id),email:(isRealEmail(req.user.email)?req.user.email:''),smtpConfigured:!!(SMTP_CONFIG.host&&SMTP_CONFIG.user),types:NOTIF_TYPES}));
app.post('/api/notifications/prefs',auth,async(req,res)=>{ try{ const p=req.body||{}; const cur=getUserNotifPrefs(req.user.id); NOTIF_TYPES.forEach(t=>{ if(typeof p[t]==='boolean') cur[t]=p[t]; }); if(typeof p.emailEnabled==='boolean') cur.emailEnabled=p.emailEnabled; if(p.emailTypes && typeof p.emailTypes==='object'){ if(!cur.emailTypes) cur.emailTypes={}; NOTIF_TYPES.forEach(t=>{ if(typeof p.emailTypes[t]==='boolean') cur.emailTypes[t]=p.emailTypes[t]; }); } { const u=USERS.find(x=>x.id===req.user.id); if(!u || !u.email){ cur.emailEnabled=false; if(cur.emailTypes) NOTIF_TYPES.forEach(t=>cur.emailTypes[t]=false); } } await saveData(); res.json({ok:true,prefs:cur}); }catch(e){ res.json({ok:false,msg:'prefs save failed'}); } });

app.get('/api/fto/trainees',auth,(req,res)=>{ if(!__trFto(req.user)) return res.json({ok:false,msg:'FTO, Supervisor or Site Admin only'}); const list=USERS.filter(u=>u.isTrainee===true&&(isSuperAdmin(req.user)||inAgency(u,agencyOf(req)))).map(u=>({id:u.id,name:((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username,username:u.username,role:u.role,position:u.position||'',avatar_url:u.avatar_url||'',avatar_color:u.avatar_color||''})).sort((a,b)=>a.name.localeCompare(b.name)); res.json({ok:true,trainees:list}); });
app.get('/api/fto',auth,(req,res)=>{ const all=filterAgency(ftoRecords,agencyOf(req)); if(__trFto(req.user)) return res.json({ok:true,fto:all}); const norm=x=>String(x||'').toLowerCase().replace(/[^a-z ]/g,' ').split(/\s+/).filter(Boolean).sort().join(' '); const mine=new Set([norm((req.user.firstName||'')+' '+(req.user.lastName||'')),norm(req.user.username),norm(req.user.name)].filter(Boolean)); res.json({ok:true,fto:all.filter(r=>String(r.traineeId||'')===String(req.user.id)||(!r.traineeId&&mine.has(norm(r.trainee))))}); });
app.post('/api/fto',auth,async(req,res)=>{ if(!__trFto(req.user)) return res.json({ok:false,msg:'FTO, Supervisor or Site Admin only'});
  const b=req.body||{};
  const rec={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), type:String(b.type||'emt').slice(0,20), trainee:String(b.trainee||b.traineeName||'').trim().slice(0,100), fto:String(b.fto||b.ftoName||'').trim().slice(0,100), date:String(b.date||'').slice(0,20), data:ftoCleanData(b.data), notes:String(b.notes||'').slice(0,5000), updatedBy:req.user?req.user.username:'', updatedAt:new Date().toISOString(), agencyId:agencyOf(req)};
  if(b.traineeId){ const tu=USERS.find(u=>String(u.id)===String(b.traineeId)); if(!tu||(!isSuperAdmin(req.user)&&!inAgency(tu,agencyOf(req)))) return res.json({ok:false,msg:'Trainee not in your agency'}); rec.traineeId=tu.id; rec.trainee=((tu.firstName||'')+' '+(tu.lastName||'')).trim()||tu.username; } if(!rec.trainee) return res.json({ok:false,msg:'Trainee name required'});
  // Upsert: same trainee + type + date = update, else new
  const idx=ftoRecords.findIndex(r=>inAgency(r,agencyOf(req)) && r.trainee.toLowerCase()===rec.trainee.toLowerCase() && r.type===rec.type && r.date===rec.date);
  if(idx>=0){ ftoRecords[idx]={...ftoRecords[idx],...rec,id:ftoRecords[idx].id}; } else { ftoRecords.push(rec); }
  await saveData();
  res.json({ok:true,msg:'FTO saved to server',id:rec.id});
});


app.post('/api/unit-status',auth,canPerm('dispatch.manage'),async(req,res)=>{ const {unit,status,note}=req.body||{}; if(!unit) return res.json({ok:false,msg:'Unit required'}); const valid=['AVAILABLE','ENROUTE','AT_SCENE','TRANSPORT','AT_FACILITY','LUNCH','OUT_OF_SERVICE','OFF_DUTY']; const st=valid.includes(status)?status:'AVAILABLE'; if(st!=='OFF_DUTY'&&st!=='OUT_OF_SERVICE'){ const _gap=await unitStaffingGap(agencyOf(req),String(unit).trim()); if(_gap>0) return res.json({ok:false,msg:String(unit).trim()+' needs '+_gap+' more crew before it can be put in service. Fill the open shift first.'}); } if(st==='OUT_OF_SERVICE'){ const _n=String(note||'').trim(); const _old=(unitStatuses[String(unit).trim().slice(0,80)]||{}).note||''; if(!_n && !_old) return res.json({ok:false,msg:'Out of Service requires a note'}); } if(unitStatuses[String(unit).trim().slice(0,80)] && !inAgency(unitStatuses[String(unit).trim().slice(0,80)],agencyOf(req))) return res.json({ok:false,msg:'Unit is in another agency'}); unitStatuses[String(unit).trim().slice(0,80)]={status:st,note:String(note||'').trim().slice(0,200),updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; await saveData(); res.json({ok:true,msg:'Unit status updated'}); });
app.post('/api/unit-status/reset',auth,canPerm('dispatch.manage'),async(req,res)=>{ Object.keys(unitStatuses).forEach(k=>{ if(!unitStatuses[k] || !unitStatuses[k].agencyId || unitStatuses[k].agencyId===agencyOf(req)) delete unitStatuses[k]; }); await saveData(); res.json({ok:true,msg:'All units reset to Available'});





 });


// ---- Fleet Units ----
app.get('/api/fleet-units',auth,(req,res)=>res.json({ok:true,fleetUnits:filterAgency(fleetUnits,agencyOf(req))}));
app.post('/api/fleet-units',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b=req.body||{};
  const unitNum=String(b.unitNumber||b.unit||'').trim().slice(0,30);
  if(!unitNum) return res.json({ok:false,msg:'Unit # required'});
  if(fleetUnits.some(u=>inAgency(u,agencyOf(req)) && String(u.unitNumber).toLowerCase()===unitNum.toLowerCase())) return res.json({ok:false,msg:'Unit # already exists'});
  const u={id:nextFleetUnitId++,unitNumber:unitNum,type:String(b.type||'AMBULANCE').slice(0,30),year:String(b.year||'').slice(0,10),make:String(b.make||'').slice(0,40),model:String(b.model||'').slice(0,40),vin:String(b.vin||'').slice(0,30),plate:String(b.plate||'').slice(0,20),station:String(b.station||'').slice(0,60),odometer:Number(b.odometer||0)||0,fuel:Number(b.fuel||100)||0,lastService:String(b.lastService||'').slice(0,20),nextServiceDate:String(b.nextServiceDate||'').slice(0,20),nextServiceMiles:Number(b.nextServiceMiles||0)||0,maintenanceNotes:String(b.maintenanceNotes||'').slice(0,500),equipment:b.equipment||{},supplies:b.supplies||{},notes:String(b.notes||'').slice(0,500),createdAt:new Date().toISOString(), agencyId:agencyOf(req)};
  fleetUnits.push(u); await saveData(); res.json({ok:true,fleetUnit:u});
});
app.put('/api/fleet-units/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const u=fleetUnits.find(x=>String(x.id)===String(req.params.id));
  if(!u) return res.json({ok:false,msg:'Unit not found'}); if(!inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Unit not found'});
  const b=req.body||{};
  ['type','year','make','model','vin','plate','station','lastService','nextServiceDate','maintenanceNotes','notes'].forEach(k=>{ if(b[k]!==undefined) u[k]=String(b[k]).slice(0,500); });
  ['odometer','fuel','nextServiceMiles'].forEach(k=>{ if(b[k]!==undefined) u[k]=Number(b[k])||0; });
  if(b.unitNumber!==undefined){ const n=String(b.unitNumber).trim().slice(0,30); if(n && !fleetUnits.some(x=>x.id!==u.id && inAgency(x,agencyOf(req)) && String(x.unitNumber).toLowerCase()===n.toLowerCase())) u.unitNumber=n; }
  if(b.equipment!==undefined) u.equipment=b.equipment||{};
  if(b.supplies!==undefined) u.supplies=b.supplies||{};
  await saveData(); res.json({ok:true,fleetUnit:u});
});
app.delete('/api/fleet-units/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const i=fleetUnits.findIndex(x=>String(x.id)===String(req.params.id));
  if(i<0) return res.json({ok:false,msg:'Unit not found'}); if(!inAgency(fleetUnits[i],agencyOf(req))) return res.json({ok:false,msg:'Unit not found'});
  fleetUnits.splice(i,1); await saveData(); res.json({ok:true});
});

// ---- Daily fleet check: vehicle, equipment and supplies. Everyone on the crew can do it. ----
const FLEET_OPTS={VEHICLE:['Good','Needs attention','Out'],EQUIPMENT:['Good','Low','Out','N/A'],SUPPLY:['Stocked','Low','Out']};
const FLEET_OK=['Good','Stocked','N/A'];
const FLEET_DEFAULTS={
  VEHICLE:['Lights and signals','Tires and wheels','Oil, coolant and fluids','Brakes','Windshield and wipers','Mirrors','Doors and latches','Siren and horn','Seat belts and restraints','Cot and wheelchair locks','Interior and exterior clean'],
  EQUIPMENT:['Monitor / Defib','Stretcher / Cot','O2 Main + Portable','AED','Suction Unit','Backboard','Splints','Trauma Bag','Med Bag','Chains','Jumper Cables','Flashlight'],
  SUPPLY:['Gloves','Gauze 4x4','Trauma Dressings','IV Start Kits','NS Bags','O2 Masks','N95 Masks','Tourniquets','EpiPens','Glucose','Blankets','Sharps Container']};
const FLEET_TYPE_RE=/^[A-Z][A-Z_]{0,19}$/;
const FLEET_ORDER="ORDER BY CASE section WHEN 'VEHICLE' THEN 0 WHEN 'EQUIPMENT' THEN 1 ELSE 2 END, sort, id";
async function fleetSeed(aid){
  const n=(await pgPool.query('SELECT COUNT(*)::int n FROM fleet_check_items WHERE agency=$1',[aid])).rows[0].n;
  if(!n){ for(const sec of Object.keys(FLEET_DEFAULTS)){ let i=0; for(const name of FLEET_DEFAULTS[sec]) await pgPool.query('INSERT INTO fleet_check_items (agency,section,name,sort,unit_type) VALUES ($1,$2,$3,$4,$5)',[aid,sec,name,i++,'']); } }
}
// Which list applies to a unit type: its own if it has one, else the default list ('').
async function fleetScope(aid,type){
  aid=String(aid); await fleetSeed(aid); type=String(type||'').toUpperCase();
  if(FLEET_TYPE_RE.test(type)&&(await pgPool.query('SELECT 1 FROM fleet_check_items WHERE agency=$1 AND unit_type=$2 LIMIT 1',[aid,type])).rows.length) return {scope:type,custom:true};
  return {scope:'',custom:false};
}
async function fleetItems(aid,all,type){
  const sc=await fleetScope(aid,type);
  return (await pgPool.query('SELECT id,section,name,sort,active FROM fleet_check_items WHERE agency=$1 AND unit_type=$2'+(all?'':' AND active')+' '+FLEET_ORDER,[String(aid),sc.scope])).rows;
}
app.get('/api/fleet-checks/items',auth,async(req,res)=>{ try{ const aid=String(agencyOf(req)), all=hasPerm(req.user,'dispatch.manage'), type=String(req.query.type||'').toUpperCase(), sc=await fleetScope(aid,type);
  const ct=(await pgPool.query("SELECT DISTINCT unit_type FROM fleet_check_items WHERE agency=$1 AND unit_type<>'' ORDER BY unit_type",[aid])).rows.map(r=>r.unit_type);
  res.json({ok:true,items:await fleetItems(aid,all,type),options:FLEET_OPTS,type:sc.custom?sc.scope:'',custom:sc.custom,customTypes:ct}); }catch(e){ res.json({ok:false,msg:'Could not load the checklist'}); } });
app.post('/api/fleet-checks/items',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const b=req.body||{}, sec=String(b.section||''), name=String(b.name||'').trim().slice(0,60), aid=String(agencyOf(req)), type=String(b.type||'').toUpperCase();
  if(!FLEET_OPTS[sec]) return res.json({ok:false,msg:'Choose a section'}); if(!name) return res.json({ok:false,msg:'Give the item a name'});
  const sc=await fleetScope(aid,type); if(type&&!sc.custom) return res.json({ok:false,msg:'This unit type uses the default list. Customize it first.'});
  if((await pgPool.query('SELECT 1 FROM fleet_check_items WHERE agency=$1 AND unit_type=$2 AND section=$3 AND lower(name)=lower($4)',[aid,sc.scope,sec,name])).rows.length) return res.json({ok:false,msg:'That item is already on the list'});
  await pgPool.query('INSERT INTO fleet_check_items (agency,section,name,sort,unit_type) VALUES ($1,$2,$3,COALESCE((SELECT MAX(sort)+1 FROM fleet_check_items WHERE agency=$1 AND unit_type=$4 AND section=$2),0),$4)',[aid,sec,name,sc.scope]); auditLog(req.user,'fleet.item_added',name,{section:sec,type:sc.scope}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not add the item'}); } });
app.put('/api/fleet-checks/items/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const id=parseInt(req.params.id,10), aid=String(agencyOf(req)), b=req.body||{};
  const it=(await pgPool.query('SELECT * FROM fleet_check_items WHERE id=$1 AND agency=$2',[id,aid])).rows[0]; if(!it) return res.json({ok:false,msg:'Item not found'});
  if(b.name!==undefined){ const n=String(b.name).trim().slice(0,60); if(!n) return res.json({ok:false,msg:'Give the item a name'}); if((await pgPool.query('SELECT 1 FROM fleet_check_items WHERE agency=$1 AND unit_type=$2 AND section=$3 AND lower(name)=lower($4) AND id<>$5',[aid,it.unit_type,it.section,n,id])).rows.length) return res.json({ok:false,msg:'That item is already on the list'}); await pgPool.query('UPDATE fleet_check_items SET name=$1 WHERE id=$2',[n,id]); }
  if(b.active!==undefined) await pgPool.query('UPDATE fleet_check_items SET active=$1 WHERE id=$2',[b.active===true,id]);
  if(b.move==='up'||b.move==='down'){ const rows=(await pgPool.query('SELECT id FROM fleet_check_items WHERE agency=$1 AND unit_type=$2 AND section=$3 ORDER BY sort,id',[aid,it.unit_type,it.section])).rows.map(r=>r.id), i=rows.indexOf(id), j=b.move==='up'?i-1:i+1; if(j>=0&&j<rows.length){ const t=rows[i]; rows[i]=rows[j]; rows[j]=t; for(let k=0;k<rows.length;k++) await pgPool.query('UPDATE fleet_check_items SET sort=$1 WHERE id=$2',[k,rows[k]]); } }
  auditLog(req.user,'fleet.item_changed',it.name,{type:it.unit_type}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not change the item'}); } });
app.delete('/api/fleet-checks/items/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const id=parseInt(req.params.id,10), aid=String(agencyOf(req));
  const it=(await pgPool.query('SELECT * FROM fleet_check_items WHERE id=$1 AND agency=$2',[id,aid])).rows[0]; if(!it) return res.json({ok:false,msg:'Item not found'});
  if(it.unit_type&&(await pgPool.query('SELECT COUNT(*)::int n FROM fleet_check_items WHERE agency=$1 AND unit_type=$2',[aid,it.unit_type])).rows[0].n<2) return res.json({ok:false,msg:'That is the last item. Use "Use the default list" to go back to the default.'});
  await pgPool.query('DELETE FROM fleet_check_items WHERE id=$1',[id]); auditLog(req.user,'fleet.item_removed',it.name,{type:it.unit_type}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not remove the item'}); } });
// Give a unit type its own list, starting as a copy of the default list.
app.post('/api/fleet-checks/types/:type/customize',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const aid=String(agencyOf(req)), type=String(req.params.type||'').toUpperCase();
  if(!FLEET_TYPE_RE.test(type)) return res.json({ok:false,msg:'Unknown unit type'}); const sc=await fleetScope(aid,type); if(sc.custom) return res.json({ok:false,msg:'This unit type already has its own list'});
  await pgPool.query("INSERT INTO fleet_check_items (agency,section,name,sort,active,unit_type) SELECT agency,section,name,sort,active,$2 FROM fleet_check_items WHERE agency=$1 AND unit_type=''",[aid,type]);
  auditLog(req.user,'fleet.type_customized',type,{}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not create the list'}); } });
// Go back to the default list. Past checks keep their answers.
app.delete('/api/fleet-checks/types/:type',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const aid=String(agencyOf(req)), type=String(req.params.type||'').toUpperCase();
  if(!FLEET_TYPE_RE.test(type)) return res.json({ok:false,msg:'Unknown unit type'}); await pgPool.query('DELETE FROM fleet_check_items WHERE agency=$1 AND unit_type=$2',[aid,type]);
  auditLog(req.user,'fleet.type_reset',type,{}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not reset the list'}); } });
// Import a checklist. The web app reads the file or pasted text and sends the rows. mode 'add' appends what is new; 'replace' makes the file the list and turns off anything not in it.
app.post('/api/fleet-checks/import',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b=req.body||{}, aid=String(agencyOf(req)), type=String(b.type||'').toUpperCase(), mode=b.mode==='replace'?'replace':'add';
  if(type&&!FLEET_TYPE_RE.test(type)) return res.json({ok:false,msg:'Unknown unit type'});
  const seen=new Set(), rows=[]; for(const x of (Array.isArray(b.items)?b.items.slice(0,400):[])){ const sec=String(x&&x.section||''), name=String(x&&x.name||'').replace(/\s+/g,' ').trim().slice(0,60); if(!FLEET_OPTS[sec]||!name) continue; const k=sec+'|'+name.toLowerCase(); if(seen.has(k)) continue; seen.add(k); rows.push({sec,name}); }
  if(!rows.length) return res.json({ok:false,msg:'There are no items to import'});
  let cl; try{ const sc=await fleetScope(aid,type); cl=await pgPool.connect(); await cl.query('BEGIN');
    if(type&&!sc.custom&&mode==='add') await cl.query("INSERT INTO fleet_check_items (agency,section,name,sort,active,unit_type) SELECT agency,section,name,sort,active,$2 FROM fleet_check_items WHERE agency=$1 AND unit_type=''",[aid,type]);
    const scope=type||'', ex=(await cl.query('SELECT id,section,name,active,sort FROM fleet_check_items WHERE agency=$1 AND unit_type=$2',[aid,scope])).rows, used=new Set(), pos={}, res2={added:0,kept:0,reactivated:0,turnedOff:0};
    const maxSort={}; for(const e of ex) maxSort[e.section]=Math.max(maxSort[e.section]===undefined?-1:maxSort[e.section],e.sort);
    for(const r of rows){ const f=ex.find(e=>e.section===r.sec&&e.name.toLowerCase()===r.name.toLowerCase()); pos[r.sec]=(pos[r.sec]===undefined?0:pos[r.sec]+1);
      if(f){ used.add(f.id); res2.kept++; if(!f.active){ await cl.query('UPDATE fleet_check_items SET active=true WHERE id=$1',[f.id]); res2.reactivated++; } if(mode==='replace') await cl.query('UPDATE fleet_check_items SET sort=$1 WHERE id=$2',[pos[r.sec],f.id]); }
      else { const so=mode==='replace'?pos[r.sec]:(maxSort[r.sec]=(maxSort[r.sec]===undefined?0:maxSort[r.sec]+1)); await cl.query('INSERT INTO fleet_check_items (agency,section,name,sort,unit_type) VALUES ($1,$2,$3,$4,$5)',[aid,r.sec,r.name,so,scope]); res2.added++; } }
    if(mode==='replace') for(const e of ex) if(!used.has(e.id)){ if(e.active) res2.turnedOff++; await cl.query('UPDATE fleet_check_items SET active=false, sort=$1 WHERE id=$2',[1000+e.sort,e.id]); }
    await cl.query('COMMIT'); auditLog(req.user,'fleet.import',type||'default',{mode,added:res2.added,kept:res2.kept,turnedOff:res2.turnedOff}); res.json({ok:true,...res2});
  }catch(e){ try{ if(cl) await cl.query('ROLLBACK'); }catch(_){} console.error('[fleet-import]',e.message); res.json({ok:false,msg:'Could not import the checklist'}); } finally{ if(cl) cl.release(); } });
// Latest check for each unit today, and what was wrong.
app.get('/api/fleet-checks/status',auth,async(req,res)=>{ try{ const aid=String(agencyOf(req)), d=reqToday();
  const r=await pgPool.query('SELECT DISTINCT ON (unit) id,unit,checked_by,created_at,problems FROM fleet_checks WHERE agency=$1 AND check_date=$2 ORDER BY unit,id DESC',[aid,d]);
  const pr=r.rows.length?await pgPool.query("SELECT check_id,section,item,status FROM fleet_check_results WHERE check_id=ANY($1::int[]) AND status<>ALL($2::text[]) ORDER BY id",[r.rows.map(x=>x.id),FLEET_OK]):{rows:[]};
  res.json({ok:true,date:d,checks:r.rows.map(x=>({id:x.id,unit:x.unit,by:x.checked_by,at:x.created_at,problems:x.problems,issues:pr.rows.filter(y=>y.check_id===x.id).map(y=>({section:y.section,item:y.item,status:y.status}))}))}); }catch(e){ res.json({ok:false,msg:'Could not load checks'}); } });
app.get('/api/fleet-checks',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const unit=String(req.query.unit||''), days=Math.min(90,Math.max(1,parseInt(req.query.days,10)||14));
  const r=await pgPool.query("SELECT id,unit,check_date,checked_by,odometer,fuel,notes,problems,created_at FROM fleet_checks WHERE agency=$1 AND ($2='' OR unit=$2) AND check_date>=(now()-make_interval(days=>$3::int))::date ORDER BY id DESC LIMIT 200",[String(agencyOf(req)),unit,days]);
  res.json({ok:true,checks:r.rows.map(x=>({id:x.id,unit:x.unit,date:x.check_date instanceof Date?x.check_date.toLocaleDateString('en-CA'):String(x.check_date).slice(0,10),by:x.checked_by,odometer:x.odometer,fuel:x.fuel,notes:x.notes,problems:x.problems,at:x.created_at}))}); }catch(e){ res.json({ok:false,msg:'Could not load history'}); } });
app.get('/api/fleet-checks/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ const c=(await pgPool.query('SELECT * FROM fleet_checks WHERE id=$1 AND agency=$2',[parseInt(req.params.id,10),String(agencyOf(req))])).rows[0]; if(!c) return res.json({ok:false,msg:'Not found'});
  const r=await pgPool.query('SELECT section,item,status FROM fleet_check_results WHERE check_id=$1 ORDER BY id',[c.id]); res.json({ok:true,check:{id:c.id,unit:c.unit,by:c.checked_by,odometer:c.odometer,fuel:c.fuel,notes:c.notes,at:c.created_at},results:r.rows}); }catch(e){ res.json({ok:false,msg:'Could not load the check'}); } });
app.post('/api/fleet-checks',auth,async(req,res)=>{ try{
  if(req.viewAsBy) return res.status(403).json({ok:false,msg:'Not available while previewing'});
  const b=req.body||{}, aid=String(agencyOf(req)), unit=String(b.unit||'').trim();
  const fu=fleetUnits.find(u=>inAgency(u,aid)&&String(u.unitNumber)===unit); if(!fu) return res.json({ok:false,msg:'Unit not found'});
  const items=await fleetItems(aid,false,fu.type), got=new Map(); const rs=Array.isArray(b.results)?b.results.slice(0,300):[];
  for(const x of rs){ const it=items.find(i=>i.section===x.section&&i.name===x.item); if(!it||!FLEET_OPTS[it.section].includes(x.status)) return res.json({ok:false,msg:'One of the answers is not valid. Reload the page and try again.'}); got.set(it.id,x); }
  const miss=items.filter(i=>!got.has(i.id)); if(miss.length) return res.json({ok:false,msg:'Please answer every item. Missing: '+miss.slice(0,3).map(i=>i.name).join(', ')+(miss.length>3?' and more':'')});
  const num=(v,lo,hi)=>{ if(v===''||v===null||v===undefined) return null; v=Math.round(Number(v)); return Number.isFinite(v)&&v>=lo&&v<=hi?v:undefined; };
  const odo=num(b.odometer,0,3000000), fuel=num(b.fuel,0,100); if(odo===undefined) return res.json({ok:false,msg:'Check the odometer reading'}); if(fuel===undefined) return res.json({ok:false,msg:'Fuel must be 0 to 100'});
  const bad=[...got.values()].filter(x=>!FLEET_OK.includes(x.status)), who=reqName(req.user), notes=String(b.notes||'').trim().slice(0,500);
  const c=(await pgPool.query('INSERT INTO fleet_checks (agency,unit,check_date,checked_by_id,checked_by,odometer,fuel,notes,problems) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[aid,unit,reqToday(),req.user.id,who,odo,fuel,notes,bad.length])).rows[0];
  for(const x of got.values()) await pgPool.query('INSERT INTO fleet_check_results (check_id,section,item,status) VALUES ($1,$2,$3,$4)',[c.id,x.section,x.item,x.status]);
  if(odo!==null) fu.odometer=odo; if(fuel!==null) fu.fuel=fuel; if(odo!==null||fuel!==null) await saveData();
  auditLog(req.user,'fleet.check',unit,{id:c.id,problems:bad.length});
  if(bad.length){ try{ createNotification('fleet_issue','Fleet check: '+unit+' has '+bad.length+' problem'+(bad.length===1?'':'s'),bad.slice(0,5).map(x=>x.item+' ('+x.status+')').join(', ')+(bad.length>5?' and '+(bad.length-5)+' more':'')+'. Checked by '+who+'.',{target:'coverage',agencyId:aid}); }catch(e){} }
  res.json({ok:true,problems:bad.length}); }catch(e){ console.error('[fleet-check]',e.message); res.json({ok:false,msg:'Could not save the check'}); } });

// ---- PRIVATE MESSAGING (revamped) ----
// Delete semantics: delete-for-me hides for that user only (deletedFor[]);
// delete-for-everyone (sender only) tombstones text for both.
// A message is purged once both parties have deleted it for themselves.
function pruneMessages(){ const before=MESSAGES.length; MESSAGES=MESSAGES.filter(m=>{ const cfg=messageConfigByAgency[m.agencyId||DEFAULT_AGENCY_ID]||MESSAGE_CONFIG; if(!cfg.retentionDays||cfg.retentionDays<=0) return true; return new Date(m.createdAt).getTime()>=Date.now()-cfg.retentionDays*24*60*60*1000; }); return before-MESSAGES.length; }
function msgVisibleTo(m,me){ return !(Array.isArray(m.deletedFor)&&m.deletedFor.includes(me)); }
function msgPublic(m){ return {id:m.id,from:m.from,to:m.to,text:m.deleted?'':m.text,createdAt:m.createdAt,read:!!m.read,deleted:!!m.deleted,replyTo:m.replyTo||null,forwarded:!!m.forwarded,reactions:m.reactions||{}}; }
function userCard(u){ const name=((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; return {id:u.id,user:u.username,name,avatar_url:u.avatar_url||'',role:u.role||'',position:u.position||''}; }
app.get('/api/messages/conversations',auth,(req,res)=>{
  const me=req.user.username; const map={};
  MESSAGES.filter(m=>(m.from===me||m.to===me)&&msgVisibleTo(m,me)).forEach(m=>{
    const other=m.from===me?m.to:m.from;
    if(!map[other]) map[other]={lastMessage:m,unread:0};
    if(new Date(m.createdAt)>=new Date(map[other].lastMessage.createdAt)) map[other].lastMessage=m;
    if(m.to===me&&!m.read&&!m.deleted) map[other].unread++;
  });
  const convs=Object.keys(map).map(un=>{
    const u=USERS.find(x=>x.username===un);
    const card=u?userCard(u):{user:un,name:un,role:'',position:'',online:false};
    return {...card,lastMessage:msgPublic(map[un].lastMessage),unread:map[un].unread};
  }).sort((a,b)=>new Date(b.lastMessage.createdAt)-new Date(a.lastMessage.createdAt));
  res.json({ok:true,me,conversations:convs});
});
app.get('/api/messages/users',auth,(req,res)=>{
  const me=req.user.username;
  const users=USERS.filter(u=>inAgency(u,agencyOf(req))&&u.username!==me&&!isHiddenUser(u)).map(userCard)
    .sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}));
  res.json({ok:true,me,users});
});
app.get('/api/messages/:username',auth,(req,res)=>{
  const me=req.user.username; const other=req.params.username;
  const ou=USERS.find(u=>u.username===other);
  if(!ou||!inAgency(ou,agencyOf(req))) return res.json({ok:false,msg:'User not found'});
  const msgs=MESSAGES.filter(m=>((m.from===me&&m.to===other)||(m.from===other&&m.to===me))&&msgVisibleTo(m,me))
    .sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  let changed=false;
  msgs.forEach(m=>{ if(m.to===me&&!m.read){ m.read=true; changed=true; } });
  if(changed) saveData().catch(()=>{});
  res.json({ok:true,me,peer:userCard(ou),messages:msgs.map(msgPublic)});
});
app.post('/api/messages',auth,async(req,res)=>{
  const me=req.user.username;
  const to=String(req.body.to||'').trim();
  const text=String(req.body.text||'').trim().slice(0,2000);
  if(!to||!text) return res.json({ok:false,msg:'Recipient and message required'});
  if(to===me) return res.json({ok:false,msg:'Cannot message yourself'});
  const rec=USERS.find(u=>u.username===to);
  if(!rec||!inAgency(rec,agencyOf(req))) return res.json({ok:false,msg:'User not found'});
  let replyTo=null;
  if(req.body.replyToId){ const rm=MESSAGES.find(m=>m.id===parseInt(req.body.replyToId));
    if(rm&&(rm.from===me||rm.to===me)&&!rm.deleted) replyTo={id:rm.id,from:rm.from,text:String(rm.text||'').slice(0,140)}; }
  const msg={id:nextMessageId++,from:me,to,text,createdAt:new Date().toISOString(),read:false,agencyId:agencyOf(req),deletedFor:[],reactions:{},replyTo,forwarded:!!req.body.forwarded};
  MESSAGES.push(msg); await saveData();
  try{ createNotification('message_new','New message from '+me,text.slice(0,120),{targetUserId:rec.id,target:'user'}); }catch(e){} saveData().catch(()=>{});
  res.json({ok:true,message:msgPublic(msg)});
});
app.post('/api/messages/:id/react',auth,async(req,res)=>{
  const me=req.user.username; const m=MESSAGES.find(x=>x.id===parseInt(req.params.id));
  if(!m||(m.from!==me&&m.to!==me)||m.deleted) return res.json({ok:false,msg:'Message not found'});
  const emoji=String(req.body.emoji||'').slice(0,8); if(!emoji) return res.json({ok:false,msg:'Emoji required'});
  m.reactions=m.reactions||{};
  Object.keys(m.reactions).forEach(e=>{ m.reactions[e]=m.reactions[e].filter(u=>u!==me); if(!m.reactions[e].length) delete m.reactions[e]; });
  if(req.body.toggle!==false){ (m.reactions[emoji]=m.reactions[emoji]||[]).push(me); }
  await saveData();
  const out={type:'msg-react',id:m.id,reactions:m.reactions,from:m.from,to:m.to};
  res.json({ok:true,id:m.id,reactions:m.reactions});
});
// DELETE conversation: for me only. Other side keeps their copy.
app.delete('/api/messages/conversation/:user',auth,async(req,res)=>{
  const me=req.user.username; const other=decodeURIComponent(req.params.user);
  let hidden=0;
  MESSAGES.forEach(m=>{ if((m.from===me&&m.to===other)||(m.from===other&&m.to===me)){
    m.deletedFor=Array.isArray(m.deletedFor)?m.deletedFor:[];
    if(!m.deletedFor.includes(me)){ m.deletedFor.push(me); hidden++; } } });
  MESSAGES=MESSAGES.filter(m=>!(Array.isArray(m.deletedFor)&&m.deletedFor.includes(m.from)&&m.deletedFor.includes(m.to)));
  await saveData();
  res.json({ok:true,deleted:hidden});
});
// DELETE one message: ?scope=me (default) or ?scope=everyone (sender only)
app.delete('/api/messages/:id',auth,async(req,res)=>{
  const id=parseInt(req.params.id); const me=req.user.username;
  const scope=String(req.query.scope||(req.body&&req.body.scope)||'me');
  const idx=MESSAGES.findIndex(m=>m.id===id);
  if(idx===-1) return res.json({ok:true,id,alreadyGone:true});
  const m=MESSAGES[idx];
  if(m.from!==me&&m.to!==me) return res.json({ok:false,msg:'Not allowed'});
  if(scope==='everyone'){
    if(m.from!==me) return res.json({ok:false,msg:'Only the sender can delete for everyone'});
    m.deleted=true; m.deletedAt=new Date().toISOString(); m.text=''; m.reactions={};
    await saveData();
    const out={type:'msg-deleted',id,scope:'everyone',from:m.from,to:m.to};
    return res.json({ok:true,id,scope});
  }
  m.deletedFor=Array.isArray(m.deletedFor)?m.deletedFor:[];
  if(!m.deletedFor.includes(me)) m.deletedFor.push(me);
  if(m.deletedFor.includes(m.from)&&m.deletedFor.includes(m.to)) MESSAGES.splice(idx,1);
  await saveData();
  res.json({ok:true,id,scope:'me'});
});
app.get('/api/messages-config',auth,requirePerm('agency.manage'),(req,res)=>res.json({ok:true,config:messageConfigByAgency[agencyOf(req)]||MESSAGE_CONFIG}));
app.post('/api/messages-config',auth,requirePerm('agency.manage'),async(req,res)=>{
  const d=parseInt(req.body.retentionDays);
  if(isNaN(d)||d<0) return res.json({ok:false,msg:'Retention must be 0 (forever) or days'});
  messageConfigByAgency[agencyOf(req)]={retentionDays:d}; if(agencyOf(req)===DEFAULT_AGENCY_ID) MESSAGE_CONFIG={retentionDays:d}; const pruned=pruneMessages(); await saveData();
  res.json({ok:true,config:messageConfigByAgency[agencyOf(req)]||MESSAGE_CONFIG,pruned});
});
setInterval(()=>{ try{ const p=pruneMessages(); if(p>0) saveData().catch(()=>{}); }catch(e){} }, 60*60*1000);

app.get('*',(req,res,next)=>{ if(req.path.startsWith('/api/')) return next(); res.setHeader('Cache-Control','no-cache'); res.sendFile(path.join(__dirname,'web','dist','index.html'),e=>{ if(e) res.status(404).send('The app is not built yet: run npm install && npm run build inside the web folder.'); }); });
const __server=http.createServer(app);
__server.listen(PORT, ()=>{
  // HOLIDAY THEMES - public read, admin write
app.get('/api/holiday-themes', optionalAuth, (req,res)=>{ const aid=(req.user&&req.user.agencyId)||req.query.agency||req.headers['x-agency']||DEFAULT_AGENCY_ID; res.json({ok:true,agencyId:aid,holidayThemes:getHolidayThemesFor(aid)}); });
app.post('/api/holiday-themes', auth, requirePerm('holidays.manage'), async(req,res)=>{
  const b = req.body||{};
  const _aid=agencyOf(req); const _themes = {
 enabled: b.enabled!==false,
    christmas: b.christmas!==false,
    thanksgiving: b.thanksgiving!==false,
    halloween: b.halloween!==false,
 valentines: b.valentines!==false,
 easter: b.easter!==false,
 memorial: b.memorial!==false,
 independence: b.independence!==false
  }; holidayThemesByAgency[_aid]=_themes; if(_aid===DEFAULT_AGENCY_ID) holidayThemes=_themes;
  // persist - try saveState if exists, else save()
  try{ await saveData(); }catch(e){ console.log('holidayThemes save warn', e.message); }
  res.json({ok:true,agencyId:_aid,holidayThemes:_themes});
});
console.log('Listening '+PORT);
  initDB().then(async()=>{
    await syncRoads(); await syncWeather(); await syncNwsAlerts(); for(const _a of [...new Set((USERS||[]).map(u=>u.agencyId||DEFAULT_AGENCY_ID))]){ try{ await checkCoverage(_a); }catch(e){} }
    setInterval(async()=>{ await syncRoads(); await syncWeather(); await syncNwsAlerts(); for(const _a of [...new Set((USERS||[]).map(u=>u.agencyId||DEFAULT_AGENCY_ID))]){ try{ await checkCoverage(_a); }catch(e){} } }, 10*60*1000);
  });
});


// --- Multi-tenant branding (Phase 1) ---
let __agencies = { [DEFAULT_AGENCY_ID]: {id:DEFAULT_AGENCY_ID, name:DEFAULT_AGENCY_NAME} };
let __agenciesLoaded=false;
function agencyRowToObj(r){ const d=r.data||{}; return {id:r.id,slug:r.slug||d.slug||r.id,name:r.name||d.name||'',shortName:r.short_name||d.shortName||'',fullName:r.full_name||d.fullName||'',tagline:r.tagline||d.tagline||'',city:r.city||d.city||'',state:r.state||d.state||'',logo:r.logo||d.logo||'',primary:r.primary_color||d.primary||d.primaryColor||'#C1272D',accent:r.accent_color||d.accent||d.accentColor||'#FFD100',plan:r.plan||d.plan||'starter',status:r.status||d.status||'active',userLimit:r.user_limit||d.userLimit||50,billingEmail:r.billing_email||d.billingEmail||'',trialEndsAt:r.trial_ends_at?new Date(r.trial_ends_at).toISOString():(d.trialEndsAt||null),stripeCustomerId:r.stripe_customer_id||d.stripeCustomerId||null,stripeSubscriptionId:r.stripe_subscription_id||d.stripeSubscriptionId||null,weatherLabel:r.weather_label||d.weatherLabel||d.city||'',weatherLat:(r.weather_lat!=null?r.weather_lat:(d.weatherLat!=null?d.weatherLat:null)),weatherLon:(r.weather_lon!=null?r.weather_lon:(d.weatherLon!=null?d.weatherLon:null)),timezone:r.timezone||d.timezone||APP_TZ}; }

async function loadAgencies(){ try{ if(!pgPool) return; const r=await pgPool.query("SELECT * FROM agencies"); if(r.rows.length){ const next={}; for(const row of r.rows) next[row.id]=agencyRowToObj(row); __agencies=next; } __agenciesLoaded=true; }catch(e){ console.error('load agencies failed',e.message); } }
async function saveAgencies(){ try{ if(!pgPool) return; if(!__agenciesLoaded){ console.warn('[saveAgencies] blocked: agencies not loaded'); return; }
 for(const [id,a] of Object.entries(__agencies)){
  await pgPool.query(`INSERT INTO agencies(id,data,slug,name,short_name,full_name,tagline,city,state,logo,primary_color,accent_color,plan,status,user_limit,billing_email,trial_ends_at,stripe_customer_id,stripe_subscription_id,weather_label,weather_lat,weather_lon,timezone,updated_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW())
   ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data,slug=EXCLUDED.slug,name=EXCLUDED.name,short_name=EXCLUDED.short_name,full_name=EXCLUDED.full_name,tagline=EXCLUDED.tagline,city=EXCLUDED.city,state=EXCLUDED.state,logo=EXCLUDED.logo,primary_color=EXCLUDED.primary_color,accent_color=EXCLUDED.accent_color,plan=EXCLUDED.plan,status=EXCLUDED.status,user_limit=EXCLUDED.user_limit,billing_email=EXCLUDED.billing_email,trial_ends_at=EXCLUDED.trial_ends_at,stripe_customer_id=EXCLUDED.stripe_customer_id,stripe_subscription_id=EXCLUDED.stripe_subscription_id,weather_label=EXCLUDED.weather_label,weather_lat=EXCLUDED.weather_lat,weather_lon=EXCLUDED.weather_lon,timezone=EXCLUDED.timezone,updated_at=NOW()`,
   [id,JSON.stringify(a),a.slug||id,a.name||'',a.shortName||'',a.fullName||'',a.tagline||'',a.city||'',a.state||'',a.logo||'',a.primary||'#C1272D',a.accent||'#FFD100',a.plan||'starter',a.status||'active',a.userLimit||50,a.billingEmail||'',a.trialEndsAt||null,a.stripeCustomerId||null,a.stripeSubscriptionId||null,a.weatherLabel||'',(a.weatherLat===undefined?null:a.weatherLat),(a.weatherLon===undefined?null:a.weatherLon),a.timezone||APP_TZ]);
 }
 const ids=Object.keys(__agencies);
 if(ids.length) await pgPool.query("DELETE FROM agencies WHERE id <> ALL($1)",[ids]);
 }catch(e){ console.error('save agencies failed',e.message); } }

function ensureAgencyDefaults(){ for(const [id,a] of Object.entries(__agencies)){ a.slug=a.slug||id; a.plan=a.plan||(id===DEFAULT_AGENCY_ID?'pro':'starter'); a.status=a.status||'active'; a.userLimit=a.userLimit||(a.plan==='pro'?150:50); a.billingEmail=a.billingEmail||''; a.trialEndsAt=a.trialEndsAt||null; a.stripeCustomerId=a.stripeCustomerId||null; a.stripeSubscriptionId=a.stripeSubscriptionId||null; } }
loadAgencies().then(async()=>{ ensureAgencyDefaults(); try{ if(pgPool){ const _c=await pgPool.query('SELECT COUNT(*) c FROM agencies'); if(+_c.rows[0].c===0) await saveAgencies(); } }catch(e){ console.error('[agencies] default create failed',e.message); } });
function getAgencyForReq(req) {
  const uid = (req.user && req.user.agencyId) || req.headers['x-agency'];
  return (__agencies[uid] || __agencies[DEFAULT_AGENCY_ID] || {id:DEFAULT_AGENCY_ID, name:DEFAULT_AGENCY_NAME});
}
function optionalAuth(req,res,next){ try{ var h=req.headers.authorization||''; var t=h.startsWith('Bearer ')?h.slice(7):null; if(!t) return next(); var d=jwt.verify(t,JWT_SECRET); if(d.m!==1) return next(); var fresh=null; try{ fresh=USERS.find(function(u){return u.id===d.id;}); }catch(e){} req.user=fresh?__effUser(fresh,d.ag):d; }catch(e){} return next(); }
app.get('/api/agency', optionalAuth, (req,res) => { var a={...getAgencyForReq(req)}; a.timezone=a.timezone||APP_TZ; delete a.stripeCustomerId; delete a.stripeSubscriptionId; delete a.billingEmail; a.hasSubscription=!!getAgencyForReq(req).stripeSubscriptionId; res.json(a); });

app.get('/api/geocode',auth,requirePerm('users.manage'),
async(req,res)=>{ try{
 const q=String(req.query.q||'').trim();
 if(q.length<2) return res.json({ok:true,results:[]});
 const u='https://geocoding-api.open-meteo.com/v1/search?name='
  +encodeURIComponent(q)+'&count=8&language=en&format=json&countryCode=US';
 const d=await (await fetch(u)).json();
 const results=(d.results||[]).filter(x=>x.country_code==='US').map(x=>({
  label:x.name+(x.admin1?', '+x.admin1:'')
   +(x.country_code&&x.country_code!=='US'?', '+x.country:''),
  city:x.name,state:x.admin1||'',lat:x.latitude,lon:x.longitude,
  timezone:x.timezone||APP_TZ}));
 res.json({ok:true,results:results});
}catch(e){ res.json({ok:false,msg:e.message,results:[]}); } });
app.put('/api/agencies/:id',auth,requirePerm('agency.manage'),async(req,res)=>{
  try{
    const id=String(req.params.id||'').trim().toLowerCase();
    if(!id || !__agencies[id]) return res.json({ok:false,msg:'Agency not found'}); if(!canManageAgency(req,id)) return res.status(403).json({ok:false,msg:'Not your agency'});
    const b=req.body||{}; const a=__agencies[id];
    if(b.name!==undefined && String(b.name).trim()) a.name=String(b.name).trim();
    if(b.shortName!==undefined) a.shortName=String(b.shortName).slice(0,10);
    if(b.city!==undefined) a.city=String(b.city).toUpperCase().slice(0,60);
    if(b.fullName!==undefined) a.fullName=String(b.fullName).slice(0,100);
    if(b.tagline!==undefined) a.tagline=String(b.tagline).slice(0,100);
    if(b.logo!==undefined) a.logo=String(b.logo).slice(0,200);
    if(b.primary!==undefined) a.primary=String(b.primary).slice(0,20);
    if(b.accent!==undefined) a.accent=String(b.accent).slice(0,20); if(b.state!==undefined) a.state=String(b.state).slice(0,60); if(b.weatherLabel!==undefined) a.weatherLabel=String(b.weatherLabel).slice(0,100); if(b.weatherLat!==undefined) a.weatherLat=(b.weatherLat===null||b.weatherLat==='')?null:Math.max(-90,Math.min(90,parseFloat(b.weatherLat)||0)); if(b.weatherLon!==undefined) a.weatherLon=(b.weatherLon===null||b.weatherLon==='')?null:Math.max(-180,Math.min(180,parseFloat(b.weatherLon)||0)); if(b.timezone!==undefined) a.timezone=String(b.timezone).slice(0,60)||APP_TZ;
    await saveAgencies(); syncWeather(a.id||req.params.id).catch(()=>{}); syncNwsAlerts(a.id||req.params.id).catch(()=>{}); res.json({ok:true,agency:a});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});
app.delete('/api/agencies/:id',auth,requireSuperAdmin,async(req,res)=>{
  try{
    const id=String(req.params.id||'').trim().toLowerCase();
    if(!id || !__agencies[id]) return res.json({ok:false,msg:'Agency not found'});
    if(id===DEFAULT_AGENCY_ID) return res.json({ok:false,msg:'Cannot delete the default agency'});
    if(req.user && req.user.agencyId===id) return res.json({ok:false,msg:'Cannot delete your own agency'});
    const _norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,''); const inUse=(typeof USERS!=='undefined'?USERS:[]).filter(u=>String(u.agencyId||DEFAULT_AGENCY_ID)===id || _norm(u.agencyId||DEFAULT_AGENCY_ID)===_norm(id));
    if(inUse.length) return res.json({ok:false,msg:'Agency still has '+inUse.length+' user(s). Delete/move them first: '+inUse.map(u=>u.username).join(', ')});
    delete __agencies[id];
    await saveAgencies();
    res.json({ok:true,msg:'Deleted '+id});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});


// --- SaaS: Access Requests + Super Admin ---
let __accessRequests = [];
function _arRowToObj(r){ const o={id:r.id,agencyName:r.agency_name||'',contactName:r.contact_name||'',email:r.email||'',phone:r.phone||'',city:r.city||'',crewSize:r.crew_size,plan:r.plan||'starter',notes:r.notes||'',status:r.status||'pending',createdAt:r.created_at?new Date(r.created_at).toISOString():''}; if(r.agency_id) o.agencyId=r.agency_id; return o; }
async function loadAccessRequests(){ try{ if(!pgPool) return; const r=await pgPool.query("SELECT * FROM access_requests ORDER BY updated_at DESC"); __accessRequests=r.rows.map(_arRowToObj); }catch(e){ console.error('load access requests failed',e.message); } }
async function saveAccessRequest(a){ try{ if(!pgPool) return; await pgPool.query("INSERT INTO access_requests(id,agency_name,contact_name,email,phone,city,crew_size,plan,status,notes,created_at,agency_id,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()) ON CONFLICT(id) DO UPDATE SET agency_name=EXCLUDED.agency_name,contact_name=EXCLUDED.contact_name,email=EXCLUDED.email,phone=EXCLUDED.phone,city=EXCLUDED.city,crew_size=EXCLUDED.crew_size,plan=EXCLUDED.plan,status=EXCLUDED.status,notes=EXCLUDED.notes,created_at=EXCLUDED.created_at,agency_id=EXCLUDED.agency_id,updated_at=NOW()",[String(a.id),a.agencyName||'',a.contactName||'',a.email||'',a.phone||'',a.city||'',(a.crewSize==null?null:Number(a.crewSize)||null),a.plan||'starter',a.status||'pending',a.notes||'',_tsOrNull(a.createdAt),a.agencyId||null]); }catch(e){ console.error('save access request failed',e.message); } }
loadAccessRequests();
function agencyUserCount(id){ return (USERS||[]).filter(u=>(u.agencyId||DEFAULT_AGENCY_ID)===id && String(u.status||'active').toLowerCase()!=='inactive').length; }
function publicAgency(a){ return {...a, userCount:agencyUserCount(a.id||a.slug)}; }

const __accessHits=new Map(); app.post('/api/access-requests', async(req,res)=>{ const _aip=String(req.headers['cf-connecting-ip']||req.socket.remoteAddress||''); const _now=Date.now(); const _hits=(__accessHits.get(_aip)||[]).filter(t=>_now-t<3600000); if(_hits.length>=5) return res.status(429).json({ok:false,msg:'Too many requests - try again later'}); _hits.push(_now); __accessHits.set(_aip,_hits);
  const b=req.body||{};
  const agencyName=String(b.agencyName||b.agency||'').trim().slice(0,100);
  const contactName=String(b.contactName||b.name||'').trim().slice(0,80);
  const email=String(b.email||'').trim().slice(0,100);
  if(!agencyName||!contactName||!/.+@.+\..+/.test(email)) return res.json({ok:false,msg:'Agency, contact name, and valid email required'});
  const a={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),agencyName,contactName,email,phone:String(b.phone||'').slice(0,40),city:String(b.city||'').slice(0,60),crewSize:parseInt(b.crewSize)||null,plan:['starter','pro'].includes(b.plan)?b.plan:'starter',notes:String(b.notes||'').slice(0,1000),status:'pending',createdAt:new Date().toISOString()};
  __accessRequests.unshift(a); await saveAccessRequest(a);
  try{ createNotification('access_request','Access Request: '+agencyName, contactName+' <'+email+'> plan:'+a.plan, {target:'admins',agencyId:DEFAULT_AGENCY_ID}); }catch(e){}
  res.json({ok:true,msg:'Request received. We will review and contact you.',id:a.id});
});
app.get('/api/superadmin/access-requests',auth,requireSuperAdmin,(req,res)=>res.json({ok:true,requests:__accessRequests}));
app.patch('/api/superadmin/access-requests/:id',auth,requireSuperAdmin,async(req,res)=>{
  const a=__accessRequests.find(x=>String(x.id)===String(req.params.id)); if(!a) return res.json({ok:false,msg:'Not found'});
  if(['pending','approved','rejected'].includes(req.body.status)) a.status=req.body.status;
  await saveAccessRequest(a); res.json({ok:true,request:a});
});
app.delete('/api/superadmin/access-requests/:id',auth,requireSuperAdmin,async(req,res)=>{
  const id=String(req.params.id); if(!__accessRequests.some(x=>String(x.id)===id)) return res.json({ok:false,msg:'Not found'});
  try{ if(pgPool) await pgPool.query("DELETE FROM access_requests WHERE id=$1",[id]); }catch(e){ return res.json({ok:false,msg:'Could not delete'}); }
  __accessRequests=__accessRequests.filter(x=>String(x.id)!==id); res.json({ok:true});
});
app.delete('/api/superadmin/access-requests',auth,requireSuperAdmin,async(req,res)=>{
  const gone=__accessRequests.filter(x=>x.status!=='pending').map(x=>String(x.id));
  try{ if(pgPool&&gone.length) await pgPool.query("DELETE FROM access_requests WHERE id = ANY($1::text[])",[gone]); }catch(e){ return res.json({ok:false,msg:'Could not delete'}); }
  __accessRequests=__accessRequests.filter(x=>x.status==='pending'); res.json({ok:true,removed:gone.length});
});

// ---- Training: certifications, attached files, task book phase sign-offs ----
const __trManager=u=>hasPerm(u,'training.manage');
const __trFto=u=>hasPerm(u,'training.manage')||(!!u&&u.isFto===true);
const __trName=u=>((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username;
const __trDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?String(v):null;
const __trDir=path.join(__dirname,'training-files');
let __trReady=null;
function __trEnsure(){ if(!pgPool) return Promise.reject(new Error('Database required')); if(!__trReady) __trReady=(async()=>{
  await pgPool.query(`CREATE TABLE IF NOT EXISTS training_certs (id SERIAL PRIMARY KEY, agency_id TEXT NOT NULL, user_id INT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', number TEXT NOT NULL DEFAULT '', issued DATE, expires DATE, notes TEXT NOT NULL DEFAULT '', created_by INT, created_at TIMESTAMPTZ DEFAULT NOW())`);
  await pgPool.query(`CREATE INDEX IF NOT EXISTS training_certs_user_idx ON training_certs (agency_id, user_id)`);
  await pgPool.query(`CREATE TABLE IF NOT EXISTS training_files (id SERIAL PRIMARY KEY, agency_id TEXT NOT NULL, owner_type TEXT NOT NULL, owner_id TEXT NOT NULL, original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', size INT NOT NULL DEFAULT 0, uploaded_by INT, uploaded_at TIMESTAMPTZ DEFAULT NOW())`);
  await pgPool.query(`CREATE INDEX IF NOT EXISTS training_files_owner_idx ON training_files (agency_id, owner_type, owner_id)`);
  await pgPool.query(`CREATE TABLE IF NOT EXISTS fto_phase_status (agency_id TEXT NOT NULL, trainee_id INT NOT NULL, book TEXT NOT NULL, phase INT NOT NULL, due_date DATE, fto_signed_by TEXT, fto_signed_at TIMESTAMPTZ, sup_signed_by TEXT, sup_signed_at TIMESTAMPTZ, PRIMARY KEY (agency_id, trainee_id, book, phase))`);
})().catch(e=>{ __trReady=null; throw e; }); return __trReady; }
const __trUpload=multer({storage:multer.diskStorage({destination:(req,f,cb)=>{ try{fs.mkdirSync(__trDir,{recursive:true});}catch(e){} cb(null,__trDir); },filename:(req,f,cb)=>cb(null,require('crypto').randomBytes(16).toString('hex')+path.extname(f.originalname||'').toLowerCase().replace(/[^.a-z0-9]/g,'').slice(0,8))}),limits:{fileSize:10*1024*1024},fileFilter:(req,f,cb)=>{ if(/^(application\/pdf|image\/(png|jpeg|webp|gif)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/.test(f.mimetype)) cb(null,true); else cb(new Error('Allowed: PDF, picture or Word file')); }});
const __trUnlink=name=>{ try{ fs.unlinkSync(path.join(__trDir,String(name).replace(/[^a-f0-9.]/g,''))); }catch(e){} };
const __trUserOk=(req,id)=>{ const u=USERS.find(x=>String(x.id)===String(id)); return u&&(isSuperAdmin(req.user)||inAgency(u,agencyOf(req)))?u:null; };
async function __trCertOf(req,id){ const r=await pgPool.query('SELECT * FROM training_certs WHERE id=$1',[Number(id)||0]); const c=r.rows[0]; if(!c) return null; if(c.agency_id!==agencyOf(req)&&!isSuperAdmin(req.user)) return null; if(!__trManager(req.user)&&Number(c.user_id)!==Number(req.user.id)) return null; return c; }
async function __trOwnerOk(req,type,id,write){
  if(type==='cert') return !!(await __trCertOf(req,id));
  if(type==='book'){ const m=String(id).match(/^(\d+):(emt|paramedic)$/); if(!m) return false; if(__trFto(req.user)) return !!__trUserOk(req,m[1]); return !write&&String(req.user.id)===m[1]; }
  return false; }
const __trCols="id,agency_id,user_id,kind,name,number,issued::text AS issued,expires::text AS expires,notes";
function __trCertJson(c,files){ const u=USERS.find(x=>String(x.id)===String(c.user_id)); return {id:c.id,userId:c.user_id,userName:u?__trName(u):'',kind:c.kind,name:c.name,number:c.number,issued:c.issued||'',expires:c.expires||'',notes:c.notes,files:(files||[]).filter(f=>f.owner_type==='cert'&&f.owner_id===String(c.id)).map(f=>({id:f.id,name:f.original_name,size:f.size}))}; }
const __trCertBody=b=>({kind:String(b.kind||'').trim().slice(0,60),name:String(b.name||'').trim().slice(0,120),number:String(b.number||'').trim().slice(0,60),issued:__trDate(b.issued),expires:__trDate(b.expires),notes:String(b.notes||'').trim().slice(0,500)});
async function __trPurgeUser(id){ try{ if(!pgPool) return; await __trEnsure(); const c=await pgPool.query('SELECT id FROM training_certs WHERE user_id=$1',[Number(id)]); const owners=c.rows.map(r=>['cert',String(r.id)]); for(const t of ['emt','paramedic']) owners.push(['book',id+':'+t]); for(const [t,o] of owners){ const f=await pgPool.query('DELETE FROM training_files WHERE owner_type=$1 AND owner_id=$2 RETURNING stored_name',[t,o]); f.rows.forEach(x=>__trUnlink(x.stored_name)); } await pgPool.query('DELETE FROM training_certs WHERE user_id=$1',[Number(id)]); await pgPool.query('DELETE FROM fto_phase_status WHERE trainee_id=$1',[Number(id)]); }catch(e){ console.error('[training] purge failed',e.message); } }
setTimeout(()=>{ if(pgPool) __trEnsure().catch(e=>console.error('[training] tables',e.message)); },4000);
const __trGate=async(req,res,next)=>{ try{ await __trEnsure(); next(); }catch(e){ res.json({ok:false,msg:'Training needs the database'}); } };

app.get('/api/training/certs',auth,__trGate,async(req,res)=>{ try{
  const aid=agencyOf(req); const mgr=__trManager(req.user);
  const r=mgr?await pgPool.query(`SELECT ${__trCols} FROM training_certs WHERE agency_id=$1 ORDER BY expires NULLS LAST, id`,[aid]):await pgPool.query(`SELECT ${__trCols} FROM training_certs WHERE agency_id=$1 AND user_id=$2 ORDER BY expires NULLS LAST, id`,[aid,Number(req.user.id)]);
  const f=await pgPool.query("SELECT id,owner_type,owner_id,original_name,size FROM training_files WHERE agency_id=$1 AND owner_type='cert'",[aid]);
  res.json({ok:true,certs:r.rows.map(c=>__trCertJson(c,f.rows))});
}catch(e){ res.json({ok:false,msg:'Could not load certifications'}); } });
app.post('/api/training/certs',auth,__trGate,async(req,res)=>{ try{
  const b=req.body||{}; const c=__trCertBody(b); if(!c.kind) return res.json({ok:false,msg:'Choose the kind of certification'});
  const uid=(__trManager(req.user)&&b.userId)?b.userId:req.user.id; if(!__trUserOk(req,uid)) return res.json({ok:false,msg:'Person not found'});
  const r=await pgPool.query(`INSERT INTO training_certs(agency_id,user_id,kind,name,number,issued,expires,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${__trCols}`,[agencyOf(req),Number(uid),c.kind,c.name,c.number,c.issued,c.expires,c.notes,Number(req.user.id)]);
  res.json({ok:true,cert:__trCertJson(r.rows[0],[])});
}catch(e){ res.json({ok:false,msg:'Could not save'}); } });
app.put('/api/training/certs/:id',auth,__trGate,async(req,res)=>{ try{
  const cur=await __trCertOf(req,req.params.id); if(!cur) return res.json({ok:false,msg:'Not found'});
  const c=__trCertBody(req.body||{}); if(!c.kind) return res.json({ok:false,msg:'Choose the kind of certification'});
  await pgPool.query('UPDATE training_certs SET kind=$2,name=$3,number=$4,issued=$5,expires=$6,notes=$7 WHERE id=$1',[cur.id,c.kind,c.name,c.number,c.issued,c.expires,c.notes]); res.json({ok:true});
}catch(e){ res.json({ok:false,msg:'Could not save'}); } });
app.delete('/api/training/certs/:id',auth,__trGate,async(req,res)=>{ try{
  const cur=await __trCertOf(req,req.params.id); if(!cur) return res.json({ok:false,msg:'Not found'});
  const f=await pgPool.query("DELETE FROM training_files WHERE owner_type='cert' AND owner_id=$1 RETURNING stored_name",[String(cur.id)]); f.rows.forEach(x=>__trUnlink(x.stored_name));
  await pgPool.query('DELETE FROM training_certs WHERE id=$1',[cur.id]); res.json({ok:true});
}catch(e){ res.json({ok:false,msg:'Could not delete'}); } });

app.get('/api/training/files',auth,__trGate,async(req,res)=>{ try{
  const t=String(req.query.ownerType||''), o=String(req.query.ownerId||''); if(!(await __trOwnerOk(req,t,o,false))) return res.json({ok:false,msg:'Not allowed'});
  const r=await pgPool.query('SELECT id,original_name,size FROM training_files WHERE agency_id=$1 AND owner_type=$2 AND owner_id=$3 ORDER BY id',[agencyOf(req),t,o]);
  res.json({ok:true,files:r.rows.map(f=>({id:f.id,name:f.original_name,size:f.size}))});
}catch(e){ res.json({ok:false,msg:'Could not load files'}); } });
app.post('/api/training/files',auth,__trGate,(req,res,next)=>__trUpload.single('file')(req,res,e=>e?res.json({ok:false,msg:e.code==='LIMIT_FILE_SIZE'?'The file is over 10 MB':e.message}):next()),async(req,res)=>{
  const f=req.file; const drop=()=>{ if(f) try{fs.unlinkSync(f.path);}catch(e){} };
  try{
    if(!f) return res.json({ok:false,msg:'Choose a file'});
    const t=String((req.body||{}).ownerType||''), o=String((req.body||{}).ownerId||'');
    if(!(await __trOwnerOk(req,t,o,true))){ drop(); return res.json({ok:false,msg:'Not allowed'}); }
    const n=await pgPool.query('SELECT COUNT(*)::int AS n FROM training_files WHERE agency_id=$1 AND owner_type=$2 AND owner_id=$3',[agencyOf(req),t,o]);
    if(n.rows[0].n>=20){ drop(); return res.json({ok:false,msg:'Limit is 20 files here'}); }
    const orig=Buffer.from(f.originalname||'file','latin1').toString('utf8').replace(/[\\/\x00-\x1f]/g,'_').slice(0,150)||'file';
    const r=await pgPool.query('INSERT INTO training_files(agency_id,owner_type,owner_id,original_name,stored_name,mime,size,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[agencyOf(req),t,o,orig,f.filename,f.mimetype,f.size,Number(req.user.id)]);
    res.json({ok:true,file:{id:r.rows[0].id,name:orig,size:f.size}});
  }catch(e){ drop(); res.json({ok:false,msg:'Could not save the file'}); } });
async function __trFileOf(req,id,write){ const r=await pgPool.query('SELECT * FROM training_files WHERE id=$1',[Number(id)||0]); const f=r.rows[0]; if(!f) return null; if(f.agency_id!==agencyOf(req)&&!isSuperAdmin(req.user)) return null; return (await __trOwnerOk(req,f.owner_type,f.owner_id,write))?f:null; }
app.get('/api/training/files/:id',auth,__trGate,async(req,res)=>{ try{
  const f=await __trFileOf(req,req.params.id,false); if(!f) return res.status(404).json({ok:false,msg:'Not found'});
  res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Content-Type',f.mime||'application/octet-stream'); res.setHeader('Content-Disposition',"inline; filename*=UTF-8''"+encodeURIComponent(f.original_name));
  res.sendFile(path.join(__trDir,String(f.stored_name).replace(/[^a-f0-9.]/g,'')));
}catch(e){ res.status(500).json({ok:false,msg:'Could not open the file'}); } });
app.delete('/api/training/files/:id',auth,__trGate,async(req,res)=>{ try{
  const f=await __trFileOf(req,req.params.id,true); if(!f) return res.json({ok:false,msg:'Not found'});
  await pgPool.query('DELETE FROM training_files WHERE id=$1',[f.id]); __trUnlink(f.stored_name); res.json({ok:true});
}catch(e){ res.json({ok:false,msg:'Could not delete'}); } });

const __trPhaseJson=r=>({traineeId:r.trainee_id,book:r.book,phase:r.phase,dueDate:r.due_date||'',ftoSignedBy:r.fto_signed_by||'',ftoSignedAt:r.fto_signed_at?new Date(r.fto_signed_at).toISOString():'',supSignedBy:r.sup_signed_by||'',supSignedAt:r.sup_signed_at?new Date(r.sup_signed_at).toISOString():''});
const __trPhaseCols="trainee_id,book,phase,due_date::text AS due_date,fto_signed_by,fto_signed_at,sup_signed_by,sup_signed_at";
app.get('/api/training/phases',auth,__trGate,async(req,res)=>{ try{
  const aid=agencyOf(req); const own=!__trFto(req.user);
  const r=own?await pgPool.query(`SELECT ${__trPhaseCols} FROM fto_phase_status WHERE agency_id=$1 AND trainee_id=$2`,[aid,Number(req.user.id)]):await pgPool.query(`SELECT ${__trPhaseCols} FROM fto_phase_status WHERE agency_id=$1`,[aid]);
  res.json({ok:true,phases:r.rows.map(__trPhaseJson)});
}catch(e){ res.json({ok:false,msg:'Could not load sign-offs'}); } });
app.put('/api/training/phases',auth,__trGate,async(req,res)=>{ try{
  if(!__trFto(req.user)) return res.json({ok:false,msg:'FTO, Supervisor or Site Admin only'});
  const b=req.body||{}; const book=String(b.book||''); const phase=Number(b.phase); const tid=Number(b.traineeId);
  if(!['emt','paramedic'].includes(book)||![0,1,2].includes(phase)||!__trUserOk(req,tid)) return res.json({ok:false,msg:'Bad request'});
  const aid=agencyOf(req); await pgPool.query('INSERT INTO fto_phase_status(agency_id,trainee_id,book,phase) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[aid,tid,book,phase]);
  const cur=(await pgPool.query('SELECT * FROM fto_phase_status WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase])).rows[0]; const who=__trName(req.user); const a=String(b.action||'');
  if(b.dueDate!==undefined){ if(b.dueDate!==''&&!__trDate(b.dueDate)) return res.json({ok:false,msg:'Bad date'}); await pgPool.query('UPDATE fto_phase_status SET due_date=$5 WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase,b.dueDate||null]); }
  if(a==='fto-sign'){ if(cur.sup_signed_at) return res.json({ok:false,msg:'Already signed off by the supervisor'}); await pgPool.query('UPDATE fto_phase_status SET fto_signed_by=$5,fto_signed_at=NOW() WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase,who]); }
  else if(a==='fto-unsign'){ if(cur.sup_signed_at) return res.json({ok:false,msg:'Remove the supervisor sign-off first'}); await pgPool.query('UPDATE fto_phase_status SET fto_signed_by=NULL,fto_signed_at=NULL WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase]); }
  else if(a==='sup-sign'){ if(!__trManager(req.user)) return res.json({ok:false,msg:'Supervisor or Site Admin only'}); if(!cur.fto_signed_at) return res.json({ok:false,msg:'The FTO must sign first'}); await pgPool.query('UPDATE fto_phase_status SET sup_signed_by=$5,sup_signed_at=NOW() WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase,who]); }
  else if(a==='sup-unsign'){ if(!__trManager(req.user)) return res.json({ok:false,msg:'Supervisor or Site Admin only'}); await pgPool.query('UPDATE fto_phase_status SET sup_signed_by=NULL,sup_signed_at=NULL WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4',[aid,tid,book,phase]); }
  else if(a&&b.dueDate===undefined) return res.json({ok:false,msg:'Bad request'});
  const row=(await pgPool.query(`SELECT ${__trPhaseCols} FROM fto_phase_status WHERE agency_id=$1 AND trainee_id=$2 AND book=$3 AND phase=$4`,[aid,tid,book,phase])).rows[0];
  res.json({ok:true,phase:__trPhaseJson(row)});
}catch(e){ res.json({ok:false,msg:'Could not save'}); } });

// ---- Training settings (per agency): how many days ahead a certification counts as expiring ----
let __trSetReady=null;
const __trSetEnsure=()=>{ if(!pgPool) return Promise.reject(new Error('Database required')); if(!__trSetReady) __trSetReady=pgPool.query(`CREATE TABLE IF NOT EXISTS training_settings (agency_id TEXT PRIMARY KEY, cert_warn_days INT NOT NULL DEFAULT 60)`).catch(e=>{ __trSetReady=null; throw e; }); return __trSetReady; };
app.get('/api/training/settings',auth,async(req,res)=>{ try{ await __trSetEnsure(); const r=await pgPool.query('SELECT cert_warn_days FROM training_settings WHERE agency_id=$1',[agencyOf(req)]); res.json({ok:true,settings:{certWarnDays:r.rows[0]?r.rows[0].cert_warn_days:60}}); }catch(e){ res.json({ok:true,settings:{certWarnDays:60}}); } });
app.put('/api/training/settings',auth,async(req,res)=>{ try{
  if(!['admin','agency_admin','supervisor'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Supervisor or Site Admin only'});
  const n=Math.round(Number((req.body||{}).certWarnDays)); if(!(n>=1&&n<=365)) return res.json({ok:false,msg:'Enter a number from 1 to 365'});
  await __trSetEnsure(); await pgPool.query('INSERT INTO training_settings(agency_id,cert_warn_days) VALUES($1,$2) ON CONFLICT (agency_id) DO UPDATE SET cert_warn_days=EXCLUDED.cert_warn_days',[agencyOf(req),n]); res.json({ok:true,settings:{certWarnDays:n}});
}catch(e){ res.json({ok:false,msg:'Could not save'}); } });
// ---- Training: certification list (managed in Settings -> Training) ----
const __ckDefaults=['EMR certification','EMT certification','AEMT certification','Paramedic certification','NREMT registration','State license','Driver license','Medical director authorization',
  'CPR / BLS','ACLS','PALS','PEPP','EPC (Emergency Pediatric Care)','NRP','AMLS','ITLS','PHTLS','TCCC','TECC','GEMS',
  'ICS 100','ICS 200','ICS 300','ICS 400','ICS 700','ICS 800',
  'EVOC / ambulance driving','CEVO','Hazmat awareness','Hazmat operations','Bloodborne pathogens','Respirator fit test','Mass casualty incident','Active threat / rescue task force',
  'Immunization / TB test','CPR instructor','ACLS instructor','FTO course','EMS instructor','Critical care paramedic (CCP-C / FP-C)',
  'HIPAA','Mandatory reporter','Controlled substance authorization'];
let __ckReady=false;
async function __ckEnsure(){ if(__ckReady) return;
  await pgPool.query("CREATE TABLE IF NOT EXISTS training_cert_kinds (id SERIAL PRIMARY KEY, agency_id TEXT NOT NULL, name TEXT NOT NULL, sort_order INT NOT NULL DEFAULT 0)");
  await pgPool.query("CREATE UNIQUE INDEX IF NOT EXISTS training_cert_kinds_uq ON training_cert_kinds (agency_id, lower(name))");
  await pgPool.query("CREATE TABLE IF NOT EXISTS training_cert_kinds_seeded (agency_id TEXT PRIMARY KEY)");
  __ckReady=true; }
async function __ckSeed(aid){ await __ckEnsure();
  const s=await pgPool.query("INSERT INTO training_cert_kinds_seeded (agency_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING agency_id",[aid]);
  if(!s.rows.length) return;
  for(let i=0;i<__ckDefaults.length;i++) await pgPool.query("INSERT INTO training_cert_kinds (agency_id,name,sort_order) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",[aid,__ckDefaults[i],i+1]); }
app.get('/api/training/cert-kinds',auth,async(req,res)=>{ try{ const aid=agencyOf(req); await __ckSeed(aid);
  const r=await pgPool.query("SELECT id,name FROM training_cert_kinds WHERE agency_id=$1 ORDER BY sort_order,lower(name)",[aid]); res.json({ok:true,kinds:r.rows}); }catch(e){ res.json({ok:false,msg:'Could not load the list'}); } });
app.post('/api/training/cert-kinds',auth,async(req,res)=>{ try{
  if(!__trManager(req.user)) return res.json({ok:false,msg:'Supervisor or higher only'});
  const name=String((req.body||{}).name||'').trim().slice(0,80); if(!name) return res.json({ok:false,msg:'Type a name'});
  const aid=agencyOf(req); await __ckSeed(aid);
  const mx=await pgPool.query("SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM training_cert_kinds WHERE agency_id=$1",[aid]);
  const r=await pgPool.query("INSERT INTO training_cert_kinds (agency_id,name,sort_order) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name",[aid,name,mx.rows[0].n]);
  if(!r.rows.length) return res.json({ok:false,msg:'That is already in the list'}); res.json({ok:true,kind:r.rows[0]}); }catch(e){ res.json({ok:false,msg:'Could not save'}); } });
app.delete('/api/training/cert-kinds/:id',auth,async(req,res)=>{ try{
  if(!__trManager(req.user)) return res.json({ok:false,msg:'Supervisor or higher only'});
  await __ckEnsure(); const r=await pgPool.query("DELETE FROM training_cert_kinds WHERE id=$1 AND agency_id=$2",[Number(req.params.id)||0,agencyOf(req)]);
  res.json({ok:r.rowCount>0,msg:r.rowCount?'':'Not found'}); }catch(e){ res.json({ok:false,msg:'Could not delete'}); } });
app.post('/api/view-as',auth,(req,res)=>{ const r=__viewAsCheck(req.user,(req.body||{}).userId); if(r.err) return res.json({ok:false,msg:r.err});
  try{ auditLog(req.user,'view_as.start',r.user.username,{id:r.user.id}); }catch(e){}
  res.json({ok:true,user:{id:r.user.id,name:((r.user.firstName||'')+' '+(r.user.lastName||'')).trim()||r.user.username,role:r.user.role}}); });
app.get('/api/superadmin/agencies',auth,requireSuperAdmin,(req,res)=>{
  ensureAgencyDefaults();
  res.json({ok:true,agencies:Object.values(__agencies).map(publicAgency),plans:{starter:{price:149,userLimit:50},pro:{price:249,userLimit:150}}});
});
app.post('/api/superadmin/agencies',auth,requireSuperAdmin,async(req,res)=>{
  const b=req.body||{};
  const slug=String(b.slug||b.id||b.name||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,40);
  if(!slug) return res.json({ok:false,msg:'Slug/name required'});
  if(__agencies[slug]) return res.json({ok:false,msg:'Agency already exists: '+slug});
  const plan=b.plan==='pro'?'pro':'starter';
  const agency={id:slug,slug,name:String(b.name||slug).slice(0,100),shortName:String(b.shortName||String(b.name||slug).split(/\s+/).map(w=>w[0]).join('').toUpperCase()).slice(0,10),city:String(b.city||'').toUpperCase().slice(0,60),fullName:String(b.fullName||b.name||'').slice(0,100),tagline:String(b.tagline||'DISPATCH - OPERATIONS').slice(0,100),logo:String(b.logo||''),primary:String(b.primary||'#C1272D').slice(0,20),accent:String(b.accent||'#FFD100').slice(0,20),plan,status:b.status||'active',userLimit:plan==='pro'?150:50,billingEmail:String(b.billingEmail||b.email||'').slice(0,100),trialEndsAt:b.trialEndsAt||new Date(Date.now()+30*864e5).toISOString(),stripeCustomerId:null,stripeSubscriptionId:null,createdAt:new Date().toISOString()};
  __agencies[slug]=agency; await saveAgencies();
  let admin=null;
  if(b.adminUsername){
    if(USERS.some(u=>u.username===String(b.adminUsername).trim())) return res.json({ok:false,msg:'Agency created but admin username taken',agency:publicAgency(agency)});
    admin={id:nextUserId++,username:String(b.adminUsername).trim(),firstName:String(b.adminFirstName||'').trim(),lastName:String(b.adminLastName||'').trim(),password:hashPw(String(b.adminPassword||'ChangeMe123!')),role:'agency_admin',email:agency.billingEmail,phone:'',avatar_color:'#0084FF',home_base:agency.city||'',shift:'',position:'Admin',status:'active',agencyId:slug,must_change_password:true};
    USERS.push(admin); await saveData();
  }
  if(b.accessRequestId){ const a=__accessRequests.find(x=>String(x.id)===String(b.accessRequestId)); if(a){a.status='approved';a.agencyId=slug;await saveAccessRequest(a);} }
  res.json({ok:true,agency:publicAgency(agency),admin:admin?sanitizeUser(admin):null,tempPassword:admin&&!b.adminPassword?'ChangeMe123!':undefined});
});
app.patch('/api/superadmin/agencies/:id',auth,requireSuperAdmin,async(req,res)=>{
  const id=String(req.params.id||'').toLowerCase(); const a=__agencies[id]; if(!a) return res.json({ok:false,msg:'Agency not found'});
  const b=req.body||{};
  if(['starter','pro','custom'].includes(b.plan)){ a.plan=b.plan; if(b.userLimit===undefined) a.userLimit=b.plan==='pro'?150:50; }
  if(['pending','active','past_due','suspended'].includes(b.status)) a.status=b.status;
  if(b.userLimit!==undefined) a.userLimit=Math.max(1,parseInt(b.userLimit)||a.userLimit);
  if(b.billingEmail!==undefined) a.billingEmail=String(b.billingEmail).slice(0,100);
  if(b.trialEndsAt!==undefined) a.trialEndsAt=b.trialEndsAt;
  await saveAgencies(); syncWeather(a.id).catch(()=>{}); syncNwsAlerts(a.id).catch(()=>{}); res.json({ok:true,agency:publicAgency(a)});
});
// --- End SaaS Super Admin ---

// --- Agency Logo Upload ---
const agencyLogoStorage = multer.diskStorage({
  destination: function(req, file, cb){
    const dir = path.join(__dirname, 'public', 'agency-logos');
    if(!fs.existsSync(dir)) fs.mkdirSync(dir, {recursive:true});
    cb(null, dir);
  },
  filename: function(req, file, cb){
    const id = String(req.params.id||'').trim().toLowerCase();
    const ext = (path.extname(file.originalname||'').toLowerCase() || '.png');
    const safeExt = ['.png','.jpg','.jpeg','.webp'].includes(ext) ? ext : '.png';
    cb(null, id + safeExt);
  }
});
const agencyLogoUpload = multer({
  storage: agencyLogoStorage,
  limits: { fileSize: 2*1024*1024 },
  fileFilter: function(req, file, cb){
    if(/^image\/(png|jpeg|webp)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only PNG / JPG / WebP allowed'));
  }
});
app.post('/api/agencies/:id/logo', auth, requirePerm('agency.manage'), agencyLogoUpload.single('logo'), async (req, res) => {
  try{
    const id = String(req.params.id||'').trim().toLowerCase();
    if(!id || !__agencies[id]) return res.json({ok:false, msg:'Agency not found'});
    if(!canManageAgency(req,id)) return res.status(403).json({ok:false,msg:'Not your agency'}); if(!req.file) return res.json({ok:false, msg:'No file uploaded'});
    const logoPath = 'agency-logos/' + req.file.filename;
    __agencies[id].logo = logoPath;
    await saveAgencies();
    res.json({ok:true, logo: logoPath, agency: __agencies[id]});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});
app.delete('/api/agencies/:id/logo', auth, requirePerm('agency.manage'), async (req, res) => {
  try{
    const id = String(req.params.id||'').trim().toLowerCase();
    if(!id || !__agencies[id]) return res.json({ok:false, msg:'Agency not found'});
    if(!canManageAgency(req,id)) return res.status(403).json({ok:false,msg:'Not your agency'}); const old = __agencies[id].logo;
    if(old && old.startsWith('agency-logos/')){
      const fp = path.join(__dirname, 'public', old);
      if(fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    __agencies[id].logo = '';
    await saveAgencies();
    res.json({ok:true});
  }catch(e){ res.json({ok:false, msg:e.message}); }
});


/* ---- Parent companies, shared staff and agency switching ---- */
function __pc(){ return global.__PCD||(global.__PCD={parents:new Map(),agParent:new Map(),ua:new Map(),pa:new Map()}); }
async function __loadParentData(){ try{ if(!pgPool) return; const D=__pc();
  if(__agenciesLoaded&&Object.keys(__agencies).length) await pgPool.query('DELETE FROM user_agencies WHERE agency_id <> ALL($1::text[])',[Object.keys(__agencies)]);
  if(USERS&&USERS.length){ const ids=USERS.map(u=>+u.id).filter(x=>x>0); await pgPool.query('DELETE FROM user_agencies WHERE user_id <> ALL($1::int[])',[ids]); await pgPool.query('DELETE FROM parent_admins WHERE user_id <> ALL($1::int[])',[ids]); }
  const p=await pgPool.query('SELECT id,name,logo FROM parent_companies ORDER BY name'); D.parents.clear(); p.rows.forEach(r=>D.parents.set(r.id,{id:r.id,name:r.name,logo:r.logo||''}));
  const a=await pgPool.query('SELECT id,parent_id FROM agencies WHERE parent_id IS NOT NULL'); D.agParent.clear(); a.rows.forEach(r=>{ if(D.parents.has(r.parent_id)) D.agParent.set(String(r.id),r.parent_id); });
  const u=await pgPool.query('SELECT user_id,agency_id,role FROM user_agencies'); D.ua.clear(); u.rows.forEach(r=>{ const l=D.ua.get(r.user_id)||[]; l.push({agencyId:r.agency_id,role:r.role}); D.ua.set(r.user_id,l); });
  const d=await pgPool.query('SELECT user_id,parent_id FROM parent_admins'); D.pa.clear(); d.rows.forEach(r=>{ if(D.parents.has(r.parent_id)) D.pa.set(r.user_id,r.parent_id); });
 }catch(e){ console.error('[parents] load failed',e.message); } }
setTimeout(()=>{ __loadParentData(); },4000); setInterval(()=>{ __loadParentData(); },3600*1000);
const __ROLE_RANK=['member','dispatcher','supervisor','agency_admin','admin'];
// Every agency this person can work in: their home agency, agencies shared with them, and (Parent Admins) every agency of their parent.
function __accessList(u){ const D=__pc(), h=String(u.agencyId||DEFAULT_AGENCY_ID), out=new Map(); out.set(h,{agencyId:h,role:u.role,via:'home'});
  (D.ua.get(u.id)||[]).forEach(x=>{ if(!out.has(x.agencyId)&&__agencies[x.agencyId]) out.set(x.agencyId,{agencyId:x.agencyId,role:x.role,via:'shared'}); });
  const pid=D.pa.get(u.id); if(pid){ D.agParent.forEach((par,aid)=>{ if(par!==pid||!__agencies[aid]) return; const cur=out.get(aid); if(cur&&cur.role==='admin') return; out.set(aid,{agencyId:aid,role:'agency_admin',via:cur?cur.via:'parent'}); }); }
  return Array.from(out.values()); }
// The person as they are in the agency they are working in right now (a copy; the stored record is never changed here).
function __activeOf(u,ag){ const D=__pc(); if(!ag&&!D.pa.has(u.id)) return u; const home=String(u.agencyId||DEFAULT_AGENCY_ID), want=String(ag||home).toLowerCase(); const e=__accessList(u).find(x=>String(x.agencyId).toLowerCase()===want)||__accessList(u).find(x=>x.agencyId===home); if(!e) return u; if(e.agencyId===home&&e.role===u.role) return u; return Object.assign({},u,{agencyId:e.agencyId,role:e.role}); }
function __effUser(u,ag){ const e=__activeOf(u,ag), o=sanitizeUser(e); o.homeAgencyId=String(u.agencyId||DEFAULT_AGENCY_ID); return o; }
function __accessInfo(u,active){ const D=__pc(); const acc=u.role==='admin'?[]:__accessList(u).map(x=>{ const a=__agencies[x.agencyId]||{}; return {agencyId:x.agencyId,name:a.name||x.agencyId,shortName:a.shortName||'',logo:a.logo||'',role:x.role,via:x.via,parentId:D.agParent.get(x.agencyId)||''}; }); const pid=D.agParent.get(String(active)), par=pid&&D.parents.get(pid), pa=D.pa.get(u.id), pp=pa&&D.parents.get(pa);
  return {homeAgencyId:String(u.agencyId||DEFAULT_AGENCY_ID),access:acc.length>1?acc:[],parent:par?{id:par.id,name:par.name,logo:par.logo}:null,parentAdminOf:pp?{id:pp.id,name:pp.name}:null}; }
function __meUser(req,u){ const o=req.viewAsBy?sanitizeUser(u):Object.assign({},req.user); return Object.assign(o,__accessInfo(u,o.agencyId)); }
// Shared people count as members of the other agency for lists and shift pickers (never for editing).
function __sharedRole(u,aid){ const l=(__pc().ua.get(u.id)||[]).find(x=>String(x.agencyId)===String(aid)); return l?l.role:null; }
function inAgencyU(u,aid){ return inAgency(u,aid)||!!__sharedRole(u,aid); }
function __asIn(u,aid){ if(inAgency(u,aid)) return u; const r=__sharedRole(u,aid); return r?Object.assign({},u,{role:r,agencyId:String(aid),sharedFrom:String(u.agencyId||DEFAULT_AGENCY_ID)}):u; }
function __usersIn(aid){ return USERS.filter(u=>inAgencyU(u,aid)).map(u=>__asIn(u,aid)); }
function __tagShared(o,u){ if(u&&u.sharedFrom){ o.sharedFrom=u.sharedFrom; const a=__agencies[u.sharedFrom]; o.sharedFromName=(a&&a.name)||u.sharedFrom; } return o; }
function __canAdminAgency(user,aid){ if(isSuperAdmin(user)) return true; const u=USERS.find(x=>x.id===user.id); if(!u) return false; if(u.role==='admin') return true; return __accessList(u).some(x=>String(x.agencyId)===String(aid)&&x.role==='agency_admin'); }
function __canSeeParent(user,pid){ return isSuperAdmin(user)||__pc().pa.get(user.id)===pid; }
function __slug(v){ return String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40); }
function __rmLogo(rel){ try{ if(rel&&String(rel).indexOf('agency-logos/')===0){ const f=require('path').join(__dirname,'public',String(rel).replace(/\.\./g,'')); require('fs').unlinkSync(f); } }catch(e){} }
const __TRANSFER_ROLES=['member','dispatcher','supervisor','agency_admin'];
// A person leaves an agency's schedule: their future shifts there become open shifts and their waiting requests there are cancelled.
async function __leaveAgencyWork(aid,uid){ let n=0; try{ const today=reqToday(); const r=await pgPool.query("UPDATE shifts SET user_id=NULL,user_name='',user_role='',home_base='',avatar_color='#64748b',crew='',crew_role='',is_guest=false,guest_name='' WHERE agency=$1 AND user_id=$2 AND date>=$3 RETURNING id",[String(aid),uid,today]); n=r.rows.length;
  await pgPool.query("UPDATE shift_requests SET status='CANCELLED', decided_at=now(), decision_note='The person moved to another agency' WHERE agency_id=$1 AND status IN ('PENDING_PEER','PENDING') AND (requester_id=$2 OR peer_id=$2)",[String(aid),uid]); }catch(e){ console.error('[transfer] leave work:',e.message); } return n; }
async function __futureShiftCount(aid,uid){ try{ const r=await pgPool.query("SELECT COUNT(*) c FROM shifts WHERE agency=$1 AND user_id=$2 AND date>=$3",[String(aid),uid,reqToday()]); return +r.rows[0].c; }catch(e){ return 0; } }
async function __agencyOverview(aid){ const today=reqToday(), a=__agencies[aid]||{}, D=__pc(); const o={agencyId:aid,name:a.name||aid,shortName:a.shortName||'',logo:a.logo||'',city:a.city||'',state:a.state||'',people:0,shared:0,unitsOnToday:0,shortUnits:0,openShifts:0,fleetUnits:0,fleetChecked:0,fleetProblems:0};
  o.people=USERS.filter(u=>String(u.agencyId||DEFAULT_AGENCY_ID)===aid&&String(u.status||'active').toLowerCase()==='active'&&!isHiddenUser(u)).length;
  D.ua.forEach(l=>{ if(l.some(x=>x.agencyId===aid)) o.shared++; });
  try{ const r=await pgPool.query('SELECT DISTINCT unit FROM shifts WHERE agency=$1 AND date=$2 AND NOT draft AND unit IS NOT NULL',[aid,today]); const units=r.rows.map(x=>x.unit).filter(Boolean); o.unitsOnToday=units.length; const gaps=await Promise.all(units.map(un=>unitStaffingGap(aid,un))); o.shortUnits=gaps.filter(g=>g>0).length;
    const op=await pgPool.query("SELECT COUNT(*) c FROM shifts WHERE agency=$1 AND date>=$2 AND NOT draft AND user_id IS NULL AND COALESCE(crew,'')=''",[aid,today]); o.openShifts=+op.rows[0].c;
    const fc=await pgPool.query('SELECT DISTINCT ON (unit) unit,problems FROM fleet_checks WHERE agency=$1 AND check_date=$2 ORDER BY unit,id DESC',[aid,today]); o.fleetChecked=fc.rows.length; o.fleetProblems=fc.rows.filter(x=>x.problems>0).length; }catch(e){ console.error('[parents] overview',aid,e.message); }
  o.fleetUnits=(fleetUnits||[]).filter(u=>inAgency(u,aid)).length; return o; }
function __parentView(P){ const D=__pc(); const ags=[]; D.agParent.forEach((pid,aid)=>{ if(pid===P.id&&__agencies[aid]) ags.push({id:aid,name:__agencies[aid].name||aid,shortName:__agencies[aid].shortName||'',logo:__agencies[aid].logo||'',city:__agencies[aid].city||'',state:__agencies[aid].state||''}); }); ags.sort((x,y)=>String(x.name).localeCompare(String(y.name)));
  const admins=[]; D.pa.forEach((pid,uid)=>{ if(pid!==P.id) return; const u=USERS.find(x=>x.id===uid); if(u) admins.push({userId:u.id,username:u.username,name:((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username,homeAgencyId:String(u.agencyId||DEFAULT_AGENCY_ID)}); });
  return {id:P.id,name:P.name,logo:P.logo||'',agencies:ags,admins:admins}; }

app.get('/api/parents',auth,(req,res)=>{ const D=__pc(), sa=isSuperAdmin(req.user); const list=[]; D.parents.forEach(P=>{ if(sa||__canSeeParent(req.user,P.id)) list.push(__parentView(P)); }); list.sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  const out={ok:true,parents:list}; if(sa) out.unattached=Object.values(__agencies).filter(a=>!D.agParent.has(String(a.id))).map(a=>({id:a.id,name:a.name||a.id})).sort((x,y)=>String(x.name).localeCompare(String(y.name))); res.json(out); });
app.post('/api/parents',auth,requireSuperAdmin,async(req,res)=>{ try{ const name=String((req.body||{}).name||'').trim().slice(0,80); if(!name) return res.json({ok:false,msg:'Give the company a name'}); const D=__pc(); if(Array.from(D.parents.values()).some(x=>x.name.toLowerCase()===name.toLowerCase())) return res.json({ok:false,msg:'A company with that name already exists'});
  let id=__slug(name)||'company', base=id, n=2; while(D.parents.has(id)) id=base+'-'+(n++); await pgPool.query('INSERT INTO parent_companies (id,name) VALUES ($1,$2)',[id,name]); await __loadParentData(); auditLog(req.user,'parent.created',name,{id}); res.json({ok:true,parent:__parentView(__pc().parents.get(id))}); }catch(e){ res.json({ok:false,msg:'Could not create the company'}); } });
app.put('/api/parents/:id',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); const name=String((req.body||{}).name||'').trim().slice(0,80); if(!name) return res.json({ok:false,msg:'Give the company a name'}); await pgPool.query('UPDATE parent_companies SET name=$2 WHERE id=$1',[P.id,name]); await __loadParentData(); auditLog(req.user,'parent.renamed',name,{id:P.id,was:P.name}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not rename'}); } });
app.post('/api/parents/:id/logo',auth,requireSuperAdmin,agencyLogoUpload.single('logo'),async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); if(!req.file) return res.json({ok:false,msg:'No file uploaded'}); const rel='agency-logos/'+req.file.filename; await pgPool.query('UPDATE parent_companies SET logo=$2 WHERE id=$1',[P.id,rel]); __rmLogo(P.logo); await __loadParentData(); auditLog(req.user,'parent.logo_changed',P.name,{}); res.json({ok:true,logo:rel}); }catch(e){ res.json({ok:false,msg:e.message}); } });
app.delete('/api/parents/:id/logo',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); await pgPool.query("UPDATE parent_companies SET logo='' WHERE id=$1",[P.id]); __rmLogo(P.logo); await __loadParentData(); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not remove the logo'}); } });
app.delete('/api/parents/:id',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); await pgPool.query('UPDATE agencies SET parent_id=NULL WHERE parent_id=$1',[P.id]); await pgPool.query('DELETE FROM parent_admins WHERE parent_id=$1',[P.id]); await pgPool.query('DELETE FROM parent_companies WHERE id=$1',[P.id]); __rmLogo(P.logo); await __loadParentData(); auditLog(req.user,'parent.deleted',P.name,{id:P.id}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not delete the company'}); } });
app.post('/api/parents/:id/agencies',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); const aid=String((req.body||{}).agencyId||'').toLowerCase(); const a=__agencies[aid]; if(!a) return res.json({ok:false,msg:'Agency not found'}); const cur=__pc().agParent.get(aid); if(cur&&cur!==P.id) return res.json({ok:false,msg:'That agency already belongs to another company. Take it off that company first.'}); await pgPool.query('UPDATE agencies SET parent_id=$2 WHERE id=$1',[aid,P.id]); await __loadParentData(); auditLog(req.user,'parent.agency_added',a.name||aid,{parent:P.name}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not add the agency'}); } });
app.delete('/api/parents/:id/agencies/:aid',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); const aid=String(req.params.aid||'').toLowerCase(); if(__pc().agParent.get(aid)!==P.id) return res.json({ok:false,msg:'That agency is not in this company'}); await pgPool.query('UPDATE agencies SET parent_id=NULL WHERE id=$1',[aid]); await __loadParentData(); auditLog(req.user,'parent.agency_removed',(__agencies[aid]&&__agencies[aid].name)||aid,{parent:P.name}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not take the agency off'}); } });
app.post('/api/parents/:id/admins',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); const u=USERS.find(x=>String(x.id)===String((req.body||{}).userId)); if(!u) return res.json({ok:false,msg:'Person not found'}); if(u.role==='admin') return res.json({ok:false,msg:'A Site Admin already has access to everything'}); if(String(u.status||'active')==='inactive') return res.json({ok:false,msg:'That account is inactive'}); const cur=__pc().pa.get(u.id); if(cur&&cur!==P.id) return res.json({ok:false,msg:'That person already runs another company'});
  await pgPool.query('INSERT INTO parent_admins (user_id,parent_id) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET parent_id=EXCLUDED.parent_id',[u.id,P.id]); await __loadParentData(); auditLog(req.user,'parent.admin_added',u.username,{parent:P.name}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not add the Parent Admin'}); } });
app.delete('/api/parents/:id/admins/:uid',auth,requireSuperAdmin,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P) return res.json({ok:false,msg:'Company not found'}); const uid=parseInt(req.params.uid,10); if(__pc().pa.get(uid)!==P.id) return res.json({ok:false,msg:'That person is not a Parent Admin here'}); await pgPool.query('DELETE FROM parent_admins WHERE user_id=$1',[uid]); await __loadParentData(); const u=USERS.find(x=>x.id===uid); __mfaRevokedAt.set(uid,Date.now()); auditLog(req.user,'parent.admin_removed',u?u.username:String(uid),{parent:P.name}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not remove the Parent Admin'}); } });
app.get('/api/parents/:id/overview',auth,async(req,res)=>{ try{ const P=__pc().parents.get(String(req.params.id)); if(!P||!__canSeeParent(req.user,P.id)) return res.status(403).json({ok:false,msg:'Not allowed'}); const v=__parentView(P); const rows=await Promise.all(v.agencies.map(a=>__agencyOverview(a.id))); res.json({ok:true,parent:{id:P.id,name:P.name,logo:P.logo},agencies:rows,date:reqToday()}); }catch(e){ res.json({ok:false,msg:'Could not load the roll-up'}); } });

app.post('/api/agency/switch',auth,async(req,res)=>{ try{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); const want=String((req.body||{}).agencyId||'').toLowerCase(); const e=__accessList(u).find(x=>String(x.agencyId).toLowerCase()===want); if(!e) return res.status(403).json({ok:false,msg:'You do not have access to that agency'});
  const old=jwt.decode(String(req.headers.authorization||'').replace('Bearer ',''))||{}; const token=jwt.sign({id:u.id,username:u.username,role:u.role,m:1,ag:e.agencyId,exp:old.exp||Math.floor(Date.now()/1000)+43200},JWT_SECRET);
  const eff=__effUser(u,e.agencyId); Object.assign(eff,__accessInfo(u,e.agencyId)); const ag=Object.assign({},getAgencyForReq({user:eff,headers:{}})); delete ag.stripeCustomerId; delete ag.stripeSubscriptionId; delete ag.billingEmail;
  auditLog(eff,'agency.switched',e.agencyId,{from:agencyOf(req)}); res.json({ok:true,token,user:eff,agency:ag}); }catch(e){ res.json({ok:false,msg:'Could not switch'}); } });

app.get('/api/transfers/options',auth,async(req,res)=>{ try{ const t=USERS.find(x=>String(x.id)===String(req.query.userId)); if(!t||t.role==='admin') return res.json({ok:false,msg:'Person not found'}); const home=String(t.agencyId||DEFAULT_AGENCY_ID); const caller=USERS.find(x=>x.id===req.user.id)||req.user;
  if(!__canAdminAgency(caller,home)&&!(__pc().ua.get(t.id)||[]).some(x=>__canAdminAgency(caller,x.agencyId))) return res.status(403).json({ok:false,msg:'Only an administrator of this person\'s agency can do this'});
  const nm=id=>(__agencies[id]&&__agencies[id].name)||id; const canMove=__canAdminAgency(caller,home);
  const dest=canMove?Object.values(__agencies).filter(a=>String(a.id)!==home&&__canAdminAgency(caller,a.id)).map(a=>({id:a.id,name:a.name||a.id})).sort((x,y)=>String(x.name).localeCompare(String(y.name))):[];
  res.json({ok:true,person:{id:t.id,username:t.username,name:((t.firstName||'')+' '+(t.lastName||'')).trim()||t.username,role:t.role,homeAgencyId:home,homeAgencyName:nm(home)},canMove:canMove,destinations:dest,access:(__pc().ua.get(t.id)||[]).filter(x=>__agencies[x.agencyId]).map(x=>({agencyId:x.agencyId,name:nm(x.agencyId),role:x.role,canRemove:__canAdminAgency(caller,x.agencyId)||canMove})),futureShifts:await __futureShiftCount(home,t.id)}); }catch(e){ res.json({ok:false,msg:'Could not load the options'}); } });
app.post('/api/transfers',auth,async(req,res)=>{ try{ const b=req.body||{}; const t=USERS.find(x=>String(x.id)===String(b.userId)); if(!t) return res.json({ok:false,msg:'Person not found'}); if(t.role==='admin') return res.json({ok:false,msg:'A Site Admin cannot be moved'}); if(t.id===req.user.id) return res.json({ok:false,msg:'You cannot move yourself'});
  const caller=USERS.find(x=>x.id===req.user.id)||req.user; const from=String(t.agencyId||DEFAULT_AGENCY_ID), to=String(b.toAgencyId||'').toLowerCase(), mode=b.mode==='add'?'add':'move'; const dest=__agencies[to]; if(!dest) return res.json({ok:false,msg:'Choose the agency'}); if(to===from) return res.json({ok:false,msg:'That is already their home agency'});
  if(!__canAdminAgency(caller,from)||!__canAdminAgency(caller,to)) return res.status(403).json({ok:false,msg:'You can only move people between agencies you administer'});
  const role=__TRANSFER_ROLES.includes(String(b.role||''))?String(b.role):(__TRANSFER_ROLES.includes(t.role)?t.role:'member'); const D=__pc();
  if(mode==='move'){ if(agencyUserCount(to)>=(dest.userLimit||50)) return res.json({ok:false,msg:'That agency is at its user limit'}); const n=await __futureShiftCount(from,t.id); if(n>0&&b.confirm!==true) return res.json({ok:false,needsConfirm:true,futureShifts:n,msg:'They are on '+n+' upcoming shift'+(n===1?'':'s')+' at '+(__agencies[from].name||from)+'. Those become open shifts.'});
    const reopened=await __leaveAgencyWork(from,t.id); await pgPool.query('DELETE FROM user_agencies WHERE user_id=$1 AND agency_id=$2',[t.id,to]); t.agencyId=to; t.role=role; await saveData(); await __loadParentData(); __mfaRevokedAt.set(t.id,Date.now());
    auditLog(req.user,'user.transferred',t.username,{from,to,mode,role,reopenedShifts:reopened}); }
  else { await pgPool.query('INSERT INTO user_agencies (user_id,agency_id,role) VALUES ($1,$2,$3) ON CONFLICT (user_id,agency_id) DO UPDATE SET role=EXCLUDED.role',[t.id,to,role]); await __loadParentData(); auditLog(req.user,'user.agency_access_added',t.username,{home:from,agency:to,role}); }
  try{ createNotification('agency_access',mode==='move'?'You moved to '+(dest.name||to):'You can now work at '+(dest.name||to),mode==='move'?'Your home agency is now '+(dest.name||to)+'. Please sign in again.':'Use the agency menu at the top of the screen to switch to '+(dest.name||to)+'.',{target:'user',targetUserId:t.id,agencyId:to}); }catch(e){}
  res.json({ok:true}); }catch(e){ console.error('[transfer]',e.message); res.json({ok:false,msg:'Could not complete the transfer'}); } });
app.delete('/api/transfers/access',auth,async(req,res)=>{ try{ const b=req.body||{}; const t=USERS.find(x=>String(x.id)===String(b.userId)); if(!t) return res.json({ok:false,msg:'Person not found'}); const aid=String(b.agencyId||'').toLowerCase(); const caller=USERS.find(x=>x.id===req.user.id)||req.user; const has=(__pc().ua.get(t.id)||[]).some(x=>x.agencyId===aid); if(!has) return res.json({ok:false,msg:'They do not have that access'});
  if(!__canAdminAgency(caller,aid)&&!__canAdminAgency(caller,String(t.agencyId||DEFAULT_AGENCY_ID))) return res.status(403).json({ok:false,msg:'Not allowed'}); const n=await __leaveAgencyWork(aid,t.id); await pgPool.query('DELETE FROM user_agencies WHERE user_id=$1 AND agency_id=$2',[t.id,aid]); await __loadParentData(); auditLog(req.user,'user.agency_access_removed',t.username,{agency:aid,reopenedShifts:n}); res.json({ok:true}); }catch(e){ res.json({ok:false,msg:'Could not remove the access'}); } });

app.get('/api/agencies',auth,requirePerm('users.manage'),(req,res)=>res.json({ok:true,agencies:isSuperAdmin(req.user)?Object.values(__agencies):Object.values(__agencies).filter(a=>String(a.id).toLowerCase()===String(agencyOf(req)).toLowerCase())}));
app.post('/api/agencies',auth,requireSuperAdmin,async(req,res)=>{
  try{
    const b=req.body||{};
    const id=String(b.id||'').trim().toLowerCase();
    const name=String(b.name||'').trim();
    if(!/^[a-z0-9_-]{2,40}$/.test(id)) return res.json({ok:false,msg:'Agency ID must be 2-40 chars: lowercase letters, numbers, - or _'});
    if(!name) return res.json({ok:false,msg:'Agency name required'});
    if(__agencies[id]) return res.json({ok:false,msg:'Agency ID already exists'});
    __agencies[id]={id,name,shortName:String(b.shortName||name).slice(0,10),city:String(b.city||'').toUpperCase().slice(0,60),fullName:String(b.fullName||name).slice(0,100),tagline:String(b.tagline||'DISPATCH - OPERATIONS').slice(0,100),logo:'/emsboard-logo.png',primary:String(b.primary||'#C1272D').slice(0,20),accent:String(b.accent||'#FFD100').slice(0,20),state:String(b.state||'').slice(0,60),weatherLabel:String(b.weatherLabel||'').slice(0,100),weatherLat:(b.weatherLat==null||b.weatherLat==='')?null:parseFloat(b.weatherLat),weatherLon:(b.weatherLon==null||b.weatherLon==='')?null:parseFloat(b.weatherLon),timezone:String(b.timezone||APP_TZ).slice(0,60)};
    await saveAgencies(); syncWeather(id).catch(()=>{}); syncNwsAlerts(id).catch(()=>{}); res.json({ok:true,agency:__agencies[id]});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});

// Agency logo upload - POST /api/agency/logo {agency, image: data:image/png;base64,...}
app.post('/api/agency/logo', express.json({limit:'10mb'}), auth, requirePerm('agency.manage'), (req,res)=>{ try{ /* legacy logo locked */ const agency=(isSuperAdmin(req.user)?(req.body.agency||agencyOf(req)):agencyOf(req)).toString().replace(/[^a-zA-Z0-9-_]/g,'');
    const img=req.body.image||'';
    if(img.indexOf('data:image')!==0) return res.json({ok:false,msg:'No image'});
    const base64=img.split(',')[1];
    const fs=require('fs'); const path=require('path');
    const dir=path.join(__dirname,'public','agency-logos');
    if(!fs.existsSync(dir)) fs.mkdirSync(dir,{recursive:true});
    if(!/^[a-z0-9_-]+$/.test(String(agency))) return res.json({ok:false,msg:'Bad agency'}); const _lb=Buffer.from(base64||'','base64'); if(_lb.length>2*1024*1024||!(_lb[0]===0x89&&_lb[1]===0x50&&_lb[2]===0x4E&&_lb[3]===0x47)) return res.json({ok:false,msg:'Logo must be a PNG under 2MB'}); fs.writeFileSync(path.join(dir, agency+'.png'), _lb);
    res.json({ok:true, url:'/agency-logos/'+agency+'.png'});
  }catch(e){ res.json({ok:false,msg:String(e)}); }
});
