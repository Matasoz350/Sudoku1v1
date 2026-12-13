// Permute a uniquely solvable puzzle by Sudoku-preserving symmetries.
import { puzzles } from './puzzles.mjs';
const answer = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
function shuffle(values, random) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function units(random) {
  return shuffle([0,1,2],random).flatMap(group => shuffle([0,1,2],random).map(i => 3 * group + i));
}
export function puzzle(level,random=Math.random) {
  const seeds = puzzles[level];
  const clues = seeds[Math.floor(random() * seeds.length)];
  const digits = [0, ...shuffle([1,2,3,4,5,6,7,8,9],random)];
  const rows = units(random), cols = units(random), transpose = random() < 0.5;
  const indices = rows.flatMap(r => cols.map(c => transpose ? c * 9 + r : r * 9 + c));
  return { clues: indices.map(i => digits[clues[i]]), solution: indices.map(i => digits[answer[i]]) };
}
export function newRace(requestedLevel) {
  const level = typeof requestedLevel === 'string' && Object.hasOwn(puzzles, requestedLevel) ? requestedLevel : 'Medium';
  return { ...puzzle(level), level, players: [], pause: null, start: 0, end: 0, winner: null };
}
function prune(notes,index,digit) {
  const removed=[];
  notes.forEach((mask,i)=>{
    if ((mask & (1<<digit)) && (i%9===index%9 || Math.floor(i/9)===Math.floor(index/9) ||
        (Math.floor(i/27)===Math.floor(index/27) && Math.floor(i%9/3)===Math.floor(index%9/3)))) {
      notes[i] ^= 1<<digit;
      removed.push(i);
    }
  });
  return removed;
}

export function join(game, key) {
  let seat = game.players.findIndex(p => p.key === key);
  if (seat >= 0) return seat;
  if ((game.tournament && game.start) || game.players.length >= (game.tournament ? 16 : game.solo ? 1 : 2)) return -1;
  return game.players.push({ key, ready: false, board: [...game.clues], filled: 0, mistakes: 0, penalties: 0, until: 0 }) - 1;
}
function cutoff(game) {
  const count = game.players.filter(p => !p.out).length;
  return game.tournament.format === 'single' ? 1 : [8,4,2,1].find(n => n < count) ?? 1;
}

function advance(game, now) {
  const t = game.tournament;
  const active = game.players.flatMap((p,i) => p.out ? [] : [i]);
  if (active.length === 1 || (t.spots === 1 && t.qualified.length)) {
    game.winner = t.qualified[0] ?? active[0];
    game.end = now;
  } else if (t.qualified.length < Math.min(t.spots, active.length)) return;

  const earlier = (t.results || []).filter(row => row.status === 'Eliminated');
  const previousSeats = new Set(earlier.map(row => row.seat));
  const total = game.clues.filter(n => !n).length;
  const rows = game.players.flatMap((p, seat) => {
    if (previousSeats.has(seat)) return [];
    const order = t.qualified.indexOf(seat);
    const status = seat === game.winner ? 'Champion' : order >= 0 ? 'Qualified' : 'Eliminated';
    return [{ seat, status, order, round: game.round ?? 1, filled: p.filled, total,
      mistakes: p.penalties * 3 + p.mistakes, elapsed: p.finishTime ?? null }];
  });
  rows.sort((a,b) => Number(b.status === 'Champion') - Number(a.status === 'Champion') ||
    Number(b.order >= 0) - Number(a.order >= 0) || a.order - b.order ||
    b.filled - a.filled || a.mistakes - b.mistakes || a.seat - b.seat);
  t.results = rows.concat(earlier);
  if (game.winner === null) t.votes = [];
}

export function practiceSeed(game, seat) {
  const p = game.players[seat];
  if (p.practiceSeed) return p.practiceSeed;
  const t = game.tournament;
  // Older tournaments may no longer have this player's eliminated board.
  const eliminated = t?.results?.find(row => row.seat === seat && row.status === 'Eliminated');
  if (eliminated && eliminated.round < (game.round ?? 1)) return null;
  if (game.winner === null && !(t?.votes && !t.qualified.includes(seat))) return null;
  if (p.board.every((v,i) => v === game.solution[i])) return null;
  return { round: game.round ?? 1, level: game.level, clues: game.clues, solution: game.solution,
    board: p.board, notes: p.notes ?? [], mistakes: p.mistakes + 3*p.penalties };
}

