import {scanGrid,checkPuzzle} from './scanner.mjs';

function item(tag,text='',cls=''){
  const el=document.createElement(tag);
  el.textContent=text;el.className=cls;
  return el;
}
function stop(stream){
  stream?.getTracks().forEach(track=>track.stop());
}
function canvas(w,h){
  const el=item('canvas');el.width=w;el.height=h;return el;
}

// Keep the full frame. The square in the preview is a framing aid, not a crop.
function readFrame(source){
  const width=source.videoWidth||source.naturalWidth,height=source.videoHeight||source.naturalHeight;
  const scale=Math.min(1,1440/Math.max(width,height));
  const w=Math.round(width*scale),h=Math.round(height*scale);
  if(!w||!h)throw Error('Empty image');
  const original=canvas(w,h),ctx=original.getContext('2d');
  ctx.drawImage(source,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=(77*rgba[i*4]+150*rgba[i*4+1]+29*rgba[i*4+2])>>8;
  return {original,gray,w,h};
}

export function openScanner({dialog,body,title,tr,startScan,hasSave}){
  let stream,revision=0;
  const root=item('div','','scanner');
  body.replaceChildren(root);
  function button(label,fn,cls=''){
    const el=item('button',tr(label),cls);
    el.type='button';el.onclick=fn;return el;
  }
  function row(...children){
    const el=item('div','','scan-row');el.append(...children);return el;
  }
  function reset(label){
    stop(stream);stream=null;revision++;
    root.onkeydown=null;title.textContent=tr(label);root.replaceChildren();dialog.scrollTop=0;
    return revision;
  }
  function dispose(){
    revision++;stop(stream);stream=null;root.remove();
    window.removeEventListener('pagehide',leave);
    document.removeEventListener('visibilitychange',background);
  }
  function leave(){stop(stream);stream=null;dialog.close();}
  function background(){
    if(document.hidden&&stream)fallback();
  }
  document.addEventListener('visibilitychange',background);
  dialog.addEventListener('close',dispose,{once:true});
  window.addEventListener('pagehide',leave);
  const active=id=>id===revision&&dialog.open&&root.isConnected;

  function pick(useCamera){
    // Opening the OS photo picker may background Safari. Release live video
    // first so the visibility handler does not remove a pending file input.
    const wasLive=!!stream;
    if(wasLive){stop(stream);stream=null;}
    const input=item('input');
    input.type='file';input.accept='image/*';input.hidden=true;
    if(useCamera)input.setAttribute('capture','environment');
    input.onchange=async()=>{
      const file=input.files[0];input.remove();
      if(!file||!dialog.open)return;
      const id=reset('Scan puzzle');
      root.append(item('p',tr('Reading puzzle…')));
      const url=URL.createObjectURL(file);
      try{
        const photo=new Image();photo.src=url;
        await photo.decode();
        if(active(id))analyse(readFrame(photo));
      }catch{if(active(id))fallback(true);}
      finally{URL.revokeObjectURL(url);}
    };
    input.oncancel=()=>{
      input.remove();
      if(wasLive&&dialog.open&&root.isConnected)camera();
    };
    root.append(input);input.click();
  }
  function fallback(unreadable=false){
    reset('Scan puzzle');
    root.append(item('p',tr(unreadable?'Could not read the photo. Try a clear, upright picture.':
      'Camera unavailable. Take a photo with your phone or choose an image.')),
      row(button('Take photo',()=>pick(true),'scan-main'),button('Choose photo',()=>pick(false))));
  }
  async function camera(){
    const id=reset('Scan puzzle');
    if(!navigator.mediaDevices?.getUserMedia)return fallback();
    const preview=item('div','','scan-view'),video=item('video');
    video.muted=true;video.playsInline=true;video.autoplay=true;
    preview.append(video);
    const capture=button('Take photo',()=>{
      if(!video.videoWidth)return;
      try{analyse(readFrame(video));}catch{fallback(true);}
    },'scan-main');
    capture.disabled=true;
    root.append(item('p',tr('Fit one upright 9×9 puzzle inside the frame.')),preview,
      row(capture,button('Choose photo',()=>pick(false))),item('small',tr('Photos stay on this device.')));
    try{
      const feed=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}},audio:false});
      if(!active(id)){stop(feed);return;}
      if(document.hidden){stop(feed);fallback();return;}
      stream=feed;video.srcObject=feed;
      await video.play();
      if(active(id))capture.disabled=false;
    }catch{if(active(id))fallback();}
  }

  function analyse(frame,corners){
    const id=reset('Scan puzzle');
    root.append(item('p',tr('Reading puzzle…')));
    requestAnimationFrame(()=>{
      if(!active(id))return;
      try{
        const result=scanGrid(frame.gray,frame.w,frame.h,corners);
        if(!result||!result.clues.some(Boolean))adjust(frame);
        else review(frame,result);
      }catch{fallback(true);}
    });
  }

  // A second route for pages with multiple grids or a broken outer border.
  function adjust(frame,previous){
    reset('Select grid');
    const points=[],photo=canvas(frame.w,frame.h),ctx=photo.getContext('2d');
    photo.className='scan-corners';
    const undo=button('Undo',()=>{points.pop();draw();});
    function draw(){
      ctx.drawImage(frame.original,0,0);
      undo.disabled=!points.length;
      const radius=Math.max(frame.w,frame.h)/65;
      ctx.fillStyle='#ffcb39';ctx.strokeStyle='#143932';ctx.lineWidth=radius*.25;
      for(const [x,y] of points){
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
      }
    }
    photo.onclick=e=>{
      const rect=photo.getBoundingClientRect();
      points.push([(e.clientX-rect.left)*frame.w/rect.width,(e.clientY-rect.top)*frame.h/rect.height]);
      draw();
      if(points.length===4)analyse(frame,points);
    };
    root.append(item('p',tr('Tap the four outer corners, starting at the top left and going clockwise.')),photo,
      row(undo,button('New photo',camera),...(previous?[button('Back',()=>review(frame,previous))]:[])));
    draw();
  }

  function review(frame,result){
    reset('Check puzzle');
    const {clues,photo,size,uncertain}=result;
    const image=canvas(size,size),ctx=image.getContext('2d'),rgba=ctx.createImageData(size,size);
    for(let i=0;i<photo.length;i++){
      rgba.data[4*i]=rgba.data[4*i+1]=rgba.data[4*i+2]=photo[i];
      rgba.data[4*i+3]=255;
    }
    ctx.putImageData(rgba,0,0);
    image.hidden=true;
    const grid=item('div','','scan-grid'),pad=item('div','','scan-pad');
    const note=item('p'),digits=button('Digits',()=>toggle(false)),source=button('Photo',()=>toggle(true));
    note.setAttribute('role','status');
    let selected=-1,checked;
    const cells=clues.map((_,i)=>{
      const cell=button('',()=>{selected=i;paint();});
      grid.append(cell);return cell;
    });
    function edit(value){
      if(selected<0||grid.hidden)return;
      clues[selected]=value;
      const index=uncertain.indexOf(selected);
      if(index!==-1)uncertain.splice(index,1);
      validate();
    }
    for(let n=1;n<=9;n++)pad.append(button(String(n),()=>edit(n)));
    const erase=button('⌫',()=>edit(0));
    erase.setAttribute('aria-label',tr('Erase'));pad.append(erase);
    root.onkeydown=e=>{
      if(!root.contains(grid)||selected<0||grid.hidden)return;
      if(/^[1-9]$/.test(e.key))edit(Number(e.key));
      if(['Backspace','Delete','0'].includes(e.key)){e.preventDefault();edit(0);}
    };
    function play(){
      if(!checked.solution)return;
      try{startScan(clues,checked.solution);}
      catch{note.textContent=tr('Could not save this puzzle. Check device storage.');}
    }
    const start=button('Play offline',()=>{
      if(!hasSave())return play();
      reset('Replace offline puzzle?');
      root.append(item('p',tr('Starting a new offline puzzle replaces the one saved on this device.')),
        row(button('Back',()=>review(frame,result)),button('Start new puzzle',play,'scan-main')),note);
      note.textContent='';
    },'scan-main');
    const board=item('div','','scan-board');
    board.append(grid,image);
    const guide=item('p',tr('Compare with the photo. Tap a cell to edit it.'));
    const recrop=button('Select grid',()=>adjust(frame,result));
    function toggle(showPhoto){
      image.hidden=!showPhoto;grid.hidden=showPhoto;pad.hidden=showPhoto;
      guide.hidden=showPhoto;recrop.hidden=!showPhoto;
      digits.setAttribute('aria-pressed',String(!showPhoto));
      source.setAttribute('aria-pressed',String(showPhoto));
    }
    function paint(){
      cells.forEach((cell,i)=>{
        cell.textContent=clues[i]||'';
        cell.setAttribute('aria-label','abcdefghi'[i%9]+(Math.floor(i/9)+1)+' '+(clues[i]||''));
        cell.classList.toggle('uncertain',uncertain.includes(i));
        cell.classList.toggle('conflict',!!checked.conflicts?.has(i));
        cell.setAttribute('aria-pressed',String(selected===i));
      });
      for(const key of pad.children)key.disabled=selected<0;
    }
    function validate(){
      checked=checkPuzzle(clues);
      const issues={
        duplicate:'Repeated digits. Check the red cells.',
        full:'This grid is already full.',
        invalid:'No solution. Check the digits against the photo.',
        multiple:'More than one solution. Check for missing digits.',
        limit:'Could not verify the puzzle. Check the digits.'
      };
      note.textContent=tr(issues[checked.error]||(uncertain.length?'Double-check the yellow cells.':'One solution. Ready to play.'));
      start.disabled=!checked.solution;
      paint();
    }
    root.append(row(digits,source),board,recrop,guide,pad,note,row(button('New photo',camera),start));
    toggle(false);validate();
  }
  camera();
}
