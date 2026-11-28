(function(){
var $=function(i){return document.getElementById(i)};
var store={};try{store=window.localStorage}catch(e){}
function load(k,d){try{var v=store.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){try{store.setItem(k,JSON.stringify(v))}catch(e){}}
var COLORS=['#e4572e','#2e86ab','#6a4c93','#2a9d8f','#c77d0a'];
var ERR={bad_phone:'Проверьте номер телефона',wait:'Подождите 30 секунд перед новым кодом',bad_code:'Неверный или просроченный код',name_required:'Это новый аккаунт — введите имя',sms_failed:'Не удалось отправить SMS',not_found:'Этот номер ещё не зарегистрирован в Molnia. Отправьте другу ссылку на приложение.',self:'Это ваш номер'};
var token=load('molnia.token',null),me=null,contacts={},groups={},people={},msgs=[],notes=load('molnia.notes',[]),cleared=load('molnia.cleared',0),unread={},current=null,replyTo=null,es=null,phone='';
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function time(ts){return new Date(ts).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}
function initials(n){return (n||'?').trim().charAt(0).toUpperCase()}
function colorOf(id){return COLORS[parseInt(id.slice(-2),16)%COLORS.length]}
function dayLabel(ts){var d=new Date(ts);return d.toDateString()===new Date().toDateString()?'Сегодня':d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}
function api(p,o){o=o||{};var h={'Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;
 return fetch(p,{method:o.method||(o.body?'POST':'GET'),headers:h,body:o.body?JSON.stringify(o.body):undefined}).then(function(r){
  return r.json().catch(function(){return{}}).then(function(j){if(r.status===401&&token)logout();if(!r.ok)throw j;return j})})}
function logout(){save('molnia.token',null);location.reload()}
function thread(id){return id==='notes'?notes:groups[id]?msgs.filter(function(m){return m.group&&m.to===id}):msgs.filter(function(m){return !m.group&&(m.from===id||m.to===id)})}
function lastTs(id){var t=thread(id);return t.length?t[t.length-1].ts:0}
function chatList(){
 var l=Object.keys(contacts).map(function(id){var c=contacts[id];return{id:id,name:c.name,sub:'ID '+c.uid,color:colorOf(id),avatar:c.avatar}});
 Object.keys(groups).forEach(function(id){var g=groups[id];l.push({id:id,name:g.name,sub:g.members.length+' участн.',color:colorOf(id),avatar:g.avatar,isGroup:true})});
 l.sort(function(a,b){return lastTs(b.id)-lastTs(a.id)});
 return [{id:'notes',name:'Избранное',sub:'видно только вам',color:'#2a9d8f'}].concat(l)}
function paintAva(n,c){n.style.background=c.avatar?'url('+c.avatar+') center/cover':c.color;n.textContent=c.avatar?'':(c.id==='notes'?'★':initials(c.name))}
function renderList(){
 var box=$('list');box.textContent='';var q=($('search').value||'').toLowerCase();
 chatList().filter(function(c){return !q||c.name.toLowerCase().indexOf(q)>-1}).forEach(function(c){
  var t=thread(c.id),last=t[t.length-1];
  var b=el('button','chat');b.setAttribute('aria-current',current===c.id);
  var a=el('div','ava');paintAva(a,c);
  var m=el('div','meta'),r=el('div','t');r.appendChild(el('b',null,c.name));if(last)r.appendChild(el('span',null,time(last.ts)));m.appendChild(r);
  var row=el('div','t');row.appendChild(el('p',null,last?((last.from===me.id?'Вы: ':'')+lab(last)):'Нет сообщений'));
  if(unread[c.id])row.appendChild(el('span','badge',unread[c.id]));
  m.appendChild(row);b.appendChild(a);b.appendChild(m);b.onclick=function(){open(c.id)};box.appendChild(b)});renderFound(box)}
function setReply(r){replyTo=r;$('replyBar').classList.toggle('hide',!r);if(r){$('rbWho').textContent=r.from;$('rbText').textContent=r.text;$('text').focus()}}
function nameOf(id){return id===me.id?me.name:(contacts[id]||people[id]||{name:'?'}).name}
function bubble(msg,last){
 var mine=msg.from===me.id,d=el('div','m'+(mine?' me':'')+(last?' last':''));
 if(msg.group&&!mine){var w=el('div','who',nameOf(msg.from));w.style.color=colorOf(msg.from);d.appendChild(w)}
 if(msg.circle)d.classList.add('mc');if(msg.media&&msg.media.kind!=='voice')d.classList.add('mm');
 if(msg.reply){var q=el('div','q');q.appendChild(el('b',null,msg.reply.from));q.appendChild(el('div',null,msg.reply.text));d.appendChild(q)}
 if(msg.circle){var c=el('div','circle'),v=document.createElement('video');v.src=msg.circle.url+'#t=0.1';v.preload='metadata';v.setAttribute('playsinline','');v.loop=false;
  c.onclick=function(ev){ev.stopPropagation();if(v.paused)v.play();else v.pause()};c.appendChild(v);c.appendChild(el('span','cdur',Math.floor(msg.circle.dur/60)+':'+('0'+msg.circle.dur%60).slice(-2)));d.appendChild(c)}else if(msg.media)d.appendChild(mediaNode(msg));else d.appendChild(el('div',null,msg.text));
 var tm=el('div','tm',time(msg.ts)+(mine?' ':''));if(mine)tm.appendChild(el('span','tick','✓'));d.appendChild(tm);
 d.title='Нажмите, чтобы ответить';d.onclick=function(){setReply({from:nameOf(msg.from),text:msg.text||lab(msg)})};return d}
function renderMsgs(){
 var box=$('msgs');box.textContent='';var list=thread(current);
 if(!list.length){box.appendChild(el('div','empty','Здесь пока тихо. Напишите первое сообщение.'));return}
 var ld='';list.forEach(function(m,i){var dk=new Date(m.ts).toDateString();
  if(dk!==ld){ld=dk;box.appendChild(el('div','day',dayLabel(m.ts)))}
  var nx=list[i+1];box.appendChild(bubble(m,!nx||nx.from!==m.from||new Date(nx.ts).toDateString()!==dk))});
 box.scrollTop=box.scrollHeight}
function open(id){
 current=id;unread[id]=0;setReply(null);
 var c=chatList().filter(function(x){return x.id===id})[0];
 $('hName').textContent=c.name;$('hSub').textContent=sub(c);paintAva($('hAva'),c);$('callA').parentNode.classList.toggle('hide',id==='notes'||!!groups[id]);
 $('app').dataset.view='chat';renderList();renderMsgs();
 if(window.matchMedia('(min-width:721px)').matches)$('text').focus()}
function addMsg(m){
 if(msgs.some(function(x){return x.id===m.id}))return;msgs.push(m);if(m.from!==me.id)notify(m);
 var o=m.group?m.to:(m.from===me.id?m.to:m.from);
 if(o===current)renderMsgs();else if(m.from!==me.id)unread[o]=(unread[o]||0)+1;
 renderList()}
$('form').onsubmit=function(e){
 e.preventDefault();var v=$('text').value.trim();if(!v||!current)return;$('text').value='';upd();var r=replyTo;setReply(null);
 if(current==='notes'){notes.push({id:'n'+Date.now(),from:me.id,text:v,ts:Date.now(),reply:r||undefined});save('molnia.notes',notes.slice(-200));renderMsgs();renderList();return}
 api('/api/send',{body:{to:current,text:v,reply:r}}).then(addMsg).catch(function(){alert('Не удалось отправить. Проверьте соединение.');$('text').value=v})};
$('back').onclick=function(){$('app').dataset.view='list';current=null;renderList()};
$('search').oninput=function(){renderList();clearTimeout(st);var q=this.value.trim();if(q.length<2&&!/^\d+$/.test(q)){found=[];renderList();return}
 st=setTimeout(function(){api('/api/search?q='+encodeURIComponent(q)).then(function(r){found=r.filter(function(u){return !contacts[u.id]});renderList()}).catch(function(){})},250)};$('rbX').onclick=function(){setReply(null)};
function paintMe(){[$('brandPic'),$('setPic')].forEach(function(n){n.style.backgroundImage=me.avatar?'url('+me.avatar+')':'';n.textContent=me.avatar?'':initials(me.name)});$('meName').textContent=me.name;$('setId').textContent=me.uid;$('setName').value=me.name}
function setTab(t){var s=t==='settings';$('tabs').dataset.t=t;$('list').classList.toggle('hide',s);$('searchBox').classList.toggle('hide',s);$('settings').classList.toggle('hide',!s);
 $('tabChats').setAttribute('aria-selected',String(!s));$('tabSet').setAttribute('aria-selected',String(s))}
$('tabChats').onclick=function(){setTab('chats')};$('tabSet').onclick=function(){setTab('settings')};$('brandPic').onclick=function(){setTab('settings')};
$('avPick').onclick=function(){$('avFile').click()};
$('avFile').onchange=function(){
 var f=this.files&&this.files[0];this.value='';if(!f||f.type.indexOf('image/')!==0)return;
 var rd=new FileReader();rd.onload=function(){var im=new Image();im.onload=function(){
  var s=96,c=document.createElement('canvas');c.width=c.height=s;var side=Math.min(im.width,im.height);
  c.getContext('2d').drawImage(im,(im.width-side)/2,(im.height-side)/2,side,side,0,0,s,s);
  api('/api/me',{method:'PUT',body:{avatar:c.toDataURL('image/jpeg',0.8)}}).then(function(u){me=u;paintMe()})};im.src=rd.result};rd.readAsDataURL(f)};
$('avDel').onclick=function(){api('/api/me',{method:'PUT',body:{avatar:null}}).then(function(u){me=u;paintMe()})};
$('setName').onchange=function(){var n=this.value.trim();if(!n){this.value=me.name;return}api('/api/me',{method:'PUT',body:{name:n}}).then(function(u){me=u;paintMe()})};
$('clearAll').onclick=function(){if(!window.confirm('Скрыть всю историю сообщений на этом устройстве?'))return;
 cleared=Date.now();save('molnia.cleared',cleared);msgs=[];notes=[];save('molnia.notes',notes);unread={};renderList();if(current)renderMsgs()};
$('logout').onclick=function(){if(window.confirm('Выйти из аккаунта?'))logout()};
function applyTheme(t){var r=document.documentElement;if(t==='auto')r.removeAttribute('data-theme');else r.setAttribute('data-theme',t);
 Array.prototype.forEach.call(document.querySelectorAll('.seg button'),function(b){b.setAttribute('aria-pressed',String(b.dataset.theme===t))})}
Array.prototype.forEach.call(document.querySelectorAll('.seg button'),function(b){b.onclick=function(){save('molnia.theme',b.dataset.theme);applyTheme(b.dataset.theme)}});
applyTheme(load('molnia.theme','auto'));
$('addF').onclick=function(){$('search').focus();return;
 var p=window.prompt('Номер телефона друга (с кодом страны):','+7');if(!p)return;
 api('/api/contact',{body:{phone:p}}).then(function(c){contacts[c.id]=c;renderList();open(c.id)}).catch(function(e){alert(ERR[e.error]||'Ошибка')})};
function loadState(){return api('/api/state').then(function(s){
 me=s.me;contacts={};s.contacts.forEach(function(c){contacts[c.id]=c});groups={};(s.groups||[]).forEach(function(g){groups[g.id]=g});people={};(s.people||[]).forEach(function(u){people[u.id]=u});
 msgs=s.messages.filter(function(m){return m.ts>cleared});paintMe();renderList();if(current)renderMsgs()})}
function connect(){
 if(es)es.close();es=new EventSource('/api/events?token='+encodeURIComponent(token));var first=true;
 es.addEventListener('msg',function(e){var d=JSON.parse(e.data);d.users.forEach(function(u){if(u.id!==me.id){if(d.msg.group)people[u.id]=u;else contacts[u.id]=u}});addMsg(d.msg)});
 es.addEventListener('user',function(e){var u=JSON.parse(e.data);contacts[u.id]=u;renderList();if(current===u.id){$('hName').textContent=u.name;paintAva($('hAva'),{name:u.name,avatar:u.avatar,color:colorOf(u.id)});renderMsgs()}});
 es.addEventListener('signal',onSignal);es.addEventListener('group',function(e){var d=JSON.parse(e.data);if(d.left){delete groups[d.group.id];if(current===d.group.id){current=null;$('app').dataset.view='list'}renderList();return}addGroup(d)});
 es.onopen=function(){if(!first)loadState();first=false}}
function start(){
 $('login').classList.add('hide');
 loadState().then(function(){connect();if(window.matchMedia('(min-width:721px)').matches)open('notes')}).catch(function(){})}
var mode='login';
ERR.bad_login='Неверный ID или пароль';ERR.bad_pass='Пароль — минимум 6 символов';ERR.bad_name='Введите имя или ник';ERR.too_many='Слишком много попыток, подождите 10 минут';
function setMode(m){mode=m;$('regRow').classList.toggle('hide',m!=='reg');$('idRow').classList.toggle('hide',m==='reg');
 $('loginBtn').textContent=m==='reg'?'Создать аккаунт':'Войти';$('modeBtn').textContent=m==='reg'?'Уже есть аккаунт? Войти':'Нет аккаунта? Создать';
 $('loginHint').textContent=m==='reg'?'Придумайте имя и пароль — ID вам выдадут сами.':'Войдите по ID и паролю.';$('loginMsg').textContent='';$('passIn').autocomplete=m==='reg'?'new-password':'current-password'}
$('modeBtn').onclick=function(e){e.preventDefault();setMode(mode==='reg'?'login':'reg')};
function lerr(e){$('loginMsg').textContent=ERR[e&&e.error]||'Нет связи с сервером'}
$('loginForm').onsubmit=function(e){e.preventDefault();$('loginMsg').textContent='';var pw=$('passIn').value;
 (mode==='reg'?api('/api/register',{body:{name:$('nameIn').value,password:pw}}):api('/api/login',{body:{uid:$('idIn').value,password:pw}}))
 .then(function(r){token=r.token;save('molnia.token',token);save('molnia.has',true);if(mode==='reg')alert('Ваш ID: '+r.user.uid+'\nЗапишите его — он нужен для входа.');start()}).catch(lerr)};
setMode(load('molnia.has',false)?'login':'reg');
var found=[],st=null;
function renderFound(box){if(!found.length)return;box.appendChild(el('p','hint','Найдено в Molnia'));
 found.forEach(function(u){var b=el('button','chat'),a=el('div','ava');paintAva(a,{name:u.name,avatar:u.avatar,color:colorOf(u.id)});
  var m=el('div','meta'),r=el('div','t'),p=el('div','t');r.appendChild(el('b',null,u.name));p.appendChild(el('p',null,'ID '+u.uid));m.appendChild(r);m.appendChild(p);b.appendChild(a);b.appendChild(m);
  b.onclick=function(){api('/api/contact',{body:{uid:u.uid}}).then(function(c){contacts[c.id]=c;$('search').value='';found=[];renderList();open(c.id)}).catch(function(e){alert(ERR[e.error]||'Ошибка')})};box.appendChild(b)})}
$('search').dataset.ru='Поиск по имени или ID';
$('copyId').onclick=function(){try{navigator.clipboard.writeText(me.uid)}catch(e){}this.textContent='Скопировано';var b=this;setTimeout(function(){b.textContent='Копировать'},1500)};

var CFG={iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:['turn:openrelay.metered.ca:80','turn:openrelay.metered.ca:443','turn:openrelay.metered.ca:443?transport=tcp'],username:'openrelayproject',credential:'openrelayproject'}]},pc=null,ls=null,peer=null,ck='audio',inc=null,cand=[],tmr=null,live=false,busy=false;
var sq=Promise.resolve(),early={};window.__pc=function(){return pc};
function sig(t,d,to){var p=to||peer;sq=sq.then(function(){return api('/api/signal',{body:{to:p,type:t,data:d}})}).catch(function(){});return sq}
function cui(on,st){$('call').classList.toggle('show',on);if(st!=null)$('cStat').textContent=st}
function cpaint(u){paintAva($('cAva'),{name:u.name,avatar:u.avatar,color:colorOf(u.id)});$('cName').textContent=u.name}
function media(k){if(!navigator.mediaDevices)return Promise.reject();return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:k==='video'?{facingMode:'user'}:false})}
function setLocal(s){ls=s;meter(s);$('lv').srcObject=s;$('cCam').classList.toggle('hide',ck!=='video');$('cMic').classList.remove('off');$('cCam').classList.remove('off')}
function flush(){cand.splice(0).forEach(function(c){pc.addIceCandidate(c).catch(function(){})})}
function mkpc(){pc=new RTCPeerConnection(CFG);
 pc.onicecandidate=function(e){if(e.candidate)sig('ice',e.candidate)};
 pc.ontrack=function(e){var st=e.streams[0];$('rv').srcObject=st;$('rv').muted=true;$('ra').srcObject=st;var p=$('ra').play();
  if(p&&p.catch)p.catch(function(){$('cWarn').textContent='Нажмите на экран, чтобы включить звук';$('call').addEventListener('click',function f(){$('ra').play();$('cWarn').textContent='';$('call').removeEventListener('click',f)})})};
 pc.onconnectionstatechange=function(){if(pc&&pc.connectionState==='connected'){$('cWarn').textContent='';go()}else if(pc&&pc.connectionState==='disconnected')$('cWarn').textContent='Связь нестабильна…';else if(pc&&pc.connectionState==='failed')stop('Не удалось соединиться',true)};
 ls.getTracks().forEach(function(t){pc.addTrack(t,ls)})}
