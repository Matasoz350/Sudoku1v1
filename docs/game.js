'use strict';
const $ = id => document.getElementById(id);
const room = new URLSearchParams(location.search).get('room');
let socket, state, selected = -1, offset = 0, retry, pending = false, nextSync = 0, online = false;
const now = () => Date.now() + offset;
function screen(id) {
  for (const name of ['home','lobby','race']) $(name).hidden = id !== name;
}
function send(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}
function status(message) { $('status').textContent = message; }
function playable() {
  return online && state?.board && state.winner === null && now() >= state.until && !pending;
}
function move(digit) {
  if (!playable() || selected < 0 || state.board[selected]) return;
  pending = true;
  send({ type:'move', index:selected, digit });
}
function choose(index, focus = false) {
  selected = index;
  paintBoard();
  if (focus) $('grid').children[index].focus();
}
function paintBoard() {
  if (!state?.board) return;
  for (let i=0; i<81; i++) {
    const cell = $('grid').children[i];
    cell.textContent = state.board[i] || '';
    cell.classList.toggle('given', !!state.clues[i]);
    cell.classList.toggle('peer', selected >= 0 && (i%9 === selected%9 || Math.floor(i/9) === Math.floor(selected/9)));
    cell.classList.toggle('selected', i === selected);
    cell.setAttribute('aria-label', 'Row '+(1+Math.floor(i/9))+', column '+(1+i%9)+', '+(state.board[i] || 'empty'));
  }
}
function tick() {
  if (!state) return;
  const t = now();
  if (state.start && !state.board) {
    const seconds = Math.ceil((state.start-t)/1000);
    $('wait').textContent = seconds > 0 ? 'Starting in '+seconds+'…' : 'Opening the board…';
    if (seconds <= 0 && Date.now() >= nextSync) { nextSync=Date.now()+750; send({type:'sync'}); }
  }
  if (!state.board) return;
  const elapsed = Math.max(0, Math.floor(((state.end || t)-state.start)/1000));
  $('clock').textContent = Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
  const remaining = Math.ceil((state.until-t)/1000);
  $('penalty').textContent = remaining > 0 && state.winner === null ? 'Cooldown · '+remaining+'s left' : '';
  for (const key of $('pad').children) key.disabled = !playable();
}
function render(s) {
  const previous = state;
  state = s; offset = s.serverTime-Date.now(); pending = false;
  if (!s.board) {
    screen('lobby');
    $('wait').textContent = !s.joined ? 'Waiting for your opponent…' : s.ready ? 'Waiting for your opponent to get ready…' : 'Opponent joined. Ready when you are.';
    $('ready').disabled = s.ready || !s.joined;
    $('ready').textContent = s.ready ? 'Ready ✓' : 'Ready to race';
    $('invite').disabled = false;
  } else {
    screen('race');
    if (selected < 0) selected = s.board.findIndex(n => !n);
    const total = s.clues.filter(n => !n).length;
    $('mine').textContent = s.filled+' / '+total;
    $('theirs').textContent = s.otherFilled+' / '+total;
    for (const [id,value] of [['mybar',s.filled],['theirbar',s.otherFilled]]) {
      $(id).max=total; $(id).value=value;
    }
    $('errors').textContent = s.mistakes+' / 3';
    if (previous && (s.mistakes > previous.mistakes || s.penalties > previous.penalties)) status('Incorrect digit. Try that tile again.');
    if (previous && s.filled > previous.filled) status('');
    if (s.winner !== null) {
      status(s.winner === s.seat ? 'You won the duel!' : 'Your opponent finished first.');
      $('again').hidden = false;
    }
    paintBoard();
  }
  tick();
}
function connect() {
  const base = new URL(window.SUDOKU_SERVER || location.origin);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname='/room/'+room;
  const slot = 'duel-player-'+room;
  let key = localStorage.getItem(slot);
  if (!key) { key=crypto.randomUUID(); localStorage.setItem(slot,key); }
  socket = new WebSocket(base);
  socket.onopen = () => {
    online = true; status('');
    send({type:'join',key,create:sessionStorage.getItem('duel-create') === room});
  };
  socket.onmessage = event => render(JSON.parse(event.data));
  socket.onclose = event => {
    online=false; pending=false; $('ready').disabled=true;
    if (event.code === 1008) { status(event.reason+'. Open a new invite or return home.'); return; }
    status('Connection lost. Reconnecting…');
    clearTimeout(retry); retry=setTimeout(connect,2000);
  };
}
$('create').onclick = () => {
  const id = crypto.randomUUID(); sessionStorage.setItem('duel-create',id);
  location.search='?room='+id;
};
$('invite').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); $('copied').textContent='Invite copied.'; }
  catch { $('copied').textContent='Share this address: '+location.href; }
};
$('ready').onclick = () => send({type:'ready'});
for (let i=0;i<81;i++) {
  const cell=document.createElement('button'); cell.className='tile';
  cell.onclick=()=>choose(i); $('grid').append(cell);
  const art=document.createElement('span');
  art.textContent='070000309050600000601000570000070050000508000020060000087000106000003020209000080'[i].replace('0','');
  if ([11,21,40,60,70].includes(i)) art.className='accent';
  $('poster').append(art);
}
for (let d=1;d<=9;d++) {
  const key=document.createElement('button'); key.textContent=d;
  key.onclick=()=>move(d); $('pad').append(key);
}
document.addEventListener('keydown', e => {
  if (!state?.board || e.ctrlKey || e.altKey || e.metaKey) return;
  if (/^[1-9]$/.test(e.key) && !e.repeat) move(Number(e.key));
  const step={ArrowUp:-9,ArrowDown:9,ArrowLeft:-1,ArrowRight:1}[e.key];
  if (step) { e.preventDefault(); choose(Math.min(80,Math.max(0,selected+step)),true); }
});
if (room) {
  screen('lobby'); $('ready').disabled=true; $('invite').disabled=true;
  $('wait').textContent='Connecting to the match…';
  if (location.hostname.endsWith('.github.io') && !window.SUDOKU_SERVER)
    status('Multiplayer setup is incomplete. Set the Worker URL in docs/config.js.');
  else connect();
}
setInterval(tick,200);
