import { directory, records } from './profiles.mjs';
export { PlayerDirectory } from './profiles.mjs';
import { dailyRace, practiceSeed, personalGame, newSharedBoard, newCoopBoard, newRace, join, change, snapshot } from './race.mjs';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if(path==='/activity-stream' && request.headers.get('Upgrade')?.toLowerCase()==='websocket')
      return directory(env).fetch(request);
    if (path.startsWith('/api/')) {
      if (request.method !== 'POST') return new Response('POST required',{status:405});
      return directory(env).fetch(request);
    }
    if (!path.startsWith('/room/')) return env.ASSETS.fetch(request);
    const id = path.slice(6);
    if (!uuid.test(id) && !/^[A-HJ-NP-Z2-9]{8}$/.test(id)) return new Response('Invalid room', { status: 400 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(request);
  }
};

export class RaceRoom {
  constructor(ctx,env) { this.ctx = ctx; this.env=env; }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(path==='/solo-owner'){
      const game=await this.ctx.storage.get('race');
      const valid=game?.solo && !game.daily && game.winner===null && game.players[0]?.profile===await request.text();
      return new Response(null,{status:valid?204:404});
    }
    if (path === '/invite-info') {
      const id=await request.text();
      const game=await this.ctx.storage.get('race');
      if(!game || game.solo || game.start) return new Response(null,{status:409});
      const players=game.players || [...(await this.ctx.storage.get(Array.from({length:game.playerCount},(_,i)=>'player:'+i))).values()];
      if(!players.some(p=>p.profile===id) || players.length >= (game.tournament?16:2)) return new Response(null,{status:409});
      return new Response(game.tournament?'Tournament':game.shared?'Tile Rush':game.coop?'Co-op':'1v1 Duel');
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const room=path.slice('/room/'.length);
    if(uuid.test(room)) server.serializeAttachment({room});
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 300) return ws.close(1008, 'Invalid message');
    let action;
    try { action = JSON.parse(raw); } catch { return ws.close(1008, 'Invalid message'); }
    if (!action || typeof action !== 'object') return ws.close(1008, 'Invalid message');
    await this.ctx.blockConcurrencyWhile(async () => {
      const selection = ws.deserializeAttachment();
      if(selection?.watch) return;
      if (action.type === 'select') {
        if (!selection?.coop || action.round !== selection.round ||
            !Number.isInteger(action.index) || action.index < 0 || action.index > 80 ||
            selection.index === action.index) return;
        ws.serializeAttachment({ ...selection, index: action.index });
        for (const peer of this.ctx.getWebSockets()) {
          const other = peer.deserializeAttachment();
          if (peer.readyState === 1 && other?.coop && other.seat !== selection.seat)
            peer.send(JSON.stringify({ type: 'partnerSelection', round: action.round, index: action.index }));
        }
        return;
      }
      let game = await this.ctx.storage.get('race');
      if(action.type==='watch'){
        if(selection || !game?.ticket || game.ticket!==action.ticket || game.winner!==null)
          return ws.close(1008,'Spectating unavailable');
        ws.serializeAttachment({watch:true});
        return this.watch(ws,game,Date.now());
      }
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
      const finishedBefore = game?.winner != null;
      const priorRound = game?.round;
      let seat = ws.deserializeAttachment()?.seat;
      const now = Date.now();
      const before=game?.players[seat]?.board?.slice();
      if (seat === undefined) {
        if (action.type !== 'join' || typeof action.key !== 'string' || !uuid.test(action.key))
          return ws.close(1008, 'Invalid player');
        if (!game && !action.create) return ws.close(1008, 'Room not found');
        if (game && action.create && !game.players.some(player => player.key === action.key))
          return ws.close(1008, 'Code already in use');
        if (!game) {
          const tournament = action.tournament === 'single' || action.tournament === 'elimination';
          game = newRace(action.level ?? (tournament ? 'Easy' : 'Medium'));
          if (!tournament && !action.solo && action.coop === true) game.coop = newCoopBoard(game);
          else if (!tournament && !action.solo && action.shared === true) game.shared = newSharedBoard();
          if (tournament) game.tournament = { format: action.tournament, qualified: [] };
          if (!tournament && action.solo === true) {
            if(action.daily===true) game=dailyRace(now);
            game.solo = true;
            game.start = now;
            if(!game.daily) game.created=now;
          }
        }
        let profile;
        if (action.token) {
          const identity=await directory(this.env).fetch('https://internal/identity',{
            method:'POST',headers:{Authorization:'Bearer '+action.token},body:'{}'
          });
          if(!identity.ok) return ws.close(1008,'Profile sign-in expired');
          profile=await identity.json();
        }
        seat=profile ? game.players.findIndex(p=>p.profile===profile.code) : -1;
        if(seat<0) seat=join(game,action.key);
        if(seat<0) return ws.close(1008,'Room is full');
        const player=game.players[seat];
        if(player.profile && player.profile!==profile?.code) return ws.close(1008,'Sign in to your profile');
        if(profile && game.winner===null){
          player.profile=profile.code;
          player.name = profile.name;
          player.look = profile.look;
        }
        if(game.solo && !game.daily && attachment?.room) game.soloRoom=attachment.room;
        ws.serializeAttachment({ seat, version: action.version === 2 ? 2 : 1 });
      } else if(action.type==='react'){
        if(game.solo || action.round!==(game.round??1) || !['👏','🤝','🔥','😮','👍'].includes(action.icon) || now-(attachment.reactAt||0)<2500) return;
        ws.serializeAttachment({...attachment,reactAt:now});
        for(const peer of this.ctx.getWebSockets()) if(peer.readyState===1 && peer.deserializeAttachment()?.seat!==undefined)
          peer.send(JSON.stringify({type:'reaction',icon:action.icon,name:game.players[seat].name||'Player '+(seat+1)}));
        return;
      } else if(action.type==='audience'){
        if(game.solo || game.tournament || game.winner!==null || action.round!==(game.round??1)) return;
        game.players[seat].allowWatch=action.enabled===true;
        game.ticket=game.players.length===2 && game.players.every(p=>p.allowWatch) ? game.ticket||crypto.randomUUID() : null;
      } else if (action.type === 'sync') {
        return ws.send(JSON.stringify({ ...this.view(ws, game, seat, now), ack: action.id }));
      } else if (!change(game, seat, action, now)) {
        return ws.send(JSON.stringify({ ...this.view(ws, game, seat, now), ack: action.id }));
      }
      if(!game.tournament){
        if(priorRound && priorRound!==game.round){ game.replay=[];game.truncated=false;game.ticket=null; }
        if(!finishedBefore && game.winner!=null && !game.solo && !game.coop && game.winner>=0){
          game.series??=[0,0];
          game.series[game.winner]++;
        }
        if(before && ['move','erase','undo'].includes(action.type)){
          const board=game.players[seat].board;
          const i=board.findIndex((v,i)=>v!==before[i]);
          if(i>=0 && (!game.coop || game.solution[i]===board[i])){
            game.replay??=[];
            if(game.replay.length<1024) game.replay.push([Math.max(0,now-game.start),seat,i,board[i],game.solution[i]===board[i]]);
            else game.truncated=true;
          }
        }
      }
      const rows={race:game};
      if (game.tournament) {
        const {players,...room}=game;
        rows.race={...room,playerCount:players.length};
        if(priorRound!==game.round) players.forEach((p,i)=>{rows['player:'+i]=p;});
        else rows['player:'+seat]=players[seat];
      }
      const batch=!finishedBefore && game.winner!==null && game.players.some(p=>p.profile)
        ? records(game,this.ctx.id.toString()) : [];
      // Queue only the bookmark. The board and undo history stay in this room.
      if(game.soloRoom && game.players[0].profile && !finishedBefore &&
          ((action.type==='join' && !game.indexed) || game.winner!==null)){
        game.indexed=true;
        rows.bookmark={player:game.players[0].profile,room:game.soloRoom,
          created:game.created ?? 0,finished:game.winner!==null};
      }
      if(batch.length || rows.bookmark) {
        if(batch.length) rows['results:'+(game.round??1)]=batch;
        await this.ctx.storage.transaction(async tx=>{
          await tx.put(rows);
          await tx.setAlarm(Date.now()+100);
        });
      } else await this.ctx.storage.put(rows);
      if(rows.bookmark){
        try { await this.publishBookmark(rows.bookmark); }
        catch { /* The storage alarm retries failed deliveries. */ }
      }
      for (const peer of this.ctx.getWebSockets()) {
        if(peer.readyState===1 && peer.deserializeAttachment()?.watch){
          if(!game.ticket) peer.close(1000,'Watching ended');
          else this.watch(peer,game,now);
          continue;
        }
        const slot = peer.deserializeAttachment()?.seat;
        if (slot !== undefined && peer.readyState === 1) peer.send(JSON.stringify({ ...this.view(peer, game, slot, now), applied: peer === ws && action.id !== undefined, ack: peer === ws ? action.id : undefined }));
      }
    });
  }
  async publishBookmark(bookmark) {
    const response=await directory(this.env).fetch('https://internal/solo-save',{method:'POST',body:JSON.stringify(bookmark)});
    if(!response.ok) throw new Error('Save delivery failed');
    await this.ctx.storage.transaction(async tx=>{
      const pending=await tx.get('bookmark');
      if(pending?.finished===bookmark.finished) await tx.delete('bookmark');
    });
  }
  async alarm() {
    const bookmark=await this.ctx.storage.get('bookmark');
    if(bookmark) await this.publishBookmark(bookmark);
    const batches=await this.ctx.storage.list({prefix:'results:'});
    for(const [key,batch] of batches) {
      const response=await directory(this.env).fetch('https://internal/record',{method:'POST',body:JSON.stringify(batch)});
      if(!response.ok) throw new Error('Result delivery failed');
      await this.ctx.storage.delete(key);
    }
  }
  watch(ws,game,now) {
    const visible=game.start && now>=game.start && !game.pause;
    ws.send(JSON.stringify({type:'spectate',ended:game.winner!==null,paused:!!game.pause,
      players:game.players.map((p,i)=>({name:p.name||'Player '+(i+1),filled:p.filled,
        board:visible ? game.coop?.board || p.board : null}))}));
  }
  view(ws, game, seat, now) {
    const view = snapshot(game, seat, now);
    if(!game.tournament){
      view.audience=!!game.players[seat].allowWatch;
      view.ticket=game.ticket;
      view.series=game.series;
      if(game.winner!==null && !game.truncated) view.replay=game.replay;
    }
    if (view.coop && view.board) {
      const current = ws.deserializeAttachment();
      if (!current.coop || current.round !== view.round)
        ws.serializeAttachment({ ...current, coop: true, round: view.round });
      const partner = this.ctx.getWebSockets().find(peer => {
        const other = peer.deserializeAttachment();
        return peer.readyState === 1 && other?.coop && other.round === view.round &&
          other.seat !== seat && other.index !== undefined;
      });
      view.coop.selection = partner?.deserializeAttachment().index ?? -1;
    }
    // Previously loaded clients cannot replace an occupied tile.
    if (view.board && ws.deserializeAttachment()?.version !== 2) {
      view.board = view.board.map((digit,index) => view.wrong[index] ? 0 : digit);
    }
    return view;
  }
  async webSocketClose(ws, code) {
    if (ws.readyState < 2) ws.close(code === 1006 ? 1000 : code);
    const player = ws.deserializeAttachment();
    if (!player || player.watch) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      const connected = this.ctx.getWebSockets().filter(peer => peer !== ws && peer.readyState === 1);
      const key = player.practice || 'race';
      if (connected.some(peer => {
        const other = peer.deserializeAttachment();
        return other && (player.practice ? other.practice === key : other.seat === player.seat);
      })) return;
      const game = await this.ctx.storage.get(key);
      if (!game || game.tournament) return;
      const now = Date.now();
      if (!change(game,player.practice ? 0 : player.seat,{type:'away'},now)) return;
      await this.ctx.storage.put(key,game);
      if (!player.practice) for (const peer of connected) {
        const seat = peer.deserializeAttachment()?.seat;
        if (seat !== undefined) peer.send(JSON.stringify(this.view(peer,game,seat,now)));
      }
    });
  }
}