function go(){if(live)return;live=true;$('call').classList.add('live');var t0=Date.now();
 tmr=setInterval(function(){var s=Math.floor((Date.now()-t0)/1000);$('cStat').textContent=('0'+Math.floor(s/60)).slice(-2)+':'+('0'+s%60).slice(-2)},500);$('cStat').textContent='00:00'}
function stop(msg,send){if(send&&peer)sig('end',{});clearInterval(tmr);live=false;busy=false;stopMeter();$('cWarn').textContent='';
 if(pc){pc.close();pc=null}if(ls){ls.getTracks().forEach(function(t){t.stop()});ls=null}
 $('rv').srcObject=null;$('lv').srcObject=null;inc=null;cand=[];peer=null;$('call').classList.remove('live');
 if(msg){$('cStat').textContent=msg;setTimeout(function(){if(!busy)cui(false)},1300)}else cui(false)}
function startCall(k){
 if(!current||current==='notes'||busy)return;busy=true;peer=current;ck=k;$('call').classList.toggle('vid',k==='video');
 cpaint(contacts[peer]);$('cAcc').classList.add('hide');cui(true,'Вызов…');
 if(window.DEMO_CALLS){media(k).then(setLocal).catch(function(){});setTimeout(function(){if(busy)go()},2200);return}
 media(k).then(function(s){setLocal(s);mkpc();return pc.createOffer()}).then(function(o){return pc.setLocalDescription(o)})
 .then(function(){return sig('offer',{sdp:pc.localDescription,kind:k})}).catch(function(){alert('Нет доступа к микрофону или камере');stop(null,false)})}
