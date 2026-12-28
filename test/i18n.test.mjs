import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const read = file => readFileSync(new URL('../docs/'+file,import.meta.url),'utf8');

function page(store,onLine=true,search=''){
  const ready=[];
  const nodes = {};
  class Element {
    constructor(tag){this.tag=tag;}
    children = [];
    dataset = {};
    style = {setProperty(){}};
    set id(id){nodes[id]=this;}
    setAttribute(name,value){this[name]=value;}
    getAttribute(name){return this[name];}
    append(...children){this.children.push(...children);for(const child of children)child.parent=this;}
    replaceChildren(...children){this.children=children;}
    removeAttribute(name){delete this[name];}
    cloneNode(){return new Element();}
    focus(){}
    reset(){}
    showModal(){this.open=true;}
    close(){this.open=false;this.onclose?.();}
    click(){this.onclick();}
    after(node){this.nextElementSibling=node;}
    classList={toggle(){},contains(){return true;}};
    matches(selector){return selector===this.tag||this.className?.split(' ').some(name=>'.'+name===selector);}
    closest(selector){return this.matches(selector)?this:this.parent?.closest(selector);}
    querySelector(selector){return (selector===':scope > svg'||selector==='svg')?new Element():this.querySelectorAll(selector)[0];}
    querySelectorAll(selector){
      if(selector==='[data-page]')return menu;
      return this.children.flatMap(child=>child.matches(selector)?[child]:child.querySelectorAll(selector));
    }
  }
  const menu=[...read('index.html').matchAll(/data-page="([^"]+)"/g)].map(([,page])=>{
    const button=new Element('button');
    button.dataset.page=page;
    return button;
  });
  const [settings,stats,friends]=['settings','stats','friends'].map(page=>menu.find(b=>b.dataset.page===page));
  for(const [,id] of read('index.html').matchAll(/\bid="([^"]+)"/g)) nodes[id]=new Element();
  const home={data:' Play solo '};
  nodes.codeInput.placeholder='Room code';
  nodes.challenge.hidden=true;
  const document={
    documentElement:new Element(),title:'Sudoku Duel',
    createTreeWalker:()=>({currentNode:null,nextNode(){return this.currentNode?null:this.currentNode=home;}}),
    querySelectorAll:q=>q==='[placeholder]'?[nodes.codeInput]:q==='#profileMenu [data-page]'?menu:[],
    getElementById:id=>nodes[id],createElement:tag=>new Element(tag),createElementNS:()=>new Element(),querySelector:selector=>selector==='dialog[open]'?Object.values(nodes).find(n=>n.open):new Element(),
    addEventListener(type,fn){if(type==='DOMContentLoaded')ready.push(fn);}
  };
  const ctx=createContext({
    document,NodeFilter:{SHOW_TEXT:4},Event,window:new EventTarget(),navigator:{userAgent:'',onLine},URLSearchParams,location:{search,origin:'https://example.test',hostname:'example.test'},sessionStorage:{getItem(){},removeItem(){}},boardAudio:{music(){}},
    localStorage:{getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v)},
    AbortController,URL,setTimeout:()=>{},clearTimeout,MutationObserver:class{},setInterval(){},

  });
  for (const file of ['messages.js','i18n.js']) runInContext(read(file),ctx);
  for (const file of ['game.js','lesson.js','extras.js','profiles.js']) runInContext(read(file),ctx);
  async function launch(fetch=async()=>new Response(null,{headers:{'content-type':'text/javascript'}})){
    ctx.fetch=fetch;
    await Promise.all(ready.map(fn=>fn()));
  }
  return {nodes,settings,stats,friends,home,document,ctx,launch};
}

