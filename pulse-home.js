const PulseHome = (() => {
  const mobile = !!$('librarySongs');
  const library = $('librarySongs') || $('songsContainer');
  const key = 'pulse.home.2';
  const config = {size:mobile?145:160, compact:false, order:['Oblíbené','Nejhranější','Novinky']};
  try { Object.assign(config,JSON.parse(localStorage.getItem(key))); } catch {}
  const bar = document.createElement('div');
  bar.className = 'pulse-tools';
  if(mobile)library.before(bar);
  else document.querySelector('.library-header-top').append(bar);
  const dialog = document.createElement('dialog');
  dialog.className = 'pulse-panel';
  document.body.append(dialog);
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  function node(parent,tag,text,cls='') {
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    parent.append(n);
    return n;
  }
  function button(parent,text,action) {
    const b=node(parent,'button',text);
    b.type='button';
    b.className='btn btn-secondary '+(mobile?'btn-sm':'btn-compact');
    b.onclick=action;
    return b;
  }
  function panel(title) {
    dialog.replaceChildren();
    const header=node(dialog,'header','');
    header.className='modal-header';
    node(header,'h2',title);
    const close=button(header,'×',()=>dialog.close());
    close.className='icon-btn';
    close.setAttribute('aria-label','Zavřít');
    dialog.setAttribute('aria-label',title);
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    return node(dialog,'section','');
  }
  function apply() {
    document.body.classList.toggle('pulse-dense',config.compact);
    document.body.style.setProperty('--pulse-size',config.size+'px');
    document.body.style.setProperty('--pulse-row',Math.round(config.size*(config.compact ? .22 : .32))+'px');
    try { localStorage.setItem(key,JSON.stringify(config)); } catch {}
  }
  function home() {
    const root=panel('Přehled knihovny');
    const choices=node(root,'div','','pulse-tools');
    const modes=node(choices,'div','','view-toggle');
    for(const compact of [true,false]){
      const mode=button(modes,compact?'Kompaktní':'Rozšířené',()=>{
        config.compact=compact;apply();
        for(const b of modes.children){
          b.classList.toggle('active',b===mode);
          b.setAttribute('aria-pressed',String(b===mode));
        }
      });
      mode.className=config.compact===compact?'active':'';
      mode.setAttribute('aria-pressed',String(config.compact===compact));
    }
    const label=node(choices,'label','Velikost obalů ');
    const range=node(label,'input','');
    range.type='range';range.min=110;range.max=230;range.value=config.size;
    const value=node(label,'output',config.size+' px');
    range.oninput=()=>{config.size=+range.value;value.textContent=config.size+' px';apply();};
    button(root,'Hromadná úprava',()=>Discovery.bulk());
    button(root,'Přechody',()=>PulseMix.settings());
    button(root,'Pulse Connect',()=>PulseConnect.open());
    const lists={
      'Oblíbené':state.songs.filter(s=>s.favorite),
      'Nejhranější':state.songs.filter(s=>getSongStat(s.id).playCount).sort((a,b)=>getSongStat(b.id).playCount-getSongStat(a.id).playCount),
      'Novinky':[...state.songs].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))
    };
    config.order.forEach((name,i)=>{
      const h=node(root,'h3',name+' ');
      for(const delta of [-1,1]) {
        const j=i+delta;
        if(!config.order[j])continue;
        button(h,delta<0?'↑':'↓',()=>{
          [config.order[i],config.order[j]]=[config.order[j],name];apply();home();
        }).ariaLabel='Přesunout '+name+(delta<0?' nahoru':' dolů');
      }
      const row=node(root,'div','','pulse-shelf');
      for(const song of lists[name].slice(0,10)) {
        const b=button(row,'',()=>{dialog.close();togglePlaySong(song.id);});
        b.className='pulse-tile';b.disabled=!song.audioFile;
        const cover=node(b,'div','','pulse-art');
        cover.innerHTML=renderCoverHtml(song,28);
        node(b,'strong',song.title);node(b,'small',song.artist||'');
      }
      if(!row.children.length)node(row,'small','Sekce zatím nemá skladby.');
    });
  }
  apply();
  function tool(label,path,open){
    const b=button(bar,label,open);
    b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>');
  }
  tool('Přehled','M3 10 12 3l9 7v11h-7v-7h-4v7H3z',home);
  tool('Kontrola knihovny','M2 12h5l3-8 4 16 3-8h5',()=>pulseDoctor());
  if(mobile)button(bar,'Wrapped',()=>pulseWrapped());
  else button($('statsWrappedCard').parentElement,'Přehrát roční přehled',()=>pulseWrapped()).className='btn btn-primary btn-compact';
  return {mobile,config,node,button,panel,dialog,bar,apply};
})();
