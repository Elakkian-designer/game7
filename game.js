const $=s=>document.querySelector(s),PRE='rajinibattle-',STATS=['power','mass','style'];
const PEER_CFG={
  config:{
    iceServers:[
      {urls:'stun:stun.l.google.com:19302'},
      {urls:'stun:stun1.l.google.com:19302'},
      {urls:'stun:global.stun.twilio.com:3478'}
    ]
  }
};
const CHAT_PHRASES=[
  'Mass da','Thalaivaa',
  'Nice move','No chance',
  'My turn','Hurry up',
  'Good luck','Well played'
];

let save=JSON.parse(localStorage.getItem('rjb')||'{"w":0,"l":0,"seen":[]}');
const store=()=>localStorage.setItem('rjb',JSON.stringify(save));
let posterCache=JSON.parse(localStorage.getItem('rjb_posters_v3')||'{}');
const savePosters=()=>{try{localStorage.setItem('rjb_posters_v3',JSON.stringify(posterCache))}catch(e){}};
const slug=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

let name='Player',peer,conn,isHost=false,code='',lastCode='',G=null,H=null,oppName='Opponent',muted=false,ac,ended=false,revTimer=null;
let chatLog=[];

const vib=ms=>{try{navigator.vibrate&&navigator.vibrate(ms)}catch(e){}};
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const show=id=>{document.querySelectorAll('.scr').forEach(s=>s.hidden=s.id!==id);if(id!=='battle'&&id!=='lobby')closeChat()};
function net(t,btn){const n=$('#net');n.hidden=!t;n.textContent=t||'';if(t&&btn){const b=document.createElement('button');b.textContent=btn.t;b.onclick=btn.f;n.appendChild(b)}}
function beep(f,d=.11){if(muted)return;try{ac=ac||new AudioContext();const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=.055;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch(e){}}
function chatBeep(){if(muted)return;beep(680,.06);setTimeout(()=>beep(920,.07),65)}
function home(msg){show('home');$('#err').textContent=msg||'';$('#stats').textContent=`Wins ${save.w}  /  Losses ${save.l}  /  Collected ${save.seen.length}/${CARDS.length}`}
function leave(){clearTimeout(revTimer);revTimer=null;closeChat();chatLog=[];renderChatLog();try{peer&&peer.destroy()}catch(e){}peer=conn=null;H=null;G=null;net('');home()}
const hue=t=>[...t].reduce((a,c)=>a+c.charCodeAt(0)*7,0)%360;

/* ---------- Mobile PWA Install ---------- */
let deferredPrompt=window.__bip||null;
const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
const bInstall=$('#bInstall');
if(bInstall&&!isStandalone()){
  bInstall.hidden=false;
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault();
    deferredPrompt=e;
    window.__bip=e;
    bInstall.hidden=false;
    bInstall.textContent='Install App';
  });
  window.addEventListener('appinstalled',()=>{
    deferredPrompt=null;
    window.__bip=null;
    bInstall.hidden=true;
    $('#err').textContent='App installed on your device.';
  });
  bInstall.onclick=async()=>{
    const p=deferredPrompt||window.__bip;
    if(p){
      p.prompt();
      const {outcome}=await p.userChoice;
      if(outcome==='accepted')bInstall.hidden=true;
      deferredPrompt=null;
      window.__bip=null;
    }else if(isIOS){
      $('#err').textContent='In Safari: tap Share, then select Add to Home Screen.';
    }else{
      $('#err').textContent='Open in Chrome (not WhatsApp/in-app browser) and tap Install app in the Chrome menu.';
    }
  };
}

/* ---------- 3-Stage Real Movie Poster Loader ---------- */
const pendingPosters={};
const WIKI_API='https://en.wikipedia.org/w/api.php?origin=*&format=json&formatversion=2';
const BAD_IMG=/(commons-logo|wiki|icon|logo|star|flag|symbol|padlock|edit|ambox|disambig|folder|sound|speaker|question|stub|portal|crystal|nuvola|oojs|semi-protection|\.svg$)/i;

