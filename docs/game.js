'use strict';
const $ = id => document.getElementById(id);

// Safari can handle magnification independently of the viewport scale limits.
for (const type of ['gesturestart', 'gesturechange', 'dblclick']) {
  document.addEventListener(type, event => event.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', event => {
  if (event.touches.length > 1) event.preventDefault();
}, { passive: false });
document.addEventListener('selectstart', event => {
  if (!event.target.closest('input, #profilePanel')) event.preventDefault();
});
const params = new URLSearchParams(location.search);
const room = params.get('room');
if (room && params.has('practice')) {
  for (const link of document.querySelectorAll('.matchReturn')) {
    link.hidden = false;
    link.href = '?room='+encodeURIComponent(room);
  }
}
const soloRequested = params.has('solo');
let socket, state, selected = -1, offset = 0, retry, nextSync = 0, online = false;
let leavingRoom = false;
let pencil = false, sequence = 0, resultShown = false;
const pending = new Map();
function playButtonTap() {
  const ready = boardAudio.unlock();
  if (ready) ready.then(() => boardAudio.play('correct'));
  else boardAudio.play('correct');
}
document.addEventListener('pointerdown', event => {
  if (event.target.closest('button:enabled, a[href]')) boardAudio.unlock();
}, { capture: true });
document.addEventListener('click', event => {
  if (event.target.closest('button:enabled, a[href]')) playButtonTap();
}, { capture: true });
let finishTimer = 0;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomCodePattern = /^[A-HJ-NP-Z2-9]{8}$/;
const now = () => Date.now() + offset;
function resumeSlot() {
  return 'duel-unfinished:'+(localStorage.getItem('sudoku-profile-code') || 'guest');
}
let joinedSlot;
let continueRequested = !!room && sessionStorage.getItem('duel-continue') === location.search;
sessionStorage.removeItem('duel-continue');
let continuedPauseAt;
// Older builds also stored lobby and multiplayer URLs in the solo slot.
function soloSave(slot) {
  const saved = localStorage.getItem(slot);
  if (!saved) return null;
  const query = new URLSearchParams(saved);
  if (query.get('room') && query.get('solo') === '1' &&
      !['practice','daily','coop','shared','tournament'].some(key => query.has(key))) return saved;
  localStorage.removeItem(slot);
  return null;
}
function savedGame(){
  const slot=resumeSlot(),offline=soloSave(slot+':local');
  return (!navigator.onLine && offline)||soloSave(slot)||offline;
}
let continueRevision=0;
function showContinue(){
  $('continueGame').hidden=!savedGame();
}
async function refreshContinue() {
  const revision=++continueRevision;
  const token=localStorage.getItem('sudoku-login'), slot=resumeSlot();
  showContinue();
  if(room || !token || !navigator.onLine || document.hidden) return;
  const previous=new URLSearchParams(soloSave(slot) || '').get('room');
  try {
    const saved=await window.playerAPI('continue',{previous},token);
    if(revision!==continueRevision || token!==localStorage.getItem('sudoku-login') || slot!==resumeSlot()) return;
    if(saved.room) localStorage.setItem(slot,'?room='+saved.room+'&solo=1');
    else localStorage.removeItem(slot);
    showContinue();
  } catch { /* Keep the last known save if the server is unreachable. */ }
}
$('continueGame').onclick = async () => {
  const token=localStorage.getItem('sudoku-login');
  // Recheck before opening in case another device just replaced this game.
  await refreshContinue();
  if(token!==localStorage.getItem('sudoku-login')) return;
  const saved = savedGame();
  if (saved) {
    sessionStorage.setItem('duel-continue',saved);
    location.search = saved;
  }
};
window.addEventListener('pageshow',refreshContinue);
window.addEventListener('online',refreshContinue);
window.addEventListener('offline',showContinue);
window.addEventListener('storage',event=>{
  if(!event.key || event.key.startsWith('duel-unfinished:')) showContinue();
});
function forgetCurrentRoom() {
  if (localStorage.getItem(joinedSlot) === location.search) localStorage.removeItem(joinedSlot);
  refreshContinue();
}
function screen(id) {
  if (id !== 'challenge' && id !== 'lobby' && $('rulesPanel').open) $('rulesPanel').close();
  for (const name of ['home','challenge','soloLoading','lobby','race']) $(name).hidden = id !== name;
}
function closeCodeEntry() {
  $('codeInput')?.remove();
  $('joinRoom').hidden = true;
  $('openCodeEntry').hidden = false;
  $('openCodeEntry').setAttribute('aria-expanded','false');
}
$('openCodeEntry').onclick = () => {
  const field = $('codeTemplate').content.firstElementChild.cloneNode(true);
  field.oninput = () => field.setCustomValidity('');
  $('codeTemplate').after(field);
  $('joinRoom').hidden = false;
  $('openCodeEntry').setAttribute('aria-expanded','true');
  $('openCodeEntry').hidden = true;
  field.focus();
};
function awayKey() {
  return joinedSlot+':away:'+location.search;
}
function pauseOnExit() {
  continueRequested = false;
  continuedPauseAt = undefined;
  if (!state?.board || state.winner !== null || $('race').hidden) return;
  localStorage.setItem(awayKey(),String(state.round));
  if (!state.tournament) send({type:'away'});
}
window.addEventListener('pagehide',pauseOnExit);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) pauseOnExit();
  else if (state && online) send({type:'sync'});
});
window.addEventListener('pagehide',closeCodeEntry);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) closeCodeEntry();
});
window.addEventListener('pageshow',() => {
  if (!$('home').hidden) window.scrollTo(0,0);
});
function send(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({round: state?.round, ...message}));
}
function status(message) { $('status').textContent = message; }
let lastRushClock, rushNotice;
function updateRushTurn(turn, deadline, time, active) {
  const turnLabel = state.winner !== null ? 'Finished' : turn === null ? 'Either player' : turn === state.seat ? 'Your turn' : 'Opponent’s turn';
  if (!active) {
    lastRushClock = rushNotice = null;
  } else {
    if (lastRushClock && lastRushClock.turn !== turn && time >= lastRushClock.deadline) {
      rushNotice = { reason: 'Time’s up', turn, until: lastRushClock.deadline + 2000 };
    }
    lastRushClock = { turn, deadline };
  }
  if (rushNotice && (time >= rushNotice.until || turn !== rushNotice.turn)) rushNotice = null;
  const label = rushNotice ? rushNotice.reason + '\n' + turnLabel : turnLabel;
  if ($('rushTurn').textContent !== label) $('rushTurn').textContent = label;
}
function rushClockAt(time) {
  const { turn, deadline, turnMs } = state.shared;
  if (!deadline || time < deadline) return { turn, deadline };
  const elapsedTurns = Math.floor((time - deadline) / turnMs);
  const firstTurn = turn === null ? 0 : 1 - turn;
  return { turn: (firstTurn + elapsedTurns) % 2, deadline: deadline + (elapsedTurns + 1) * turnMs };
}
function playable(type = 'move') {
  if (state?.shared && type !== 'erase') {
    const { turn } = rushClockAt(now());
    if (turn !== null && turn !== state.seat) return false;
  }
  return online && !state?.pause && state?.board && state.winner === null && now() >= state.until &&
    (!pending.size || (type === 'move' || type === 'note') &&
      [...pending.values()].every(edit => edit.type === 'move' || edit.type === 'note'));
}
function edit(type, digit, tapped = false) {
  if (!playable(type)) return;
  if (type === 'move' && state.board[selected] && !state.wrong[selected]) return;
  if (state.shared && type !== 'move' && !(type === 'erase' && state.wrong[selected])) return;
  if (type !== 'undo' && (selected < 0 || state.clues[selected])) return;
  boardAudio.unlock();
  if (socket?.readyState !== WebSocket.OPEN) return;
  if (type === 'note' && state.board[selected]) return;
  if (type === 'move' && digit === state.board[selected]) return;
  for (const edit of pending.values()) {
    if (edit.index === selected && edit.type === 'move') return;
  }
  const id = ++sequence;
  pending.set(id, {type, index:selected, digit, tapped});
  send({type, index:selected, digit, id, clean:localStorage.getItem('duel-clean')!=='off'});
  if (type === 'move' || type === 'note') {
    paintBoard();
    if (type === 'move') animatePlacement(selected);
  }
}
function animatePlacement(index) {
  if (reduced()) return;
  $('grid').children[index].animate([
    { transform: 'scale(.84)' },
    { transform: 'scale(1.08)', offset: .55 },
    { transform: 'scale(1)' }
  ], {duration: 235, easing: 'ease-out'});
}
// Keep server snapshots untouched. Replay only unconfirmed input on top of them.
function displayBoard() {
  if (!pending.size) return state;
  if (state.shared) {
    const { turn } = rushClockAt(now());
    if (turn !== null && turn !== state.seat) return state;
  }
  const board = [...state.board], notes = [...state.notes], wrong = [...state.wrong];
  for (const {type,index,digit} of pending.values()) {
    if (board[index] && !wrong[index]) continue;
    if (type === 'move') {
      board[index] = digit;
      wrong[index] = false;
      notes[index] = 0;
    } else if (type === 'note' && !board[index]) notes[index] ^= 1 << digit;
  }
  return {board, notes, wrong};
}
function move(digit, tapped = false) {
  if (!$('pad').children[digit-1].disabled) edit(pencil ? 'note' : 'move', digit, tapped);
}
function markCompletedDigits(board, wrong) {
  const counts = Array(10).fill(0);
  board.forEach((digit, index) => {
    if (digit && !wrong?.[index]) counts[digit]++;
  });
  for (let digit = 1; digit <= 9; digit++) {
    const key = $('pad').children[digit-1];
    key.dataset.left=9-counts[digit];
    const complete = counts[digit] === 9;
    key.classList.toggle('complete', complete);
    key.setAttribute('aria-label', complete ? digit+' complete, all nine placed' : String(digit));
  }
}
// Only a confirmed new placement can complete these four overlapping groups.
function completionWave(s, origin) {
  const row = Math.floor(origin / 9), column = origin % 9;
  const digit = s.board[origin];
  if (!digit || s.wrong[origin]) return 0;
  const groups = [[], [], [], []];
  const cells = s.board.map((value, i) => {
    const r = Math.floor(i / 9), c = i % 9;
    if (r === row) groups[0].push(i);
    if (c === column) groups[1].push(i);
    if (Math.floor(r / 3) === Math.floor(row / 3) && Math.floor(c / 3) === Math.floor(column / 3)) groups[2].push(i);
    if (value === digit && !s.wrong[i]) groups[3].push(i);
    return i;
  });
  const complete = group => group.length === 9 && group.every(i => s.board[i] && !s.wrong[i]);
  const finished = s.coop ? s.reason === 'solved' : s.shared ? s.winner !== null : s.winner === s.seat;
  const targets = finished ? cells : new Set(groups.filter(complete).flat());
  const delays = new Set();
  let duration = 0;
  for (const i of targets) {
    const tile = $('grid').children[i];
    const delay = Math.round(Math.hypot(Math.floor(i / 9) - row, i % 9 - column) * 62);
    delays.add(delay);
    tile.dataset.waveDigit = s.board[i];
    tile.style.setProperty('--wave-delay', delay+'ms');
    tile.classList.remove('wave');
    void tile.offsetWidth;
    tile.classList.add('wave');
    duration = Math.max(duration, delay + 455);
  }
  if (duration) boardAudio.playWave(delays);
  return duration;
}
async function pencilPressed() {
  const ready = boardAudio.unlock();
  togglePencil();
  await ready;
  boardAudio.play('tool');
}
function togglePencil() {
  pencil = !pencil;
  $('pencil').setAttribute('aria-pressed', String(pencil));
  $('mode').textContent = pencil ? 'On' : 'Off';
}
function choose(index, focus = false) {
  boardAudio.unlock();
  if (state?.coop && state.board && state.winner === null && selected !== index)
    send({type:'select', index});
  selected = index;
  paintBoard(true);
  if (focus) $('grid').children[index].focus();
}
function highlightsTile(index, selection) {
  return selection >= 0 && (index%9 === selection%9 || Math.floor(index/9) === Math.floor(selection/9) ||
    (Math.floor(index/27) === Math.floor(selection/27) && Math.floor(index%9/3) === Math.floor(selection%9/3)));
}
function paintBoard(selectionOnly = false) {
  if (!state?.board) return;
  const view = displayBoard();
  const partner = state.winner === null ? state.coop?.selection ?? -1 : -1;
  for (let i=0; i<81; i++) {
    const cell = $('grid').children[i];
    const value = view.board[i], marks = view.notes?.[i] || 0;
    const peer = highlightsTile(i, selected);
    const same = !!value && value === view.board[selected];
    cell.classList.toggle('peer', peer);
    cell.classList.toggle('same', same);
    cell.classList.toggle('conflict', i !== selected && peer && same && (view.wrong?.[selected] || view.wrong?.[i]));
    cell.classList.toggle('selected', i === selected);
    if (selectionOnly) continue;
    if (cell.classList.contains('wave') && Number(cell.dataset.waveDigit) !== view.board[i]) cell.classList.remove('wave');
    const owner = state.shared?.owners[i];
    cell.classList.toggle('blue-digit', owner === 0);
    cell.classList.toggle('red-digit', owner === 1);
    cell.classList.toggle('partner-selected', i === partner);
    cell.classList.toggle('given', !!state.clues[i]);
    cell.classList.toggle('wrong', !!view.wrong?.[i]);
    const label = [];
    if (marks && !value) {
      const notes = document.createElement('span');
      notes.className = 'notes';
      for (let d=1; d<=9; d++) {
        const mark = document.createElement('span');
        if (marks & (1 << d)) { mark.textContent = d; label.push(d); }
        notes.append(mark);
      }
      cell.replaceChildren(notes);
    } else cell.textContent = value || '';
    cell.setAttribute('aria-label', 'Row '+(1+Math.floor(i/9))+', column '+(1+i%9)+', '+
      (value || (marks ? 'notes '+label.join(', ') : 'empty'))+(owner === 0 ? ', blue' : owner === 1 ? ', red' : '')+(view.wrong?.[i] ? ', incorrect' : '')+(i === partner ? ', selected by your partner' : ''));
  }
}
function countIn(remaining) {
  const count = $('countIn');
  const seconds = Math.ceil(remaining / 1000);
  const label = seconds > 3 ? '' : seconds > 0 ? String(seconds) : 'Go!';
  const message = seconds > 3 ? 'Get ready' : seconds > 0 ? 'Starting in '+seconds+'…' : 'Opening the board…';
  if ($('wait').textContent !== message) $('wait').textContent = message;
  if (count.textContent === label) return;
  count.textContent = label;
  if (label && !reduced()) {
    count.animate([
      { opacity: 0, transform: 'scale(1.45)' },
      { opacity: 1, transform: 'scale(.91)', offset: .48 },
      { transform: 'scale(1)' }
    ], { duration: 390, easing: 'ease-out' });
  }
}

