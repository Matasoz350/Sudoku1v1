'use strict';
const rootUI=document.documentElement;
const reduced=()=>rootUI.classList.contains('still')||matchMedia('(prefers-reduced-motion: reduce)').matches;
const enabled=(key,fallback=false)=>(localStorage.getItem('duel-'+key)??(fallback?'on':'off'))==='on';
const make=(tag,text='',cls='')=>{
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;return node;
};
function action(label,fn,cls=''){
  const b=make('button',label,cls);
  b.type='button';b.onclick=fn;return b;
}
function sheet(title){
  const dialog=$('sheet'),body=$('sheetBody');
  $('sheetTitle').textContent=title;
  body.replaceChildren();
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
  return body;
}
function countValue(node,value){
  cancelAnimationFrame(node.frame);
  const from=Number(node.textContent)||0,start=performance.now();
  if(reduced()||typeof value!=='number'||from===value){node.textContent=value;return;}
  const step=t=>{
    const f=Math.min(1,Math.max(0,(t-start)/340));
    node.textContent=Math.round(value+(from-value)*(1-f)**3);
    if(f<1)node.frame=requestAnimationFrame(step);
  };
  step(start);
}
function vibrate(pattern){if(enabled('haptics'))navigator.vibrate?.(pattern);}
let musicTimer;
function music(){
  clearInterval(musicTimer);
  if(!enabled('music')||document.hidden||state?.pause||state?.winner!=null)return;
  let beat=0;
  musicTimer=setInterval(()=>boardAudio.music([220,329.63,440,493.88,392,329.63,293.66,246.94][beat++%8]),1150);
}
document.addEventListener('visibilitychange',music);
music();
function option(key,label,fallback=false){
  const row=make('label',label,'sound-setting'),input=make('input');
  input.type='checkbox';input.checked=enabled(key,fallback);
  input.onchange=()=>{
    localStorage.setItem('duel-'+key,input.checked?'on':'off');
    applyOptions();boardAudio.unlock();music();if(key==='haptics')vibrate(20);
  };
  row.append(input);return row;
}
function preferences(){
  return [option('music','Ambient music'),...(navigator.vibrate?[option('haptics','Vibration')]:[]),
    option('clean','Auto-remove pencil notes',true),option('counts','Remaining digits'),
    option('focus','Focus mode'),option('reduce','Reduce motion')];
}
function applyOptions(){
  rootUI.classList.toggle('still',enabled('reduce'));
  $('race').classList.toggle('focusPlay',enabled('focus'));
  $('pad').classList.toggle('counts',enabled('counts'));
}
applyOptions();
let swipe;
document.addEventListener('touchstart',e=>{
  const t=e.touches[0];swipe=t.clientX<25?[t.clientX,t.clientY]:null;
},{passive:true});
document.addEventListener('touchend',e=>{
  const t=e.changedTouches[0];
  if(!swipe||t.clientX-swipe[0]<80||Math.abs(t.clientY-swipe[1])>48)return;
  swipe=null;
  if($('sheet').open)$('sheet').close();
  else if(document.querySelector('dialog[open]:not(#profilePanel)'))return;
  else if($('profilePanel').open)$('profileBack').click();
  else if(!$('challenge').hidden)document.querySelector('#challenge .setup-back').click();
  else if(!$('lobby').hidden&&!state?.start)$('lobbyBack').click();
},{passive:true});

