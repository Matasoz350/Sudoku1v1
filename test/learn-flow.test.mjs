import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import test from 'node:test';
import {solveLesson,practiceMoves,sees,colors,topics,pos,analyze,recognition} from '../docs/learn/course.mjs';
const data=JSON.parse(readFileSync(new URL('../docs/learn/positions.json',import.meta.url)));
test('lesson coordinates use columns a–i and rows 1–9 throughout the course',()=>{
  for(let i=0;i<81;i++)assert.equal(pos(i),'abcdefghi'[i%9]+(1+Math.floor(i/9)));
  for(const [t,lessons] of data.entries())for(const exercise of lessons){
    const info=analyze(t,exercise);
    const hunt=recognition(t,exercise,info.c);
    const text=[info.focus,info.hint,info.proof,hunt?.prompt].join(' ');
    assert.doesNotMatch(text,/R\dC\d|column \d/);
  }
  assert.match(analyze(1,data[1][2]).hint,/row 7, column a, box 7/);
});

// Exercise actual click handlers against a minimal DOM in this isolated test process.
test('players can practice, retry, trace and complete the entire lesson path',async()=>{
const nodes={};
class Element {
  addEventListener(){}
  dataset={};
  constructor(tag){this.tag=tag;this.children=[];this.style={setProperty(k,v){this[k]=v;}};this.classList={add:(s)=>this.className+=' '+s};this.scrollTop=0;}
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
const db={'duel-appearance':'purple'};
const cues=[],events={};
let chimes=0,solves=0,systemReduce=false;
nodes.solvedCue.play=()=>{solves++;};
nodes.solvedCue.pause=()=>{};
nodes.chime.play=()=>{chimes++;};
Object.assign(globalThis,{
 localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},
 boardAudio:{unlock(){},play(cue){cues.push(cue);}},
 window:{scrollTo(){},addEventListener(name,fn){events[name]=fn;},matchMedia:()=>({matches:systemReduce})},
 document:{querySelector:()=>null,getElementById:k=>nodes[k],createElement:k=>new Element(k),createElementNS:(_,k)=>new Element(k),documentElement:new Element(),addEventListener(name,fn){events[name]=fn;}},
 fetch:async()=>({ok:true,json:async()=>data}),
 location:{},history:{pushState(){},replaceState(){}}
});
await import('../docs/learn/learn.mjs');
await new Promise(r=>setImmediate(r));
assert.equal(nodes.cols.children.map(c=>c.textContent).join(''),'abcdefghi');
assert.equal(nodes.rows.children.map(c=>c.textContent).join(''),'123456789');
assert.equal(nodes.trail.children.length,16);
for(const route of nodes.trail.children){
  assert.equal(route.children.length,11);
  for(const way of route.children.slice(1))assert.equal(way.children.length,1);
}
const tone=()=>document.documentElement.style['--tone'];
assert.equal(tone(),colors[0]);
for(let t=0;t<topics.length;t++){
  for(const [i,route] of nodes.trail.children.entries()){
    assert.equal(route.style['--tone'],colors[15-i]);
    route.getBoundingClientRect=()=>({bottom:i<15-t?300:500});
  }
  nodes.trail.onscroll();
  assert.equal(nodes.topic.textContent,topics[t][0]);
  assert.equal(tone(),colors[t]);
}
for(const theme of ['forest','midnight','mono','purple','cherry','black','sunset']){
  db['duel-appearance']=theme;
  events.storage({key:'duel-appearance'});
  assert.equal(tone(),colors[15]);
}
const press=b=>{assert.ok(b&&!b.disabled);b.onclick();};
const {pad,board,actions,mood}=nodes;
// The delegated click runs before handlers replace the clicked element.
const click=control=>events.click({target:{closest:()=>control}});
click({closest:()=>null});
await Promise.resolve();
assert.deepEqual(cues.splice(0),['correct']);
click({closest:()=>board});
click({closest:()=>pad});
db['duel-sound']='off';
click({closest:()=>null});
await Promise.resolve();
assert.deepEqual(cues,[]);
db['duel-sound']='on';
for(let i=0;i<160;i++)assert.equal(nodes['stone'+i].disabled,i%10!==0);
nodes.stone4.onclick();
assert.equal(nodes.title.textContent,undefined);
assert.match(nodes.stone4['aria-label'],/locked/);
let steps=0,searches=0,finals=0,alternates=0;
press(nodes.menu);assert.equal(nodes.courseList.children.length,16);press(nodes.courseList.children[3]);
assert.equal(nodes.topic.textContent,'Pointing Pair');
assert.equal(tone(),colors[3]);
for(let t=0;t<16;t++)for(let n=0;n<40;n++){
 const o=data[t][n];
 const mute=t===1,reduce=t===2;
 db['duel-sound']=mute?'off':'on';
 db['duel-reduce']=reduce?'on':'off';
 systemReduce=t===3;
 events.storage({key:'duel-reduce'});
 if(n%4===0){
   const index=t*10+n/4;
   if(n<36)assert.equal(nodes['stone'+(index+1)].disabled,true);
   if(n>0)assert.equal(nodes['stone'+(index-1)].disabled,false);
   press(nodes['stone'+index]);
 }
 const lesson=Math.floor(n/4)+1, final=lesson===10;
 const info=analyze(t,o);
 const marked=cls=>board.children.flatMap((c,i)=>c.className.split(' ').includes(cls)?[i]:[]);
 if(lesson<=3){
   if(t<2){
     const clues=marked('clue');
     assert.deepEqual(clues,board.children.flatMap((_,i)=>+o.g[i]&&info.region.includes(i)?[i]:[]));
     assert.equal(new Set(clues.map(i=>o.g[i])).size,8);
     assert.ok(!clues.some(i=>+o.g[i]===o.a[0]));
   }else if(t===2){
     const blockers=marked('witness');
     assert.ok(blockers.length>0&&blockers.every(i=>+o.g[i]===o.d[0]));
     assert.deepEqual(info.region.filter(i=>!+o.g[i]&&!blockers.some(j=>sees(i,j))),[o.x]);
     assert.equal(mood.textContent,info.focus);
     if(n===0){
       assert.deepEqual(blockers.map(pos),['i1','d3','a4','h6','f8']);
       assert.equal(mood.textContent,'Where does 7 go in row 5?');
       press(board.children[1]);
       assert.deepEqual(marked('witness'),blockers);
       assert.deepEqual(marked('goal'),[40]);
       press(board.children[40]);
     }
   }else{
     assert.equal(mood.textContent,info.focus);
     assert.deepEqual(marked('witness'),[...o.p].sort((a,b)=>a-b));
     const gold=board.children.flatMap((c,i)=>c.children.filter(el=>el.className==='hot').map(el=>[i,el.textContent]));
     assert.ok(gold.length>0&&gold.every(([i,v])=>o.p.includes(i)&&o.d.includes(v)));
     if(t===11||t===14)assert.deepEqual(gold.map(([i])=>i),[o.p[0],o.p.at(-1)].sort((a,b)=>a-b));
     if(t===15)assert.deepEqual(gold.map(([i])=>i),[o.p[0],o.p[0]]);
   }
 }else if(t<3){
   assert.deepEqual(marked('clue'),[]);
   assert.deepEqual(marked('witness'),[]);
 }
 if(t===1&&!final){
   press(nodes.notes);
   assert.equal(board.children[o.x].children.length,0);
   assert.equal(board.children[o.x]['aria-label'],pos(o.x)+' empty');
   assert.ok(board.children.some(cell=>cell.children.length>0));
   press(nodes.notes);
 }
 if(t===2&&!final){
   press(nodes.notes);
   assert.ok(board.children[o.x].children.length>1);
   press(nodes.notes);
 }
 if(t===1&&n===2){
   assert.equal(mood.textContent,topics[1][1]);
   assert.equal(pad.hidden,false);
   assert.equal(board.children[54]['aria-label'],'a7 empty');
 }
 if(lesson<=3){
   assert.equal(pad.hidden,false);
   assert.ok(pad.children.every(b=>!b.disabled));
   assert.ok(board.children.every(b=>!b.className.includes('blocked')));
   const target=()=>board.children[o.x];
   assert.ok(target().className.includes('goal'));
   const before=db['duel-lessons-v1:guest'];
   press(target());
   assert.equal(solves,0);
   assert.equal(db['duel-lessons-v1:guest'],before);
   assert.ok(target().className.includes('goal'));
   assert.doesNotMatch(target().className,/selected|hit|peer|miss/);
   if(t<3){
     assert.equal(target().textContent,'');
     assert.equal(nodes.task.textContent,'Place a digit at '+pos(o.x)+'.');
     assert.doesNotMatch(nodes.speech.textContent,/highlighted [1-9]|only [1-9] fits/);
   }
 }
 // The Full House example with h8 as the goal used to turn blue after selecting i7.
 if(t===0&&n===12){
   assert.equal(pos(o.x),'h8');
   press(board.children[62]);
   assert.match(board.children[62].className,/selected/);
   assert.match(board.children[70].className,/goal/);
   assert.doesNotMatch(board.children[70].className,/peer|selected|same/);
   press(board.children[70]);
 }
 if(t===1&&n===4){
   assert.equal(pos(o.x),'b4');
   assert.match(board.children[28].className,/goal/);
   assert.doesNotMatch(nodes.task.textContent,/only 2/);
 }
 if(final){
   finals++;
   assert.equal(nodes.arcs.children.length,0);
   assert.equal(actions.children.length,0);
   assert.ok(nodes.rule.hidden);
   assert.doesNotMatch([nodes.task,mood,nodes.speech].map(v=>v.textContent).join(' '),/\b[a-i][1-9]\b|\b[1-9]\b(?!-String)/);
   assert.equal(nodes.legend.textContent,'');
   const start=o.g.search(/[1-9]/);
   events.keydown({key:'2'});
   assert.ok(pad.children.every(b=>b.disabled));
   for(const [j,cell] of board.children.entries()){
     assert.equal(cell.className,'cell');
     assert.equal(cell.children.length,0);
     assert.equal(cell['aria-label'],pos(j)+(+o.g[j]?' digit '+o.g[j]:' empty'));
   }
   press(board.children[start]);
   assert.ok(pad.children.every(b=>b.disabled));
   for(const [j,cell] of board.children.entries()){
     assert.equal(cell.className.includes('peer'),sees(j,start));
     assert.equal(cell.className.includes('same'),o.g[j]===o.g[start]);
     assert.equal(cell.className.includes('selected'),j===start);
   }
   const blank=o.g.indexOf('0');
   press(board.children[blank]);
   assert.ok(pad.children.every(b=>!b.disabled));
   assert.ok(board.children.every(b=>!b.className.includes('same')));
   const before=db['duel-lessons-v1:guest'];
   press(nodes.notes);press(pad.children[2]);press(pad.children[5]);
   assert.deepEqual(board.children[blank].children.map(b=>b.textContent),[3,6]);
   assert.match(board.children[blank].children[1].className,/note-match/);
   const clue=o.g.search(/[36]/);
   if(clue>=0){
     press(board.children[clue]);
     for(const note of board.children[blank].children){
       assert.equal(note.className.includes('note-match'),note.textContent===+o.g[clue]);
     }
     press(board.children[blank]);
     assert.ok(board.children[blank].children.every(b=>!b.className.includes('note-match')));
   }
   events.keydown({key:'3'});
   assert.deepEqual(board.children[blank].children.map(b=>b.textContent),[6]);
   press(nodes.notes);
   assert.equal(db['duel-lessons-v1:guest'],before);
   assert.equal(solves,0);
   cues.length=0;
 }
 if(nodes.task.textContent.startsWith("Tap the pattern")){
   const before=db['duel-lessons-v1:guest'];
   press(board.children.find((b,j)=>!b.disabled&&!+o.g[j]&&!o.p.includes(j)));
   assert.match(mood.textContent,/Try again/);
   press(actions.children[0]);
   assert.equal(db['duel-lessons-v1:guest'],before);
   press(actions.children[0]);
   for(const i of t===11?[o.p[0],o.p[2]]:o.p){press(board.children[i]);searches++;}
   assert.ok(!nodes.task.textContent.startsWith("Tap the pattern"));
 }
 const follow=lesson<4||lesson>7?[]:t===14?o.p.map((i,j)=>[i,o.d[j+1]]).slice(1):o.f?o.f.flatMap(path=>path.slice(1)):[];
 const options=lesson>=9||lesson>=7&&t<3?practiceMoves(t,o):[];
 // Extra moves should survive a retry, but never leak into another challenge.
 assert.ok(board.children.every(cell=>!cell.className.includes('extra')));
 if((t<3&&n<24||lesson>=9||t===15&&lesson<=3)&&n%4===0){
   const solution=solveLesson(o.g);
   const other=t===0&&n===32?7:solution.findIndex((v,i)=>!+o.g[i]&&i!==o.x&&!options.some(m=>m.i===i));
   const before=db['duel-lessons-v1:guest'],progress=nodes.progress.value;
   if(t===0&&n===32){
     assert.equal(pos(o.x),'e2');
     assert.equal(solution[7],1);
     // A 5 also fits the local clues at h1, but cannot solve the puzzle.
     assert.ok(info.c[7].includes(5));
     press(board.children[7]);press(pad.children[4]);
     assert.match(mood.textContent,/Try again/);
     press(actions.children[1]);
   }
   press(board.children[other]);
   cues.length=0;
   if(t===0&&n===32)events.keydown({key:'1'});
   else press(pad.children[solution[other]-1]);
   assert.deepEqual(cues.splice(0),mute?[]:['correct']);
   assert.equal(board.children[other].textContent,solution[other]);
   assert.match(board.children[other].className,/extra/);
   assert.doesNotMatch(board.children[other].className,/hit|miss/);
   assert.match(mood.textContent,/Nice find/);
   assert.ok(nodes.speech.textContent.includes(pos(other)));
   assert.equal(nodes.progress.value,progress);
   assert.equal(db['duel-lessons-v1:guest'],before);
   assert.equal(solves,0);
   assert.equal(pad.hidden,false);
   if(final)assert.ok(board.children.every(cell=>!cell.className.includes('goal')));
   if(lesson<=6)assert.match(board.children[o.x].className,/goal/);
   if(t===0&&n===32){
     assert.match(nodes.speech.textContent,/1 .*h1/);
     press(board.children[other]);assert.ok(pad.children.every(b=>b.disabled));
     events.keydown({key:'2'});
     assert.equal(board.children[7].textContent,1);
   }
 }
 const move=options.at(-1);
 if(move&&move.i!==options[0].i)alternates++;
 const moves=[...follow,move?[move.i,move.v]:[o.x,o.a[0]]];
 const free=lesson>=8||lesson===7&&t<3;
 cues.length=0;
 for(const [step,[i,v]] of moves.entries()){
   assert.ok(nodes.round.textContent.endsWith((n%4+1)+'/4'));
   assert.equal(board.children.length,81);
   assert.equal(pad.hidden,false);
   if(n%4===0){
     if(free)press(board.children[i]);
     press(pad.children.find((b,j)=>!o.a.includes(j+1)&&j+1!==v));
     await Promise.resolve();
     assert.deepEqual(cues.splice(0),mute?[]:['incorrect']);
     assert.match(mood.textContent,/Try again/);
     if(final){
       assert.equal(actions.children.length,1);
       assert.equal(actions.children[0].textContent,'Retry');
       press(actions.children[0]);
       assert.ok(board.children.every(b=>!/(zone|witness|goal|blocked|hit|miss|selected|peer)/.test(b.className)));
     }else{
       press(actions.children[0]);assert.match(mood.textContent,/Solution/);
       press(actions.children[0]);
       press(actions.children[0]);assert.match(mood.textContent,/Look closer/);
       press(nodes.notes);press(nodes.notes);
     }
   }
   if(free)press(board.children[i]);
   if(final&&n%4===1)events.keydown({key:String(v)});
   else press(pad.children[v-1]);
   await Promise.resolve();
   if(mute)assert.equal(cues.length,0);
   else assert.equal(cues.at(-1),'correct');
   cues.length=0;
   assert.equal(solves,!mute&&step===moves.length-1?1:0);
   solves=0;
   assert.match(mood.textContent,/Correct/);
   assert.ok(board.children[i].className.includes('hit'));
   if(t===0&&n===32)assert.equal(board.children[7].textContent,1);
   press(actions.children[0]);steps++;
 }
 if(n%4===3){
   assert.ok(nodes.finish.open);
   assert.equal(tone(),colors[t]);
   const destination=n===39?t+1:t;
   assert.equal(nodes.nextLevel.hidden,destination===topics.length);
   if(!nodes.nextLevel.hidden){
     assert.equal(nodes.nextLevel.style['--tone'],colors[destination]);
     assert.equal(nodes.nextLevel.textContent,n===39?topics[destination][0]+' →':'Next lesson →');
     if(n===39){
       press(nodes.nextLevel);
       assert.equal(nodes.title.textContent,topics[destination][0]);
       assert.equal(tone(),colors[destination]);
     }
   }
   assert.equal(chimes,mute?0:1);
   assert.equal(nodes.confetti.children.length,reduce||systemReduce?0:32);
   chimes=0;
   if(nodes.finish.open)press(nodes.return);
   else nodes.backLink.onclick({preventDefault(){}});
 }
}
assert.ok(JSON.parse(db['duel-lessons-v1:guest']).every(v=>v===4));
assert.equal(finals,64);
assert.ok(alternates>0);
assert.ok(steps>750 && searches>300);
});
