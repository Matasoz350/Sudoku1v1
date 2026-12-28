import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const scope='https://example.test/Sudoku1v1/';
const absolute=path=>new URL(path,scope).href;
function worker(fail=false){
  const events={}, entries=new Map(), deleted=[], downloads=[];
  const cache={
    async addAll(requests){
      for(const request of requests){
        assert.equal(request.cache,'reload');
        if(fail&&request.url.endsWith('puzzles.mjs'))throw Error('interrupted');
        entries.set(request.url,request.url);
      }
    },
    async add(url){downloads.push(url);throw Error('media unavailable');},
    async match(url){return entries.get(url);}
  };
  const self={registration:{scope},location:new URL(scope),
    addEventListener(type,fn){events[type]=fn;},
    skipWaiting(){self.ready=true;},clients:{claim(){self.claimed=true;}}};
  runInNewContext(readFileSync(new URL('../docs/sw.js',import.meta.url),'utf8'),{
    self,URL,Request,caches:{open:async()=>cache,keys:async()=>['duel-solo-16','other'],delete:async key=>deleted.push(key)},
    fetch(){throw Error('Unexpected network request');}
  });
  const run=(type,fields={})=>{
    let result;
    events[type]({...fields,waitUntil:p=>result=p,respondWith:p=>result=p});
    return result;
  };
  const load=(path,method='GET')=>run('fetch',{request:new Request(absolute(path),{method})});
  return {self,run,load,deleted,downloads};
}

test('cached launch, offline puzzle and lessons use no network even with room queries',async()=>{
  const {self,run,load,deleted,downloads}=worker();
  await run('install');
  await run('activate');
  assert.ok(self.ready&&self.claimed);
  assert.deepEqual(deleted,['duel-solo-16']);
  await run('message',{data:'warm-media'});
  assert.equal(downloads.length,3);
  assert.equal(await load('?room=123&solo=1&offline=1'),scope);
  assert.equal(await load('index.html?room=ABC'),scope);
  assert.equal(await load('learn/index.html'),absolute('learn/'));
  for(const path of ['./','learn/','engine.mjs','puzzles.mjs','scan-ui.mjs','scanner.mjs','digit-weights.mjs','learn/course.mjs','learn/positions.json']){
    assert.equal(await load(path),absolute(path));
  }
  for(const path of ['./','learn/']){
    const html=readFileSync(new URL('../docs/'+path+'index.html',import.meta.url),'utf8');
    for(const [,asset] of html.matchAll(/(?:<script[^>]*src|<link rel="stylesheet" href)="([^"]+)"/g)){
      const file=new URL(asset,absolute(path)).href;
      assert.equal(await load(file),file);
    }
  }
  assert.equal(load('sw.js','HEAD'),undefined);
  assert.equal(load('/api/me','POST'),undefined);
  assert.equal(load('https://other.test/Sudoku1v1/game.js'),undefined);
});

test('a failed download cannot replace a working offline release',async()=>{
  const {run,self,deleted}=worker(true);
  await assert.rejects(run('install'),/interrupted/);
  assert.ok(!self.ready);
  assert.deepEqual(deleted,[]);
});