async function wikiPagePoster(title){
  try{
    const r=await fetch(`${WIKI_API}&action=query&redirects=1&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=thumbnail|original&pithumbsize=500`);
    if(!r.ok)return {found:false,src:''};
    const d=await r.json();
    const p=d.query&&d.query.pages&&d.query.pages[0];
    if(!p||p.missing)return {found:false,src:''};
    const direct=(p.thumbnail&&p.thumbnail.source)||(p.original&&p.original.source)||'';
    if(direct&&!BAD_IMG.test(direct))return {found:true,src:direct};

    const r2=await fetch(`${WIKI_API}&action=query&pageids=${p.pageid}&prop=images&imlimit=25`);
    if(!r2.ok)return {found:true,src:''};
    const d2=await r2.json();
    const imgs=(d2.query&&d2.query.pages&&d2.query.pages[0]&&d2.query.pages[0].images)||[];
    const candidates=imgs.map(x=>x.title).filter(t=>/\.(jpe?g|png|webp)$/i.test(t)&&!BAD_IMG.test(t));
    if(!candidates.length)return {found:true,src:''};
    const cleanTitle=title.toLowerCase().replace(/[^a-z0-9]/g,'');
    candidates.sort((a,b)=>{
      const score=s=>{
        const l=s.toLowerCase();let sc=0;
        if(l.includes('poster'))sc+=10;
        if(l.includes('film')||l.includes('movie'))sc+=4;
        if(cleanTitle.length>3&&l.replace(/[^a-z0-9]/g,'').includes(cleanTitle.slice(0,6)))sc+=6;
        return sc;
      };
      return score(b)-score(a);
    });
    const r3=await fetch(`${WIKI_API}&action=query&titles=${encodeURIComponent(candidates[0])}&prop=imageinfo&iiprop=url&iiurlwidth=500`);
    if(!r3.ok)return {found:true,src:''};
    const d3=await r3.json();
    const ii=d3.query&&d3.query.pages&&d3.query.pages[0]&&d3.query.pages[0].imageinfo&&d3.query.pages[0].imageinfo[0];
    return {found:true,src:(ii&&(ii.thumburl||ii.url))||''};
  }catch(e){return {found:false,src:''}}
}

async function fetchWikiPoster(c){
  const key=slug(c.title);
  if(posterCache[key])return posterCache[key];
  if(pendingPosters[key])return pendingPosters[key];
  pendingPosters[key]=(async()=>{
    try{
      let res=await wikiPagePoster(c.wiki);
      if(!res.src){
        const sr=await fetch(`${WIKI_API}&action=query&list=search&srsearch=${encodeURIComponent(c.title+' Rajinikanth film')}&srlimit=3`);
        if(sr.ok){
          const sd=await sr.json();
          const hits=(sd.query&&sd.query.search)||[];
          for(const h of hits){
            if(h.title.toLowerCase()===c.wiki.toLowerCase())continue;
            const r=await wikiPagePoster(h.title);
            if(r.src){res=r;break}
          }
        }
      }
      if(res.src){posterCache[key]=res.src;savePosters();return res.src}
    }catch(e){}
    return '';
  })();
  return pendingPosters[key];
}

function loadPoster(el,idx){
  const c=CARDS[idx];if(!c||!el)return;
  const img=el.querySelector('img[data-p]');if(!img)return;
  const box=img.parentElement;
  const key=slug(c.title);
  const apply=src=>{
    if(!src){box&&box.classList.remove('loading');img.hidden=true;return}
    img.onload=()=>{box&&box.classList.remove('loading');img.hidden=false};
    img.onerror=()=>{
      if(posterCache[key]===src){
        delete posterCache[key];savePosters();delete pendingPosters[key];
        fetchWikiPoster(c).then(fresh=>{
          if(fresh&&fresh!==src){img.onerror=()=>{box&&box.classList.remove('loading');img.hidden=true};img.src=fresh}
          else{box&&box.classList.remove('loading');img.hidden=true}
        });
      }else{box&&box.classList.remove('loading');img.hidden=true}
    };
    img.src=src;
  };
  box&&box.classList.add('loading');
  if(posterCache[key]){apply(posterCache[key]);return}
  const localSrc=`posters/${key}.jpg`;
  img.onload=()=>{box&&box.classList.remove('loading');img.hidden=false};
  img.onerror=()=>{fetchWikiPoster(c).then(apply)};
  img.src=localSrc;
}