function onSignal(e){var d=JSON.parse(e.data),f=d.from,t=d.type;
 if(t==='offer'){if(busy){sig('end',{},f.id);return}
  busy=true;peer=f.id;ck=d.data.kind;inc=d.data;cand=early[f.id]||[];delete early[f.id];contacts[f.id]=contacts[f.id]||f;$('call').classList.toggle('vid',ck==='video');
  cpaint(f);$('cAcc').classList.remove('hide');$('cCam').classList.add('hide');cui(true,ck==='video'?'Входящий видеозвонок':'Входящий звонок');return}
 if(t==='ice'&&f.id!==peer){(early[f.id]=early[f.id]||[]).push(d.data);return}
 if(f.id!==peer)return;
 if(t==='answer'&&pc)pc.setRemoteDescription(d.data.sdp).then(flush).catch(function(){});
 else if(t==='ice'){if(pc&&pc.remoteDescription)pc.addIceCandidate(d.data).catch(function(){});else cand.push(d.data)}
 else if(t==='end')stop(live?'Звонок завершён':'Звонок отклонён',false)}
$('cAcc').onclick=function(){if(!inc)return;var o=inc;$('cAcc').classList.add('hide');$('cStat').textContent='Соединение…';
 media(ck).then(function(s){setLocal(s);mkpc();return pc.setRemoteDescription(o.sdp)}).then(function(){flush();return pc.createAnswer()})
 .then(function(a){return pc.setLocalDescription(a)}).then(function(){inc=null;return sig('answer',{sdp:pc.localDescription})})
 .catch(function(){alert('Нет доступа к микрофону или камере');stop(null,true)})};
