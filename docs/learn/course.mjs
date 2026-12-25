// The order and digit sequence of the witness cells matter for chains.
export const topics=[
  ['Full House','Find the last digit','Every row, column and 3×3 box needs 1 through 9 exactly once. When one space is empty, count up and find the missing number.'],
  ['Naked Single','Combine three clues','Look at one cell. Cross out numbers already in its row, column or box. If just one digit survives, it goes here.'],
  ['Hidden Single','Find the only spot','Pick one digit. In a row, column or box, rule out every space that already sees that digit. One spot remains, even if it has several notes.'],
  ['Pointing Pair','Look out of a box','When the only two spots for a digit in a box line up, one must hold it. Remove that digit from the rest of the line outside the box.'],
  ['Box/Line Reduction','Look into a box','If all the spots for a digit on a line lie inside one box, the line must supply that box’s digit. Remove it elsewhere in the box.'],
  ['Naked Pair','Reserve two cells','Two cells in one group have exactly the same two notes. They must use both digits between them, leaving neither digit for the other cells.'],
  ['Hidden Pair','Reserve two digits','If two digits can only go in the same two cells of a group, those cells are reserved. Remove every other note inside the pair.'],
  ['Naked Triple','Count the possibilities','Three cells in one group share only three possible digits in total. Each cell need not have every digit. Remove those digits from the rest of the group.'],
  ['X-Wing','Connect four corners','Find two rows with just two spots each for a digit, in the same columns. Those rows must use both columns. Remove the digit elsewhere in the columns. You can also start with columns.'],
  ['Skyscraper','Compare two roofs','Two parallel lines each have just two spots for a digit. Their aligned ends cannot both be true. At least one of the two other ends, the roofs, must be true.'],
  ['2-String Kite','Join a row and a column','A row and a column each have just two spots for a digit. One end from each shares a box. Both inner ends cannot be true, so at least one outer end must be true.'],
  ['XY-Wing','Follow a pivot','A pivot with notes X and Y sees wings X/Z and Y/Z. Either pivot choice forces Z into one wing. Any other cell seeing both wings loses Z.'],
  ['Swordfish','Cover three lines','In three rows, all spots for one digit fit in just three columns. Each row needs one, so all three columns are taken. Remove that digit elsewhere in them. Rows and columns can swap roles.'],
  ['Unique Rectangle','Avoid a second solution','Type 1 works only on a puzzle with one solution. Four corners cover exactly two boxes. If all four used the same two digits, swapping them would give another solution. The corner with extra notes must use an extra.'],
  ['XY-Chain','Link two-note cells','Follow cells with two notes each. Assume the first end lacks the shared end digit. Each neighbor loses the previous digit and must take its other one. The last end then has the shared digit.'],
  ['Forcing Chain','Test both possibilities','Start with a two-note cell. Follow each possibility separately. If both paths force the same number in the same square, that number must be right.']
];
export const levels=['First look','Follow the clues','Find the pattern','Enter a digit','Read the notes','Link the clues','Fewer highlights','Choose a cell','Independent practice','Final challenge'];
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
const name=h=>h<9?'row '+(h+1):h<18?'column '+columns[h-9]:'box '+(h-17);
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
      focus='Complete '+unit+'.';
      hint='Scan '+unit+' from 1 to 9. You have '+list(units[u[0]].map(i=>+g[i]).filter(Boolean).sort())+'.';
      proof='The eight other cells in '+unit+' already contain every digit except '+z+'.';
      break;
    case 1:
      focus='Which digit fits '+target+'?';
      hint='Check '+groups(u)+'. Together they block '+list(digits.filter(v=>v!==z))+'.';
      proof='All eight other digits appear in its row, column or box. Only '+z+' fits all three.';
      break;
    case 2:{
      filter=[z];
      focus='Where does '+z+' go in '+unit+'?';
      pattern=cells.filter(i=>+g[i]===z && units[u[0]].some(j=>!+g[j]&&sees(i,j)));
      hint='Each highlighted '+z+' blocks the empty spaces it sees. Check the remaining notes in '+unit+'.';
      proof=target+' is the only empty cell in '+unit+' that can hold '+z+'. Its other notes cannot give this digit another home.';
      break;
    }
    case 3: case 4:
      focus='Track '+z+' from '+unit+' into '+name(u[1])+'.';
      filter=[z];links=[p];
      answers=take(i=>units[u[1]].includes(i)&&!inGroup(i),d);
      hint='In '+unit+', '+z+' can only be at '+pair+'. Both cells are in '+name(u[1])+'.';
      proof='One of '+pair+' must be '+z+'. That takes the '+z+' in '+name(u[1])+', so every other '+z+' note there goes.';
      break;
    case 5: case 7:
      focus='Find '+p.length+' cells sharing just '+p.length+' digits in '+unit+'.';
      answers=take(i=>inGroup(i)&&!p.includes(i),d);
      hint='Combine the notes at '+pair+'. Together they use only '+list(d)+'.';
      proof='The '+p.length+' cells at '+pair+' need all of '+list(d)+'. Those digits cannot go elsewhere in '+unit+'.';
      break;
    case 6:
      focus='Find where '+d.join(' and ')+' can go in '+unit+'.';
      answers=take(i=>p.includes(i),digits.filter(v=>!d.includes(v)));
      hint='Only '+pair+' can take '+d.join(' or ')+'. Look inside those cells.';
      proof='Both digits must fit at '+pair+'. Keep '+list(d)+' in those cells and cross out the extras.';
      break;
    case 8: case 12:{
      const k=u.length/2,base=u.slice(0,k),cover=u.slice(k);
      filter=[z]; region=base.flatMap(h=>units[h]);
      focus='Follow '+z+' in '+groups(base)+'.';
      links=base.map(h=>p.filter(i=>units[h].includes(i)));
      answers=take(i=>!p.includes(i)&&cover.some(h=>units[h].includes(i)),d);
      hint='All '+z+' notes in those '+k+' lines fit into '+groups(cover)+'.';
      proof='Each of the lines in '+groups(base)+' needs its own '+z+'. No two can share a crossing line. This uses all of '+groups(cover)+' and clears their other '+z+' notes.';
      break;
    }
    case 9: case 10:
      focus='Trace the '+z+' notes in '+groups(u)+'.';
      filter=[z];links=[p];
      answers=take(i=>!p.includes(i)&&common(l,r,i),d);
      hint=pos(m)+' and '+pos(n)+' share '+(t===9?'a line':'a box')+'. They cannot both be '+z+'.';
      proof='Each line needs '+z+'. At least one outer end ('+pos(l)+' or '+pos(r)+') must be '+z+'. Remove '+z+' from cells seeing both ends.';
      break;
    case 11: case 14:{
      const last=p.at(-1);
      focus=t===11?'Find two wings around '+pos(m)+'.':'Follow the two-note path from '+pos(l)+' to '+pos(last)+'.';
      links=[p];
      answers=take(i=>!p.includes(i)&&common(l,last,i),[z]);
      hint=t===11?'The pivot has '+list(c[m])+'. Compare the other notes at '+pos(l)+' and '+pos(n)+'.':
        'Start by assuming '+pos(l)+' is '+d[1]+'. Each next cell loses the digit you just used.';
      proof=t===11?'If '+pos(m)+' is '+d[1]+', '+pos(l)+' is '+z+'. If it is '+d[2]+', '+pos(n)+' is '+z+'. A cell seeing both wings loses '+z+'.':
        'Either '+pos(l)+' is '+z+', or '+pathText(p.map((i,j)=>[i,d[j+1]]))+'. Both ends see the target, so it loses '+z+'.';
      break;
    }
    case 13:
      focus='Find the fourth corner across two boxes.';
      hint='Three corners at '+pair+' have just '+list(d)+'. Check the extra notes at '+target+'.';
      proof='Using '+d.join(' or ')+' at '+target+' would let us swap those digits in all four corners. This puzzle has one solution, so remove both.';
      answers=[[x,d]];
      break;
    case 15:
      focus='Start at '+pos(l)+'. What do both paths force at '+target+'?';
      hint='Try '+z+' first, then '+d[1]+'. A two-note neighbor cannot repeat the last digit.';
      links=f.map(path=>path.map(([i])=>i));
      proof=f.map(pathText).join('. Or ')+'. Both paths end with '+target+' = '+a[0]+'.';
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
  if(t===3||t===4)prompt='In '+group+', find both places where '+z+' could go.';
  if(t===5||t===7)prompt='In '+group+', find the '+p.length+' cells whose notes use only '+list(d)+'.';
  if(t===6)prompt='In '+group+', find both cells that have notes for '+d.join(' and ')+'.';
  if([8,9,10,12].includes(t)){
    const base=u.slice(0,t===12?3:2);
    area=base.flatMap(h=>units[h]);
    prompt='Find every '+z+' note in '+groups(base)+'.';
  }
  if(t===11){
    const pivot=p[1];
    area=cells.filter(i=>sees(i,pivot));
    targets=[p[0],p[2]];
    if(area.filter(i=>c[i].length===2&&c[i].includes(z)&&c[i].some(v=>c[pivot].includes(v))).length!==2)return null;
    prompt='Find two wings seeing '+pos(pivot)+'. Each has just '+z+' and one pivot note ('+list(c[pivot])+').';
  }
  if(t===13){
    area=u.flatMap(h=>units[h]);
    prompt='Where the blue rows and columns cross, find three corners with only '+d.join(' and ')+'.';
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
    if(after[i].length===1) moves.set(i,[i,after[i][0],'Removing '+list(removed)+' leaves only '+after[i][0]+' at '+pos(i)+'.']);
  }
  for(const [i,removed] of info.answers)for(const v of removed){
    units.forEach((unit,h)=>{
      if(!unit.includes(i))return;
      const left=unit.filter(j=>after[j].includes(v));
      if(left.length===1&&!moves.has(left[0])){
        const j=left[0];
        moves.set(j,[j,v,'Now '+pos(j)+' is the only spot for '+v+' in '+name(h)+'.']);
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
