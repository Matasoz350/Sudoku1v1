'use strict';
let lessonTimer;
function stopLesson() { clearTimeout(lessonTimer); }

function startLesson(container, finish) {
  const titles = [tr("Read the board"), tr("Place a digit"), tr("Use pencil notes")];
  const captions = [
    'Some tiles are already filled in. Use them as clues to fill the empty tiles. Every <strong class="term-row">row</strong>, <strong class="term-column">column</strong>, and 3 × 3 <strong class="term-block">block</strong> must contain all nine digits, from 1 to 9, with no repeats.',
    'Look at the middle <strong class="term-row">row</strong>. It already has 1 through 8, so the empty tile must be 9. Tap the empty tile, then tap 9 on the number pad.',
    "If you’re unsure which digit belongs in a tile, tap the tile and turn Pencil on. Tap a digit to add a small note. Tap it again to erase the note. When you know the answer, turn Pencil off and enter the digit."
  ];
  let step = 0;
  function render() {
    stopLesson();
    container.innerHTML = '<section class="lesson"><small></small><h3></h3><div class="lesson-grid" aria-hidden="true"></div><div class="lesson-input" aria-hidden="true"><span class="lesson-pencil">'+tr('Pencil')+' <small>'+tr('Off')+'</small></span><div></div></div><p></p><footer><button type="button">'+tr('Previous')+'</button><button type="button">'+tr('Replay')+'</button><button type="button">Next</button></footer></section>';
    const root = container.firstElementChild;
    root.querySelector('small').textContent = tr("Lesson {0} of 3", step+1);
    const title = root.querySelector('h3');
    title.textContent = titles[step];
    title.tabIndex = -1;
    title.focus({preventScroll:true});
    root.querySelector('p').innerHTML = tr(captions[step]);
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
    next.textContent=step===2?tr("Done"):tr("Next");
    next.onclick=()=>{if(step===2)finish();else{step++;render();}};
    function draw(phase) {
      bands[0].classList.toggle('revealed',step===0 ? phase>=0 : phase>=1);
      bands[1].classList.toggle('revealed',phase>=1);
      bands[2].classList.toggle('revealed',step===0 && phase>=2);
      if(step!==0) {
        const cell=cells[target];cell.classList.toggle('guide-target',phase>=1);
        cell.classList.toggle('guide-note',step===2);
        cell.textContent=step===1?(phase>=2?'9':''):['','','','1','1 4','4'][phase];
        pencil.querySelector('small').textContent=phase>=2?tr("On"):tr("Off");
        pencil.classList.toggle('guide-tap',step===2 && phase>=2);
        digits.forEach((key,i)=>key.classList.toggle('guide-tap',step===1?phase===2 && i===8:((phase===3 || phase===5)&&i===0)||(phase===4 && i===3)));
      }
    }
    const last=step===2?5:2;
    if(reduced()){draw(last);return;}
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