function prefetchCards(indices){
  indices.forEach(i=>{const c=CARDS[i];if(c&&!posterCache[slug(c.title)])fetchWikiPoster(c)});
}

function card(i,flipped,sel){
  const c=CARDS[i];let f='';
  if(c){
    const abbr=c.title.slice(0,2).toUpperCase();
    f=`<div class="face front" style="--h:${hue(c.title)}">
      <b class="rk">${c.rank}</b>
      <div class="art"><img data-p="${i}" alt="${esc(c.title)}" referrerpolicy="no-referrer" hidden><span class="ph">${abbr}</span></div>
      <div class="ttl">${esc(c.title)}</div>
      <div class="rar">${R[c.rarity].toUpperCase()}</div>
      ${STATS.map(s=>`<div class="st ${sel===s?'sel':''}" style="--v:${c[s]}%"><span>${s.toUpperCase()}</span><b>${c[s]}</b></div>`).join('')}
    </div>`;
  }
  return `<div class="card r${c?c.rarity:0} ${flipped?'f':''}">${f}<div class="face back"><span>SUPERSTAR</span></div></div>`;
}
function flip(el){requestAnimationFrame(()=>requestAnimationFrame(()=>{const c=el.querySelector('.card');c&&c.classList.add('f')}))}
function mark(i){if(i!=null&&!save.seen.includes(i)){save.seen.push(i);store()}}
const setBtns=on=>{
  document.querySelectorAll('.row3 button').forEach(b=>b.disabled=!on);
  const r3=$('.row3');r3&&r3.classList.toggle('active-turn',!!on);
};

/* ---------- Reliable PeerJS Messaging (JSON stringified for mobile compatibility) ---------- */
function send(m){
  if(!conn||!conn.open)return false;
  try{conn.send(JSON.stringify(m));return true}
  catch(e){return false}
}
function parseMsg(raw){
  if(raw&&typeof raw==='object')return raw;
  if(typeof raw==='string'){try{return JSON.parse(raw)}catch(e){return null}}
  return null;
}

/* ---------- In-Game Chat (Floating Bubbles + Live Log inside Drawer) ---------- */
const bubbleTimers={me:null,opp:null};
function showBubble(who,text,senderName){
  const el=$(who==='me'?'#chatMe':'#chatOpp');
  if(!el)return;
  el.innerHTML=(who==='opp'&&senderName?`<span class="cb-who">${esc(senderName)}</span>`:'')+`<span class="cb-txt">${esc(text)}</span>`;
  el.hidden=false;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
  clearTimeout(bubbleTimers[who]);
  bubbleTimers[who]=setTimeout(()=>{el.hidden=true;el.classList.remove('pop')},4200);
}
function renderChatLog(){
  const box=$('#chatLog');
  if(!box)return;
  if(!chatLog.length){box.innerHTML='<div class="cl-empty">No messages yet.</div>';return}
  box.innerHTML=chatLog.map(m=>`<div class="cl-row ${m.who}"><span class="cl-name">${esc(m.from)}</span><span class="cl-msg">${esc(m.text)}</span></div>`).join('');
  box.scrollTop=box.scrollHeight;
}
function pushChatLog(who,from,text){
  chatLog.push({who,from,text});
  if(chatLog.length>20)chatLog.shift();
  renderChatLog();
}
function openChat(){
  if(!(conn&&conn.open))return;
  $('#chatDrawer').hidden=false;
  renderChatLog();
  document.querySelectorAll('.chat-dot').forEach(d=>d.hidden=true);
}
function closeChat(){const d=$('#chatDrawer');if(d)d.hidden=true}
function sendChat(txt){
  const clean=String(txt||'').trim().slice(0,60);
  if(!clean)return;
  if(!send({t:'chat',text:clean,from:name})){
    net('Not connected. Cannot send message.');
    return;
  }
  pushChatLog('me',name,clean);
  showBubble('me',clean,name);
  vib(12);
  closeChat();
}
function onIncomingChat(m){
  const clean=String(m.text||'').trim().slice(0,60);
  if(!clean)return;
  const sender=String(m.from||oppName||'Opponent').slice(0,14);
  pushChatLog('opp',sender,clean);
  showBubble('opp',clean,sender);
  chatBeep();
  vib([15,30,15]);
  if($('#chatDrawer').hidden){
    document.querySelectorAll('.chat-dot').forEach(d=>d.hidden=false);
  }
}

