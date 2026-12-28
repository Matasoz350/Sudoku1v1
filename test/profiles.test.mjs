import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {PlayerDirectory,records} from '../server/profiles.mjs';

test('private accounts, mutual friends, manual invites and idempotent official history',async()=>{
  const db=new DatabaseSync(':memory:');
  const sql={exec:(query,...args)=>db.prepare(query).all(...args)};
  const env={ROOMS:{idFromName:v=>v,get:()=>({fetch:()=>new Response('Tile Rush')})}};
  const dir=new PlayerDirectory({storage:{sql,transactionSync:fn=>fn()}},env);
  const call=(path,key,data={})=>dir.fetch(new Request('https://internal/'+path,{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(data)}));
  const oldKey='f'.repeat(64);
  const oldHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(oldKey))).toString('hex');
  sql.exec('INSERT INTO profiles VALUES(?,?,?)','LEGACY','Matas.Oz',oldHash);
  const upgraded=await (await call('api/upgrade',oldKey,{username:'Matas.Oz',password:'migration test password'})).json();
  assert.equal(upgraded.code,'LEGACY');
  assert.equal((await call('api/me',oldKey)).status,401);
  assert.equal((await call('api/me',upgraded.token)).status,200);
  const password='sample password for tests';
  const a=await (await call('api/create','',{username:'Blue',password})).json();
  const b=await (await call('api/create','',{username:'Red',password})).json();
  const ka=a.token,kb=b.token;
  assert.equal((await call('api/login','',{username:'Blue',password:'incorrect password'})).ok,false);
  assert.equal((await call('api/create','',{username:'blue',password})).ok,false);
  const second=await (await call('api/login','',{username:'BLUE',password})).json();
  assert.equal(second.code,a.code);
  await call('api/logout',second.token);
  assert.equal((await call('api/me',second.token)).ok,false);
  assert.equal((await call('api/me',a.code)).ok,false);
  await call('api/request',ka,{code:b.code});
  assert.equal((await call('api/invite',ka,{code:b.code,room:'ABCD2345'})).ok,false);
  await call('api/accept',kb,{code:a.code});
  assert.ok((await call('api/invite',ka,{code:b.code,room:'ABCD2345'})).ok);
  assert.equal((await (await call('api/invites',kb)).json())[0].room,'ABCD2345');
  const batch=records({clues:[0,0],level:'Hard',end:12001,start:1,winner:0,players:[{profile:a.code,filled:2,mistakes:1,penalties:0}]},'room');
  await call('record',null,batch);await call('record',null,batch);
  const result=await (await call('api/stats',ka)).json();
  assert.equal(result.stats.games,1);assert.equal(result.best[0].time,12000);
  assert.equal((await (await call('api/stats',kb,{code:a.code})).json()).history.length,0);
  await call('api/remove',kb,{code:a.code});
  assert.equal((await call('api/stats',kb,{code:a.code})).ok,false);
  assert.deepEqual(await (await call('api/invites',kb)).json(),[]);
});

test('presence updates accepted friends, combines devices and expires backup check-ins',async()=>{
  const db=new DatabaseSync(':memory:'), sockets=[];
  const sql={exec:(query,...args)=>db.prepare(query).all(...args)};
  const dir=new PlayerDirectory({storage:{sql,transactionSync:fn=>fn()},getWebSockets:()=>sockets},{});
  const call=async(path,token,data={})=>dir.fetch(new Request('https://internal/api/'+path,{
    method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)
  }));
  const signup=async username=>(await call('create','',{username,password:'testing-1234567'})).json();
  const a=await signup('PlayerOne'), b=await signup('PlayerTwo'), c=await signup('PlayerThree');
  await call('request',a.token,{code:b.code});
  await call('accept',b.token,{code:a.code});
  await call('request',c.token,{code:b.code});
  const read=async(player=a)=>(await (await call('friends',player.token)).json())[0];
  async function connect(token){
    const ws={readyState:1,messages:[],
      serializeAttachment(data){this.data=data;},deserializeAttachment(){return this.data;},
      send(value){this.messages.push(value);},close(){this.readyState=3;}
    };
    sockets.push(ws);
    await dir.webSocketMessage(ws,token);
    assert.deepEqual(ws.messages,['refresh']);
    return ws;
  }
  const viewer=await connect(a.token),pending=await connect(c.token);
  assert.equal((await read()).presence,'Offline');
  const phone=await connect(b.token);
  assert.equal((await read()).presence,'Online');
  assert.equal(viewer.messages.at(-1),'presence');
  assert.equal((await read(c)).presence,undefined);
  await dir.webSocketMessage(phone,'playing');
  const desktop=await connect(b.token);
  assert.equal((await read()).presence,'Playing');
  const before=viewer.messages.length;
  await dir.webSocketMessage(desktop,'available');
  assert.equal(viewer.messages.length,before);
  dir.webSocketClose(phone,1000);
  assert.equal((await read()).presence,'Online');
  dir.webSocketClose(desktop,1000);
  assert.equal((await read()).presence,'Offline');
  assert.equal(viewer.messages.length,before+2);
  assert.equal((await call('presence','')).status,401);
  await call('presence',b.token);
  await call('presence',b.token);
  assert.equal((await read()).presence,'Online');
  assert.equal(viewer.messages.length,before+3);
  assert.deepEqual(pending.messages,['refresh']);
  sql.exec('UPDATE presence SET expires=0 WHERE player=?',b.code);
  assert.equal((await read()).presence,'Offline');
  db.close();
});
