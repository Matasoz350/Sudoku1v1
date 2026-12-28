'use strict';
const rootUI=document.documentElement;
const reduced=()=>rootUI.classList.contains('still')||matchMedia('(prefers-reduced-motion: reduce)').matches;
const enabled=(key,fallback=false)=>(localStorage.getItem('duel-'+key)??(fallback?'on':'off'))==='on';
const make=(tag,text='',cls='')=>{
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;return node;
};
// Fixed vector artwork only. Player names and other dynamic labels stay text.
const rewardArt = {
  cup: '<path fill="none" stroke="#bc650b" stroke-width="3" d="M8 7H3v3q0 7 9 7m12-10h5v3q0 7-9 7"/><path fill="#b85d09" d="M14 18h4v6l5 2v3H9v-3l5-2z"/><path fill="#f49609" d="M7 4h18v7a9 10 0 0 1-18 0z"/><path fill="#ffca37" d="M7 4h15v6q0 9-9 9-6-2-6-9z"/><path fill="#fff5bf" d="M16 6l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-2-3.6 2 .7-4-2.9-2.8 4-.6z"/><path stroke="#e57c06" stroke-width="3" d="M7 4h18M10 26h12"/>',
  target: '<circle cx="15" cy="17" r="13" fill="#ff5466"/><circle cx="15" cy="17" r="8" fill="none" stroke="#fff" stroke-width="3"/><circle cx="15" cy="17" r="3" fill="#fff"/><path d="M15 17 26 6" stroke="#253158" stroke-width="2.5"/><path fill="#20d4cc" d="M21 11V6l5-5v5h5l-5 5z"/>',
  bolt: '<path fill="#f78a04" d="M13 2h13l-7 11h9L10 31l3-12H4z"/><path fill="#ffda48" d="M13 2h10l-8 12h9L11 27l4-10H5z"/><path d="M15 5h4l-9 9z" fill="#fff7ac"/>',
  flame: '<path fill="#ff583c" d="M15 1c1 9-9 10-9 17l-2-3C1 36 31 35 28 16l-2-6-3 5C23 8 19 3 15 1Z"/><path fill="#ffab23" d="M16 10c0 6-8 9-6 15 3 8 16 5 13-6l-2 2c0-4-2-8-5-11Z"/><path fill="#ffed87" d="M16 20c-1 3-5 6-2 9s9-2 2-9Z"/>',
  mind: '<path fill="#ad86ff" d="M2 12 9 4h14l7 8-14 17z"/><path fill="#7355ed" d="M2 12h28L16 29z"/><path fill="#e1ceff" d="M9 4h14l-7 8z"/><path fill="#b8a5ff" d="M9 12h14l-7 17z"/><path fill="#fff" d="m23 1 1.7 4.3L29 7l-4.3 1.7L23 13l-1.7-4.3L17 7l4.3-1.7z"/>',
  team: '<path stroke="#15bdac" stroke-width="5" fill="none" d="M14 11a7 7 0 0 0-10 10l5 5a7 7 0 0 0 10-10"/><path stroke="#6b99ff" stroke-width="5" fill="none" d="M18 21a7 7 0 0 0 10-10l-5-5a7 7 0 0 0-10 10"/>',
  clap: '<path fill="#f68d23" d="m4 18 2-10q2-3 3 0l-1 7 3-11q2-2 3 1l-2 13 3 9Q3 27 4 18Z"/><path fill="#ffc342" d="M10 26q-3-4 0-10l5-8q3-1 2 2l-3 7 7-10q3-1 2 2l-6 10 8-8q3-1 2 2l-7 9 6-5q3 0 1 3l-7 8q-5 5-10-2Z"/><path stroke="#ffba35" stroke-width="2" d="m21 3 1-2m4 5 3-2m-1 5 3-1"/>',
  wow: '<circle fill="#ffc13d" cx="16" cy="16" r="14"/><path stroke="#693617" stroke-width="3" d="M10 11v3m12-3v3"/><ellipse fill="#693617" cx="16" cy="22" rx="4" ry="5"/>',
  like: '<path fill="#ffc340" d="M9 13c6-4 6-11 9-11 4 0 3 6 1 10h8q4 0 2 5l-3 9q-1 3-5 3l-12-2Z"/><rect fill="#518aff" x="2" y="12" width="7" height="17" rx="2"/>',
  check: '<path stroke="currentColor" fill="none" stroke-width="4" d="m6 16 7 7L26 9"/>'
};
function gameIcon(key) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 32 32');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','gameIcon');
  svg.setAttribute('stroke-linecap','round');
  svg.innerHTML=rewardArt[key];
  return svg;
}
document.querySelector('[data-page="career"] .menu-icon').append(gameIcon('cup'));
const achievements=[
  ['Flawless',"Win or solve without a mistake",'target'],
  ['Speed Demon',"Solve in under 3 minutes",'bolt'],
  ['Unstoppable',"Win 5 duels in a row",'flame'],
  ['Mastermind',"Solve an Extreme puzzle",'mind'],
  ['Perfect Team',"Finish 10 Co-op puzzles",'team'],
  ['Champion',"Win a tournament",'cup']
];
// Preserve the reaction codes understood by existing clients and the Worker.
const reactions=[
  ['👏','clap',"Applause"],['🤝','team',"Teamwork"],['🔥','flame',"On fire"],
  ['😮','wow',"Wow"],['👍','like',"Thumbs up"]
];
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
function music(){
  boardAudio.music(enabled('music') && !document.hidden && !state?.pause && state?.winner == null);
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
  return [option('music',tr("Ambient music")),...(navigator.vibrate?[option('haptics',tr("Vibration"))]:[]),
    option('clean',tr("Auto-remove pencil notes"),true),option('counts',tr("Remaining digits")),
    option('focus',tr("Focus mode")),option('reduce',tr("Reduce motion"))];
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
  btn.title=tr(look.title);
}
function meter(data){
  const card=make('div','','xp');
  const bar=make('progress');bar.max=500;bar.value=data.xp%500;
  bar.setAttribute('aria-label',tr("Progress to next level"));
  const heading=make('strong',tr("Level {0}", data.level));
  heading.dataset.rewardLevel=data.level;
  card.append(heading,make('span',data.xp%500+' / 500 XP'),bar);
  return card;
}
function career(content,data,me,api){
  const wrap=make('div','','career');
  const look={avatar:'fox',frame:'Plain',title:'Player',...me.look};
  const preview=make('div','','identity'),icon=make('span','','face'),title=make('small');
  const name=make('strong',me.name);
  name.append(title);preview.append(icon,name);
  const streak=make('span',data.streak+tr(data.streak===1?" day":" days"),'streak');
  streak.prepend(gameIcon('flame'));
  preview.append(streak);
  wrap.append(preview,meter(data),make('p',tr("Earn 100 XP per win or solve, 20 extra for zero mistakes and 30 extra for the daily puzzle.")));
  function chooseStyle(key,heading,values){
    const list=make('div','','choices');
    for(const [index,value] of values.entries()){
      const btn=action(tr(value),()=>{
        look[key]=value;
        for(const b of list.children)b.setAttribute('aria-pressed',String(b===btn));
        update();
      });
      if(key==='avatar')drawFace(btn,value);
      btn.setAttribute('aria-label',tr(value));
      btn.setAttribute('aria-pressed',String(look[key]===value));
      if(key==='frame' && index>=data.level){btn.disabled=true;btn.append(' · '+tr('Level {0}',index+1));}
      list.append(btn);
    }
    wrap.append(make('h3',heading),list);
  }
  function update(){drawFace(icon,look.avatar);icon.dataset.frame=look.frame;title.textContent=tr(look.title);save.textContent=tr("Save style");}
  const save=action(tr("Save style"),async()=>{
    save.disabled=true;
    try{me.look=await api('look',look);setFace(me.look);save.textContent=tr("Saved ✓");}
    catch(e){save.textContent=tr(e.message);}finally{save.disabled=false;}
  },'primary');
  chooseStyle('avatar',tr("Avatar"),Object.keys(faces));
  chooseStyle('frame',tr("Frame"),['Plain','Copper','Silver','Gold']);
  chooseStyle('title',tr("Player title"),['Player',...data.badges]);
  update();wrap.append(save,make('h3',tr("Achievements · {0}/6", data.badges.length)));
  for(const [badge,description,symbol] of achievements){
    const earned=data.badges.includes(badge);
    const item=make('div','','badgeCard'+(earned?' earned':''));
    const label=make('strong',tr(badge));label.append(make('small',tr(description)));
    const status=make('small',earned?'':tr("Locked"));
    if(earned){status.setAttribute('aria-label',tr("Unlocked"));status.append(gameIcon('check'));}
    item.append(gameIcon(symbol),label,status);
    wrap.append(item);
  }
  content.replaceChildren(wrap);
}
async function versus(friend){
  const body=sheet(tr("You vs {0}", friend.name)),list=make('div','','skeleton');
  body.append(list);
  try{
    const rows=await playerAPI('versus',{code:friend.code});
    list.className='';
    const wins=rows.filter(r=>r.outcome==='Won').length,losses=rows.filter(r=>r.outcome==='Lost').length;
    list.append(make('h3',tr("{0} wins · {1} losses · {2} draws", wins, losses, rows.length-wins-losses)));
    if(!rows.length)list.append(make('p',tr("Play a duel or Tile Rush together to start your record.")));
    for(const r of rows){
      const row=make('div',tr(r.mode)+' · '+tr(r.level),'historyLine');
      row.append(make('strong',tr(r.outcome)),make('small',new Date(r.ended).toLocaleDateString(document.documentElement.lang)));list.append(row);
    }
  }catch(e){list.className='';list.textContent=tr(e.message);}
}
function openDaily(day){
  if(offlineOnly||!navigator.onLine)return;
  const saved=localStorage.getItem(resumeSlot()+':daily:'+day);
  if(saved){sessionStorage.setItem('duel-continue',saved);location.search=saved;return;}
  createRoom(true,'',false,false,'&daily=1');
}
const utcDay=()=>new Date().toISOString().slice(0,10);
function updateToday(){
  $('todayLabel').textContent=new Date().toLocaleDateString(document.documentElement.lang,{day:'numeric',month:'short',timeZone:'UTC'});
}
updateToday();
$('dailyOpen').onclick=async()=>{
  const body=sheet(tr("Daily challenge")),wrap=make('div','','skeleton');
  body.append(wrap);
  const member=localStorage.getItem('sudoku-login');
  let data={day:utcDay(),calendar:[],leaders:[]};
  if(member){
    try{data=await playerAPI('daily');}catch(e){wrap.className='';wrap.textContent=tr("Connect and sign in to load your daily puzzle.");return;}
  }
  const {day,leaders,calendar}=data;
  const date=new Date(day+'T00:00:00Z'),weekend=[0,6].includes(date.getUTCDay());
  const done=calendar.some(r=>r.day===day);
  wrap.className='daily';
  wrap.append(make('h3',weekend?tr("Weekend special · Hard"):tr("Today · Medium")),make('p',tr("One puzzle for everyone. Resets at midnight UTC. Your first finish counts.")));
  const play=action(done?tr("Completed"):localStorage.getItem(resumeSlot()+':daily:'+day)?tr("Continue challenge"):tr("Play today’s puzzle"),()=>openDaily(day),'primary');
  play.disabled=done||offlineOnly||!navigator.onLine;wrap.append(play);
  if(!member)wrap.append(make('p',tr("Sign in through Profile to collect medals and compare times with friends.")));
  const month=day.slice(0,7);
  date.setUTCDate(1);
  const grid=make('div','','calendar');
  const weekday=new Intl.DateTimeFormat(document.documentElement.lang,{weekday:'narrow',timeZone:'UTC'});
  for(let d=1;d<=7;d++)grid.append(make('small',weekday.format(Date.UTC(2024,0,d))));
  for(let i=0;i<(date.getUTCDay()+6)%7;i++)grid.append(make('span'));
  while(date.toISOString().startsWith(month)){
    const iso=date.toISOString().slice(0,10),entry=calendar.find(c=>c.day===iso);
    const cell=make('span',date.getUTCDate(),iso===day?'today':'');
    if(iso===day)cell.setAttribute('aria-current','date');
    if(entry){
      const tier=entry.mistakes?'silver':'gold';
      cell.classList.add('medalled',tier);
      cell.title=iso+' · '+(entry.mistakes?tr("Completed"):tr("No mistakes"));
      cell.setAttribute('role','img');
      cell.setAttribute('aria-label',cell.title);
    }
    grid.append(cell);date.setUTCDate(date.getUTCDate()+1);
  }
  const legend=make('div','','dayLegend');
  for(const [tier,label] of [['gold',tr("No mistakes")],['silver',tr("Completed")]]){
    const key=make('small',label);
    key.prepend(make('i','',tier));
    legend.append(key);
  }
  wrap.append(make('h3',new Date(day).toLocaleDateString(document.documentElement.lang,{month:'long',year:'numeric',timeZone:'UTC'})),grid,legend,make('h3',tr("Friends today")));
  if(!leaders.length)wrap.append(make('p',tr("No finishes yet.")));
  leaders.forEach((r,i)=>{
    const row=make('div',(i+1)+'. '+(r.self?tr("You"):r.name),'historyLine');
    row.append(make('strong',formatTime(Math.floor(r.solve/1000))),make('small',r.mistakes+(r.mistakes===1?tr(" mistake"):tr(" mistakes"))));wrap.append(row);
  });
};