$('cEnd').onclick=function(){stop(live?'Звонок завершён':'Отменено',true)};
function tgl(btn,kindTrack){return function(){if(!ls)return;var t=ls[kindTrack]()[0];if(t){t.enabled=!t.enabled;btn.classList.toggle('off',!t.enabled)}}}
$('cMic').onclick=tgl($('cMic'),'getAudioTracks');$('cCam').onclick=tgl($('cCam'),'getVideoTracks');
$('callA').onclick=function(){startCall('audio')};$('callV').onclick=function(){startCall('video')};
var S=load('molnia.s',{notif:false,sound:true,vib:true,prev:true,hidePhone:false,ticks:true,anim:true,fs:'m',accent:'yellow',lang:'ru'});
var ACC={yellow:['#ffd21f','#14202b'],blue:['#3390ec','#ffffff'],green:['#34c759','#0b2a14'],pink:['#ff5fa2','#3a0720'],violet:['#8b6cf0','#ffffff']};
var EN={tab_chats:'Chats',tab_set:'Settings',set_title:'Settings',g_profile:'Profile',your_name:'Your name',pick:'Choose photo',delph:'Remove photo',g_look:'Appearance and themes',theme:'Theme',auto:'Auto',light:'Light',dark:'Dark',accent:'Accent color',text_size:'Text size',small:'Small',medium:'Medium',large:'Large',anim:'Animations',g_notif:'Notifications and sounds',n_notif:'Notifications',n_sound:'Message sound',n_vib:'Vibration',n_prev:'Show text in notifications',g_priv:'Privacy',p_phone:'Hide phone number in chats',p_ticks:'Show delivery ticks',g_lang:'Language',g_data:'Data and account',clear:'Clear message history',logout:'Sign out',search:'Search by name or ID',msg:'Message',newmsg:'New message',denied:'Notifications are blocked in the browser settings.'};
function T(k){return S.lang==='en'&&EN[k]?EN[k]:(RU[k]||k)}
var RU={newmsg:'Новое сообщение',denied:'Уведомления заблокированы в настройках браузера.'};
function applyLang(){Array.prototype.forEach.call(document.querySelectorAll('[data-i]'),function(e){if(!e.dataset.ru)e.dataset.ru=e.textContent;e.textContent=S.lang==='en'?(EN[e.dataset.i]||e.dataset.ru):e.dataset.ru});
 Array.prototype.forEach.call(document.querySelectorAll('[data-ip]'),function(e){if(!e.dataset.ru)e.dataset.ru=e.placeholder;e.placeholder=S.lang==='en'?(EN[e.dataset.ip]||e.dataset.ru):e.dataset.ru});document.documentElement.lang=S.lang}
