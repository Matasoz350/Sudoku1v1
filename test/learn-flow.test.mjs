import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import test from 'node:test';
const data=JSON.parse(readFileSync(new URL('../docs/learn/positions.json',import.meta.url)));
// Exercise actual click handlers against a minimal DOM in this isolated test process.
test('players can practice, retry, trace and complete the entire lesson path',async()=>{
const nodes={};
class Element {
  addEventListener(){}
  dataset={};
  constructor(tag){this.tag=tag;this.children=[];this.style={setProperty(){}};this.classList={add:(s)=>this.className+=' '+s};this.scrollTop=0;}
  set id(v){nodes[v]=this;}
  append(...els){this.children.push(...els);}
  prepend(...els){this.children.unshift(...els);}
  setAttribute(k,v){this[k]=v;}
  replaceChildren(...els){this.children=els;}
  getBoundingClientRect(){return {top:0,height:500,bottom:500};}
  showModal(){this.open=true;}
  close(){this.open=false;}
}
for(const [,id] of readFileSync(new URL('../docs/learn/index.html',import.meta.url),'utf8').matchAll(/id="(.*?)"/g))nodes[id]=new Element(id);
const db={};
Object.assign(globalThis,{
 localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},
 window:{scrollTo(){},addEventListener(){}},
 document:{getElementById:k=>nodes[k],createElement:k=>new Element(k),createElementNS:(_,k)=>new Element(k),documentElement:new Element(),addEventListener(){}},
 fetch:async()=>({ok:true,json:async()=>data}),
 location:{},history:{pushState(){},replaceState(){}}
});
await import('../docs/learn/learn.mjs');
await new Promise(r=>setImmediate(r));
assert.equal(nodes.trail.children.length,16);
const press=b=>{assert.ok(b&&!b.disabled);b.onclick();};
const {pad,board,actions,mood}=nodes;
let steps=0,searches=0;
press(nodes.menu);assert.equal(nodes.courseList.children.length,16);press(nodes.courseList.children[3]);
assert.equal(nodes.topic.textContent,'Pointing Pair');
for(let t=0;t<16;t++)for(let n=0;n<40;n++){
 const o=data[t][n];
 if(n%4===0)press(nodes['stone'+(t*10+n/4)]);
 if(nodes.task.textContent.startsWith("Tap the pattern")){
   const before=db['duel-lessons-v1:guest'];
   press(board.children.find((b,j)=>!b.disabled&&!o.p.includes(j)));
   assert.match(mood.textContent,/Try again/);
   press(actions.children[0]);
   assert.equal(db['duel-lessons-v1:guest'],before);
   press(actions.children[0]);
   for(const i of t===11?[o.p[0],o.p[2]]:o.p){press(board.children[i]);searches++;}
   assert.ok(!nodes.task.textContent.startsWith("Tap the pattern"));
 }
 const follow=t===14?o.p.map((i,j)=>[i,o.d[j+1]]).slice(1):o.f?o.f.flatMap(path=>path.slice(1)):[];
 for(const [i,v] of [...follow,[o.x,o.a[0]]]){
   assert.ok(nodes.round.textContent.endsWith((n%4+1)+'/4'));
   assert.equal(board.children.length,81);
   if(n%4===0){
     if(!pad.hidden)press(pad.children.find((b,j)=>!o.a.includes(j+1)&&j+1!==v));
     else press(board.children.find((cell,j)=>!cell.disabled&&!o.p.includes(j)&&j!==i&&!cell.children.some(s=>s.textContent===v)&&t!==2||t===2&&!cell.disabled&&j!==o.x));
     assert.match(mood.textContent,/Try again/);
     press(actions.children[0]);assert.match(mood.textContent,/Solution/);
     press(actions.children[0]);
     press(actions.children[0]);assert.match(mood.textContent,/Look closer/);
     press(nodes.notes);press(nodes.notes);
   }
   press(pad.hidden?board.children[i]:pad.children[v-1]);
   assert.match(mood.textContent,/Correct/);
   assert.ok(board.children[i].className.includes('hit'));
   press(actions.children[0]);steps++;
 }
 if(n%4===3){assert.ok(nodes.finish.open);press(nodes.return);}
}
assert.ok(JSON.parse(db['duel-lessons-v1:guest']).every(v=>v===4));
assert.ok(steps>900 && searches>600);
});