// Original 48-unit portraits keep their silhouettes on every device.
const faces={
  fox:['#ffda88','<path fill="#ed631c" d="M5 6l14 7h10l14-7-2 24-17 12L7 30z"/><path fill="#fff6dc" d="M6 22q12 0 18 12 6-12 18-12v8L24 42 6 30z"/><path d="M20 33h8l-4 5z"/>'],
  owl:['#c9b8ff','<path fill="#62459c" d="M6 8l18 6 18-6v17a18 18 0 1 1-36 0z"/><g fill="#fff4cc"><circle cx="16" cy="24" r="9"/><circle cx="32" cy="24" r="9"/></g><path fill="#fc9a1f" d="M20 30h8l-4 6z"/>'],
  cat:['#87e2d7','<path fill="#364262" d="M6 7l13 7h10l13-7v21c0 18-36 18-36 0z"/><g fill="#a5ffc4"><circle cx="16" cy="24" r="5"/><circle cx="32" cy="24" r="5"/></g><path fill="#ffb5af" d="M20 31h8l-4 4z"/>'],
  panda:['#9ccfff','<circle cx="10" cy="12" r="8"/><circle cx="38" cy="12" r="8"/><circle fill="white" cx="24" cy="25" r="18"/><ellipse cx="16" cy="25" rx="6" ry="7"/><ellipse cx="32" cy="25" rx="6" ry="7"/><ellipse cx="24" cy="34" rx="4" ry="2"/>'],
  orbit:['#30296b','<circle fill="#ffc46d" cx="24" cy="24" r="14"/><ellipse transform="rotate(-30 24 24)" cx="24" cy="24" rx="24" ry="5" fill="none" stroke="#fc83ad" stroke-width="3"/><circle fill="white" cx="35" cy="7" r="2"/>'],
  pilot:['#4c82ef','<circle fill="white" cx="24" cy="24" r="19"/><rect x="7" y="13" width="34" height="22" rx="11"/><path stroke="#86d5ff" stroke-width="3" stroke-linecap="round" d="M13 20l5-3"/>']
};
function drawFace(node,id){
  const [bg,art]=faces[id]||faces.fox;
  const eyes=id==='orbit'?'':'<g fill="'+(['panda','pilot'].includes(id)?'white':'#1c1c31')+'"><circle cx="16" cy="24" r="2.6"/><circle cx="32" cy="24" r="2.6"/></g>';
  node.innerHTML='<svg class="portrait" viewBox="0 0 48 48" fill="#19213a" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="'+bg+'"/>'+art+eyes+'</svg>';
}
function setFace(look){
  const btn=$('openProfile');
  btn.querySelector('.face')?.remove();
  btn.querySelector(':scope > svg').style.display=look?'none':'';
  if(!look)return;
  const avatar=make('span','','face');drawFace(avatar,look.avatar);
  avatar.dataset.frame=look.frame;
  btn.prepend(avatar);
  btn.title=look.title;
}
function meter(data){
  const card=make('div','','xp');
  const bar=make('progress');bar.max=500;bar.value=data.xp%500;
  bar.setAttribute('aria-label','Progress to next level');
  card.append(make('strong','Level '+data.level),make('span',data.xp%500+' / 500 XP'),bar);
  return card;
}
function career(content,data,me,api){
  const wrap=make('div','','career');
  const look={avatar:'fox',frame:'Plain',title:'Player',...me.look};
  const preview=make('div','','identity'),icon=make('span','','face'),title=make('small');
  const name=make('strong',me.name);
  name.append(title);preview.append(icon,name);
  const streak=make('span','🔥 '+data.streak+' day'+(data.streak===1?'':'s'),'streak');
  preview.append(streak);
  wrap.append(preview,meter(data),make('p','Earn 100 XP per win or solve, 20 extra for zero mistakes and 30 extra for the daily puzzle.'));
  function chooseStyle(key,heading,values){
    const list=make('div','','choices');
    for(const [index,value] of values.entries()){
      const btn=action(value,()=>{
        look[key]=value;
        for(const b of list.children)b.setAttribute('aria-pressed',String(b===btn));
        update();
      });
      if(key==='avatar')drawFace(btn,value);
      btn.setAttribute('aria-label',value);
      btn.setAttribute('aria-pressed',String(look[key]===value));
      if(key==='frame' && index>=data.level){btn.disabled=true;btn.append(' · L'+(index+1));}
      list.append(btn);
    }
    wrap.append(make('h3',heading),list);
  }
  function update(){drawFace(icon,look.avatar);icon.dataset.frame=look.frame;title.textContent=look.title;save.textContent='Save style';}
  const save=action('Save style',async()=>{
    save.disabled=true;
    try{me.look=await api('look',look);setFace(me.look);save.textContent='Saved ✓';}
    catch(e){save.textContent=e.message;}finally{save.disabled=false;}
  },'primary');
  chooseStyle('avatar','Avatar',Object.keys(faces));
  chooseStyle('frame','Frame',['Plain','Copper','Silver','Gold']);
  chooseStyle('title','Player title',['Player',...data.badges]);
  update();wrap.append(save,make('h3','Achievements · '+data.badges.length+'/6'));
  for(const [badge,description,symbol] of [
    ['Flawless','Win or solve without a mistake','🎯'],['Speed Demon','Solve in under 3 minutes','⚡'],
    ['Unstoppable','Win 5 duels in a row','🔥'],['Mastermind','Solve an Extreme puzzle','🧠'],
    ['Perfect Team','Finish 10 Co-op puzzles','🤝'],['Champion','Win a tournament','🏆']]){
    const earned=data.badges.includes(badge);
    const item=make('div','','badgeCard'+(earned?' earned':''));
    const label=make('strong',badge);label.append(make('small',description));
    item.append(make('span',symbol),label,make('small',earned?'✓':'Locked'));wrap.append(item);
  }
  content.replaceChildren(wrap);
}
async function versus(friend){
  const body=sheet('You vs '+friend.name),list=make('div','','skeleton');
  body.append(list);
  try{
    const rows=await playerAPI('versus',{code:friend.code});
    list.className='';
    const wins=rows.filter(r=>r.outcome==='Won').length,losses=rows.filter(r=>r.outcome==='Lost').length;
    list.append(make('h3',wins+' wins · '+losses+' losses · '+(rows.length-wins-losses)+' draws'));
    if(!rows.length)list.append(make('p','Play a duel or Tile Rush together to start your record.'));
    for(const r of rows){
      const row=make('div',r.mode+' · '+r.level,'historyLine');
      row.append(make('strong',r.outcome),make('small',new Date(r.ended).toLocaleDateString()));list.append(row);
    }
  }catch(e){list.className='';list.textContent=e.message;}
}
function openDaily(day){
  if(!navigator.onLine)return;
  const saved=localStorage.getItem(resumeSlot()+':daily:'+day);
  if(saved){sessionStorage.setItem('duel-continue',saved);location.search=saved;return;}
  createRoom(true,'',false,false,'&daily=1');
}
const utcDay=()=>new Date().toISOString().slice(0,10);
$('todayLabel').textContent=new Date().toLocaleDateString('en',{day:'numeric',month:'short',timeZone:'UTC'});
$('dailyOpen').onclick=async()=>{
  const body=sheet('Daily challenge'),wrap=make('div','','skeleton');
  body.append(wrap);
  const member=localStorage.getItem('sudoku-login');
  let data={day:utcDay(),calendar:[],leaders:[]};
  if(member){
    try{data=await playerAPI('daily');}catch(e){wrap.className='';wrap.textContent='Connect and sign in to load your daily puzzle.';return;}
  }
  const {day,leaders,calendar}=data;
  const date=new Date(day+'T00:00:00Z'),weekend=[0,6].includes(date.getUTCDay());
  const done=calendar.some(r=>r.day===day);
  wrap.className='daily';
  wrap.append(make('h3',weekend?'Weekend special · Hard':'Today · Medium'),make('p','One puzzle for everyone. Resets at midnight UTC. Your first finish counts.'));
  const play=action(done?'Completed ✓':localStorage.getItem(resumeSlot()+':daily:'+day)?'Continue challenge':'Play today’s puzzle',()=>openDaily(day),'primary');
  play.disabled=done||!navigator.onLine;wrap.append(play);
  if(!member)wrap.append(make('p','Sign in through Profile to collect medals and compare times with friends.'));
  const month=day.slice(0,7);
  date.setUTCDate(1);
  const grid=make('div','','calendar');
  for(const d of ['M','T','W','T','F','S','S'])grid.append(make('small',d));
  for(let i=0;i<(date.getUTCDay()+6)%7;i++)grid.append(make('span'));
  while(date.toISOString().startsWith(month)){
    const iso=date.toISOString().slice(0,10),entry=calendar.find(c=>c.day===iso);
    const cell=make('span',date.getUTCDate(),iso===day?'today':'');
    if(entry){cell.classList.add('medalled');cell.append(make('small',entry.mistakes?'🥈':'🥇'));}
    grid.append(cell);date.setUTCDate(date.getUTCDate()+1);
  }
  wrap.append(make('h3',new Date(day).toLocaleDateString('en',{month:'long',year:'numeric',timeZone:'UTC'})),grid,make('small','🥇 No mistakes     🥈 Completed'),make('h3','Friends today'));
  if(!leaders.length)wrap.append(make('p','No finishes yet.'));
  leaders.forEach((r,i)=>{
    const row=make('div',(i+1)+'. '+(r.self?'You':r.name),'historyLine');
    row.append(make('strong',formatTime(Math.floor(r.solve/1000))),make('small',r.mistakes+' mistakes'));wrap.append(row);
  });
};