let heldDigit=0,holdTimer,skipTap=false;
function lockDigit(d){
  heldDigit=d;
  keypadDigit=0;
  if(state?.board)highlightNotes(d||state.board[selected]);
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
  const pos=i=>tr("Row {0}, column {1}", Math.floor(i/9)+1, i%9+1);
  function hint(i,text){choose(i);return pos(i)+'. '+text;}
  for(const {i,digits} of options)if(digits.length===1)return hint(i,tr("The row, column and block already contain every digit except {0}.", digits[0]));
  for(const {i,digits} of options)for(const d of digits)for(const [unit,group] of [
    ['row',j=>Math.floor(j/9)],['column',j=>j%9],['block',j=>3*Math.floor(j/27)+Math.floor(j%9/3)]]){
    if(!options.some(o=>o.i!==i&&group(i)===group(o.i)&&o.digits.includes(d)))
      return hint(i,tr("Every other open tile in this {0} is ruled out for {1}. Only this tile can hold it.", tr(unit), d));
  }
  const best=options.sort((a,b)=>a.digits.length-b.digits.length)[0];
  return best?hint(best.i,tr("Try pencil notes. Only {0} fit the visible clues here. Compare them with nearby tiles.", best.digits.join(', '))):tr("Puzzle complete.");
}
let reactTimer;
function showReaction({icon,name}){
  const node=$('reaction');node.hidden=false;node.textContent=guestName(name);
  const reaction=reactions.find(([code])=>code===icon);
  if(reaction){
    const art=gameIcon(reaction[1]);
    art.removeAttribute('aria-hidden');
    art.setAttribute('role','img');
    art.setAttribute('aria-label',tr(reaction[2]));
    node.append(art);
  }
  if(!reduced())node.animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'0'}],220);
  clearTimeout(reactTimer);reactTimer=setTimeout(()=>node.hidden=true,2200);
}
function audience(){
  const box=$('audience');if(!box)return;
  const toggle=action(state.audience?tr("Stop sharing"):tr("Allow spectators"),()=>send({type:'audience',enabled:!state.audience}));
  box.replaceChildren(make('h3',tr("Spectators")),make('p',tr("Both players must agree. Anyone with the watch link can see both boards until this match ends or either player stops sharing.")),toggle);
  if(state.ticket)box.append(action(tr("Copy watch link"),async e=>{
    const button=e.currentTarget;
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('watch',room);url.searchParams.set('ticket',state.ticket);
    try{await navigator.clipboard.writeText(url.href);button.textContent=tr("Copied ✓");}
    catch{box.append(make('p',url.href));}
  },'primary'));
  else if(state.audience)box.append(make('p',tr("Waiting for the other player to allow spectators.")));
}
$('playOptions').onclick=()=>{
  const body=sheet(tr("Game options"));
  if(matchMedia('(orientation:landscape) and (any-pointer:coarse)').matches){
    if(!$('seriesScore').hidden)body.append(make('p',$('seriesScore').textContent));
    const bell=$('activityBell');
    if(!bell.hidden)body.append(action(bell.getAttribute('aria-label'),()=>{
      $('sheet').close();
      bell.click();
    }));
  }
  if((state.solo && !state.daily) || state.coop){
    body.append(action(tr("Get a hint"),()=>{
      const text=smartHint();$('sheet').close();showReaction({name:text,icon:''});
      clearTimeout(reactTimer);reactTimer=setTimeout(()=>$('reaction').hidden=true,7500);
    },'primary'));
  }
  if(!state.solo){
    const row=make('div','','reactRow');
    for(const [icon,key,label] of reactions){
      const button=action('',()=>{send({type:'react',icon});$('sheet').close();});
      button.setAttribute('aria-label',tr(label));
      button.title=tr(label);
      button.append(gameIcon(key));
      row.append(button);
    }
    body.append(make('h3',tr("Quick reaction")),row);
  }
  body.append(make('p',tr("Hold a digit to lock it, then tap tiles to fill them. Tap the locked digit to release it.")),option('focus',tr("Focus mode")),option('counts',tr("Remaining digits")));
  if(!state.shared)body.append(option('clean',tr("Auto-remove pencil notes"),true));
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
  if(s.series)score.textContent=tr("Series ")+s.series[s.seat]+'–'+s.series[1-s.seat];
  if(!playing&&$('sheet').open&&$('sheetTitle').textContent===tr("Game options"))$('sheet').close();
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
  const body=sheet(tr("Watching live")),url=new URL(window.SUDOKU_SERVER||location.origin);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';url.pathname='/room/'+encodeURIComponent(params.get('watch'));
  const ws=new WebSocket(url);
  body.append(make('p',tr("Connecting…")));
  ws.onopen=()=>ws.send(JSON.stringify({type:'watch',ticket:params.get('ticket')}));
  ws.onmessage=e=>{
    const msg=JSON.parse(e.data);
    if(msg.type!=='spectate')return;
    if(!msg.players[0].board){body.textContent=msg.paused?tr("Game paused"):tr("Waiting for the next move…");return;}
    const pair=make('div','','pair');
    msg.players.forEach(p=>pair.append(miniBoard(guestName(p.name)+' · '+p.filled,p.board)));
    body.replaceChildren(pair);
    if(msg.ended){$('sheetTitle').textContent=tr("Match complete");ws.close();}
  };
  ws.onclose=()=>{if($('sheetTitle').textContent===tr("Watching live"))body.textContent=tr("This watch link is unavailable or sharing has ended.");};
  $('sheet').addEventListener('close',()=>{ws.close();history.replaceState(null,'',location.pathname);},{once:true});
}
if(params.has('watch')&&!room)watchMatch();
function replay(s){
  const body=sheet(tr("Match replay")),pair=make('div','','pair'),controls=make('div','','playback');
  let elapsed=0,rate=4,last=performance.now(),playing=true,frame,drawn=-1;
  const end=Math.max(1,s.end-s.start,s.replay.at(-1)[0]),seek=make('input'),time=make('strong');
  seek.type='range';seek.min=0;seek.max=end;seek.setAttribute('aria-label',tr("Replay position"));
  const play=action(tr("Pause"),()=>{if(elapsed>=end)elapsed=0;playing=!playing;});
  seek.oninput=()=>{elapsed=Number(seek.value);};
  const speed=action('4×',()=>{rate=({1:2,2:4,4:8,8:16,16:1})[rate];speed.textContent=rate+'×';});
  controls.append(play,time,speed);body.append(pair,seek,controls);
  function paint(t){
    if(playing)elapsed=Math.min(end,elapsed+(t-last)*rate);
    last=t;
    if(elapsed>=end)playing=false;
    play.textContent=playing?tr("Pause"):elapsed>=end?tr("Restart"):tr("Play");
    seek.value=elapsed;time.textContent=formatTime(Math.floor(elapsed/1000));
    const steps=s.replay.filter(r=>r[0]<=elapsed);
    if(steps.length!==drawn){
      drawn=steps.length;pair.replaceChildren();
      for(const seat of s.solo?[s.seat]:[s.seat,1-s.seat]){
        const board=[...s.clues];let active=-1;
        for(const [,who,i,d,correct] of steps)if(who===seat||correct&&(s.shared||s.coop)){board[i]=d;active=i;}
        pair.append(miniBoard(seat===s.seat?tr("You"):s.coop?tr("Partner"):tr("Opponent"),board,active));
      }
    }
    frame=requestAnimationFrame(paint);
  }
  frame=requestAnimationFrame(paint);
  $('sheet').addEventListener('close',()=>cancelAnimationFrame(frame),{once:true});
}
function resultDetails(s){
  if(s.series)$('resultTime').append(make('strong',tr("Series · ")+s.series[s.seat]+' – '+s.series[1-s.seat]));
  if(!s.coop){
    const row=make('tr');row.append(make('th',tr("Accuracy")));
    for(const seat of s.solo?[s.seat]:[s.seat,1-s.seat]){
      const {filled,mistakes}=s.stats[seat];
      row.append(make('td',filled+mistakes?Math.round(100*filled/(filled+mistakes))+'%':'—'));
    }
    $('stats').append(row);
  }
  for(const node of $('reward').querySelectorAll('[data-reward-label]')){
    node.lastChild.textContent=tr(node.dataset.rewardLabel);
  }
  const level=$('reward').querySelector('[data-reward-level]');
  if(level)level.textContent=tr('Level {0}',level.dataset.rewardLevel);
}
function finishExtras(s,won){
  const reward=$('reward');reward.replaceChildren();
  $('replayOpen').hidden=!s.replay?.length;
  $('replayOpen').onclick=()=>replay(s);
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
      if(record){
        const best=make('strong',tr('New personal best!'));
        best.dataset.rewardLabel='New personal best!';
        line.append(best);
      }
      for(const b of badges){
        const award=make('strong',tr(b));
        award.dataset.rewardLabel=b;
        award.prepend(gameIcon(achievements.find(([name])=>name===b)?.[2] || 'cup'));
        line.append(award);
      }
      line.append(meter(data));return;
    }
    line.remove();
  })().catch(()=>line.remove());
}

