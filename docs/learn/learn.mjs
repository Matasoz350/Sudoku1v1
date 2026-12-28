import {tr,solveLesson,practiceMoves,units,analyze,recognition,topics,levels,colors,cells,digits,columns,pos,sees,row,col} from './course.mjs';

const $=id=>document.getElementById(id);
function make(tag,cls='',text=''){
  const n=document.createElement(tag); n.className=cls;n.textContent=text;return n;
}
function button(label,fn,cls=''){
  const n=make('button',cls,label);n.onclick=fn;return n;
}
const tone=t=>document.documentElement.style.setProperty('--tone',colors[t]);
function preferences(){
  const root=document.documentElement;
  root.dataset.still=String(localStorage.getItem('duel-reduce')==='on');
  if(root.dataset.still==='true')$('confetti').replaceChildren();
}
preferences();
window.addEventListener('pageshow',preferences);
async function sound(cue){
  if(localStorage.getItem('duel-sound')==='off')return;
  try{
    if(cue==='complete'||cue==='solved'){
      const chime=$(cue==='complete'?'chime':'solvedCue');
      if(cue==='complete')$('solvedCue').pause();
      chime.currentTime=0;
      await chime.play();
    }else{
      // Run inside the tap or key event, including the first answer on Safari.
      const ready=boardAudio.unlock();
      if(ready)await ready;
      boardAudio.play(cue);
    }
  }catch{ /* Audio permissions must never interrupt a lesson. */ }
}
const controls='button:enabled, a[href], summary';
document.addEventListener('pointerdown',event=>{
  if(event.target.closest(controls)&&localStorage.getItem('duel-sound')!=='off'){
    try{boardAudio.unlock();}catch{ /* Try again on click. */ }
  }
},{capture:true});
// The main game uses the correct tap for controls. Answers have their own feedback.
document.addEventListener('click',event=>{
  const control=event.target.closest(controls);
  if(control&&!control.closest('#board, #pad'))sound('correct');
},{capture:true});
function celebrate(){
  sound('complete');
  const layer=$('confetti');
  layer.replaceChildren();
  if(document.documentElement.dataset.still==='true'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  for(let i=0;i<32;i++){
    const dot=make('i');
    dot.style.left=(i+Math.random())*100/32+'%';
    dot.style.background=['#ffc747','#55c4ff','#fe7096','#52d8a6'][i%4];
    dot.style.animationDuration=1300+Math.random()*800+'ms';
    dot.style.animationDelay=Math.random()*250+'ms';
    dot.style.setProperty('--drift',(Math.random()-.5)*72+'px');
    dot.onanimationend=()=>dot.remove();
    layer.append(dot);
  }
}
$('finish').addEventListener('close',()=>$('confetti').replaceChildren());
const profile=localStorage.getItem('sudoku-profile-code');
const slot='duel-lessons-v1:'+(profile||'guest');
const saved=Array(160).fill(0);
let bank,topic=0,level=0,id=0,exercise,info,phase,hint,wrong,showAll,result,branch,step;
let hunt,found,moves,selection,pencil,pencilDigit;
let boardValues,solution,sideMove;
let active=false,manual=false,needsSync=false,syncing=false;
function merge(values){
  if(!Array.isArray(values))return;
  saved.forEach((v,i)=>{if(Number.isInteger(values[i])&&values[i]>v&&values[i]<=4)saved[i]=values[i];});
}
function readLocal(){
  try{merge(JSON.parse(localStorage.getItem(slot)));}catch{}
}
function persist(){
  readLocal();
  try{localStorage.setItem(slot,JSON.stringify(saved));}catch{}
}
async function sync(){
  const token=localStorage.getItem('sudoku-login');
  if(!profile||!token||localStorage.getItem('sudoku-profile-code')!==profile||!navigator.onLine)return;
  if(syncing){needsSync=true;return;}
  syncing=true;
  const before=saved.join('');
  try{
    const response=await fetch('/api/lessons',{method:'POST',keepalive:true,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({levels:saved})});
    if(!response.ok)return;
    merge((await response.json()).levels);persist();
    if(before!==saved.join('')&&!active)paintMap(!manual);
  }catch{ /* Local progress will merge on the next visit or reconnect. */ }
  finally{
    syncing=false;
    if(needsSync){needsSync=false;sync();}
  }
}
// Replays and the first unfinished level are available independently per technique.
function unlocked(i){
  return i>=0&&i<saved.length&&saved.slice(i-i%10,i).every(v=>v===4);
}
function next(t){
  const first=t*10;
  const found=saved.findIndex((v,i)=>i>=first&&i<first+10&&v<4);
  return found<0?first:found;
}
const current=()=>Math.max(0,saved.findIndex(v=>v<4));
const done=t=>saved.slice(t*10,t*10+10).filter(v=>v===4).length;
function chapter(t){
  topic=t;tone(t);
  $('topic').textContent=topics[t][0];
  $('chapter').textContent=tr("Technique {0} · {1}/10", t+1, done(t));
  $('welcome').textContent=topics[t][1]+'. '+[
    tr("One space is empty. Can you tell which number is missing?"),
    tr("Read the row, column and box together to narrow down one cell."),
    tr("Follow one digit to its only possible spot."),
    tr("Use two notes inside a box to clear a line outside it."),
    tr("Use a line to rule out notes elsewhere in its box."),
    tr("Two matching pairs of notes can clear nearby cells."),
    tr("Look past extra notes to uncover two reserved cells."),
    tr("Three cells can reserve three numbers, even with different notes."),
    tr("Four corners can clear a whole set of notes."),
    tr("Use the two high ends to remove a digit they both see."),
    tr("Link a row to a column through a shared box."),
    tr("Both choices at the pivot lead to the same elimination."),
    tr("Track a single digit across three rows or columns."),
    tr("Use the one-solution rule to break a four-corner trap."),
    tr("Follow a chain of cells with just two notes each."),
    tr("Try two possibilities and see where they agree.")
  ][t];
  $('go').textContent=done(t)===10?tr("Replay level 1"):saved[next(t)]?tr("Resume level {0}", next(t)%10+1):tr("Start level {0} →", next(t)%10+1);
  $('go').disabled=!bank;
}
function center(index){
  const tile=$('stone'+index);
  if(!tile)return;
  const path=$('trail'),area=path.getBoundingClientRect();
  const rect=tile.getBoundingClientRect();
  path.scrollTop+=rect.top+rect.height/2-area.top-area.height*.73;
  chapter(Math.floor(index/10));
}
function paintMap(recenter=true){
  const routes=[];
  for(let t=15;t>=0;t--){
    const route=make('section','route');route.style.setProperty('--tone',colors[t]);
    const heading=make('h2','',topics[t][0]);
    heading.prepend(make('small','',tr("Technique {0} · {1} of 10", t+1, done(t))));
    route.append(heading);
    for(let n=9;n>=0;n--){
      const i=10*t+n,way=make('div','way');
      const lane=[-1,0,1,0][n%4],locked=!unlocked(i),complete=!locked&&saved[i]===4;
      const stone=button(complete?'✓':String(n+1),()=>openLevel(i),'stone'+(complete?' done':next(t)===i?' next':''));
      stone.id='stone'+i;stone.style.setProperty('--offset',lane);
      stone.disabled=locked;
      stone.setAttribute('aria-label',tr("{0}, level {1}, {2}", topics[t][0], n+1, locked?tr("locked"):tr("{0} of 4 complete", saved[i])));
      way.append(stone);
      route.append(way);
    }
    routes.push(route);
  }
  $('trail').replaceChildren(...routes);
  if(recenter)center(current());else chapter(topic);
}
function directory(){
  const n=saved.reduce((a,b)=>a+b,0);
  $('total').textContent=tr("{0} of 640 challenges complete", n);
  $('courseList').replaceChildren(...topics.map(([title],t)=>{
    const b=button(title,()=>{
      $('directory').close();
      manual=true;
      if(active)backToMap();
      center(next(t));
    });
    b.style.setProperty('--tone',colors[t]);
    b.prepend(make('b','',String(t+1).padStart(2,'0')));
    b.append(make('small','',done(t)+' / 10'));return b;
  }));
  $('directory').showModal();
}
$('dismiss').onclick=()=>$('directory').close();
$('menu').onclick=directory;
$('go').onclick=()=>openLevel(next(topic));
$('center').onclick=()=>{manual=true;center(current());};
$('trail').addEventListener('pointerdown',()=>manual=true);
$('trail').addEventListener('wheel',()=>manual=true);
$('trail').onscroll=()=>{
  if(active)return;
  const path=$('trail'),area=path.getBoundingClientRect(),y=area.top+area.height*.65;
  const t=Array.from(path.children).findIndex(n=>n.getBoundingClientRect().bottom>=y);
  if(t>=0&&15-t!==topic)chapter(15-t);
};
function openLevel(i,historyEntry=true){
  if(!bank||!unlocked(i))return;
  if(historyEntry && !active)history.pushState({lesson:true},'','#play');
  active=true;manual=true;level=i;topic=Math.floor(i/10);tone(topic);
  $('title').textContent=topics[topic][0];
  $('map').hidden=true;$('play').hidden=false;
  $('backLink').href='#path';$('backLink').setAttribute('aria-label',tr("Lesson path"));
  $('backLink').onclick=e=>{e.preventDefault();backToMap();};
  start(i*4+(saved[i]===4?0:saved[i]));
}
function backToMap(){
  if($('finish').open)$('finish').close();
  if($('directory').open)$('directory').close();
  active=false;
  $('play').hidden=true;$('map').hidden=false;
  $('title').textContent=tr("Learn");
  $('backLink').href='../';$('backLink').setAttribute('aria-label',tr("Home"));$('backLink').onclick=null;
  if(location.hash==='#play')history.replaceState(null,'',location.pathname);
  paintMap(false);
  center(saved[level]===4 && level<159?level+1:level);
  window.scrollTo(0,0);
}
window.addEventListener('popstate',()=>{if(active)backToMap();});
function start(index){
  id=index; exercise=bank[topic][id%40];info=analyze(topic,exercise);
  const n=level%10+1;
  showAll=n===9&&topic>2;branch=0;step=1;selection=-1;
  pencil=cells.map(()=>new Set());pencilDigit=0;
  boardValues=Array.from(exercise.g,Number);
  solution=null;
  // Singles start with a smaller search area before full-board practice.
  moves=(n>=9||topic<3&&n>=7)?practiceMoves(topic,exercise):null;
  found=new Set();
  hunt=n>=4&&n<=7&&id%4>=7-n
    ?recognition(topic,exercise,info.c):null;
  $('method').textContent=topics[topic][2];$('rule').open=false;
  reset();
  window.scrollTo(0,0);
}
function reset(){
  phase='ask';hint=0;wrong=null;result=null;selection=-1;sideMove=null;render();
}
function speak(title,text){
  $('panel').dataset.state=phase;
  $('mood').textContent=title;$('speech').textContent=text;
}
// A guided chain is a hypothesis, never an actual board entry.
function paths(){
  if(level%10<3||level%10>=7)return [];
  if(topic===15)return exercise.f;
  if(topic===14)return [exercise.p.map((i,j)=>[i,exercise.d[j+1]])];
  return [];
}
const tracing=()=>branch<paths().length;
const finalRound=()=>level%10===9;
function challenge(){
  const {d,x,a}=exercise;
  if(moves){
    const {i,v}=moves[0];
    const ask=selection<0||boardValues[selection]?tr("Select an empty cell."):
      finalRound()&&showAll?tr("Toggle notes at {0}.", pos(selection)):tr("Place a digit at {0}.", pos(selection));
    return {free:true,i,v,ask};
  }
  if(hunt)return {i:hunt.targets.find(i=>!found.has(i)),ask:tr("Tap the pattern · {0} of {1} cells", found.size, hunt.targets.length)};
  if(tracing()){
    const path=paths()[branch], [i,v]=path[step],[last,prev]=path[step-1];
    return {i,v,ask:tr("Which number follows at {0}?", pos(i)),intro:tr("{0}{1} sees {2}, so it cannot use {3}.", topic===14?tr("Test the case where {0} is not {1} so it must be {2}. ", pos(path[0][0]), d[0], path[0][1]):tr("Suppose {0} is {1}. ", pos(path[0][0]), path[0][1]), pos(i), pos(last), prev),
      help:tr("The notes at {0} are {1}. Remove {2}.", pos(i), info.c[i].join(tr(" and ")), prev),reason:tr("{0} = {1} leaves only {2} at {3} on this path.", pos(last), prev, v, pos(i))};
  }
  const v=a[0];
  if(level%10===7){
    const action=info.place?tr("Enter a digit"):tr("Remove a note");
    const ask=selection<0||boardValues[selection]?tr("Select an empty cell."):tr("{0} at {1}.", action, pos(selection));
    return {free:true,i:x,v,ask};
  }
  const at=selection<0?x:selection;
  const ask=boardValues[at]?tr("Select an empty cell."):tr("Place a digit at {0}.", pos(at));
  return {i:x,v,ask:info.place?ask:tr("Which note can you remove at {0}?", pos(x))};
}
// A tap can identify a pattern, but only a digit entry can solve a challenge.
function chooseCell(i){
  if(phase!=='ask')return;
  pencilDigit=0;
  sideMove=null;
  if(hunt&&!boardValues[i]){
    const matches=hunt.targets.includes(i);
    sound(matches?'correct':'incorrect');
    if(matches){
      found.add(i);
      if(found.size===hunt.targets.length){
        hunt=null;hint=0;selection=-1;
      }
    }else{
      phase='wrong';wrong=[i,null];
    }
    render();return;
  }
  selection=i;
  render();
  $('board').children[i].focus?.({preventScroll:true});
}
function inputCell(q){
  if(q.free)return selection;
  // A fixed note removal or a hypothetical chain step stays on its own cell.
  return info.place&&!tracing()&&selection>=0?selection:q.i;
}
function keepSideMove(i,v){
  boardValues[i]=v;
  pencil[i].clear();
  for(const j of cells)if(sees(i,j))pencil[j].delete(v);
  sideMove=i;selection=-1;
  sound('correct');
  render();
}
function respond(v){
  if(!active||phase!=='ask'||hunt)return;
  const q=challenge(),i=inputCell(q);
  if(i<0||boardValues[i])return;
  if(finalRound()&&showAll){
    const notes=pencil[i];
    pencilDigit=v;
    if(notes.has(v))notes.delete(v);else notes.add(v);
    sound('correct');render();return;
  }
  const valid=moves?moves.some(m=>m.i===i&&m.v===v):
    tracing()?v===q.v:info.answers.some(([j,ds])=>j===i&&ds.includes(v));
  sideMove=null;
  if(!valid&&!tracing()&&(moves||info.place)){
    solution??=solveLesson(exercise.g);
    if(solution?.[i]===v)return keepSideMove(i,v);
  }
  sound(valid?'correct':'incorrect');
  if(!valid){phase='wrong';wrong=[i,v];render();return;}
  result=[i,v];phase='solved';
  if(!tracing()){
    sound('solved');
    saved[level]=Math.max(saved[level],id%4+1);
    persist();sync();
  }
  render();
}
function advance(){
  if(tracing()){
    if(++step>=paths()[branch].length){branch++;step=1;}
    reset();return;
  }
  if(id%4!==3){start(id+1);return;}
  const last=level===159;
  $('doneCount').textContent=tr("{0} · {1}/10 levels", topics[topic][0], done(topic));
  $('completeTitle').textContent=saved.every(v=>v===4)?tr("Course complete!"):tr("Level {0} complete!", level%10+1);
  $('recap').textContent=topics[topic][2];
  const destination=last?current():level+1;
  const targetTopic=Math.floor(destination/10);
  const nextButton=$('nextLevel');
  nextButton.hidden=last&&saved.every(v=>v===4);
  nextButton.style.setProperty('--tone',colors[targetTopic]);
  nextButton.textContent=targetTopic!==topic?topics[targetTopic][0]+' →':tr("Next lesson →");
  nextButton.onclick=()=>{$('finish').close();openLevel(destination,false);};
  $('finish').showModal();
  celebrate();
}
$('return').onclick=backToMap;
$('finish').oncancel=e=>{e.preventDefault();backToMap();};
function explainMiss(q){
  const [i,v]=wrong;
  if(hunt)return hunt.area.includes(i)?tr("The notes at {0} are {1}. {2}", pos(i), info.c[i].join(', '), hunt.prompt):tr("Check the blue area. {0}", hunt.prompt);
  const conflict=cells.find(j=>sees(i,j)&&boardValues[j]===v);
  if(conflict!==undefined){
    return tr("{0} already contains {1}. That rules it out at {2}.", pos(conflict), v, pos(i));
  }
  if(tracing())return q.help;
  if(info.place)return i===q.i?info.hint:tr("That digit doesn’t fit at {0}. Try the yellow cell at {1}.", pos(i), pos(q.i));
  if(exercise.p.includes(i)&&topic!==6&&topic!==13)return tr("That note helps form the pattern. Look for its effect outside the highlighted cells.");
  return tr("This pattern does not rule out {0} at {1}. {2}", v, pos(i), info.hint);
}
// Gold notes explain the pattern. Leave the elimination for the player.
function teachingNote(i,v){
  const {p,d}=exercise;
  if(topic===15)return i===p[0]; // Both choices at the start of the fork.
  if(topic===11||topic===14)return (i===p[0]||i===p.at(-1))&&v===d[0];
  return d.includes(v);
}
function render(){
  const q=challenge(),{d,g}=exercise;
  const solved=phase==='solved',reveal=phase==='reveal',finished=solved||reveal;
  const lesson=level%10+1,early=lesson<=3,final=finalRound();
  const trace=tracing(),path=trace?paths()[branch]:null;
  const target=result?.[0]??q.i,answer=result?.[1]??q.v;
  const move=moves?.find(m=>m.i===target&&m.v===answer);
  const proof=move?.info||info;
  const placing=!!moves||info.place||trace;
  const assisted=!final&&(finished||hint>0||phase==='wrong');
  const guided=assisted||lesson<=5;
  const goal=hunt?(topic===11?exercise.p[1]:-1):(!q.free||assisted?target:-1);
  // Start Hidden Singles with the same blockers shown in the worked solution.
  // Leave the target empty and let later lessons ask players to find the digit.
  const showPattern=!final&&(topic!==2||early||assisted)&&(guided||(lesson===6&&id%4===0)||(lesson===8&&topic>=3)||found.size>0||trace);
  const mark=hunt?(reveal||hint>1?hunt.targets:[...found]):trace?path.slice(0,step).map(([i])=>i):showPattern?proof.pattern:[];
  const focus=proof.filter;
  const filter=focus.length&&!showAll&&(hunt?hint>0||reveal:guided);
  const automaticNotes=!final&&(showAll||assisted&&topic>1||topic>2&&lesson<9||topic===1&&hint);
  const area=hunt?hunt.area:lesson>=9&&!assisted?[]:
    topic===1&&q.free&&!assisted?units[row(exercise.x)]:proof.region;
  const reason=trace?q.reason:move&&!proof.place?proof.proof+' '+move.reason:proof.proof;
  const action=trace?tr("Test "):placing?tr("Place "):tr("Remove ");
  $('stage').textContent=tr("Level {0} · {1}", lesson, levels[lesson-1]);
  $('round').textContent=tr("Challenge {0}/4", id%4+1);
  $('progress').value=id%4+Number(solved&&!trace);
  if(sideMove!==null){
    const next=goal>=0?tr("Now find the digit for the yellow cell at {0}.", pos(goal)):
      tr("For this challenge, find a different move using {0}{1}", topics[topic][0], lesson<9?tr(" in the blue area."):'.');
    speak(tr("Nice find!"),tr("{0} is correct at {1}. {2}", boardValues[sideMove], pos(sideMove), next));
    $('panel').dataset.state='extra';
  }
  else if(phase==='wrong')speak(tr("Try again"),lesson>=9?tr("That move doesn’t follow from {0}. Check the pattern and try another move.", topics[topic][0]):explainMiss(q));
  else if(hunt){
    if(reveal)speak(tr("Find these cells"),hunt.targets.map(pos).join(', ')+'. '+info.hint);
    else if(hint)speak(tr("Look closer"),info.hint);
    else speak(tr("Spot the pattern"),hunt.prompt);
  }
  else if(finished)speak((solved?tr("✓ Correct · "):tr("Solution · "))+action+answer+(placing?tr(" at "):tr(" from "))+pos(target),reason);
  else if(hint)speak(hint===1?tr("Look closer"):tr("One more clue"),hint===1?q.help||info.hint:reason);
  else if(moves&&lesson<9)speak(topics[topic][1],tr("Find a {0} in the blue area. Select its cell and enter the digit.", topics[topic][0]));
  else if(moves)speak(final?tr("Your turn"):tr("Find a placement"),tr("Use {0} to find a cell and its digit.{1}", topics[topic][0], proof.place?'':tr(" Look for a single after eliminating notes.")));
  else if(trace)speak(tr("{0} · Step {1} of {2}", topic===14?tr("Trace the chain"):tr("Path {0} of 2", branch+1), step, path.length-1),q.intro);
  else if(early){
    if(topic===0)speak(info.focus,tr("Count the teal digits from 1 to 9. Which one is missing?"));
    else if(topic===1)speak(topics[topic][1],tr("The teal digits share a row, column or box with the yellow cell. Which digit is missing?"));
    else if(topic===2)speak(info.focus,tr("Each teal {0} rules out its row, column and box. Can you see why only the yellow cell works?", d[0]));
    else speak(info.focus,topics[topic][2]);
  }
  else if(q.free)speak(topics[topic][1],info.place?tr("Find the digit both paths force in the teal pattern."):tr("Use the teal pattern to rule out a pencil mark."));
  else if(topic===15)speak(tr("Bring the paths together"),info.focus);
  else if(topic===14)speak(tr("Now remove a note"),tr("Either the first end is {0}, or the last end must be {1}. Look for a cell that sees both ends.", d[0], d[0]));
  else if(topic===2)speak(tr("Which digit belongs here?"),tr("Which digit has only one possible spot in the blue area?"));
  else speak(info.focus,lesson<=5?topics[topic][2]:info.place?tr("Check the highlighted area."):tr("Use the pencil marks to find a note this pattern rules out."));
  $('task').textContent=finished?(reveal?tr("Try it yourself to finish this challenge."):trace?tr("This digit follows from your assumption."):placing?tr("You found the forced digit."):tr("You ruled out a note.")) : q.ask;
  $('rule').hidden=final;
  $('notes').hidden=final?phase!=='ask':topic===0;
  $('notes').textContent=final?(showAll?tr("Notes on"):tr("Notes off")):showAll?(lesson===9?tr("Hide notes"):tr("Focus view")):tr("All notes");
  $('notes').setAttribute('aria-pressed',String(showAll));
  $('legend').textContent=lesson>=9&&!assisted?(selection>=0?tr("Selected {0}", pos(selection)):''):
    hunt?tr("Blue = search area · Teal = found"):trace?tr("Purple = assumed · Gold = next"):topic<=2?tr("Blue = focus area{0}", goal>=0?tr(" · Yellow = target"):''):showPattern?tr("Teal = pattern{0}", goal>=0?tr(" · Yellow = target"):''):tr("Yellow = target");
  const givenDigits=trace?new Map(path.slice(0,step)):new Map();
  const cut=finished&&!placing&&!hunt;
  const activeDigit=phase==='ask'&&(boardValues[selection]||pencilDigit);
  const board=cells.map(i=>{
    const cell=button('',()=>chooseCell(i),'cell');
    const given=boardValues[i],selected=!hunt&&finished&&i===target;
    cell.disabled=phase!=='ask'||!!hunt&&found.has(i);
    if(area.includes(i))cell.classList.add('zone');
    // Keep the blue unit visible when every given in it is a clue.
    if(early&&topic<2&&+g[i]&&area.includes(i))cell.classList.add('clue');
    if(mark.includes(i))cell.classList.add('witness');
    if(i===goal)cell.classList.add('goal');
    if(given&&!+g[i])cell.classList.add('extra');
    if(givenDigits.has(i))cell.classList.add('hypothesis');
    if(phase==='ask'&&selection>=0&&i!==goal){
      if(sees(i,selection))cell.classList.add('peer');
      if(given&&given===boardValues[selection])cell.classList.add('same');
      if(i===selection)cell.classList.add('selected');
    }
    if(wrong?.[0]===i)cell.classList.add('miss');
    if(selected)cell.classList.add('hit');
    const digit=given||givenDigits.get(i)||(selected&&placing?answer:0);
    const visible=[];
    if(digit)cell.textContent=digit;
    else if(final||automaticNotes){
      const notes=final?pencil[i]:info.c[i].filter(v=>!cells.some(j=>boardValues[j]===v&&sees(i,j)));
      // Never mark just the answer by hiding a single candidate in one cell.
      const hideSingle=!final&&!finished&&placing&&notes.length===1;
      for(const v of hideSingle?[]:notes){
        if(!final){
          if(!showAll&&topic===2&&!area.includes(i))continue;
          if(filter&&!focus.includes(v)&&!selected&&(hunt||q.i!==i))continue;
        }
        // On the first boards distinguish the pattern from the note to remove.
        // For a wing or chain, emphasize the shared end digit or the starting fork.
        const hot=early&&topic>2
          ? mark.includes(i)&&teachingNote(i,v)
          : (!hunt||hint||reveal)&&guided&&(topic!==2||assisted)&&(focus.includes(v)||(mark.includes(i)&&d.includes(v)&&topic!==15));
        const removed=cut&&selected&&info.answers.some(([j,ds])=>j===i&&ds.includes(v));
        const note=make('span',removed?'cut':hot?'hot':'',v);
        if(v===activeDigit)note.classList.add('note-match');
        note.style.gridArea=(Math.ceil(v/3))+' / '+((v-1)%3+1);
        cell.append(note);visible.push(v);
      }
      if(visible.length)cell.classList.add('notes');
    }
    const label=digit?tr(" digit {0}", digit):visible.length?tr(" notes {0}", visible.join(', ')):tr(" empty");
    cell.setAttribute('aria-label',pos(i)+label+(given&&!+g[i]?tr(", correct extra move"):''));
    return cell;
  });
  $('board').replaceChildren(...board);
  $('arcs').replaceChildren();
  if(!hunt&&(assisted||early||trace)&&showPattern){
    const routes=trace?[path.slice(0,step+1).map(([i])=>i)]:proof.links;
    routes.forEach((path,k)=>{
      for(let j=1;j<path.length;j++){
        const a=path[j-1],b=path[j];
        const line=document.createElementNS('http://www.w3.org/2000/svg','line');
        const dx=col(b)-col(a),dy=row(b)-row(a),len=Math.hypot(dx,dy);
        for(const [name,value] of Object.entries({x1:col(a)*100+50+dx*38/len,y1:row(a)*100+50+dy*38/len,x2:col(b)*100+50-dx*38/len,y2:row(b)*100+50-dy*38/len}))
          line.setAttribute(name,value);
        if(k%2)line.setAttribute('stroke','#7252cb');
        if((topic===9||topic===10)&&j===2)line.setAttribute('stroke-dasharray','7 8');
        $('arcs').append(line);
      }
    });
  }
  $('pad').hidden=!!hunt||finished;
  const entry=inputCell(q);
  $('pad').replaceChildren(...digits.map(v=>{
    const b=button(v,()=>respond(v),wrong?.[1]===v?'bad':'');
    b.disabled=phase!=='ask'||entry<0||!!boardValues[entry];
    b.setAttribute('aria-label',(final&&showAll?tr("Toggle note "):action)+v);return b;
  }));
  const retry=button(tr("Retry"),reset,'retry');
  const revealButton=button(tr("Solution"),()=>{phase='reveal';wrong=null;sideMove=null;render();});
  const help=button(hint?tr("Another hint"):tr("Hint"),()=>{hint++;sideMove=null;render();});
  if(final&&!solved)$('actions').replaceChildren(...(phase==='wrong'?[retry]:[]));
  else if(phase==='wrong')$('actions').replaceChildren(revealButton,retry);
  else if(reveal)$('actions').replaceChildren(retry);
  else if(solved)$('actions').replaceChildren(button(trace?tr("Continue →"):id%4===3?tr("Finish level →"):tr("Next challenge →"),advance,'primary'));
  else $('actions').replaceChildren(...(hint<2?[help,revealButton]:[revealButton,button(tr("Try again"),reset)]));
}
$('notes').onclick=()=>{showAll=!showAll;render();};
document.addEventListener('keydown',e=>{
  if(!active||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
  if(e.key==='Escape'){backToMap();return;}
  if(phase==='ask'&&!hunt&&(challenge().free||info.place&&!tracing())&&e.key.startsWith('Arrow')){
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-9,ArrowDown:9}[e.key];
    if(delta){
      e.preventDefault();
      const origin=inputCell(challenge());
      const next=origin<0?0:origin+delta;
      if(next>=0&&next<81&&(Math.abs(delta)===9||origin<0||row(next)===row(origin)))chooseCell(next);
    }
    return;
  }
  if(phase==='ask'&&!hunt&&/^[1-9]$/.test(e.key))respond(+e.key);
});
for(const letter of columns)$('cols').append(make('span','',letter));
for(const number of digits)$('rows').append(make('span','',number));
// The lesson screen is a separate document without the lobby activity stream.
function reportLearning(){
  const token=localStorage.getItem('sudoku-login');
  if(!token || document.hidden || !navigator.onLine)return;
  fetch('/api/presence',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}).catch(()=>{});
}
if(profile){
  reportLearning();
  setInterval(reportLearning,20000);
  document.addEventListener('visibilitychange',reportLearning);
  window.addEventListener('online',reportLearning);
}
window.addEventListener('online',sync);
window.addEventListener('storage',e=>{
  if(!e.key||e.key==='duel-reduce')preferences();
  if(e.key==='sudoku-profile-code'&&localStorage.getItem('sudoku-profile-code')!==profile)location.reload();
  if(e.key===slot){readLocal();if(!active)paintMap(false);}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
async function load(){
  $('menu').disabled=true;
  try{
    const response=await fetch('./positions.json');
    if(!response.ok)throw Error(tr("Lesson data unavailable"));
    bank=await response.json();
    readLocal();paintMap();sync();
    $('menu').disabled=false;
    if(location.hash==='#play')history.replaceState(null,'',location.pathname);
  }catch{
    $('welcome').textContent=tr("Couldn’t open the lessons. Check your connection and try again.");
    $('go').disabled=false;$('go').textContent=tr("Retry");$('go').onclick=()=>location.reload();
  }
}
load();
