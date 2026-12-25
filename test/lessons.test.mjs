import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {solveLesson,analyze,topics,levels,practiceMoves} from '../docs/learn/course.mjs';
const catalog=JSON.parse(readFileSync(new URL('../docs/learn/positions.json',import.meta.url)));

// Independent exact cover search. Each option fills a cell and uses one
// digit in its row, column and box. Stop on a second solution.
const indices=Array.from({length:81},(_,i)=>i);
const groups=i=>[i/9|0,9+i%9,18+3*(i/27|0)+(i%9/3|0)];
const share=(i,j)=>i!==j && groups(i).some(h=>groups(j).includes(h));
function checkGrid(g){
  assert.match(g,/^[0-9]{81}$/);
  const state=[...g].map(Number),used=new Set();
  const keys=(i,d)=>groups(i).map(h=>10*h+d);
  const legal=i=>state[i]?[]:[1,2,3,4,5,6,7,8,9].filter(v=>keys(i,v).every(k=>!used.has(k)));
  for(const [i,d] of state.entries())if(d)for(const k of keys(i,d)){
    assert.ok(!used.has(k));used.add(k);
  }
  const notes=indices.map(legal),solutions=[];
  function walk(){
    let candidates,cell;
    for(const i of indices)if(!state[i]){
      const next=legal(i);
      if(!next.length)return;
      if(!candidates||candidates.length>next.length){cell=i;candidates=next;}
      if(next.length===1)break;
    }
    if(!candidates){solutions.push([...state]);return;}
    for(const v of candidates){
      state[cell]=v;
      for(const k of keys(cell,v))used.add(k);
      walk();
      for(const k of keys(cell,v))used.delete(k);
      state[cell]=0;
      if(solutions.length>1)return;
    }
  }
  walk();
  assert.equal(solutions.length,1);
  return [notes,solutions[0]];
}
const eq=(a,b)=>assert.deepEqual([...a].sort(),[...b].sort());
const seen=new Set();
for(const [t,course] of catalog.entries())test(topics[t][0]+' exercises have valid witnesses and answers',()=>{
  assert.equal(course.length,levels.length*4);
  for(const [index,o] of course.entries()){
    const {g,d,u,x,a,p,f}=o;
    assert.ok(!seen.has(g));seen.add(g);
    const [notes,solution]=checkGrid(g);
    assert.deepEqual(solveLesson(g),solution);
    if(index>=(t<3?24:32)){
      const moves=practiceMoves(t,o);
      assert.ok(moves.length>0);
      assert.equal(new Set(moves.map(m=>m.i)).size,moves.length);
      for(const {i,v,reason,info:proof} of moves){
        assert.equal(g[i],'0');
        assert.equal(solution[i],v);
        assert.doesNotMatch(reason,/undefined|NaN/);
        if(index<32)assert.ok(groups(i).includes(u[0]));
        if(proof.place)continue;
        // Check a new single is genuinely forced after the recorded removals.
        const remaining=notes.map(a=>[...a]);
        for(const [j,ds] of proof.answers)for(const d of ds){
          assert.notEqual(solution[j],d);
          remaining[j]=remaining[j].filter(k=>k!==d);
        }
        const forced=notes[i].length>1&&remaining[i].length===1;
        const uniqueSpot=groups(i).some(h=>{
          const others=indices.filter(j=>j!==i&&groups(j).includes(h));
          return others.some(j=>notes[j].includes(v))&&!others.some(j=>remaining[j].includes(v));
        });
        assert.ok(forced||uniqueSpot);
      }
    }
    const info=analyze(t,o);
    assert.deepEqual(info.c,notes);
    assert.doesNotMatch(info.hint+info.proof+info.focus,/undefined|NaN/);
    const spots=(h,v=d[0])=>indices.filter(i=>groups(i).includes(h)&&notes[i].includes(v));
    const places=h=>indices.filter(i=>groups(i).includes(h)&&notes[i].length);
    const union=arr=>[...new Set(arr)];
    eq(info.answers.find(([i])=>i===x)[1],a);
    for(const [i,values] of info.answers)for(const v of values){
      assert.ok(notes[i].includes(v));
      assert.equal(solution[i]===v,info.place);
    }
    assert.equal(union(p).length,p.length);
    if(t===0)eq(places(u[0]),[x]);
    if(t===1){eq(notes[x],a);assert.ok(groups(x).every(h=>places(h).length>1));}
    if(t===2){eq(spots(u[0]),[x]);assert.ok(notes[x].length>1);}
    if(t===3||t===4){
      assert.equal(u[0]>=18,t===3);assert.equal(u[1]>=18,t===4);
      eq(spots(u[0]),p);assert.equal(p.length,2);
      assert.ok([...p,x].every(i=>spots(u[1]).includes(i))&&!groups(x).includes(u[0]));
    }
    if(t===5||t===7){
      assert.equal(p.length,t===5?2:3);assert.equal(p.length,d.length);
      eq(union(p.flatMap(i=>notes[i])),d);
      assert.ok([...p,x].every(i=>groups(i).includes(u[0]))&&!p.includes(x));
    }
    if(t===6){for(const v of d)eq(spots(u[0],v),p);eq(a,notes[x].filter(v=>!d.includes(v)));}
    if(t===8||t===12){
      const size=t===8?2:3,base=u.slice(0,size),covers=u.slice(size);
      assert.equal(union(u).length,size*2);
      assert.ok(base.every(h=>Math.floor(h/9)===Math.floor(base[0]/9)&&spots(h).length>=2));
      eq(base.flatMap(h=>spots(h)),p);
      eq(union(p.map(i=>groups(i)[base[0]<9?1:0])),covers);
      assert.ok(!p.includes(x)&&covers.some(h=>spots(h).includes(x)));
    }
    if(t===9||t===10){
      eq(spots(u[0]),p.slice(0,2));eq(spots(u[1]),p.slice(2));
      assert.ok(share(p[1],p[2])&&share(x,p[0])&&share(x,p[3]));
      if(t===9)assert.equal(groups(p[1])[u[0]<9?1:0],groups(p[2])[u[0]<9?1:0]);
      else assert.ok(u[0]<9&&u[1]>=9&&groups(p[1])[2]===groups(p[2])[2]);
    }
    if(t===11||t===14){
      assert.ok(t===11?p.length===3:p.length>=4);
      assert.equal(d[0],d.at(-1));assert.ok(share(x,p[0])&&share(x,p.at(-1)));
      p.forEach((i,j)=>{eq(notes[i],d.slice(j,j+2));if(j)assert.ok(share(i,p[j-1]));});
    }
    if(t===13){
      for(const i of p)eq(notes[i],d);
      assert.equal(notes[x].length>2,true);
      for(const k of [0,1,2])assert.equal(union([...p,x].map(i=>groups(i)[k])).length,2);
    }
    if(t===15){
      eq(f.map(branch=>branch[0][1]),notes[p[0]]);
      for(const branch of f){
        assert.equal(branch[0][0],p[0]);assert.deepEqual(branch.at(-1),[x,a[0]]);
        for(let j=1;j<branch.length;j++){
          const [i,v]=branch[j],[prev,w]=branch[j-1];
          assert.ok(share(i,prev));eq(notes[i],[v,w]);
        }
      }
    }
  }
});

