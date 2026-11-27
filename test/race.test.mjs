import test from 'node:test';
import assert from 'node:assert/strict';
import {newRace,join,change,snapshot} from '../server/race.mjs';
test('two seats, synchronized start, individual cooldowns, private progress and one winner',()=>{
  const g=newRace();
  assert.equal(join(g,'a'),0); assert.equal(join(g,'b'),1);
  assert.equal(join(g,'c'),-1); assert.equal(join(g,'a'),0);
  change(g,0,{type:'ready'},100); change(g,1,{type:'ready'},200);
  assert.equal(snapshot(g,0,3199).board,null);
  let t=3200;
  const i=g.clues.indexOf(0);
  const action=(seat,digit)=>change(g,seat,{type:'move',index:i,digit},t);
  const wrong=g.solution[i]%9+1;
  for(let round=1;round<=2;round++) {
    for(let n=0;n<3;n++) assert.ok(action(0,wrong));
    assert.equal(g.players[0].until,t+10000*round);
    assert.equal(action(0,g.solution[i]),false);
    if(round===1) assert.ok(action(1,g.solution[i]));
    assert.equal(join(g,'a'),0); t=g.players[0].until;
  }
  const view=snapshot(g,0,t);
  assert.equal(view.otherFilled,1); assert.equal(view.board[i],0);
  assert.ok(!('solution' in view));
  for(let j=0;j<81;j++) if(!g.clues[j]) assert.ok(change(g,0,{type:'move',index:j,digit:g.solution[j]},t));
  assert.equal(g.winner,0); assert.equal(action(1,wrong),false);
  assert.equal(snapshot(g,1,t).winner,0);
});
