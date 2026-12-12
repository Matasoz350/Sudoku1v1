import test from 'node:test';
import assert from 'node:assert/strict';
import {newRace,join,change,snapshot,penaltySeconds} from '../server/race.mjs';
test('two seats, synchronized start, individual cooldowns, private progress and one winner',()=>{
  const g=newRace();
  assert.equal(join(g,'a'),0); assert.equal(join(g,'b'),1);
  assert.equal(join(g,'c'),-1); assert.equal(join(g,'a'),0);
  change(g,0,{type:'ready'},100); change(g,1,{type:'ready'},200);
  assert.equal(g.start,4200);
  assert.equal(snapshot(g,0,4199).board,null);
  assert.equal(snapshot(g,1,4199).lobbyPlayers.length,2);
  let t=g.start;
  const i=g.clues.indexOf(0);
  const action=(seat,digit)=>change(g,seat,{type:'move',index:i,digit},t);
  const wrong=g.solution[i]%9+1;
  for(let round=1;round<=2;round++) {
    for(let n=0;n<3;n++) {
      const guess=g.players[0].board[i]===wrong ? (g.solution[i]+1)%9+1 : wrong;
      assert.ok(action(0,guess));
    }
    assert.equal(g.players[0].until,t+penaltySeconds(round)*1000);
    assert.equal(action(0,g.solution[i]),false);
    if(round===1) assert.ok(action(1,g.solution[i]));
    assert.equal(join(g,'a'),0); t=g.players[0].until;
  }
  const view=snapshot(g,0,t);
  assert.equal(view.otherFilled,1); assert.ok(view.wrong[i]);
  assert.ok(!('solution' in view));
  for(let j=0;j<81;j++) if(!g.clues[j]) assert.ok(change(g,0,{type:'move',index:j,digit:g.solution[j]},t));
  assert.equal(g.winner,0); assert.equal(action(1,wrong),false);
  assert.equal(snapshot(g,1,t).winner,0);
});
test('notes, corrections, erasing, undo and finish statistics',()=>{
  const g=newRace('Expert');
  join(g,'a'); join(g,'b'); g.start=1;
  const index=g.clues.indexOf(0), digit=g.solution[index], wrong=digit%9+1;
  const edit=(type,value)=>change(g,0,{type,index,digit:value},100);
  assert.ok(edit('note',9)); assert.ok(edit('note',1)); assert.ok(edit('note',1));
  assert.ok(edit('move',wrong)); assert.ok(snapshot(g,0,100).wrong[index]);
  assert.equal(snapshot(g,1,100).board[index],0);
  assert.ok(edit('undo')); assert.equal(snapshot(g,0,100).notes[index],1<<9);
  assert.equal(g.players[0].mistakes,1);
  assert.ok(edit('move',digit)); assert.equal(snapshot(g,1,100).otherFilled,1);
  assert.ok(edit('erase')); assert.equal(snapshot(g,1,100).otherFilled,0);
  assert.ok(edit('undo')); assert.equal(snapshot(g,1,100).otherFilled,1);
  for(let j=0;j<81;j++)if(!g.players[0].board[j])change(g,0,{type:'move',index:j,digit:g.solution[j]},100);
  const stats=snapshot(g,1,100).stats;
  assert.equal(stats[0].mistakes,1); assert.equal(stats[1].filled,0);
  assert.equal(edit('undo'),false);
  assert.deepEqual(Array.from({length:13},(_,i)=>penaltySeconds(i+1)),[10,30,60,90,120,180,240,300,600,900,1200,1500,1800]);
});
test('rematch needs two distinct votes for the finished round',()=>{
  const g=newRace('Hard');
  join(g,'a'); join(g,'b'); g.start=10;
  const vote={type:'rematch',round:1};
  assert.equal(change(g,0,vote,20),false);
  change(g,1,{type:'surrender'},30);
  assert.ok(change(g,0,vote,40));
  assert.equal(change(g,0,vote,41),false);
  assert.equal(g.winner,0);
  assert.ok(change(g,1,vote,50));
  assert.equal(g.round,2); assert.equal(g.level,'Hard');
  assert.equal(g.start,4050); assert.equal(g.winner,null);
  assert.deepEqual(g.players.map(p=>p.key),['a','b']);
  assert.equal(change(g,0,{type:'surrender',round:1},4000),false);
});
test('solo has a single seat and mistakes never cause a duel cooldown',()=>{
  const g=newRace('Easy'); g.solo=true; g.start=10;
  assert.equal(join(g,'a'),0); assert.equal(join(g,'b'),-1);
  const index=g.clues.indexOf(0);
  for(let i=0;i<4;i++) assert.ok(change(g,0,{type:'move',index,digit:(g.solution[index]+i)%9+1},20));
  assert.equal(g.players[0].mistakes,4); assert.equal(g.players[0].until,0);
  assert.equal(change(g,0,{type:'surrender'},30),false);
});

test('shared pause freezes clocks, cooldowns and edits until both votes and countdown finish',()=>{
  const g=newRace('Easy'); join(g,'a'); join(g,'b'); g.start=1000;
  g.players[0].until=12000;
  const i=g.clues.indexOf(0), move={type:'move',index:i,digit:g.solution[i]};
  assert.ok(change(g,1,{type:'pause'},5000));
  const vote={type:'resume',pauseAt:5000};
  assert.ok(change(g,0,vote,8000)); assert.equal(change(g,0,vote,9000),false);
  assert.equal(change(g,1,move,9500),false);
  assert.ok(change(g,1,vote,15000)); assert.equal(change(g,1,move,17999),false);
  const s=snapshot(g,0,18000);
  assert.equal(s.pause,null); assert.equal(18000-s.start,4000); assert.equal(s.until-18000,7000);
  assert.ok(change(g,1,move,18001)); assert.equal(change(g,0,move,24000),false);
  assert.ok(change(g,0,move,25000));
});
