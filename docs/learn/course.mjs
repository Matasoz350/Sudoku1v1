export const tr = globalThis.duelI18n?.t ?? ((key, ...args) =>
  key.replace(/\{(\d+)\}/g, (_, i) => args[i]));

// The order and digit sequence of the witness cells matter for chains.
export const topics=[
  [tr("Full House"),tr("Find the last digit"),tr("Every row, column and 3×3 box needs 1 through 9 exactly once. When one space is empty, count up and find the missing number.")],
  [tr("Naked Single"),tr("Combine three clues"),tr("Look at one cell. Cross out numbers already in its row, column or box. If just one digit survives, it goes here.")],
  [tr("Hidden Single"),tr("Find the only spot"),tr("Pick one digit. In a row, column or box, rule out every space that already sees that digit. One spot remains, even if it has several notes.")],
  [tr("Pointing Pair"),tr("Look out of a box"),tr("When the only two spots for a digit in a box line up, one must hold it. Remove that digit from the rest of the line outside the box.")],
  [tr("Box/Line Reduction"),tr("Look into a box"),tr("If all the spots for a digit on a line lie inside one box, the line must supply that box’s digit. Remove it elsewhere in the box.")],
  [tr("Naked Pair"),tr("Reserve two cells"),tr("Two cells in one group have exactly the same two notes. They must use both digits between them, leaving neither digit for the other cells.")],
  [tr("Hidden Pair"),tr("Reserve two digits"),tr("If two digits can only go in the same two cells of a group, those cells are reserved. Remove every other note inside the pair.")],
  [tr("Naked Triple"),tr("Count the possibilities"),tr("Three cells in one group share only three possible digits in total. Each cell need not have every digit. Remove those digits from the rest of the group.")],
  [tr("X-Wing"),tr("Connect four corners"),tr("Find two rows with just two spots each for a digit, in the same columns. Those rows must use both columns. Remove the digit elsewhere in the columns. You can also start with columns.")],
  [tr("Skyscraper"),tr("Compare two roofs"),tr("Two parallel lines each have just two spots for a digit. Their aligned ends cannot both be true. At least one of the two other ends, the roofs, must be true.")],
  [tr("2-String Kite"),tr("Join a row and a column"),tr("A row and a column each have just two spots for a digit. One end from each shares a box. Both inner ends cannot be true, so at least one outer end must be true.")],
  [tr("XY-Wing"),tr("Follow a pivot"),tr("A pivot with notes X and Y sees wings X/Z and Y/Z. Either pivot choice forces Z into one wing. Any other cell seeing both wings loses Z.")],
  [tr("Swordfish"),tr("Cover three lines"),tr("In three rows, all spots for one digit fit in just three columns. Each row needs one, so all three columns are taken. Remove that digit elsewhere in them. Rows and columns can swap roles.")],
  [tr("Unique Rectangle"),tr("Avoid a second solution"),tr("Type 1 works only on a puzzle with one solution. Four corners cover exactly two boxes. If all four used the same two digits, swapping them would give another solution. The corner with extra notes must use an extra.")],
  [tr("XY-Chain"),tr("Link two-note cells"),tr("Follow cells with two notes each. Assume the first end lacks the shared end digit. Each neighbor loses the previous digit and must take its other one. The last end then has the shared digit.")],
  [tr("Forcing Chain"),tr("Test both possibilities"),tr("Start with a two-note cell. Follow each possibility separately. If both paths force the same number in the same square, that number must be right.")]
];
export const levels=[tr("First look"),tr("Follow the clues"),tr("Find the pattern"),tr("Enter a digit"),tr("Read the notes"),tr("Link the clues"),tr("Fewer highlights"),tr("Choose a cell"),tr("Independent practice"),tr("Final challenge")];
// One accent per technique, in path order. Keep neighboring hues far apart.
export const colors=[
  '#22edbf','#ff921a','#489fff','#ff6abe',
  '#53e45a','#c38aff','#ff6747','#34d7ff',
  '#b6ef37','#ee57f8','#c9a374','#8080ff',
  '#40c47a','#ff446e','#e0e0e0','#ffea32'
];
export const cells=Array.from({length:81},(_,i)=>i);
export const digits=[1,2,3,4,5,6,7,8,9];
export const row=i=>Math.floor(i/9), col=i=>i%9, box=i=>3*Math.floor(i/27)+Math.floor(i%9/3);
export const units=[row,col,box].flatMap(fn=>digits.map(d=>cells.filter(i=>fn(i)===d-1)));
export const sees=(i,j)=>i!==j && (row(i)===row(j)||col(i)===col(j)||box(i)===box(j));
export const columns='abcdefghi';
export const pos=i=>columns[col(i)]+(row(i)+1);
const name=h=>h<9?tr("row {0}", h+1):h<18?tr("column {0}", columns[h-9]):tr("box {0}", h-17);
const list=arr=>arr.join(', ');
const places=arr=>list(arr.map(pos));
const groups=arr=>list(arr.map(name));
const pathText=path=>path.map(([i,d])=>pos(i)+' = '+d).join(' → ');
export function analyze(t,o){
  const {p,u,d,x,a,g,f}=o, [l,m,n,r]=p, z=d[0], unit=name(u[0]??0), target=pos(x);
  const c=cells.map(i=>g[i]!=='0'?[]:digits.filter(v=>!cells.some(j=>sees(i,j)&&Number(g[j])===v)));
  const has=(i,v)=>c[i].includes(v);
  const inGroup=i=>units[u[0]].includes(i);
  const common=(i,j,k)=>sees(i,k)&&sees(j,k);
  let region=u.flatMap(h=>units[h]), pattern=p, filter=[], links=[], hint,proof,focus;
  let answers=[[x,a]];
  const take=(valid,ds)=>cells.filter(i=>valid(i)&&c[i].some(v=>ds.includes(v))).map(i=>[i,c[i].filter(v=>ds.includes(v))]);
  const pair=places(p);
  switch(t){
    case 0:
      focus=tr("Complete {0}.", unit);
      hint=tr("Scan {0} from 1 to 9. You have {1}.", unit, list(units[u[0]].map(i=>+g[i]).filter(Boolean).sort()));
      proof=tr("The eight other cells in {0} already contain every digit except {1}.", unit, z);
      break;
    case 1:
      focus=tr("Which digit fits {0}?", target);
      hint=tr("Check {0}. Together they block {1}.", groups(u), list(digits.filter(v=>v!==z)));
      proof=tr("All eight other digits appear in its row, column or box. Only {0} fits all three.", z);
      break;
    case 2:{
      filter=[z];
      focus=tr("Where does {0} go in {1}?", z, unit);
      pattern=cells.filter(i=>+g[i]===z && units[u[0]].some(j=>!+g[j]&&sees(i,j)));
      hint=tr("Each highlighted {0} blocks the empty spaces it sees. Check the remaining notes in {1}.", z, unit);
      proof=tr("{0} is the only empty cell in {1} that can hold {2}. Its other notes cannot give this digit another home.", target, unit, z);
      break;
    }
    case 3: case 4:
      focus=tr("Track {0} from {1} into {2}.", z, unit, name(u[1]));
      filter=[z];links=[p];
      answers=take(i=>units[u[1]].includes(i)&&!inGroup(i),d);
      hint=tr("In {0}, {1} can only be at {2}. Both cells are in {3}.", unit, z, pair, name(u[1]));
      proof=tr("One of {0} must be {1}. That takes the {2} in {3}, so every other {4} note there goes.", pair, z, z, name(u[1]), z);
      break;
    case 5: case 7:
      focus=tr("Find {0} cells sharing just {1} digits in {2}.", p.length, p.length, unit);
      answers=take(i=>inGroup(i)&&!p.includes(i),d);
      hint=tr("Combine the notes at {0}. Together they use only {1}.", pair, list(d));
      proof=tr("The {0} cells at {1} need all of {2}. Those digits cannot go elsewhere in {3}.", p.length, pair, list(d), unit);
      break;
    case 6:
      focus=tr("Find where {0} can go in {1}.", d.join(tr(" and ")), unit);
      answers=take(i=>p.includes(i),digits.filter(v=>!d.includes(v)));
      hint=tr("Only {0} can take {1}. Look inside those cells.", pair, d.join(tr(" or ")));
      proof=tr("Both digits must fit at {0}. Keep {1} in those cells and cross out the extras.", pair, list(d));
      break;
    case 8: case 12:{
      const k=u.length/2,base=u.slice(0,k),cover=u.slice(k);
      filter=[z]; region=base.flatMap(h=>units[h]);
      focus=tr("Follow {0} in {1}.", z, groups(base));
      links=base.map(h=>p.filter(i=>units[h].includes(i)));
      answers=take(i=>!p.includes(i)&&cover.some(h=>units[h].includes(i)),d);
      hint=tr("All {0} notes in those {1} lines fit into {2}.", z, k, groups(cover));
      proof=tr("Each of the lines in {0} needs its own {1}. No two can share a crossing line. This uses all of {2} and clears their other {3} notes.", groups(base), z, groups(cover), z);
      break;
    }
    case 9: case 10:
      focus=tr("Trace the {0} notes in {1}.", z, groups(u));
      filter=[z];links=[p];
      answers=take(i=>!p.includes(i)&&common(l,r,i),d);
      hint=tr("{0} and {1} share {2}. They cannot both be {3}.", pos(m), pos(n), tr(t===9?'a line':'a box'), z);
      proof=tr("Each line needs {0}. At least one outer end ({1} or {2}) must be {3}. Remove {4} from cells seeing both ends.", z, pos(l), pos(r), z, z);
      break;
    case 11: case 14:{
      const last=p.at(-1);
      focus=t===11?tr("Find two wings around {0}.", pos(m)):tr("Follow the two-note path from {0} to {1}.", pos(l), pos(last));
      links=[p];
      answers=take(i=>!p.includes(i)&&common(l,last,i),[z]);
      hint=t===11?tr("The pivot has {0}. Compare the other notes at {1} and {2}.", list(c[m]), pos(l), pos(n)):
        tr("Start by assuming {0} is {1}. Each next cell loses the digit you just used.", pos(l), d[1]);
      proof=t===11?tr("If {0} is {1}, {2} is {3}. If it is {4}, {5} is {6}. A cell seeing both wings loses {7}.", pos(m), d[1], pos(l), z, d[2], pos(n), z, z):
        tr("Either {0} is {1}, or {2}. Both ends see the target, so it loses {3}.", pos(l), z, pathText(p.map((i,j)=>[i,d[j+1]])), z);
      break;
    }
    case 13:
      focus=tr("Find the fourth corner across two boxes.");
      hint=tr("Three corners at {0} have just {1}. Check the extra notes at {2}.", pair, list(d), target);
      proof=tr("Using {0} at {1} would let us swap those digits in all four corners. This puzzle has one solution, so remove both.", d.join(tr(" or ")), target);
      answers=[[x,d]];
      break;
    case 15:
      focus=tr("Start at {0}. What do both paths force at {1}?", pos(l), target);
      hint=tr("Try {0} first, then {1}. A two-note neighbor cannot repeat the last digit.", z, d[1]);
      links=f.map(path=>path.map(([i])=>i));
      proof=tr("{0}. Both paths end with {1} = {2}.", f.map(pathText).join(tr(". Or ")), target, a[0]);
      break;
  }
  return {c,pattern,region,filter,links,hint,proof,focus,answers,place:t<3||t===15};
}

