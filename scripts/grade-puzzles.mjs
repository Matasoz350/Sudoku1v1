// Grade by logic only. Apply every available deduction of the simplest kind in a
// single pass so the result cannot depend on the order of cells or digit labels.
const range=n=>Array.from({length:n},(_,i)=>i);
const cells=range(81), nine=range(9), bits=nine.map(i=>1<<i);
const rows=nine.map(r=>nine.map(c=>9*r+c));
const cols=nine.map(c=>nine.map(r=>9*r+c));
const boxes=nine.map(b=>nine.map(i=>27*Math.floor(b/3)+3*(b%3)+9*Math.floor(i/3)+i%3));
const units=[...rows,...cols,...boxes];
const peers=cells.map(i=>[...new Set(units.filter(u=>u.includes(i)).flat())].filter(j=>j!==i));
const size=range(512).map(m=>bits.filter(b=>m&b).length);
const shared=cells.map(i=>cells.map(j=>peers[i].filter(k=>peers[j].includes(k))));
const intersections=units.flatMap(u=>units.filter(v=>u!==v && v.filter(i=>u.includes(i)).length===3)
  .map(v=>[u.filter(i=>!v.includes(i)),v.filter(i=>!u.includes(i))]));
const union=(m,u)=>u.reduce((mask,i)=>mask|m[i],0);
const singles=m=>m.reduce((n,x)=>n+(size[x]===1),0);

// Eliminate already placed digits, then look for digits with just one location.
function propagate(m,next) {
  for(const u of units) {
    let used=0;
    for(const i of u) if(size[m[i]]===1) {
      if(used&m[i]) return false;
      used|=m[i];
    }
    for(const i of u) if(size[m[i]]!==1) {
      next[i]&=~used;
      if(!next[i]) return false;
    }
  }
  return true;
}
function hidden(m,next) {
  for(const u of units) {
    let once=0, repeated=0;
    for(const i of u) { repeated|=once&m[i]; once|=m[i]; }
    if(once!==511)return false;
    for(const i of u) {
      const only=m[i]&~repeated;
      if(only) next[i]&=only;
    }
  }
  return true;
}

function locked(m,next) {
  // All positions in the first unit fall in its intersection with the second.
  for(const [outside,other] of intersections) {
    const keep=union(m,outside);
    if(keep!==511) for(const i of other) next[i]&=keep;
  }
}
function subsets(m,next) {
  for(const u of units) {
    const free=u.filter(i=>size[m[i]]>1);
    // Enumerating complements also covers hidden subsets.
    for(let subset=1;subset<(1<<free.length)-1;subset++) {
      const n=size[subset];
      if(n<2 || n>=free.length-1)continue;
      let digits=0;
      for(let j=0;j<free.length;j++) if(subset>>j&1)digits|=m[free[j]];
      if(size[digits]!==n)continue;
      for(const i of free) if(m[i]&~digits) next[i]&=~digits;
    }
  }
}
function wings(m,next) {
  for(const bit of bits) {
    // Two strong links with mutually exclusive ends (skyscraper, kite, X-Wing).
    const links=[];
    for(const u of units) {
      const positions=u.filter(i=>m[i]&bit);
      if(positions.length===2)links.push(positions,[positions[1],positions[0]]);
    }
    for(const [a,b] of links) for(const [c,d] of links) {
      if(a===d || a===c || b===d || !peers[b].includes(c))continue;
      for(const i of shared[a][d])next[i]&=~bit;
    }
    // X-Wing and Swordfish in both orientations.
    for(const lines of [rows,cols]){
      const positions=lines.map(u=>u.reduce((p,i,j)=>m[i]&bit?p|bits[j]:p,0));
      const usable=nine.filter(j=>[2,3].includes(size[positions[j]]));
      for(let mask=1;mask<1<<usable.length;mask++) {
        const n=size[mask];
        if(n!==2 && n!==3)continue;
        const chosen=usable.filter((_,k)=>mask>>k&1);
        const targets=union(positions,chosen);
        if(size[targets]!==n)continue;
        for(const j of nine) if(!chosen.includes(j)) {
          for(const k of nine) if(targets&bits[k]) next[lines[j][k]]&=~bit;
        }
      }
    }
  }
  for(const p of cells) if(size[m[p]]===2) {
    const ends=peers[p].filter(i=>size[m[i]]===2 && size[m[p]&m[i]]===1);
    for(const a of ends) for(const b of ends) {
      const common=m[a]&m[b];
      if(a>=b || !common || common&m[p])continue;
      for(const i of shared[a][b])next[i]&=~common;
    }
  }
}

