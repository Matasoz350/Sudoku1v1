// Permute a uniquely solvable puzzle by Sudoku-preserving symmetries.
const clues = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const answer = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
function shuffle(values) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function units() {
  return shuffle([0,1,2]).flatMap(group => shuffle([0,1,2]).map(i => 3 * group + i));
}
function puzzle() {
  const digits = [0, ...shuffle([1,2,3,4,5,6,7,8,9])];
  const rows = units(), cols = units(), transpose = Math.random() < 0.5;
  const indices = rows.flatMap(r => cols.map(c => transpose ? c * 9 + r : r * 9 + c));
  return { clues: indices.map(i => digits[clues[i]]), solution: indices.map(i => digits[answer[i]]) };
}
export function newRace() {
  return { ...puzzle(), players: [], start: 0, end: 0, winner: null };
}
export function join(game, key) {
  let seat = game.players.findIndex(p => p.key === key);
  if (seat >= 0) return seat;
  if (game.players.length === 2) return -1;
  return game.players.push({ key, ready: false, board: [...game.clues], filled: 0, mistakes: 0, penalties: 0, until: 0 }) - 1;
}
export function change(game, seat, action, now) {
  const p = game.players[seat];
  if (action.type === 'ready' && !p.ready) {
    p.ready = true;
    if (game.players.length === 2 && game.players.every(x => x.ready)) game.start = now + 3000;
    return true;
  }
  const { index, digit } = action;
  if (action.type !== 'move' || !game.start || now < game.start || game.winner !== null || now < p.until ||
      !Number.isInteger(index) || index < 0 || index > 80 || p.board[index] ||
      !Number.isInteger(digit) || digit < 1 || digit > 9) return false;
  if (digit === game.solution[index]) {
    p.board[index] = digit;
    p.filled++;
    if (p.board.every(Boolean)) { game.winner = seat; game.end = now; }
  } else if (++p.mistakes === 3) {
    p.mistakes = 0;
    p.until = now + 10000 * ++p.penalties;
  }
  return true;
}
export function snapshot(game, seat, now) {
  const me = game.players[seat], other = game.players[1-seat];
  return { seat, serverTime: now, start: game.start, end: game.end, winner: game.winner,
    ready: me.ready, joined: !!other, otherReady: !!other?.ready, otherFilled: other?.filled ?? 0,
    filled: me.filled, mistakes: me.mistakes, until: me.until, penalties: me.penalties,
    clues: game.start && now >= game.start ? game.clues : null,
    board: game.start && now >= game.start ? me.board : null };
}