function applyS(){var r=document.documentElement,a=ACC[S.accent]||ACC.yellow;
 r.style.setProperty('--acc',a[0]);r.style.setProperty('--out',a[0]);r.style.setProperty('--b1',a[0]);r.style.setProperty('--acc-ink',a[1]);setIcon(a);
 r.style.setProperty('--fs',{s:'14px',m:'16px',l:'18px'}[S.fs]||'16px');r.dataset.anim=S.anim?'on':'off';r.dataset.ticks=S.ticks?'on':'off';
 if(current&&me)$('hSub').textContent=sub(chatList().filter(function(x){return x.id===current})[0]);applyLang()}
function sub(c){return S.hidePhone&&c.id!=='notes'?'':c.sub}
function beep(){try{var C=window.AudioContext||window.webkitAudioContext,c=new C(),o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);o.frequency.value=880;
 g.gain.setValueAtTime(.001,c.currentTime);g.gain.exponentialRampToValueAtTime(.2,c.currentTime+.02);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+.35);o.start();o.stop(c.currentTime+.36)}catch(e){}}
function notify(m){if(S.sound)beep();if(S.vib&&navigator.vibrate)navigator.vibrate(60);
 if(S.notif&&document.hidden&&window.Notification&&Notification.permission==='granted'){var u=contacts[m.from];try{new Notification(u?u.name:'Molnia',{body:S.prev?lab(m):T('newmsg'),icon:'icon-192.png'})}catch(e){}}}
