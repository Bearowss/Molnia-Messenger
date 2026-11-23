// Molnia Messenger — сервер без зависимостей (Node 18+). Запуск: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,DB=process.env.DATA_FILE||path.join(__dirname,'data.json'),PUB=path.join(__dirname,'public');
const SMS=process.env.TWILIO_SID&&process.env.TWILIO_TOKEN&&process.env.TWILIO_FROM;
let db={users:{},tokens:{},messages:[]};try{db=JSON.parse(fs.readFileSync(DB,'utf8'))}catch(e){}
let timer;const save=()=>{clearTimeout(timer);timer=setTimeout(()=>fs.writeFile(DB,JSON.stringify(db),()=>{}),300)};
const codes={},streams={};
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json'};
const pub=u=>u&&{id:u.id,phone:u.phone,name:u.name,avatar:u.avatar||null};
const norm=p=>{p=String(p||'').replace(/\D/g,'');if(p.length===11&&p[0]==='8')p='7'+p.slice(1);return p.length>=10&&p.length<=15?p:null};
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>3e5)req.destroy()});req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch(e){r({})}})});
const emit=(uid,ev,d)=>(streams[uid]||[]).forEach(r=>r.write('event: '+ev+'\ndata: '+JSON.stringify(d)+'\n\n'));
const link=(a,b)=>{a.contacts=a.contacts||[];if(!a.contacts.includes(b.id))a.contacts.push(b.id)};
async function sms(n,code){const s=process.env.TWILIO_SID,r=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+s+'/Messages.json',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(s+':'+process.env.TWILIO_TOKEN).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({To:'+'+n,From:process.env.TWILIO_FROM,Body:'Molnia: код '+code})});if(!r.ok)throw 0}
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x'),p=url.pathname;
 try{
 if(p.startsWith('/api/')){
  if(p==='/api/code'&&req.method==='POST'){
   const n=norm((await body(req)).phone);if(!n)return send(res,400,{error:'bad_phone'});
   const o=codes[n];if(o&&Date.now()-o.sent<30000)return send(res,429,{error:'wait'});
   const code=String(crypto.randomInt(100000,1000000));codes[n]={code,exp:Date.now()+6e5,tries:0,sent:Date.now()};
   if(SMS){try{await sms(n,code)}catch(e){return send(res,502,{error:'sms_failed'})}return send(res,200,{ok:true})}
   return send(res,200,{ok:true,demo:code});
  }
  if(p==='/api/verify'&&req.method==='POST'){
   const b=await body(req),n=norm(b.phone),o=codes[n];
   if(!o||o.exp<Date.now()||o.tries>=5)return send(res,400,{error:'bad_code'});
   if(String(b.code).trim()!==o.code){o.tries++;return send(res,400,{error:'bad_code'})}
   let u=Object.values(db.users).find(x=>x.phone===n);
   if(!u){const name=String(b.name||'').trim().slice(0,24);if(!name)return send(res,400,{error:'name_required'});
    const id=crypto.randomBytes(6).toString('hex');u=db.users[id]={id,phone:n,name,contacts:[]}}
   delete codes[n];const t=crypto.randomBytes(24).toString('hex');db.tokens[t]=u.id;save();
   return send(res,200,{token:t,user:pub(u)});
  }
  const tk=(req.headers.authorization||'').replace('Bearer ','')||url.searchParams.get('token');
  const me=db.users[db.tokens[tk]];if(!me)return send(res,401,{error:'auth'});
  if(p==='/api/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
   res.write('retry: 3000\n\n');(streams[me.id]=streams[me.id]||new Set()).add(res);
   const ping=setInterval(()=>res.write(': ping\n\n'),25000);
   req.on('close',()=>{clearInterval(ping);streams[me.id].delete(res)});return;
  }
  if(p==='/api/state')return send(res,200,{me:pub(me),contacts:(me.contacts||[]).map(i=>pub(db.users[i])).filter(Boolean),
   messages:db.messages.filter(m=>m.from===me.id||m.to===me.id).slice(-1000)});
  if(p==='/api/me'&&req.method==='PUT'){
   const b=await body(req);
   if(typeof b.name==='string'&&b.name.trim())me.name=b.name.trim().slice(0,24);
   if('avatar' in b){if(b.avatar===null)delete me.avatar;else if(typeof b.avatar==='string'&&b.avatar.startsWith('data:image/')&&b.avatar.length<80000)me.avatar=b.avatar}
   save();Object.values(db.users).forEach(u=>{if((u.contacts||[]).includes(me.id))emit(u.id,'user',pub(me))});
   return send(res,200,pub(me));
  }
  if(p==='/api/contact'&&req.method==='POST'){
   const n=norm((await body(req)).phone);if(!n)return send(res,400,{error:'bad_phone'});
   const u=Object.values(db.users).find(x=>x.phone===n);
   if(!u)return send(res,404,{error:'not_found'});if(u.id===me.id)return send(res,400,{error:'self'});
   link(me,u);save();return send(res,200,pub(u));
  }
  if(p==='/api/send'&&req.method==='POST'){
   const b=await body(req),to=db.users[b.to],text=String(b.text||'').trim().slice(0,2000);
   if(!to||to.id===me.id||!text)return send(res,400,{error:'bad'});
   const m={id:crypto.randomBytes(8).toString('hex'),from:me.id,to:to.id,text,ts:Date.now()};
   if(b.reply&&b.reply.text)m.reply={from:String(b.reply.from).slice(0,24),text:String(b.reply.text).slice(0,200)};
   db.messages.push(m);link(me,to);link(to,me);save();
   const ev={msg:m,users:[pub(me),pub(to)]};emit(to.id,'msg',ev);emit(me.id,'msg',ev);
   return send(res,200,m);
  }
  return send(res,404,{error:'nf'});
 }
 let f=path.normalize(path.join(PUB,p==='/'?'index.html':p));
 if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(f).pipe(res);
 }catch(e){try{send(res,500,{error:'server'})}catch(_){}}
}).listen(PORT,()=>console.log('Molnia Messenger: http://localhost:'+PORT+(SMS?' (SMS включены)':' (демо-режим: код показывается на экране)')));