export function personalGame(seed, key, now) {
  const game = { clues: seed.clues, solution: seed.solution, level: seed.level, solo:true,
    start:now, end:0, winner:null, players:[], pause:null };
  join(game,key);
  const p = game.players[0];
  p.board = [...seed.board];
  p.notes = Array.from({length:81},(_,i) => seed.notes[i] || 0);
  p.mistakes = seed.mistakes;
  p.filled = p.board.filter((v,i) => !seed.clues[i] && v === seed.solution[i]).length;
  return game;
}

function nextTournamentRound(game, now) {
  const t = game.tournament;
  const lastLevel = game.level;
  const seeds = game.players.map((_,seat) => practiceSeed(game,seat));
  delete t.votes;
  const round = (game.round ?? 1) + 1;
  const levels = ['Easy','Medium','Hard','Expert','Master','Extreme'];
  const next = newRace(levels[Math.min(levels.indexOf(game.level) + 1, levels.length - 1)]);
  Object.assign(game, { round, start: now + 3000, level: next.level, clues: next.clues, solution: next.solution });
  game.players = game.players.map((p,i) => ({
    profile:p.profile, roundLevel: t.qualified.includes(i) ? next.level : (p.roundLevel || lastLevel), practiceSeed: seeds[i], key: p.key, name: p.name ?? '', ready: true, out: !t.qualified.includes(i), board: [...next.clues],
    filled: 0, mistakes: 0, penalties: 0, until: 0
  }));
  t.qualified = [];
  t.spots = cutoff(game);
}

export function newSharedBoard() {
  return { owners: Array(81).fill(null), turn: null, deadline: 0 };
}
const rushTurnMs = 20000;
function rushClock(game, now) {
  const { turn } = game.shared;
  const deadline = game.shared.deadline || (game.start && game.start + rushTurnMs);
  if (!deadline || now < deadline) return { turn, deadline };
  const elapsedTurns = Math.floor((now - deadline) / rushTurnMs);
  const firstTurn = turn === null ? 0 : 1 - turn;
  return { turn: (firstTurn + elapsedTurns) % 2, deadline: deadline + (elapsedTurns + 1) * rushTurnMs };
}
function claimTile(game, seat, action, now) {
  const board = game.shared;
  const { index, digit } = action;
  if (!Number.isInteger(index) || index < 0 || index >= 81 || game.clues[index] || board.owners[index] !== null) return false;
  const player = game.players[seat];
  if (action.type === 'erase' && player.board[index]) {
    player.board[index] = 0;
    return true;
  }
  const { turn } = rushClock(game, now);
  if (action.type !== 'move' || (turn !== null && seat !== turn) ||
      !Number.isInteger(digit) || digit < 1 || digit > 9 || player.board[index] === digit) return false;
  if (digit !== game.solution[index]) {
    player.board[index] = digit;
    player.mistakes++;
    board.turn = 1 - seat;
    board.deadline = now + rushTurnMs;
    return true;
  }
  board.owners[index] = seat;
  for (const p of game.players) p.board[index] = digit;
  player.filled++;
  board.turn = seat;
  board.deadline = now + rushTurnMs;
  if (player.board.every((v,i) => v === game.solution[i])) {
    const difference = game.players[0].filled - game.players[1].filled;
    game.winner = difference === 0 ? -1 : difference > 0 ? 0 : 1;
    game.end = now;
    board.deadline = 0;
  }
  return true;
}

export function newCoopBoard(game) {
  return { board: [...game.clues], notes: Array(81).fill(0), lastMove: null };
}

function coopNotes(game) {
  // Rooms created before shared notes stored a bit mask per player.
  return game.coop.notes ?? game.coop.board.map((value, i) =>
    value ? 0 : game.players.reduce((mask, p) => mask | (p.notes?.[i] ?? 0), 0)
  );
}