// An import uses a local room. Only its puzzle data goes into storage.
function startScan(clues,solution){
  const id=crypto.randomUUID();
  localStorage.setItem(resumeSlot()+':offline:'+id,JSON.stringify({
    clues,solution,level:'Scanned',solo:true,players:[],pause:null,start:0,end:0,winner:null
  }));
  location.search='?room='+id+'&solo=1&offline=1&scan=1';
}
$('scanOpen').onclick=async()=>{
  const body=sheet(tr('Scan puzzle')),loading=make('p',tr('Loading…'));
  body.append(loading);
  try{
    const {openScanner}=await import('./scan-ui.mjs');
    if($('sheet').open&&body.contains(loading)){
      openScanner({dialog:$('sheet'),body,title:$('sheetTitle'),tr,startScan,
        hasSave:()=>!!soloSave(resumeSlot()+':local')});
    }
  }catch{loading.textContent=tr('Connect once to download offline puzzles.');}
};

// Use the same rules as the Worker but keep offline games entirely on this device.
function localBoard(){
  const slot=resumeSlot()+':offline:'+room;
  const adapter={readyState:0,close(){this.readyState=3;}};
  import('./engine.mjs').then(({newRace,join,change,snapshot})=>{
    let game=JSON.parse(localStorage.getItem(slot)||'null');
    if(params.has('scan')&&!game){
      forgetCurrentRoom();
      location.replace('./?setup=offline');
      return;
    }
    adapter.send=raw=>{
      const a=JSON.parse(raw),t=Date.now();
      if(!game)game=newRace(a.level);
      if(!game.start){game.start=t;game.solo=true;join(game,a.key);}
      const applied=!['join','sync'].includes(a.type)&&change(game,0,a,t);
      if(applied||a.type==='join')localStorage.setItem(slot,JSON.stringify(game));
      const data=JSON.stringify({...snapshot(game,0,t),ack:a.id,applied});
      queueMicrotask(()=>adapter.onmessage({data}));
    };
    adapter.readyState=1;adapter.onopen();
  }).catch(()=>{screen('home');status(tr("Connect once to download offline puzzles."));});
  return adapter;
}
const offlineButton=action(tr("Play offline"),()=>createRoom(true,'',false,false,'&offline=1'),'alt offlineButton');
offlineButton.title=tr("Saved on this device only. No XP or rankings.");
$('makeRoom').after(offlineButton);
window.addEventListener('duel-language',()=>{
  updateToday();
  offlineButton.textContent=tr('Play offline');
  offlineButton.title=tr('Saved on this device only. No XP or rankings.');
  if(!$('challenge').hidden){
    const solo=$('challengeTabs').hidden;
    $('setupTitle').textContent=tr(solo?'Solo Sudoku':'Challenge a friend');
    if(solo)$('makeRoom').textContent=offlineOnly?tr('Play offline'):tr('Start puzzle');
    else challengeTab(...['tournamentTab','sharedTab','coopTab'].map(id=>$(id).getAttribute('aria-pressed')==='true'));
  }
});
const localSave=soloSave(resumeSlot()+':local');
if(localSave){
  const resumeOffline=action(tr("Resume offline"),()=>{sessionStorage.setItem('duel-continue',localSave);location.search=localSave;},'alt offlineButton');
  offlineButton.after(resumeOffline);
  window.addEventListener('duel-language',()=>resumeOffline.textContent=tr('Resume offline'));
  offlineButton.onclick=()=>{
    const body=sheet(tr("Replace offline puzzle?"));
    body.append(make('p',tr("Starting a new offline puzzle replaces the one saved on this device.")),
      action(tr("Start new puzzle"),()=>createRoom(true,'',false,false,'&offline=1'),'primary'));
  };
}
// The browser can report "online" even when Wi-Fi cannot reach the game.
// This is a menu preference only. Never convert a cloud board into a local one.
function setOfflineMode(value){
  const changed=offlineOnly!==value;
  offlineOnly=value;
  rootUI.classList.toggle('offline',value);
  $('offlineNotice').hidden=!value;
  for(const id of ['create','openCodeEntry','dailyOpen','activityBell'])$(id).disabled=value;
  offlineButton.hidden=value;
  if(value&&$('joinDialog').open)closeCodeEntry();
  if(!$('challenge').hidden){
    if($('challengeTabs').hidden)$('makeRoom').textContent=value?tr("Play offline"):tr("Start puzzle");
    else if(value)screen('home');
  }
  showContinue();
  if(changed)window.dispatchEvent(new Event('duel-connection'));
}