Array.prototype.forEach.call(document.querySelectorAll('[data-sk]'),function(g){var k=g.dataset.sk;
 function mark(){Array.prototype.forEach.call(g.children,function(b){b.setAttribute('aria-pressed',String(b.dataset.v===String(S[k])))})}
 mark();Array.prototype.forEach.call(g.children,function(b){b.onclick=function(){S[k]=b.dataset.v;save('molnia.s',S);applyS();mark()}})});
Array.prototype.forEach.call(document.querySelectorAll('input[data-k]'),function(i){var k=i.dataset.k;i.checked=!!S[k];
 i.onchange=function(){S[k]=i.checked;save('molnia.s',S);
  if(k==='notif'&&i.checked&&window.Notification&&Notification.permission!=='granted')Notification.requestPermission().then(function(p){if(p!=='granted'){i.checked=false;S.notif=false;save('molnia.s',S);alert(T('denied'))}});
  applyS()}});
applyS();
function addGroup(d){groups[d.group.id]=d.group;if(current===d.group.id){var gc=chatList().filter(function(x){return x.id===current})[0];if(gc){$('hName').textContent=gc.name;$('hSub').textContent=gc.sub;paintAva($('hAva'),gc)}}(d.users||[]).forEach(function(u){if(u&&u.id!==me.id)people[u.id]=u});renderList()}
function modal(title,node,ok,cb){var m=el('div','modal'),box=el('div','mbox');box.appendChild(el('h3',null,title));box.appendChild(node);
 var r=el('div','mrow'),c=el('button','btn','Отмена'),o=el('button','btn mok',ok);c.type=o.type='button';c.onclick=function(){m.remove()};o.onclick=function(){cb(m)};
 r.appendChild(c);r.appendChild(o);box.appendChild(r);m.appendChild(box);document.body.appendChild(m)}
$('newGroup').onclick=function(){var w=el('div','mlist'),nm=el('input'),ids=Object.keys(contacts);nm.placeholder='Название группы';nm.maxLength=40;w.appendChild(nm);
 if(!ids.length)w.appendChild(el('p','hint','Сначала добавьте друзей через поиск'));
 ids.forEach(function(id){var l=el('label','row'),cb=document.createElement('input');cb.type='checkbox';cb.value=id;l.appendChild(el('span',null,contacts[id].name));l.appendChild(cb);w.appendChild(l)});
 modal('Новая группа',w,'Создать',function(m){var sel=[].map.call(w.querySelectorAll('input[type=checkbox]:checked'),function(i){return i.value});
  api('/api/group',{body:{name:nm.value,members:sel}}).then(function(d){addGroup(d);m.remove();open(d.group.id)}).catch(function(){alert('Введите название и выберите участников')})})};
var rc=null,rch=[],rtm=null,rt0=0,rcan=false;
function rmime(){var l=['video/mp4','video/webm;codecs=vp8,opus','video/webm'];for(var i=0;i<l.length;i++)if(window.MediaRecorder&&MediaRecorder.isTypeSupported(l[i]))return l[i];return''}
function rend(send){if(!rc)return;rcan=!send;if(rc.state!=='inactive')rc.stop()}
$('circBtn').onclick=function(){if(!current||current==='notes'||rc||busy)return;var to=current,mt=rmime();
 if(!navigator.mediaDevices||!window.MediaRecorder){alert('Запись видео не поддерживается в этом браузере');return}
 navigator.mediaDevices.getUserMedia({audio:true,video:{facingMode:'user',width:360,height:360}}).then(function(s){
  $('rvid').srcObject=s;rch=[];rcan=false;rc=new MediaRecorder(s,{mimeType:mt||undefined,videoBitsPerSecond:350000,audioBitsPerSecond:48000});
  rc.ondataavailable=function(e){if(e.data&&e.data.size)rch.push(e.data)};
  rc.onstop=function(){clearInterval(rtm);s.getTracks().forEach(function(t){t.stop()});$('rec').classList.remove('show');
   var dur=Math.round((Date.now()-rt0)/1000),bl=new Blob(rch,{type:(mt||'video/webm').split(';')[0]});rc=null;
   if(rcan||dur<1)return;if(bl.size>6e6){alert('Видео слишком большое');return}
   var fr=new FileReader();fr.onload=function(){api('/api/send',{body:{to:to,circle:{mime:bl.type,data:fr.result.split(',')[1],dur:dur}}}).then(addMsg).catch(function(){alert('Не удалось отправить видео')})};fr.readAsDataURL(bl)};
  rc.start(500);rt0=Date.now();$('rt').textContent='0:00';$('rec').classList.add('show');
  rtm=setInterval(function(){var d=Math.floor((Date.now()-rt0)/1000);$('rt').textContent=Math.floor(d/60)+':'+('0'+d%60).slice(-2);if(d>=60)rend(true)},250)
 }).catch(function(){alert('Нет доступа к камере или микрофону')})};