function playCoop(game, seat, action, now) {
  const { index, digit, type } = action;
  const shared = game.coop;
  const player = game.players[seat];
  if (!Number.isInteger(index) || index < 0 || index >= 81 || shared.board[index]) return false;
  shared.notes ??= coopNotes(game);
  if (type === 'erase') {
    if (player.board[index]) player.board[index] = 0;
    else if (shared.notes[index]) shared.notes[index] = 0;
    else return false;
    return true;
  }
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return false;
  if (type === 'note' && !player.board[index]) {
    shared.notes[index] ^= 1 << digit;
    return true;
  }
  if (type !== 'move' || player.board[index] === digit) return false;
  if (digit !== game.solution[index]) {
    player.board[index] = digit;
    player.mistakes++;
    return true;
  }
  shared.board[index] = digit;
  shared.notes[index] = 0;
  if(action.clean) prune(shared.notes,index,digit);
  shared.lastMove = { index, seat };
  player.filled++;
  for (const peer of game.players) {
    peer.board[index] = 0;
  }
  if (shared.board.every(Boolean)) {
    game.winner = -1;
    game.reason = 'solved';
    game.end = now;
  }
  return true;
}
// One second for the two-player entrance, then three countdown beats.
const matchIntroMs = 4000;

export function change(game, seat, action, now) {
  const p = game.players[seat];
  const round = game.round ?? 1;
  if (action.round !== undefined && action.round !== round) return false;
  if (game.tournament) {
    const t = game.tournament;
    if (t.votes) {
      if (action.type !== 'roundReady' || action.round !== round || !t.qualified.includes(seat) || t.votes.includes(seat)) return false;
      t.votes.push(seat);
      if (t.votes.length === t.qualified.length) nextTournamentRound(game, now);
      return true;
    }
    if (!game.start && seat === 0 && action.type === 'start' && game.players.length >= 2) {
      t.spots = cutoff(game);
      game.start = now + 3000;
      return true;
    }
    if (!game.start || action.round !== round || p.out || game.winner !== null || t.qualified.includes(seat)) return false;
    if (action.type === 'surrender') {
      p.out = true;
      advance(game, now);
      return true;
    }
    if (!['move','note','erase','undo'].includes(action.type)) return false;
  }
  if (action.type === 'rematch') {
    if (game.solo || game.reason === 'left' || game.winner === null || action.round !== round || p.rematch) return false;
    p.rematch = true;
    if (game.players.length === 2 && game.players.every(player => player.rematch)) {
      const next = newRace(game.level);
      if (game.shared) next.shared = newSharedBoard();
      if (game.coop) next.coop = newCoopBoard(next);
      for (const player of game.players) {
        const slot = join(next, player.key);
        next.players[slot].profile = player.profile;
        next.players[slot].look = player.look;
        next.players[slot].name = player.name;
        next.players[slot].ready = true;
      }
      Object.assign(game, next, { round: round + 1, reason: null, start: now + matchIntroMs });
    }
    return true;
  }
  if (action.type === 'ready' && !p.ready) {
    p.ready = true;
    if (game.players.length === 2 && game.players.every(x => x.ready)) game.start = now + matchIntroMs;
    return true;
  }
  if (!game.start || now < game.start || game.winner !== null) return false;
  // Both the clock and personal cooldowns use active playing time.
  const pause = game.pause;
  if (pause && pause.resumeAt && now >= pause.resumeAt) {
    const duration = pause.resumeAt - pause.at;
    game.start += duration;
    if (game.shared?.deadline) game.shared.deadline += duration;
    for (const player of game.players) if (player.until > pause.at) player.until += duration;
    game.pause = null;
  }
  if (action.type === 'leave' && !game.solo) {
    game.winner = game.coop ? -1 : 1 - seat;
    game.end = game.pause?.at ?? now;
    game.reason = 'left';
    game.pause = null;
    return true;
  }
  if (game.pause) {
    if (action.type === 'away' && pause.ready.includes(seat)) {
      pause.ready = pause.ready.filter(voter => voter !== seat);
      pause.resumeAt = 0;
      return true;
    }
    if (action.type !== 'resume' || action.pauseAt !== pause.at || pause.ready.includes(seat)) return false;
    pause.ready.push(seat);
    if (pause.ready.length === game.players.length) pause.resumeAt = now + (game.solo ? 0 : 3000);
    return true;
  }
  if (action.type === 'pause' || action.type === 'away') {
    game.pause = { at: now, ready: [], resumeAt: 0 };
    return true;
  }
  if (action.type === 'surrender' && !game.solo && !game.coop) {
    game.winner = 1 - seat;
    game.end = now;
    game.reason = 'surrender';
    return true;
  }
  if (game.coop) return playCoop(game, seat, action, now);
  if (game.shared) return claimTile(game, seat, action, now);
  if (now < p.until) return false;
  p.notes ??= Array(81).fill(0);
  p.history ??= [];
  const { digit } = action;
  let index = action.index;
  if (action.type === 'undo') {
    const last = p.history.pop();
    if (!last) return false;
    index = last.index;
    for(const i of last.removed || []) p.notes[i] |= 1 << p.board[index];
    p.board[index] = last.value;
    p.notes[index] = last.notes;
  } else {
    if (!Number.isInteger(index) || index < 0 || index > 80 || game.clues[index]) return false;
    const value = p.board[index], notes = p.notes[index];
    if (action.type === 'erase') {
      if (!value && !notes) return false;
      p.board[index] = 0;
      p.notes[index] = 0;
    } else {
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) return false;
      if (action.type === 'note' && !value) {
        p.notes[index] ^= 1 << digit;
      } else if (action.type === 'move' && value !== digit && value !== game.solution[index]) {
        p.board[index] = digit;
        p.notes[index] = 0;
        if (digit !== game.solution[index] && ++p.mistakes === 3 && !game.solo) {
          p.mistakes = 0;
          p.until = now + penaltySeconds(++p.penalties) * 1000;
        }
      } else return false;
    }
    const removed = action.clean && action.type==='move' && digit===game.solution[index] ? prune(p.notes,index,digit) : undefined;
    p.history.push({ index, value, notes, removed });
    if (p.history.length > 256) p.history.shift();
  }
  p.filled = p.board.reduce((sum, value, i) => sum + Number(!game.clues[i] && value === game.solution[i]), 0);
  if (p.board.every((value,i) => value === game.solution[i])) {
    if (game.tournament) {
      p.finishTime = Math.max(0, now - game.start);
      game.tournament.qualified.push(seat);
      advance(game, now);
    } else {
      game.winner = seat;
      game.end = now;
    }
  }
  return true;
}
const durations = [10,30,60,90,120,180,240,300,600,900,1200];
export function penaltySeconds(round) {
  return durations[round - 1] ?? 1200 + (round - durations.length) * 300;
}
export function snapshot(game, seat, now) {
  const me = game.players[seat], other = game.players[1-seat];
  const visible = game.start && now >= game.start;
  const stats = game.winner === null ? null : game.players.map(p => ({
    filled: p.filled, mistakes: p.penalties * 3 + p.mistakes, penalties: p.penalties
  }));
  const pause = game.pause;
  const resumed = pause && pause.resumeAt && now >= pause.resumeAt;
  const shift = resumed ? pause.resumeAt - pause.at : 0;
  const clock = game.shared && game.winner === null && rushClock(game, pause && !resumed ? pause.at : now - shift);
  const tournament = game.tournament && {
    ...game.tournament, out: !!me.out,
    players: game.players.map((p,i) => ({ seat:i, code:p.profile || null, name:p.name || 'Player '+(i+1), out:!!p.out, filled:p.filled }))
  };
  const board = game.coop ? game.coop.board.map((value,i) => value || me.board[i]) : me.board;
  return { seat, daily:game.daily, coop: game.coop && { lastMove: game.coop.lastMove }, lobbyPlayers: !visible && !game.tournament ? game.players.map(p => ({look:p.look,name:p.name || 'Guest',code:p.profile || null})) : undefined, practiceRound: practiceSeed(game,seat)?.round, tournament, shared: game.shared && { ...game.shared, ...clock, opponentMistakes: other?.mistakes ?? 0, turnMs: rushTurnMs, deadline: clock ? clock.deadline + shift : 0 }, pause: pause && !resumed ? pause : null, solo: !!game.solo, round: game.round ?? 1, rematch: !!me.rematch, otherRematch: !!other?.rematch, level: game.level ?? 'Classic', stats, reason: game.reason,
    notes: visible ? (game.coop ? coopNotes(game) : me.notes ?? []) : null, canUndo: !!me.history?.length,
    wrong: visible ? board.map((v,i) => !!v && v !== game.solution[i]) : null,
    serverTime: now, start: game.start + shift, end: game.end, winner: game.winner,
    ready: me.ready, joined: !!other, otherReady: !!other?.ready, otherFilled: other?.filled ?? 0,
    filled: me.filled, mistakes: me.mistakes, until: me.until + (shift && me.until > pause.at ? shift : 0), penalties: me.penalties,
    clues: game.start && now >= game.start ? game.clues : null,
    board: visible ? board : null };
}