function checkConnection(){
  if(room||localOnly)return;
  if(!navigator.onLine){
    checkingConnection?.controller.abort();
    checkingConnection=null;
    setOfflineMode(true);
    return;
  }
  if(checkingConnection||document.hidden)return;
  const controller=new AbortController();
  const probe=checkingConnection={controller};
  // HEAD bypasses the static cache. Do not fetch a puzzle or wait for login.
  const timeout=setTimeout(()=>controller.abort(),1800);
  probe.ready=fetch('./sw.js',{method:'HEAD',cache:'no-store',signal:controller.signal})
    .then(response=>{
      if(checkingConnection===probe)
        setOfflineMode(!response.ok||!/(java|ecma)script/i.test(response.headers.get('content-type')));
    })
    .catch(()=>{if(checkingConnection===probe)setOfflineMode(true);})
    .finally(()=>{
      clearTimeout(timeout);
      if(checkingConnection===probe)checkingConnection=null;
    });
}
if(!room){
  if(offlineOnly)setOfflineMode(true);
  if(!localOnly){
    window.addEventListener('offline',checkConnection);
    window.addEventListener('online',()=>{if(offlineOnly)checkConnection();});
    document.addEventListener('DOMContentLoaded',checkConnection,{once:true});
    window.addEventListener('pageshow',event=>{if(event.persisted)checkConnection();});
    document.addEventListener('visibilitychange',checkConnection);
    // Retry weak connections even if the device stays connected to Wi-Fi.
    setInterval(()=>{if(offlineOnly&&navigator.onLine)checkConnection();},12000);
  }
}