$('rCancel').onclick=function(){rend(false)};$('rSend').onclick=function(){rend(true)};
function setIcon(a){try{var c=document.createElement('canvas');c.width=c.height=180;var x=c.getContext('2d');x.fillStyle=a[0];x.beginPath();if(x.roundRect)x.roundRect(0,0,180,180,40);else x.rect(0,0,180,180);x.fill();
 x.fillStyle=a[1];x.beginPath();x.moveTo(104,28);x.lineTo(56,102);x.lineTo(88,102);x.lineTo(76,152);x.lineTo(124,78);x.lineTo(92,78);x.closePath();x.fill();var u=c.toDataURL('image/png');
 ['icon','apple-touch-icon'].forEach(function(rel){var l=document.querySelector('link[rel="'+rel+'"]');if(!l){l=document.createElement('link');l.rel=rel;document.head.appendChild(l)}l.href=u});
 var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=a[0]}catch(e){}}
function fmt(s){s=Math.round(s||0);return Math.floor(s/60)+':'+('0'+s%60).slice(-2)}
function lab(m){return m.circle?'Видеосообщение':m.media?({voice:'Голосовое сообщение',video:'Видео',image:'Фото'}[m.media.kind]||'Файл'):m.text}
function toast(t){var e=el('div','toast',t);document.body.appendChild(e);setTimeout(function(){e.remove()},2600)}
function upd(){$('form').dataset.empty=$('text').value.trim()?'0':'1'}
$('text').addEventListener('input',upd);upd();
function upload(blob,mime){return fetch('/api/upload',{method:'POST',headers:{'Content-Type':mime,Authorization:'Bearer '+token},body:blob}).then(function(r){return r.json().then(function(j){if(!r.ok)throw j;return j})})}
function sendMedia(to,kind,blob,mime,dur,name){toast('Отправка…');
 return upload(blob,mime).then(function(u){return api('/api/send',{body:{to:to,media:{kind:kind,url:u.url,mime:u.mime,size:u.size,dur:dur,name:name}}})}).then(addMsg)
 .catch(function(e){toast(e&&e.error==='too_big'?'Файл больше 30 МБ':'Не удалось отправить')})}
var vr=null,vch=[],vtm=null,vt0=0,vcan=false,curAu=null,curB=null,PL='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',PA='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
function amime(){var l=['audio/mp4','audio/webm;codecs=opus','audio/webm'];for(var i=0;i<l.length;i++)if(window.MediaRecorder&&MediaRecorder.isTypeSupported(l[i]))return l[i];return''}
function vend(send){if(!vr)return;vcan=!send;if(vr.state!=='inactive')vr.stop()}
$('micBtn').onclick=function(){if(!current||vr||rc||busy)return;var to=current,mt=amime();
 if(!navigator.mediaDevices||!window.MediaRecorder){toast('Запись звука не поддерживается');return}
 navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}).then(function(s){vch=[];vcan=false;vr=new MediaRecorder(s,mt?{mimeType:mt}:{});
  vr.ondataavailable=function(e){if(e.data&&e.data.size)vch.push(e.data)};
  vr.onstop=function(){clearInterval(vtm);s.getTracks().forEach(function(t){t.stop()});$('vrec').classList.remove('show');
   var d=Math.round((Date.now()-vt0)/1000),m=(mt||'audio/webm').split(';')[0];vr=null;if(vcan||d<1)return;sendMedia(to,'voice',new Blob(vch,{type:m}),m,d)};
  vr.start(500);vt0=Date.now();$('vt').textContent='0:00';$('vrec').classList.add('show');
  vtm=setInterval(function(){var d=Math.floor((Date.now()-vt0)/1000);$('vt').textContent=fmt(d);if(d>=600)vend(true)},250)}).catch(function(){toast('Нет доступа к микрофону')})};
$('vCancel').onclick=function(){vend(false)};$('vSend').onclick=function(){vend(true)};
$('attBtn').onclick=function(){if(current&&current!=='notes')$('attFile').click()};
$('attFile').onchange=function(){var f=this.files&&this.files[0];this.value='';if(!f||!current)return;
 var k=f.type.indexOf('image/')===0?'image':f.type.indexOf('video/')===0?'video':null;
 if(!k){toast('Можно отправлять фото и видео');return}if(f.size>30e6){toast('Файл больше 30 МБ');return}sendMedia(current,k,f,f.type,0,f.name)};
