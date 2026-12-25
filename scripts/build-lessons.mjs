// Run with Node from the repo root. Every exercise starts with an independent grid.
import {placements} from '../docs/learn/course.mjs';
import {writeFileSync} from 'node:fs';
let seed=351725;
function random(n){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return Math.floor(seed*n/4294967296);
}
const range=n=>Array.from({length:n},(_,i)=>i);
const all=range(81), nine=range(9), digits=nine.map(i=>i+1);
const row=i=>Math.floor(i/9), col=i=>i%9, box=i=>3*Math.floor(i/27)+Math.floor(i%9/3);
const units=[row,col,box].flatMap(fn=>nine.map(k=>all.filter(i=>fn(i)===k)));
const houses=all.map(i=>[row(i),9+col(i),18+box(i)]);
const sees=all.map(i=>all.map(j=>i!==j && houses[i].some(h=>houses[j].includes(h))));
const peers=sees.map(a=>all.filter(i=>a[i]));
const unique=a=>[...new Set(a)];
function shuffle(a){
  for(let i=a.length-1;i>0;i--){const j=random(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
const bits=range(1024).map(n=>digits.filter(d=>n>>d&1));
function solve(g,fill=false){
  const used=range(27).fill(0);
  for(const i of all)if(g[i])for(const h of houses[i])used[h]|=1<<g[i];
  function walk(){
    let best=10,at,options;
    for(let i=0;i<81;i++)if(!g[i]){
      const [r,c,b]=houses[i],choices=bits[1022&~(used[r]|used[c]|used[b])];
      if(choices.length<best){best=choices.length;at=i;options=choices;if(best<=1)break;}
    }
    if(best===10)return 1;
    let count=0;
    for(const d of fill?shuffle([...options]):options){
      g[at]=d;
      for(const h of houses[at])used[h]|=1<<d;
      count+=walk();
      if(fill && count)return 1;
      g[at]=0;
      for(const h of houses[at])used[h]^=1<<d;
      if(count>=2)break;
    }
    return count;
  }
  return walk();
}
function choose(a,n,start=0){
  if(n===0)return [[]];
  const out=[];
  for(let i=start;i<=a.length-n;i++)for(const tail of choose(a,n-1,i+1))out.push([a[i],...tail]);
  return out;
}
const courses=range(16).map(()=>[]);
const count=40;
function search(g,only){
  const wanted=t=>only===undefined?courses[t].length<count:only===t;
  const c=all.map(i=>g[i]?[]:digits.filter(d=>!peers[i].some(j=>g[j]===d)));
  const empty=all.filter(i=>!g[i]), pairs=empty.filter(i=>c[i].length===2);
  const spots=units.map(unit=>[[],...digits.map(d=>unit.filter(i=>c[i].includes(d)))]);
  const has=(i,d)=>c[i].includes(d);
  const open=empty.filter(i=>c[i].length>1);
  const common=(a,b)=>peers[a].filter(i=>sees[b][i]);
  const pool=range(16).map(()=>[]);
  // p = witness cells, u = houses, d = relevant digits, x = focus cell,
  // a = valid answer digits there. f contains both forcing branches.
  function add(t,p,u,d,x,a,f){
    if(!wanted(t))return;
    if(t>=3 && t!==6 && t<15 && (c[x].length<=a.length || p.includes(x)))return;
    if(t>=8 && t<15 && p.some(i=>c[i].length<2))return;
    if(only===undefined && t>=8 && t<15){
      // Prefer eliminations that aren't already a direct box/line interaction.
      if(a.some(v=>range(27).some(h=>!units[h].includes(x) && spots[h][v].length &&
          spots[h][v].every(i=>sees[i][x]))))return;
    }
    pool[t].push({g:g.join(''),p,u,d,x,a,f});
  }
  for(const h of range(27)){
    const cells=units[h].filter(i=>!g[i]);
    if(cells.length===1)add(0,[],[h],c[cells[0]],cells[0],c[cells[0]]);
    for(const d of digits){
      const ps=spots[h][d];
      if(ps.length===1 && c[ps[0]].length>1)add(2,[],[h],[d],ps[0],[d]);
      if(ps.length!==2 || ps.some(i=>c[i].length<2))continue;
      for(const k of houses[ps[0]])if(k!==h && houses[ps[1]].includes(k)){
        for(const x of spots[k][d])add(h>=18?3:4,ps,[h,k],[d],x,[d]);
      }
      for(const e of digits)if(e>d && spots[h][e].join()===ps.join()){
        for(const x of ps){
          const extras=c[x].filter(v=>v!==d&&v!==e);
          if(extras.length)add(6,ps,[h],[d,e],x,extras);
        }
      }
    }
    for(const n of [2,3]){
      if(!wanted(n===2?5:7))continue;
      for(const ps of choose(cells.filter(i=>c[i].length>=2 && c[i].length<=n),n)){
        const ds=unique(ps.flatMap(i=>c[i])).sort();
        if(ds.length!==n || ds.some(d=>ps.filter(i=>has(i,d)).length<2))continue;
        for(const x of cells)if(!ps.includes(x)){
          const a=c[x].filter(d=>ds.includes(d));
          if(a.length && c[x].length>a.length)add(n===2?5:7,ps,[h],ds,x,a);
        }
      }
    }
  }
  for(const i of empty)if(c[i].length===1 && (only===1||houses[i].every(h=>units[h].filter(j=>!g[j]).length>=2)))
    add(1,[],houses[i],c[i],i,c[i]);
  for(const d of digits){
    for(const base of [0,9]){
      const cross=i=>base?row(i):9+col(i);
      for(const n of [2,3]){
        const lines=nine.map(k=>base+k).filter(h=>spots[h][d].length>=2 && spots[h][d].length<=n);
        for(const hs of choose(lines,n)){
          const ps=hs.flatMap(h=>spots[h][d]),cs=unique(ps.map(cross));
          if(cs.length===n && cs.every(k=>ps.filter(i=>cross(i)===k).length>=2)){
            for(const x of cs.flatMap(k=>spots[k][d]))add(n===2?8:12,ps,[...hs,...cs],[d],x,[d]);
          }else if(n===2 && cs.length===3){
            const roofs=ps.filter(i=>ps.filter(j=>cross(j)===cross(i)).length===1);
            if(sees[roofs[0]][roofs[1]])continue;
            const ordered=[roofs[0],...ps.filter(i=>!roofs.includes(i)),roofs[1]];
            for(const x of common(...roofs))if(has(x,d))add(9,ordered,hs,[d],x,[d]);
          }
        }
      }
    }
    for(const r of nine)for(const k of nine){
      const a=spots[r][d],b=spots[k+9][d];
      if(a.length!==2 || b.length!==2 || unique([...a,...b]).length!==4)continue;
      for(const i of a)for(const j of b)if(box(i)===box(j)){
        const l=a.find(v=>v!==i),m=b.find(v=>v!==j);
        if(unique([box(i),box(l),box(m)]).length!==3)continue;
        for(const x of common(l,m))if(has(x,d))add(10,[l,i,j,m],[r,k+9],[d],x,[d]);
      }
    }
  }
  if(wanted(13))for(const x of open)if(c[x].length>2){
    for(const i of units[row(x)])for(const j of units[col(x)+9]){
      const k=row(j)*9+col(i);
      if(i===x||j===x||unique([x,i,j,k].map(box)).length!==2)continue;
      if(c[i].length===2 && c[i].join()===c[j].join() && c[i].join()===c[k].join() && c[i].every(d=>has(x,d)))
        add(13,[i,k,j],[row(x),row(j),9+col(x),9+col(i)],c[i],x,c[i]);
    }
  }
  if(wanted(11) || wanted(14)){
    function extend(path,ds){
      const start=path[0],last=path.at(-1),d=ds.at(-1);
      if(d===ds[0]){
        if(path.length<3 || sees[start][last] || (path.length===3 && ds[1]===ds[2]))return;
        for(const x of common(start,last))if(has(x,d))
          add(path.length===3?11:14,path,[],ds,x,[d]);
        return;
      }
      if(path.length>=7)return;
      for(const j of pairs)if(sees[last][j] && has(j,d) && !path.includes(j)){
        const v=c[j].find(e=>e!==d);
        if(path.length>=2 && path.slice(0,-1).some(i=>sees[i][j]))continue;
        extend([...path,j],[...ds,v]);
      }
    }
    for(const i of pairs)for(const d of c[i])extend([i],[d,c[i].find(e=>e!==d)]);
  }
  // From a true digit, eliminate it in a peer. If the peer is bivalue,
  // its other digit must be true. Follow two exhaustive starts to convergence.
  if(wanted(15))for(const i of pairs){
    const paths=c[i].map(d=>{
      const paths=[[[i,d]]];
      for(const path of paths){
        if(path.length>=6)continue;
        const [last,v]=path.at(-1);
        for(const j of pairs)if(sees[last][j] && has(j,v) && !path.some(([k])=>k===j)){
          const e=c[j].find(t=>t!==v);
          if(!paths.some(q=>q.at(-1)[0]===j && q.at(-1)[1]===e))paths.push([...path,[j,e]]);
        }
      }
      return paths;
    });
    for(const a of paths[0])for(const b of paths[1]){
      const [x,d]=a.at(-1);
      if(a.length<3 || b.length<3 || b.at(-1)[0]!==x || b.at(-1)[1]!==d)continue;
      const p=unique([...a,...b].map(([k])=>k));
      if(p.length!==a.length+b.length-2 || houses[x].some(h=>spots[h][d].length===1))continue;
      add(15,p,[],c[i],x,[d],[a,b]);
    }
  }
  if(only!==undefined)return pool[only];
  const eligible=pool.map((a,i)=>i).filter(i=>pool[i].length);
  // Favor the sparse patterns while collecting exactly one exercise per board.
  shuffle(eligible);
  eligible.sort((a,b)=>courses[a].length-courses[b].length);
  const t=eligible[0];
  if(t!==undefined){
    const group=pool[t],k=courses[t].length;
    const varied=group.filter(o=>o.u.length && Math.floor(o.u[0]/9)===k%([0,2,5,6,7].includes(t)?3:2));
    const picks=varied.length?varied:group;
    courses[t].push(picks[random(picks.length)]);
  }
}
function puzzle(){
  const g=all.map(()=>0);
  solve(g,true);
  const gaps=38+random(19);
  let removed=0;
  for(const i of shuffle([...all])){
    const old=g[i];g[i]=0;
    if(solve(g)!==1)g[i]=old;
    else if(++removed===gaps)break;
  }
  return g;
}
for(let n=0;courses.some(a=>a.length<count);n++){
  if(n%500===0)console.log(n,courses.map(c=>c.length).join(' '));
  if(n>20000)throw Error('Insufficient exercises');
  search(puzzle());
}
for(const course of courses)course.sort((a,b)=>a.p.length-b.p.length || a.g.split('0').length-b.g.split('0').length);
// Players choose the cell first in a named area, then board-wide. Keep a proof for each
// placement reachable with the technique, including alternative patterns.
function practice(t,g,preferred,regional=false){
  const found=new Set(),proofs=[];
  const patterns=search(g,t);
  if(preferred)patterns.unshift(preferred);
  for(const o of patterns){
    if(regional&&o.u[0]!==preferred.u[0])continue;
    const moves=placements(t,o);
    if(!moves.some(([i])=>!found.has(i)))continue;
    for(const [i] of moves)found.add(i);
    proofs.push(o);
  }
  if(!proofs.length)return null;
  const [first,...rest]=proofs;
  return {...first,alternatives:rest.map(({g,...pattern})=>pattern)};
}
const used=new Set(courses.flat().map(o=>o.g));
for(const [t,course] of courses.entries()){
  for(let n=t<3?24:32;n<count;n++){
    const old=course[n];
    let choice=practice(t,Array.from(old.g,Number),old,n<32);
    for(let tries=0;!choice;tries++){
      if(tries>=20000)throw Error('Missing practice board for '+t);
      const grid=puzzle();
      if(!used.has(grid.join('')))choice=practice(t,grid);
    }
    used.add(choice.g);
    course[n]=choice;
  }
}
writeFileSync('docs/learn/positions.json','[\n'+courses.map(course=>'[\n'+course.map(o=>JSON.stringify(o)).join(',\n')+'\n]').join(',\n')+'\n]\n');
