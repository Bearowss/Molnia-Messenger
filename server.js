// Molnia Messenger — сервер без зависимостей (Node 18+). Запуск: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,DB=path.join(__dirname,'data.json'),PUB=path.join(__dirname,'public'),MEDIA=path.join(__dirname,'media');try{fs.mkdirSync(MEDIA,{recursive:true})}catch(e){}
let db={users:{},tokens:{},messages:[]};try{db=JSON.parse(fs.readFileSync(DB,'utf8'))}catch(e){}
db.groups=db.groups||{};
let timer;const save=()=>{clearTimeout(timer);timer=setTimeout(()=>fs.writeFile(DB,JSON.stringify(db),()=>{}),300)};
const streams={},tries={};
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png','.webm':'video/webm','.mp4':'video/mp4','.mov':'video/quicktime','.m4a':'audio/mp4','.weba':'audio/webm','.mp3':'audio/mpeg','.ogg':'audio/ogg','.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.webmanifest':'application/manifest+json'};
const gpub=g=>({id:g.id,name:g.name,owner:g.owner,members:g.members,avatar:g.avatar||null});
const EXT={'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','audio/mp4':'m4a','audio/webm':'weba','audio/mpeg':'mp3','audio/ogg':'ogg','image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
const pub=u=>u&&{id:u.id,uid:u.uid,name:u.name,avatar:u.avatar||null};
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const body=(req,max=3e5)=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>max)req.destroy()});req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch(e){r({})}})});
const emit=(uid,ev,d)=>(streams[uid]||[]).forEach(r=>r.write('event: '+ev+'\ndata: '+JSON.stringify(d)+'\n\n'));
const link=(a,b)=>{a.contacts=a.contacts||[];if(!a.contacts.includes(b.id))a.contacts.push(b.id)};
const hash=(pw,salt)=>crypto.scryptSync(pw,salt,32).toString('hex');
const same=(u,pw)=>{try{return crypto.timingSafeEqual(Buffer.from(hash(pw,u.salt),'hex'),Buffer.from(u.hash,'hex'))}catch(e){return false}};
const byUid=uid=>Object.values(db.users).find(x=>x.uid===String(uid||'').trim());
const token=u=>{const t=crypto.randomBytes(24).toString('hex');db.tokens[t]=u.id;save();return t};
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x'),p=url.pathname,POST=req.method==='POST';
 try{
 if(p.startsWith('/api/')){
  if(p==='/api/register'&&POST){
   const b=await body(req),name=String(b.name||'').trim().slice(0,24),pw=String(b.password||'');
   if(!name)return send(res,400,{error:'bad_name'});if(pw.length<6||pw.length>100)return send(res,400,{error:'bad_pass'});
   let uid;do{uid=String(crypto.randomInt(10000000,100000000))}while(byUid(uid));
   const id=crypto.randomBytes(6).toString('hex'),salt=crypto.randomBytes(16).toString('hex');
   const u=db.users[id]={id,uid,name,salt,hash:hash(pw,salt),contacts:[]};
   return send(res,200,{token:token(u),user:pub(u)});
  }
  if(p==='/api/login'&&POST){
   const b=await body(req),k=String(b.uid||'').trim(),t=tries[k]||{n:0,t:0};
   if(Date.now()-t.t>6e5)t.n=0;if(t.n>=5)return send(res,429,{error:'too_many'});
   const u=byUid(k);if(!u||!same(u,String(b.password||''))){t.n++;t.t=Date.now();tries[k]=t;return send(res,400,{error:'bad_login'})}
   delete tries[k];return send(res,200,{token:token(u),user:pub(u)});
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
   messages:db.messages.filter(m=>m.from===me.id||m.to===me.id||(m.group&&db.groups[m.to]&&db.groups[m.to].members.includes(me.id))).slice(-1000),
   groups:Object.values(db.groups).filter(g=>g.members.includes(me.id)).map(gpub),
   people:[...new Set(Object.values(db.groups).filter(g=>g.members.includes(me.id)).flatMap(g=>g.members))].filter(i=>i!==me.id).map(i=>pub(db.users[i])).filter(Boolean)});
  if(p==='/api/search'){
   const q=String(url.searchParams.get('q')||'').trim().toLowerCase().slice(0,30);if(!q)return send(res,200,[]);
   return send(res,200,Object.values(db.users).filter(u=>u.id!==me.id&&(u.uid===q||u.name.toLowerCase().includes(q))).slice(0,20).map(pub));
  }
  if(p==='/api/me'&&req.method==='PUT'){
   const b=await body(req);
   if(typeof b.name==='string'&&b.name.trim())me.name=b.name.trim().slice(0,24);
   if('avatar' in b){if(b.avatar===null)delete me.avatar;else if(typeof b.avatar==='string'&&b.avatar.startsWith('data:image/')&&b.avatar.length<80000)me.avatar=b.avatar}
   save();Object.values(db.users).forEach(u=>{if((u.contacts||[]).includes(me.id))emit(u.id,'user',pub(me))});
   return send(res,200,pub(me));
  }
  if(p==='/api/contact'&&POST){
   const u=byUid((await body(req)).uid);
   if(!u)return send(res,404,{error:'not_found'});if(u.id===me.id)return send(res,400,{error:'self'});
   link(me,u);save();return send(res,200,pub(u));
  }
  if(p==='/api/signal'&&POST){
   const b=await body(req),to=db.users[b.to];if(!to||to.id===me.id)return send(res,400,{error:'bad'});
   emit(to.id,'signal',{from:pub(me),type:String(b.type).slice(0,12),data:b.data});return send(res,200,{ok:true});
  }
  if(p==='/api/upload'&&POST){
   const mime=String(req.headers['content-type']||'').split(';')[0].trim(),ext=EXT[mime];if(!ext)return send(res,415,{error:'bad_media'});
   const f=crypto.randomBytes(8).toString('hex')+'.'+ext,fp=path.join(MEDIA,f),ws=fs.createWriteStream(fp);let n=0,bad=false;
   req.on('data',c=>{n+=c.length;if(n>30e6&&!bad){bad=true;ws.destroy();fs.unlink(fp,()=>{});send(res,413,{error:'too_big'});req.destroy()}});
   req.pipe(ws);ws.on('finish',()=>{if(!bad)send(res,200,{url:'/media/'+f,mime,size:n})});return;
  }
  if(p==='/api/group'&&req.method==='PUT'){
   const b=await body(req),g=db.groups[b.id];if(!g||g.owner!==me.id)return send(res,403,{error:'forbidden'});
   if(typeof b.name==='string'&&b.name.trim())g.name=b.name.trim().slice(0,40);
   if('avatar' in b){if(b.avatar===null)delete g.avatar;else if(typeof b.avatar==='string'&&b.avatar.startsWith('data:image/')&&b.avatar.length<80000)g.avatar=b.avatar}
   const add=(Array.isArray(b.add)?b.add:[]).map(String).filter(i=>db.users[i]&&!g.members.includes(i)).slice(0,200);g.members.push(...add);
   const rem=(Array.isArray(b.remove)?b.remove:[]).map(String).filter(i=>i!==g.owner&&g.members.includes(i));g.members=g.members.filter(i=>!rem.includes(i));save();
   const d={group:gpub(g),users:g.members.map(i=>pub(db.users[i]))};g.members.forEach(i=>emit(i,'group',d));rem.forEach(i=>emit(i,'group',{group:gpub(g),left:true}));return send(res,200,d);
  }
  if(p==='/api/group/leave'&&POST){
   const b=await body(req),g=db.groups[b.id];if(!g||!g.members.includes(me.id))return send(res,400,{error:'bad'});
   g.members=g.members.filter(i=>i!==me.id);if(g.owner===me.id)g.owner=g.members[0];if(!g.members.length)delete db.groups[g.id];save();
   const d={group:gpub(g),users:g.members.map(i=>pub(db.users[i]))};g.members.forEach(i=>emit(i,'group',d));emit(me.id,'group',{group:gpub(g),left:true});return send(res,200,{ok:true});
  }
  if(p==='/api/group'&&POST){
   const b=await body(req),name=String(b.name||'').trim().slice(0,40),ms=[...new Set((Array.isArray(b.members)?b.members:[]).map(String))].filter(i=>db.users[i]&&i!==me.id).slice(0,200);
   if(!name||!ms.length)return send(res,400,{error:'bad_group'});
   const gid=crypto.randomBytes(6).toString('hex'),g=db.groups[gid]={id:gid,name,owner:me.id,members:[me.id,...ms]};save();
   const d={group:gpub(g),users:g.members.map(i=>pub(db.users[i]))};g.members.forEach(i=>emit(i,'group',d));return send(res,200,d);
  }
  if(p==='/api/send'&&POST){
   const b=await body(req,9e6),text=String(b.text||'').trim().slice(0,2000),g=db.groups[b.to],to=g?null:db.users[b.to];
   if((g&&!g.members.includes(me.id))||(!g&&(!to||to.id===me.id))||(!text&&!b.circle&&!b.media))return send(res,400,{error:'bad'});
   const m={id:crypto.randomBytes(8).toString('hex'),from:me.id,to:b.to,text,ts:Date.now()};if(g)m.group=1;
   const c=b.circle;
   if(c){if(!['video/mp4','video/webm'].includes(c.mime)||typeof c.data!=='string'||c.data.length>8e6)return send(res,400,{error:'bad_media'});
    const f=m.id+(c.mime==='video/mp4'?'.mp4':'.webm');fs.writeFileSync(path.join(MEDIA,f),Buffer.from(c.data,'base64'));
    m.circle={url:'/media/'+f,dur:Math.min(60,Math.max(1,+c.dur||1)),mime:c.mime}}
   else if(b.media){const u=String(b.media.url||'');if(!/^\/media\/[0-9a-f]{16}\.[a-z0-9]+$/.test(u)||!fs.existsSync(path.join(MEDIA,path.basename(u))))return send(res,400,{error:'bad_media'});
    m.media={kind:['voice','video','image'].includes(b.media.kind)?b.media.kind:'video',url:u,mime:String(b.media.mime||'').slice(0,40),dur:Math.min(3600,Math.max(0,+b.media.dur||0)),name:String(b.media.name||'').slice(0,60),size:+b.media.size||0}}
   if(b.reply&&b.reply.text)m.reply={from:String(b.reply.from).slice(0,24),text:String(b.reply.text).slice(0,200)};
   db.messages.push(m);if(!g){link(me,to);link(to,me)}save();
   const ev={msg:m,users:[pub(me),...(g?[]:[pub(to)])]};new Set(g?g.members:[me.id,to.id]).forEach(i=>emit(i,'msg',ev));
   return send(res,200,m);
  }
  return send(res,404,{error:'nf'});
 }
  if(p.startsWith('/media/')){
  const f=path.join(MEDIA,path.basename(p));if(!fs.existsSync(f)){res.writeHead(404);return res.end()}
  const st=fs.statSync(f),ct=MIME[path.extname(f)],r=/bytes=(\d*)-(\d*)/.exec(req.headers.range||'');
  if(r){const a=r[1]?+r[1]:0;let e=r[2]?+r[2]:st.size-1;if(e>=st.size)e=st.size-1;
   res.writeHead(206,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Range':'bytes '+a+'-'+e+'/'+st.size,'Content-Length':e-a+1});return fs.createReadStream(f,{start:a,end:e}).pipe(res)}
  res.writeHead(200,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Length':st.size});return fs.createReadStream(f).pipe(res);
 }
 let f=path.normalize(path.join(PUB,p==='/'?'index.html':p));
 if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(f).pipe(res);
 }catch(e){try{send(res,500,{error:'server'})}catch(_){}}
}).listen(PORT,()=>console.log('Molnia Messenger: http://localhost:'+PORT+' (вход по ID и паролю)'));