// Advance both possibilities of a two-note cell in parallel. Keep only
// eliminations proved on both paths, or discard a contradictory path.
function branch(m,i,bit,limit) {
  let prev=m.slice();
  prev[i]=bit;
  for(let n=0;n<limit;n++) {
    const next=prev.slice();
    if(!propagate(prev,next) || !hidden(prev,next))return null;
    if(next.every((x,j)=>x===prev[j]))break;
    prev=next;
  }
  return prev;
}
function forcing(m,next,depth) {
  for(const i of cells) if(size[m[i]]===2) {
    const bit=m[i]&-m[i];
    const a=branch(m,i,bit,depth), b=branch(m,i,m[i]^bit,depth);
    for(const j of cells)next[j]&=(a?.[j]??0)|(b?.[j]??0);
  }
}

export function grade(clues, maxDepth=24) {
  let m=Array.from(clues,d=>+d?1<<(+d-1):511);
  const given=singles(m);
  const profile={given,naked:0,hidden:0,locks:0,sets:0,wings:0,chains:0,depth:0,stall:0,chainStart:0};
  while(singles(m)<81) {
    const next=m.slice();
    if(!propagate(m,next))throw Error('Inconsistent candidates');
    if(singles(next)>singles(m)) {
      profile.naked++;
      m=next;
      continue;
    }
    m=next.slice();
    if(!hidden(m,next))throw Error('Missing digit');
    if(singles(next)>singles(m)) {
      profile.hidden++;
      m=next;
      continue;
    }
    if(!profile.stall) profile.stall=81-singles(m);
    const changed=()=>next.some((x,i)=>m[i]!==x);
    for(const [name,apply] of [['locks',locked],['sets',subsets],['wings',wings]]) {
      apply(m,next);
      if(changed()) {profile[name]++;break;}
    }
    if(!changed()){
      if(!profile.chainStart)profile.chainStart=81-singles(m);
      for(const depth of [2,4,6,8,12,16,24]) {
        if(depth>maxDepth)break;
        forcing(m,next,depth);
        if(changed()) {
          profile.chains++;
          profile.depth=Math.max(profile.depth,depth);
          break;
        }
      }
    }
    if(!changed())return {...profile,remaining:81-singles(m)};
    m=next;
  }
  if(units.some(u=>union(m,u)!==511))throw Error('Invalid solution');
  return {...profile,remaining:0};
}

// Gaps are intentional. Discard borderline puzzles instead of rounding up or down.
// A pass can identify several moves at once. "stall" counts blanks when singles
// first run out, and "chainStart" counts blanks when even wings no longer help.
export const givens={Easy:46,Medium:36,Hard:30,Expert:28,Master:26,Extreme:24};
export function fits(level, profile) {
  const {given,naked,hidden,locks,sets,wings,chains,depth,stall,chainStart,remaining}=profile;
  if(remaining || given!==givens[level])return false;
  const passes=naked+hidden;
  switch(level) {
    case 'Easy':
      return !stall && !hidden && naked===4;
    case 'Medium':
      return !stall && hidden>=1 && hidden<=2 && passes>=11 && passes<=14;
    case 'Hard':
      return !sets && !wings && !chains && locks===1 && hidden>=2 && hidden<=5 &&
        passes>=12 && passes<=19 && stall>=24 && stall<=36;
    case 'Expert':
      return !wings && !chains && sets===1 && locks>=1 && locks<=2 && hidden>=2 && hidden<=6 &&
        passes>=14 && passes<=22 && stall>=34 && stall<=46;
    case 'Master':
      return !chains && wings===2 && sets+locks>=1 && sets+locks<=4 &&
        passes>=16 && passes<=24 && stall>=35 && stall<=52;
    case 'Extreme':
      return chains>=4 && chains<=6 && depth>=6 && depth<=8 && stall>=44 && chainStart>=38 &&
        passes>=12 && passes<=21 && locks+sets+wings>=3 && locks+sets+wings<=8;
    default: return false;
  }
}