test('Settings switches text, translated attributes and locale without changing progress',async()=>{
  const store=new Map([['duel-lessons-v1:guest','[4,2]'],['duel-language','invalid']]);
  const {nodes,settings,document,home,ctx}=page(store);
  assert.equal(document.documentElement.lang,'en');
  await settings.onclick();
  assert.deepEqual(nodes.languagePicker.children.map(o=>o.value),['en','lt','es','fr','de']);
  for(const [code,label] of Object.entries({lt:'Nustatymai',es:'Ajustes',fr:'Paramètres',de:'Einstellungen',en:'Settings'})){
    const picker=nodes.languagePicker;
    picker.value=code;
    await picker.onchange();
    assert.equal(nodes.profileTitle.textContent,label);
    assert.equal(document.documentElement.lang,code);
    assert.equal(nodes.languagePicker.children.find(o=>o.selected).value,code);
    assert.equal(store.get('duel-language'),code);
    assert.equal(home.data,' '+ctx.duelI18n.t('Play solo')+' ');
    if(code==='es') assert.equal(nodes.makeRoom.textContent,'Iniciar sudoku');
    if(code==='lt'){
      assert.equal(nodes.codeInput.placeholder,'Kambario kodas');
      assert.equal(home.data,' Žaisti vienam ');
      assert.equal(nodes.makeRoom.nextElementSibling.textContent,'Žaisti be interneto');
      assert.equal(nodes.profileContent.children[0].textContent,'Kalba');
      assert.equal(nodes.profileContent.children[1].children[0].textContent,'Išvaizda');
      nodes.solo.onclick();
      assert.equal(nodes.makeRoom.textContent,'Pradėti žaidimą');
      assert.match(ctx.getRules('solo')[1],/eilutėje/);
      assert.equal(page(store).ctx.duelI18n.t('Which digit fits {0}?','b4'),'Koks skaičius tinka į b4?');
    }
  }
  assert.equal(store.get('duel-lessons-v1:guest'),'[4,2]');
  assert.equal(nodes.codeInput.placeholder,'Room code');
});

test('each translation preserves the original variables and all lesson prompts have translations',()=>{
  const {ctx}=page(new Map());
  const slots=s=>s.match(/\{\d+\}/g)?.sort()??[];
  for(const [key,translations] of Object.entries(ctx.duelMessages)){
    assert.equal(translations.length,4,key);
    for(const text of translations){
      assert.ok(text.trim(),key);
      assert.deepEqual(slots(text),slots(key),key);
    }
  }
  for(const file of ['learn/course.mjs','learn/learn.mjs','game.js','profiles.js','extras.js','lesson.js','scan-ui.mjs']){
    for(const [,key] of read(file).matchAll(/\btr\(["']([^"'\n]*)["']\s*[,)]/g))
      assert.ok(Object.hasOwn(ctx.duelMessages,key),key);
  }
  for(const file of ['index.html','learn/index.html']){
    const html=read(file).replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
    for(const [,label] of html.matchAll(/>([^<>]+)</g)){
      const text=label.trim();
      if(!/[a-z]/i.test(text)||['Sudoku','Duel','Sudoku Duel','Y','VS'].includes(text))continue;
      assert.ok(Object.hasOwn(ctx.duelMessages,text.replaceAll('&amp;','&')),text);
    }
  }
});

test('match history translates results and keeps the remaining stats aligned without a solve time',async()=>{
  const store=new Map([['duel-language','lt']]);
  const {nodes,stats,ctx}=page(store);
  store.set('sudoku-login','test');
  const match={ended:Date.UTC(2026,11,26,12),level:'Medium',tiles:45,mistakes:0};
  const history=[
    {...match,mode:'1v1 Duel',outcome:'Won',solve:332000},
    {...match,mode:'Tournament',outcome:'Eliminated',place:3,solve:null}
  ];
  ctx.performance=performance;
  ctx.cancelAnimationFrame=()=>{};
  ctx.fetch=async path=>({ok:true,json:async()=>path==='/api/me'?{name:'Player'}:{stats:{games:2},history}});
  await stats.onclick();
  assert.equal(nodes.profileStatus.textContent,'');
  assert.equal(nodes.profileContent.children.at(-1).children.length,1);
  const list=nodes.profileContent.children.at(-1).children[0];
  assert.equal(list.className,'match-history');
  const [duel,tournament]=list.children;
  const [icon,mode,result,meta]=duel.children[0].children;
  assert.equal(icon['aria-hidden'],'true');
  assert.equal(mode.textContent,'Dvikova');
  assert.equal(result.textContent,'Pergalė');
  assert.equal(result.dataset.outcome,'Won');
  assert.equal(meta.children[0].dateTime,new Date(match.ended).toISOString());
  const pairs=row=>row.children[1].children.map(pair=>pair.children.map(node=>node.textContent));
  assert.deepEqual(pairs(duel),[['Laikas','5:32'],['Langeliai',45],['Klaidos',0]]);
  assert.equal(tournament.children[0].children[2].textContent,'Iškrito · #3');
  assert.deepEqual(pairs(tournament),[['Langeliai',45],['Klaidos',0]]);
});

