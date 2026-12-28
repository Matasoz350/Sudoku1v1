import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {scanGrid,checkPuzzle} from '../docs/scanner.mjs';
import * as engine from '../docs/engine.mjs';

// A small synthetic print fixture. No photos or camera access required.
const clues=Array.from('530070000600195000098000060800060003400803001700020006060000280000419005000080079',Number);
const glyphs=[
  [],[4,12,4,4,4,4,14],[14,17,1,2,4,8,31],[14,17,1,6,1,17,14],
  [2,6,10,18,31,2,2],[31,16,30,1,1,17,14],[14,16,16,30,17,17,14],
  [31,1,2,4,8,8,8],[14,17,17,14,17,17,14],[14,17,17,15,1,1,14]
];
function printed(){
  const w=540,h=630,gray=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x-32-Math.round(y*.048),v=y-90;
    const c=Math.floor(u/48),r=Math.floor(v/48);
    const cell=glyphs[clues[r*9+c]];
    const line=u%48<2||v%48<2;
    const ink=cell?.[Math.floor((v%48-10)/4)]&(1<<(4-Math.floor((u%48-14)/4)));
    gray[y*w+x]=u>=0&&v>=0&&u<434&&v<434&&(line||ink)?15:140+Math.round(y/6);
  }
  return {gray,w,h};
}
test('detects an angled printed grid with uneven lighting and preserves blanks',()=>{
  const {gray,w,h}=printed();
  const result=scanGrid(gray,w,h);
  assert.deepEqual(result?.clues,clues);
  assert.deepEqual(scanGrid(gray,w,h,result.corners).clues,clues);
  assert.equal(scanGrid(gray.fill(200),w,h),null);
});

test('rejects duplicate, impossible, ambiguous and completed scans',()=>{
  const repeated=clues.slice();repeated[2]=5;
  assert.deepEqual([...checkPuzzle(repeated).conflicts].sort(),[0,2]);
  const invalid=clues.slice();invalid[2]=1;
  assert.equal(checkPuzzle(invalid).error,'invalid');
  assert.equal(checkPuzzle(clues.map(n=>n<3?0:n)).error,'multiple');
  const {solution}=checkPuzzle(clues);
  assert.equal(solution.join(''),'534678912672195348198342567859761423426853791713924856961537284287419635345286179');
  assert.equal(checkPuzzle(solution).error,'full');
});

test('scanned games preserve exact clues, notes, moves and completion on the local board',async()=>{
  const src=readFileSync(new URL('../docs/extras.js',import.meta.url),'utf8');
  const store=new Map(),location={};
  const ctx={location,crypto,queueMicrotask,engine,resumeSlot:()=> 'guest',
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
  runInNewContext(src.slice(src.indexOf('function startScan('),src.indexOf("$('scanOpen').onclick")),ctx);
  const {solution}=checkPuzzle(clues);
  ctx.startScan(clues,solution);
  ctx.params=new URLSearchParams(location.search);
  assert.equal(ctx.params.get('offline'),'1');
  assert.equal(ctx.params.get('solo'),'1');
  ctx.room=ctx.params.get('room');
  runInNewContext(src.slice(src.indexOf('function localBoard('),src.indexOf('const offlineButton='))
    .replace("import('./engine.mjs')","Promise.resolve(engine)"),ctx);
  let socket;
  function send(type,index,digit){
    return new Promise(resolve=>{
      socket.onmessage=event=>resolve(JSON.parse(event.data));
      socket.send(JSON.stringify({type,index,digit,key:'player'}));
    });
  }
  async function connect(){
    socket=ctx.localBoard();
    await new Promise(resolve=>socket.onopen=resolve);
    return send('join');
  }
  const game=await connect();
  assert.deepEqual(game.clues,clues);
  assert.deepEqual(game.board,clues);
  assert.equal((await send('move',0,1)).applied,false);
  await send('move',2,4);
  await send('note',3,6);
  socket.close();
  const resumed=await connect();
  assert.equal(resumed.notes[3],1<<6);
  assert.equal(resumed.board[2],4);
  assert.deepEqual(resumed.clues,clues);
  let done;
  for(let i=0;i<81;i++)if(!resumed.board[i])done=await send('move',i,solution[i]);
  assert.equal(done.winner,0);
});
