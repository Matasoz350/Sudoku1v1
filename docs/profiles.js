(() => {
  const panel=$('profilePanel'), content=$('profileContent'), status=$('profileStatus');
  let me, section='stats', inviting=false, revision=0;
  const key=()=>localStorage.getItem('sudoku-login');
  async function api(path,data={},token=key()) {
    const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)});
    const result=await response.json();
    if(!response.ok) throw new Error(result.error||'Please try again.');
    return result;
  }
  function el(tag,text) {
    const node=document.createElement(tag);
    if(text!==undefined) node.textContent=text;
    return node;
  }
  async function run(fn) {
    status.textContent='';
    try { await fn(); } catch(error) { status.textContent=error.message; }
  }
  function button(label,fn) {
    const b=el('button',label);
    b.type='button';
    b.onclick=()=>run(async()=>{b.disabled=true;try {await fn();} finally {b.disabled=false;}});
    return b;
  }
  function line(label,...actions) {
    const row=el('div');row.className='profile-row';
    row.append(el('span',label),...actions);return row;
  }
  function setMember() {
    $('profileGuest').hidden=!!me;
    $('profileMember').hidden=!me;
    $('profileTitle').textContent=me ? me.name : 'Player profile';
  }
  async function open(inLobby) {
    inviting=inLobby;section=inLobby?'friends':'stats';
    panel.showModal();
    if(key()) me=await api('me');
    setMember();
    if(me) await show(section);
  }
  function time(ms) {const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
  async function show(page,friend=null,offset=0) {
    const version=++revision;
    section=page;
    const elements=[];
    panel.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===page)));
    if(page==='stats') {
      const {stats,best,history}=await api('stats',{code:friend?.code,offset});
      elements.push(el('h3',friend ? friend.name+'’s stats' : 'Your stats'),line('Games played',el('b',stats.games)),line('Duel wins',el('b',stats.wins)),line('Tile Rush tiles',el('b',stats.claims)));
      elements.push(el('h3','Best solve times'));
      for(const row of best) elements.push(line(row.level,el('b',time(row.time))));
      if(!best.length) elements.push(el('p','Complete a puzzle to record a time.'));
      if(!friend){
        elements.push(el('h3','Match history'));
        for(const r of history)elements.push(line(r.mode+' · '+r.level,el('small',new Date(r.ended).toLocaleDateString()+' · '+r.outcome+(r.place?' #'+r.place:'')+' · '+r.tiles+' tiles · '+r.mistakes+' mistakes')));
        if(!history.length)elements.push(el('p','No recorded games yet.'));
        if(offset)elements.push(button('Previous',()=>show(page,null,offset-20)));
        if(offset+history.length<stats.games)elements.push(button('Next',()=>show(page,null,offset+20)));
      }
    } else if(page==='friends') {
      const friends=await api('friends');
      elements.push(el('h3',inviting?'Invite friends to this room':'Friends'),line('Your friend code',el('b',me.code)),button('Copy friend code',async()=>{await navigator.clipboard.writeText(me.code);status.textContent='Friend code copied.';}));
      const form=el('form'),input=el('input');input.placeholder='Friend code';input.setAttribute('aria-label','Friend code');input.required=true;input.maxLength=12;
      form.append(input,el('button','Send friend request'));
      form.onsubmit=e=>{e.preventDefault();run(async()=>{await api('request',{code:input.value});await show(page);});};
      elements.push(form);
      if(!friends.length) elements.push(el('p','Add a friend using their code.'));
      for(const f of friends) {
        const act=(label,path)=>button(label,async()=>{await api(path,{code:f.code});await show(page);});
        const actions=[];
        if(f.accepted){
          actions.push(button('Stats',()=>show('stats',f)));
          if(inviting)actions.push(button('Invite',async()=>{await api('invite',{code:f.code,room});status.textContent='Invite sent to '+f.name+'.';}));
          actions.push(act('Remove','remove'));
        } else if(f.sender===me.code) actions.push(act('Cancel request','remove'));
        else actions.push(act('Accept','accept'),act('Decline','remove'));
        elements.push(line(f.name,...actions));
      }
    } else if(page==='invites'){
      const invites=await api('invites');
      elements.push(el('h3','Game invites'),button('Refresh',()=>show(page)));
      if(!invites.length) elements.push(el('p','No invites. Refresh after a friend invites you.'));
      for(const invite of invites) elements.push(line(invite.name+' · '+invite.mode,button('Join',async()=>{await api('dismiss',{room:invite.room});location.search='?room='+encodeURIComponent(invite.room);}),button('Dismiss',async()=>{await api('dismiss',{room:invite.room});await show(page);})));
    } else {
      elements.push(el('h3','Sign in on another device'),el('p','Keep your private key somewhere safe. Anyone with it can sign in as you.'),button('Copy private sign-in key',async()=>{await navigator.clipboard.writeText(key());status.textContent='Private key copied.';}),button('Show private key',()=>{const input=el('input');input.readOnly=true;input.value=key();input.setAttribute('aria-label','Private sign-in key');content.replaceChildren(input);input.select();}),button('Sign out',()=>{localStorage.removeItem('sudoku-login');localStorage.removeItem('sudoku-profile-code');me=null;content.replaceChildren();setMember();}));
    }
    if(version===revision) content.replaceChildren(...elements);
  }
  panel.onclose=()=>{revision++;content.replaceChildren();status.textContent='';};
  $('openProfile').onclick=()=>run(()=>open(false));
  $('friendInvite').onclick=()=>run(()=>open(true));
  panel.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>run(()=>show(b.dataset.page)));
  async function login(token,create){
    me=await api(create?'create':'me',create?{name:$('nickname').value}:{},token);
    if(inviting && !key()) {
      const guestKey=localStorage.getItem('duel-player-'+room);
      if(guestKey) localStorage.setItem('duel-player-'+room+me.code,guestKey);
    }
    localStorage.setItem('sudoku-profile-code',me.code);
    localStorage.setItem('sudoku-login',token);$('loginKey').value='';
    setMember();
    if(inviting && socket) {socket.onclose=null;socket.close();connect();}
    await show(inviting?'friends':create?'account':'stats');
  }
  $('signup').onsubmit=e=>{e.preventDefault();const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');run(()=>login(token,true));};
  $('signin').onsubmit=e=>{e.preventDefault();run(()=>login($('loginKey').value.trim(),false));};
})();
