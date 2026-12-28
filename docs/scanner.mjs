import {weights} from './digit-weights.mjs';

// Compare ink with its local background so a shadow across the page is harmless.
function threshold(gray,w,h){
  const pitch=w+1, sum=new Uint32Array(pitch*(h+1)), ink=new Uint8Array(w*h);
  const radius=Math.max(6,Math.round(Math.min(w,h)/60));
  for(let y=0;y<h;y++){
    let row=0;
    for(let x=0;x<w;x++){
      row+=gray[y*w+x];
      sum[(y+1)*pitch+x+1]=sum[y*pitch+x+1]+row;
    }
  }
  for(let y=0;y<h;y++){
    const t=Math.max(0,y-radius),b=Math.min(h,y+radius+1);
    for(let x=0;x<w;x++){
      const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1);
      const total=sum[b*pitch+r]-sum[b*pitch+l]-sum[t*pitch+r]+sum[t*pitch+l];
      ink[y*w+x]=(gray[y*w+x]+5)*(b-t)*(r-l)<total*.89;
    }
  }
  return ink;
}

// Flood fill in a single reusable queue. The largest connected ink shapes
// include the grid, but may also include a page border or printed artwork.
function components(ink,w,h,visit){
  const mask=ink.slice(), queue=new Int32Array(mask.length);
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    let n=1;
    queue[0]=i;mask[i]=0;
    for(let j=0;j<n;j++){
      const k=queue[j], x=k%w;
      for(let row=k-w;row<=k+w;row+=w){
        for(let q=row-(x>0);q<=row+(x<w-1);q++){
          if(mask[q]){mask[q]=0;queue[n++]=q;}
        }
      }
    }
    visit(queue,n);
  }
}

// Map a unit square to the four corners (clockwise from top left).
function projection([[x,y],[a,b],[c,d],[e,f]]){
  const det=(a-c)*(f-d)-(e-c)*(b-d);
  if(!det)return null;
  const g=((x-a+c-e)*(f-d)-(y-b+d-f)*(e-c))/det;
  const k=((a-c)*(y-b+d-f)-(b-d)*(x-a+c-e))/det;
  return (u,v)=>{
    const z=1+g*u+k*v;
    return [(x+((1+g)*a-x)*u+((1+k)*e-x)*v)/z,(y+((1+g)*b-y)*u+((1+k)*f-y)*v)/z];
  };
}

function gridScore(project,ink,w){
  let lines=0;
  for(let axis=0;axis<2;axis++){
    for(let i=0;i<=9;i++){
      let hits=0;
      for(let t=0;t<45;t++){
        const along=(t+.5)/45;
        for(let offset=-6;offset<=6;offset++){
          const across=i/9+offset/500;
          const [x,y]=axis?project(along,across):project(across,along);
          if(ink[Math.round(y)*w+Math.round(x)]){hits++;break;}
        }
      }
      if(hits>=28)lines++;
    }
  }
  return lines;
}
function findGrid(ink,w,h){
  const candidates=[], minSide=Math.max(140,Math.min(w,h)*.24);
  components(ink,w,h,(q,n)=>{
    if(n<minSide*5)return;
    const points=[null,null,null,null],best=[-Infinity,-Infinity,-Infinity,-Infinity];
    for(let j=0;j<n;j++){
      const x=q[j]%w,y=Math.floor(q[j]/w);
      for(let i=0;i<4;i++){
        const score=(i===1||i===2?x:-x)+(i>=2?y:-y);
        if(score>best[i]){points[i]=[x,y];best[i]=score;}
      }
    }
    const sides=points.map(([x,y],i)=>Math.hypot(x-points[(i+1)%4][0],y-points[(i+1)%4][1]));
    if(Math.min(...sides)<minSide||Math.max(...sides)>Math.min(...sides)*1.8)return;
    candidates.push({points,size:sides.reduce((a,b)=>a+b)});
  });
  for(const {points} of candidates.sort((a,b)=>b.size-a.size).slice(0,10)){
    const map=projection(points);
    if(map&&gridScore(map,ink,w)>=16)return points;
  }
  return null;
}