let heldDigit=0,holdTimer,skipTap=false;
function lockDigit(d){
  heldDigit=d;
  Array.from($('pad').children).forEach((key,i)=>key.classList.toggle('locked',i+1===d));
}
function tapDigit(d){
  if(skipTap){skipTap=false;return;}
  if(heldDigit)lockDigit(heldDigit===d?0:d);
  else move(d,true);
}
Array.from($('pad').children).forEach((key,i)=>{
  key.onpointerdown=()=>{
    clearTimeout(holdTimer);skipTap=false;
    holdTimer=setTimeout(()=>{if(!key.disabled){skipTap=true;lockDigit(heldDigit===i+1?0:i+1);vibrate(20);}},420);
  };
  key.onpointercancel=key.onpointerleave=key.onpointerup=()=>clearTimeout(holdTimer);
  key.oncontextmenu=e=>e.preventDefault();
});
function smartHint(){
  const board=state.board.map((v,i)=>state.wrong[i]?0:v);
  const blanks=board.flatMap((v,i)=>v?[]:[i]);
  const options=blanks.map(i=>({i,digits:[1,2,3,4,5,6,7,8,9].filter(d=>!board.some((n,j)=>n===d&&highlightsTile(i,j)))}));
  const pos=i=>'Row '+(Math.floor(i/9)+1)+', column '+(i%9+1);
  function hint(i,text){choose(i);return pos(i)+'. '+text;}
  for(const {i,digits} of options)if(digits.length===1)return hint(i,'The row, column and block already contain every digit except '+digits[0]+'.');
  for(const {i,digits} of options)for(const d of digits)for(const [unit,group] of [
    ['row',j=>Math.floor(j/9)],['column',j=>j%9],['block',j=>3*Math.floor(j/27)+Math.floor(j%9/3)]]){
    if(!options.some(o=>o.i!==i&&group(i)===group(o.i)&&o.digits.includes(d)))
      return hint(i,'Every other open tile in this '+unit+' is ruled out for '+d+'. Only this tile can hold it.');
  }
  const best=options.sort((a,b)=>a.digits.length-b.digits.length)[0];
  return best?hint(best.i,'Try pencil notes. Only '+best.digits.join(', ')+' fit the visible clues here. Compare them with nearby tiles.'):'Puzzle complete.';
}
let reactTimer;
function showReaction({icon,name}){
  const node=$('reaction');node.hidden=false;node.textContent=name+'  '+icon;
  if(!reduced())node.animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'0'}],220);
  clearTimeout(reactTimer);reactTimer=setTimeout(()=>node.hidden=true,2200);
}
function audience(){
  const box=$('audience');if(!box)return;
  const toggle=action(state.audience?'Stop sharing':'Allow spectators',()=>send({type:'audience',enabled:!state.audience}));
  box.replaceChildren(make('h3','Spectators'),make('p','Both players must agree. Anyone with the watch link can see both boards until this match ends or either player stops sharing.'),toggle);
  if(state.ticket)box.append(action('Copy watch link',async e=>{
    const button=e.currentTarget;
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('watch',room);url.searchParams.set('ticket',state.ticket);
    try{await navigator.clipboard.writeText(url.href);button.textContent='Copied ✓';}
    catch{box.append(make('p',url.href));}
  },'primary'));
  else if(state.audience)box.append(make('p','Waiting for the other player to allow spectators.'));
}
$('playOptions').onclick=()=>{
  const body=sheet('Game options');
  if(matchMedia('(orientation:landscape) and (any-pointer:coarse)').matches){
    if(!$('seriesScore').hidden)body.append(make('p',$('seriesScore').textContent));
    const bell=$('activityBell');
    if(!bell.hidden)body.append(action(bell.getAttribute('aria-label'),()=>{
      $('sheet').close();
      bell.click();
    }));
  }
  if((state.solo && !state.daily) || state.coop){
    body.append(action('Get a hint',()=>{
      const text=smartHint();$('sheet').close();showReaction({name:text,icon:''});
      clearTimeout(reactTimer);reactTimer=setTimeout(()=>$('reaction').hidden=true,7500);
    },'primary'));
  }
  if(!state.solo){
    const row=make('div','','reactRow');
    for(const icon of ['👏','🤝','🔥','😮','👍'])row.append(action(icon,()=>{send({type:'react',icon});$('sheet').close();}));
    body.append(make('h3','Quick reaction'),row);
  }
  body.append(make('p','Hold a digit to lock it, then tap tiles to fill them. Tap the locked digit to release it.'),option('focus','Focus mode'),option('counts','Remaining digits'));
  if(!state.shared)body.append(option('clean','Auto-remove pencil notes',true));
  if(!state.solo&&!state.tournament){const box=make('div');box.id='audience';body.append(box);audience();}
};
let lastPresence,lastMusic,lastTicket,lastRound;
function gameExtras(s){
  const playing=!!s.board && s.winner===null && !s.tournament?.votes && !s.tournament?.out;
  if(lastPresence!==playing){lastPresence=playing;document.dispatchEvent(new Event('presence'));}
  if(lastMusic!==!!(s.pause||s.winner!=null)){lastMusic=!!(s.pause||s.winner!=null);music();}
  if(lastRound!==s.round || heldDigit && $('pad').children[heldDigit-1].classList.contains('complete'))lockDigit(0);
  lastRound=s.round;
  $('playOptions').hidden=!playing;
  const score=$('seriesScore');
  score.hidden=!s.series||!playing;
  if(s.series)score.textContent='Series '+s.series[s.seat]+'–'+s.series[1-s.seat];
  if(!playing&&$('sheet').open&&$('sheetTitle').textContent==='Game options')$('sheet').close();
  if(lastTicket!==String(s.audience)+s.ticket){lastTicket=String(s.audience)+s.ticket;audience();}
  if(s.daily){
    const slot=resumeSlot()+':daily:'+s.daily;
    if(playing)localStorage.setItem(slot,location.search);
    else localStorage.removeItem(slot);
  }
}
function miniBoard(name,values,active=-1){
  const card=make('div','','miniCard'),grid=make('div','','miniGrid');
  card.append(make('strong',name),grid);
  values.forEach((v,i)=>grid.append(make('span',v||'',active===i?'latest':'')));
  return card;
}
function watchMatch(){
  const body=sheet('Watching live'),url=new URL(window.SUDOKU_SERVER||location.origin);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';url.pathname='/room/'+encodeURIComponent(params.get('watch'));
  const ws=new WebSocket(url);
  body.append(make('p','Connecting…'));
  ws.onopen=()=>ws.send(JSON.stringify({type:'watch',ticket:params.get('ticket')}));
  ws.onmessage=e=>{
    const msg=JSON.parse(e.data);
    if(msg.type!=='spectate')return;
    if(!msg.players[0].board){body.textContent=msg.paused?'Game paused':'Waiting for the next move…';return;}
    const pair=make('div','','pair');
    msg.players.forEach(p=>pair.append(miniBoard(p.name+' · '+p.filled,p.board)));
    body.replaceChildren(pair);
    if(msg.ended){$('sheetTitle').textContent='Match complete';ws.close();}
  };
  ws.onclose=()=>{if($('sheetTitle').textContent==='Watching live')body.textContent='This watch link is unavailable or sharing has ended.';};
  $('sheet').addEventListener('close',()=>{ws.close();history.replaceState(null,'',location.pathname);},{once:true});
}
if(params.has('watch')&&!room)watchMatch();
function replay(s){
  const body=sheet('Match replay'),pair=make('div','','pair'),controls=make('div','','playback');
  let elapsed=0,rate=4,last=performance.now(),playing=true,frame,drawn=-1;
  const end=Math.max(1,s.end-s.start,s.replay.at(-1)[0]),seek=make('input'),time=make('strong');
  seek.type='range';seek.min=0;seek.max=end;seek.setAttribute('aria-label','Replay position');
  const play=action('Pause',()=>{if(elapsed>=end)elapsed=0;playing=!playing;});
  seek.oninput=()=>{elapsed=Number(seek.value);};
  const speed=action('4×',()=>{rate=({1:2,2:4,4:8,8:16,16:1})[rate];speed.textContent=rate+'×';});
  controls.append(play,time,speed);body.append(pair,seek,controls);
  function paint(t){
    if(playing)elapsed=Math.min(end,elapsed+(t-last)*rate);
    last=t;
    if(elapsed>=end)playing=false;
    play.textContent=playing?'Pause':elapsed>=end?'Restart':'Play';
    seek.value=elapsed;time.textContent=formatTime(Math.floor(elapsed/1000));
    const steps=s.replay.filter(r=>r[0]<=elapsed);
    if(steps.length!==drawn){
      drawn=steps.length;pair.replaceChildren();
      for(const seat of s.solo?[s.seat]:[s.seat,1-s.seat]){
        const board=[...s.clues];let active=-1;
        for(const [,who,i,d,correct] of steps)if(who===seat||correct&&(s.shared||s.coop)){board[i]=d;active=i;}
        pair.append(miniBoard(seat===s.seat?'You':s.coop?'Partner':'Opponent',board,active));
      }
    }
    frame=requestAnimationFrame(paint);
  }
  frame=requestAnimationFrame(paint);
  $('sheet').addEventListener('close',()=>cancelAnimationFrame(frame),{once:true});
}
function finishExtras(s,won){
  const reward=$('reward');reward.replaceChildren();
  $('replayOpen').hidden=!s.replay?.length;
  $('replayOpen').onclick=()=>replay(s);
  if(s.daily)$('rematch').textContent='Play regular solo';
  if(s.series)$('resultTime').append(make('strong','Series · '+s.series[s.seat]+' – '+s.series[1-s.seat]));
  if(!s.coop){
    const row=make('tr');row.append(make('th','Accuracy'));
    for(const seat of s.solo?[s.seat]:[s.seat,1-s.seat]){
      const {filled,mistakes}=s.stats[seat];
      row.append(make('td',filled+mistakes?Math.round(100*filled/(filled+mistakes))+'%':'—'));
    }
    $('stats').append(row);
  }
  if(won&&!reduced()){
    for(let i=0;i<32;i++){
      const dot=make('i','','confetti');
      dot.style.left=Math.random()*100+'%';dot.style.background=['#ffc747','#55c4ff','#fe7096','#52d8a6'][i%4];
      $('result').append(dot);
      dot.animate([{transform:'translateY(0)'},{transform:'translateY(65vh) rotate(540deg)',opacity:0}],{duration:1300+Math.random()*800,delay:Math.random()*250,fill:'both'}).onfinish=()=>dot.remove();
    }
  }
  if(!localStorage.getItem('sudoku-login')||params.has('practice')||params.has('offline')||s.coop&&!won)return;
  const line=make('div','','skeleton');reward.append(line);
  (async()=>{
    for(const delay of [400,900,1800,3000]){
      await new Promise(resolve=>setTimeout(resolve,delay));
      if(!line.isConnected || state.end!==s.end)return;
      const data=await playerAPI('progress',{ended:s.end});
      if(!data.reward)continue;
      line.className='rewardLine';
      const {xp,record,badges}=data.reward;
      if(xp)line.append(make('strong','+'+xp+' XP'));
      if(record)line.append(make('strong','New personal best!'));
      for(const b of badges)line.append(make('strong','★ '+b));
      line.append(meter(data));return;
    }
    line.remove();
  })().catch(()=>line.remove());
}

