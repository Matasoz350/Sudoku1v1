import test from 'node:test';
import assert from 'node:assert/strict';
import { newRace, join, change, snapshot } from '../server/race.mjs';

for (const format of ['single','elimination']) {
  test('13 players complete a '+format+' tournament', () => {
    const g = newRace('Easy');
    g.tournament = { format, qualified: [] };
    for (let i=0;i<13;i++) assert.equal(join(g,String(i)), i);
    assert.equal(join(g,'extra'), -1);
    assert.equal(change(g,1,{type:'start'},1), false);
    assert.ok(change(g,0,{type:'start'},1));
    for (const spots of format === 'single' ? [1] : [8,4,2,1]) {
      assert.equal(g.tournament.spots, spots);
      const round = g.round ?? 1, now = g.start;
      if (round > 1) {
        assert.equal(join(g,'12'), 12);
        assert.equal(snapshot(g,12,now).tournament.out, true);
        assert.equal(change(g,12,{type:'move',round,index:0,digit:1},now),false);
        assert.equal(change(g,0,{type:'surrender',round:round-1},now),false);
      }
      for (let seat=0;seat<spots;seat++) {
        const puzzle=g.clues, solution=g.solution;
        for (let index=0;index<81;index++) if (!puzzle[index]) {
          assert.ok(change(g,seat,{type:'move',round,index,digit:solution[index]},now));
        }
        if (seat+1<spots) assert.equal(change(g,seat,{type:'undo',round},now),false);
      }
    }
    assert.equal(g.winner,0);
  });
}
