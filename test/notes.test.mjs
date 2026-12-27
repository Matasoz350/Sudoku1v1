import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const read = file => readFileSync(new URL('../docs/'+file,import.meta.url),'utf8');

test('board and keypad selections emphasize only matching notes across the entire grid',()=>{
  class Element {
    children=[];
    classes=new Set();
    classList={
      contains:key=>this.classes.has(key),
      toggle:(key,on)=>on?this.classes.add(key):this.classes.delete(key)
    };
    append(child){this.children.push(child);}
    replaceChildren(...children){this.children=children;}
    set textContent(value){this.text=String(value);this.children=[];}
    get textContent(){return this.text??'';}
    setAttribute(){}
  }
  const nodes={};
  for(const [,id] of read('index.html').matchAll(/\bid="([^"]+)"/g))nodes[id]=new Element();
  const {grid,pad}=nodes;
  const marks=()=>grid.children.flatMap(cell=>cell.children.flatMap(group=>group.children)).filter(mark=>mark.textContent);
  grid.querySelectorAll=selector=>{
    assert.equal(selector,'.notes span:not(:empty)');
    return marks();
  };
  const ctx=createContext({
    document:{createElement:()=>new Element(),getElementById:id=>nodes[id],addEventListener(){}},
    location:{search:''},URLSearchParams,window:{addEventListener(){}},sessionStorage:{getItem(){},removeItem(){}},
    setInterval(){},boardAudio:{unlock(){}}
  });
  runInContext(read('game.js'),ctx);
  const extras=read('extras.js');
  runInContext(extras.slice(extras.indexOf('let heldDigit='),extras.indexOf('function smartHint')),ctx);
  const board=Array(81).fill(0),notes=Array(81).fill(0);
  board[0]=3;board[1]=6;
  notes[2]=(1<<3)|(1<<6);
  notes[80]=(1<<3)|(1<<9);
  ctx.snapshot={board,notes,clues:board.slice(),wrong:Array(81).fill(false)};
  const original=structuredClone(ctx.snapshot);
  runInContext('state=snapshot;paintBoard()',ctx);
  const matches=()=>marks().filter(mark=>mark.classList.contains('note-match')).map(mark=>mark.textContent);
  grid.children[0].onclick();
  assert.deepEqual(matches(),['3','3']);
  ctx.paintBoard();
  assert.deepEqual(matches(),['3','3']);
  grid.children[1].onfocus();
  assert.deepEqual(matches(),['6']);
  pad.children[8].onclick();
  assert.deepEqual(matches(),['9']);
  grid.children[1].onclick();
  assert.deepEqual(matches(),['6']);
  grid.children[2].onclick();
  assert.deepEqual(matches(),[]);
  ctx.lockDigit(3);
  assert.deepEqual(matches(),['3','3']);
  pad.children[2].onclick();
  assert.deepEqual(matches(),[]);
  assert.deepEqual(marks().map(mark=>mark.textContent),['3','6','3','9']);
  assert.deepEqual(ctx.snapshot,original);
});
