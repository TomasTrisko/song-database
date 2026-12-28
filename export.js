// Desktop download dialog. All trim points use the original media timeline.
function downloadSongFile(id) {
  const song = getSong(id);
  if (!song?.audioFile || !state.serverAvailable) return showToast('Skladba nebo server není dostupný.', true);
  const dialog = document.createElement('dialog');
  dialog.className = 'pulse-panel export-panel';
  dialog.setAttribute('aria-label','Stáhnout skladbu');
  dialog.innerHTML = `
    <header><h2>Stáhnout skladbu</h2><button class="icon-btn" aria-label="Zavřít" data-close>×</button></header>
    <section>
      <div class="export-title"><div class="pulse-art">${renderCoverHtml(song,24)}</div>
        <div><strong></strong><p></p></div></div>
      <div class="row-between"><label for="exportPitch">Pitch</label><button class="btn btn-secondary btn-xs" data-zero>0 st</button></div>
      <div class="export-pitch"><span>−12</span><input id="exportPitch" type="range" min="-12" max="12" step="1"><span>+12</span></div>
      <div class="row-between"><strong>Výřez</strong><button class="btn btn-secondary btn-xs" data-full>Celá skladba</button></div>
      <div class="export-track">
        <input type="range" min="0" step="1" aria-label="Začátek výřezu" data-start>
        <input type="range" min="0" step="1" aria-label="Konec výřezu" data-end>
        <i></i>
      </div>
      <div class="row-between"><label>Od <input type="text" aria-label="Od, minuty a sekundy"></label>
        <label>Do <input type="text" aria-label="Do, minuty a sekundy"></label></div>
      <p role="status">Načítám délku…</p>
      <div class="row-between"><button class="btn btn-secondary" data-play disabled>▶ Náhled</button>
        <button class="btn btn-primary" data-save disabled>Stáhnout</button></div>
    </section>`;
  const el = selector => dialog.querySelector(selector);
  const pitch=el('#exportPitch'), zero=el('[data-zero]'), track=el('.export-track');
  const start=el('[data-start]'), end=el('[data-end]'), status=el('[role=status]');
  const [from,to]=dialog.querySelectorAll('input[type=text]');
  const play=el('[data-play]'), save=el('[data-save]');
  el('.export-title strong').textContent=song.title;
  el('.export-title p').textContent=song.artist||'Neznámý interpret';
  const player=new Audio();
  player.preload='metadata';
  player.preservesPitch=player.mozPreservesPitch=player.webkitPreservesPitch=false;
  let duration=0, frame, timeout, resumeSrc='', busy=false;
  const stamp=ms=>{
    const t=Math.round(ms/10);
    return Math.floor(t/6000)+':'+String(Math.floor(t/100)%60).padStart(2,'0')+'.'+String(t%100).padStart(2,'0');
  };
  function parse(value){
    const m=/^(?:(\d+):)?(\d+)(?:[.,](\d{1,3}))?$/.exec(value.trim());
    if(!m || (m[1] && +m[2]>=60))return NaN;
    return ((+m[1]||0)*60 + +m[2])*1000 + +(m[3]||'').padEnd(3,'0');
  }
  function stop(){
    clearTimeout(timeout);cancelAnimationFrame(frame);
    player.pause();play.textContent='▶ Náhled';
    track.querySelector('i').hidden=true;
  }
  function update(){
    player.playbackRate=2**(+pitch.value/12);
    zero.textContent=(+pitch.value>0?'+':'')+pitch.value+' st · Reset';
    if(!duration)return;
    from.value=stamp(+start.value);to.value=stamp(+end.value);
    track.style.setProperty('--from',100*start.value/duration+'%');
    track.style.setProperty('--to',100*end.value/duration+'%');
    start.style.zIndex=+end.value<duration*.05?'1':'2';
    end.style.zIndex=+end.value<duration*.05?'2':'1';
    status.textContent='Výsledná délka '+stamp((end.value-start.value)/player.playbackRate)+' · '+player.playbackRate.toFixed(2)+'×'+
      (+start.value||+end.value<duration?' · výřez bez textu':'');
    play.disabled=save.disabled=busy;
    if(!player.paused)watch();
  }
  function watch(){
    clearTimeout(timeout);cancelAnimationFrame(frame);
    if(player.paused)return;
    const remaining=(+end.value-player.currentTime*1000)/player.playbackRate;
    if(remaining<=0){stop();return;}
    timeout=setTimeout(stop,remaining);
    const marker=track.querySelector('i');
    marker.hidden=false;
    marker.style.left=100000*player.currentTime/duration+'%';
    frame=requestAnimationFrame(watch);
  }
  function trim(handle,value){
    if(!duration)return;
    stop();
    const gap=Math.min(duration,100);
    if(handle===start)start.value=Math.max(0,Math.min(+end.value-gap,value));
    else end.value=Math.min(duration,Math.max(+start.value+gap,value));
    update();
  }
  for(const [handle,field] of [[start,from],[end,to]]){
    handle.oninput=()=>trim(handle,+handle.value);
    field.onchange=()=>{
      const v=parse(field.value);
      if(!Number.isFinite(v)){update();status.textContent='Zadej čas jako 1:25.50 nebo v sekundách.';return;}
      trim(handle,v);
    };
    field.onkeydown=e=>{if(e.key==='Enter')field.blur();};
  }
  pitch.value=state.pitchSemitones||0;
  pitch.oninput=update;
  zero.onclick=()=>{pitch.value=0;update();};
  el('[data-full]').onclick=()=>{stop();start.value=0;end.value=duration;update();};
  player.onloadedmetadata=()=>{
    if(!Number.isFinite(player.duration)||player.duration<=0){player.onerror();return;}
    duration=Math.max(1,Math.round(player.duration*1000));
    start.max=end.max=duration;
    start.value=0;end.value=duration;update();
  };
  player.onerror=()=>{stop();status.textContent='Náhled není dostupný.';save.disabled=false;};
  player.onended=stop;
  player.onplaying=watch;
  play.onclick=async()=>{
    if(!player.paused){stop();return;}
    if(!audioEl.paused){resumeSrc=audioEl.currentSrc;audioEl.pause();}
    player.volume=audioEl.volume;
    player.currentTime=start.value/1000;
    play.textContent='■ Zastavit';
    try{await player.play();}catch{stop();status.textContent='Náhled nelze přehrát.';}
  };
  save.onclick=async()=>{
    if(busy)return;
    stop();busy=true;save.disabled=play.disabled=true;
    const params=new URLSearchParams({pitch:pitch.value});
    if(duration&&+start.value)params.set('from',start.value);
    if(duration&&+end.value<duration)params.set('to',end.value);
    status.textContent='Připravuji soubor…';
    try{
      const response=await fetch('/api/songs/'+encodeURIComponent(id)+'/download?'+params);
      if(!response.ok)throw Error();
      const filename=/filename\*=UTF-8''([^;]+)/i.exec(response.headers.get('Content-Disposition')||'');
      const link=document.createElement('a');
      link.download=filename?decodeURIComponent(filename[1]):song.title+'.mp3';
      link.href=URL.createObjectURL(await response.blob());
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      dialog.close();
    }catch{busy=false;update();save.disabled=false;status.textContent='Export se nezdařil. Zkontroluj FFmpeg a zvolený čas.';}
  };
  el('[data-close]').onclick=()=>dialog.close();
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>{
    stop();player.onerror=null;player.removeAttribute('src');player.load();dialog.remove();
    if(resumeSrc&&audioEl.currentSrc===resumeSrc&&audioEl.paused)audioEl.play().catch(()=>{});
  };
  document.body.append(dialog);dialog.showModal();
  update();player.src=song.audioFile;
}