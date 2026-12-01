import test from 'node:test';
import assert from 'node:assert/strict';
import {newRace,join,change,practiceSeed,personalGame} from '../server/race.mjs';

test('an eliminated player can finish their original round after the tournament advances', () => {
  const g = newRace('Easy');
  g.tournament = { format:'elimination', qualified:[] };
  for (const key of ['A','B','C']) join(g,key);
  change(g,0,{type:'start'},1);
  const now=g.start;
  assert.equal(practiceSeed(g,2),null);
  const blanks = g.clues.flatMap((v,i)=>v ? [] : [i]);
  const place=(game,seat,i)=>change(game,seat,{type:'move',round:1,index:i,digit:game.solution[i]},now);
  place(g,2,blanks[0]);
  for (const seat of [0,1]) for (const i of blanks) assert.ok(place(g,seat,i));
  const original=structuredClone(practiceSeed(g,2));
  for (const seat of [0,1]) change(g,seat,{type:'roundReady',round:1},now);
  assert.deepEqual(practiceSeed(g,2),original);
  const frozen=structuredClone(g);
  const personal=personalGame(practiceSeed(g,2),'C',now);
  for (const i of blanks.slice(1)) assert.ok(place(personal,0,i));
  assert.equal(personal.winner,0);
  assert.deepEqual(g,frozen);
});