test('history paging shows the current page and disables only unavailable directions',async()=>{
  const store=new Map([['duel-language','lt']]);
  const {nodes,stats,ctx}=page(store);
  store.set('sudoku-login','test');
  const offsets=[];
  ctx.performance=performance;
  ctx.cancelAnimationFrame=()=>{};
  ctx.fetch=async(path,{body})=>({ok:true,json:async()=>{
    if(path==='/api/me') return {name:'Player'};
    const {offset}=JSON.parse(body);
    offsets.push(offset);
    const history=Array.from({length:Math.min(20,41-offset)},()=>({
      ended:Date.UTC(2026,11,26,12),level:'Medium',mode:'Solo',outcome:'Solved',solve:332000,tiles:45,mistakes:0
    }));
    return {stats:{games:41},history};
  }});
  await stats.onclick();
  let scrolls=0;
  nodes.profileContent.children.at(-2).scrollIntoView=()=>scrolls++;
  function checkPage(number){
    const pager=nodes.profileContent.children.at(-1).children[1];
    const [previous,count,next]=pager.children;
    assert.equal(pager.className,'history-pager');
    assert.equal(previous.textContent,'Atgal');
    assert.equal(next.textContent,'Toliau');
    assert.equal(previous.disabled,number===1);
    assert.equal(next.disabled,number===3);
    assert.equal(count.textContent,number+' / 3');
    return {previous,next};
  }
  await checkPage(1).next.onclick();
  await checkPage(2).next.onclick();
  await checkPage(3).previous.onclick();
  checkPage(2);
  assert.deepEqual(offsets,[0,20,40,20]);
  assert.equal(scrolls,3);
  assert.equal(nodes.profileStatus.textContent,'');
});

test('live friend updates keep the status dot and label in sync without replacing the form',async()=>{
  const store=new Map([['duel-language','lt']]);
  const {nodes,friends,ctx}=page(store);
  store.set('sudoku-login','test');
  const peer={accepted:1,code:'peer',name:'A_Long_Name_123456789012',presence:'Offline'};
  let socket, checkIns=0;
  ctx.location.origin='https://example.test';
  ctx.URL=URL;
  ctx.setTimeout=()=>{};
  ctx.WebSocket=class {
    constructor(){socket=this;}
    readyState=1;
    send(){}
  };
  const endpoints={
    '/api/me':{name:'Player',code:'mine'},'/api/friends':[peer],
    '/api/activity':{requests:[],invites:[]},'/api/continue':{}
  };
  ctx.fetch=async path=>{
    if(path==='/api/presence')checkIns++;
    return {ok:true,json:async()=>structuredClone(endpoints[path])};
  };
  ctx.window.dispatchEvent(new Event('online'));
  socket.onopen();
  socket.onmessage({data:'refresh'});
  nodes.profilePanel.open=true;
  await friends.onclick();
  assert.equal(nodes.profileStatus.textContent,'');
  const row=nodes.profileContent.querySelector('.friend-row');
  const input=nodes.profileContent.querySelector('input');
  input.value='still typing';
  assert.equal(row.dataset.presence,'Offline');
  assert.equal(row.querySelector('.friend-controls').children.length,2);
  for(const presence of ['Online','Playing','Offline']){
    peer.presence=presence;
    socket.onmessage({data:'presence'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(row.dataset.presence,presence);
    assert.ok(row.querySelector('.presence').textContent.startsWith(ctx.duelI18n.t(presence)));
    assert.equal(nodes.profileContent.querySelector('input').value,'still typing');
  }
  assert.equal(checkIns,0);
  socket.onclose({code:1006});
  assert.equal(checkIns,1);
});

test('offline launch keeps cloud progress intact and offers offline solo and settings',async()=>{
  const slot='duel-unfinished:guest',cloud='?room=cloud&solo=1';
  const store=new Map([[slot,cloud],['duel-language','lt']]);
  const {ctx,nodes,stats,settings,friends}=page(store,false);
  assert.equal(nodes.offlineNotice.hidden,false);
  assert.ok(nodes.create.disabled&&nodes.openCodeEntry.disabled&&nodes.dailyOpen.disabled);
  assert.ok(stats.disabled&&friends.disabled&&!settings.disabled&&!nodes.learn.disabled);
  assert.ok(nodes.continueGame.hidden);
  nodes.solo.onclick();
  assert.equal(nodes.makeRoom.textContent,'Žaisti be interneto');
  ctx.crypto=crypto;
  ctx.sessionStorage.setItem=()=>{};
  ctx.document.querySelector=()=>({value:'Extreme'});
  nodes.makeRoom.onclick();
  assert.match(ctx.location.search,/&solo=1&offline=1$/);
  assert.equal(store.get(slot),cloud);
});

test('stalled Wi-Fi switches to the local save and restores online options on recovery',async()=>{
  const slot='duel-unfinished:guest',cloud='?room=cloud&solo=1',local='?room=local&solo=1&offline=1';
  const {ctx,nodes}=page(new Map([[slot,cloud],[slot+':local',local]]));
  let timeout;
  ctx.setTimeout=(fn,ms)=>{assert.equal(ms,1800);timeout=fn;};
  ctx.fetch=(_,options)=>new Promise((resolve,reject)=>{
    assert.equal(options.cache,'no-store');
    assert.equal(options.method,'HEAD');
    options.signal.addEventListener('abort',()=>reject(Error('timeout')));
  });
  ctx.checkConnection();
  assert.equal(ctx.savedGame(),cloud);
  nodes.solo.onclick();
  timeout();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.savedGame(),local);
  assert.equal(nodes.makeRoom.textContent,'Play offline');
  assert.equal(nodes.makeRoom.nextElementSibling.hidden,true);
  assert.equal(nodes.scanOpen.hidden,false);
  assert.equal(nodes.scanOpen.nextElementSibling.textContent,'Resume offline');
  assert.ok(nodes.create.disabled);
  ctx.fetch=async()=>new Response(null,{headers:{'content-type':'text/javascript'}});
  ctx.checkConnection();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.savedGame(),cloud);
  assert.equal(nodes.makeRoom.textContent,'Start puzzle');
  assert.equal(nodes.makeRoom.nextElementSibling.hidden,false);
  assert.equal(nodes.scanOpen.hidden,false);
  assert.ok(!nodes.create.disabled&&nodes.offlineNotice.hidden);
  ctx.navigator.onLine=false;
  ctx.window.dispatchEvent(new Event('offline'));
  assert.equal(ctx.savedGame(),local);
  ctx.sessionStorage.setItem=()=>{};
  await nodes.continueGame.onclick();
  assert.equal(ctx.location.search,local);
});

