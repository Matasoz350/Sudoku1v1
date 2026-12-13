import test from 'node:test';
import assert from 'node:assert/strict';
import { change, join, newCoopBoard, newRace, snapshot } from '../server/race.mjs';

test('co-op shares correct digits, keeps mistakes private, and finishes together', () => {
  const game = newRace();
  game.coop = newCoopBoard(game);
  join(game, 'first');
  join(game, 'second');
  change(game, 0, { type: 'ready' }, 100);
  change(game, 1, { type: 'ready' }, 200);
  const now = game.start;
  const openTiles = game.clues.flatMap((digit, index) => digit ? [] : [index]);
  const [first, ...remaining] = openTiles;
  const move = (seat, index, digit) => change(game, seat, { type: 'move', index, digit }, now);
  const answer = game.solution[first];
  for (let n = 1; n <= 3; n++) assert.ok(move(0, first, (answer+n-1)%9+1));
  assert.equal(snapshot(game, 0, now).wrong[first], true);
  assert.equal(snapshot(game, 1, now).board[first], 0);
  assert.equal(snapshot(game, 0, now).until, 0);
  assert.ok(move(1, first, answer));
  assert.equal(snapshot(game, 0, now).board[first], answer);
  assert.deepEqual(snapshot(game, 0, now).coop.lastMove, { index: first, seat: 1 });
  assert.equal(move(0, first, answer), false);
  assert.equal(change(game, 0, { type: 'surrender' }, now), false);
  for (const [turn, index] of remaining.entries()) assert.ok(move(turn%2, index, game.solution[index]));
  assert.equal(game.reason, 'solved');
  assert.equal(snapshot(game, 0, now).reason, snapshot(game, 1, now).reason);
  for (const seat of [0, 1]) assert.ok(change(game, seat, { type: 'rematch', round: 1 }, now));
  assert.deepEqual(game.coop.board, game.clues);
  assert.equal(game.coop.lastMove, null);
});

test('co-op combines saved notes and shares edits without exposing private guesses', () => {
  const game = newRace();
  game.coop = newCoopBoard(game);
  join(game, 'first');
  join(game, 'second');
  game.start = 100;
  const index = game.clues.indexOf(0);
  delete game.coop.notes;
  for (const [seat, player] of game.players.entries()) {
    player.notes = Array(81).fill(0);
    player.notes[index] = 1 << (seat + 1);
  }
  const checkNotes = mask => {
    for (const seat of [0, 1]) assert.equal(snapshot(game, seat, 100).notes[index], mask);
  };
  const edit = (seat, type, digit) => assert.ok(change(game, seat, {type, index, digit}, 100));
  checkNotes(6);
  edit(1, 'note', 1);
  checkNotes(4);
  edit(0, 'erase');
  checkNotes(0);
  edit(0, 'note', 3);
  checkNotes(8);
  edit(1, 'move', game.solution[index] % 9 + 1);
  assert.equal(snapshot(game, 0, 100).board[index], 0);
  edit(1, 'erase');
  checkNotes(8);
  edit(1, 'move', game.solution[index]);
  checkNotes(0);
});
