// Offline only. Branching is used to prove uniqueness, never to estimate difficulty.
const cells = Array.from({length:81}, (_,i)=>i);
const rows = cells.map(i=>Math.floor(i/9));
const cols = cells.map(i=>9+i%9);
const boxes = cells.map(i=>18+3*Math.floor(i/27)+Math.floor(i%9/3));
const digits = Array.from({length:512},(_,mask)=>[1,2,3,4,5,6,7,8,9].filter(n=>mask & (1<<(n-1))));

function shuffle(list,random) {
  for(let i=list.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}

// With a random source, fill one complete board. Otherwise count up to two solutions.
function search(board,random) {
  const used = new Uint16Array(27);
  for(const i of cells) if(board[i]) {
    const bit=1<<(board[i]-1);
    if((used[rows[i]]|used[cols[i]]|used[boxes[i]]) & bit) return 0;
    used[rows[i]]|=bit; used[cols[i]]|=bit; used[boxes[i]]|=bit;
  }
  function visit() {
    let at=-1, min=10, options;
    for(let i=0;i<81;i++) if(!board[i]) {
      const choices=digits[511 ^ (used[rows[i]]|used[cols[i]]|used[boxes[i]])];
      if(choices.length<min) {
        min=choices.length;
        at=i;
        options=choices;
        if(min<=1) break;
      }
    }
    if(at<0) return 1;
    let count=0;
    for(const n of random?shuffle([...options],random):options) {
      const bit=1<<(n-1);
      board[at]=n;
      used[rows[at]]|=bit; used[cols[at]]|=bit; used[boxes[at]]|=bit;
      count+=visit();
      if(random && count) return 1;
      board[at]=0;
      used[rows[at]]^=bit; used[cols[at]]^=bit; used[boxes[at]]^=bit;
      if(count>=2) return 2;
    }
    return count;
  }
  return visit();
}

export function solutionCount(clues) {
  return search(Array.from(clues,Number));
}

export function* candidates(seed,minimum=23) {
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(;;) {
    const board=Array(81).fill(0);
    search(board,random);
    const solution=board.join('');
    const removed=[];
    for(const i of shuffle([...cells],random)) {
      const value=board[i];
      board[i]=0;
      if(search(board)!==1) board[i]=value;
      else removed.push(i);
      if(81-removed.length===minimum)break;
    }
    yield {solution,removed};
  }
}