$('#chatPhrases').innerHTML=CHAT_PHRASES.map(p=>`<button type="button" class="cp">${esc(p)}</button>`).join('');
$('#chatPhrases').onclick=e=>{if(e.target.classList.contains('cp'))sendChat(e.target.textContent)};
$('#chatForm').onsubmit=e=>{e.preventDefault();const inp=$('#chatIn');sendChat(inp.value);inp.value=''};
$('#chatClose').onclick=closeChat;
$('#chatDrawer').onclick=e=>{if(e.target.id==='chatDrawer')closeChat()};
$('#bChatLobby').onclick=openChat;
$('#bChatBattle').onclick=openChat;

/* ---------- Screens ---------- */
function lobby(host,guest){
  show('lobby');$('#code').textContent=code;
  $('#p1').innerHTML=`<span class="dot on"></span><span>${esc(host)}</span><span class="role">HOST</span>`;
  $('#p2').innerHTML=guest?`<span class="dot on"></span><span>${esc(guest)}</span><span class="role">READY</span>`:`<span class="dot"></span><span class="muted">Waiting for opponent...</span>`;
  $('#start').hidden=!isHost;
  const ready=!!(guest&&conn&&conn.open);
  $('#start').disabled=!ready;
  $('#bChatLobby').disabled=!ready;
  $('#lh').textContent=isHost?(ready?'Both players connected. Start when ready.':'Share the 4-letter code with your friend.'):'Waiting for host to start the match.';
}
function showState(m){
  G=m;show('battle');net('');ended=false;mark(m.me);
  $('#opp').innerHTML=card(null);
  $('#mine').innerHTML=card(m.me,false);
  loadPoster($('#mine'),m.me);
  flip($('#mine'));
  if(m.next!=null)prefetchCards([m.next]);
  $('#scMe').textContent=m.s[0];
  $('#scOpp').textContent=m.s[1];
  $('#tie').textContent=m.tie?`Tie pile: ${m.tie} cards`:'';
  $('#rd').textContent=`${m.round+1} / ${m.total}`;
  $('#banner').textContent='';$('#banner').className='';
  setBtns(m.turn);
  $('#hint').textContent=m.turn?'YOUR TURN — SELECT A STAT':'OPPONENT IS CHOOSING...';
  $('#hint').className=m.turn?'your-turn':'';
  beep(440,.06);
}
function showReveal(m){
  setBtns(false);mark(m.o);
  $('#opp').innerHTML=card(m.o,false,m.stat);loadPoster($('#opp'),m.o);flip($('#opp'));
  $('#mine').innerHTML=card(G.me,true,m.stat);loadPoster($('#mine'),G.me);
  const label={W:'ROUND WON',L:'ROUND LOST',T:'TIE — CARDS TO PILE'}[m.res];
  $('#banner').textContent=`${label} (${m.mv} vs ${m.ov})`;
  $('#banner').className='show '+m.res;
  $('#hint').textContent='';$('#hint').className='';
  if(m.res==='W'){beep(860,.2);vib([25,40,35])}
  else if(m.res==='L'){beep(220,.22);vib(55)}
  else{beep(440,.18);vib(20)}
}
function showEnd(m){
  if(ended)return;ended=true;closeChat();show('end');
  if(m.res==='W')save.w++;else if(m.res==='L')save.l++;store();
  $('#eTitle').textContent={W:'VICTORY',L:'DEFEAT',D:'DRAW'}[m.res];
  $('#eTitle').className=m.res;
  const s=Math.round(m.dur/1000);
  $('#eInfo').textContent=`Cards won: You ${m.s[0]}  /  Opponent ${m.s[1]}  /  ${Math.floor(s/60)}m ${s%60}s`;
  $('#bRe').hidden=!isHost;
  $('#eWait').textContent=isHost?'':'Waiting for host to start a rematch.';
  beep(m.res==='W'?940:320,.38);
}