function readCell(pixels,side){
  let largest=0,box;
  // Join hairline breaks caused by resampling. Use the original ink for
  // measurement so thin strokes do not get heavier during recognition.
  const joined=pixels.slice();
  for(let i=side+1;i<pixels.length-side-1;i++){
    if(!pixels[i]||i%side===0||i%side===side-1)continue;
    joined[i+1]=joined[i-1]=joined[i+side]=joined[i-side]=1;
  }
  components(joined,side,side,(q,n)=>{
    if(n<26||n<=largest)return;
    let l=side,r=0,t=side,b=0,area=0;
    for(let i=0;i<n;i++){
      if(!pixels[q[i]])continue;
      area++;
      const x=q[i]%side,y=Math.floor(q[i]/side);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }
    // Discard line fragments along the edges of a cell.
    if(area<26||area<=largest||b-t<13||r-l<2||Math.abs(l+r-side)>side*.48||Math.abs(t+b-side)>side*.48)return;
    largest=area;box={l,r,t,b};
  });
  if(!box)return {digit:0,uncertain:false};
  const {l,r,t,b}=box, features=new Float32Array(192);
  // Normalise the glyph to 12 x 16 ink densities independent of print size.
  const scaleX=12/(r-l+1),scaleY=16/(b-t+1);
  for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
    if(!pixels[y*side+x])continue;
    const u=(x-l)*scaleX,v=(y-t)*scaleY;
    for(let j=Math.floor(v);j<Math.min(16,v+scaleY);j++){
      for(let i=Math.floor(u);i<Math.min(12,u+scaleX);i++){
        features[j*12+i]+=(Math.min(i+1,u+scaleX)-Math.max(i,u))*
          (Math.min(j+1,v+scaleY)-Math.max(j,v));
      }
    }
  }
  const scores=weights.map((row,i)=>{
    let score=row[192];
    for(let j=0;j<192;j++)score+=row[j]*features[j];
    return {digit:i+1,score};
  }).sort((a,b)=>b.score-a.score);
  return {digit:scores[0].digit,uncertain:scores[0].score<0||scores[0].score-scores[1].score<750};
}

export function scanGrid(gray,w,h,corners=null){
  const ink=threshold(gray,w,h);
  corners??=findGrid(ink,w,h);
  if(!corners)return null;
  const map=projection(corners);
  if(!map)return null;
  const side=54,size=9*side,photo=new Uint8Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const [u,v]=map((x+.5)/size,(y+.5)/size);
    photo[y*size+x]=gray[Math.round(v)*w+Math.round(u)]??255;
  }
  const binary=threshold(photo,size,size), clues=[], uncertain=[];
  const pad=5, width=side-pad*2;
  for(let i=0;i<81;i++){
    const cell=new Uint8Array(width*width);
    for(let y=0;y<width;y++){
      const start=(Math.floor(i/9)*side+pad+y)*size+(i%9)*side+pad;
      cell.set(binary.subarray(start,start+width),width*y);
    }
    const result=readCell(cell,width);
    clues.push(result.digit);
    if(result.uncertain)uncertain.push(i);
  }
  return {clues,uncertain,photo,size,corners};
}

// Only start play with a unique solution. Stop early on ambiguous or very
// sparse scans so a bad photo cannot hang the review screen.
export function checkPuzzle(clues){
  if(clues.length!==81||!clues.every(v=>Number.isInteger(v)&&v>=0&&v<=9))return {error:'invalid'};
  const board=clues.slice(), used=new Uint16Array(27), conflicts=new Set();
  const units=board.map((_,i)=>[Math.floor(i/9),9+i%9,18+3*Math.floor(i/27)+Math.floor(i%9/3)]);
  const empty=[];
  for(let i=0;i<81;i++){
    if(!board[i]){empty.push(i);continue;}
    const bit=1<<board[i];
    for(const u of units[i]){
      if(used[u]&bit){
        conflicts.add(i);
        for(let j=0;j<i;j++)if(board[j]===board[i]&&units[j].includes(u))conflicts.add(j);
      }
      used[u]|=bit;
    }
  }
  if(conflicts.size)return {error:'duplicate',conflicts};
  if(empty.length===0)return {error:'full'};
  if(empty.length>64)return {error:'multiple'};
  let nodes=0,count=0,solution;
  const limit=150000;
  function search(){
    if(++nodes>limit||count>=2)return;
    let pos=-1,mask=0,best=10;
    for(const i of empty){
      if(board[i])continue;
      const [a,b,c]=units[i], available=1022&~(used[a]|used[b]|used[c]);
      if(!available)return;
      let n=0;
      for(let m=available;m;m&=m-1)n++;
      if(n<best){best=n;mask=available;pos=i;}
    }
    if(pos<0){solution=board.slice();count++;return;}
    while(mask&&count<2&&nodes<=limit){
      const bit=mask&-mask;
      mask^=bit; board[pos]=31-Math.clz32(bit);
      for(const u of units[pos])used[u]|=bit;
      search();
      for(const u of units[pos])used[u]^=bit;
      board[pos]=0;
    }
  }
  search();
  if(nodes>limit)return {error:'limit'};
  return count===1?{solution}:{error:count?'multiple':'invalid'};
}
