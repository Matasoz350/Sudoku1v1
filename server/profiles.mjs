const schema = [
  'CREATE TABLE IF NOT EXISTS profiles(code TEXT PRIMARY KEY, name TEXT NOT NULL, credential TEXT UNIQUE NOT NULL)',
  'CREATE TABLE IF NOT EXISTS links(a TEXT, b TEXT, sender TEXT, accepted INTEGER DEFAULT 0, PRIMARY KEY(a,b))',
  'CREATE INDEX IF NOT EXISTS links_b ON links(b)',
  'CREATE TABLE IF NOT EXISTS invites(recipient TEXT, room TEXT, sender TEXT, mode TEXT, expires INTEGER, PRIMARY KEY(recipient,room))',
  'CREATE TABLE IF NOT EXISTS results(player TEXT, match TEXT, ended INTEGER, mode TEXT, level TEXT, outcome TEXT, tiles INTEGER, mistakes INTEGER, solve INTEGER, place INTEGER, PRIMARY KEY(player,match))',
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
export class PlayerDirectory {
  constructor(ctx,env) {
    this.sql=ctx.storage.sql;
    this.env=env;
    for(const stmt of schema) this.sql.exec(stmt);
  }
  rows(query,...args) { return [...this.sql.exec(query,...args)]; }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const data=await request.json();
    if(path==='/record') {
      for(const r of data) this.sql.exec('INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?,?,?,?,?)',...r);
      return Response.json(true);
    }
    const token=request.headers.get('Authorization')?.replace(/^Bearer /,'');
    if(!/^[a-f0-9]{64}$/.test(token || '')) return fail('Enter a valid private sign-in key.');
    const credential=await digest(token);
    let me=this.rows('SELECT code,name FROM profiles WHERE credential=?',credential)[0];
    if(path==='/api/create' && !me) {
      const name=typeof data.name==='string' && data.name.trim();
      if(!name || name.length>24) return fail('Choose a nickname of 1–24 characters.');
      const code=crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
      this.sql.exec('INSERT INTO profiles VALUES(?,?,?)',code,name,credential);
      me={code,name};
    }
    if(!me) return Response.json({error:'Sign-in key not recognized.'},{status:401});
    if(path==='/identity' || path==='/api/create' || path==='/api/me') return Response.json(me);
    const id=me.code, peer=String(data.code || '').trim().toUpperCase();
    const [a,b]=[id,peer].sort();
    const link=this.rows('SELECT * FROM links WHERE a=? AND b=?',a,b)[0];
    if(path==='/api/request') {
      if(id===peer || !this.rows('SELECT code FROM profiles WHERE code=?',peer).length) return fail('Check the friend code.');
      this.sql.exec('INSERT OR IGNORE INTO links(a,b,sender) VALUES(?,?,?)',a,b,id);
    } else if(path==='/api/accept') {
      if(link?.sender!==peer) return fail('No incoming request.');
      this.sql.exec('UPDATE links SET accepted=1 WHERE a=? AND b=?',a,b);
    } else if(path==='/api/remove') {
      this.sql.exec('DELETE FROM links WHERE a=? AND b=?',a,b);
      this.sql.exec('DELETE FROM invites WHERE (recipient=? AND sender=?) OR (recipient=? AND sender=?)',a,b,b,a);
    } else if(path==='/api/friends') {
      return Response.json(this.rows('SELECT p.code,p.name,l.accepted,l.sender FROM links l JOIN profiles p ON p.code=CASE WHEN l.a=? THEN l.b ELSE l.a END WHERE l.a=? OR l.b=? ORDER BY p.name',id,id,id));
    } else if(path==='/api/invite') {
      if(!link?.accepted || !/^[A-HJ-NP-Z2-9]{8}$/.test(data.room)) return fail('Choose a friend and an open room.');
      const room=this.env.ROOMS.get(this.env.ROOMS.idFromName(data.room));
      const info=await room.fetch('https://internal/invite-info',{method:'POST',body:id});
      if(!info.ok) return fail('This room is no longer available for invites.');
      // The room lookup yields, so check the friendship again before writing.
      if(!this.rows('SELECT 1 FROM links WHERE a=? AND b=? AND accepted=1',a,b).length) return fail('Friendship ended.');
      this.sql.exec('INSERT OR REPLACE INTO invites VALUES(?,?,?,?,?)',peer,data.room,id,await info.text(),Date.now()+3600000);
    } else if(path==='/api/invites') {
      this.sql.exec('DELETE FROM invites WHERE recipient=? AND expires<=?',id,Date.now());
      return Response.json(this.rows('SELECT i.room,i.mode,p.name FROM invites i JOIN profiles p ON i.sender=p.code WHERE recipient=? ORDER BY expires DESC',id));
    } else if(path==='/api/dismiss') {
      this.sql.exec('DELETE FROM invites WHERE recipient=? AND room=?',id,String(data.room));
    } else if(path==='/api/stats') {
      if(peer && peer!==id && !link?.accepted) return fail('Only friends can view these stats.');
      const owner=peer||id;
      const stats=this.rows("SELECT COUNT(*) AS games, COUNT(CASE WHEN mode='1v1 Duel' AND outcome='Won' THEN 1 END) AS wins, COALESCE(SUM(CASE WHEN mode='Tile Rush' THEN tiles END),0) AS claims FROM results WHERE player=?",owner)[0];
      const best=this.rows('SELECT level, MIN(solve) AS time FROM results WHERE player=? AND solve IS NOT NULL GROUP BY level ORDER BY time',owner);
      const offset=Number.isSafeInteger(data.offset)&&data.offset>0?data.offset:0;
      const history=owner===id?this.rows('SELECT ended,mode,level,outcome,tiles,mistakes,place FROM results WHERE player=? ORDER BY ended DESC,match LIMIT 20 OFFSET ?',id,offset):[];
      return Response.json({stats,best,history});
    } else return fail('Unknown action.');
    return Response.json(true);
  }
}

export function records(game,room) {
  const round=game.round??1;
  return game.players.flatMap((p,seat)=>{
    if(!p.profile) return [];
    const t=game.tournament;
    const rank=t?.results?.findIndex(row=>row.seat===seat);
    const row=t?.results?.[rank];
    const total=game.clues.filter(n=>!n).length;
    const mode=t?'Tournament':game.solo?'Solo':game.shared?'Tile Rush':'1v1 Duel';
    const won=game.winner===seat;
    const outcome=game.solo?'Solved':won?'Won':game.winner===-1?'Draw':t?'Eliminated':'Lost';
    const solved=!game.shared && (row ? row.elapsed!=null : p.filled===total);
    return [[p.profile,room+':'+(t?'tournament':round),game.end,mode,p.roundLevel||game.level,outcome,row?.filled??p.filled,row?.mistakes??(p.mistakes+p.penalties*3),solved?(row?.elapsed??game.end-game.start):null,rank>=0?rank+1:null]];
  });
}