test('lesson progress merges across sessions and stays private to the player',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {PlayerDirectory}=await import('../server/profiles.mjs');
  const db=new DatabaseSync(':memory:');
  const storage={transactionSync:fn=>fn(),sql:{exec:(q,...args)=>db.prepare(q).all(...args)}};
  const directory=new PlayerDirectory({storage},{});
  const api=(path,data,token='')=>directory.fetch(new Request('https://internal/api/'+path,{
    method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)
  }));
  const account=async(name,path='create')=>(await (await api(path,{username:name,password:'sudoku-example-test'})).json()).token;
  const pc=await account('One'),phone=await account('One','login'),other=await account('Two');
  const levels=Array(160).fill(0);
  const push=async token=>(await (await api('lessons',{levels},token)).json()).levels;
  assert.equal((await api('lessons',{levels})).status,401);
  assert.equal((await api('lessons',{levels:[1,5]},pc)).status,400);
  levels[0]=4;await push(pc);
  levels[0]=1;levels[150]=3;
  const expected=[...levels];expected[0]=4;
  // Any technique can be started. An isolated update for a later level is locked.
  levels[4]=4;levels[159]=3;
  assert.deepEqual(await push(phone),expected);
  // A device can submit consecutive offline completions in a single sync.
  levels.fill(4,150,159);
  expected.fill(4,150,159);expected[159]=3;
  assert.deepEqual(await push(phone),expected);
  levels.fill(0);
  assert.deepEqual(await push(pc),expected);
  assert.deepEqual(await push(other),levels);
});
