const PulseHome = (() => {
  const mobile = !!$('librarySongs');
  const library = $('librarySongs') || $('songsContainer');
  const key = 'pulse.home.2';
  const ARTIST_PHOTO_KEY = 'pulse.artist.photos';
  const defaultOrder = ['Připnuté', 'Nejhranější', 'Novinky'];
  const defaultSize = mobile ? 145 : 160;
  const config = { size: defaultSize, customSize: false, compact: false, order: [...defaultOrder] };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && typeof saved === 'object') {
      if (typeof saved.size === 'number') config.size = Math.max(110, Math.min(230, saved.size));
      if (typeof saved.customSize === 'boolean') config.customSize = saved.customSize;
      if (typeof saved.compact === 'boolean') config.compact = saved.compact;
      if (Array.isArray(saved.order) && saved.order.length) {
        const mapped = saved.order.map((n) => (n === 'Oblíbené' ? 'Připnuté' : n));
        config.order = [...new Set([...mapped.filter((n) => defaultOrder.includes(n)), ...defaultOrder])];
      }
    }
  } catch {}

  const bar = document.createElement('div');
  bar.className = 'pulse-tools' + (mobile ? ' pulse-tools-mobile' : '');
  if (mobile) library.before(bar);
  else document.querySelector('.library-header-top').append(bar);

  const dialog = document.createElement('dialog');
  dialog.className = 'pulse-panel';
  document.body.append(dialog);
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });

  function svg(paths, size = 15, extra = '') {
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${extra}>${paths}</svg>`;
  }

  const ICONS = {
    home: '<path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3z"/>',
    doctor: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    prev: '<polygon points="19 20 9 12 19 4 19 20" fill="currentColor" stroke="none"/><line x1="5" y1="19" x2="5" y2="5"/>',
    next: '<polygon points="5 4 15 12 5 20 5 4" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    artist: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 5 0 0 1 14 0v2M16 3a4 4 0 0 1 0 8m2 3a6 6 0 0 1 4 5v2"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    up: '<polyline points="18 15 12 9 6 15"/>',
    down: '<polyline points="6 9 12 15 18 9"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    mix: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>',
    connect: '<rect x="2" y="3" width="14" height="10" rx="2"/><rect x="16" y="10" width="6" height="11" rx="1.5"/><line x1="6" y1="17" x2="12" y2="17"/>',
    radio: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
    wrapped: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    bpm: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
    pc: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1V3H8v2a1 1 0 0 1 1 1z"/>',
  };

  function getArtistKey(name) {
    return String(name || '').trim().normalize('NFC').toLowerCase();
  }

  function loadArtistPhotos() {
    try {
      const data = JSON.parse(localStorage.getItem(ARTIST_PHOTO_KEY) || '{}');
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }

  function getArtistPhoto(name) {
    return loadArtistPhotos()[getArtistKey(name)] || '';
  }

  function setArtistPhoto(name, dataUrl) {
    const map = loadArtistPhotos();
    const k = getArtistKey(name);
    if (dataUrl) map[k] = dataUrl;
    else delete map[k];
    try {
      localStorage.setItem(ARTIST_PHOTO_KEY, JSON.stringify(map));
    } catch {
      showToast('Úložiště obrázků je plné. Zkus menší obrázek.', true);
      return false;
    }
    if (typeof renderArtistDirectory === 'function' && state.artistView) renderArtistDirectory();
    return true;
  }

  function clearArtistPhoto(name, onDone) {
    setArtistPhoto(name, '');
    showToast('Vlastní obrázek interpreta odebrán.');
    onDone?.();
  }

  function pickArtistPhotoFile(artistName, onDone) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const size = 256;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
            const sx = ((img.naturalWidth || img.width) - minSide) / 2;
            const sy = ((img.naturalHeight || img.height) - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            const out = canvas.toDataURL('image/jpeg', 0.82);
            if (setArtistPhoto(artistName, out)) {
              showToast('Obrázek interpreta uložen.');
              onDone?.();
            }
          } catch {
            showToast('Obrázek se nepodařilo zpracovat.', true);
          }
        };
        img.onerror = () => showToast('Neplatný soubor obrázku.', true);
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function bestArtistSong(songs) {
    if (!Array.isArray(songs) || !songs.length) return null;
    const withCover = songs.filter((s) => Boolean(s?.coverFile));
    const pool = withCover.length ? withCover : songs;
    return [...pool].sort((a, b) => {
      const sa = typeof getSongStat === 'function' ? getSongStat(a.id) : { playCount: 0, totalSeconds: 0 };
      const sb = typeof getSongStat === 'function' ? getSongStat(b.id) : { playCount: 0, totalSeconds: 0 };
      return (sb.playCount - sa.playCount) || (sb.totalSeconds - sa.totalSeconds);
    })[0];
  }

  function coverHtml(song, iconSize = 18) {
    const canCover = typeof showCovers === 'function' ? showCovers() : true;
    if (canCover && song?.coverFile) {
      const v = typeof getCoverVersion === 'function' ? getCoverVersion(song) : song._ts || '';
      const src = v ? `${song.coverFile}?v=${encodeURIComponent(v)}` : song.coverFile;
      return `<img class="cover-img" loading="lazy" decoding="async" src="${escapeHtml(src)}" alt="" />`;
    }
    const bg = typeof gradientFor === 'function'
      ? gradientFor(song?.id || song?.title || 'pulse')
      : 'linear-gradient(135deg, var(--accent), var(--accent2))';
    return `<div class="pulse-cover-fallback" style="background:${bg}">${svg(ICONS.music, iconSize)}</div>`;
  }

  function artistAvatarHtml(name, songs, iconSize = 28) {
    const label = String(name || '').trim() || 'Neznámý interpret';
    const custom = getArtistPhoto(label);
    if (custom) {
      return `<img class="cover-img" src="${escapeHtml(custom)}" alt="" />`;
    }
    const best = bestArtistSong(songs);
    const canCover = typeof showCovers === 'function' ? showCovers() : true;
    if (canCover && best?.coverFile) {
      const v = typeof getCoverVersion === 'function' ? getCoverVersion(best) : best._ts || '';
      const src = v ? `${best.coverFile}?v=${encodeURIComponent(v)}` : best.coverFile;
      return `<img class="cover-img" loading="lazy" decoding="async" src="${escapeHtml(src)}" alt="" />`;
    }
    const bg = typeof gradientFor === 'function'
      ? gradientFor('artist:' + (getArtistKey(label) || 'unknown'))
      : 'linear-gradient(135deg, var(--accent), var(--accent2))';
    const initials = label.split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] || '').join('').toUpperCase() || '?';
    return `<div class="pulse-avatar-fallback" style="background:${bg}">${svg(ICONS.music, iconSize)}<span>${escapeHtml(initials)}</span></div>`;
  }

  function node(parent, tag, text, cls = '') {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null && text !== '') n.textContent = text;
    parent.append(n);
    return n;
  }

  function button(parent, text, action, iconKey = '') {
    const b = node(parent, 'button', '');
    b.type = 'button';
    b.className = 'btn btn-secondary ' + (mobile ? 'btn-sm' : 'btn-compact');
    if (iconKey && ICONS[iconKey]) {
      b.innerHTML = svg(ICONS[iconKey], 14) + `<span>${escapeHtml(text)}</span>`;
    } else {
      b.textContent = text;
    }
    b.onclick = action;
    return b;
  }

  function panel(title) {
    dialog.replaceChildren();
    const header = node(dialog, 'header', '');
    header.className = 'modal-header';
    node(header, 'h2', title);
    const close = node(header, 'button', '');
    close.type = 'button';
    close.className = 'icon-btn';
    close.setAttribute('aria-label', 'Zavřít');
    close.innerHTML = svg(ICONS.close, 16);
    close.onclick = () => dialog.close();
    dialog.setAttribute('aria-label', title);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    return node(dialog, 'section', '');
  }

  function apply() {
    document.body.classList.toggle('pulse-dense', Boolean(config.compact));
    document.body.classList.toggle('pulse-custom-size', Boolean(config.customSize));
    document.body.style.setProperty('--pulse-size', config.size + 'px');
    document.body.style.setProperty('--pulse-row', Math.round(config.size * (config.compact ? 0.24 : 0.34)) + 'px');
    try { localStorage.setItem(key, JSON.stringify(config)); } catch {}
  }

  function home() {
    const root = panel('Přehled knihovny');

    const appearanceCard = node(root, 'div', '', 'pulse-card');
    const topRow = node(appearanceCard, 'div', '', 'pulse-actions-bar');
    topRow.style.justifyContent = 'space-between';

    const seg = node(topRow, 'div', '', 'pulse-seg');
    for (const compact of [false, true]) {
      const mode = node(seg, 'button', compact ? 'Kompaktní' : 'Rozšířené');
      mode.type = 'button';
      const active = config.compact === compact;
      mode.classList.toggle('active', active);
      mode.setAttribute('aria-pressed', String(active));
      mode.onclick = () => {
        config.compact = compact;
        apply();
        for (const b of seg.querySelectorAll('button')) {
          const isMe = b === mode;
          b.classList.toggle('active', isMe);
          b.setAttribute('aria-pressed', String(isMe));
        }
      };
    }
    window.SlidingPill?.register(seg, { itemSelector: 'button' });

    const resetBtn = button(topRow, 'Výchozí', () => {
      config.size = defaultSize;
      config.customSize = false;
      range.value = String(defaultSize);
      value.textContent = defaultSize + ' px';
      apply();
    });
    resetBtn.title = 'Obnovit výchozí velikost obalů';

    const sliderRow = node(appearanceCard, 'div', '', 'pulse-slider-row');
    const label = node(sliderRow, 'label', 'Velikost obalů');
    const range = node(label, 'input', '');
    range.type = 'range';
    range.min = 110;
    range.max = 230;
    range.value = String(config.size);
    const value = node(sliderRow, 'output', config.size + ' px');
    range.oninput = () => {
      config.size = +range.value;
      config.customSize = true;
      value.textContent = config.size + ' px';
      apply();
    };

    const quickBar = node(root, 'div', '', 'pulse-actions-bar');
    if (mobile) button(quickBar, 'Interpreti', () => Discovery.artists(), 'artist');
    button(quickBar, 'Hromadná úprava', () => Discovery.bulk(), 'edit');
    button(quickBar, 'Přechody', () => PulseMix.settings(), 'mix');
    button(quickBar, 'Pulse Connect', () => PulseConnect.open(), 'connect');

    const lists = {
      'Připnuté': state.songs.filter((s) => (typeof Discovery !== 'undefined' && Discovery.pinned(s.id)) || s.favorite),
      'Nejhranější': state.songs
        .filter((s) => getSongStat(s.id).playCount > 0)
        .sort((a, b) => getSongStat(b.id).playCount - getSongStat(a.id).playCount),
      'Novinky': [...state.songs].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)),
    };

    config.order.forEach((name, i) => {
      const h = node(root, 'h3', '');
      node(h, 'span', name);
      const headActs = node(h, 'span', '', 'pulse-head-actions');
      for (const delta of [-1, 1]) {
        const j = i + delta;
        if (!config.order[j]) continue;
        const moveBtn = node(headActs, 'button', '');
        moveBtn.type = 'button';
        moveBtn.innerHTML = svg(delta < 0 ? ICONS.up : ICONS.down, 14);
        moveBtn.setAttribute('aria-label', 'Přesunout ' + name + (delta < 0 ? ' nahoru' : ' dolů'));
        moveBtn.onclick = () => {
          [config.order[i], config.order[j]] = [config.order[j], name];
          apply();
          home();
        };
      }

      const items = (lists[name] || []).slice(0, 12);
      if (!items.length) {
        const hint = name === 'Připnuté'
          ? 'Zatím žádné připnuté skladby. Připni je přes pravé tlačítko nebo dlouhé podržení.'
          : 'Sekce zatím nemá skladby.';
        node(root, 'div', hint, 'pulse-empty-note');
        return;
      }

      const row = node(root, 'div', '', 'pulse-shelf');
      for (const song of items) {
        const b = node(row, 'button', '', 'pulse-tile');
        b.type = 'button';
        b.disabled = !song.audioFile;
        b.onclick = () => { dialog.close(); togglePlaySong(song.id); };
        const cover = node(b, 'div', '', 'pulse-art');
        cover.innerHTML = coverHtml(song, 26) + (song.audioFile ? `<span class="pulse-tile-play">${svg(ICONS.play, 13)}</span>` : '');
        node(b, 'strong', song.title || 'Bez názvu');
        node(b, 'small', song.artist || 'Neznámý interpret');
      }
    });
  }

  apply();
  button(bar, 'Přehled', home, 'home');
  if (mobile) button(bar, 'Interpreti', () => Discovery.artists(), 'artist');
  button(bar, 'Kontrola', () => pulseDoctor(), 'doctor');
  if (mobile) {
    button(bar, 'Wrapped', () => pulseWrapped(), 'wrapped');
  } else {
    const wrapBtn = button($('statsWrappedCard').parentElement, 'Přehrát roční přehled', () => pulseWrapped(), 'wrapped');
    wrapBtn.className = 'btn btn-primary btn-compact';
  }

  return {
    mobile,
    config,
    node,
    button,
    panel,
    dialog,
    bar,
    apply,
    svg,
    ICONS,
    coverHtml,
    artistAvatarHtml,
    getArtistKey,
    getArtistPhoto,
    setArtistPhoto,
    clearArtistPhoto,
    bestArtistSong,
    pickArtistPhotoFile,
  };
})();
