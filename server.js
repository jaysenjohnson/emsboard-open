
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
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const app = express()
// msg-delete-live-middleware: broadcast deletes live, regardless of handler
app.use(express.json({limit:'10mb'}));
app.disable('x-powered-by');
app.use((req,res,next)=>{ res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('X-Frame-Options','SAMEORIGIN'); res.setHeader('Referrer-Policy','same-origin'); next(); });
app.use((req,res,next)=>{ if(/\.(bak|old|orig|sql|env|log|json|zip|tar|gz|swp)(\.|-|$)/i.test(req.path)||/\.(BEFORE|BROKEN|V\d|GOOD)/.test(req.path)) return res.status(404).end(); next(); });
app.use(express.static(path.join(__dirname, 'public')));

const JWT_SECRET = process.env.JWT_SECRET;
if(!JWT_SECRET || JWT_SECRET.length<16){ console.error('FATAL: set JWT_SECRET to a long random string (16+ characters)'); process.exit(1); }
const DEFAULT_AGENCY_ID = String(process.env.DEFAULT_AGENCY_ID || 'main').toLowerCase();
if(!/^[a-z0-9_-]{1,40}$/.test(DEFAULT_AGENCY_ID)){ console.error('FATAL: DEFAULT_AGENCY_ID may only use a-z, 0-9, - and _'); process.exit(1); }
const DEFAULT_AGENCY_NAME = process.env.DEFAULT_AGENCY_NAME || 'My Agency';
const APP_TZ = process.env.APP_TZ || 'America/Los_Angeles';
const DATABASE_URL = process.env.DATABASE_URL || '';
const PORT = process.env.PORT || 10000;
const _expEnv=__dirname.includes('emsboard-prod')?['emsboard_prod','3000']:__dirname.includes('emsboard-dev')?['emsboard_dev','3001']:null;
if(_expEnv&&(!DATABASE_URL.endsWith('/'+_expEnv[0])||String(PORT)!==_expEnv[1]||!process.env.JWT_SECRET)){console.error('FATAL env mismatch for '+__dirname+': expected db '+_expEnv[0]+' port '+_expEnv[1]);process.exit(1);}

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
const USER_COLS={username:'username',agencyId:'agency_id',role:'role',status:'status',email:'email',password:'password',firstName:'first_name',lastName:'last_name',phone:'phone',position:'position',shift:'shift',home_base:'home_base',bio:'bio',must_change_password:'must_change_password',employment_status:'employment_status',employment_status_date:'employment_status_date',employment_note:'employment_note',avatar_color:'avatar_color',isTrainee:'is_trainee',avatar_url:'avatar_url',cover_url:'cover_url'};
const _LEGACY_USER_KEYS=['avatarUrl','avatar','coverUrl','cover','isSuperAdmin'];
async function ensureUsersTable(){ await pgPool.query(`CREATE TABLE IF NOT EXISTS users (id INT PRIMARY KEY, username TEXT, agency_id TEXT, role TEXT, status TEXT, email TEXT, password TEXT, first_name TEXT, last_name TEXT, phone TEXT, position TEXT, shift TEXT, home_base TEXT, bio TEXT, must_change_password BOOLEAN, permissions JSONB, privacy JSONB, extra JSONB DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ DEFAULT NOW())`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status TEXT DEFAULT 'active'`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status_date TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_note TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_color TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_trainee BOOLEAN NOT NULL DEFAULT false`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`); await pgPool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS cover_url TEXT`); await pgPool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (lower(username))`); }
async function syncUsersToTable(){ if(!pgPool) return; try{ await ensureUsersTable(); const ids=[]; for(const u of USERS){ if(u.id==null) continue; ids.push(+u.id); const extra={}; for(const k of Object.keys(u)){ if(k!=='id'&&!(k in USER_COLS)&&k!=='permissions'&&k!=='privacy'&&!_LEGACY_USER_KEYS.includes(k)) extra[k]=u[k]; }
 await pgPool.query(`INSERT INTO users (id,username,agency_id,role,status,email,password,first_name,last_name,phone,position,shift,home_base,bio,must_change_password,permissions,privacy,extra,employment_status,employment_status_date,employment_note,avatar_color,is_trainee,avatar_url,cover_url,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,NOW()) ON CONFLICT (id) DO UPDATE SET username=EXCLUDED.username,agency_id=EXCLUDED.agency_id,role=EXCLUDED.role,status=EXCLUDED.status,email=EXCLUDED.email,password=EXCLUDED.password,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,phone=EXCLUDED.phone,position=EXCLUDED.position,shift=EXCLUDED.shift,home_base=EXCLUDED.home_base,bio=EXCLUDED.bio,must_change_password=EXCLUDED.must_change_password,permissions=EXCLUDED.permissions,privacy=EXCLUDED.privacy,extra=EXCLUDED.extra,employment_status=EXCLUDED.employment_status,employment_status_date=EXCLUDED.employment_status_date,employment_note=EXCLUDED.employment_note,avatar_color=EXCLUDED.avatar_color,is_trainee=EXCLUDED.is_trainee,avatar_url=EXCLUDED.avatar_url,cover_url=EXCLUDED.cover_url,updated_at=NOW()`,
 [+u.id,u.username||null,u.agencyId||null,u.role||null,u.status||null,u.email||null,u.password||null,u.firstName||null,u.lastName||null,u.phone||null,u.position||null,u.shift==null?null:String(u.shift),u.home_base||null,u.bio||null,!!u.must_change_password,u.permissions?JSON.stringify(u.permissions):null,u.privacy?JSON.stringify(u.privacy):null,JSON.stringify(extra),u.employment_status||'active',u.employment_status_date||null,u.employment_note||null,u.avatar_color==null?null:String(u.avatar_color),!!u.isTrainee,u.avatar_url==null?null:String(u.avatar_url),u.cover_url==null?null:String(u.cover_url)]); }
 if(ids.length) await pgPool.query(`DELETE FROM users WHERE id <> ALL($1::int[])`,[ids]);
 }catch(e){ console.error('[users sync]',e&&e.message); } }
async function loadUsersFromTable(){ if(!pgPool) return; try{ await ensureUsersTable(); const r=await pgPool.query(`SELECT * FROM users ORDER BY id`); if(r.rows.length){ USERS=r.rows.map(row=>{ const u={...(row.extra||{}),id:row.id}; for(const k of Object.keys(USER_COLS)){ const v=row[USER_COLS[k]]; if(v!==null&&v!==undefined) u[k]=v; } if(row.permissions) u.permissions=row.permissions; if(row.privacy) u.privacy=row.privacy; if(!u.agencyId) u.agencyId=DEFAULT_AGENCY_ID; if(!u.employment_status) u.employment_status='active'; return u; }); console.log('[users] loaded '+USERS.length+' from table'); } else { await syncUsersToTable(); console.log('[users] backfilled table from blob: '+USERS.length); } }catch(e){ console.error('[users load]',e&&e.message); } }

let weatherCfgByAgency = {}; let locationCfgByAgency = {};
let roadApiByAgency = {};
let passes = JSON.parse(JSON.stringify(DEFAULTS.passes));
let weather = JSON.parse(JSON.stringify(DEFAULTS.weather));
let shifts = JSON.parse(JSON.stringify(DEFAULTS.shifts));
let incidents = []; let nextIncidentId = 1;
let ftoRecords = [];
let ftoSupervisor = [];
let ftoSupervisorNotes = '';
let ftoSupervisorDeleted = [];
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
let employees = [];
let nextEmployeeId = 1;
let lastWsdotSync = null;
let lastWeatherSync = null;
let lastLookoutSync = null;
let lastAqiSync = null;
let lastCalSync = null;
let lastCalSyncMsg = '';
let dbReady = false;

// Postgres only: data.json is never loaded. DB is source of truth.


const _CFG_COUNTERS=['nextUserId','nextShiftId','nextEventId','nextEmployeeId','nextFleetUnitId','nextMessageId','nextNotificationId','nextProfilePostId'];
const _CFG_SYNCS=['lastWsdotSync','lastWeatherSync','lastAqiSync','lastLookoutSync','lastCalSync','lastNwsSync','lastCoverageCheck'];
const _HT_KEYS=['enabled','christmas','thanksgiving','halloween','valentines','easter','memorial','independence'];
function _tsOrNull(v){ if(!v) return null; const d=new Date(v); return isNaN(d.getTime())?null:d.toISOString(); }
function _cfgGet(n){ switch(n){ case 'nextUserId':return nextUserId; case 'nextShiftId':return nextShiftId; case 'nextEventId':return nextEventId; case 'nextEmployeeId':return nextEmployeeId; case 'nextFleetUnitId':return nextFleetUnitId; case 'nextMessageId':return nextMessageId; case 'nextNotificationId':return nextNotificationId; case 'nextProfilePostId':return nextProfilePostId;
  case 'lastWsdotSync':return lastWsdotSync; case 'lastWeatherSync':return lastWeatherSync; case 'lastAqiSync':return lastAqiSync; case 'lastLookoutSync':return lastLookoutSync; case 'lastCalSync':return lastCalSync; case 'lastNwsSync':return lastNwsSync; case 'lastCoverageCheck':return lastCoverageCheck; } }
function _cfgSet(n,v){ switch(n){ case 'nextUserId':nextUserId=Math.max(nextUserId||0,v);break; case 'nextShiftId':nextShiftId=Math.max(nextShiftId||0,v);break; case 'nextEventId':nextEventId=Math.max(nextEventId||0,v);break; case 'nextEmployeeId':nextEmployeeId=Math.max(nextEmployeeId||0,v);break; case 'nextFleetUnitId':nextFleetUnitId=Math.max(nextFleetUnitId||0,v);break; case 'nextMessageId':nextMessageId=Math.max(nextMessageId||0,v);break; case 'nextNotificationId':nextNotificationId=Math.max(nextNotificationId||0,v);break; case 'nextProfilePostId':nextProfilePostId=Math.max(nextProfilePostId||0,v);break;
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
  if(rr.rows.length){ ftoRecords=rr.rows.map(r=>{ const o={id:r.id,type:r.type||'emt',trainee:r.trainee,fto:r.fto||'',date:r.date||'',data:r.data||{},notes:r.notes||'',updatedBy:r.updated_by||'',updatedAt:r.updated_at?new Date(r.updated_at).toISOString():'',agencyId:r.agency_id}; if(r.trainee_id!=null) o.traineeId=r.trainee_id; return o; }); }
  const sr=await pgPool.query('SELECT * FROM fto_supervisor_trainees ORDER BY id');
  if(sr.rows.length){ ftoSupervisor=sr.rows.map(r=>({name:r.name,date:r.start_date||'',startDate:r.start_date||'',phase:r.phase||1,progress:Number(r.progress)||0,notes:r.notes||'',fto:r.fto||'',updatedAt:r.updated_at?new Date(r.updated_at).toISOString():'',agencyId:r.agency_id})); }
  const nr=await pgPool.query('SELECT * FROM fto_supervisor_notes');
  global.ftoSupervisorNotesByAgency=global.ftoSupervisorNotesByAgency||{};
  nr.rows.forEach(r=>{ global.ftoSupervisorNotesByAgency[r.agency_id]=r.notes||''; });
  const dr=await pgPool.query('SELECT name FROM fto_supervisor_deleted');
  if(dr.rows.length){ ftoSupervisorDeleted=[...new Set(dr.rows.map(r=>r.name))]; }
  console.log('[fto] loaded', ftoRecords.length, 'records,', ftoSupervisor.length, 'trainees from tables');
}catch(e){ console.error('[fto] load failed', e.message); } }
async function syncFtoToTable(){ if(!pgPool) return; try{
  const ids=ftoRecords.map(r=>String(r.id));
  if(ids.length) await pgPool.query('DELETE FROM fto_records WHERE id <> ALL($1::text[])',[ids]); else await pgPool.query('DELETE FROM fto_records');
  for(const r of ftoRecords){ await pgPool.query('INSERT INTO fto_records (id,agency_id,type,trainee,trainee_id,fto,date,data,notes,updated_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,type=EXCLUDED.type,trainee=EXCLUDED.trainee,trainee_id=EXCLUDED.trainee_id,fto=EXCLUDED.fto,date=EXCLUDED.date,data=EXCLUDED.data,notes=EXCLUDED.notes,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at',
    [String(r.id),r.agencyId||DEFAULT_AGENCY_ID,r.type||'emt',r.trainee||'',(r.traineeId!=null&&r.traineeId!=='')?Number(r.traineeId):null,r.fto||'',r.date||'',JSON.stringify(r.data||{}),r.notes||'',r.updatedBy||'',_tsOrNull(r.updatedAt)]); }
  const cl=await pgPool.connect(); try{ await cl.query('BEGIN');
    await cl.query('DELETE FROM fto_supervisor_trainees');
    for(const x of ftoSupervisor){ await cl.query('INSERT INTO fto_supervisor_trainees (agency_id,name,start_date,phase,progress,notes,fto,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',[x.agencyId||DEFAULT_AGENCY_ID,x.name,x.startDate||x.date||'',parseInt(x.phase)||1,Number(x.progress)||0,x.notes||'',x.fto||'',_tsOrNull(x.updatedAt)]); }
    await cl.query('DELETE FROM fto_supervisor_deleted');
    for(const n of (ftoSupervisorDeleted||[])){ await cl.query('INSERT INTO fto_supervisor_deleted (agency_id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING',[DEFAULT_AGENCY_ID,String(n)]); }
    await cl.query('COMMIT'); }catch(e){ await cl.query('ROLLBACK'); throw e; } finally{ cl.release(); }
  for(const [aid,n] of Object.entries(global.ftoSupervisorNotesByAgency||{})){ await pgPool.query('INSERT INTO fto_supervisor_notes (agency_id,notes) VALUES ($1,$2) ON CONFLICT (agency_id) DO UPDATE SET notes=EXCLUDED.notes',[aid,String(n||'')]); }
}catch(e){ console.error('[fto] sync failed', e.message); } }

let _msgSig='', _postSig='', _empSig='';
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
  const er=await pgPool.query('SELECT * FROM employees ORDER BY id');
  const cr=await pgPool.query('SELECT * FROM employee_certs ORDER BY employee_id, position');
  if(er.rows.length){ const cmap={}; cr.rows.forEach(r=>{ if(!cmap[r.employee_id]) cmap[r.employee_id]=[]; cmap[r.employee_id].push({type:r.cert_type||'',expiry:r.expiry||''}); });
    employees=er.rows.map(r=>({id:r.id,name:r.name,phone:r.phone||'',email:r.email||'',role:r.role||'EMT',station:r.station||'',hireDate:r.hire_date||'',status:r.status||'Active',notes:r.notes||'',certs:cmap[r.id]||[],agencyId:r.agency_id}));
    nextEmployeeId=Math.max(nextEmployeeId||1, employees.reduce((a,x)=>Math.max(a,x.id||0),0)+1); }
  console.log('[messaging] loaded', MESSAGES.length, 'messages,', profilePosts.length, 'posts,', employees.length, 'employees from tables');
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
  const esig=JSON.stringify(employees);
  if(esig!==_empSig){ const cl=await pgPool.connect(); try{ await cl.query('BEGIN');
    const ids=employees.map(x=>x.id);
    if(ids.length) await cl.query('DELETE FROM employees WHERE id <> ALL($1::int[])',[ids]); else await cl.query('DELETE FROM employees');
    await cl.query('DELETE FROM employee_certs');
    for(const e of employees){
      await cl.query('INSERT INTO employees (id,agency_id,name,phone,email,role,station,hire_date,status,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO UPDATE SET agency_id=EXCLUDED.agency_id,name=EXCLUDED.name,phone=EXCLUDED.phone,email=EXCLUDED.email,role=EXCLUDED.role,station=EXCLUDED.station,hire_date=EXCLUDED.hire_date,status=EXCLUDED.status,notes=EXCLUDED.notes',[e.id,e.agencyId||DEFAULT_AGENCY_ID,e.name||'',e.phone||'',e.email||'',e.role||'EMT',e.station||'',e.hireDate||'',e.status||'Active',e.notes||'']);
      let i=0; for(const c of (Array.isArray(e.certs)?e.certs:[])){ await cl.query('INSERT INTO employee_certs (employee_id,position,cert_type,expiry) VALUES ($1,$2,$3,$4)',[e.id,i++,c.type||'',c.expiry||'']); } }
    await cl.query('COMMIT'); _empSig=esig; }catch(e){ await cl.query('ROLLBACK'); throw e; } finally{ cl.release(); } }
}catch(e){ console.error('[messaging] sync failed', e.message); } }
async function initDB(){
  if(!pgPool) return;
  try{
    await (async()=>{
      await pgPool.query(`CREATE TABLE IF NOT EXISTS emsboard_app_data (id INT PRIMARY KEY, data JSONB)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS access_requests (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS safety_messages (id SERIAL PRIMARY KEY, agency TEXT NOT NULL, text TEXT NOT NULL, level TEXT DEFAULT 'INFO', require_ack BOOLEAN DEFAULT TRUE, posted_by TEXT, posted_by_name TEXT, posted_at TIMESTAMPTZ DEFAULT NOW(), cleared_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS safety_messages_agency_idx ON safety_messages (agency, posted_at DESC)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS safety_message_reads (message_id INT NOT NULL REFERENCES safety_messages(id) ON DELETE CASCADE, username TEXT NOT NULL, display_name TEXT, read_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY (message_id, username))`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS public.shift_requests (id serial PRIMARY KEY, agency_id text NOT NULL, type text NOT NULL, status text NOT NULL DEFAULT 'PENDING', requester_id integer NOT NULL, requester_name text DEFAULT '', peer_id integer, peer_name text DEFAULT '', shift_id integer, peer_shift_id integer, start_date text DEFAULT '', end_date text DEFAULT '', reason text DEFAULT '', peer_response text DEFAULT '', decided_by text DEFAULT '', decided_at timestamp with time zone, decision_note text DEFAULT '', created_at timestamp with time zone DEFAULT now())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS incidents (id SERIAL PRIMARY KEY, agency TEXT NOT NULL, title TEXT NOT NULL, date TEXT, time TEXT, location TEXT DEFAULT '', type TEXT DEFAULT 'Other', severity TEXT DEFAULT 'Low', people_involved TEXT DEFAULT '', description TEXT DEFAULT '', actions_taken TEXT DEFAULT '', reporter TEXT, reporter_id TEXT, reporter_name TEXT, status TEXT DEFAULT 'New', admin_notes TEXT DEFAULT '', assigned_to TEXT DEFAULT '', assigned_name TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ, resolved_at TIMESTAMPTZ)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS incidents_agency_idx ON incidents (agency, created_at DESC)`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS agencies (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, agency TEXT DEFAULT '', title TEXT DEFAULT '', date TEXT DEFAULT '', time TEXT DEFAULT '09:00', type TEXT DEFAULT 'GENERAL', notes TEXT DEFAULT '', source TEXT DEFAULT 'local', created_by TEXT DEFAULT '', updated_by TEXT DEFAULT '', updated_at TEXT DEFAULT '', agency_id TEXT DEFAULT '')`);
await pgPool.query(`CREATE TABLE IF NOT EXISTS shifts (id SERIAL PRIMARY KEY, agency TEXT, unit TEXT NOT NULL, time TEXT, type TEXT, date TEXT, crew TEXT, user_id INTEGER, user_name TEXT, user_role TEXT, home_base TEXT, avatar_color TEXT, crew_role TEXT, is_guest BOOLEAN DEFAULT false, guest_name TEXT, shift_group TEXT, crew_team TEXT, location TEXT, room TEXT, status TEXT, instructor TEXT, attendees TEXT, priority TEXT, assigned_to TEXT, notes TEXT, description TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_shifts_agency ON shifts (agency)`);
await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts (date)`);
      const r=await pgPool.query(`SELECT data FROM emsboard_app_data WHERE id=1`);
      if(r.rows.length>0 && r.rows[0].data){
        const s=r.rows[0].data;
        if(s.users && s.users.length>=USERS.length){
          USERS=s.users; USERS.forEach(u=>{ if(!u.agencyId) u.agencyId=DEFAULT_AGENCY_ID; }); [events, shifts, incidents, employees, fleetUnits, ftoRecords, ftoSupervisor, MESSAGES].forEach(arr=>{ (arr||[]).forEach(x=>{ if(!x.agencyId) x.agencyId=DEFAULT_AGENCY_ID; }); }); passes=s.passes||passes; if(s.messageConfigByAgency)messageConfigByAgency=s.messageConfigByAgency; if(s.coverageConfigsByAgency)coverageConfigsByAgency=s.coverageConfigsByAgency; if(s.holidayThemes) holidayThemes={...DEFAULTS.holidayThemes, ...s.holidayThemes}; if(s.holidayThemesByAgency) holidayThemesByAgency=s.holidayThemesByAgency; if(!holidayThemesByAgency[DEFAULT_AGENCY_ID]) holidayThemesByAgency[DEFAULT_AGENCY_ID]={...holidayThemes}; weather=s.weather||weather; shifts=s.shifts||shifts; unitStatuses=s.unitStatuses||{}; fleetUnits=s.fleetUnits||[]; nextFleetUnitId=s.nextFleetUnitId||(fleetUnits.reduce((m,u)=>Math.max(m,u.id||0),0)+1); safetyMessage=s.safetyMessage||safetyMessage; safetyMessagesByAgency=s.safetyMessagesByAgency||{}; trainingLinksByAgency=s.trainingLinksByAgency||{}; roadSiteByAgency=s.roadSiteByAgency||{}; roadApiByAgency=s.roadApiByAgency||{}; weatherCfgByAgency=s.weatherCfgByAgency||{}; locationCfgByAgency=s.locationCfgByAgency||{}; if(!safetyMessagesByAgency[DEFAULT_AGENCY_ID] && safetyMessage) safetyMessagesByAgency[DEFAULT_AGENCY_ID]=safetyMessage; events=s.events||events;
    if(Array.isArray(s.notifications)) notifications=s.notifications; if(s.userNotificationPrefs) userNotificationPrefs=s.userNotificationPrefs; if(s.notificationRead) notificationRead=s.notificationRead; if(s.notificationDeleted) notificationDeleted=s.notificationDeleted; if(s.nextNotificationId) nextNotificationId=s.nextNotificationId; if(Array.isArray(s.weatherAlerts)) weatherAlerts=s.weatherAlerts; if(s.seenWeatherAlertIds && typeof s.seenWeatherAlertIds==='object' && !Array.isArray(s.seenWeatherAlertIds)) seenWeatherAlertIds=s.seenWeatherAlertIds; if(s.lastNwsSync) lastNwsSync=s.lastNwsSync; if(s.seenCoverageGaps && typeof s.seenCoverageGaps==='object') seenCoverageGaps=s.seenCoverageGaps; if(s.lastCoverageCheck) lastCoverageCheck=s.lastCoverageCheck; if(s.coverageConfig) COVERAGE_CONFIG={...COVERAGE_CONFIG, ...s.coverageConfig}; if(s.coverageConfigs && typeof s.coverageConfigs==='object') coverageConfigsByAgency=s.coverageConfigs; if(Array.isArray(s.messages)) MESSAGES=s.messages; if(Array.isArray(s.profilePosts)) profilePosts=s.profilePosts; if(s.nextProfilePostId) nextProfilePostId=s.nextProfilePostId; if(s.nextMessageId) nextMessageId=s.nextMessageId; if(s.messageConfig) MESSAGE_CONFIG={...MESSAGE_CONFIG, ...s.messageConfig}; if(Array.isArray(s.ftoRecords)) ftoRecords=s.ftoRecords; if(Array.isArray(s.ftoSupervisor)) ftoSupervisor=s.ftoSupervisor; if(s.ftoSupervisorNotes) ftoSupervisorNotes=s.ftoSupervisorNotes; if(Array.isArray(s.ftoSupervisorDeleted)) ftoSupervisorDeleted=s.ftoSupervisorDeleted;
[shifts, events, incidents, employees, fleetUnits, ftoRecords, ftoSupervisor, MESSAGES, notifications].forEach(arr=>{ (arr||[]).forEach(x=>{ if(x && !x.agencyId) x.agencyId=DEFAULT_AGENCY_ID; }); }); Object.keys(unitStatuses||{}).forEach(k=>{ if(unitStatuses[k] && !unitStatuses[k].agencyId) unitStatuses[k].agencyId=DEFAULT_AGENCY_ID; }); if(safetyMessage && !safetyMessage.agencyId) safetyMessage.agencyId=DEFAULT_AGENCY_ID;
          nextUserId=s.nextUserId||nextUserId; nextShiftId=s.nextShiftId||nextShiftId; nextEventId=s.nextEventId||nextEventId; employees=s.employees||employees; nextEmployeeId=s.nextEmployeeId||nextEmployeeId;
          if(s.lastWsdotSync) lastWsdotSync=s.lastWsdotSync;
          if(s.lastWeatherSync) lastWeatherSync=s.lastWeatherSync;
          if(s.lastAqiSync) lastAqiSync=s.lastAqiSync;
          if(s.lastLookoutSync) lastLookoutSync=s.lastLookoutSync;
          if(s.lastCalSync) lastCalSync=s.lastCalSync;
        }
      } else {
        await pgPool.query(`INSERT INTO emsboard_app_data (id,data) VALUES (1,$1) ON CONFLICT (id) DO NOTHING`,[JSON.stringify({users:USERS,passes,weather,shifts,safetyMessage,safetyMessagesByAgency,trainingLinksByAgency,roadSiteByAgency,roadApiByAgency,weatherCfgByAgency,locationCfgByAgency,events,unitStatuses,fleetUnits,nextFleetUnitId,holidayThemes,holidayThemesByAgency,messageConfigByAgency,coverageConfigsByAgency,ftoRecords,ftoSupervisor,ftoSupervisorNotes,ftoSupervisorDeleted,nextUserId,nextShiftId,nextEventId,employees,nextEmployeeId,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,notifications,userNotificationPrefs,notificationRead,notificationDeleted,nextNotificationId,weatherAlerts,seenWeatherAlertIds,lastNwsSync,seenCoverageGaps,lastCoverageCheck,coverageConfig:COVERAGE_CONFIG,coverageConfigs:coverageConfigsByAgency})]);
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
const NOTIF_TYPES = ['shift_posted','shift_changed','shift_deleted','coverage_gap','safety_message','event_new','event_changed','event_deleted','timeoff_request','weather_alert','user_added','role_changed','incident_new','access_request','message_new'];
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
  if(n.target==='coverage' && !['admin','agency_admin','dispatcher','supervisor','fto'].includes(user.role)) return false;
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
  if(!opts.agencyId){ if(opts.targetUserId){ const _tu=USERS.find(x=>String(x.id)===String(opts.targetUserId)); if(_tu) opts.agencyId=_tu.agencyId||DEFAULT_AGENCY_ID; } else if(opts.relatedId){ for(const _arr of [shifts,events,incidents,employees,fleetUnits,ftoRecords]){ const _hit=(_arr||[]).find(x=>String(x.id)===String(opts.relatedId)); if(_hit && _hit.agencyId){ opts.agencyId=_hit.agencyId; break; } } } } const notif = createNotificationOrig(type, title, body, opts);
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
  const payload={users:USERS,passes,weather,shifts,safetyMessage,safetyMessagesByAgency,trainingLinksByAgency,roadSiteByAgency,roadApiByAgency,weatherCfgByAgency,locationCfgByAgency,events,unitStatuses,fleetUnits,nextFleetUnitId,holidayThemes,holidayThemesByAgency,messageConfigByAgency,coverageConfigsByAgency,ftoRecords,ftoSupervisor,ftoSupervisorNotes,ftoSupervisorDeleted,nextUserId,nextShiftId,nextEventId,employees,nextEmployeeId,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,notifications,userNotificationPrefs,notificationRead,notificationDeleted,nextNotificationId,weatherAlerts,seenWeatherAlertIds,lastNwsSync,seenCoverageGaps,lastCoverageCheck,coverageConfig:COVERAGE_CONFIG,messages:MESSAGES,nextMessageId,profilePosts,nextProfilePostId,messageConfig:MESSAGE_CONFIG};
  if(pgPool){ try{ await pgPool.query(`INSERT INTO emsboard_app_data (id,data) VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data`,[JSON.stringify(payload)]); }catch(e){ console.error('[saveData] pg error', e && e.message); } } await _syncIf('users',()=>[USERS],syncUsersToTable); await _syncIf('fleet',()=>[fleetUnits,nextFleetUnitId,passes],syncFleetPassesToTable); await _syncIf('notif',()=>[nextNotificationId,notificationDeleted,notificationRead,notifications,userNotificationPrefs],syncNotificationsToTable); await _syncIf('configs',()=>[coverageConfigsByAgency,holidayThemesByAgency,safetyMessagesByAgency,messageConfigByAgency,unitStatuses,_CFG_COUNTERS.map(_cfgGet),_CFG_SYNCS.map(_cfgGet)],syncConfigsToTable);
 await _syncIf('gaps',()=>[seenCoverageGaps],syncSeenGapsToTable); await _syncIf('fto',()=>[ftoRecords,ftoSupervisor,ftoSupervisorDeleted,global.ftoSupervisorNotesByAgency],syncFtoToTable); await syncMessagingToTable();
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

app.get('/api/health', (req,res)=>res.json({
  ok:true, time: agencyTime(), db: !!pgPool, dbReady, users: USERS.length, events: events.length,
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
async function checkCoverage(aid){ try{ const _aid = aid || DEFAULT_AGENCY_ID; const _cfg = getCoverageFor(_aid); const today = new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); const _yest=new Date(new Date().toLocaleString('en-US',{timeZone:APP_TZ})); _yest.setDate(_yest.getDate()-1); const yesterday=_yest.toLocaleDateString('en-CA');
let _rows=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND date IN ($2,$3)',[String(_aid),today,yesterday]); _rows=_r.rows.map(pgShiftToJson); }catch(e){ _rows=[]; }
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
    req.user={id:'tv:'+r.rows[0].id,username:'tv',role:'viewer',tv:true,agencyId:r.rows[0].agency_id};
    const br=agencyBlockReason(req.user); if(br) return res.status(403).json({ok:false,msg:br,agencyBlocked:true});
    pgPool.query('UPDATE tv_displays SET last_seen=now() WHERE id=$1',[r.rows[0].id]).catch(()=>{});
    next();
  }catch(e){ return res.status(500).json({ok:false,msg:'TV key check failed'}); }
}
function auth(req,res,next){

  const t=((req.headers.authorization||'').replace('Bearer ','')||'');
  if(!t) return res.status(401).json({ok:false,msg:'Not logged in'});
  if(t.indexOf('tvk_')===0) return tvKeyAuth(t,req,res,next);
  try{ const d=jwt.verify(t,JWT_SECRET); if(d.tv) return res.status(401).json({ok:false,msg:'This TV link has been retired. Ask an administrator for a new one.'}); const fresh=USERS.find(u=>u.id===d.id); if(fresh && fresh.status==='inactive') return res.status(401).json({ok:false,msg:'Account deactivated'}); req.user=fresh?sanitizeUser(fresh):d; var _br=agencyBlockReason(req.user); if(_br) return res.status(403).json({ok:false,msg:_br,agencyBlocked:true}); next(); }catch(e){ return res.status(401).json({ok:false,msg:'Session expired'}); }
}
function requireAdmin(req,res,next){ if(req.user.role!=='admin') return res.status(403).json({ok:false,msg:'Admin only'}); next(); }
function requireAgencyAdmin(req,res,next){ if(!['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.status(403).json({ok:false,msg:'Agency Admin only'}); next(); }
function __imgUrl(v){ v=String(v||'').slice(0,500); return (/^\/uploads\/[\w.\-]+$/.test(v)||/^https:\/\/[^\s\"'<>]+$/.test(v)||v==='')?v:''; }
function isSuperAdmin(u){ return !!u && String(u.role||'').toLowerCase()==='admin'; }
function requireSuperAdmin(req,res,next){ if(!isSuperAdmin(req.user)) return res.status(403).json({ok:false,msg:'Super admin only'}); next(); }
const __wsTickets=new Map(); app.post('/api/ws-ticket',auth,(req,res)=>{ const t=require('crypto').randomBytes(32).toString('hex'); __wsTickets.set(t,{id:req.user.id,exp:Date.now()+30000}); if(__wsTickets.size>500){ for(const [k,v] of __wsTickets) if(v.exp<Date.now()) __wsTickets.delete(k); } res.json({ok:true,ticket:t}); });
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
    const e = { ts: new Date().toISOString(), actor: actor ? (actor.username + ' (id ' + actor.id + ', ' + actor.role + ')') : 'system', action, target, details: details || {} };
    require('fs').appendFileSync(AUDIT_FILE, JSON.stringify(e) + '\n');
  }catch(_){}
}

function sanitizeUser(u){ if(!u) return null; return {id:u.id, username:u.username, firstName:u.firstName||'', lastName:u.lastName||'', role:u.role, email:u.email||'', phone:u.phone||'', avatar_color:u.avatar_color||'#0084FF', home_base:u.home_base||'', shift:u.shift||'', status:u.status||'active', agencyId:u.agencyId||DEFAULT_AGENCY_ID, permissions:Array.isArray(u.permissions)?u.permissions:[], must_change_password:!!u.must_change_password,isTrainee:!!u.isTrainee, hidden:isHiddenUser(u), isSuperAdmin:isSuperAdmin(u), position:u.position||'', bio:u.bio||'', avatar_url:u.avatar_url||'', cover_url:u.cover_url||'', privacy:privOf(u)}; } function privOf(u){ var p=(u&&u.privacy)||{}; return {phone:['agency','supervisors','admins'].includes(p.phone)?p.phone:'agency', email:['agency','supervisors','admins'].includes(p.email)?p.email:'agency', wall:p.wall==='none'?'none':'agency'}; } function canSeeContact(viewer,u,field){ if(!viewer||!u) return false; if(String(viewer.id)===String(u.id)) return true; if(isSuperAdmin(viewer)) return true; var lvl=privOf(u)[field]; if(lvl==='agency') return true; if(viewer.role==='admin') return true; if(lvl==='supervisors' && viewer.role==='supervisor') return true; return false; } function publicUser(viewer,u){ var o=sanitizeUser(u); if(!canSeeContact(viewer,u,'email')) o.email=''; if(!canSeeContact(viewer,u,'phone')) o.phone=''; return o; }
function hasPerm(user, perm){
  if(!user) return false;
  if(String(user.role||'').toLowerCase()==='admin') return true;
  const full = USERS.find(x=>x.id===user.id);
  const perms = (full && Array.isArray(full.permissions)) ? full.permissions : (Array.isArray(user.permissions)?user.permissions:[]);
  if(perms.includes(perm) || perms.includes('*')) return true;
  const rolePerms = { agency_admin:['users.manage','users.view','crew.view','crew.assign','dispatch.manage','events.manage'], supervisor:['users.manage','users.view','crew.view','crew.assign','dispatch.manage','events.manage'], fto:['users.view','crew.view'], dispatcher:['dispatch.manage','events.manage','crew.view'] };
  return (rolePerms[user.role]||[]).includes(perm);
}
function adminUser(u){ var o=sanitizeUser(u); o.employment_status=u.employment_status||'active'; o.employment_status_date=u.employment_status_date||''; o.employment_note=u.employment_note||''; return o; }
function requirePerm(perm){ return (req,res,next)=>{ if(!hasPerm(req.user, perm)) return res.status(403).json({ok:false,msg:'No permission: '+perm}); next(); }; }
USERS.forEach(u=>{ if(!Array.isArray(u.permissions)) u.permissions=[]; if(!u.status) u.status='active';
    // Normalize legacy UPPERCASE roles from bolt-on profile system
    var _rm={USER:'viewer',ADMIN:'admin',SUPERADMIN:'admin',VIEWER:'viewer',DISPATCHER:'dispatcher',FTO:'fto',SUPERVISOR:'supervisor'};
    if(_rm[u.role]) u.role=_rm[u.role];
    var _sm={ACTIVE:'active',INACTIVE:'inactive',SUSPENDED:'inactive'};
    if(_sm[u.status]) u.status=_sm[u.status]; if(u.status==='suspended') u.status='inactive'; if(!u.avatar_color) u.avatar_color='#0084FF'; if(!u.home_base) u.home_base=''; if(u.must_change_password===undefined) u.must_change_password=false; });


const __loginFails=new Map();
app.post('/api/login',(req,res)=>{
  try{
    const {username,password}=req.body||{};const _ip=String(req.headers['x-forwarded-for']||req.ip||'').split(',')[0].trim(); const _lk=_ip+'|'+String(username||'').toLowerCase(); const _uk='user|'+String(username||'').toLowerCase(); const _lf=__loginFails.get(_lk); const _uf=__loginFails.get(_uk); if((_lf&&_lf.until>Date.now())||(_uf&&_uf.until>Date.now())) return res.status(429).json({ok:false,msg:'Too many failed logins - try again in a few minutes'});
    const f=USERS.find(u=>u.username.toLowerCase()===(username||'').trim().toLowerCase());
    if(!f || !checkPassword(f, password)){ const _e=__loginFails.get(_lk)||{n:0,until:0}; _e.n++; if(_e.n>=10){ _e.until=Date.now()+15*60*1000; _e.n=0; } __loginFails.set(_lk,_e); const _ue=__loginFails.get(_uk)||{n:0,until:0}; _ue.n++; if(_ue.n>=30){ _ue.until=Date.now()+15*60*1000; _ue.n=0; } __loginFails.set(_uk,_ue); return res.json({ok:false,msg:'Invalid login'}); } __loginFails.delete(_lk);
  if(f.status==='inactive') return res.json({ok:false,msg:'Account deactivated'}); var _lbr=agencyBlockReason(sanitizeUser(f)); if(_lbr) return res.json({ok:false,msg:_lbr,agencyBlocked:true});
  if(!String(f.password||'').startsWith('$2')){ f.password=hashPw(password); saveData().catch(()=>{}); }
    const token=jwt.sign({id:f.id,username:f.username,role:f.role},JWT_SECRET,{expiresIn:'12h'});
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
app.get('/api/tv-displays',auth,requireAgencyAdmin,async(req,res)=>{ try{ const r=await pgPool.query('SELECT id,name,created_at,last_seen FROM tv_displays WHERE agency_id=$1 AND revoked_at IS NULL ORDER BY created_at',[req.user.agencyId||DEFAULT_AGENCY_ID]); res.json({ok:true,displays:r.rows}); }catch(e){ res.status(500).json({ok:false,msg:'Could not load TV displays'}); } });
app.post('/api/tv-displays',auth,requireAgencyAdmin,async(req,res)=>{ try{ const name=String((req.body||{}).name||'').trim().slice(0,60); if(!name) return res.json({ok:false,msg:'Give the display a name'}); const key=tvNewKey(); const r=await pgPool.query('INSERT INTO tv_displays (agency_id,name,key_hash,created_by) VALUES ($1,$2,$3,$4) RETURNING id',[req.user.agencyId||DEFAULT_AGENCY_ID,name,tvHash(key),String(req.user.username||'')]); res.json({ok:true,id:r.rows[0].id,key}); }catch(e){ res.status(500).json({ok:false,msg:'Could not add display'}); } });
app.post('/api/tv-displays/:id/reset',auth,requireAgencyAdmin,async(req,res)=>{ try{ if(!_tvIdRe.test(req.params.id)) return res.json({ok:false,msg:'Bad id'}); const key=tvNewKey(); const r=await pgPool.query('UPDATE tv_displays SET key_hash=$1,last_seen=NULL WHERE id=$2 AND agency_id=$3 AND revoked_at IS NULL RETURNING id',[tvHash(key),req.params.id,req.user.agencyId||DEFAULT_AGENCY_ID]); if(!r.rows.length) return res.json({ok:false,msg:'Display not found'}); res.json({ok:true,id:r.rows[0].id,key}); }catch(e){ res.status(500).json({ok:false,msg:'Could not reset link'}); } });
app.delete('/api/tv-displays/:id',auth,requireAgencyAdmin,async(req,res)=>{ try{ if(!_tvIdRe.test(req.params.id)) return res.json({ok:false,msg:'Bad id'}); await pgPool.query('UPDATE tv_displays SET revoked_at=now() WHERE id=$1 AND agency_id=$2 AND revoked_at IS NULL',[req.params.id,req.user.agencyId||DEFAULT_AGENCY_ID]); res.json({ok:true}); }catch(e){ res.status(500).json({ok:false,msg:'Could not remove display'}); } });
app.get('/api/dashboard',auth,async(req,res)=>{
  const cleanPasses=passes.filter(p=>String(p.agencyId||DEFAULT_AGENCY_ID)===String(agencyOf(req))).map(p=>({name:safeStr(p.name,''),description:safeStr(p.description,''),status:safeStr(p.status,'CLEAR'),source:safeStr(p.source,'')}));
  const _aid=agencyOf(req); let _myShifts=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 ORDER BY date, time',[String(_aid)]); _myShifts=_r.rows.map(pgShiftToJson); }catch(e){ _myShifts=filterAgency(shifts,_aid); } let _myEvents=[];
    try{ _myEvents=await pgGetEvents(_aid); }catch(e){ _myEvents=filterAgency(events,_aid); } const _myFleet=filterAgency(fleetUnits,_aid); res.json({ok:true,user:req.user,passes:cleanPasses,roadSite:roadSiteFor(_aid),weather:(weatherByAgency[_aid]||weather),shifts:_myShifts,safetyMessage:getSafetyFor(_aid),events:_myEvents,unitStatuses:filterUnitStatuses(_aid),fleetUnits:_myFleet,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,lastCalSyncMsg,serverTime:agencyTime()});
});

app.get('/api/status',auth,async(req,res)=>{ let _sc=0; try{ const _r=await pgPool.query('SELECT COUNT(*) c FROM shifts WHERE agency=$1',[String(agencyOf(req))]); _sc=+_r.rows[0].c; }catch(e){ _sc=filterAgency(shifts,agencyOf(req)).length; } res.json({ok:true,roads:roadAnyKey(agencyOf(req)),airnow:(weatherCfgFor(agencyOf(req)).aqSource==='airnow'&&!!weatherCfgFor(agencyOf(req)).airnowKey),jwt:!!process.env.JWT_SECRET,db:!!pgPool,dbReady,users:filterAgency(USERS,agencyOf(req)).length,shifts:_sc,passes:passes.length,events:filterAgency(events,agencyOf(req)).length,lastWsdotSync,lastWeatherSync,lastAqiSync,lastLookoutSync,lastCalSync,lastCalSyncMsg,serverTime:agencyTime()});});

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
app.get('/api/calendar.ics',auth,async(req,res)=>{ const aid=agencyOf(req); const meOnly=String(req.query.me||'')==='1'; let ics='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//EMSBoard//Calendar//EN\r\nCALSCALE:GREGORIAN\r\n'; const esc=(v)=>String(v||'').replace(/\n/g,' ').replace(/,/g,'\\,').replace(/;/g,'\\;'); const evs=filterAgency(events,aid); for(const e of evs){ const dt=(e.date||'').replace(/-/g,''); if(!dt) continue; const tm=(e.time||'09:00').replace(':','')+'00'; const dtstart = e.time==='All Day' ? dt : dt+'T'+tm; ics+=`BEGIN:VEVENT\r\nUID:event-${e.id}@emsboard\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z\r\nDTSTART:${dtstart}\r\nSUMMARY:${esc(e.title)}\r\nDESCRIPTION:${esc(e.notes)}\r\nEND:VEVENT\r\n`; } let myShifts=[]; try{ const _r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 ORDER BY date, time',[String(aid)]); myShifts=_r.rows.map(pgShiftToJson); }catch(e){ myShifts=filterAgency(shifts,aid); } if(meOnly){ myShifts=myShifts.filter(x=>String(x.userId)===String(req.user.id) || String(x.userName||'')===String(req.user.username) || String(x.username||'')===String(req.user.username)); } for(const sh of myShifts){ const dt=(sh.date||'').replace(/-/g,''); if(!dt) continue; const st=String(sh.startTime||sh.start||sh.time||'09:00').replace(':','')+'00'; const en=String(sh.endTime||sh.end||'17:00').replace(':','')+'00'; const title=esc(sh.title||sh.shift||'Shift')+' - '+esc(sh.userName||sh.username||''); ics+=`BEGIN:VEVENT\r\nUID:shift-${sh.id}@emsboard\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z\r\nDTSTART:${dt}T${st}\r\nDTEND:${dt}T${en}\r\nSUMMARY:${title}\r\nDESCRIPTION:${esc(sh.notes||sh.unit||'')}\r\nEND:VEVENT\r\n`; } ics+='END:VCALENDAR\r\n'; res.setHeader('Content-Type','text/calendar'); res.setHeader('Content-Disposition','attachment; filename="emsboard-calendar.ics"'); res.send(ics); }); app.get('/api/safety-message',auth,(req,res)=>res.json({ok:true,safetyMessage:getSafetyFor(agencyOf(req))}));
app.put('/api/safety-message',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const {text,level,requireAck}=req.body||{};
  try{ const _t=String(text||'').trim().slice(0,500); if(_t){ const _aid=String(agencyOf(req)); await pgPool.query('UPDATE safety_messages SET cleared_at=NOW() WHERE agency=$1 AND cleared_at IS NULL',[_aid]); await pgPool.query('INSERT INTO safety_messages (agency,text,level,require_ack,posted_by,posted_by_name) VALUES ($1,$2,$3,$4,$5,$6)',[_aid,_t,String(level||'INFO').slice(0,10),false,req.user.username,((req.user.firstName||'')+' '+(req.user.lastName||'')).trim()||req.user.username]); } }catch(e){ console.log('safety history insert failed',e.message); }
  const _sm={text:String(text||'').trim().slice(0,500),level:level||'INFO',updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; safetyMessagesByAgency[agencyOf(req)]=_sm; if(agencyOf(req)===DEFAULT_AGENCY_ID) safetyMessage=_sm;
  try{ createNotification('safety_message','Safety: '+(level||'INFO'), String(text).trim().slice(0,200), {target:'all', agencyId:agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:'Safety message updated',safetyMessage:_sm});
});
app.delete('/api/safety-message',auth,canPerm('dispatch.manage'),async(req,res)=>{ try{ await pgPool.query('UPDATE safety_messages SET cleared_at=NOW() WHERE agency=$1 AND cleared_at IS NULL',[String(agencyOf(req))]); }catch(e){} const _sm={text:'',level:'INFO',updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; safetyMessagesByAgency[agencyOf(req)]=_sm; if(agencyOf(req)===DEFAULT_AGENCY_ID) safetyMessage=_sm; await saveData(); res.json({ok:true,msg:'Safety message cleared',safetyMessage:_sm}); });

app.get('/api/safety-messages',auth,async(req,res)=>{ try{
  const aid=String(agencyOf(req)), me=String(req.user.username), isMgr=['admin','agency_admin','supervisor','dispatcher'].includes(String(req.user.role||'').toLowerCase());
  const roster=filterAgency(USERS,aid).filter(u=>(u.status||'active')==='active'&&!isHiddenUser(u));
  const nm=u=>((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username;
  const m=await pgPool.query('SELECT * FROM safety_messages WHERE agency=$1 ORDER BY posted_at DESC LIMIT 50',[aid]);
  const ids=m.rows.map(r=>r.id);
    const out=m.rows.map(r=>{ return {id:r.id,text:r.text,level:r.level,postedBy:r.posted_by_name||r.posted_by,postedAt:r.posted_at,active:!r.cleared_at}; });
  res.json({ok:true,messages:out});
}catch(e){ res.json({ok:false,msg:e.message}); } });
/* ---- Shift requests: trades, time off, pick-ups of open shifts ---- */
const REQ_LABEL={TRADE:'Shift trade',TIME_OFF:'Time off',PICKUP:'Shift pick-up'};
function reqToday(){ return new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); }
function reqIsMgr(u){ try{ return hasPerm(u,'dispatch.manage'); }catch(e){ return false; } }
function reqName(u){ return ((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; }
function reqRange(date,time){ const m=String(time||'').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/); const d=String(date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); if(!m||!d) return null; const day=Date.UTC(+d[1],+d[2]-1,+d[3])/86400000; const s=+m[1]*60+(+m[2]), e0=+m[3]*60+(+m[4]); return {s:day*1440+s, e:day*1440+(e0<=s?e0+1440:e0)}; }
async function reqConflict(aid,userId,date,time,excludeIds){ const r0=reqRange(date,time); if(!r0) return null; const d=new Date(date+'T00:00:00Z'); const lo=new Date(d.getTime()-86400000).toISOString().slice(0,10), hi=new Date(d.getTime()+86400000).toISOString().slice(0,10); const q=await pgPool.query('SELECT id,unit,date,time FROM shifts WHERE agency=$1 AND user_id=$2 AND date>=$3 AND date<=$4',[String(aid),userId,lo,hi]); for(const x of q.rows){ if((excludeIds||[]).includes(x.id)) continue; const r1=reqRange(x.date,x.time); if(r1&&r0.s<r1.e&&r1.s<r0.e) return x; } return null; }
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
  const q=await pgPool.query('SELECT id,unit,date,time,type,user_id,crew FROM shifts WHERE agency=$1 AND date>=$2 AND date<=$3 ORDER BY date,time,unit',[aid,today,hi]);
  const mine=[],open=[],others=[];
  for(const x of q.rows){ const o={id:x.id,unit:x.unit,date:x.date,time:x.time,type:x.type,crew:x.crew||''}; if(x.user_id==null&&!String(x.crew||'').trim()) open.push(o); else if(x.user_id===req.user.id) mine.push(o); else if(x.user_id!=null) others.push(o); }
  res.json({ok:true,mine,open,others});
}catch(e){ res.json({ok:false,msg:e.message}); } });
app.post('/api/shift-requests',auth,async(req,res)=>{ try{
  const b=req.body||{}, type=String(b.type||'').toUpperCase(), aid=String(agencyOf(req)), me=req.user, today=reqToday(), myName=reqName(me);
  const reason=String(b.reason||'').trim().slice(0,500), bad=m=>res.json({ok:false,msg:m});
  const getShift=async id=>{ const n=parseInt(id,10); if(!n) return null; const r=await pgPool.query('SELECT * FROM shifts WHERE id=$1 AND agency=$2',[n,aid]); return r.rows[0]||null; };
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
    if(s.user_id!=null||String(s.crew||'').trim()) return bad('That shift is no longer open');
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
    const up=await pgPool.query("UPDATE shifts SET "+REQ_PERSON_SET+" WHERE id=$1 AND agency=$11 AND user_id IS NULL AND COALESCE(crew,'')=''",[r.shift_id,u.id,u.username,u.role,u.home_base||'',u.avatar_color||'#0084FF',reqName(u),'',false,'',aid]);
    if(!up.rowCount) return res.json({ok:false,msg:'That shift has already been filled'});
    const others=await pgPool.query("UPDATE shift_requests SET status='DENIED', decided_by=$3, decided_at=now(), decision_note='The shift was filled by '||$4 WHERE shift_id=$1 AND type='PICKUP' AND status='PENDING' AND id<>$2 RETURNING requester_id",[r.shift_id,r.id,by,r.requester_name]);
    others.rows.forEach(o=>reqNotifyUser(aid,o.requester_id,'Pick-up not approved','That open shift was given to someone else.'));
    msg='Pick-up approved. '+reqName(u)+' is now on the shift.';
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
app.get('/api/people',auth,(req,res)=>{ const list=filterAgency(USERS,agencyOf(req)).filter(u=>(u.status||'active')==='active'); res.json({ok:true,users:list.filter(u=>!isHiddenUser(u)).map(u=>publicUser(req.user,u))}); });
const HIDDEN_USERNAMES=[];
function isHiddenUser(u){ if(!u) return false; if(u.hidden===true) return true; if(u.hidden===false) return false; return HIDDEN_USERNAMES.indexOf(String(u.username||'').toLowerCase())>-1; }
function byFirstName(a,b){ var f=function(u){return String(u.firstName||u.username||'');}; var l=function(u){return String(u.lastName||'');}; return f(a).localeCompare(f(b),undefined,{sensitivity:'base'})||l(a).localeCompare(l(b),undefined,{sensitivity:'base'}); }
app.get('/api/users',auth,requirePerm('users.view'),(req,res)=>{
  const wantAll = req.query.agency==='all' && isSuperAdmin(req.user);
  const list = (wantAll ? USERS : filterAgency(USERS,agencyOf(req))).filter(function(u){return !isHiddenUser(u)||(req.query.hidden==='1'&&hasPerm(req.user,'users.manage'));});
  res.json({ok:true,users:list.slice().sort(byFirstName).map(function(u){return hasPerm(req.user,'users.manage')?adminUser(u):publicUser(req.user,u);})});
});
app.post('/api/users',auth,requirePerm('users.manage'),async(req,res)=>{
  const {username,password,role,email,phone,permissions,avatar_color,home_base,shift,firstName,lastName,position,agencyId,isTrainee}=req.body||{};
  if(!username||!password) return res.json({ok:false,msg:'Username + password required'}); if(String(role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant Site Admin'}); if(String(role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'});
  if(USERS.find(u=>u.username.toLowerCase()===username.trim().toLowerCase())) return res.json({ok:false,msg:'Username exists'});
  var _ta=((agencyId && isSuperAdmin(req.user) && typeof __agencies!=='undefined' && __agencies[agencyId]) ? String(agencyId) : agencyOf(req)); var _ag=(typeof __agencies!=='undefined'?__agencies[_ta]:null); if(_ag && _ag.status==='suspended') return res.json({ok:false,msg:'Agency suspended. Contact support.'}); if(_ag && !isSuperAdmin(req.user) && (USERS||[]).filter(u=>(u.agencyId||DEFAULT_AGENCY_ID)===_ta && String(u.status||'active').toLowerCase()!=='inactive').length >= (_ag.userLimit||50)) return res.json({ok:false,msg:'User limit reached ('+(_ag.userLimit||50)+'). Upgrade plan to add more users.'}); const n={id:nextUserId++,username:username.trim(),firstName:String(firstName||'').trim(),lastName:String(lastName||'').trim(),password:hashPw(password),role:(['viewer','dispatcher','admin','agency_admin','supervisor','fto'].includes(String(role||'').toLowerCase())?String(role).toLowerCase():'viewer'),email:String(email||'').trim(),phone:String(phone||'').trim(),permissions:Array.isArray(permissions)?permissions.filter(x=>typeof x==='string' && (x!=='*'||isSuperAdmin(req.user))).slice(0,30):[],avatar_color:avatar_color||'#0084FF',home_base:home_base||'',shift:shift||'',position:String(position||'EMT').slice(0,40),status:'active',agencyId:((agencyId && isSuperAdmin(req.user) && typeof __agencies!=='undefined' && __agencies[agencyId]) ? String(agencyId) : agencyOf(req)),must_change_password:true,isTrainee:!!isTrainee}; USERS.push(n); auditLog(req.user, 'user.created', n.username, { id: n.id, role: n.role }); try{ createNotification('user_added','New User: '+n.username, 'Role: '+(n.role||''), {target:'admins', targetUserId:n.id, agencyId:n.agencyId||agencyOf(req)}); }catch(e){} await saveData(); res.json({ok:true,msg:`Added ${n.username}`});
});
app.delete('/api/users/:id',auth,requirePerm('users.manage'),async(req,res)=>{
  const id=+req.params.id; const i=USERS.findIndex(u=>u.id===id);
  // users.manage admins can delete cross-agency users
  if(i===-1) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(USERS[i],agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'});
  if(USERS[i].username===req.user.username) return res.json({ok:false,msg:'Cannot delete yourself'}); if(String(USERS[i].role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can delete a Site Admin'}); if(String(USERS[i].role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can delete an Agency Admin'});
  const d=USERS.splice(i,1)[0]; auditLog(req.user, 'user.deleted', d.username, { id: d.id, role: d.role }); try{ await pgPool.query('DELETE FROM users WHERE id=$1',[d.id]); }catch(e){ console.error('[users] delete from table failed:',e.message); } await saveData(); res.json({ok:true,msg:`Deleted ${d.username}`});
});
app.put('/api/users/:id',auth,requirePerm('users.manage'),async(req,res)=>{
  try{
    var id=parseInt(req.params.id);
    var u=USERS.find(x=>x.id===id);
  // users.manage admins if(!u) return res.json({ok:false,msg:'User not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'}); if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can edit a Site Admin'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can edit an Agency Admin'});
    const b=req.body||{}; var _old={role:u.role,status:u.status,permissions:[...(u.permissions||[])]}; var role=b.role; var roleChanging = role!==undefined; if(roleChanging && String(id)===String(req.user.id) && role!==u.role) return res.json({ok:false,msg:'Cannot change your own role'}); if(String(id)===String(req.user.id) && Array.isArray(b.permissions) && JSON.stringify([...b.permissions].sort())!==JSON.stringify([...(u.permissions||[])].sort())) return res.json({ok:false,msg:'Cannot change your own permissions'}); if(String(id)===String(req.user.id) && b.status!==undefined && b.status!==u.status) return res.json({ok:false,msg:'Cannot change your own status'}); if(String(id)===String(req.user.id) && b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot change your own agency'});
      if(String(id)===String(req.user.id) && b.username!==undefined && String(b.username).trim() && String(b.username).trim()!==u.username) return res.json({ok:false,msg:'Cannot change your own username'}); if(roleChanging && !['viewer','dispatcher','admin','agency_admin','supervisor','fto'].includes(role)) return res.json({ok:false,msg:'Invalid role'}); if(roleChanging && (role==='admin'||String(u.role||'').toLowerCase()==='admin') && role!==u.role && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant or remove Site Admin'}); if(roleChanging && role==='agency_admin' && u.role!=='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'}); if(roleChanging && u.role==='admin' && role!=='admin'){ var adminCount=USERS.filter(x=>x.role==='admin').length; if(adminCount<=1) return res.json({ok:false,msg:'Cannot demote last admin'}); } if(roleChanging && req.user && req.user.id===id && role!=='admin') return res.json({ok:false,msg:'Cannot demote your own account'}); if(req.body && req.body.status==='inactive' && req.user && req.user.id===id) return res.json({ok:false,msg:'Cannot deactivate your own account'});
  if(b.firstName!==undefined) u.firstName=String(b.firstName||'').trim(); if(b.lastName!==undefined) u.lastName=String(b.lastName||'').trim(); if(b.username!==undefined){ var nu=String(b.username).trim().slice(0,40); if(nu && nu!==u.username){ if(USERS.some(x=>x.id!==id && x.username.toLowerCase()===nu.toLowerCase())) return res.json({ok:false,msg:'Username already taken'}); u.username=nu; } }
        if(b.email!==undefined){ var _ne=String(b.email).slice(0,100).trim(); if(_ne && isRealEmail(_ne) && _ne!==u.email){ u.pending_email=_ne; u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); else if(typeof sendEmail==='function') sendEmail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY] '+u.username+' -> '+_ne); } }
    var _needsVerify = !!u.pending_email;
  if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40);
  if(b.hidden!==undefined) u.hidden=!!b.hidden;
  if(b.avatar_color!==undefined) u.avatar_color=String(b.avatar_color).slice(0,20); if(b.avatarColor!==undefined) u.avatar_color=String(b.avatarColor).slice(0,20);
  if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,60); if(b.station!==undefined) u.home_base=String(b.station).slice(0,60);
  if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.avatar_url!==undefined) u.avatar_url=__imgUrl(b.avatar_url); if(b.cover_url!==undefined) u.cover_url=__imgUrl(b.cover_url); if(b.avatarUrl!==undefined) u.avatar_url=String(b.avatarUrl).slice(0,500); if(b.coverUrl!==undefined) u.cover_url=String(b.coverUrl).slice(0,500); if(b.position!==undefined) u.position=String(b.position||'').slice(0,40); if(b.isTrainee!==undefined) u.isTrainee=!!b.isTrainee; if(b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot move user to another agency'});
  if(b.status!==undefined && ['active','inactive'].includes(b.status)) u.status=b.status; if(b.employment_status!==undefined && ['active','suspended','on_leave','terminated','resigned','retired'].includes(b.employment_status)){ if(b.employment_status!==u.employment_status) u.employment_status_date=new Date().toISOString().slice(0,10); u.employment_status=b.employment_status; } if(b.employment_status_date!==undefined) u.employment_status_date=String(b.employment_status_date).slice(0,10); if(b.employment_note!==undefined) u.employment_note=String(b.employment_note).slice(0,1000);
  if(Array.isArray(b.permissions)) u.permissions=b.permissions.filter(x=>typeof x==='string' && (x!=='*'||isSuperAdmin(req.user))).slice(0,30); if(roleChanging){ var oldRole=u.role; u.role=role; if(oldRole!==role){ try{ createNotification('role_changed','Role Changed: '+u.username, 'New role: '+role, {target:'admins', targetUserId:u.id, agencyId:u.agencyId||agencyOf(req)}); }catch(e){} } } await saveData();
    res.json({ok:true,user:sanitizeUser(u)});
  }catch(e){ res.json({ok:false,msg:e.message}); }
});
app.put('/api/users/:id/password',auth,requirePerm('users.manage'),async(req,res)=>{
  const u=USERS.find(x=>x.id===+req.params.id); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not your agency user'}); if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can reset a Site Admin password'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can reset an Agency Admin password'});
  u.password=hashPw((req.body.password||'').trim()); u.must_change_password=true; auditLog(req.user, 'user.password_reset', u.username, { id: u.id }); await saveData(); res.json({ok:true,msg:`Password updated for ${u.username}`});
});



// --- MY PROFILE ---
app.get('/api/me',auth,(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); res.json({ok:true,user:sanitizeUser(u)}); });
app.get('/api/profile/me',auth,(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); res.json({ok:true,user:sanitizeUser(u),pending_email:u.pending_email||null}); });
app.patch('/api/profile/me',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); const _old={...u}; if(!u) return res.json({ok:false,msg:'Not found'}); const b=req.body||{}; if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40); if(b.email!==undefined){ var _ne=String(b.email).slice(0,100).trim(); if(_ne && isRealEmail(_ne) && _ne!==u.email){ u.pending_email=_ne; u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); else if(typeof sendEmail==='function') sendEmail(_ne,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY] '+u.username+' -> '+_ne); } }
    var _needsVerify = !!u.pending_email; if(b.avatar_color!==undefined) u.avatar_color=String(b.avatar_color).slice(0,20); if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,60); if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.privacy&&typeof b.privacy==='object'){ var _p=privOf(u); ['phone','email'].forEach(function(k){ if(['agency','supervisors','admins'].includes(b.privacy[k])) _p[k]=b.privacy[k]; }); if(['agency','none'].includes(b.privacy.wall)) _p.wall=b.privacy.wall; u.privacy=_p; } try{auditLog(req.user, 'profile.updated', u.username, { id: u.id });}catch(e){} await saveData(); res.json({ok:true,user:sanitizeUser(u),needsVerification:_needsVerify,pending_email:u.pending_email||null}); });
// --- PROFILE PHOTOS + POSTS ---
app.post('/api/profile/verify-email',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u||!u.pending_email) return res.json({ok:false,msg:'No pending email'}); var code=String((req.body||{}).code||'').trim(); if(code!==String(u.email_verification_code||'')){ u.email_verification_attempts=(u.email_verification_attempts||0)+1; if(u.email_verification_attempts>=5){ delete u.email_verification_code; delete u.pending_email; await saveData(); return res.json({ok:false,msg:'Too many attempts - start over'}); } await saveData(); return res.json({ok:false,msg:'Invalid code'}); } if(Date.now()>(u.email_verification_expires||0)) return res.json({ok:false,msg:'Code expired - resend a new one'}); u.email=u.pending_email; delete u.pending_email; delete u.email_verification_code; delete u.email_verification_expires; await saveData(); res.json({ok:true,user:sanitizeUser(u)}); });
app.post('/api/profile/resend-email-verification',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u||!u.pending_email) return res.json({ok:false,msg:'No pending email'}); if(Date.now()-(u.email_verification_last||0)<60000) return res.json({ok:false,msg:'Wait a minute before resending'}); u.email_verification_code=String(require('crypto').randomInt(100000,1000000)); u.email_verification_expires=Date.now()+15*60*1000; u.email_verification_attempts=0; u.email_verification_last=Date.now(); try{ if(typeof sendMail==='function') sendMail(u.pending_email,'Verify your new email','Your verification code is: '+u.email_verification_code); else if(typeof sendEmail==='function') sendEmail(u.pending_email,'Verify your new email','Your verification code is: '+u.email_verification_code); }catch(e){} console.log('[EMAIL VERIFY RESEND] '+u.username+' -> '+u.pending_email); await saveData(); res.json({ok:true,msg:'Code resent'}); });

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

app.patch('/api/admin/users/:id',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); /* users.manage can edit profile fields cross-agency (agency move still blocked below) */ if(String(u.role||'').toLowerCase()==='admin' && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can edit a Site Admin'}); if(String(u.role||'').toLowerCase()==='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can edit an Agency Admin'}); const b=req.body||{}; if(b.firstName!==undefined) u.firstName=String(b.firstName).slice(0,60); if(b.lastName!==undefined) u.lastName=String(b.lastName).slice(0,60); if(b.username!==undefined){ var _nu=String(b.username).trim().slice(0,60); if(_nu && _nu.toLowerCase()!==String(u.username).toLowerCase()){ if(USERS.some(x=>x.id!==u.id && String(x.username).toLowerCase()===_nu.toLowerCase())) return res.json({ok:false,msg:'Username already taken'}); } if(_nu) u.username=_nu; } if(b.bio!==undefined) u.bio=String(b.bio).slice(0,1000); if(b.selfNote!==undefined) u.selfNote=String(b.selfNote).slice(0,1000); if(b.home_base!==undefined) u.home_base=String(b.home_base).slice(0,80); if(b.homeBase!==undefined) u.home_base=String(b.homeBase).slice(0,80); if(b.shift!==undefined) u.shift=String(b.shift).slice(0,40); if(b.phone!==undefined) u.phone=String(b.phone).slice(0,40); if(b.email!==undefined) u.email=String(b.email).slice(0,100); if(b.role!==undefined){ var _nr=String(b.role).toLowerCase(); if(!['viewer','dispatcher','admin','agency_admin','supervisor','fto'].includes(_nr)) return res.json({ok:false,msg:'Invalid role'}); if((_nr==='admin'||String(u.role||'').toLowerCase()==='admin') && _nr!==String(u.role||'').toLowerCase() && !isSuperAdmin(req.user)) return res.json({ok:false,msg:'Only a Site Admin can grant or remove Site Admin'}); if(_nr==='agency_admin' && String(u.role||'').toLowerCase()!=='agency_admin' && !['admin','agency_admin'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Only an Agency Admin or Site Admin can grant Agency Admin'}); u.role=_nr; } if(b.agencyId!==undefined && String(b.agencyId)!==(u.agencyId||DEFAULT_AGENCY_ID)) return res.json({ok:false,msg:'Cannot move user to another agency'}); if(b.status!==undefined) u.status=String(b.status).toUpperCase(); if(b.position!==undefined) u.position=String(b.position).slice(0,80); if(b.isTrainee!==undefined) u.isTrainee=!!b.isTrainee; if(b.employment_status!==undefined && ['active','suspended','on_leave','terminated','resigned','retired'].includes(b.employment_status)){ if(b.employment_status!==u.employment_status) u.employment_status_date=new Date().toISOString().slice(0,10); u.employment_status=b.employment_status; } if(b.employment_note!==undefined) u.employment_note=String(b.employment_note).slice(0,1000); if(b.station!==undefined) u.station=String(b.station).slice(0,80); await saveData(); res.json({ok:true,user:sanitizeUser(u)}); });
app.post('/api/admin/users/:id/avatar',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); const img=__imgUrl((req.body||{}).image||''); if(!img) return res.json({ok:false,msg:'Invalid image URL'}); u.avatar_url=img; u.avatarUrl=img; u.avatar=img; await saveData(); res.json({ok:true,avatar_url:img,user:sanitizeUser(u)}); });
app.post('/api/admin/users/:id/cover',auth,async(req,res)=>{ if(!hasPerm(req.user,'users.manage')) return res.json({ok:false,msg:'Admin only'}); const u=USERS.find(x=>String(x.id)===String(req.params.id)); if(!u) return res.json({ok:false,msg:'Not found'}); if(!isSuperAdmin(req.user) && !inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Not found'}); const img=__imgUrl((req.body||{}).image||''); if(!img) return res.json({ok:false,msg:'Invalid image URL'}); u.cover_url=img; u.coverUrl=img; u.cover=img; await saveData(); res.json({ok:true,cover_url:img,user:sanitizeUser(u)}); });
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

app.post('/api/change-password',auth,async(req,res)=>{ const u=USERS.find(x=>x.id===req.user.id); if(!u) return res.json({ok:false,msg:'Not found'}); const {currentPassword,newPassword}=req.body||{}; if(!checkPassword(u,currentPassword)) return res.json({ok:false,msg:'Current password wrong'}); if(!newPassword||String(newPassword).length<8) return res.json({ok:false,msg:'New password must be 8+ chars'}); u.password=hashPw(newPassword); u.must_change_password=false; auditLog(req.user, 'user.password_changed_self', u.username, { id: u.id }); await saveData(); res.json({ok:true,msg:'Password changed'}); });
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
app.put('/api/theme/agency-default', auth, requireAgencyAdmin, async (req,res)=>{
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

app.get('/api/employees',auth,canPerm('dispatch.manage'),(req,res)=>res.json({ok:true,employees:filterAgency(employees,agencyOf(req))}));
app.post('/api/employees',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b=req.body||{}; if(!b.name||!String(b.name).trim()) return res.json({ok:false,msg:'Name required'});
  const e={id:nextEmployeeId++,name:safeStr(b.name).slice(0,100),phone:safeStr(b.phone).slice(0,40),email:safeStr(b.email).slice(0,100),role:safeStr(b.role,'EMT'),station:safeStr(b.station).slice(0,60),hireDate:safeStr(b.hireDate).slice(0,20),status:safeStr(b.status,'Active'),notes:safeStr(b.notes).slice(0,500),certs:Array.isArray(b.certs)?b.certs.filter(c=>c&&c.type).map(c=>({type:safeStr(c.type).slice(0,60),expiry:safeStr(c.expiry).slice(0,20)})):[],agencyId:agencyOf(req)};
  employees.push(e); await saveData(); res.json({ok:true,msg:'Employee added',employee:e});
});
app.put('/api/employees/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const e=employees.find(x=>String(x.id)===String(req.params.id)); if(!e) return res.json({ok:false,msg:'Not found'});
 if(e && !inAgency(e,agencyOf(req))) return res.json({ok:false,msg:'Not found'});
  const b=req.body||{};
  ['name','phone','email','role','station','hireDate','status','notes'].forEach(k=>{ if(b[k]!==undefined) e[k]=safeStr(b[k]).slice(0,500); });
  if(Array.isArray(b.certs)) e.certs=b.certs.filter(c=>c&&c.type).map(c=>({type:safeStr(c.type).slice(0,60),expiry:safeStr(c.expiry).slice(0,20)}));
  await saveData(); res.json({ok:true,msg:'Saved',employee:e});
});
app.delete('/api/employees/:id',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const i=employees.findIndex(x=>String(x.id)===String(req.params.id)); if(i<0) return res.json({ok:false,msg:'Not found'});
 if(employees[i] && !inAgency(employees[i],agencyOf(req))) return res.json({ok:false,msg:'Not found'});
  employees.splice(i,1); await saveData(); res.json({ok:true,msg:'Deleted'});
});

function pgShiftToJson(r){
  if(!r) return null;
  return {id:r.id, agencyId:r.agency||'', agency:r.agency||'', unit:r.unit||'', time:r.time||'', type:r.type||'', date:r.date||'', crew:r.crew||'', userId:r.user_id, userName:r.user_name||'', userRole:r.user_role||'', home_base:r.home_base||'', avatar_color:r.avatar_color||'', crewRole:r.crew_role||'', isGuest:!!r.is_guest, guestName:r.guest_name||'', shiftGroup:r.shift_group||'', crewTeam:r.crew_team||'', location:r.location||'', room:r.room||'', status:r.status||'', instructor:r.instructor||'', attendees:r.attendees||'', priority:r.priority||'', assignedTo:r.assigned_to||'', assigned:r.assigned_to||'', notes:r.notes||'', description:r.description||'', createdAt:r.created_at};
}

function pgEventToJson(r){ if(!r) return null; return {id:r.id, agencyId:r.agency_id||r.agency||'', agency:r.agency_id||r.agency||'', title:r.title||'', date:r.date||'', time:r.time||'', type:r.type||'', notes:r.notes||'', source:r.source||'local', createdBy:r.created_by||'', updatedBy:r.updated_by||'', updatedAt:r.updated_at||''}; }
async function pgInsertEvent(o){ const r=await pgPool.query(`INSERT INTO events (agency,title,date,time,type,notes,source,created_by,agency_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [o.agencyId||'', o.title||'', o.date||'', o.time||'09:00', o.type||'GENERAL', o.notes||'', o.source||'local', o.createdBy||'', o.agencyId||'']); return pgEventToJson(r.rows[0]); }
async function pgGetEvents(aid){ try{ const r=await pgPool.query('SELECT * FROM events WHERE agency=$1 OR agency_id=$1 ORDER BY date, time',[String(aid)]); return r.rows.map(pgEventToJson); }catch(e){ return filterAgency(events, aid); } }
async function pgInsertShift(o){
  const r=await pgPool.query(`INSERT INTO shifts (agency,unit,time,type,date,crew,user_id,user_name,user_role,home_base,avatar_color,crew_role,is_guest,guest_name,shift_group,crew_team,location,room,status,instructor,attendees,priority,assigned_to,notes,description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING *`,
  [o.agencyId||o.agency||'', o.unit||'', o.time||'', o.type||'', o.date||'', o.crew||'', o.userId??null, o.userName||'', o.userRole||'', o.home_base||'', o.avatar_color||'', o.crewRole||'', !!o.isGuest, o.guestName||'', o.shiftGroup||'', o.crewTeam||'', o.location||'', o.room||'', o.status||'', o.instructor||'', o.attendees||'', o.priority||'', o.assignedTo||o.assigned||'', o.notes||'', o.description||'']);
  return pgShiftToJson(r.rows[0]);
}
/* ---- Live unit positions: memory only, reported by crews on shift, never saved ---- */
const LIVE_POS=new Map(); const LIVE_STALE_MS=5*60*1000;
function _nowLocal(){ const d=new Date(new Date().toLocaleString('en-US',{timeZone:APP_TZ})); return {day:Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000, min:d.getHours()*60+d.getMinutes()}; }
function shiftActiveNow(sh,n){ try{ const m=String(sh.time||'').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/); const dm=String(sh.date||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); if(!m||!dm) return false; const s=Number(m[1])*60+Number(m[2]), e=Number(m[3])*60+Number(m[4]); const start=Date.UTC(Number(dm[1]),Number(dm[2])-1,Number(dm[3]))/86400000*1440+s; const end=start+(e<=s?e+1440-s:e-s); n=n||_nowLocal(); const now=n.day*1440+n.min; return now>=start&&now<end; }catch(e){ return false; } }
function _dayStr(day){ return new Date(day*86400000).toISOString().slice(0,10); }
async function liveShifts(aid){ const n=_nowLocal(); const t=_dayStr(n.day), y=_dayStr(n.day-1); let rows=[]; try{ const r=await pgPool.query('SELECT * FROM shifts WHERE agency=$1 AND date IN ($2,$3)',[String(aid),t,y]); rows=r.rows.map(function(x){ const j=pgShiftToJson(x); if(j.userId==null&&x.user_id!=null) j.userId=x.user_id; return j; }); }catch(e){ rows=shifts.filter(x=>inAgency(x,aid)); } return rows.filter(x=>shiftActiveNow(x,n)); }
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

app.post('/api/shifts/batch',auth,canPerm('dispatch.manage'),async(req,res)=>{
  const b = req.body||{};
  const unit = safeStr(b.unit); const time = safeStr(b.time,'07:00 - 19:00'); const type = safeStr(b.type,'AMBULANCE');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date||'')) ? String(b.date) : new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ});
  const crew = Array.isArray(b.crew) ? b.crew : [];
  const _extra = {shiftGroup:safeStr(b.shiftGroup), crewTeam:safeStr(b.crewTeam)||safeStr(b.team)||safeStr(b.crewName), location:safeStr(b.location), room:safeStr(b.room), status:safeStr(b.status), instructor:safeStr(b.instructor), attendees:safeStr(b.attendees), priority:safeStr(b.priority), assignedTo:safeStr(b.assignedTo)||safeStr(b.assigned), assigned:safeStr(b.assignedTo)||safeStr(b.assigned), notes:safeStr(b.notes)||safeStr(b.description), description:safeStr(b.notes)||safeStr(b.description)};
  if(!unit) return res.json({ok:false,msg:'Unit required'});
  if(b.open===true && !crew.length){
    try{
      const _o = await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:'',userId:null,userName:'',userRole:'',home_base:'',avatar_color:'#64748b',crewRole:'',isGuest:false,guestName:''},_extra));
      try{ const _ed=!!b.edit; createNotification(_ed?'shift_changed':'shift_posted',(_ed?'Shift Updated: ':'New Shift: ')+unit+' - '+date, 'OPEN - needs crew - '+time+' ('+type+')', {target:'admins', relatedId:_o.id, agencyId:_o.agencyId||agencyOf(req)}); }catch(e){}
      return res.json({ok:true,msg:'Open shift added'});
    }catch(e){ console.error('open shift error:', e.message); return res.json({ok:false,msg:'Could not save shift: '+e.message}); }
  }
  if(!crew.length) return res.json({ok:false,msg:'Pick a crew member'});
  const min = type==='WHEELCHAIR' ? 1 : 2;
  const systemCount = crew.filter(c=>c && c.userId!==undefined && c.userId!==null && String(c.userId)!=='').length;
  if(systemCount < min) return res.json({ok:false,msg: type==='WHEELCHAIR' ? 'Wheelchair needs at least 1 system crew (guests do not count)' : 'Ambulance needs at least 2 system crew (guests do not count)'});
  const created = [];
try{
for(const c of crew){
    const role = safeStr(c.crewRole,'')||'';
    if(c.userId!==undefined && c.userId!==null && String(c.userId)!==''){
      const u = USERS.find(x=>String(x.id)===String(c.userId));
      if(!u) return res.json({ok:false,msg:'Pick a crew member'});
      if(u.status==='inactive') return res.json({ok:false,msg:'That user is inactive'});
      if(!inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'});
      const _dn = ((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username;
      created.push(await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:safeStr(_dn),userId:u.id,userName:u.username,userRole:u.role,home_base:u.home_base||'',avatar_color:u.avatar_color||'#0084FF',crewRole:role,isGuest:false,guestName:''},_extra)));
    } else if(c.crewName && String(c.crewName).trim()){
      const nm = String(c.crewName).trim().slice(0,80);
      created.push(await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit,time,type,date,crew:nm,userId:null,userName:nm,userRole:'guest',home_base:'',avatar_color:'#64748b',crewRole:role,isGuest:true,guestName:nm},_extra)));
    } else return res.json({ok:false,msg:'Pick a crew member or enter a guest name'});
  }
}catch(e){ console.error('batch shift error:', e.message); return res.json({ok:false,msg:'Could not save shift: '+e.message}); }
try{ const _ed=!!(req.body||{}).edit; createNotification(_ed?'shift_changed':'shift_posted',(_ed?'Shift Updated: ':'New Shift: ')+unit+' - '+date, created.map(s=>s.crew).join(', ')+' - '+time+' ('+type+')', {target:'admins', relatedId:created[0].id, agencyId:created[0].agencyId||agencyOf(req)}); }catch(e){}
  res.json({ok:true,msg:'Shift added'});
});
app.post('/api/shifts',auth,canPerm('dispatch.manage'),async(req,res)=>{ const {unit,crew,time,type,userId,crewName,crewRole,isGuest}=req.body||{}; const _date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date||'')) ? String(req.body.date) : new Date().toLocaleDateString('en-CA',{timeZone:APP_TZ}); if(!unit) return res.json({ok:false,msg:'Unit required'}); const role=safeStr(crewRole,'')||''; let s; const _ex={shiftGroup:safeStr(req.body.shiftGroup),crewTeam:safeStr(req.body.crewTeam)||safeStr(req.body.team),location:safeStr(req.body.location),room:safeStr(req.body.room),status:safeStr(req.body.status),instructor:safeStr(req.body.instructor),attendees:safeStr(req.body.attendees),priority:safeStr(req.body.priority),assignedTo:safeStr(req.body.assignedTo)||safeStr(req.body.assigned),assigned:safeStr(req.body.assignedTo)||safeStr(req.body.assigned),notes:safeStr(req.body.notes)||safeStr(req.body.description),description:safeStr(req.body.notes)||safeStr(req.body.description)}; if(userId!==undefined && userId!==null && String(userId)!==''){ const u=USERS.find(x=>String(x.id)===String(userId)); if(!u) return res.json({ok:false,msg:'Pick a crew member'}); if(u.status==='inactive') return res.json({ok:false,msg:'That user is inactive'}); if(!inAgency(u,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'}); const _dn=((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; s=await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit:safeStr(unit),crew:safeStr(_dn),userId:u.id,userName:u.username,userRole:u.role,home_base:u.home_base||'',avatar_color:u.avatar_color||'#0084FF',time:safeStr(time,'07:00 - 19:00'),date:_date,type:safeStr(type,'AMBULANCE'),crewRole:role,isGuest:false,guestName:''},_ex)); } else if(crewName && String(crewName).trim()){ const nm=String(crewName).trim().slice(0,80); s=await pgInsertShift(Object.assign({agencyId:agencyOf(req),unit:safeStr(unit),crew:nm,userId:null,userName:nm,userRole:'guest',home_base:'',avatar_color:'#64748b',time:safeStr(time,'07:00 - 19:00'),date:_date,type:safeStr(type,'AMBULANCE'),crewRole:role,isGuest:true,guestName:nm},_ex)); } else return res.json({ok:false,msg:'Pick a crew member or enter a guest name'}); try{ createNotification('shift_posted','New Shift: '+s.unit, (s.crew||'Crew')+' - '+s.time+' ('+s.type+')', {target:'admins', relatedId:s.id, agencyId:s.agencyId||agencyOf(req)}); }catch(e){} res.json({ok:true,msg:'Shift added'}); });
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
      if(!inAgency(u2,agencyOf(req))) return res.json({ok:false,msg:'Crew member is in another agency'}); if(u2.status==='inactive') return res.json({ok:false,msg:'That user is inactive'});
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
    if(!(req.body||{}).silent) Object.keys(groups).forEach(k=>{ const g=groups[k], f=g[0]; const crew=g.map(x=>x.crew||'').filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ');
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
app.get('/api/auto-sync', auth,canPerm('dispatch.manage'),async(req,res)=>{ const w=await syncRoads(); const we=await syncWeather(); res.json({ok:true,roads:w,weather:we,calendar:{ok:true,msg:'External calendar sync removed - using local + ICS export only'},serverTime:agencyTime()}); });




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
app.post('/api/features', auth, requireAgencyAdmin, async(req,res)=>{
  const d = req.body && req.body.disabled;
  if(!Array.isArray(d)) return res.json({ok:false, msg:'disabled must be an array'});
  DISABLED_FEATURES_BY_AGENCY[agencyOf(req)] = [...new Set(d.filter(x=>VALID_FEATURES.includes(x)))]; if(agencyOf(req)===DEFAULT_AGENCY_ID) DISABLED_FEATURES=DISABLED_FEATURES_BY_AGENCY[DEFAULT_AGENCY_ID];
  await saveDisabledFeatures();
  try{ auditLog(req.user,'features.updated', req.user.username, {disabled:DISABLED_FEATURES_BY_AGENCY[agencyOf(req)]||[]}); }catch(e){}
  res.json({ok:true, disabled:DISABLED_FEATURES_BY_AGENCY[agencyOf(req)]||[]});
});
app.get('/api/coverage-config',auth,(req,res)=>res.json({ok:true,config:getCoverageFor(agencyOf(req)),lastCoverageCheck}));
app.post('/api/coverage-config',auth,requireAgencyAdmin,async(req,res)=>{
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
app.get('/api/coverage-check',auth,async(req,res)=>res.json(await checkCoverage(agencyOf(req))));
app.get('/api/weather-alerts',auth,(req,res)=>{ const _a=weatherAlertsByAgency[agencyOf(req)]||[]; res.json({ok:true,alerts:_a,lastNwsSync,count:_a.length}); });

app.post('/api/refresh-nws',auth,canPerm('dispatch.manage'),async(req,res)=>{ const r=await syncNwsAlerts(); res.json(r); });
app.get('/api/notifications',auth,(req,res)=>{ try{ const list=visibleNotificationsFor(req.user); res.json({ok:true,notifications:list.slice(0,100), unread:list.filter(n=>!n.read).length}); }catch(e){ res.json({ok:false,notifications:[],unread:0}); } });
app.post('/api/notifications/read',auth,async(req,res)=>{ try{ const {id}=req.body||{}; if(!notificationRead[req.user.id]) notificationRead[req.user.id]={}; if(id) notificationRead[req.user.id][id]=true; await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });

app.delete('/api/notifications/:id',auth,async(req,res)=>{ try{ const id=parseInt(req.params.id); if(!notificationDeleted[req.user.id]) notificationDeleted[req.user.id]={}; notificationDeleted[req.user.id][id]=true; await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.post('/api/notifications/clear',auth,async(req,res)=>{ try{ if(!notificationDeleted[req.user.id]) notificationDeleted[req.user.id]={}; visibleNotificationsFor(req.user).forEach(n=>notificationDeleted[req.user.id][n.id]=true); await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.post('/api/notifications/read-all',auth,async(req,res)=>{ try{ if(!notificationRead[req.user.id]) notificationRead[req.user.id]={}; visibleNotificationsFor(req.user).forEach(n=>notificationRead[req.user.id][n.id]=true); await saveData(); res.json({ok:true}); }catch(e){ res.json({ok:false}); } });
app.post('/api/notifications/test-email',auth,async(req,res)=>{ try{ if(!isRealEmail(req.user.email)) return res.json({ok:false,reason:'no-email-on-user'}); const info=await getMailer().sendMail({from:SMTP_CONFIG.from,to:req.user.email,subject:'SMTP2GO Test - EMSBoard',text:'If you got this, SMTP2GO is working.',html:'<p>If you got this, SMTP2GO is working.</p>'}); res.json({ok:true,messageId:info.messageId,to:req.user.email,smtpConfigured:true}); }catch(e){ res.json({ok:false,reason:'send-error:'+e.message,to:req.user.email||''}); } });
app.get('/api/notifications/prefs',auth,(req,res)=>res.json({ok:true,prefs:getUserNotifPrefs(req.user.id),email:(isRealEmail(req.user.email)?req.user.email:''),smtpConfigured:!!(SMTP_CONFIG.host&&SMTP_CONFIG.user),types:NOTIF_TYPES}));
app.post('/api/notifications/prefs',auth,async(req,res)=>{ try{ const p=req.body||{}; const cur=getUserNotifPrefs(req.user.id); NOTIF_TYPES.forEach(t=>{ if(typeof p[t]==='boolean') cur[t]=p[t]; }); if(typeof p.emailEnabled==='boolean') cur.emailEnabled=p.emailEnabled; if(p.emailTypes && typeof p.emailTypes==='object'){ if(!cur.emailTypes) cur.emailTypes={}; NOTIF_TYPES.forEach(t=>{ if(typeof p.emailTypes[t]==='boolean') cur.emailTypes[t]=p.emailTypes[t]; }); } { const u=USERS.find(x=>x.id===req.user.id); if(!u || !u.email){ cur.emailEnabled=false; if(cur.emailTypes) NOTIF_TYPES.forEach(t=>cur.emailTypes[t]=false); } } await saveData(); res.json({ok:true,prefs:cur}); }catch(e){ res.json({ok:false,msg:'prefs save failed'}); } });
app.get('/',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.get('/mobile',(req,res)=>res.sendFile(path.join(__dirname,'public','mobile.html')));
app.get('/tv',(req,res)=>res.sendFile(path.join(__dirname,'public','tv.html')));

app.get('/api/fto/trainees',auth,(req,res)=>{ if(!['admin','agency_admin','supervisor','fto'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'FTO, Supervisor or Site Admin only'}); const list=USERS.filter(u=>u.isTrainee===true&&(isSuperAdmin(req.user)||inAgency(u,agencyOf(req)))).map(u=>({id:u.id,name:((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username,username:u.username,role:u.role})).sort((a,b)=>a.name.localeCompare(b.name)); res.json({ok:true,trainees:list}); });
app.get('/api/fto',auth,(req,res)=>{ const all=filterAgency(ftoRecords,agencyOf(req)); if(['admin','agency_admin','supervisor','fto'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:true,fto:all}); const norm=x=>String(x||'').toLowerCase().replace(/[^a-z ]/g,' ').split(/\s+/).filter(Boolean).sort().join(' '); const mine=new Set([norm((req.user.firstName||'')+' '+(req.user.lastName||'')),norm(req.user.username),norm(req.user.name)].filter(Boolean)); res.json({ok:true,fto:all.filter(r=>String(r.traineeId||'')===String(req.user.id)||(!r.traineeId&&mine.has(norm(r.trainee))))}); });
app.post('/api/fto',auth,async(req,res)=>{ if(!['admin','agency_admin','supervisor','fto'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'FTO, Supervisor or Site Admin only'});
  const b=req.body||{};
  const rec={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), type:String(b.type||'emt').slice(0,20), trainee:String(b.trainee||b.traineeName||'').trim().slice(0,100), fto:String(b.fto||b.ftoName||'').trim().slice(0,100), date:String(b.date||'').slice(0,20), data:b.data||{}, notes:String(b.notes||'').slice(0,5000), updatedBy:req.user?req.user.username:'', updatedAt:new Date().toISOString(), agencyId:agencyOf(req)};
  if(b.traineeId){ const tu=USERS.find(u=>String(u.id)===String(b.traineeId)); if(!tu||(!isSuperAdmin(req.user)&&!inAgency(tu,agencyOf(req)))) return res.json({ok:false,msg:'Trainee not in your agency'}); rec.traineeId=tu.id; rec.trainee=((tu.firstName||'')+' '+(tu.lastName||'')).trim()||tu.username; } if(!rec.trainee) return res.json({ok:false,msg:'Trainee name required'});
  // Upsert: same trainee + type + date = update, else new
  const idx=ftoRecords.findIndex(r=>inAgency(r,agencyOf(req)) && r.trainee.toLowerCase()===rec.trainee.toLowerCase() && r.type===rec.type && r.date===rec.date);
  if(idx>=0){ ftoRecords[idx]={...ftoRecords[idx],...rec,id:ftoRecords[idx].id}; } else { ftoRecords.push(rec); }
  await saveData();
  res.json({ok:true,msg:'FTO saved to server',id:rec.id});
});
app.get('/api/fto-supervisor',auth,(req,res)=>{ if(!['admin','agency_admin','supervisor'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Supervisor or Site Admin only'}); return res.json({ok:true,trainees:filterAgency(ftoSupervisor,agencyOf(req)),notes:(typeof ftoSupervisorNotesByAgency!=='undefined' && ftoSupervisorNotesByAgency[agencyOf(req)])||ftoSupervisorNotes,deleted:ftoSupervisorDeleted}); });
app.post('/api/fto-supervisor',auth,async(req,res)=>{ if(!['admin','agency_admin','supervisor'].includes(String(req.user.role||'').toLowerCase())) return res.json({ok:false,msg:'Supervisor or Site Admin only'});
  const b=req.body||{};
  const list = Array.isArray(b.trainees) ? b.trainees : Array.isArray(b) ? b : null;
  if(!list && typeof b.notes!=='string') return res.json({ok:false,msg:'trainees array or notes required'});
  if(typeof b.notes==='string'){ if(typeof ftoSupervisorNotesByAgency==='undefined') global.ftoSupervisorNotesByAgency={}; ftoSupervisorNotesByAgency[agencyOf(req)] = b.notes.slice(0,20000); ftoSupervisorNotes = ftoSupervisorNotesByAgency[agencyOf(req)]; }
  if(Array.isArray(b.deleted)) ftoSupervisorDeleted = b.deleted.map(x=>String(x).trim().toLowerCase()).filter(Boolean).slice(0,200);
  if(list){
    const _others=(ftoSupervisor||[]).filter(x=>!inAgency(x,agencyOf(req))); ftoSupervisor = _others.concat(list.slice(0,200).map(x=>{
      const d = String(x.date||x.startDate||'').slice(0,20);
      return {
        name:String(x.name||x.trainee||'').trim().slice(0,100),
        date:d, startDate:d,
        phase:parseInt(x.phase)||1,
        progress:Math.max(0,Math.min(100,Number(x.progress||x.pct||0)||0)),
        notes:String(x.notes||'').slice(0,5000),
        fto:String(x.fto||'').slice(0,100),
        agencyId:agencyOf(req),
        updatedAt:new Date().toISOString()
      };
    }).filter(x=>x.name));
  }
  await saveData();
  res.json({ok:true,msg:'Supervisor saved to server',count:ftoSupervisor.length});
});
app.get('/fto',(req,res)=>res.sendFile(path.join(__dirname,'public','fto.html')));
app.get('/fto-paramedic',(req,res)=>res.sendFile(path.join(__dirname,'public','fto-paramedic.html')));
app.get('/fto-supervisor',(req,res)=>res.sendFile(path.join(__dirname,'public','fto-supervisor.html')));


app.post('/api/unit-status',auth,canPerm('dispatch.manage'),async(req,res)=>{ const {unit,status,note}=req.body||{}; if(!unit) return res.json({ok:false,msg:'Unit required'}); const valid=['AVAILABLE','ENROUTE','AT_SCENE','TRANSPORT','AT_FACILITY','LUNCH','OUT_OF_SERVICE','OFF_DUTY']; const st=valid.includes(status)?status:'AVAILABLE'; if(st==='OUT_OF_SERVICE'){ const _n=String(note||'').trim(); const _old=(unitStatuses[String(unit).trim().slice(0,80)]||{}).note||''; if(!_n && !_old) return res.json({ok:false,msg:'Out of Service requires a note'}); } if(unitStatuses[String(unit).trim().slice(0,80)] && !inAgency(unitStatuses[String(unit).trim().slice(0,80)],agencyOf(req))) return res.json({ok:false,msg:'Unit is in another agency'}); unitStatuses[String(unit).trim().slice(0,80)]={status:st,note:String(note||'').trim().slice(0,200),updatedBy:req.user.username,updatedAt:new Date().toISOString(),agencyId:agencyOf(req)}; await saveData(); res.json({ok:true,msg:'Unit status updated'}); });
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

// ---- PRIVATE MESSAGING (revamped) ----
// Delete semantics: delete-for-me hides for that user only (deletedFor[]);
// delete-for-everyone (sender only) tombstones text for both.
// A message is purged once both parties have deleted it for themselves.
function pruneMessages(){ const before=MESSAGES.length; MESSAGES=MESSAGES.filter(m=>{ const cfg=messageConfigByAgency[m.agencyId||DEFAULT_AGENCY_ID]||MESSAGE_CONFIG; if(!cfg.retentionDays||cfg.retentionDays<=0) return true; return new Date(m.createdAt).getTime()>=Date.now()-cfg.retentionDays*24*60*60*1000; }); return before-MESSAGES.length; }
function broadcastToUser(username, obj){ try{ const ws=global.__wsClients && global.__wsClients.get(username); if(ws && ws.readyState===1) ws.send(JSON.stringify(obj)); }catch(e){} }
function msgVisibleTo(m,me){ return !(Array.isArray(m.deletedFor)&&m.deletedFor.includes(me)); }
function msgPublic(m){ return {id:m.id,from:m.from,to:m.to,text:m.deleted?'':m.text,createdAt:m.createdAt,read:!!m.read,deleted:!!m.deleted,replyTo:m.replyTo||null,forwarded:!!m.forwarded,reactions:m.reactions||{}}; }
function userCard(u){ const name=((u.firstName||'')+' '+(u.lastName||'')).trim()||u.username; return {id:u.id,user:u.username,name,avatar_url:u.avatar_url||'',role:u.role||'',position:u.position||'',online:!!(global.__wsClients&&global.__wsClients.has(u.username))}; }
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
  broadcastToUser(to,{type:'message',message:msgPublic(msg)});
  broadcastToUser(me,{type:'message-sent',message:msgPublic(msg)});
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
  broadcastToUser(m.from,out); broadcastToUser(m.to,out);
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
  broadcastToUser(me,{type:'conv-deleted',withUser:other});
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
    broadcastToUser(m.from,out); broadcastToUser(m.to,out);
    return res.json({ok:true,id,scope});
  }
  m.deletedFor=Array.isArray(m.deletedFor)?m.deletedFor:[];
  if(!m.deletedFor.includes(me)) m.deletedFor.push(me);
  if(m.deletedFor.includes(m.from)&&m.deletedFor.includes(m.to)) MESSAGES.splice(idx,1);
  await saveData();
  broadcastToUser(me,{type:'msg-deleted',id,scope:'me',from:m.from,to:m.to});
  res.json({ok:true,id,scope:'me'});
});
app.get('/api/messages-config',auth,requireAgencyAdmin,(req,res)=>res.json({ok:true,config:messageConfigByAgency[agencyOf(req)]||MESSAGE_CONFIG}));
app.post('/api/messages-config',auth,requireAgencyAdmin,async(req,res)=>{
  const d=parseInt(req.body.retentionDays);
  if(isNaN(d)||d<0) return res.json({ok:false,msg:'Retention must be 0 (forever) or days'});
  messageConfigByAgency[agencyOf(req)]={retentionDays:d}; if(agencyOf(req)===DEFAULT_AGENCY_ID) MESSAGE_CONFIG={retentionDays:d}; const pruned=pruneMessages(); await saveData();
  res.json({ok:true,config:messageConfigByAgency[agencyOf(req)]||MESSAGE_CONFIG,pruned});
});
setInterval(()=>{ try{ const p=pruneMessages(); if(p>0) saveData().catch(()=>{}); }catch(e){} }, 60*60*1000);

const __server=http.createServer(app);
const __wss=new WebSocket.Server({server:__server, path:'/ws'});
global.__wsClients=new Map();
__wss.on('connection',(ws,req)=>{ try{ const u=new URL(req.url,'http://x'); const tok=u.searchParams.get('ticket')||''; const _tkt=__wsTickets.get(tok); __wsTickets.delete(tok); if(!_tkt||_tkt.exp<Date.now()) throw new Error('bad ticket'); const user={id:_tkt.id}; const _fu=USERS.find(x=>x.id===user.id); if(!_fu||String(_fu.status||'active').toLowerCase()==='inactive') throw new Error('inactive'); ws.__user=_fu.username; global.__wsClients.set(_fu.username,ws); ws.send(JSON.stringify({type:'connected',user:_fu.username})); ws.on('close',()=>{ if(global.__wsClients.get(_fu.username)===ws) global.__wsClients.delete(_fu.username); }); ws.on('message',(raw)=>{ try{ const d=JSON.parse(raw); if(d.type==='ping') ws.send(JSON.stringify({type:'pong'})); }catch(e){} }); }catch(e){ ws.close(4401,'bad token'); } });
__server.listen(PORT, ()=>{
  // HOLIDAY THEMES - public read, admin write
app.get('/api/holiday-themes', optionalAuth, (req,res)=>{ const aid=(req.user&&req.user.agencyId)||req.query.agency||req.headers['x-agency']||DEFAULT_AGENCY_ID; res.json({ok:true,agencyId:aid,holidayThemes:getHolidayThemesFor(aid)}); });
app.post('/api/holiday-themes', auth, requireAgencyAdmin, async(req,res)=>{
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
function optionalAuth(req,res,next){ try{ var h=req.headers.authorization||''; var t=h.startsWith('Bearer ')?h.slice(7):null; if(!t) return next(); var d=jwt.verify(t,JWT_SECRET); var fresh=null; try{ fresh=USERS.find(function(u){return u.id===d.id;}); }catch(e){} req.user=fresh?sanitizeUser(fresh):d; }catch(e){} return next(); }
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
app.put('/api/agencies/:id',auth,requirePerm('users.manage'),async(req,res)=>{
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
    admin={id:nextUserId++,username:String(b.adminUsername).trim(),firstName:String(b.adminFirstName||'').trim(),lastName:String(b.adminLastName||'').trim(),password:hashPw(String(b.adminPassword||'ChangeMe123!')),role:'admin',email:agency.billingEmail,phone:'',permissions:[],avatar_color:'#0084FF',home_base:agency.city||'',shift:'',position:'Admin',status:'active',agencyId:slug,must_change_password:true};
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
app.post('/api/agencies/:id/logo', auth, requirePerm('users.manage'), agencyLogoUpload.single('logo'), async (req, res) => {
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
app.delete('/api/agencies/:id/logo', auth, requirePerm('users.manage'), async (req, res) => {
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
app.post('/api/agency/logo', express.json({limit:'10mb'}), auth, requirePerm('users.manage'), (req,res)=>{ try{ /* legacy logo locked */ const agency=(isSuperAdmin(req.user)?(req.body.agency||agencyOf(req)):agencyOf(req)).toString().replace(/[^a-zA-Z0-9-_]/g,'');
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
