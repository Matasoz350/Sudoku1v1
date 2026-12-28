import test from 'node:test';
import assert from 'node:assert/strict';
import {puzzles} from '../docs/puzzles.mjs';
import {puzzle, newRace} from '../docs/engine.mjs';
import {grade, fits, givens} from '../scripts/grade-puzzles.mjs';
import {solutionCount} from '../scripts/sudoku-seeds.mjs';

const levels=['Easy','Medium','Hard','Expert','Master','Extreme'];
const nine=Array.from({length:9},(_,i)=>i);
function checkBoard(clues,solution) {
  assert.match(clues,/^[0-9]{81}$/);
  assert.match(solution,/^[1-9]{81}$/);
  for(let i=0;i<81;i++) if(clues[i]!=='0') assert.equal(clues[i],solution[i]);
  for(const n of nine) {
    const box=27*Math.floor(n/3)+3*(n%3);
    for(const unit of [
      nine.map(i=>solution[9*n+i]),
      nine.map(i=>solution[9*i+n]),
      nine.map(i=>solution[box+9*Math.floor(i/3)+i%3])
    ]) assert.equal(unit.sort().join(''),'123456789');
  }
  assert.equal(solutionCount(clues),1);
}

test('all six levels use separate complete grids',()=>{
  assert.deepEqual(Object.keys(puzzles),levels);
  const seen=new Set();
  for(const level of levels) {
    assert.equal(puzzles[level].length,32);
    for(const [,solution] of puzzles[level]) {
      assert.ok(!seen.has(solution));
      seen.add(solution);
    }
    const race=newRace(level);
    assert.equal(race.level,level);
    assert.equal(race.clues.filter(Boolean).length,givens[level]);
  }
});

for(const level of levels) {
  test(level+' has a distinct solve profile and keeps it after shuffling',()=>{
    for(const [index,[clues,solution]] of puzzles[level].entries()) {
      checkBoard(clues,solution);
      const p=grade(clues);
      assert.equal(p.remaining,0);
      assert.ok(fits(level,p),JSON.stringify(p));
      const strongest=p.chains?'Extreme':p.wings?'Master':p.sets?'Expert':
        p.locks?'Hard':p.hidden?'Medium':'Easy';
      assert.equal(strongest,level);
      if(level==='Extreme') assert.ok(grade(clues,0).remaining>=38);

      // Choose this seed, then exercise the same randomization used in games.
      for(let trial=0;trial<2;trial++) {
        let state=100*index+trial+1, first=true;
        const random=()=>{
          if(first) {
            first=false;
            return (index+0.5)/puzzles[level].length;
          }
          state=(Math.imul(state,1664525)+1013904223)>>>0;
          return state/4294967296;
        };
        const game=puzzle(level,random);
        checkBoard(game.clues.join(''),game.solution.join(''));
        assert.deepEqual(grade(game.clues),p);
      }
    }
  });
}
