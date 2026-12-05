'use strict';
let lessonTimer;
function stopLesson() { clearTimeout(lessonTimer); }

function startLesson(container, finish) {
  const titles = ['Read the board', 'Place a digit', 'Use pencil notes'];
  const captions = [
    'Each row, column, and 3 × 3 box contains the digits 1–9 exactly once.',
    'Select the gap in the middle row. The missing digit is 9. Tap 9 to place it.',
    'Turn on Pencil to try possible digits in an empty tile. Tap a note again to remove it.'
  ];
  let step = 0;
  function render() {
    stopLesson();
    container.innerHTML = '<section class="lesson"><small></small><h3></h3><div class="lesson-grid" aria-hidden="true"></div><div class="lesson-input" aria-hidden="true"><span>Pencil</span><div></div></div><p></p><footer><button type="button">Previous</button><button type="button">Replay</button><button type="button">Next</button></footer></section>';
    const root = container.firstElementChild;
    root.querySelector('small').textContent = 'Lesson '+(step+1)+' of 3';
    const title = root.querySelector('h3');
    title.textContent = titles[step];
    title.tabIndex = -1;
    title.focus({preventScroll:true});
    root.querySelector('p').textContent = captions[step];
    const grid = root.querySelector('.lesson-grid');
    const input = root.querySelector('.lesson-input');
    const pencil = input.firstElementChild;
    input.hidden = step===0;
    pencil.hidden = step!==2;
    const digits = Array.from({length:9},(_,i)=>{
      const key=document.createElement('b');key.textContent=i+1;input.lastElementChild.append(key);return key;
    });
    const target = step===1 ? 40 : 41;
    const cells = Array.from({length:81},(_,i)=>{
      const row=Math.floor(i/9), col=i%9;
      const digit=(row*3+Math.floor(row/3)+col)%9+1;
      const cell=document.createElement('span');
      if(step===0 || (step===1 && row===4 && i!==target) || (i!==target && (row+col*2)%5===0)) cell.textContent=digit;
      grid.append(cell);return cell;
    });
    const [prev,replay,next]=root.querySelectorAll('footer button');
    prev.disabled=step===0;
    prev.onclick=()=>{step--;render();};
    replay.onclick=render;
    next.textContent=step===2?'Done':'Next';
    next.onclick=()=>{if(step===2)finish();else{step++;render();}};
    function draw(phase) {
      cells.forEach((cell,i)=>{
        const row=Math.floor(i/9),col=i%9;
        cell.classList.toggle('guide-row',step===0 && row===2);
        cell.classList.toggle('guide-col',step===0 && phase>=1 && col===6);
        cell.classList.toggle('guide-box',step===0 && phase>=2 && row>=6 && col<3);
        cell.classList.toggle('guide-peer',step!==0 && phase>=1 && (row===4 || col===target%9));
      });
      if(step!==0) {
        const cell=cells[target];cell.classList.toggle('guide-target',phase>=1);
        cell.classList.toggle('guide-note',step===2);
        cell.textContent=step===1?(phase>=2?'9':''):['','','','1','1 4','4'][phase];
        pencil.classList.toggle('guide-tap',step===2 && phase>=2);
        digits.forEach((key,i)=>key.classList.toggle('guide-tap',step===1?phase===2 && i===8:((phase===3 || phase===5)&&i===0)||(phase===4 && i===3)));
      }
    }
    const last=step===2?5:2;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){draw(last);return;}
    function play(phase){draw(phase);lessonTimer=setTimeout(()=>play((phase+1)%(last+1)),phase===last?2500:850);}
    play(0);
  }
  render();
}