// A recognition exercise precedes the deduction. Limit the search to
// exactly the named group(s), including every cell that satisfies the clue.
export function recognition(t,o,c){
  const {p,u,d}=o;
  if(t<3||t>13)return null;
  let targets=p,area=units[u[0]],prompt;
  const group=name(u[0]),z=d[0];
  if(t===3||t===4)prompt=tr("In {0}, find both places where {1} could go.", group, z);
  if(t===5||t===7)prompt=tr("In {0}, find the {1} cells whose notes use only {2}.", group, p.length, list(d));
  if(t===6)prompt=tr("In {0}, find both cells that have notes for {1}.", group, d.join(tr(" and ")));
  if([8,9,10,12].includes(t)){
    const base=u.slice(0,t===12?3:2);
    area=base.flatMap(h=>units[h]);
    prompt=tr("Find every {0} note in {1}.", z, groups(base));
  }
  if(t===11){
    const pivot=p[1];
    area=cells.filter(i=>sees(i,pivot));
    targets=[p[0],p[2]];
    if(area.filter(i=>c[i].length===2&&c[i].includes(z)&&c[i].some(v=>c[pivot].includes(v))).length!==2)return null;
    prompt=tr("Find two wings seeing {0}. Each has just {1} and one pivot note ({2}).", pos(pivot), z, list(c[pivot]));
  }
  if(t===13){
    area=u.flatMap(h=>units[h]);
    prompt=tr("Where the blue rows and columns cross, find three corners with only {0}.", d.join(tr(" and ")));
  }
  return {targets,area,prompt};
}

