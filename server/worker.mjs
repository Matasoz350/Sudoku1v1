import { practiceSeed, personalGame, newSharedBoard, newRace, join, change, snapshot } from './race.mjs';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/room/')) return env.ASSETS.fetch(request);
    const id = path.slice(6);
    if (!uuid.test(id) && !/^[A-HJ-NP-Z2-9]{8}$/.test(id)) return new Response('Invalid room', { status: 400 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(request);
  }
};

export class RaceRoom {
  constructor(ctx) { this.ctx = ctx; }
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 300) return ws.close(1008, 'Invalid message');
    let action;
    try { action = JSON.parse(raw); } catch { return ws.close(1008, 'Invalid message'); }
    if (!action || typeof action !== 'object') return ws.close(1008, 'Invalid message');
    await this.ctx.blockConcurrencyWhile(async () => {
      let game = await this.ctx.storage.get('race');
      // Store tournament boards separately so thirteen undo histories fit comfortably.
      if (game?.playerCount) {
        const keys = Array.from({length: game.playerCount}, (_,i) => 'player:'+i);
        const rows = await this.ctx.storage.get(keys);
        game.players = keys.map(k => rows.get(k));
      }
      const attachment = ws.deserializeAttachment();
      if (attachment?.practice || (action.type === 'join' && Number.isInteger(action.practice))) {
        let storageKey = attachment?.practice;
        let personal;
        if (!storageKey) {
          const seat = game?.players.findIndex(p => p.key === action.key) ?? -1;
          if (seat < 0) return ws.close(1008, 'Player not found');
          storageKey = 'practice:'+seat+':'+action.practice;
          personal = await this.ctx.storage.get(storageKey);
          if (!personal) {
            const seed = practiceSeed(game, seat);
            if (!seed || seed.round !== action.practice) return ws.close(1008, 'Board unavailable');
            personal = personalGame(seed, action.key, Date.now());
            await this.ctx.storage.put(storageKey,personal);
          }
          ws.serializeAttachment({ practice:storageKey });
        } else personal = await this.ctx.storage.get(storageKey);
        const now = Date.now();
        const applied = !['join','sync'].includes(action.type) && change(personal,0,action,now);
        if (applied) await this.ctx.storage.put(storageKey,personal);
        return ws.send(JSON.stringify({ ...snapshot(personal,0,now), ack:action.id, applied }));
      }
      const priorRound = game?.round;
      let seat = ws.deserializeAttachment()?.seat;
      const now = Date.now();
      if (seat === undefined) {
        if (action.type !== 'join' || typeof action.key !== 'string' || !uuid.test(action.key))
          return ws.close(1008, 'Invalid player');
        if (!game && !action.create) return ws.close(1008, 'Room not found');
        if (game && action.create && !game.players.some(player => player.key === action.key))
          return ws.close(1008, 'Code already in use');
        if (!game) {
          const tournament = action.tournament === 'single' || action.tournament === 'elimination';
          game = newRace(action.level ?? (tournament ? 'Easy' : 'Medium'));
          if (!tournament && !action.solo && action.shared === true) game.shared = newSharedBoard();
          if (tournament) game.tournament = { format: action.tournament, qualified: [] };
          if (!tournament && action.solo === true) {
            game.solo = true;
            game.start = now;
          }
        }
        seat = join(game, action.key);
        if (seat < 0) return ws.close(1008, 'Room is full');
        ws.serializeAttachment({ seat, version: action.version === 2 ? 2 : 1 });
      } else if (action.type === 'sync') {
        return ws.send(JSON.stringify({ ...this.view(ws, game, seat, now), ack: action.id }));
      } else if (!change(game, seat, action, now)) {
        return ws.send(JSON.stringify({ ...this.view(ws, game, seat, now), ack: action.id }));
      }
      if (game.tournament) {
        const { players, ...room } = game;
        const rows = { race: { ...room, playerCount: players.length } };
        if (priorRound !== game.round) players.forEach((p,i) => { rows['player:'+i] = p; });
        else rows['player:'+seat] = players[seat];
        await this.ctx.storage.put(rows);
      } else await this.ctx.storage.put('race', game);
      for (const peer of this.ctx.getWebSockets()) {
        const slot = peer.deserializeAttachment()?.seat;
        if (slot !== undefined && peer.readyState === 1) peer.send(JSON.stringify({ ...this.view(peer, game, slot, now), applied: peer === ws && action.id !== undefined, ack: peer === ws ? action.id : undefined }));
      }
    });
  }
  view(ws, game, seat, now) {
    const view = snapshot(game, seat, now);
    // Previously loaded clients cannot replace an occupied tile.
    if (view.board && ws.deserializeAttachment()?.version !== 2) {
      view.board = view.board.map((digit,index) => view.wrong[index] ? 0 : digit);
    }
    return view;
  }
  webSocketClose(ws, code) { if (ws.readyState < 2) ws.close(code === 1006 ? 1000 : code); }
}
