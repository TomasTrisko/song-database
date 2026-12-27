const PulseConnect=(()=>{
  const {mobile,panel,button,node,dialog}=PulseHome;
  let enabled=false, ack='', busy=false,timer,lastError='';
  const snapshot=()=>{
    const s=state.songs.find(s=>s.id===state.playingId);
    return {enabled,ack,title:s?.title||'',artist:s?.artist||'',id:s?.id||'',time:audioEl.currentTime,paused:audioEl.paused,volume:audioEl.volume};
  };
  async function take(data){
    const same=state.songs.filter(s=>s.audioFile&&s.title===data.title&&(s.artist||'')===data.artist);
    const song=same.find(s=>s.id===data.id)||(same.length===1?same[0]:null);
    if(!song)throw Error('Chybí jednoznačná shoda. Nejdřív synchronizuj knihovny.');
    if(state.playingId!==song.id)togglePlaySong(song.id,null);
    if(mobile)userPauseUntilTs=0;
    audioEl.currentTime=Math.max(0,Number(data.time)||0);
    await audioEl.play();
    if(audioEl.paused||state.playingId!==song.id)throw Error('Přehrávání nezačalo.');
  }
  async function post(url,body){
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Pulse-Player':'1'},body:JSON.stringify(body)});
    if(!r.ok)throw Error('Zkontroluj adresu, PIN, Sync a zapnutí Pulse Connect na PC.');
    return r.json();
  }
  async function poll(){
    if(!enabled||busy)return;
    busy=true;
    try{
      const {command:c}=await post('/api/connect/player',snapshot());
      if(!enabled||!c)return;
      switch(c.action){
        case 'take':await take(c.track);break;
        case 'play':await audioEl.play();break;
        case 'pause':if(!c.id||state.playingId===c.id)audioEl.pause();break;
        case 'prev':playAdjacent(-1);break;
        case 'next':playAdjacent(1);break;
        case 'volume':audioEl.volume=Math.max(0,Math.min(1,Number(c.value)));audioEl.muted=false;syncVolumeUI(audioEl.volume);break;
        default:return;
      }
      ack=c.token;
    }catch(error){if(lastError!==error.message)showToast(error.message,true);lastError=error.message;}
    finally{busy=false;}
  }
  function remote(command={action:'status'}){
    return post('/api/connect/remote',{url:state.settings.syncPcUrl,pin:state.settings.syncPin,command});
  }
  function open(){
    const root=panel('Pulse Connect');
    node(root,'p','Používej jen v důvěryhodné síti. Zapni Sync na PC a spáruj telefon přes PIN. Pro předání musí být skladba v obou knihovnách.');
    button(root,'Nastavit synchronizaci',()=>{dialog.close();if(mobile)openSyncSheet();else openSyncModal();});
    if(!mobile){
      const toggle=button(root,'',async()=>{
        enabled=!enabled;
        toggle.textContent=enabled?'Vypnout ovládání':'Povolit ovládání';
        clearInterval(timer);
        if(enabled){poll();timer=setInterval(poll,850);}
        else await post('/api/connect/player',{enabled:false}).catch(()=>{});
      });
      toggle.textContent=enabled?'Vypnout ovládání':'Povolit ovládání';
      node(root,'p','Nech toto okno prohlížeče otevřené. Po obnovení stránky se ovládání vypne.');
      return;
    }
    const label=node(root,'p','Připojuji…');
    const volume=node(root,'input','');volume.type='range';volume.min=0;volume.max=100;volume.setAttribute('aria-label','Hlasitost PC');
    let waiting=false;
    function display(d){
      label.textContent=(d.paused?'Pozastaveno':'Hraje')+' · '+d.title+' · '+formatTime(d.time);
      if(document.activeElement!==volume)volume.value=Math.round(d.volume*100);
    }
    async function refresh(){
      if(waiting)return;
      try{display(await remote());}catch(e){label.textContent=e.message;}
    }
    async function command(action){
      if(waiting)return;
      waiting=true;
      try{
        const track=snapshot(),token=String(Date.now());
        if(action==='take'&&!track.id)throw Error('Vyber skladbu na telefonu.');
        const data=await remote();
        if(action==='here')await take(data);
        await remote({action:action==='here'?'pause':action,id:action==='here'?data.id:null,track:action==='take'?track:null,token,value:+volume.value/100});
        for(let i=0;i<8;i++){
          await new Promise(resolve=>setTimeout(resolve,450));
          const status=await remote();
          if(status.ack!==token)continue;
          if(action==='take'&&!status.paused&&track.id===state.playingId){markIntentionalPause();audioEl.pause();}
          display(status);return;
        }
        throw Error('PC nepotvrdilo akci. Zkontroluj přehrávání a shodu skladeb.');
      }catch(e){label.textContent=e.message;}finally{waiting=false;}
    }
    volume.onchange=()=>command('volume');
    node(root,'p','Ovládání počítače');
    for(const [key,text] of Object.entries({prev:'Předchozí',play:'Přehrát',pause:'Pauza',next:'Další',here:'Pokračovat na mobilu',take:'Pokračovat na PC'}))button(root,text,()=>command(key));
    refresh();
    const id=setInterval(()=>{if(!root.isConnected||!dialog.open)clearInterval(id);else refresh();},4000);
  }
  return {open};
})();