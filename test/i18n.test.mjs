import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const read = file => readFileSync(new URL('../docs/'+file,import.meta.url),'utf8');

function page(store){
  const nodes = {};
  class Element {
    children = [];
    dataset = {};
    style = {setProperty(){}};
    set id(id){nodes[id]=this;}
    setAttribute(name,value){this[name]=value;}
    getAttribute(name){return this[name];}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    focus(){}
    after(node){this.nextElementSibling=node;}
    classList={toggle(){},contains(){return true;}};
    querySelector(selector){return selector===':scope > svg'?new Element():null;}
    querySelectorAll(){return [settings];}
  }
  const settings = new Element();
  settings.dataset.page='settings';
  for(const [,id] of read('index.html').matchAll(/\bid="([^"]+)"/g)) nodes[id]=new Element();
  const home={data:' Play solo '};
  nodes.codeInput.placeholder='Room code';
  nodes.challenge.hidden=true;
  const document={
    documentElement:new Element(),title:'Sudoku Duel',
    createTreeWalker:()=>({currentNode:null,nextNode(){return this.currentNode?null:this.currentNode=home;}}),
    querySelectorAll:q=>q==='[placeholder]'?[nodes.codeInput]:[],
    getElementById:id=>nodes[id],createElement:()=>new Element(),createElementNS:()=>new Element(),querySelector:()=>new Element(),addEventListener(){}
  };
  const ctx=createContext({
    document,NodeFilter:{SHOW_TEXT:4},Event,window:new EventTarget(),navigator:{userAgent:'',onLine:true},URLSearchParams,location:{search:''},sessionStorage:{getItem(){},removeItem(){}},boardAudio:{music(){}},
    localStorage:{getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v)},
    AbortController,clearTimeout,MutationObserver:class{},setInterval(){},

  });
  for (const file of ['messages.js','i18n.js']) runInContext(read(file),ctx);
  for (const file of ['game.js','lesson.js','extras.js','profiles.js']) runInContext(read(file),ctx);
  return {nodes,settings,home,document,ctx};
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
  for(const file of ['learn/course.mjs','learn/learn.mjs','game.js','profiles.js','extras.js','lesson.js']){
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
