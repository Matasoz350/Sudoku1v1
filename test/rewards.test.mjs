import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {dailyRace,join,change,newCoopBoard} from '../server/race.mjs';
import {PlayerDirectory,records} from '../server/profiles.mjs';

const day=Date.UTC(2026,11,12);
test('daily puzzles follow UTC dates and valid permutations',()=>{
  const game=dailyRace(day);
  assert.deepEqual(game.clues,dailyRace(day+86399999).clues);
  assert.equal(game.level,'Hard');
  assert.equal(dailyRace(day+2*86400000).level,'Medium');
  assert.notDeepEqual(game.clues,dailyRace(day+86400000).clues);
  for(let i=0;i<81;i++)if(game.clues[i])assert.equal(game.clues[i],game.solution[i]);
});
test('clean notes only on correct placement and restore them on undo',()=>{
  const game=dailyRace(day);
  join(game,'one');
  const p=game.players[0],i=game.clues.findIndex(v=>!v),digit=game.solution[i];
  const j=game.clues.findIndex((v,k)=>!v&&i!==k&&Math.floor(i/9)===Math.floor(k/9));
  assert.ok(j>=0);
  change(game,0,{type:'note',digit,index:j},day);
  change(game,0,{type:'move',index:i,digit:digit%9+1,clean:true},day);
  assert.equal(p.notes[j],1<<digit);
  change(game,0,{type:'move',index:i,digit,clean:true},day);
  assert.equal(p.notes[j],0);
  change(game,0,{type:'undo'},day);
  assert.equal(p.notes[j],1<<digit);
  game.solo=false;game.coop=newCoopBoard(game);join(game,'two');
  change(game,1,{type:'note',digit,index:j},day);
  change(game,0,{type:'move',index:i,digit,clean:true},day);
  assert.equal(game.coop.notes[j],0);
});
test('one daily award per player, unlock requirements, friends-only rankings and series',async()=>{
  const db=new DatabaseSync(':memory:');
  const dir=new PlayerDirectory({storage:{transactionSync:fn=>fn(),sql:{exec:(q,...args)=>db.prepare(q).all(...args)}}},{});
  const call=async(path,data,token='')=>dir.fetch(new Request('https://internal/'+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)}));
  const signup=async username=>(await call('api/create',{username,password:'testing-1234567'})).json();
  const a=await signup('PlayerOne'),b=await signup('PlayerTwo');
  const game=dailyRace(Date.now());
  join(game,'a');game.winner=0;game.end=game.start+90000;
  for(const player of [a,b]){
    Object.assign(game.players[0],{profile:player.code,filled:game.clues.filter(n=>!n).length});
    for(const id of ['one','two'])await call('record',records(game,id));
  }
  const progress=await (await call('api/progress',{ended:game.end},a.token)).json();
  assert.equal(progress.xp,150);
  assert.equal(progress.reward.xp,150);
  assert.equal(progress.streak,1);
  assert.deepEqual(progress.badges,['Flawless','Speed Demon']);
  const style={avatar:'panda',frame:'Gold',title:'Flawless'};
  assert.equal((await call('api/look',style,a.token)).status,400);
  assert.ok((await call('api/look',{...style,frame:'Plain'},a.token)).ok);
  const daily=async()=>(await call('api/daily',{},a.token)).json();
  assert.equal((await daily()).leaders.length,1);
  await call('api/request',{code:b.code},a.token);
  const friend=async token=>(await (await call('api/friends',{},token)).json())[0];
  assert.equal((await friend(b.token)).look,undefined);
  await call('api/accept',{code:a.code},b.token);
  assert.deepEqual((await friend(b.token)).look,{...style,frame:'Plain'});
  assert.equal((await friend(a.token)).presence,'Offline');
  assert.equal((await friend(a.token)).look,undefined);
  db.prepare("UPDATE looks SET frame='Silver' WHERE player=?").run(a.code);
  assert.equal((await friend(b.token)).look.frame,'Silver');
  assert.equal((await daily()).leaders.length,2);
  assert.deepEqual(await (await call('api/versus',{code:b.code},a.token)).json(),[]);
  await call('api/remove',{code:b.code},a.token);
  assert.equal((await call('api/versus',{code:b.code},a.token)).status,400);
});
