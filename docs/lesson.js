'use strict';
let lessonTimer;
function stopLesson() { clearTimeout(lessonTimer); }

function startLesson(container, finish) {
  const titles = ['Read the board', 'Place a digit', 'Use pencil notes'];
  const captions = [
    'The numbers already on the board are your clues. Follow the gold row across, the pink column down, and the green 3 × 3 box. Each of these groups needs every digit from 1 to 9 exactly once. To work out what belongs in an empty tile, check all three groups that touch it.',
    'Look across the middle row. You can find every digit from 1 to 8, even though they appear out of order. That leaves 9 for the only empty tile. Check its column and box for another 9, then select the tile and tap 9 on the number pad.',
    'When several digits still seem possible, select the tile and turn Pencil on. Tap digits to leave small notes while you solve nearby tiles. As new clues rule out a digit, tap it again to remove its note. When only one possibility remains, turn Pencil off and enter your answer.'
  ];
  let step = 0;
  function render() {
    stopLesson();
    container.innerHTML = '<section class="lesson"><small></small><h3></h3><div class="lesson-grid" aria-hidden="true"></div><div class="lesson-input" aria-hidden="true"><span class="lesson-pencil">Pencil <small>Off</small></span><div></div></div><p></p><footer><button type="button">Previous</button><button type="button">Replay</button><button type="button">Next</button></footer></section>';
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
    pencil.prepend(document.querySelector('#pencil svg').cloneNode(true));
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
    const bands = ['row','column','box'].map(kind=>{
      const band=document.createElement('i');
      band.className='lesson-band band-'+kind;
      grid.append(band);
      return band;
    });
    grid.style.setProperty('--guide-row',step===0?2:4);
    grid.style.setProperty('--guide-column',step===0?6:target%9);
    const [prev,replay,next]=root.querySelectorAll('footer button');
    prev.disabled=step===0;
    prev.onclick=()=>{step--;render();};
    replay.onclick=render;
    next.textContent=step===2?'Done':'Next';
    next.onclick=()=>{if(step===2)finish();else{step++;render();}};
    function draw(phase) {
      bands[0].classList.toggle('revealed',step===0 ? phase>=0 : phase>=1);
      bands[1].classList.toggle('revealed',phase>=1);
      bands[2].classList.toggle('revealed',step===0 && phase>=2);
      if(step!==0) {
        const cell=cells[target];cell.classList.toggle('guide-target',phase>=1);
        cell.classList.toggle('guide-note',step===2);
        cell.textContent=step===1?(phase>=2?'9':''):['','','','1','1 4','4'][phase];
        pencil.querySelector('small').textContent=phase>=2?'On':'Off';
        pencil.classList.toggle('guide-tap',step===2 && phase>=2);
        digits.forEach((key,i)=>key.classList.toggle('guide-tap',step===1?phase===2 && i===8:((phase===3 || phase===5)&&i===0)||(phase===4 && i===3)));
      }
    }
    const last=step===2?5:2;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){draw(last);return;}
    function play(phase) {
      draw(phase);
      if (phase===last) {
        lessonTimer=setTimeout(()=>{
          bands.forEach(band=>band.classList.remove('revealed'));
          lessonTimer=setTimeout(()=>play(0),320);
        },2500);
      } else {
        lessonTimer=setTimeout(()=>play(phase+1),step===0?320:900);
      }
    }
    lessonTimer=setTimeout(()=>play(0),80);
  }
  render();
}