test('starting solo during a stalled startup check opens a local puzzle',async()=>{
  const {ctx,nodes}=page(new Map());
  ctx.crypto=crypto;
  ctx.sessionStorage.setItem=()=>{};
  ctx.document.querySelector=()=>({value:'Medium'});
  let timeout;
  ctx.setTimeout=fn=>{timeout=fn;};
  ctx.fetch=(_,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(Error('timeout')));
  });
  ctx.checkConnection();
  nodes.solo.onclick();
  const tap=nodes.makeRoom.onclick();
  assert.equal(ctx.location.search,'');
  timeout();
  await tap;
  assert.match(ctx.location.search,/&solo=1&offline=1$/);
  assert.equal(nodes.makeRoom.disabled,false);
});

test('welcome appears once and leaves both account shortcuts available to guests',async()=>{
  const store=new Map([['duel-language','lt']]);
  const first=page(store);
  await first.launch();
  assert.ok(first.nodes.welcome.open);
  assert.equal(first.ctx.duelI18n.t('Sign up'),'Registruotis');
  first.nodes.playGuest.onclick();
  assert.ok(!first.nodes.welcome.open&&!first.nodes.accountLinks.hidden);
  assert.equal(store.has('sudoku-login'),false);
  const next=page(store);
  await next.launch();
  assert.ok(!next.nodes.welcome.open);
  await next.nodes.homeSignIn.onclick();
  assert.ok(next.nodes.profilePanel.open&&!next.nodes.signin.hidden);
  next.nodes.profileBack.onclick();
  assert.ok(!next.nodes.profilePanel.open);
  await next.nodes.homeSignUp.onclick();
  assert.ok(next.nodes.profilePanel.open&&!next.nodes.signup.hidden);
});

function checkProfileMenu(nodes,unlocked){
  const buttons=nodes.profileMenu.querySelectorAll('[data-page]');
  const enabled=buttons.filter(b=>!b.disabled).map(b=>b.dataset.page).sort();
  assert.deepEqual(enabled,unlocked
    ? ['account','career','friends','guide','invites','settings','stats']
    : ['guide','settings']);
}