/* ---------- Host Game Engine (20 Unique Cards Each, Zero Repeats) ---------- */
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function startMatch(){
  clearTimeout(revTimer);revTimer=null;closeChat();
  const ids=shuffle(CARDS.map((_,i)=>i));
  const n=Math.min(20,Math.floor(ids.length/2));
  H={h:ids.slice(0,n),g:ids.slice(n,2*n),sh:0,sg:0,tie:0,turn:'h',round:0,total:n,t0:Date.now(),phase:'pick'};
  prefetchCards(H.h.slice(0,4));
  push();
}
const view=w=>({
  t:'s',
  me:H[w][0],
  next:H[w][1]!=null?H[w][1]:null,
  s:[w==='h'?H.sh:H.sg,w==='h'?H.sg:H.sh],
  tie:H.tie,
  turn:H.turn===w,
  round:H.round,
  total:H.total
});
function push(){showState(view('h'));send(view('g'))}
function pick(w,stat){
  if(!H||H.phase!=='pick'||H.turn!==w||!STATS.includes(stat))return;
  H.phase='reveal';
  const a=CARDS[H.h[0]],b=CARDS[H.g[0]],res=a[stat]>b[stat]?'h':a[stat]<b[stat]?'g':'t';
  const rv=p=>{const mine=p==='h'?a:b,opp=p==='h'?b:a;return{t:'r',stat,o:p==='h'?H.g[0]:H.h[0],mv:mine[stat],ov:opp[stat],res:res==='t'?'T':res===p?'W':'L'}};
  showReveal(rv('h'));send(rv('g'));
  clearTimeout(revTimer);
  revTimer=setTimeout(()=>resolve(res),2500);
}
function resolve(res){
  if(!H||H.phase!=='reveal')return;
  H.h.shift();H.g.shift();H.round++;
  if(res==='t'){H.tie+=2}
  else{
    const pts=2+H.tie;
    if(res==='h')H.sh+=pts;else H.sg+=pts;
    H.tie=0;H.turn=res;
  }
  if(!H.h.length||!H.g.length){
    const w=H.sh>H.sg?'h':H.sg>H.sh?'g':'d';
    return finish(w);
  }
  H.phase='pick';push();
}
function finish(w){
  H.phase='over';
  const m=p=>({t:'e',res:w==='d'?'D':w===p?'W':'L',s:[p==='h'?H.sh:H.sg,p==='h'?H.sg:H.sh],dur:Date.now()-H.t0});
  showEnd(m('h'));send(m('g'));
}
function lobbyUpdate(){const g=conn&&conn.open?oppName:'';lobby(name,g);send({t:'l',host:name,guest:g})}
function hostData(raw){
  const m=parseMsg(raw);if(!m)return;
  if(m.t==='hello'){oppName=String(m.name||'Opponent').slice(0,14);net('');
    if(H&&H.phase!=='over')send(view('g'));else lobbyUpdate()}
  else if(m.t==='pick')pick('g',m.stat);
  else if(m.t==='chat')onIncomingChat(m);
}
function create(){
  isHost=true;chatLog=[];renderChatLog();
  code=Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('');
  try{peer&&peer.destroy()}catch(e){}
  peer=new Peer(PRE+code,PEER_CFG);
  peer.on('open',()=>lobby(name,''));
  peer.on('disconnected',()=>{if(peer&&!peer.destroyed)peer.reconnect()});
  peer.on('error',e=>{if(e.type==='unavailable-id')create();else home('Connection problem ('+e.type+'). Try again.')});
  peer.on('connection',c=>{
    if(conn&&conn.open){c.on('open',()=>{try{c.send(JSON.stringify({t:'full'}))}catch(e){}setTimeout(()=>c.close(),400)});return}
    conn=c;
    c.on('data',hostData);
    c.on('close',()=>{if(conn===c){if(H&&H.phase!=='over')net('Opponent disconnected. Waiting to rejoin...');else if(!H)lobbyUpdate()}});
  });
}