// A final challenge asks for a real placement, even for elimination techniques.
// Count only singles created by the deduction, never unrelated existing singles.
export function placements(t,o,info=analyze(t,o)){
  if(info.place)return [[o.x,o.a[0],info.proof]];
  const after=info.c.slice(),moves=new Map();
  for(const [i,removed] of info.answers){
    after[i]=after[i].filter(v=>!removed.includes(v));
    if(after[i].length===1) moves.set(i,[i,after[i][0],tr("Removing {0} leaves only {1} at {2}.", list(removed), after[i][0], pos(i))]);
  }
  for(const [i,removed] of info.answers)for(const v of removed){
    units.forEach((unit,h)=>{
      if(!unit.includes(i))return;
      const left=unit.filter(j=>after[j].includes(v));
      if(left.length===1&&!moves.has(left[0])){
        const j=left[0];
        moves.set(j,[j,v,tr("Now {0} is the only spot for {1} in {2}.", pos(j), v, name(h))]);
      }
    });
  }
  return [...moves.values()];
}

// Each alternative is a separate proof on this same board.
export function practiceMoves(t,o){
  const seen=new Set();
  return [o,...(o.alternatives||[])].flatMap(pattern=>{
    const puzzle={...pattern,g:o.g},info=analyze(t,puzzle);
    return placements(t,puzzle,info).filter(([i])=>{
      if(seen.has(i))return false;
      seen.add(i);
      return true;
    }).map(([i,v,reason])=>({i,v,reason,info}));
  });
}

// Course grids have one solution. A legal candidate can still be wrong, so
// check extra placements against the completed grid, not just nearby clues.
export function solveLesson(grid){
  const values=Array.from(grid,Number);
  const used=units.map(unit=>unit.reduce((mask,i)=>mask|(1<<values[i]),0));
  function fill(){
    let best=-1,options;
    for(const i of cells){
      if(values[i])continue;
      const taken=used[row(i)]|used[9+col(i)]|used[18+box(i)];
      const choices=digits.filter(d=>!(taken&(1<<d)));
      if(!choices.length)return false;
      if(best<0||choices.length<options.length){
        best=i;options=choices;
        if(choices.length===1)break;
      }
    }
    if(best<0)return true;
    const groups=[row(best),9+col(best),18+box(best)];
    for(const d of options){
      values[best]=d;
      for(const h of groups)used[h]|=1<<d;
      if(fill())return true;
      for(const h of groups)used[h]&=~(1<<d);
    }
    values[best]=0;
    return false;
  }
  return fill()?values:null;
}
