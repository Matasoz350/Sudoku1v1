import test from 'node:test';
import assert from 'node:assert/strict';
import {newRace,newSharedBoard,join,change,snapshot} from '../server/race.mjs';

for (const tied of [true,false]) {
  test('shared clock, scoring and rematch with '+(tied?'equal':'unequal')+' scores', () => {
    const g=newRace('Medium');
    // Keep an even number of playable cells for the draw scenario.
    const empty=g.clues.flatMap((v,i)=>v?[]:[i]);
    if (empty.length%2) { const i=empty.pop(); g.clues[i]=g.solution[i]; }
    g.shared=newSharedBoard();
    for(const seat of [0,1]) { join(g,String(seat)); change(g,seat,{type:'ready'},1000); }
    let time=g.start;
    const move=(seat,i,digit=g.solution[i])=>change(g,seat,{type:'move',index:i,digit},time);
    assert.ok(move(1,empty[0],g.solution[empty[0]]%9+1));
    assert.equal(g.shared.turn,null);
    const split=tied?empty.length/2:empty.length-1;
    for(let n=0;n<empty.length;n++){
      if(n===split){
        time=g.shared.deadline;
        assert.equal(move(1,empty[n]),false);
        time+=60000;
      }
      const seat=n<split?1:0;
      assert.ok(move(seat,empty[n]));
      assert.equal(g.shared.owners[empty[n]],seat);
      if(n+1<empty.length) {
        assert.equal(move(1-seat,empty[n+1]),false);
        assert.equal(g.shared.deadline,time+10000);
      }
      time+=100;
    }
    assert.equal(g.winner,tied?-1:1);
    assert.deepEqual(snapshot(g,0,time).board,snapshot(g,1,time).board);
    for(const seat of [0,1]) assert.ok(change(g,seat,{type:'rematch',round:1},time));
    assert.equal(g.shared.turn,null);
    assert.ok(g.shared.owners.every(o=>o===null));
  });
}