// Use the same rules as the Worker but keep offline games entirely on this device.
function localBoard(){
  const slot=resumeSlot()+':offline:'+room;
  const adapter={readyState:0,close(){this.readyState=3;}};
  import('./engine.mjs').then(({newRace,join,change,snapshot})=>{
    let game=JSON.parse(localStorage.getItem(slot)||'null');
    adapter.send=raw=>{
      const a=JSON.parse(raw),t=Date.now();
      if(!game){
        game=newRace(a.level);game.start=t;game.solo=true;join(game,a.key);
      }
      const applied=!['join','sync'].includes(a.type)&&change(game,0,a,t);
      if(applied||a.type==='join')localStorage.setItem(slot,JSON.stringify(game));
      const data=JSON.stringify({...snapshot(game,0,t),ack:a.id,applied});
      queueMicrotask(()=>adapter.onmessage({data}));
    };
    adapter.readyState=1;adapter.onopen();
  }).catch(()=>{screen('home');status('Connect once to download offline puzzles.');});
  return adapter;
}
const offlineButton=action('Play offline',()=>createRoom(true,'',false,false,'&offline=1'),'alt offlineButton');
offlineButton.title='Saved on this device only. No XP or rankings.';
$('makeRoom').after(offlineButton);
const localSave=localStorage.getItem(resumeSlot()+':local');
if(localSave){
  offlineButton.after(action('Resume offline',()=>{sessionStorage.setItem('duel-continue',localSave);location.search=localSave;},'alt offlineButton'));
  offlineButton.onclick=()=>{
    const body=sheet('Replace offline puzzle?');
    body.append(make('p','Starting a new offline puzzle replaces the one saved on this device.'),
      action('Start new puzzle',()=>createRoom(true,'',false,false,'&offline=1'),'primary'));
  };
}
if(!navigator.onLine){
  $('makeRoom').addEventListener('click',e=>{
    if($('challengeTabs').hidden){e.stopImmediatePropagation();offlineButton.click();}
  },true);
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