function mediaNode(msg){var m=msg.media;
 if(m.kind==='image'){var i=document.createElement('img');i.src=m.url;i.onclick=function(e){e.stopPropagation()};return i}
 if(m.kind==='video'){var v=document.createElement('video');v.src=m.url+'#t=0.1';v.controls=true;v.preload='metadata';v.setAttribute('playsinline','');v.onclick=function(e){e.stopPropagation()};return v}
 var w=el('div','voice'),au=new Audio(m.url),b=el('button','vplay'),bars=el('div','vbars'),du=el('span','vdur',fmt(m.dur)),n=28,seed=parseInt(msg.id.slice(0,6),16)||7;b.type='button';b.innerHTML=PL;
 for(var k=0;k<n;k++){seed=(seed*9301+49297)%233280;var bi=document.createElement('i');bi.style.setProperty('--h',(6+Math.floor(seed/233280*22))+'px');bars.appendChild(bi)}
 function paint(){var p=m.dur?Math.min(1,au.currentTime/m.dur):0;[].forEach.call(bars.children,function(x,i){x.classList.toggle('on',i/n<p)})}
 au.ontimeupdate=function(){paint();du.textContent=fmt(au.currentTime)};au.onended=function(){b.innerHTML=PL;au.currentTime=0;paint();du.textContent=fmt(m.dur)};
 b.onclick=function(e){e.stopPropagation();if(au.paused){if(curAu&&curAu!==au){curAu.pause();curB.innerHTML=PL}curAu=au;curB=b;au.play();b.innerHTML=PA}else{au.pause();b.innerHTML=PL}};
 w.appendChild(b);w.appendChild(bars);w.appendChild(du);return w}
function squash(f,cb){var rd=new FileReader();rd.onload=function(){var im=new Image();im.onload=function(){var s=96,c=document.createElement('canvas');c.width=c.height=s;var side=Math.min(im.width,im.height);
 c.getContext('2d').drawImage(im,(im.width-side)/2,(im.height-side)/2,side,side,0,0,s,s);cb(c.toDataURL('image/jpeg',.8))};im.src=rd.result};rd.readAsDataURL(f)}
function ginfo(){var g=groups[current];if(!g)return;var own=g.owner===me.id,w=el('div','gi'),pic=el('div','ava gav'),nm=el('input'),av=g.avatar,pf=document.createElement('input'),sel={add:[],remove:[]};
 function pnt(){paintAva(pic,{name:nm.value||g.name,avatar:av,color:colorOf(g.id)})}
 nm.value=g.name;nm.maxLength=40;nm.disabled=!own;pnt();nm.oninput=pnt;
 if(own){pic.onclick=function(){pf.click()};pf.type='file';pf.accept='image/*';pf.className='hide';pf.onchange=function(){var f=pf.files[0];if(f)squash(f,function(u){av=u;pnt()})}}
 w.appendChild(pic);w.appendChild(pf);w.appendChild(nm);w.appendChild(el('p','hint',g.members.length+' участн.'));
 g.members.forEach(function(id){var r=el('div','gm'),u=id===me.id?me:(contacts[id]||people[id]||{name:'?'});r.appendChild(el('span',null,u.name+(id===g.owner?' (админ)':'')+(id===me.id?' (вы)':'')));
  if(own&&id!==me.id){var x=el('button','btn','Удалить');x.type='button';x.onclick=function(){sel.remove.push(id);r.remove()};r.appendChild(x)}w.appendChild(r)});
 if(own){var cs=Object.keys(contacts).filter(function(id){return g.members.indexOf(id)<0});
  if(cs.length){w.appendChild(el('p','hint','Добавить участников'));cs.forEach(function(id){var l=el('label','gm'),cb=document.createElement('input');cb.type='checkbox';
   cb.onchange=function(){sel.add=sel.add.filter(function(x){return x!==id});if(cb.checked)sel.add.push(id)};l.appendChild(el('span',null,contacts[id].name));l.appendChild(cb);w.appendChild(l)})}}
 var lv=el('button','danger','Покинуть группу');lv.type='button';
 lv.onclick=function(){if(window.confirm('Покинуть группу?'))api('/api/group/leave',{body:{id:g.id}}).then(function(){var m=document.querySelector('.modal');if(m)m.remove()}).catch(function(){})};w.appendChild(lv);
 modal(own?'Настройки группы':'О группе',w,own?'Сохранить':'Закрыть',function(m){if(!own){m.remove();return}
  var b={id:g.id,name:nm.value,add:sel.add,remove:sel.remove};if(av!==g.avatar)b.avatar=av||null;
  api('/api/group',{method:'PUT',body:b}).then(function(d){addGroup(d);m.remove()}).catch(function(){toast('Не удалось сохранить')})})}
$('hName').onclick=ginfo;$('hAva').onclick=ginfo;
var mtr=null;
function stopMeter(){if(mtr){clearInterval(mtr.t);try{mtr.ac.close()}catch(e){}mtr=null}}
function meter(s){stopMeter();try{var C=window.AudioContext||window.webkitAudioContext,ac=new C(),an=ac.createAnalyser(),d=new Uint8Array(128),q=0;an.fftSize=256;ac.createMediaStreamSource(s).connect(an);if(ac.resume)ac.resume();
 var tk=s.getAudioTracks()[0];if(tk)tk.onmute=function(){$('cWarn').textContent='Микрофон отключён системой'};
 mtr={ac:ac,t:setInterval(function(){an.getByteTimeDomainData(d);var m=0;for(var i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]-128));
  $('cMic').style.boxShadow=live&&m>6?'0 0 0 '+Math.min(10,m/4)+'px rgba(255,255,255,.35)':'';
  if(live){q=m>6?0:q+1;if(q===40)$('cWarn').textContent='Вас не слышно — проверьте микрофон'}else q=0},150)}}catch(e){}}
if(token)start();
})();