/* ---------- Guest ---------- */
function join(c){
  isHost=false;lastCode=c;code=c;chatLog=[];renderChatLog();
  try{peer&&peer.destroy()}catch(e){}
  peer=new Peer(PEER_CFG);let done=false;
  const fail=t=>{if(!done){done=true;home(t)}};
  peer.on('error',e=>fail(e.type==='peer-unavailable'?'Room not found. Check the code.':'Connection problem ('+e.type+')'));
  peer.on('open',()=>{
    conn=peer.connect(PRE+c,{reliable:true,serialization:'json'});
    const to=setTimeout(()=>fail('Could not connect. Check the code and your internet.'),12000);
    conn.on('open',()=>{clearTimeout(to);done=true;send({t:'hello',name})});
    conn.on('error',e=>fail('Connection error: '+(e.type||e.message)));
    conn.on('data',raw=>{
      const m=parseMsg(raw);if(!m)return;
      if(m.t==='full'){fail('This room is already full.');return}
      if(m.t==='l'){net('');oppName=m.host||'Host';lobby(m.host,m.guest)}
      else if(m.t==='s')showState(m);
      else if(m.t==='r')showReveal(m);
      else if(m.t==='e')showEnd(m);
      else if(m.t==='chat')onIncomingChat(m);
    });
    conn.on('close',()=>{if(done)net('Disconnected from host.',{t:'Reconnect',f:()=>{net('');join(lastCode)}})});
  });
}

/* ---------- Controls ---------- */
const getName=()=>{name=$('#name').value.trim()||'Player';localStorage.setItem('rjn',name)};
$('#name').value=localStorage.getItem('rjn')||'';
$('#bCreate').onclick=()=>{getName();beep(520);create()};
$('#bJoin').onclick=()=>{getName();const c=$('#jc').value.trim().toUpperCase();if(c.length!==4)return home('Enter the 4-letter room code.');home('Connecting...');join(c)};
$('#bCopy').onclick=async()=>{const t=`Join my Rajini Card Battle room. Code: ${code}\n${location.href}`;
  try{navigator.share?await navigator.share({text:t}):await navigator.clipboard.writeText(t)}catch(e){}};
$('#start').onclick=()=>{if(conn&&conn.open)startMatch()};
$('#bRe').onclick=()=>{if(conn&&conn.open)startMatch();else home('Opponent is not connected.')};
document.querySelectorAll('.row3 button').forEach(b=>b.onclick=()=>{vib(18);setBtns(false);if(isHost)pick('h',b.dataset.s);else send({t:'pick',stat:b.dataset.s})});
const ask=()=>confirm('Leave the match?')&&leave();
$('#bLeave1').onclick=leave;$('#bLeave2').onclick=ask;$('#bHome').onclick=leave;
$('#bHow').onclick=()=>show('how');$('#bBack2').onclick=()=>home();$('#bBack1').onclick=()=>home();
$('#bCol').onclick=()=>{
  show('col');
  $('#colT').textContent=`COLLECTION  ${save.seen.length}/${CARDS.length}`;
  $('#grid').innerHTML=CARDS.map((c,i)=>save.seen.includes(i)
    ?`<div class="mini r${c.rarity}" data-i="${i}"><div class="mimg"><img data-p="${i}" alt="${esc(c.title)}" referrerpolicy="no-referrer" hidden></div><b>${c.rank}</b><div class="mt">${esc(c.title)}</div><span>${R[c.rarity]}</span></div>`
    :`<div class="mini lock"><b>?</b><span>Locked</span></div>`
  ).join('');
  document.querySelectorAll('#grid .mini[data-i]').forEach(el=>loadPoster(el,+el.dataset.i));
};
const syncMute=()=>{
  $('#bMute').textContent=muted?'Sound: Off':'Sound: On';
  $('#bMute2').classList.toggle('is-muted',muted);
};
$('#bMute').onclick=()=>{muted=!muted;syncMute()};
$('#bMute2').onclick=()=>{muted=!muted;syncMute()};
home();
