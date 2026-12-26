#!/usr/bin/env node
const fs=require('fs'),crypto=require('crypto'),readline=require('readline');
const {Pool}=require('pg');
const bcrypt=require('bcryptjs');
const rl=readline.createInterface({input:process.stdin,output:process.stdout});
let muted=false;
rl._writeToOutput=function(s){
  if(muted && s.indexOf('\n')<0 && s.indexOf('\r')<0) return;
  rl.output.write(s);
};
function ask(q,def,secret){
  return new Promise(function(res){
    rl.question(q+(def?' ['+def+']':'')+': ',function(a){
      muted=false; res(a.trim()||def||'');
    });
    muted=!!secret;
  });
}
function die(m){ console.error('\nERROR: '+m); process.exit(1); }
async function main(){
  console.log('\nEMSBoard setup\n');
  console.log('You need an empty Postgres database and a user for it.');
  const url=await ask('Database URL','postgres://emsboard_user:PASSWORD@127.0.0.1:5432/emsboard');
  const pool=new Pool({connectionString:url});
  try{ await pool.query('SELECT 1'); }catch(e){ die('cannot connect: '+e.message); }
  const t=await pool.query("SELECT count(*) c FROM information_schema.tables WHERE table_schema='public'");
  if(+t.rows[0].c>0) die('that database already has tables. Use an empty one.');
  const port=await ask('Port','3000');
  const name=await ask('Agency name','My Agency');
  let id=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'main';
  id=await ask('Agency id (letters, numbers, dashes)',id);
  if(!/^[a-z0-9_-]{1,40}$/.test(id)) die('bad agency id');
  const city=await ask('City (used for weather)','');
  const state=await ask('State (2 letters)','');
  const tz=await ask('Time zone','America/Chicago');
  const user=await ask('Admin username','admin');
  const email=await ask('Admin email (optional)','');
  const p1=await ask('Admin password (8+ chars)','',true);
  const p2=await ask('Repeat password','',true);
  if(p1.length<8) die('password too short');
  if(p1!==p2) die('passwords do not match');
  let sql=fs.readFileSync(__dirname+'/schema.sql','utf8');
  sql=sql.split('__AGENCY_ID__').join(id);
  sql=sql.split('\n').filter(function(l){return l.charAt(0)!=='\\';}).join('\n');
  console.log('\nCreating tables...');
  try{ await pool.query(sql); }catch(e){ die('schema failed: '+e.message); }
  const ag={id:id,slug:id,name:name,city:city,state:state,timezone:tz,plan:'pro',status:'active',userLimit:150};
  await pool.query("INSERT INTO public.agencies(id,data,slug,name,city,state,plan,status,user_limit,timezone) VALUES($1,$2,$3,$4,$5,$6,'pro','active',150,$7)",[id,JSON.stringify(ag),id,name,city,state,tz]);
  const hash=bcrypt.hashSync(p1,10);
  await pool.query("INSERT INTO public.users(id,username,agency_id,role,status,email,password,first_name,must_change_password) VALUES(1,$1,$2,'admin','active',$3,$4,'Admin',false)",[user,id,email,hash]);
  const secret=crypto.randomBytes(32).toString('hex');
  const cfg={name:'emsboard',script:'server.js',env:{
    DATABASE_URL:url,JWT_SECRET:secret,PORT:port,
    DEFAULT_AGENCY_ID:id,DEFAULT_AGENCY_NAME:name,APP_TZ:tz}};
  fs.writeFileSync(__dirname+'/ecosystem.config.js','module.exports={apps:['+JSON.stringify(cfg,null,2)+']};\n',{mode:0o600});
  console.log('\nDone. Wrote ecosystem.config.js (keep it private).');
  if(!fs.existsSync(__dirname+'/web/dist/index.html')) console.log('Build the web app first:  npm run build');
  console.log('Start with:  pm2 start ecosystem.config.js');
  console.log('Then open http://YOUR-SERVER:'+port+' and log in as '+user+'.');
  await pool.end(); rl.close();
}
main().catch(function(e){ die(e.message); });