test('reconnecting only restores member sections for signed-in players',async()=>{
  for(const signedIn of [false,true]){
    const store=new Map(signedIn?[['sudoku-login','session']]:[]);
    const {ctx,nodes,launch}=page(store);
    ctx.WebSocket=class{close(){}};
    await launch();
    checkProfileMenu(nodes,signedIn);
    assert.equal(nodes.profileAccess.hidden,signedIn);
    ctx.setOfflineMode(true);
    assert.ok(nodes.profileAccess.hidden);
    checkProfileMenu(nodes,false);
    ctx.setOfflineMode(false);
    ctx.setOfflineMode(false);
    checkProfileMenu(nodes,signedIn);
    assert.equal(nodes.profileAccess.hidden,signedIn);
    store.delete('sudoku-login');
    ctx.window.dispatchEvent(Object.assign(new Event('storage'),{key:'sudoku-login'}));
    assert.equal(nodes.profileAccess.hidden,false);
    checkProfileMenu(nodes,false);
  }
});

test('guest Profile shortcuts open the right form and return to Profile on Back or success',async()=>{
  for(const signin of [true,false]){
    const {nodes,ctx,launch}=page(new Map([['duel-welcome-seen','1']]));
    await launch();
    await nodes.openProfile.onclick();
    const shortcut=nodes[signin?'profileSignIn':'profileSignUp'];
    assert.ok(!nodes.profileMenu.hidden&&!nodes.profileAccess.hidden);
    await shortcut.onclick();
    assert.ok(nodes.profileMenu.hidden&&!nodes.profileGuest.hidden);
    assert.equal(nodes.signup.hidden,signin);
    assert.equal(nodes.signin.hidden,!signin);
    await nodes.profileBack.onclick();
    assert.ok(nodes.profilePanel.open&&!nodes.profileMenu.hidden&&!nodes.profileAccess.hidden);
    checkProfileMenu(nodes,false);
    await shortcut.onclick();
    ctx.WebSocket=class{};
    ctx.fetch=async()=>({ok:true,json:async()=>({name:'Test',username:'Test',code:'test',token:'session'})});
    nodes[signin?'signin':'signup'].onsubmit({preventDefault(){}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(nodes.profilePanel.open&&!nodes.profileMenu.hidden&&nodes.profileAccess.hidden);
    checkProfileMenu(nodes,true);
  }
});

test('each welcome action opens the requested form and returns home after authentication',async()=>{
  for(const signin of [true,false]){
    const store=new Map();
    const {nodes,ctx,launch}=page(store);
    await launch();
    checkProfileMenu(nodes,false);
    await nodes[signin?'welcomeSignIn':'welcomeSignUp'].onclick();
    assert.ok(!nodes.welcome.open&&nodes.profilePanel.open&&nodes.profileMenu.hidden);
    assert.ok(!nodes.profileGuest.hidden);
    assert.equal(nodes.signup.hidden,signin);
    assert.equal(nodes.signin.hidden,!signin);
    const calls=[];
    ctx.WebSocket=class{};
    ctx.fetch=async path=>{
      calls.push(path);
      return {ok:true,json:async()=>path==='/api/continue'?{}:
        {name:'Test',code:'test',username:'Test',token:'test-session'}};
    };
    nodes[signin?'signin':'signup'].onsubmit({preventDefault(){}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls[0],signin?'/api/login':'/api/create');
    assert.equal(store.get('sudoku-login'),'test-session');
    checkProfileMenu(nodes,true);
    assert.ok(nodes.accountLinks.hidden&&!nodes.profilePanel.open);
    assert.equal(nodes.avatarLabel.textContent,'Test');
  }
});

test('welcome skips unavailable connections, existing sessions, rooms and other open screens',async()=>{
  const store=new Map();
  const offline=page(store,false);
  await offline.launch();
  assert.ok(!offline.nodes.welcome.open&&offline.nodes.accountLinks.hidden);
  const weak=page(store);
  await weak.launch(async()=>{throw Error('offline');});
  assert.ok(!weak.nodes.welcome.open&&weak.nodes.accountLinks.hidden);
  for(const query of ['?room=ABCD2345','?setup=duel','?setup=offline']){
    const deepLink=page(store,true,query);
    await deepLink.launch();
    assert.ok(!deepLink.nodes.welcome.open);
  }
  const busy=page(store);
  busy.nodes.joinDialog.showModal();
  await busy.launch();
  assert.ok(!busy.nodes.welcome.open);
  const connected=page(store);
  await connected.launch();
  assert.ok(connected.nodes.welcome.open);
  connected.ctx.navigator.onLine=false;
  connected.ctx.window.dispatchEvent(new Event('offline'));
  assert.ok(!connected.nodes.welcome.open&&connected.nodes.accountLinks.hidden);
  const signedIn=page(new Map([['sudoku-login','session']]));
  await signedIn.launch();
  assert.ok(!signedIn.nodes.welcome.open&&signedIn.nodes.accountLinks.hidden);
});
