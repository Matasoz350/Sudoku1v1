const schema = [
  'CREATE TABLE IF NOT EXISTS presence(player TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS lessons(player TEXT PRIMARY KEY, levels TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS solo_saves(player TEXT PRIMARY KEY, room TEXT NOT NULL, created INTEGER NOT NULL, finished INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS looks(player TEXT PRIMARY KEY, avatar TEXT, frame TEXT, title TEXT)',
  'CREATE TABLE IF NOT EXISTS passwords(code TEXT PRIMARY KEY, username TEXT COLLATE NOCASE UNIQUE, salt TEXT, verifier TEXT)',
  'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, code TEXT, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS auth_limits(bucket TEXT PRIMARY KEY, attempts INTEGER, until INTEGER)',
  'CREATE TABLE IF NOT EXISTS profiles(code TEXT PRIMARY KEY, name TEXT NOT NULL, credential TEXT UNIQUE NOT NULL)',
  'CREATE TABLE IF NOT EXISTS links(a TEXT, b TEXT, sender TEXT, accepted INTEGER DEFAULT 0, PRIMARY KEY(a,b))',
  'CREATE INDEX IF NOT EXISTS links_b ON links(b)',
  'CREATE TABLE IF NOT EXISTS invites(recipient TEXT, room TEXT, sender TEXT, mode TEXT, expires INTEGER, PRIMARY KEY(recipient,room))',
  'CREATE TABLE IF NOT EXISTS results(player TEXT, match TEXT, ended INTEGER, mode TEXT, level TEXT, outcome TEXT, tiles INTEGER, mistakes INTEGER, solve INTEGER, place INTEGER, PRIMARY KEY(player,match))',
  'CREATE INDEX IF NOT EXISTS by_match ON results(match,player)',
  'CREATE INDEX IF NOT EXISTS result_time ON results(player,ended DESC)'
];
export function directory(env) {
  return env.PROFILES.get(env.PROFILES.idFromName('players'));
}
const fail = message => Response.json({error:message},{status:400});
async function digest(key) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
async function passwordHash(password,salt) {
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},material,256);
  return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('');
}
export class PlayerDirectory {
  constructor(ctx,env) {
    this.ctx=ctx;
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.env=env;
    for(const stmt of schema) this.sql.exec(stmt);
  }
  rows(query,...args) { return [...this.sql.exec(query,...args)]; }
  progress(id,exclude='') {
    const rows=this.rows('SELECT match,ended,outcome,mode,level,mistakes,solve FROM results WHERE player=? AND match<>? ORDER BY ended,match',id,exclude);
    const badges=new Set(), days=new Set(), best={};
    let xp=0,run=0,coop=0;
    for(const r of rows){
      const win=['Won','Solved'].includes(r.outcome);
      if(r.mode==='1v1 Duel') run=win?run+1:0;
      if(!win) continue;
      xp+=100+(r.mistakes===0?20:0)+(r.mode==='Daily'?30:0);
      if(!r.mistakes) badges.add('Flawless');
      if(r.solve!=null && r.solve<180000) badges.add('Speed Demon');
      if(run>=5) badges.add('Unstoppable');
      if(r.level==='Extreme' && r.solve!=null) badges.add('Mastermind');
      if(r.mode==='Co-op' && ++coop>=10) badges.add('Perfect Team');
      if(r.mode==='Tournament') badges.add('Champion');
      const key=r.mode+':'+r.level;
      if(r.solve!=null) best[key]=Math.min(best[key]??Infinity,r.solve);
      days.add(Math.floor(r.ended/86400000));
    }
    let day=Math.floor(Date.now()/86400000),streak=0;
    if(!days.has(day)) day--;
    while(days.has(day--)) streak++;
    return {xp,level:1+Math.floor(xp/500),badges:[...badges],best,streak};
  }
  async webSocketMessage(ws, message) {
    if(message==='playing'||message==='available'){
      const id=ws.deserializeAttachment();
      const code=id?.code||id, playing=message==='playing';
      if(code && Boolean(id.playing)!==playing) {
        ws.serializeAttachment({code,playing});
        this.notifyPresence(code);
      }
      return;
    }
    if(typeof message!=='string' || !/^[a-f0-9]{64}$/.test(message) || ws.deserializeAttachment()) return ws.close(1008,'Invalid session');
    const identity=await this.fetch(new Request('https://internal/identity',{
      method:'POST',headers:{Authorization:'Bearer '+message},body:'{}'
    }));
    if(!identity.ok) return ws.close(1008,'Sign in again');
    const {code}=await identity.json();
    if(ws.readyState!==1) return;
    ws.serializeAttachment({code,playing:false});
    ws.send('refresh');
    this.notifyPresence(code);
  }
  webSocketClose(ws,code) {
    const peer=ws.deserializeAttachment();
    if(ws.readyState<2) ws.close(code===1006?1000:code);
    if(peer) this.notifyPresence(peer.code||peer);
  }
  notifyPresence(code) {
    const peers=this.rows('SELECT CASE WHEN a=? THEN b ELSE a END AS code FROM links WHERE accepted=1 AND (a=? OR b=?)',code,code,code);
    this.sendTo(peers.map(peer=>peer.code),'presence');
  }
  notify(...codes) { this.sendTo(codes,'refresh'); }
  sendTo(codes,message) {
    if(!codes.length) return;
    const recipients=new Set(codes);
    for(const ws of this.ctx.getWebSockets?.() || []) {
      const peer=ws.deserializeAttachment();
      if(ws.readyState===1 && recipients.has(peer?.code||peer)) {
        try { ws.send(message); } catch { /* The browser disconnected. */ }
      }
    }
  }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    if(path==='/activity-stream'){
      const [client,server]=Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null,{status:101,webSocket:client});
    }
    const data=await request.json();
    // Only RaceRoom can publish a save. Keep finished rows so delayed writes
    // and older devices cannot bring back a replaced puzzle.
    if(path==='/solo-save'){
      const {player,room,created,finished}=data;
      const changed=this.rows(`INSERT INTO solo_saves VALUES(?,?,?,?)
        ON CONFLICT(player) DO UPDATE SET room=excluded.room, created=excluded.created, finished=excluded.finished
        WHERE excluded.created>solo_saves.created OR
          (excluded.created=solo_saves.created AND excluded.room=solo_saves.room AND excluded.finished>solo_saves.finished) RETURNING player`,
        player,room,created,Number(finished));
      if(changed.length) this.notify(player);
      return Response.json(true);
    }
    if(path==='/record') {
      for(const r of data) this.sql.exec('INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)',...r);
      return Response.json(true);
    }
    const token=request.headers.get('Authorization')?.replace(/^Bearer /,'');
    const credential=/^[a-f0-9]{64}$/.test(token || '') ? await digest(token) : '';
    let me=this.rows(`SELECT p.code,p.name,w.username FROM profiles p LEFT JOIN passwords w ON w.code=p.code
      WHERE p.credential=? OR p.code=(SELECT code FROM sessions WHERE token=? AND expires>?)`,credential,credential,Date.now())[0];
    if(path==='/api/create' || path==='/api/login' || path==='/api/upgrade'){
      const username=typeof data.username==='string' ? data.username.trim() : '';
      const password=data.password;
      if(!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) return fail('Use 3–24 letters, numbers, dots, dashes or underscores for your username.');
      if(typeof password!=='string' || password.length<10 || password.length>128) return fail('Use a password of 10–128 characters.');
      if(path==='/api/upgrade' && (!me || me.username)) return fail('Open your original profile to set its password.');
      const now=Date.now();
      this.sql.exec('DELETE FROM auth_limits WHERE until<=?',now);
      const bucket=(request.headers.get('CF-Connecting-IP') || 'local')+':'+path;
      this.sql.exec('INSERT INTO auth_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1',bucket,now+600000);
      if(this.rows('SELECT attempts FROM auth_limits WHERE bucket=?',bucket)[0].attempts>30) return fail('Too many attempts. Try again in ten minutes.');
      const existing=this.rows('SELECT * FROM passwords WHERE username=?',username)[0];
      const login=path==='/api/login';
      if(!login && existing) return fail('That username is taken.');
      const salt=login && existing ? existing.salt : randomToken();
      const verifier=await passwordHash(password,salt);
      if(login && (!existing || existing.verifier!==verifier)) return fail('Username or password is incorrect.');
      const code=login ? existing.code : path==='/api/upgrade' ? me.code : crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
      const session=randomToken(), sessionHash=await digest(session);
      const savedName=login ? existing.username : username;
      if(!login && this.rows('SELECT 1 FROM passwords WHERE username=? OR code=?',username,code).length) return fail('Username or profile already registered.');
      this.storage.transactionSync(()=>{
        if(path==='/api/create') this.sql.exec('INSERT INTO profiles VALUES(?,?,?)',code,username,randomToken());
        if(!login) this.sql.exec('INSERT INTO passwords VALUES(?,?,?,?)',code,username,salt,verifier);
        if(path==='/api/upgrade') this.sql.exec('UPDATE profiles SET name=?,credential=? WHERE code=?',username,randomToken(),code);
        this.sql.exec('DELETE FROM sessions WHERE expires<=?',now);
        this.sql.exec('INSERT INTO sessions VALUES(?,?,?)',sessionHash,code,now+90*86400000);
      });
      return Response.json({code,name:savedName,username:savedName,token:session},{headers:{'Cache-Control':'no-store'}});
    }
    if(!me) return Response.json({error:'Please sign in again.'},{status:401});
    if(path==='/api/logout'){this.sql.exec('DELETE FROM sessions WHERE token=?',credential);return Response.json(true);}
    me.look=this.rows('SELECT avatar,frame,title FROM looks WHERE player=?',me.code)[0];
    if(path==='/identity' || path==='/api/me') return Response.json(me);
    const id=me.code;
    // A short lease covers lessons and clients unable to open the activity stream.
    if(path==='/api/presence'){
      const now=Date.now();
      const last=this.rows('SELECT expires FROM presence WHERE player=?',id)[0];
      this.sql.exec('INSERT OR REPLACE INTO presence(player,expires) VALUES(?,?)',id,now+45000);
      if(!last || last.expires<=now) this.notifyPresence(id);
      return Response.json(true);
    }
    if(path==='/api/lessons'){
      const input=data?.levels;
      if(!Array.isArray(input) || input.length!==160 || !input.every(v=>Number.isInteger(v)&&v>=0&&v<=4))
        return fail('Invalid lesson progress.');
      // Merge per level so a device returning from offline play cannot reset another.
      const existing=this.rows('SELECT levels FROM lessons WHERE player=?',id)[0];
      const prior=existing?JSON.parse(existing.levels):[];
      // Keep older out-of-order saves, but only accept new progress up to
      // the first unfinished level of each technique, including offline batches.
      const levels=Array.from({length:input.length},(_,i)=>prior[i]??0);
      for(let first=0;first<levels.length;first+=10){
        for(let i=first;i<first+10;i++){
          levels[i]=Math.max(levels[i],input[i]);
          if(levels[i]<4)break;
        }
      }
      if(levels.some((v,i)=>v>(prior[i]??0)))
        this.sql.exec('INSERT OR REPLACE INTO lessons VALUES(?,?)',id,JSON.stringify(levels));
      return Response.json({levels},{headers:{'Cache-Control':'no-store'}});
    }
    if(path==='/api/continue'){
      const read=()=>this.rows('SELECT room,finished FROM solo_saves WHERE player=?',id)[0];
      let saved=read();
      // Import a pre-sync bookmark once, after the room confirms ownership.
      if(!saved && typeof data.previous==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.previous)){
        const room=this.env.ROOMS.get(this.env.ROOMS.idFromName(data.previous));
        const check=await room.fetch('https://internal/solo-owner',{method:'POST',body:id});
        if(check.ok){
          this.sql.exec('INSERT OR IGNORE INTO solo_saves VALUES(?,?,0,0)',id,data.previous);
          this.notify(id);
        }
        saved=read();
      }
      return Response.json({room:saved && !saved.finished ? saved.room : null},{headers:{'Cache-Control':'no-store'}});
    }
    if(path==='/api/progress'){
      const progress=this.progress(id);
      const result=this.rows('SELECT * FROM results WHERE player=? AND ended=?',id,Number(data.ended)||0)[0];
      if(result){
        const prior=this.progress(id,result.match);
        const best=prior.best[result.mode+':'+result.level];
        progress.reward={xp:progress.xp-prior.xp,badges:progress.badges.filter(b=>!prior.badges.includes(b)),record:result.solve!=null && best!=null && result.solve<best};
      }
      return Response.json(progress);
    }
    if(path==='/api/look'){
      const {avatar,frame,title}=data;
      const progress=this.progress(id);
      if(!['fox','owl','cat','panda','orbit','pilot'].includes(avatar) ||
         !['Plain','Copper','Silver','Gold'].slice(0,progress.level).includes(frame) ||
         !['Player',...progress.badges].includes(title)) return fail('Choose an unlocked style.');
      this.sql.exec('INSERT OR REPLACE INTO looks VALUES(?,?,?,?)',id,avatar,frame,title);
      return Response.json({avatar,frame,title});
    }
    if(path==='/api/daily'){
      const day=new Date().toISOString().slice(0,10);
      const calendar=this.rows("SELECT substr(match,7) AS day,mistakes FROM results WHERE player=? AND mode='Daily' ORDER BY ended DESC LIMIT 62",id);
      const leaders=this.rows(`SELECT p.name,r.solve,r.mistakes,r.player=? AS self FROM results r JOIN profiles p ON p.code=r.player
        WHERE r.match=? AND (r.player=? OR EXISTS(SELECT 1 FROM links WHERE accepted=1 AND ((a=? AND b=r.player) OR (b=? AND a=r.player))))
        ORDER BY solve,mistakes`,id,'daily:'+day,id,id,id);
      return Response.json({calendar,leaders,day});
    }
    let peer=String(data.code || '').trim().toUpperCase();
    if(path==='/api/request' && typeof data.identifier==='string'){
      const identifier=data.identifier.trim();
      const matches=this.rows('SELECT code FROM profiles WHERE code=? UNION SELECT code FROM passwords WHERE username=?',identifier.toUpperCase(),identifier);
      if(matches.length>1) return fail('This matches two players. Ask your friend for their code.');
      if(!matches.length) return fail('No player found. Check the friend code or username.');
      peer=matches[0].code;
    }
    const [a,b]=[id,peer].sort();
    const link=this.rows('SELECT * FROM links WHERE a=? AND b=?',a,b)[0];
    if(path==='/api/versus'){
      if(!link?.accepted) return fail('Friends only.');
      return Response.json(this.rows(`SELECT r.ended,r.level,r.mode,r.outcome,r.solve,o.solve AS theirs FROM results r
        JOIN results o ON r.match=o.match WHERE r.player=? AND o.player=? AND r.mode IN ('1v1 Duel','Tile Rush') ORDER BY r.ended DESC`,id,peer));
    }
    if(path==='/api/request') {
      if(id===peer) return fail('That is your own profile.');
      if(!this.rows('SELECT code FROM profiles WHERE code=?',peer).length) return fail('Check the friend code.');
      this.sql.exec('INSERT OR IGNORE INTO links(a,b,sender) VALUES(?,?,?)',a,b,id);
    } else if(path==='/api/accept') {
      if(link?.sender!==peer) return fail('No incoming request.');
      this.sql.exec('UPDATE links SET accepted=1 WHERE a=? AND b=?',a,b);
    } else if(path==='/api/remove') {
      this.sql.exec('DELETE FROM links WHERE a=? AND b=?',a,b);
      this.sql.exec('DELETE FROM invites WHERE (recipient=? AND sender=?) OR (recipient=? AND sender=?)',a,b,b,a);
    } else if(path==='/api/friends') {
      const active=new Map();
      for(const ws of this.ctx.getWebSockets?.()||[]){
        const value=ws.deserializeAttachment();
        if(ws.readyState!==1 || !value) continue;
        const code=value.code||value;
        if(!active.has(code) || value.playing) active.set(code,value.playing?'Playing':'Online');
      }
      const friends=this.rows(`SELECT p.code,p.name,l.accepted,l.sender,
        s.avatar,s.frame,s.title,seen.expires AS onlineUntil,
        EXISTS(SELECT 1 FROM invites i WHERE i.recipient=p.code AND i.sender=? AND i.room=? AND i.expires>?) AS sent
        FROM links l JOIN profiles p ON p.code=CASE WHEN l.a=? THEN l.b ELSE l.a END
        LEFT JOIN looks s ON s.player=p.code AND l.accepted=1
        LEFT JOIN presence seen ON seen.player=p.code AND l.accepted=1
        WHERE l.a=? OR l.b=? ORDER BY p.name`,id,String(data.room||''),Date.now(),id,id,id);
      return Response.json(friends.map(({avatar,frame,title,onlineUntil,...friend})=>{
        if(friend.accepted){
          friend.presence=active.get(friend.code)||(onlineUntil>Date.now()?'Online':'Offline');
          if(avatar) friend.look={avatar,frame,title};
        }
        return friend;
      }));
    } else if(path==='/api/invite') {
      if(!link?.accepted || !/^[A-HJ-NP-Z2-9]{8}$/.test(data.room)) return fail('Choose a friend and an open room.');
      const room=this.env.ROOMS.get(this.env.ROOMS.idFromName(data.room));
      const info=await room.fetch('https://internal/invite-info',{method:'POST',body:id});
      if(!info.ok) return fail('This room is no longer available for invites.');
      // The room lookup yields, so check the friendship again before writing.
      if(!this.rows('SELECT 1 FROM links WHERE a=? AND b=? AND accepted=1',a,b).length) return fail('Friendship ended.');
      this.sql.exec('INSERT OR REPLACE INTO invites VALUES(?,?,?,?,?)',peer,data.room,id,await info.text(),Date.now()+3600000);
    } else if(path==='/api/activity') {
      const requests=this.rows('SELECT p.code,p.name FROM links l JOIN profiles p ON p.code=l.sender WHERE l.accepted=0 AND l.sender<>? AND (l.a=? OR l.b=?) ORDER BY p.name',id,id,id);
      const invites=this.rows('SELECT i.room,i.mode,p.name,i.expires FROM invites i JOIN profiles p ON p.code=i.sender WHERE recipient=? AND expires>? ORDER BY expires DESC',id,Date.now());
      return Response.json({requests,invites});
    } else if(path==='/api/invites') {
      this.sql.exec('DELETE FROM invites WHERE recipient=? AND expires<=?',id,Date.now());
      return Response.json(this.rows('SELECT i.room,i.mode,p.name FROM invites i JOIN profiles p ON i.sender=p.code WHERE recipient=? ORDER BY expires DESC',id));
    } else if(path==='/api/dismiss') {
      this.sql.exec('DELETE FROM invites WHERE recipient=? AND room=?',id,String(data.room));
    } else if(path==='/api/stats') {
      if(peer && peer!==id && !link?.accepted) return fail('Only friends can view these stats.');
      const owner=peer||id;
      const args=[owner];
      let scope='player=?';
      if (typeof data.level === 'string' && data.level) {
        scope+=' AND level=?';
        args.push(data.level);
      }
      const stats=this.rows(`WITH games AS (
        SELECT *, outcome IN ('Won','Solved') AS win FROM results WHERE ${scope}
      ), runs AS (
        SELECT *, SUM(1-win) OVER (ORDER BY ended,match ROWS UNBOUNDED PRECEDING) AS run FROM games
      ), streaks AS (
        SELECT run,SUM(win) AS length FROM runs GROUP BY run
      )
      SELECT COUNT(*) AS games, COUNT(CASE WHEN mode='1v1 Duel' AND win THEN 1 END) AS wins,
        COUNT(CASE WHEN win THEN 1 END) AS victories, COUNT(CASE WHEN win AND mistakes=0 THEN 1 END) AS flawless,
        COALESCE(SUM(CASE WHEN mode='Tile Rush' THEN tiles END),0) AS claims,
        MIN(solve) AS fastest, AVG(solve) AS average,
        COALESCE((SELECT length FROM streaks ORDER BY run DESC LIMIT 1),0) AS currentStreak,
        COALESCE((SELECT MAX(length) FROM streaks),0) AS bestStreak FROM games`,...args)[0];
      const best=this.rows('SELECT level, MIN(solve) AS time FROM results WHERE player=? AND solve IS NOT NULL GROUP BY level ORDER BY time',owner);
      const offset=Number.isSafeInteger(data.offset)&&data.offset>0?data.offset:0;
      const history=owner===id?this.rows(`SELECT ended,mode,level,outcome,tiles,mistakes,place,solve FROM results WHERE ${scope} ORDER BY ended DESC,match DESC LIMIT 20 OFFSET ?`,...args,offset):[];
      return Response.json({stats,best,history});
    } else return fail('Unknown action.');
    this.notify(id,peer);
    return Response.json(true);
  }
}

export function records(game,room) {
  const round=game.round??1;
  return game.players.flatMap((p,seat)=>{
    if(!p.profile || (game.coop && game.reason !== 'solved')) return [];
    const t=game.tournament;
    const rank=t?.results?.findIndex(row=>row.seat===seat);
    const row=t?.results?.[rank];
    const total=game.clues.filter(n=>!n).length;
    const mode=game.daily?'Daily':t?'Tournament':game.solo?'Solo':game.shared?'Tile Rush':game.coop?'Co-op':'1v1 Duel';
    const won=game.winner===seat;
    const outcome=(game.solo||game.coop)?'Solved':won?'Won':game.winner===-1?'Draw':t?'Eliminated':'Lost';
    const solved=!game.shared && (row ? row.elapsed!=null : game.coop ? game.reason==='solved' : p.filled===total);
    return [[p.profile,game.daily?'daily:'+game.daily:room+':'+(t?'tournament':round),game.end,mode,p.roundLevel||game.level,outcome,row?.filled??p.filled,row?.mistakes??(p.mistakes+p.penalties*3),solved?(row?.elapsed??game.end-game.start):null,rank>=0?rank+1:null]];
  });
}
