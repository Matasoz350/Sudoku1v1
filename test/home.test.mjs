import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {strict as assert} from 'node:assert';
import test from 'node:test';

const html=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const game=readFileSync(new URL('../docs/game.js',import.meta.url),'utf8');

// Run the real home screen handlers without connecting to a multiplayer server.
function home(){
  const nodes={},location={search:''};
  const document={
    getElementById:id=>nodes[id],
    createElement:()=>({}),
    addEventListener(type,fn){this[type]=fn;}
  };
  for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){
    assert.ok(!nodes[id], 'Duplicate ID '+id);
    nodes[id]={append(){},focus(){},setAttribute(key,value){this[key]=value;}};
  }
  const {joinDialog,joinRoom,codeInput}=nodes;
  joinDialog.showModal=()=>{joinDialog.open=true;};
  joinDialog.close=()=>{joinDialog.open=false;joinDialog.onclose();};
  joinRoom.reset=()=>{codeInput.value='';};
  codeInput.setCustomValidity=message=>{codeInput.error=message;};
  codeInput.reportValidity=()=>{codeInput.reported=true;};
  runInNewContext(game,{
    document,location,URLSearchParams,window:{addEventListener(){}},
    sessionStorage:{getItem(){},removeItem(){}},setInterval(){}
  });
  return {nodes,location,document};
}

test('solo and multiplayer shortcuts open their respective setup screens',()=>{
  const {nodes}=home();
  nodes.solo.onclick();
  assert.equal(nodes.challenge.hidden,false);
  assert.equal(nodes.challengeTabs.hidden,true);
  assert.equal(nodes.scanOpen.hidden,false);
  assert.equal(nodes.makeRoom.textContent,'Start puzzle');
  nodes.create.onclick();
  assert.equal(nodes.challengeTabs.hidden,false);
  assert.equal(nodes.scanOpen.hidden,true);
  assert.equal(nodes.makeRoom.textContent,'Create duel');
});

test('room entry survives app switching, clears errors and accepts a pasted lobby code',()=>{
  const {nodes,location,document}=home();
  const {joinRoom,codeInput,joinDialog,openCodeEntry,closeCodeEntry}=nodes;
  const submit=()=>joinRoom.onsubmit({preventDefault(){}});
  openCodeEntry.onclick();
  assert.ok(joinDialog.open);
  codeInput.value='O0I1';
  submit();
  assert.ok(codeInput.reported && codeInput.error);
  assert.equal(location.search,'');
  closeCodeEntry.onclick();
  assert.ok(!joinDialog.open && !codeInput.value && !codeInput.error);

  openCodeEntry.onclick();
  codeInput.value='abcd';
  document.hidden=true;
  document.visibilitychange();
  document.hidden=false;
  document.visibilitychange();
  assert.ok(joinDialog.open);
  assert.equal(codeInput.value,'abcd');
  submit();
  assert.ok(codeInput.error);
  codeInput.value=' abcd–23xY ';
  codeInput.oninput();
  assert.equal(codeInput.error,'');
  submit();
  assert.equal(location.search,'?room=ABCD23XY');
});
