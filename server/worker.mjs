import { newRace, join, change, snapshot } from './race.mjs';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/room/')) return env.ASSETS.fetch(request);
    const id = path.slice(6);
    if (!uuid.test(id)) return new Response('Invalid room', { status: 400 });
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
      let seat = ws.deserializeAttachment()?.seat;
      const now = Date.now();
      if (seat === undefined) {
        if (action.type !== 'join' || typeof action.key !== 'string' || !uuid.test(action.key))
          return ws.close(1008, 'Invalid player');
        if (!game && !action.create) return ws.close(1008, 'Room not found');
        game ??= newRace();
        seat = join(game, action.key);
        if (seat < 0) return ws.close(1008, 'Room is full');
        ws.serializeAttachment({ seat });
      } else if (action.type === 'sync') {
        return ws.send(JSON.stringify(snapshot(game, seat, now)));
      } else if (!change(game, seat, action, now)) {
        return ws.send(JSON.stringify(snapshot(game, seat, now)));
      }
      await this.ctx.storage.put('race', game);
      for (const peer of this.ctx.getWebSockets()) {
        const slot = peer.deserializeAttachment()?.seat;
        if (slot !== undefined && peer.readyState === 1) peer.send(JSON.stringify(snapshot(game, slot, now)));
      }
    });
  }
  webSocketClose(ws, code) { if (ws.readyState < 2) ws.close(code === 1006 ? 1000 : code); }
}
