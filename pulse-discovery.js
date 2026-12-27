const Discovery = (() => {
  const {panel,button,node,dialog,mobile}=PulseHome;
  const pins=new Set();
  try { for(const id of JSON.parse(localStorage.getItem('pulse.pins')||'[]')) pins.add(id); } catch {}
  const key=(id,pl)=> (pl?'playlist:':'song:')+id;
  const pinned=(id,pl=false)=>pins.has(key(id,pl));
  const order=(list,pl=false)=>[...list].sort((a,b)=>Number(pinned(b.id,pl))-Number(pinned(a.id,pl)));
  const icon=(id,pl=false)=>pinned(id,pl)?'<svg aria-label="Připnuto" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="color:var(--accent-text);vertical-align:middle"><path d="M7 2h10v2l-1 1v6l4 4v1h-7v6l-1 2-1-2v-6H4v-1l4-4V5L7 4z"/></svg> ':'';
  function pin(id,pl=false){
    const k=key(id,pl);
    if(pins.has(k))pins.delete(k);else pins.add(k);
    localStorage.setItem('pulse.pins',JSON.stringify([...pins]));
    renderLibrary();
    if(mobile)renderPlaylists();else renderSidebar();
    showToast(pins.has(k)?'Připnuto':'Odepnuto');
  }
  const norm=s=>String(s||'').trim().normalize('NFC').toLowerCase();
  function similarity(a,b){
    const tags=new Set((Array.isArray(a.moods)?a.moods:[]).map(norm));
    const overlap=(Array.isArray(b.moods)?b.moods:[]).filter(t=>tags.has(norm(t))).length;
    const bpm=+a.bpm>0&&+b.bpm>0?Math.max(0,1-Math.abs(a.bpm-b.bpm)/18):0;
    return Math.min(2,overlap)*4+bpm*3+
      (norm(a.artist)&&norm(a.artist)===norm(b.artist)?2:0)+
      (norm(a.album)&&norm(a.album)===norm(b.album)?1:0);
  }
  function radio(seed){
    const skip=new Set([seed.id,state.playingId,...state.upNextQueue]);
    const picks=state.songs.filter(s=>s.audioFile&&!skip.has(s.id))
      .map(s=>({s,score:similarity(seed,s)})).filter(x=>x.score>0)
      .sort((a,b)=>b.score-a.score).slice(0,15);
    const root=panel('Pulse Radio');
    node(root,'h3',seed.title);
    node(root,'p',picks.length?'Podle společných nálad, tempa, interpreta a alba. Výběr se přidá za ručně zařazené skladby.':'Chybí další podobné skladby. Zkus doplnit BPM nebo nálady.');
    if(picks.length)button(root,'Spustit rádio · '+picks.length,()=>{
      dialog.close();
      if(state.playingId!==seed.id||audioEl.paused)togglePlaySong(seed.id,null);
      state.upNextQueue.push(...picks.map(x=>x.s.id));
      renderQueuePill();
      if(mobile&&$('queueSheet').classList.contains('open'))renderQueueSheet();
      else if(!mobile&&state.queueDrawerOpen)renderQueueDrawer();
    });
    for(const {s} of picks)node(root,'p',[s.title,s.artist,s.bpm?s.bpm+' BPM':'',...(s.moods||[])].filter(Boolean).join(' · '));
  }
  function artist(song){
    const songs=state.songs.filter(s=>norm(s.artist)===norm(song.artist));
    const root=panel(song.artist);
    const stats=songs.map(s=>getSongStat(s.id));
    const albums=new Set(songs.map(s=>norm(s.album)).filter(Boolean));
    node(root,'p',songs.length+' skladeb · '+albums.size+' alb · '+stats.reduce((v,s)=>v+s.playCount,0)+' přehrání · '+Math.round(stats.reduce((v,s)=>v+s.totalSeconds,0)/60)+' min');
    const playable=songs.filter(s=>s.audioFile);
    if(playable.length)button(root,'Pulse Radio',()=>radio(playable[0]));
    button(root,'Hromadná úprava',()=>bulk(songs));
    node(root,'h3','Skladby');
    for(const s of songs){
      const b=button(root,[s.title,s.album,getSongStat(s.id).playCount+'×'].filter(Boolean).join(' · '),()=>{
        dialog.close();togglePlaySong(s.id,null);
      });
      b.disabled=!s.audioFile;
      b.classList.add('discovery-row');
    }
  }
  function bulk(initial=[]){
    const root=panel('Hromadná úprava');
    const selected=new Set(initial.map(s=>s.id));
    function field(label){
      const input=node(root,'input','','discovery-input');
      input.placeholder=label;input.setAttribute('aria-label',label);
      return input;
    }
    node(root,'p','Vyplň jen pole, která chceš všem vybraným skladbám změnit.');
    const artist=field('Nový interpret'),album=field('Nové album');
    const q=field('Filtrovat skladby');
    button(root,'Vybrat zobrazené',()=>{for(const s of visible())selected.add(s.id);draw();});
    button(root,'Zrušit výběr',()=>{selected.clear();draw();});
    const save=button(root,'Uložit',async()=>{
      const payload={};
      if(artist.value.trim())payload.artist=artist.value.trim();
      if(album.value.trim())payload.album=album.value.trim();
      if(!Object.keys(payload).length){status.textContent='Vyplň interpreta nebo album.';return;}
      if(!confirm('Upravit '+selected.size+' skladeb? '+Object.values(payload).join(' · ')))return;
      const ids=[...selected];root.inert=true;
      for(const id of ids){
        try{
          const r=await fetch('/api/songs/'+encodeURIComponent(id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
          if(!r.ok)throw Error();
          const s=state.songs.find(s=>s.id===id);
          if(s)Object.assign(s,payload);
          selected.delete(id);
        }catch{}
        status.textContent='Uloženo '+(ids.length-selected.size)+' / '+ids.length;
      }
      root.inert=false;
      if(selected.size)status.textContent+=' · neúspěšné zůstaly vybrané';
      renderLibrary();renderPlayer();draw();
    });
    save.className='btn btn-primary btn-compact';
    const status=node(root,'p',''),list=node(root,'div','','discovery-list');
    const visible=()=>state.songs.filter(s=>norm([s.title,s.artist,s.album].join(' ')).includes(norm(q.value)));
    const count=()=>{save.textContent='Uložit ('+selected.size+')';save.disabled=!selected.size;};
    function draw(){
      list.replaceChildren();
      for(const s of visible()){
        const row=node(list,'label','','discovery-row');
        const check=node(row,'input','');check.type='checkbox';check.checked=selected.has(s.id);
        check.onchange=()=>{if(check.checked)selected.add(s.id);else selected.delete(s.id);count();};
        node(row,'span',[s.title,s.artist,s.album].filter(Boolean).join(' · '));
      }
      count();
    }
    q.oninput=draw;draw();
  }
  function actions(id,pl){
    const item=(pl?state.playlists:state.songs).find(s=>s.id===id);
    if(!item)return;
    const root=panel(pl?item.name:item.title);
    button(root,pinned(id,pl)?'Odepnout':'Připnout',()=>{dialog.close();pin(id,pl);});
    if(!pl&&item.artist)button(root,item.artist,()=>artist(item));
    if(!pl&&item.audioFile)button(root,'Pulse Radio',()=>radio(item));
    button(root,'Hromadná úprava',()=>bulk(pl?getPlaylistSongs(id):[item]));
  }
  const selector='.song-card[data-id],.song-row[data-id],.song-card[data-song-id],.song-row[data-song-id],.playlist-card[data-open-pl],.nav-item[data-playlist-id]';
  const idOf=el=>el.dataset.songId||el.dataset.id||el.dataset.openPl||el.dataset.playlistId;
  let timer,x,y,held;
  function open(el){held=el;actions(idOf(el),!!(el.dataset.openPl||el.dataset.playlistId));}
  document.addEventListener('contextmenu',e=>{
    const el=e.target.closest(selector);
    if(!el||(!mobile&&!el.dataset.playlistId))return;
    e.preventDefault();e.stopPropagation();clearTimeout(timer);if(held!==el)open(el);
  },true);
  document.addEventListener('pointerdown',e=>{
    clearTimeout(timer);held=null;
    const el=e.target.closest(selector);
    if(!el||e.pointerType!=='touch'||!e.isPrimary)return;
    x=e.clientX;y=e.clientY;timer=setTimeout(()=>open(el),520);
  },true);
  document.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>10)clearTimeout(timer);},true);
  for(const name of ['pointerup','pointercancel','scroll'])document.addEventListener(name,()=>clearTimeout(timer),true);
  document.addEventListener('click',e=>{
    const el=e.target.closest(selector);
    if(!el)return;
    if(el===held){held=null;e.stopPropagation();return;}
    if(!e.target.closest('.card-artist,.row-artist,.row-sub'))return;
    const song=state.songs.find(s=>s.id===idOf(el));
    if(song?.artist){e.stopPropagation();artist(song);}
  },true);
  return {pin,pinned,order,icon,actions,radio,artist,bulk,similarity};
})();