import test from 'node:test';
import assert from 'node:assert/strict';
import { newRace, join, change, snapshot } from '../server/race.mjs';

for (const format of ['single','elimination']) {
  for (let count = 2; count <= 16; count++) {
    test(count+' players complete a tournament ('+format+')', () => {
      const g = newRace('Expert');
      g.tournament = { format, qualified: [] };
      for (let i=0;i<count;i++) assert.equal(join(g,String(i)), i);
      assert.equal(change(g,0,{type:'rename', name:'Green Fox'},1),false);
      if (count === 16) assert.equal(join(g,'extra'), -1);
      assert.equal(change(g,1,{type:'start'},1), false);
      assert.ok(change(g,0,{type:'start'},1));
      assert.equal(join(g,'late'), -1);
      const cutoffs = format === 'single' ? [1] : [8,4,2,1].filter(n => n < count);
      for (const spots of cutoffs) {
        assert.equal(snapshot(g,0,g.start).tournament.players[0].name,'Player 1');
        assert.equal(g.level,['Expert','Master','Extreme','Extreme'][(g.round ?? 1)-1]);
        assert.equal(g.tournament.spots, spots);
        const round = g.round ?? 1, now = g.start;
        if (round > 1) {
          assert.equal(join(g,String(count-1)), count-1);
          assert.equal(snapshot(g,count-1,now).tournament.out, true);
          assert.equal(change(g,count-1,{type:'move',round,index:0,digit:1},now),false);
          assert.equal(change(g,0,{type:'surrender',round:round-1},now),false);
        }
        for (let seat=0;seat<spots;seat++) {
          const puzzle=g.clues, solution=g.solution;
          for (let index=0;index<81;index++) if (!puzzle[index]) {
            assert.ok(change(g,seat,{type:'move',round,index,digit:solution[index]},now));
          }
          if (seat+1<spots) assert.equal(change(g,seat,{type:'undo',round},now),false);
        }
        assert.equal(g.tournament.results.length,count);
        assert.deepEqual(g.tournament.results.map(row=>row.seat),Array.from({length:count},(_,i)=>i));
        if (spots > 1) {
          assert.equal(change(g,count-1,{type:'roundReady',round},now),false);
          for (let i=0;i<spots;i++) {
            assert.equal(g.round ?? 1,round);
            assert.ok(change(g,i,{type:'roundReady',round},now+1000));
            assert.equal(change(g,i,{type:'roundReady',round},now+1000),false);
          }
          assert.equal(g.start,now+4000);
        }
      }
      assert.equal(g.winner,0);
    });
  }
}
