(() => {
  if (/iPhone/.test(navigator.userAgent)) document.documentElement.classList.add('iphone');
  const panel=$('profilePanel'), content=$('profileContent'), status=$('profileStatus');
  let me, section='stats', backClosesActivity=false, inviting=false, revision=0;
  const key=()=>localStorage.getItem('sudoku-login');
  const welcome=$('welcome'), welcomeSeen='duel-welcome-seen';
  const memberPages=new Set(['account','stats','friends','invites','career']);
  let directAuth=false;
  function accountAccess(){
    const signedIn=!!key();
    $('accountLinks').hidden=$('profileAccess').hidden=offlineOnly||signedIn;
    for(const button of panel.querySelectorAll('[data-page]')){
      if(memberPages.has(button.dataset.page))button.disabled=offlineOnly||!signedIn;
    }
    if((signedIn||offlineOnly)&&welcome.open)welcome.close();
    if(signedIn&&!localStorage.getItem(welcomeSeen))localStorage.setItem(welcomeSeen,'1');
  }
  // The earlier menu listener starts the reachability check. Never block startup
  // or put a delayed dialog over a game, an invitation or another open panel.
  document.addEventListener('DOMContentLoaded',async()=>{
    if(room||params.has('setup')||offlineOnly||key()||localStorage.getItem(welcomeSeen))return;
    await checkingConnection?.ready;
    if(offlineOnly||key()||document.hidden||$('home').hidden||document.querySelector('dialog[open]'))return;
    if(localStorage.getItem(welcomeSeen))return;
    welcome.showModal();
    localStorage.setItem(welcomeSeen,'1');
  },{once:true});
  $('playGuest').onclick=()=>welcome.close();
  function startAccount(signin,fromProfile=false){
    if(welcome.open)welcome.close();
    if(offlineOnly||key())return;
    // A home shortcut may be tapped while the first connection check is pending.
    localStorage.setItem(welcomeSeen,'1');
    authTab(signin);
    return run(()=>fromProfile?show('account'):open(false,'account',true));
  }
  $('profileSignIn').onclick=()=>startAccount(true,true);
  $('profileSignUp').onclick=()=>startAccount(false,true);
  $('homeSignUp').onclick=$('welcomeSignUp').onclick=()=>startAccount(false);
  $('homeSignIn').onclick=$('welcomeSignIn').onclick=()=>startAccount(true);
  accountAccess();
  async function api(path,data={},token=key(),signal) {
    if(offlineOnly)throw new Error(tr("Offline solo"));
    const response=await fetch('/api/'+path,{signal,method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)});
    const result=await response.json();
    if(!response.ok) throw new Error(result.error||tr("Please try again."));
    return result;
  }
  window.playerAPI=api;
  let stream,retry,expiry,activityRevision=0;
  function badge(count) {
    $('activityBadge').hidden=!count;
    $('activityBell').setAttribute('aria-label',count?tr("Activity, {0} pending", count):tr("Activity"));
  }
  const banner=$('activityBanner');
  const accept=$('activityAccept'), decline=$('activityDecline');
  let bannerToken, currentActivity, responding=false;
  let pendingActivity=new Map();
  function showActivityBanner() {
    if(responding) return;
    if(document.hidden || document.querySelector('dialog[open]')) {
      banner.hidden=true;
      return;
    }
    const next=pendingActivity.get(currentActivity?.id) || pendingActivity.values().next().value;
    if(!next || next!==currentActivity) banner.hidden=true;
    currentActivity=next;
    if(!next || !banner.hidden) return;
    $('activitySender').textContent=next.name;
    $('activityMessage').textContent=next.room ? tr("Invited you to {0}", tr(next.mode)) : tr("Sent you a friend request");
    accept.textContent=next.room ? tr("Join") : tr("Accept");
    $('activityError').textContent='';
    banner.hidden=false;
  }
  function updateActivity(data) {
    const items=[
      ...data.invites.map(invite=>({...invite,id:'invite:'+invite.room})),
      ...data.requests.map(request=>({...request,id:'request:'+request.code}))
    ];
    pendingActivity=new Map(items.map(item=>[item.id,item]));
    badge(items.length);
    // Keep the visible banner steady when the activity list refreshes.
    if(currentActivity && pendingActivity.has(currentActivity.id))
      currentActivity=pendingActivity.get(currentActivity.id);
    showActivityBanner();
  }
  async function respond(approved) {
    if(responding || !currentActivity) return;
    const item=currentActivity, token=bannerToken;
    const path=item.room ? 'dismiss' : approved ? 'accept' : 'remove';
    const payload=item.room ? {room:item.room} : {code:item.code};
    let joining=false;
    responding=accept.disabled=decline.disabled=true;
    $('activityError').textContent='';
    try {
      await api(path,payload,token);
      if(token!==key()) return;
      pendingActivity.delete(item.id);
      badge(pendingActivity.size);
      if(!banner.hidden && !reduced()) {
        const exit=banner.animate([{transform:'translateY(0)'},{transform:'translateY(calc(-100% - 5rem))'}],
          {duration:220,easing:'ease-in',fill:'forwards'});
        await exit.finished;
        banner.hidden=true;
        exit.cancel();
      }
      if(token!==key()) return;
      pendingActivity.delete(item.id);
      badge(pendingActivity.size);
      banner.hidden=true;
      currentActivity=undefined;
      if(item.room && approved) {
        joining=true;
        location.search='?room='+encodeURIComponent(item.room);
      }
    } catch(error) {
      if(token===key()) $('activityError').textContent=tr(error.message);
    } finally {
      responding=accept.disabled=decline.disabled=false;
      if(!joining) showActivityBanner();
    }
  }
  accept.onclick=()=>respond(true);
  decline.onclick=()=>respond(false);
  const dialogs=new MutationObserver(showActivityBanner);
  for(const dialog of document.querySelectorAll('dialog'))
    dialogs.observe(dialog,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',showActivityBanner);

  async function refreshActivity(token) {
    const version=++activityRevision;
    const data=await api('activity',{},token);
    if(version!==activityRevision || token!==key()) return;
    updateActivity(data);
    clearTimeout(expiry);
    if(data.invites.length) expiry=setTimeout(()=>refreshActivity(token).catch(()=>{}),Math.max(1,Math.min(...data.invites.map(i=>i.expires))-Date.now()+100));
    if(panel.open && me && section==='invites') await show('invites',null,data);
  }
  let connected=false, handshake, lastFallback=0;
  function reportPresence() {
    if(connected && stream?.readyState===1) {
      stream.send(state?.board && state.winner===null?'playing':'available');
    }
  }
  function backupPresence() {
    if(connected || !key() || document.hidden || !navigator.onLine || Date.now()-lastFallback<15000) return;
    lastFallback=Date.now();
    api('presence').catch(()=>{});
  }
  function connectActivity() {
    refreshContinue();
    activityRevision++;
    clearTimeout(retry);clearTimeout(expiry);clearTimeout(handshake);
    connected=false;
    if(stream){stream.onclose=null;stream.close();stream=null;}
    const token=key();
    $('activityBell').hidden=!token;
    if(token!==bannerToken) {
      bannerToken=token;
      lastFallback=0;
      pendingActivity.clear();
      currentActivity=undefined;
      banner.hidden=true;
      badge(0);
    }
    if(!token || offlineOnly || document.hidden || !navigator.onLine) return;
    const url=new URL('/activity-stream',window.SUDOKU_SERVER || location.origin);
    url.protocol=url.protocol==='https:'?'wss:':'ws:';
    function reconnect() {
      if(token!==key() || document.hidden) return;
      backupPresence();
      retry=setTimeout(connectActivity,5000);
    }
    try { stream=new WebSocket(url); } catch { reconnect();return; }
    const ws=stream;
    handshake=setTimeout(()=>{
      if(stream!==ws || connected)return;
      ws.onclose=null;
      stream=null;
      ws.close();
      reconnect();
    },8000);
    ws.onopen=()=>{if(stream===ws)ws.send(token);};
    ws.onmessage=event=>{
      if(stream!==ws || token!==key())return;
      if(event.data==='presence') { refreshFriends();return; }
      clearTimeout(handshake);
      connected=true;
      reportPresence();
      refreshFriends();
      refreshActivity(token).catch(()=>{});
      if(!room) refreshContinue();
    };
    ws.onclose=e=>{
      if(stream!==ws)return;
      clearTimeout(handshake);
      connected=false;
      stream=null;
      if(e.code!==1008)reconnect();
    };
  }
  document.addEventListener('presence',reportPresence);
  document.addEventListener('visibilitychange',connectActivity);
  window.addEventListener('online',connectActivity);
  window.addEventListener('duel-connection',()=>{
    accountAccess();
    connectActivity();
    if(!offlineOnly)restoreAvatar();
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)connectActivity();});
  connectActivity();
  function el(tag,text) {
    const node=document.createElement(tag);
    if(text!==undefined) node.textContent=text;
    return node;
  }
  async function run(fn) {
    status.textContent='';
    try { await fn(); } catch(error) { status.textContent=tr(error.message); }
  }
  function button(label,fn) {
    const b=el('button',label);
    b.type='button';
    b.onclick=()=>run(async()=>{b.disabled=true;try {await fn();} finally {b.disabled=false;}});
    return b;
  }
  function friendIcon(control,kind,label) {
    control.className='friend-icon '+kind;
    control.title=label;
    control.setAttribute('aria-label',label);
    control.textContent='';
    return control;
  }
  function line(label,...actions) {
    const row=el('div');row.className='profile-row';
    row.append(el('span',label),...actions);return row;
  }
  function updateFriend(row,friend) {
    const {avatar='fox',frame='Plain',title='Player'}=friend.look || {};
    const face=row.querySelector('.face');
    if(face.dataset.avatar!==avatar){
      drawFace(face,avatar);
      face.dataset.avatar=avatar;
    }
    face.dataset.frame=frame;
    row.querySelector('small').textContent=tr(title);
    row.dataset.presence=friend.presence;
    const vs=row.querySelector('.presence');
    vs.textContent=tr(friend.presence)+tr(" · Head-to-head");
    vs.setAttribute('aria-label',vs.textContent+tr(" with ")+friend.name);
  }
  function friendRow(friend,actions) {
    const row=el('div'),face=el('div'),details=el('div'),heading=el('div'),controls=el('div');
    row.className='profile-row friend-row';
    face.className='face';
    details.className='friend-info';
    heading.className='friend-name';
    heading.append(el('strong',friend.name),el('small'));
    const vs=button('',()=>versus(friend));
    vs.className='presence';
    vs.dataset.peer=friend.code;
    details.append(heading,vs);
    controls.className='friend-controls';
    controls.append(...actions);
    row.append(face,details,controls);
    updateFriend(row,friend);
    return row;
  }
  function avatar(name) {
    $('avatarLabel').textContent=name || tr("Profile");
    $('openProfile').setAttribute('aria-label',name ? tr("Open profile for {0}", name) : tr("Open profile"));
    $('openProfile').title=name || tr("Profile");
  }
  async function restoreAvatar() {
    const token=key();
    const cached=localStorage.getItem('sudoku-profile-name');
    avatar(token && cached);
    if(!token)setFace();
    if(!token || room || offlineOnly) return;
    try {
      const account=await api('me',{},token);
      if(key()!==token) return;
      localStorage.setItem('sudoku-profile-name',account.name);
      avatar(account.name);setFace(account.look);
    } catch(error) {
      if(key()===token && error.message==='Please sign in again.') clearLogin();
    }
  }
  window.addEventListener('storage',event=>{
    if(event.key==='sudoku-login'){accountAccess();restoreAvatar();connectActivity();}
  });
  restoreAvatar();
  function setMember() {
    avatar(me?.name);
    if(me) localStorage.setItem('sudoku-profile-name',me.name);
    $('profileGuest').hidden=!!me;
    $('profileMember').hidden=!me;
    $('profileTitle').textContent=me ? me.name : tr("Player profile");
  }
  async function open(inLobby,page=inLobby?'friends':'hub',fromHome=false) {
    directAuth=fromHome;
    inviting=inLobby;
    backClosesActivity=page==='invites';
    me=null;
    const ready=show(page);
    panel.scrollTop=0;
    panel.showModal();
    await ready;
  }
  function time(ms) {const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
  const modeIcons={'1v1 Duel':'duelTab','Co-op':'coopTab','Tile Rush':'sharedTab',Tournament:'tournamentTab',Daily:'dailyOpen',Solo:'solo'};
  function historyItem(match,dates) {
    const item=el('li'), header=el('div'), details=el('dl');
    header.className='match-heading';
    details.className='match-details';
    const icon=$(modeIcons[match.mode])?.querySelector('svg')?.cloneNode(true);
    if(icon) {
      icon.setAttribute('aria-hidden','true');
      header.append(icon);
    }
    const result=el('span',tr(match.outcome)+(match.place?' · #'+match.place:''));
    result.className='match-result';
    result.dataset.outcome=match.outcome;
    const date=el('time',dates.format(match.ended));
    date.dateTime=new Date(match.ended).toISOString();
    const meta=el('small',tr(match.level)+' · ');
    meta.append(date);
    header.append(el('strong',tr(match.mode)),result,meta);
    function stat(label,value) {
      const pair=el('div');
      pair.append(el('dt',label),el('dd',value));
      details.append(pair);
    }
    if(match.solve!=null) stat(tr("Time"),time(match.solve));
    stat(tr("Tiles"),match.tiles);
    stat(tr("Mistakes"),match.mistakes);
    item.append(header,details);
    return item;
  }
  async function show(page,friend=null,activity=null) {
    const version=++revision;
    try {
      await renderPage(version,page,friend,activity);
    } catch(error) {
      if(version===revision){content.querySelector('.skeleton')?.remove();status.textContent=tr(error.message);}
    }
  }
  async function renderPage(version,page,friend,activity) {
    stopLesson();
    if(page!==section) {
      panel.scrollTop=0;
      if(!reduced()) content.animate([{translate:page==='hub'?'-14px':'14px'},{translate:'0px'}],220);
    }
    section=page;
    const elements=[];
    const protectedPage=memberPages.has(page);
    const token=key();
    content.replaceChildren();
    $('profileMenu').hidden=page!=='hub';
    $('profileGuest').hidden=true;
    $('profileMember').hidden=true;
    $('profileTitle').textContent=({hub:me?.name || (token && localStorage.getItem('sudoku-profile-name')) || tr("Profile"),career:tr("Player rewards"),stats:tr("Statistics"),friends:tr("Friends"),invites:tr("Activity"),account:tr("Account"),settings:tr("Settings"),guide:tr("How to play")})[page];
    status.textContent='';
    if(!offlineOnly && !me && token && (protectedPage || page==='hub')) {
      if(protectedPage) status.textContent=tr("Loading…");
      try {
        const account=await api('me',{},token);
        if(version!==revision || token!==key()) return;
        me=account;
        avatar(me.name);setFace(me.look);
        if(page==='hub') $('profileTitle').textContent=me.name;
      } catch(error) {
        if(version!==revision || token!==key()) return;
        if(error.message!=='Please sign in again.') throw error;
        clearLogin();
        if(page==='hub') $('profileTitle').textContent=tr("Profile");
      }
      status.textContent='';
    }
    const authNeeded=!me && protectedPage;
    $('profileGuest').hidden=!authNeeded;
    $('profileMember').hidden=authNeeded || page==='hub';
    if(authNeeded || page==='hub') return;
    if(['stats','friends','invites','career'].includes(page)) content.replaceChildren(make('div','','skeleton'));
    if(page==='career'){
      const data=await api('progress');
      if(version===revision) career(content,data,me,api);
      return;
    }
    if(page==='guide') {
      content.replaceChildren();
      startLesson(content,()=>show('hub'));
      return;
    }
    if(page==='settings') {
      const language=el('label',tr('Language'));
      language.className='sound-setting language-setting';
      const picker=el('select');
      picker.id='languagePicker';
      const i18n=globalThis.duelI18n;
      for(const [code,name] of Object.entries(i18n.languages)){
        const option=el('option',name);
        option.value=code;
        option.lang=code;
        option.selected=code===i18n.language;
        picker.append(option);
      }
      picker.onchange=async()=>{
        i18n.select(picker.value);
        avatar(me?.name || (key() && localStorage.getItem('sudoku-profile-name')));
        if(me?.look) $('openProfile').title=tr(me.look.title);
        badge(pendingActivity.size);
        await show('settings');
        $('languagePicker')?.focus({preventScroll:true});
      };
      language.append(picker);
      const toggle=el('input');toggle.type='checkbox';
      toggle.checked=localStorage.getItem('duel-sound')!=='off';
      toggle.onchange=()=>localStorage.setItem('duel-sound',toggle.checked?'on':'off');
      const label=el('label',tr("Game sounds"));label.className='sound-setting';label.append(toggle);
      const appearance=el('fieldset');
      appearance.className='appearance-picker';
      appearance.append(el('legend',tr("Appearance")));
      for(const [id,name] of [['forest',tr("Forest Green")],['midnight',tr("Midnight Blue")],['mono',tr("Black & White")],['purple',tr("Midnight Purple")],['cherry',tr("Cherry Blossom")],['black',tr("AMOLED Black")],['sunset',tr("Sunset Orange")]]) {
        const radio=el('input');
        radio.type='radio';
        radio.name='appearance';
        radio.value=id;
        radio.checked=(document.documentElement.dataset.appearance || 'forest')===id;
        radio.onchange=()=>{
          document.documentElement.dataset.appearance=id;
          localStorage.setItem('duel-appearance',id);
        };
        const preview=el('span');
        preview.className='appearance-preview';
        preview.dataset.palette=id;
        preview.setAttribute('aria-hidden','true');
        const option=el('label');
        option.append(radio,preview,el('span',name));
        appearance.append(option);
      }
      content.replaceChildren(language,appearance,label,...preferences());
      return;
    }
    if(['stats','friends','invites'].includes(page)) status.textContent=tr("Loading…");
    if(page==='stats') {
      const filters=el('div');
      filters.className='stat-filters';
      filters.setAttribute('role','group');
      filters.setAttribute('aria-label',tr("Puzzle difficulty"));
      for(const choice of ['', ...Array.from(document.querySelectorAll('#levelField input'),input=>input.value)]) {
        const control=el('button',tr(choice || "All"));
        control.type='button';
        control.value=choice;
        control.onclick=()=>loadStats(choice);
        filters.append(control);
      }
      const hero=el('div');
      hero.className='stat-record';
      const best=el('strong'), difficulty=el('small');
      hero.append(el('span',tr("Best solve time")),best,difficulty);
      elements.push(el('h3',friend ? tr("{0}’s stats", friend.name) : tr("Your stats")),filters,hero);
      const values=new Map();
      function metrics(title,entries) {
        const group=el('dl');
        group.className='stat-metrics';
        for(const [label,read] of entries) {
          const card=el('div'), value=el('dd');
          values.set(value,read);
          card.append(el('dt',label),value);
          group.append(card);
        }
        elements.push(el('h3',title),group);
      }
      metrics(tr("Match record"),[
        [tr("Games played"),s=>s.games],[tr("Wins & solves"),s=>s.victories],
        [tr("Win rate"),s=>s.games?Math.round(100*s.victories/s.games)+'%':'—'],[tr("Mistake-free wins"),s=>s.flawless]
      ]);
      metrics(tr("Personal records"),[
        [tr("Average solve"),s=>s.average==null?'—':time(s.average)],[tr("Tile Rush tiles"),s=>s.claims],
        [tr("Current win streak"),s=>s.currentStreak],[tr("Best win streak"),s=>s.bestStreak],[tr("Duel wins"),s=>s.wins]
      ]);
      const pageSize=20;
      const historyPanel=el('div'), historyTitle=el('h3',tr("Match history"));
      historyTitle.className='history-title';
      if(!friend) elements.push(historyTitle,historyPanel);
      function updateHistory(history,level,offset,games) {
        const rows=[];
        if(history.length){
          const list=el('ol');
          list.className='match-history';
          const dates=new Intl.DateTimeFormat(document.documentElement.lang,{day:'numeric',month:'short',year:'numeric'});
          for(const match of history) list.append(historyItem(match,dates));
          rows.push(list);
        }
        if(!history.length)rows.push(el('p',tr("No recorded games yet.")));
        if(games>pageSize || offset){
          const pager=el('div');
          pager.className='history-pager';
          pager.setAttribute('role','group');
          pager.setAttribute('aria-label',tr("Match history"));
          const previous=button(tr("Previous"),()=>loadStats(level,offset-pageSize,true));
          const next=button(tr("Next"),()=>loadStats(level,offset+pageSize,true));
          previous.disabled=offset===0;
          next.disabled=offset+pageSize>=games;
          const count=el('span',(1+Math.floor(offset/pageSize))+' / '+Math.ceil(games/pageSize));
          pager.append(previous,count,next);
          rows.push(pager);
        }
        historyPanel.replaceChildren(...rows);
      }

      let request=0, displayedLevel='';
      function selectLevel(level) {
        for(const control of filters.children)
          control.setAttribute('aria-pressed',String(control.value===level));
      }
      async function loadStats(level,offset=0,paging=false) {
        const current=++request;
        selectLevel(level);
        filters.setAttribute('aria-busy','true');
        if(current>1) status.textContent='';
        try {
          const {stats,history}=await api('stats',{code:friend?.code,offset,level});
          if(version!==revision || current!==request) return;
          best.textContent=stats.fastest==null?'—':time(stats.fastest);
          difficulty.textContent=tr(level || "All difficulties");
          for(const [value,read] of values) countValue(value,read(stats));
          if(!friend) updateHistory(history,level,offset,stats.games);
          displayedLevel=level;
          if(paging) historyTitle.scrollIntoView({block:'start'});
        } catch(error) {
          if(version!==revision || current!==request) return;
          if(current===1) throw error;
          selectLevel(displayedLevel);
          status.textContent=tr(error.message);
        } finally {
          if(current===request) filters.removeAttribute('aria-busy');
        }
      }
      await loadStats('');
    } else if(page==='friends') {
      const friends=await api('friends',{room:inviting?room:null});
      if(version!==revision) return;
      elements.push(el('h3',inviting?tr("Invite friends to this room"):tr("Friends")),line(tr("Your friend code"),el('b',me.code)),button(tr("Copy friend code"),async()=>{await navigator.clipboard.writeText(me.code);status.textContent=tr("Friend code copied.");}));
      const form=el('form'),input=el('input');input.placeholder=tr("Friend code or username");input.setAttribute('aria-label',input.placeholder);input.required=true;input.maxLength=24;input.autocapitalize='none';input.spellcheck=false;
      form.append(input,el('button',tr("Send friend request")));
      form.onsubmit=e=>{e.preventDefault();run(async()=>{await api('request',{identifier:input.value});await show(page);});};
      elements.push(form);
      if(!friends.length) elements.push(el('p',tr("Enter a friend’s code or username to send a request.")));
      for(const f of friends) {
        const act=(label,path)=>button(label,async()=>{await api(path,{code:f.code});await show(page);});
        const actions=[];
        if(f.accepted){
          actions.push(friendIcon(button(tr("Stats"),()=>show('stats',f)),'friend-stats',tr("View stats for {0}", f.name)));
          if(inviting){
            const invite=button(f.sent?tr("Sent ✓"):tr("Invite"),async()=>{
              await api('invite',{code:f.code,room});
              await show('friends');
              status.textContent=tr("Invite sent to {0}.", f.name);
            });
            invite.className='send-invite';invite.disabled=!!f.sent;
            actions.push(invite);
          }
          actions.push(friendIcon(act(tr("Remove"),'remove'),'friend-remove',tr("Remove {0} from friends", f.name)));
        } else if(f.sender===me.code) actions.push(act(tr("Cancel request"),'remove'));
        else actions.push(act(tr("Accept"),'accept'),act(tr("Decline"),'remove'));
        elements.push(f.accepted ? friendRow(f,actions) : line(f.name,...actions));
      }
    } else if(page==='invites'){
      const {requests,invites}=activity || await api('activity');
      if(version!==revision)return;
      updateActivity({requests,invites});
      elements.push(el('h3',tr("Activity")),button(tr("Refresh"),()=>show(page)));
      if(!requests.length && !invites.length) elements.push(el('p',tr("No pending friend requests or game invites.")));
      if(requests.length) elements.push(el('h3',tr("Friend requests")));
      for(const f of requests) {
        const act=(label,path)=>button(label,async()=>{await api(path,{code:f.code});await show(page);});
        elements.push(line(f.name,act(tr("Accept"),'accept'),act(tr("Decline"),'remove')));
      }
      if(invites.length) elements.push(el('h3',tr("Game invites")));
      for(const invite of invites) elements.push(line(invite.name+' · '+tr(invite.mode),button(tr("Join"),async()=>{await api('dismiss',{room:invite.room});location.search='?room='+encodeURIComponent(invite.room);}),button(tr("Dismiss"),async()=>{await api('dismiss',{room:invite.room});await show(page);})));
    } else {
      if(me.username) {
        elements.push(el('h3',tr("Account details")),line(tr("Username"),el('b',me.username)),line(tr("Friend code"),el('b',me.code)));
      } else {
        const form=el('form'), user=el('input'), pass=el('input');
        user.value=me.name;user.autocomplete='username';user.required=true;user.maxLength=24;
        pass.type='password';pass.autocomplete='new-password';pass.required=true;pass.minLength=10;pass.maxLength=128;
        const u=el('label',tr("Username")),p=el('label',tr("New password"));u.append(user);p.append(pass);
        form.append(u,p,el('button',tr("Save password")));
        form.onsubmit=e=>{e.preventDefault();run(async()=>finish(await api('upgrade',{username:user.value,password:pass.value})));};
        elements.push(el('h3',tr("Set up password sign-in")),el('p',tr("Choose a username and a password of at least 10 characters for this profile.")),form);
      }
      elements.push(button(tr("Sign out"),async()=>{await api('logout');clearLogin();setMember();authTab(true);await show('hub');}));

    }
    if(version===revision) {
      status.textContent='';
      content.replaceChildren(...elements);
    }
  }
  let cardVersion=0;
  window.showLobbyProfile=async player=>{
    const card=$('playerCard'), info=$('playerCardInfo'), action=$('playerCardAction');
    const version=++cardVersion;
    $('playerCardName').textContent=player.name;
    action.hidden=true;
    info.textContent='';
    if(!card.open)card.showModal();
    try {
      if(!key()){
        info.textContent=tr("Sign in to add this player as a friend.");
        action.textContent=tr("Open profile sign-in");
        action.onclick=()=>{card.close();run(()=>open(true));};
      } else {
        const friends=await api('friends');
        if(version!==cardVersion)return;
        const link=friends.find(f=>f.code===player.code);
        if(link?.accepted){
          const {stats}=await api('stats',{code:player.code});
          if(version===cardVersion) info.textContent=tr("Friends · {0} games played · {1} duel wins", stats.games, stats.wins);
          return;
        }
        if(link?.sender===localStorage.getItem('sudoku-profile-code')){
          info.textContent=tr("Friend request sent");
          return;
        }
        const path=link?'accept':'request';
        action.textContent=link?tr("Accept friend request"):tr("Add friend");
        action.onclick=async()=>{
          action.disabled=true;
          try { await api(path,{code:player.code}); if(version===cardVersion)await showLobbyProfile(player); }
          catch(error){ if(version===cardVersion)info.textContent=tr(error.message); }
          finally {action.disabled=false;}
        };
      }
      action.hidden=false;
    } catch(error){if(version===cardVersion)info.textContent=tr(error.message);}
  };
  $('playerCard').onclose=()=>{cardVersion++;};
  const closesProfile=()=>directAuth || section==='hub' || (section==='invites' && backClosesActivity);
  $('profileBack').onclick=()=>closesProfile()?panel.close():run(()=>show('hub'));
  panel.oncancel=e=>{
    if(closesProfile()) return;
    e.preventDefault();
    run(()=>show('hub'));
  };
  panel.onclose=()=>{directAuth=false;stopLesson();revision++;content.replaceChildren();status.textContent='';};
  $('activityBell').onclick=()=>run(()=>open(false,'invites'));
  $('openProfile').onclick=()=>run(()=>open(false));
  $('friendInvite').onclick=()=>run(()=>open(true));
  panel.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>run(()=>show(b.dataset.page)));
  let friendRequest=0;
  async function refreshFriends(){
    if(document.hidden || !panel.open || section!=='friends' || !key())return;
    const version=revision, request=++friendRequest;
    try{
      const list=await api('friends');
      if(version!==revision || request!==friendRequest)return;
      const byCode=new Map(list.map(friend=>[friend.code,friend]));
      for(const node of content.querySelectorAll('.presence')){
        const friend=byCode.get(node.dataset.peer);
        if(friend?.accepted)updateFriend(node.closest('.friend-row'),friend);
      }
    }catch{ /* The next visible refresh retries. */ }
  }
  // Recover missed events without rebuilding the form or interrupting typing.
  setInterval(refreshFriends,10000);
  function clearLogin(){
    setFace();
    avatar();localStorage.removeItem('sudoku-profile-name');localStorage.removeItem('sudoku-login');localStorage.removeItem('sudoku-profile-code');me=null;content.replaceChildren();accountAccess();connectActivity();
  }
  function authTab(signin){
    $('signup').hidden=signin;$('signin').hidden=!signin;$('legacyAccess').hidden=!signin;
    $('newAccount').setAttribute('aria-pressed',String(!signin));$('existingAccount').setAttribute('aria-pressed',String(signin));
    status.textContent='';
  }
  $('newAccount').onclick=()=>authTab(false);$('existingAccount').onclick=()=>authTab(true);
  async function finish(profile){
    if(inviting && !key()){
      const guestKey=localStorage.getItem('duel-player-'+room);
      if(guestKey)localStorage.setItem('duel-player-'+room+profile.code,guestKey);
    }
    const {token,...identity}=profile;
    me=identity;localStorage.setItem('sudoku-profile-code',me.code);localStorage.setItem('sudoku-login',token);accountAccess();connectActivity();
    for(const id of ['signin','signup','recover']) $(id).reset();
    setMember();
    restoreAvatar();
    if(inviting && socket){socket.onclose=null;socket.close();connect();}
    if(directAuth&&me.username){panel.close();return;}
    await show(!me.username?'account':inviting?'friends':section==='account'?'hub':section);
  }
  $('signup').onsubmit=e=>{e.preventDefault();run(async()=>finish(await api('create',{username:$('nickname').value,password:$('newPassword').value})));};
  $('signin').onsubmit=e=>{e.preventDefault();run(async()=>finish(await api('login',{username:$('loginName').value,password:$('loginPassword').value})));};
  $('recover').onsubmit=e=>{e.preventDefault();run(async()=>{const token=$('loginKey').value.trim();await finish({...await api('me',{},token),token});});};
})();
