(function(){
var $=function(i){return document.getElementById(i)};
var store={};try{store=window.localStorage}catch(e){}
function load(k,d){try{var v=store.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){try{store.setItem(k,JSON.stringify(v))}catch(e){}}
var COLORS=['#e4572e','#2e86ab','#6a4c93','#2a9d8f','#c77d0a'];
var ERR={bad_phone:'Проверьте номер телефона',wait:'Подождите 30 секунд перед новым кодом',bad_code:'Неверный или просроченный код',name_required:'Это новый аккаунт — введите имя',sms_failed:'Не удалось отправить SMS',not_found:'Этот номер ещё не зарегистрирован в Molnia. Отправьте другу ссылку на приложение.',self:'Это ваш номер'};
var token=load('molnia.token',null),me=null,contacts={},msgs=[],notes=load('molnia.notes',[]),cleared=load('molnia.cleared',0),unread={},current=null,replyTo=null,es=null,phone='';
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function time(ts){return new Date(ts).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}
function initials(n){return (n||'?').trim().charAt(0).toUpperCase()}
function colorOf(id){return COLORS[parseInt(id.slice(-2),16)%COLORS.length]}
function dayLabel(ts){var d=new Date(ts);return d.toDateString()===new Date().toDateString()?'Сегодня':d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}
function api(p,o){o=o||{};var h={'Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;
 return fetch(p,{method:o.method||(o.body?'POST':'GET'),headers:h,body:o.body?JSON.stringify(o.body):undefined}).then(function(r){
  return r.json().catch(function(){return{}}).then(function(j){if(r.status===401&&token)logout();if(!r.ok)throw j;return j})})}
function logout(){save('molnia.token',null);location.reload()}
function thread(id){return id==='notes'?notes:msgs.filter(function(m){return m.from===id||m.to===id})}
function lastTs(id){var t=thread(id);return t.length?t[t.length-1].ts:0}
function chatList(){
 var l=Object.keys(contacts).map(function(id){var c=contacts[id];return{id:id,name:c.name,sub:'+'+c.phone,color:colorOf(id),avatar:c.avatar}});
 l.sort(function(a,b){return lastTs(b.id)-lastTs(a.id)});
 return [{id:'notes',name:'Заметки',sub:'видно только вам',color:'#2a9d8f'}].concat(l)}
function paintAva(n,c){n.style.background=c.avatar?'url('+c.avatar+') center/cover':c.color;n.textContent=c.avatar?'':initials(c.name)}
function renderList(){
 var box=$('list');box.textContent='';var q=($('search').value||'').toLowerCase();
 chatList().filter(function(c){return !q||c.name.toLowerCase().indexOf(q)>-1}).forEach(function(c){
  var t=thread(c.id),last=t[t.length-1];
  var b=el('button','chat');b.setAttribute('aria-current',current===c.id);
  var a=el('div','ava');paintAva(a,c);
  var m=el('div','meta'),r=el('div','t');r.appendChild(el('b',null,c.name));if(last)r.appendChild(el('span',null,time(last.ts)));m.appendChild(r);
  var row=el('div','t');row.appendChild(el('p',null,last?((last.from===me.id?'Вы: ':'')+last.text):'Нет сообщений'));
  if(unread[c.id])row.appendChild(el('span','badge',unread[c.id]));
  m.appendChild(row);b.appendChild(a);b.appendChild(m);b.onclick=function(){open(c.id)};box.appendChild(b)})}
function setReply(r){replyTo=r;$('replyBar').classList.toggle('hide',!r);if(r){$('rbWho').textContent=r.from;$('rbText').textContent=r.text;$('text').focus()}}
function nameOf(id){return id===me.id?me.name:(contacts[id]?contacts[id].name:'?')}
function bubble(msg,last){
 var mine=msg.from===me.id,d=el('div','m'+(mine?' me':'')+(last?' last':''));
 if(msg.reply){var q=el('div','q');q.appendChild(el('b',null,msg.reply.from));q.appendChild(el('div',null,msg.reply.text));d.appendChild(q)}
 d.appendChild(el('div',null,msg.text));
 var tm=el('div','tm',time(msg.ts)+(mine?' ':''));if(mine)tm.appendChild(el('span','tick','✓'));d.appendChild(tm);
 d.title='Нажмите, чтобы ответить';d.onclick=function(){setReply({from:nameOf(msg.from),text:msg.text})};return d}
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
 $('hName').textContent=c.name;$('hSub').textContent=c.sub;paintAva($('hAva'),c);
 $('app').dataset.view='chat';renderList();renderMsgs();
 if(window.matchMedia('(min-width:721px)').matches)$('text').focus()}
function addMsg(m){
 if(msgs.some(function(x){return x.id===m.id}))return;msgs.push(m);
 var o=m.from===me.id?m.to:m.from;
 if(o===current)renderMsgs();else if(m.from!==me.id)unread[o]=(unread[o]||0)+1;
 renderList()}
$('form').onsubmit=function(e){
 e.preventDefault();var v=$('text').value.trim();if(!v||!current)return;$('text').value='';var r=replyTo;setReply(null);
 if(current==='notes'){notes.push({id:'n'+Date.now(),from:me.id,text:v,ts:Date.now(),reply:r||undefined});save('molnia.notes',notes.slice(-200));renderMsgs();renderList();return}
 api('/api/send',{body:{to:current,text:v,reply:r}}).then(addMsg).catch(function(){alert('Не удалось отправить. Проверьте соединение.');$('text').value=v})};
$('back').onclick=function(){$('app').dataset.view='list';current=null;renderList()};
$('search').oninput=renderList;$('rbX').onclick=function(){setReply(null)};
function paintMe(){[$('brandPic'),$('setPic')].forEach(function(n){n.style.backgroundImage=me.avatar?'url('+me.avatar+')':'';n.textContent=me.avatar?'':initials(me.name)});$('meName').textContent=me.name;$('setName').value=me.name}
function setTab(t){var s=t==='settings';$('list').classList.toggle('hide',s);$('searchBox').classList.toggle('hide',s);$('settings').classList.toggle('hide',!s);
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
$('addF').onclick=function(){
 var p=window.prompt('Номер телефона друга (с кодом страны):','+7');if(!p)return;
 api('/api/contact',{body:{phone:p}}).then(function(c){contacts[c.id]=c;renderList();open(c.id)}).catch(function(e){alert(ERR[e.error]||'Ошибка')})};
function loadState(){return api('/api/state').then(function(s){
 me=s.me;contacts={};s.contacts.forEach(function(c){contacts[c.id]=c});
 msgs=s.messages.filter(function(m){return m.ts>cleared});paintMe();renderList();if(current)renderMsgs()})}
function connect(){
 if(es)es.close();es=new EventSource('/api/events?token='+encodeURIComponent(token));var first=true;
 es.addEventListener('msg',function(e){var d=JSON.parse(e.data);d.users.forEach(function(u){if(u.id!==me.id)contacts[u.id]=u});addMsg(d.msg)});
 es.addEventListener('user',function(e){var u=JSON.parse(e.data);contacts[u.id]=u;renderList();if(current===u.id){$('hName').textContent=u.name;paintAva($('hAva'),{name:u.name,avatar:u.avatar,color:colorOf(u.id)});renderMsgs()}});
 es.onopen=function(){if(!first)loadState();first=false}}
function start(){
 $('login').classList.add('hide');
 loadState().then(function(){connect();if(window.matchMedia('(min-width:721px)').matches)open('notes')}).catch(function(){})}
function lerr(e){$('loginMsg').textContent=ERR[e.error]||'Нет связи с сервером'}
$('loginForm').onsubmit=function(e){
 e.preventDefault();$('loginMsg').textContent='';
 if($('codeRow').classList.contains('hide')){
  phone=$('phoneIn').value;
  api('/api/code',{body:{phone:phone}}).then(function(r){
   $('codeRow').classList.remove('hide');$('loginBtn').textContent='Войти';$('codeIn').focus();
   $('loginMsg').textContent=r.demo?'Демо-режим: SMS не подключены. Ваш код: '+r.demo:'Код отправлен по SMS.'}).catch(lerr)
 }else api('/api/verify',{body:{phone:phone,code:$('codeIn').value,name:$('nameIn').value}}).then(function(r){token=r.token;save('molnia.token',token);start()}).catch(lerr)};
if(token)start();
})();