function tick() {
  if (!state) return;
  const t = now();
  if (state.start && !state.board) {
    countIn(state.start - t);
    if (state.start <= t && Date.now() >= nextSync) { nextSync=Date.now()+750; send({type:'sync'}); }
  }
  if (!state.board) return;
  const frozen = state.pause?.at;
  if (state.pause) {
    const countdown = state.pause.resumeAt;
    const seconds = Math.max(0, Math.ceil((countdown-t)/1000));
    const message = !online ? 'Reconnecting…' : countdown ? (seconds ? 'Resuming in '+seconds+'…' : 'Resuming…') : '';
    if (!$('continueWait').hidden) $('continueWait').textContent = message || 'Waiting for your opponent to resume…';
    if ($('resumeStatus').textContent !== message) $('resumeStatus').textContent = message;
    $('confirmLeave').disabled = $('leaveGame').disabled = !state.solo && !online;
    $('resumeGame').disabled = !online || state.pause.ready.includes(state.seat);
    if (countdown && seconds === 0 && online && Date.now() >= nextSync) {
      nextSync = Date.now()+750;
      send({type:'sync'});
    }
  }
  $('pauseGame').disabled = !online || state.winner !== null;
  const elapsed = Math.max(0, Math.floor(((state.end || frozen || t)-state.start)/1000));
  $('clock').textContent = Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
  const remaining = Math.ceil((state.until-(frozen || t))/1000);
  const coolingDown = remaining > 0 && state.winner === null;
  $('mistakeLabel').textContent = coolingDown ? 'Cooldown' : 'Mistakes';
  $('errors').textContent = coolingDown ? formatTime(remaining) : state.solo ? state.mistakes : state.mistakes+' / 3';
  if (state.shared) {
    const time = frozen || t;
    const { turn, deadline } = rushClockAt(time);
    const active = online && !state.pause && state.winner === null;
    const tenths = Math.max(0, Math.ceil((deadline-time)/100));
    const timer = $('rushTimer');
    const color = state.winner !== null || turn === null ? '' : turn === 0 ? 'blue' : 'red';
    if ((timer.dataset.color ?? '') !== color) {
      timer.dataset.color = color;
      if (!document.hidden && !reduced()) {
        const shadowColor = getComputedStyle($('grid')).borderTopColor;
        $('grid').animate([
          { boxShadow: '0 0 0 0 ' + shadowColor },
          { boxShadow: '0 0 0 4px ' + shadowColor, offset: 0.4 },
          { boxShadow: '0 0 0 0 ' + shadowColor }
        ], 480);
      }
    }
    $('rushSeconds').textContent = state.winner !== null ? '—' : (tenths/10).toFixed(1);
    updateRushTurn(turn, deadline, time, active);
    $('blueLight').classList.toggle('lit', active && turn !== 1);
    $('redLight').classList.toggle('lit', active && turn !== 0);
    $('errors').textContent = state.mistakes;
  }
  $('undo').disabled = !playable('undo') || !state.canUndo;
  $('erase').disabled = !playable('erase') || (state.shared && !state.wrong[selected]) || !!state.clues[selected] || !(state.board[selected] || state.notes?.[selected]);
  for (const key of $('pad').children) key.disabled = !playable() || key.classList.contains('complete');
}
function formatTime(seconds) {
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function showResult(s, total) {
  if (resultShown || !s.stats) return;
  resultShown = true;
  $('resultLevel').textContent = s.level+(params.has('practice') ? ' · Personal board' : ' · Final result');
  $('outcome').textContent = s.winner === -1 ? 'It’s a draw!' : s.solo ? 'Puzzle solved!' : s.winner === s.seat ? 'You won!' : 'Your opponent won.';
  const explanation = s.reason === 'left' ? 'Your opponent left the game. ' : s.reason === 'surrender' ? (s.winner === s.seat ? 'Your opponent surrendered. ' : 'You surrendered. ') : '';
  $('resultTime').textContent = explanation+'Match time · '+formatTime(Math.floor((s.end-s.start)/1000));
  $('stats').replaceChildren();
  $('opponentColumn').hidden = s.solo;
  for (const [name,key] of [['Correct tiles','filled'],['Mistakes','mistakes'],['Cooldowns','penalties']]) {
    if ((s.solo || s.shared) && key === 'penalties') continue;
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row'; heading.textContent = name; row.append(heading);
    for (const seat of (s.solo ? [s.seat] : [s.seat, 1-s.seat])) {
      const cell = document.createElement('td');
      cell.textContent = s.stats[seat][key]+(key === 'filled' ? ' / '+total : '');
      row.append(cell);
    }
    $('stats').append(row);
  }
  $('stats').closest('table').hidden = !!s.coop;
  if (s.coop) {
    $('outcome').textContent = s.reason === 'solved' ? 'Puzzle solved together!' : 'Co-op session ended';
    $('resultTime').textContent = s.reason === 'solved' ? 'You filled all '+total+' open tiles together.' : 'A player left the room.';
  }
  const won = s.coop ? s.reason === 'solved' : s.solo || s.winner === s.seat;
  $('result').classList.toggle('victory', won);
  $('result').showModal();
  finishExtras(s,won);
}
function seatStatus(id, joined, ready) {
  const label = $(id);
  label.textContent = ready ? '✓ Ready' : joined ? 'Joined' : 'Waiting to join';
  label.parentElement.dataset.state = ready ? 'ready' : joined ? 'joined' : 'waiting';
}
function render(s) {
  $('lobbyBack').href = s.tournament ? '?setup=tournament' : s.shared ? '?setup=shared' : s.coop ? '?setup=coop' : '?setup=duel';
  if (continueRequested) {
    continueRequested = false;
    if (!document.hidden && s.board && s.winner === null) {
      localStorage.removeItem(awayKey());
      if (s.pause) {
        continuedPauseAt = s.pause.at;
        if (!s.pause.ready.includes(s.seat)) send({type:'resume',pauseAt:s.pause.at,round:s.round});
      }
    }
  }
  if (!s.pause || s.pause.at !== continuedPauseAt) continuedPauseAt = undefined;
  if((s.pause||s.winner!==null)&&$('sheet').open && $('sheetTitle').textContent==='Game options')$('sheet').close();
  $('continueWait').hidden = continuedPauseAt === undefined || s.solo;
  if (s.winner !== null || s.tournament?.out) forgetCurrentRoom();
  else if (s.solo && soloRequested && !s.daily && !params.has('practice') && s.start && s.board &&
           (!state?.board || state.winner !== null || !state.start))
    localStorage.setItem(joinedSlot,location.search);
  if (sessionStorage.getItem('duel-create') === room) sessionStorage.removeItem('duel-create');
  if (s.reason === 'left' && s.winner !== s.seat && leavingRoom) {
    location.replace('./');
    return;
  }
  if (s.winner !== null || s.tournament?.out || s.tournament?.votes || s.tournament?.qualified.includes(s.seat)) {
    localStorage.removeItem(awayKey());
    if ($('awayPanel').open) $('awayPanel').close();
  }
  const previous = state;
  if(previous && previous.round!==s.round && $('sheet').open) $('sheet').close();
  if (s.shared && previous?.shared && previous.round === s.round && previous.board && !s.pause && s.winner === null) {
    const opponentMiss = s.shared.opponentMistakes > previous.shared.opponentMistakes;
    const noticeEnd = s.shared.deadline - s.shared.turnMs + 2000;
    if ((opponentMiss || s.mistakes > previous.mistakes) && s.serverTime < noticeEnd) {
      lastRushClock = null;
      rushNotice = opponentMiss ? null : { reason: '✕ You missed', turn: s.shared.turn, until: noticeEnd };
      if (opponentMiss && !document.hidden) boardAudio.play('opponentMiss');
    }
  } else {
    lastRushClock = rushNotice = null;
  }
  const confirmed = pending.get(s.ack);
  pending.delete(s.ack);
  if (!s.board || s.pause || s.winner !== null || previous?.round !== s.round) pending.clear();
  const moveIndex = confirmed?.type === 'move' ? confirmed.index : -1;
  if (confirmed && s.applied && s.round === previous?.round) {
    const {type:editType, tapped:keypadTap} = confirmed;
    const incorrect = s.wrong?.[moveIndex] || (s.shared && s.mistakes > previous.mistakes);
    if(editType==='move') vibrate(incorrect?[35,40,35]:12);
    if (editType === 'move' && (incorrect || !keypadTap)) boardAudio.play(incorrect ? 'incorrect' : 'correct');
    if (editType === 'erase') boardAudio.play('erase');
    if (editType === 'undo') boardAudio.play('tool');
  }
  let placed = confirmed && s.applied && previous?.round === s.round &&
    s.filled === previous.filled + 1 ? moveIndex : -1;
  if (s.shared && previous?.shared && previous.round === s.round && previous.board && s.board) {
    placed = s.shared.owners.findIndex((owner,i) => owner !== null && previous.shared.owners[i] === null);
  }
  if (previous && previous.round !== s.round) {
    clearTimeout(finishTimer); finishTimer = 0;
    $('result').close(); $('again').hidden = true;
    selected = -1; resultShown = false; status('');
    if (pencil) togglePencil();
  }
  $('modeTitle').textContent = s.solo ? 'Solo' : '1 vs 1';
  $('boardTitle').textContent = params.has('practice') ? 'Personal board' : s.daily ? 'Daily challenge' : params.has('offline') ? 'Offline solo' : s.solo ? 'Solo Sudoku' : 'Match board';
  $('opponentScore').hidden = s.solo || !!s.coop;
  if (s.coop) {
    $('modeTitle').textContent = $('lobbyTitle').textContent = $('boardTitle').textContent = 'Co-op Sudoku';
    $('myLabel').textContent = 'Shared progress';
    $('clock').hidden = $('undo').hidden = true;
    $('pauseClock').parentElement.hidden = true;
    $('pauseMineLabel').textContent = 'Shared progress';
    $('pausePartnerLabel').textContent = 'Friend';
    $('mistakeLabel').parentElement.hidden = true;
  }

  state = s; offset = s.serverTime-Date.now();
  const starting = !!s.start && !s.board;
  const lobby = $('lobby');
  if (starting && $('countIn').hidden) {
    for (const id of ['rulesPanel', 'playerCard']) {
      if ($(id).open) $(id).close();
    }
    $('countIn').textContent = '';
    // A reconnect joins the current beat instead of replaying the entrance.
    lobby.style.setProperty('--intro-offset', Math.min(0, s.start - now() - 4000)+'ms');
  }
  $('countIn').hidden = !starting;
  lobby.classList.toggle('starting', starting);
  lobby.classList.toggle('team', !!s.coop);
  lobby.classList.toggle('rush', !!s.shared);
  lobby.classList.toggle('red-side', !!s.shared && s.seat === 1);

  $('friendInvite').hidden = !!s.start || s.solo;
  $('practiceBoard').hidden = !s.tournament || !s.practiceRound;
  $('lobbyRules').disabled = false;
  $('lobbyLevel').textContent = s.level+' puzzle';
  $('raceLevel').textContent = s.level;
  $('rushScoreboard').hidden = !s.shared;
  if (s.shared) {
    $('blueLabel').textContent = s.seat === 0 ? 'Blue · You' : 'Blue · Rival';
    $('redLabel').textContent = s.seat === 1 ? 'Red · You' : 'Red · Rival';
    $('blueCount').textContent = s.seat === 0 ? s.filled : s.otherFilled;
    $('redCount').textContent = s.seat === 1 ? s.filled : s.otherFilled;
    $('modeTitle').textContent = $('lobbyTitle').textContent = 'Tile Rush';
    $('myLabel').textContent = s.seat === 0 ? 'You · Blue' : 'You · Red';
    $('opponentLabel').textContent = s.seat === 0 ? 'Rival · Red' : 'Rival · Blue';
    $('undo').hidden = $('pencil').hidden = true;
  }
  gameExtras(s);
  const t = s.tournament;
  if (t) {
    $('modeTitle').textContent = 'Tournament';
    $('boardTitle').textContent = 'Round '+s.round+' · '+(t.spots === 1 ? 'Final' : 'Top '+t.spots+' advance');
    $('pauseGame').hidden = true;
    $('opponentLabel').textContent = 'Leader';
    $('surrenderHelp').textContent = 'You will be eliminated from this tournament.';
    if (t.results && (t.votes || s.winner !== null)) {
      screen('lobby');
      document.querySelector('.seats').hidden = true;
      for (const id of ['codePanel','invite']) $(id).hidden = true;
      $('lobbyTitle').textContent = s.winner === null ? 'Round '+s.round+' results' :
        s.winner === s.seat ? 'You won the tournament!' : t.players[s.winner].name+' wins!';
      $('standings').hidden = false;
      $('standings').classList.add('results-list');
      $('standings').replaceChildren(...t.results.map((row,index) => {
        const item = document.createElement('li');
        const title = document.createElement('strong');
        title.textContent = '#'+(index+1)+'  '+t.players[row.seat].name+(s.seat === row.seat ? ' (you)' : '');
        const details = document.createElement('small');
        const time = row.elapsed == null ? 'Unfinished' : formatTime(Math.floor(row.elapsed/1000))+'.'+String(row.elapsed%1000).padStart(3,'0');
        details.textContent = 'Round '+row.round+' · '+time+' · '+row.filled+'/'+row.total+' tiles · Mistakes '+row.mistakes;
        const standing = document.createElement('span');
        standing.textContent = t.votes?.includes(row.seat) ? 'Qualified · Ready' : row.status;
        item.append(title,standing,details);
        return item;
      }));
      $('wait').textContent = t.votes ? t.votes.length+' / '+t.qualified.length+' qualifiers ready for round '+(s.round+1) : 'Final standings';
      $('ready').hidden = !t.votes || !t.qualified.includes(s.seat);
      $('ready').disabled = !online || !!t.votes?.includes(s.seat);
      $('readyLabel').textContent = t.votes?.includes(s.seat) ? 'Ready ✓' : 'Ready for next round';
      return;
    }
    $('standings').classList.remove('results-list');
    if (!s.board || t.out || t.qualified.includes(s.seat) || s.winner !== null) {
      screen('lobby');
      $('lobbyTitle').textContent = s.winner !== null ? (s.winner === s.seat ? 'You won the tournament!' : t.players[s.winner].name+' wins!') :
        !s.start ? 'Tournament lobby' : t.out ? 'Spectating' : t.qualified.includes(s.seat) ? 'You qualified!' : 'Round '+s.round;
      document.querySelector('.seats').hidden = true;
      $('standings').hidden = false;
      const sorted = [...t.players].sort((a,b) => Number(a.out)-Number(b.out) || b.filled-a.filled);
      $('standings').replaceChildren(...sorted.map(p => {
        const li = document.createElement('li');
        li.textContent = p.name+(p.seat === s.seat ? ' (you)' : '')+' · '+(s.winner === p.seat ? 'Champion' : p.out ? 'Eliminated' : t.qualified.includes(p.seat) ? 'Qualified' : s.start ? p.filled+' filled' : 'Joined');
        if (p.code && p.seat !== s.seat) {
          const profileLink=document.createElement('button');
          profileLink.className='roster-profile';
          profileLink.textContent=p.name+' ›';
          profileLink.onclick=()=>showLobbyProfile(p);
          li.replaceChildren(profileLink,li.textContent.slice(p.name.length));
        }
        return li;
      }));
      $('wait').textContent = !s.start ? t.players.length+' / 16 players joined' : s.winner !== null ? 'Tournament complete' : 'Round '+s.round+' · '+s.level;
      $('roomCode').textContent = room.slice(0,4)+'–'+room.slice(4);
      $('codePanel').hidden = $('invite').hidden = !!s.start;
      $('invite').disabled = false;
      $('ready').hidden = !!s.start || s.seat !== 0;
      $('ready').disabled = !online || t.players.length < 2;
      $('readyLabel').textContent = 'Start tournament';
      tick();
      return;
    }
  }
  if (!s.board) {
    screen('lobby');
    $('versus').textContent = s.coop ? '+' : 'VS';
    const self = s.lobbyPlayers?.[s.seat], rival = s.lobbyPlayers?.[1-s.seat];
    $('myName').textContent = self?.code ? self.name+' (you)' : 'You';
    const initial = player => Array.from(player.name)[0].toUpperCase();
    $('mySeat').parentElement.querySelector('.avatar').textContent = self?.code ? initial(self) : 'P'+(s.seat+1);
    $('opponentName').textContent = rival?.name || (s.joined ? 'Guest' : 'Open seat');
    const card = $('opponentCard');
    card.querySelector('.avatar').textContent = rival?.code ? initial(rival) : s.joined ? 'P'+(2-s.seat) : '…';
    for(const [seat,player] of [[$('mySeat'),self],[$('otherSeat'),rival]]) {
      const icon=seat.parentElement.querySelector('.avatar');
      icon.dataset.frame=player?.look?.frame || '';
      if(player?.look) {
        drawFace(icon,player.look.avatar);
        seat.previousElementSibling.append(make('small',player.look.title));
      }
    }
    card.disabled = starting || !rival?.code;
    card.onclick = rival?.code ? () => showLobbyProfile(rival) : null;
    card.title = rival?.code ? 'View '+rival.name+'’s profile' : '';
    if (!s.shared && !s.coop) $('lobbyTitle').textContent = '1v1 Duel';
    seatStatus('mySeat',true,s.ready);
    seatStatus('otherSeat',s.joined,s.otherReady);
    $('wait').textContent = !s.joined ? 'Waiting for your opponent…' : s.ready ? 'Waiting for your opponent to get ready…' : 'Opponent joined. Ready when you are.';
    if (s.coop) $('wait').textContent = !s.joined ? 'Waiting for your friend…' : s.ready ? 'Waiting for your friend to get ready…' : 'Your friend joined. Ready when you are.';
    $('ready').disabled = s.ready || !s.joined;
    $('readyLabel').textContent = s.ready ? 'Ready ✓' : s.coop ? 'Ready to solve' : 'Ready to race';
    $('invite').disabled = false;
    if (roomCodePattern.test(room)) {
      $('roomCode').textContent = room.slice(0,4)+'–'+room.slice(4);
      $('codePanel').hidden = false;
    }
  } else {
    screen('race');
    markCompletedDigits(s.board, s.wrong);
    if (selected < 0) selected = s.board.findIndex(n => !n);
    if (s.coop && selected >= 0 && s.winner === null && (!previous?.board || previous.round !== s.round || s.ack === 'join'))
      send({type:'select', index:selected});
    const total = s.clues.filter(n => !n).length;
    const filled = s.filled + (s.coop ? s.otherFilled : 0);
    $('mine').textContent = filled+' / '+total;
    if(previous && previous.filled!==s.filled && !reduced()) $('mine').animate([{scale:'1.14'},{scale:'1'}],250);
    $('race').style.setProperty('--progress', filled / total);
    $('theirs').textContent = (t ? Math.max(...t.players.filter(p=>!p.out).map(p=>p.filled)) : s.otherFilled)+' / '+total;
    if (document.hidden && s.tournament && s.winner === null) localStorage.setItem(awayKey(),String(s.round));
    const away = localStorage.getItem(awayKey()) === String(s.round);
    if ((away || document.hidden) && s.winner === null && !s.tournament &&
        (!s.pause || s.pause.ready.includes(s.seat))) send({type:'away'});
    if (s.tournament && away && s.winner === null) {
      if (!$('awayPanel').open) $('awayPanel').showModal();
    } else if ($('awayPanel').open) $('awayPanel').close();
    if (s.pause) {
      if ($('confirmSurrender').open) $('confirmSurrender').close();
      $('pauseClock').textContent = formatTime(Math.floor((s.pause.at-s.start)/1000));
      $('pauseMe').textContent = $('mine').textContent;
      $('pauseThem').textContent = $('theirs').textContent;
      $('pauseOpponent').hidden = s.solo;
      if (s.coop) $('pauseThem').hidden = true;
      $('myVote').textContent = s.pause.ready.includes(s.seat) ? 'Ready' : 'Paused';
      $('theirVote').textContent = s.pause.ready.includes(1-s.seat) ? 'Ready' : 'Paused';
      $('resumeGame').textContent = s.solo ? 'Resume' : s.pause.ready.includes(s.seat) ? 'Ready ✓' : 'Ready to resume';
      if (continuedPauseAt !== s.pause.at && !$('pausePanel').open) $('pausePanel').showModal();
    } else if ($('pausePanel').open) $('pausePanel').close();
    $('surrender').hidden = s.solo || !!s.coop || s.winner !== null;
    paintBoard();
    const coopMove = s.coop?.lastMove;
    if (s.coop) {
      const newMove = coopMove && previous?.round === s.round && previous.board &&
        coopMove.index !== previous.coop?.lastMove?.index;
      placed = newMove ? coopMove.index : -1;
    }
    if (placed >= 0 && !reduced() && coopMove?.seat === 1-s.seat) {
      $('grid').children[placed].animate([
        {boxShadow:'inset 0 0 0 4px #a95c00', backgroundColor:'#ffdf9a'},
        {boxShadow:'inset 0 0 0 4px #a95c00', backgroundColor:'#ffdf9a', offset:0.6},
        {boxShadow:'inset 0 0 0 0 transparent'}
      ], 1250);
    }
    if (placed >= 0 && placed !== moveIndex) animatePlacement(placed);
    const waveDuration = placed >= 0 && !reduced()
      ? completionWave(s, placed) : 0;
    if (s.winner !== null) {
      if ($('confirmSurrender').open) $('confirmSurrender').close();
      if ($('leavePanel').open) $('leavePanel').close();
      $('rematch').hidden = s.reason === 'left';
      $('rematch').disabled = !s.solo && s.rematch;
      $('rematch').textContent = s.solo ? 'Play again' : s.coop ? 'Solve another' : 'Rematch';
      $('rematchStatus').textContent = s.coop ? (s.rematch ? 'Waiting for your friend…' : s.otherRematch ? 'Your friend wants to solve another puzzle.' : '') : s.rematch ? 'Waiting for your opponent to accept…' : s.otherRematch ? 'Your opponent wants a rematch.' : '';
      if (waveDuration) {
        finishTimer = setTimeout(() => {
          finishTimer = 0;
          $('again').hidden = false;
          showResult(state,total);
        }, waveDuration);
      } else if (!finishTimer) {
        $('again').hidden = false;
        showResult(s,total);
      }
    }
  }
  tick();
}
function connect() {
  const base = new URL(window.SUDOKU_SERVER || location.origin);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname='/room/'+room;
  joinedSlot = resumeSlot()+(params.has('offline')?':local':params.has('daily')?':challenge':'');
  const slot = 'duel-player-'+room+(localStorage.getItem('sudoku-profile-code') || '');
  let key = localStorage.getItem(slot);
  if (!key) { key=crypto.randomUUID(); localStorage.setItem(slot,key); }
  socket = params.has('offline') && soloRequested ? localBoard() : new WebSocket(base);
  socket.onopen = () => {
    online = true; status('');
    send({type:'join',key,id:'join',daily:params.has('daily')||undefined,coop:params.has('coop') || undefined,token:localStorage.getItem('sudoku-login') || undefined,version:2,practice:params.has('practice') ? Number(params.get('practice')) : undefined,shared:params.has('shared'),tournament:params.get('tournament'),solo:soloRequested,level:sessionStorage.getItem('duel-level'),create:sessionStorage.getItem('duel-create') === room});
  };
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if(message.type==='reaction') return showReaction(message);
    if (message.type !== 'partnerSelection') return render(message);
    if (state?.coop && state.board && state.round === message.round && state.winner === null) {
      state.coop.selection = message.index;
      paintBoard();
    }
  };
  socket.onclose = event => {
    online=false; pending.clear(); paintBoard(); if ($('confirmSurrender').open) $('confirmSurrender').close(); $('ready').disabled=true;
    if (event.code === 1008) {
      if (event.reason === 'Code already in use') { createRoom(soloRequested, params.get('tournament'), params.has('shared'), params.has('coop')); return; }
      if (['Room not found','Player not found','Board unavailable'].includes(event.reason)) forgetCurrentRoom();
      screen('home');
      history.replaceState(null,'',location.pathname);
      status(event.reason+'. Check the code or create a new room.');
      window.scrollTo(0,0);
      return;
    }
    status('Connection lost. Reconnecting…');
    clearTimeout(retry); retry=setTimeout(connect,2000);
  };
}
function createRoom(solo = false, tournament = '', shared = false, coop = false, extra='') {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = solo ? crypto.randomUUID() : Array.from(bytes, byte => alphabet[byte % 32]).join(''); sessionStorage.setItem('duel-create',id);
  if (!room || !$('home').hidden || !$('challenge').hidden) sessionStorage.setItem('duel-level',tournament ? setupChoice('startLevel') : setupChoice('difficulty'));
  location.search='?room='+id+(solo ? '&solo=1'+(extra||(!navigator.onLine?'&offline=1':'')) : shared ? '&shared=1' : coop ? '&coop=1' : tournament ? '&tournament='+tournament : '');
}
function setupChoice(group) {
  return document.querySelector('#challenge input[name="'+group+'"]:checked').value;
}
const cooldownRule = 'Every three mistakes trigger a cooldown. The first lasts 10 seconds, and later cooldowns last longer.';
const modeRules = {
  coop: ['Co-op Sudoku',
    'Both players work on one board. Play whenever you spot a number.',
    'An amber outline marks your friend’s tile. Their new digits flash amber.',
    'You can both add and erase pencil notes. Correct digits clear the notes on that tile for both players. Wrong guesses stay private.',
    'Fill the board together to finish the puzzle.'],
  solo: ['Solo Sudoku',
    'Fill each row, column, and 3×3 box with the digits 1–9, using each digit once.',
    'Use Pencil for possible digits. Incorrect entries appear in red and count as mistakes.',
    'Complete the puzzle at your own pace.'],
  duel: ['1v1 Duel',
    'Both players press Ready, then race on separate copies of the same puzzle.',
    cooldownRule,
    'The first player to complete their board wins. Surrendering gives your opponent the win.'],
  rush: ['Tile Rush',
    'Share one board. The host claims blue tiles and the guest claims red tiles.',
    'Both players have 20 seconds to open. If neither plays, Blue takes the first turn. Each correct digit claims a tile and resets your clock to 20 seconds.',
    'A wrong digit or an expired clock immediately gives your opponent a fresh 20 seconds. The board frame shows whose turn it is.',
    'When the board is full, the player with the most tiles wins. Equal scores are a draw.'],
  single: ['Tournament · Single race',
    'The host starts once 2–16 players have joined. Everyone gets the same puzzle at the chosen difficulty.',
    cooldownRule,
    'The first correct finish wins and ends the race for everyone.'],
  elimination: ['Tournament · Elimination',
    'The host starts with 2–16 players. Everyone gets the same puzzle each round.',
    'The fastest finishers advance. Depending on the starting field, the next cutoff is 8, 4, or 2 players. In the final, the first finisher wins.',
    cooldownRule,
    'After each round, check the standings. All qualifiers must press Ready for the next countdown. Eliminated players can watch. Difficulty rises each round up to Extreme.']
};
function showRules(mode) {
  const [title, ...rules] = modeRules[mode];
  $('rulesTitle').textContent = title+' rules';
  $('rulesList').replaceChildren(...rules.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  $('rulesPanel').showModal();
}
$('setupRules').onclick = () => {
  if ($('challengeTabs').hidden) return showRules('solo');
  if (!$('tournamentOptions').hidden) return showRules(setupChoice('format'));
  if ($('coopTab').getAttribute('aria-pressed') === 'true') return showRules('coop');
  showRules($('sharedTab').getAttribute('aria-pressed') === 'true' ? 'rush' : 'duel');
};
$('lobbyRules').onclick = () => showRules(state.tournament?.format ?? (state.shared ? 'rush' : state.coop ? 'coop' : 'duel'));
function challengeTab(tournament, shared = false, coop = false) {
  $('coopTab').setAttribute('aria-pressed', coop);
  $('sharedTab').setAttribute('aria-pressed', shared);
  $('levelField').hidden = tournament;
  $('duelTab').setAttribute('aria-pressed', !tournament && !shared && !coop);
  $('tournamentTab').setAttribute('aria-pressed', tournament);
  $('tournamentOptions').hidden = !tournament;
  $('makeRoom').textContent = tournament ? 'Create tournament' : shared ? 'Create Tile Rush room' : coop ? 'Create co-op room' : 'Create duel';
}
function openSetup(solo) {
  screen('challenge');
  challengeTab(false);
  $('challengeTabs').hidden = solo;
  $('setupTitle').textContent = solo ? 'Solo Sudoku' : 'Challenge a friend';
  if (solo) $('makeRoom').textContent = 'Start puzzle';
  $('setupTitle').focus({preventScroll:true});
}
$('create').onclick = () => openSetup(false);
$('coopTab').onclick = () => challengeTab(false,false,true);
$('sharedTab').onclick = () => challengeTab(false,true);
$('duelTab').onclick = () => challengeTab(false);
$('tournamentTab').onclick = $('format').onchange = () => challengeTab(true);
$('makeRoom').onclick = () => createRoom($('challengeTabs').hidden, $('tournamentOptions').hidden ? '' : setupChoice('format'), $('sharedTab').getAttribute('aria-pressed') === 'true', $('coopTab').getAttribute('aria-pressed') === 'true');
$('solo').onclick = () => openSetup(true);
$('again').onclick = () => $('result').showModal();
$('rematch').onclick = () => {
  if (state.solo) {
    sessionStorage.setItem('duel-level', state.level);
    createRoom(true,'',false,false,params.has('offline')?'&offline=1':'');
  } else if (online && !state.rematch) send({type:'rematch'});
};
$('joinRoom').onsubmit = event => {
  event.preventDefault();
  const field = $('codeInput');
  const code = field.value.toUpperCase().replace(/[\s–-]/g,'');
  if (!roomCodePattern.test(code)) {
    field.setCustomValidity('Enter the eight letters and numbers shown in the lobby.');
    field.reportValidity(); return;
  }
  location.search = '?room='+code;
};
$('copyCode').onclick = async () => {
  try { await navigator.clipboard.writeText(room); $('copied').textContent = 'Room code copied.'; }
  catch { $('copied').textContent = 'Share the room code shown above.'; }
};
$('invite').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); $('copied').textContent='Invite copied.'; }
  catch { $('copied').textContent='Share this address: '+location.href; }
};
$('undo').onclick = () => edit('undo');
$('erase').onclick = () => edit('erase');
$('pencil').onclick = pencilPressed;
$('pauseGame').onclick = () => send({type:'pause'});
$('resumeGame').onclick = () => {
  localStorage.removeItem(awayKey());
  if (state?.pause) send({type:'resume',pauseAt:state.pause.at});
};
$('leaveGame').onclick = () => {
  $('leaveHelp').textContent = state.solo ? 'Your puzzle is saved. Continue it from the home screen.' : state.coop ? 'Leaving will end this shared puzzle for both players.' : 'Your opponent will win and you’ll return to the home screen.';
  $('leavePanel').showModal();
};
$('stay').onclick = () => $('leavePanel').close();
$('confirmLeave').onclick = () => {
  if (state.solo) location.replace('./');
  else if (online) { leavingRoom = true; send({type:'leave'}); }
};
$('awayPanel').oncancel = event => event.preventDefault();
$('returnToTournament').onclick = () => {
  localStorage.removeItem(awayKey());
  $('awayPanel').close();
};
$('pausePanel').oncancel = event => event.preventDefault();
$('surrender').onclick = () => {
  if (online && state?.winner === null) $('confirmSurrender').showModal();
};
$('keepPlaying').onclick = () => $('confirmSurrender').close();
$('giveUp').onclick = () => {
  if (online && state?.winner === null) send({type:'surrender'});
  $('confirmSurrender').close();
};
function viewBoard() {
  if (!state.practiceRound) return $('result').close();
  location.search = '?room='+room+'&solo=1&practice='+state.practiceRound;
}
$('review').onclick = $('practiceBoard').onclick = viewBoard;
$('ready').onclick = () => send({type:state?.tournament?.votes ? 'roundReady' : state?.tournament ? 'start' : 'ready'});
for (let i=0;i<81;i++) {
  const cell=document.createElement('button'); cell.className='tile';
  cell.onanimationend = e => { if (e.animationName === 'tile-wave') cell.classList.remove('wave'); };
  cell.onfocus=()=>{ if (selected !== i) choose(i); };
  cell.onclick=()=>{if(selected !== i)choose(i);if(heldDigit)move(heldDigit,true)}; $('grid').append(cell);
}
for (let d=1;d<=9;d++) {
  const key=document.createElement('button'); key.textContent=d;
  key.onclick=()=>tapDigit(d); $('pad').append(key);
}
document.addEventListener('keydown', e => {
  if ($('sheet').open || $('awayPanel').open || $('profilePanel').open || $('race').hidden || !state?.board || state.pause || state.winner !== null || $('leavePanel').open || $('confirmSurrender').open || e.altKey) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); edit('undo'); }
    return;
  }
  if (!state.shared && e.key.toLowerCase() === 'p' && !e.repeat) pencilPressed();
  if (['Delete','Backspace'].includes(e.key)) { e.preventDefault(); edit('erase'); }
  if (/^[1-9]$/.test(e.key) && !e.repeat) move(Number(e.key));
  const step={ArrowUp:-9,ArrowDown:9,ArrowLeft:-1,ArrowRight:1}[e.key];
  if (step) { e.preventDefault(); choose(Math.min(80,Math.max(0,selected+step)),true); }
});
if (room) {
  screen(soloRequested ? 'soloLoading' : 'lobby');
  $('ready').disabled=true; $('invite').disabled=true;
  $('wait').textContent='Connecting to the match…';
  if (location.hostname.endsWith('.github.io') && !window.SUDOKU_SERVER)
    status('Multiplayer setup is incomplete. Set the Worker URL in docs/config.js.');
  else window.addEventListener("DOMContentLoaded",connect,{once:true});
}
if (!room && ['duel','shared','tournament','coop'].includes(params.get('setup'))) {
  openSetup(false);
  challengeTab(params.get('setup') === 'tournament',params.get('setup') === 'shared',params.get('setup') === 'coop');
}
setInterval(tick,100);
