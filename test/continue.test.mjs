import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {PlayerDirectory,RaceRoom} from '../server/worker.mjs';

async function setup(){
  const db=new DatabaseSync(':memory:');
  const sql={exec:(query,...args)=>db.prepare(query).all(...args)};
  const rooms=new Map();
  const env={ROOMS:{idFromName:v=>v,get:id=>rooms.get(id)}};
  const directory=new PlayerDirectory({storage:{sql,transactionSync:fn=>fn()}},env);
  env.PROFILES={idFromName:v=>v,get:()=>({fetch:(url,opts)=>directory.fetch(new Request(url,opts))})};
  const call=(path,token,data={})=>directory.fetch(new Request('https://internal/'+path,{
    method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)
  }));
  const credentials={username:'Player',password:'example test password'};
  const pc=await (await call('api/create','',credentials)).json();
  const phone=await (await call('api/login','',credentials)).json();
  const other=await (await call('api/create','',{...credentials,username:'Other'})).json();
  const lookup=async(token,previous)=>(await (await call('api/continue',token,{previous})).json()).room;
  function makeRoom(){
    const id=crypto.randomUUID(), peers=[], db={};
    const storage={
      get:k=>structuredClone(db[k]),delete:k=>delete db[k],
      put:(k,v)=>Object.assign(db,structuredClone(typeof k==='string'?{[k]:v}:k)),
      transaction:fn=>fn(storage),setAlarm:()=>{},list:()=>new Map()
    };
    const room=new RaceRoom({id,storage,getWebSockets:()=>peers,blockConcurrencyWhile:fn=>fn()},env);
    rooms.set(id,{fetch:(url,opts)=>room.fetch(new Request(url,opts))});
    async function join(token,create=false,daily=false){
      const ws={readyState:1,attachment:{room:id},serializeAttachment(a){this.attachment=a},
        deserializeAttachment(){return this.attachment},send(m){this.view=JSON.parse(m)},
        close(code,message){this.readyState=3;this.error=message}};
      peers.push(ws);
      ws.act=(type,fields={})=>room.webSocketMessage(ws,JSON.stringify({type,...fields}));
      await ws.act('join',{token,create,daily,solo:true,key:crypto.randomUUID(),version:2});
      return ws;
    }
    async function solve(ws){
      for(const [index,digit] of db.race.solution.entries()){
        if(!db.race.players[0].board[index]) await ws.act('move',{index,digit});
      }
      assert.equal(db.race.winner,0);
    }
    return {id,join,db,solve,room};
  }
  return {pc,phone,other,lookup,makeRoom,call,sql,env};
}

test('two sessions resume the same solo board and only the newest puzzle stays current',async()=>{
  const {pc,phone,other,lookup,makeRoom,call}=await setup();
  assert.equal((await call('api/continue','')).status,401);
  const a=makeRoom(), desktop=await a.join(pc.token,true);
  const index=desktop.view.board.indexOf(0);
  await desktop.act('move',{index,digit:a.db.race.solution[index]});
  await desktop.act('note',{index:desktop.view.board.indexOf(0),digit:3});
  await desktop.act('pause');
  assert.equal(await lookup(phone.token),a.id);
  assert.equal(await lookup(other.token,a.id),null);
  assert.ok((await a.join(other.token)).error);
  const mobile=await a.join(phone.token);
  assert.deepEqual(mobile.view.board,desktop.view.board);
  assert.deepEqual(mobile.view.notes,desktop.view.notes);
  assert.ok(mobile.view.notes.includes(1 << 3));
  assert.ok(mobile.view.pause);
  await mobile.act('resume',{pauseAt:mobile.view.pause.at});
  const b=makeRoom(), next=await b.join(phone.token,true);
  assert.equal(await lookup(pc.token),b.id);
  await makeRoom().join(pc.token,true,true);
  await a.join(pc.token);
  await a.solve(desktop);
  assert.equal(await lookup(pc.token,a.id),b.id);
  await b.solve(next);
  await call('solo-save','',{room:b.id,player:pc.code,created:b.db.race.created,finished:false});
  assert.equal(await lookup(pc.token,a.id),null);
});

test('legacy bookmark import verifies ownership and never overrides a new puzzle',async()=>{
  const {pc,phone,lookup,makeRoom,sql}=await setup();
  const old=makeRoom();
  await old.join(pc.token,true);
  sql.exec('DELETE FROM solo_saves');
  assert.equal(await lookup(pc.token,old.id),old.id);
  assert.equal(await lookup(phone.token),old.id);
  const fresh=makeRoom();
  await fresh.join(phone.token,true);
  assert.equal(await lookup(pc.token,old.id),fresh.id);
});

test('failed save delivery retries from durable storage',async()=>{
  const {pc,lookup,makeRoom,env}=await setup();
  const a=makeRoom(),original=env.PROFILES.get;
  env.PROFILES.get=()=>({fetch:(url,opts)=>url.endsWith('/solo-save') ? new Response(null,{status:503}) : original().fetch(url,opts)});
  await a.join(pc.token,true);
  assert.ok(a.db.bookmark);
  env.PROFILES.get=original;
  await a.room.alarm();
  assert.equal(await lookup(pc.token),a.id);
  assert.equal(a.db.bookmark,undefined);
});
