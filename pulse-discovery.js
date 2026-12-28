const Discovery = (() => {
  const {
    panel,
    button,
    node,
    dialog,
    mobile,
    svg,
    ICONS,
    coverHtml,
    artistAvatarHtml,
    getArtistPhoto,
    clearArtistPhoto,
    pickArtistPhotoFile,
    bestArtistSong,
  } = PulseHome;

  const pins = new Set();
  try { for (const id of JSON.parse(localStorage.getItem('pulse.pins') || '[]')) pins.add(id); } catch {}
  const key = (id, pl) => (pl ? 'playlist:' : 'song:') + id;
  const pinned = (id, pl = false) => pins.has(key(id, pl));
  const order = (list, pl = false) => [...list].sort((a, b) => Number(pinned(b.id, pl)) - Number(pinned(a.id, pl)));
  const icon = (id, pl = false) =>
    pinned(id, pl)
      ? '<svg aria-label="Připnuto" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="color:var(--accent-text);vertical-align:middle;margin-right:3px"><path d="M7 2h10v2l-1 1v6l4 4v1h-7v6l-1 2-1-2v-6H4v-1l4-4V5L7 4z"/></svg>'
      : '';

  function pin(id, pl = false) {
    const k = key(id, pl);
    if (pins.has(k)) pins.delete(k); else pins.add(k);
    try { localStorage.setItem('pulse.pins', JSON.stringify([...pins])); } catch {}
    renderLibrary();
    if (mobile) renderPlaylists(); else renderSidebar();
    showToast(pins.has(k) ? 'Připnuto' : 'Odepnuto');
  }

  const norm = (s) => String(s || '').trim().normalize('NFC').toLowerCase();
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

  function similarity(a, b) {
    const bpm = +a.bpm > 0 && +b.bpm > 0 ? Math.max(0, 1 - Math.abs(a.bpm - b.bpm) / 18) : 0;
    return (
      bpm * 3 +
      (norm(a.artist) && norm(a.artist) === norm(b.artist) ? 2 : 0) +
      (norm(a.album) && norm(a.album) === norm(b.album) ? 1 : 0)
    );
  }

  function makeTrackRow(parent, s, rightHtml, onClick, small = false) {
    const row = node(parent, 'button', '', 'pulse-track-row');
    row.type = 'button';
    row.disabled = !s.audioFile;
    row.onclick = onClick;
    const sub = [s.artist || 'Neznámý interpret', s.album].filter(Boolean).join(' · ');
    row.innerHTML =
      `<div class="pulse-track-cover${small ? ' sm' : ''}">${coverHtml(s, small ? 16 : 18)}</div>` +
      `<div class="pulse-track-meta">` +
        `<div class="pulse-track-title">${escapeHtml(s.title || 'Bez názvu')}</div>` +
        `<div class="pulse-track-sub">${escapeHtml(sub)}</div>` +
      `</div>` +
      (rightHtml ? `<div class="pulse-track-right">${rightHtml}</div>` : '');
    return row;
  }

  function radio(seed) {
    const skip = new Set([seed.id, state.playingId, ...state.upNextQueue]);
    const picks = state.songs
      .filter((s) => s.audioFile && !skip.has(s.id))
      .map((s) => ({ s, score: similarity(seed, s) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);

    const root = panel('Pulse Radio');
    const hero = node(root, 'div', '', 'pulse-seed-hero');
    const cover = node(hero, 'div', '', 'pulse-seed-cover');
    cover.innerHTML = coverHtml(seed, 22);
    const meta = node(hero, 'div', '', 'pulse-seed-meta');
    node(meta, 'strong', seed.title || 'Bez názvu');
    node(meta, 'small', [seed.artist || 'Neznámý interpret', +seed.bpm > 0 ? seed.bpm + ' BPM' : ''].filter(Boolean).join(' · '));

    if (picks.length) {
      const startBtn = button(hero, 'Spustit · ' + picks.length, () => {
        dialog.close();
        if (state.playingId !== seed.id || audioEl.paused) togglePlaySong(seed.id, null);
        state.upNextQueue.push(...picks.map((x) => x.s.id));
        renderQueuePill();
        if (mobile && $('queueSheet').classList.contains('open')) renderQueueSheet();
        else if (!mobile && state.queueDrawerOpen) renderQueueDrawer();
      }, 'play');
      startBtn.className = 'btn btn-primary ' + (mobile ? 'btn-sm' : 'btn-compact');
    }

    node(
      root,
      'p',
      picks.length
        ? 'Podle podobného BPM, interpreta a alba. Skladby se zařadí do fronty za ručně vybrané.'
        : 'Zatím chybí další podobné skladby. Zkus doplnit BPM nebo interpreta.',
      'pulse-muted-note'
    );

    if (picks.length) {
      const list = node(root, 'div', '', 'pulse-track-list');
      for (const { s } of picks) {
        const badges = (+s.bpm > 0 ? `<span class="pulse-stat-pill">${escapeHtml(String(Math.round(Number(s.bpm))))} BPM</span>` : '') + svg(ICONS.play, 13);
        makeTrackRow(list, s, badges, () => { dialog.close(); togglePlaySong(s.id, null); });
      }
    }
  }

  function artist(song) {
    const targetKey = norm(song.artist);
    const label = String(song.artist || '').trim() || 'Neznámý interpret';
    const songs = state.songs.filter((s) => norm(s.artist) === targetKey);
    const root = panel(label);
    const stats = songs.map((s) => getSongStat(s.id));
    const albums = new Set(songs.map((s) => norm(s.album)).filter(Boolean));
    const totalPlays = stats.reduce((v, st) => v + st.playCount, 0);
    const totalMins = Math.round(stats.reduce((v, st) => v + st.totalSeconds, 0) / 60);
    const playable = songs.filter((s) => s.audioFile);
    const hasCustomPhoto = Boolean(getArtistPhoto(label));

    const hero = node(root, 'div', '', 'pulse-artist-hero');
    const avatarWrap = node(hero, 'div', '', 'pulse-artist-avatar');
    avatarWrap.innerHTML = artistAvatarHtml(label, songs, 30);
    const editAvatarBtn = node(avatarWrap, 'button', '');
    editAvatarBtn.type = 'button';
    editAvatarBtn.className = 'pulse-avatar-edit-btn';
    editAvatarBtn.title = 'Změnit obrázek interpreta';
    editAvatarBtn.innerHTML = svg(ICONS.camera, 16) + '<span>Foto</span>';
    editAvatarBtn.onclick = () => pickArtistPhotoFile(label, () => artist(song));

    const heroMeta = node(hero, 'div', '', 'pulse-artist-hero-meta');
    node(heroMeta, 'div', label, 'pulse-artist-hero-name');
    const pills = node(heroMeta, 'div', '', 'pulse-stat-pills');
    node(pills, 'span', songs.length + (songs.length === 1 ? ' skladba' : songs.length < 5 ? ' skladby' : ' skladeb'), 'pulse-stat-pill accent');
    if (albums.size) node(pills, 'span', albums.size + (albums.size === 1 ? ' album' : albums.size < 5 ? ' alba' : ' alb'), 'pulse-stat-pill');
    node(pills, 'span', totalPlays + '× hráno', 'pulse-stat-pill');
    node(pills, 'span', totalMins + ' min', 'pulse-stat-pill');

    const acts = node(heroMeta, 'div', '', 'pulse-actions-bar');
    if (playable.length) {
      const playAll = button(acts, 'Přehrát vše', () => {
        dialog.close();
        togglePlaySong(playable[0].id, null);
        if (playable.length > 1) {
          state.upNextQueue.unshift(...playable.slice(1).map((s) => s.id));
          renderQueuePill();
          if (mobile && $('queueSheet').classList.contains('open')) renderQueueSheet();
          else if (!mobile && state.queueDrawerOpen) renderQueueDrawer();
        }
      }, 'play');
      playAll.className = 'btn btn-primary ' + (mobile ? 'btn-sm' : 'btn-compact');
      button(acts, 'Pulse Radio', () => radio(playable[0]), 'radio');
    }
    button(acts, 'Upravit', () => bulk(songs), 'edit');
    if (hasCustomPhoto) {
      button(acts, 'Obnovit foto', () => clearArtistPhoto(label, () => artist(song)), 'trash');
    }

    node(root, 'h3', 'Skladby');
    const list = node(root, 'div', '', 'pulse-track-list');
    for (const s of songs) {
      const st = getSongStat(s.id);
      const right =
        (+s.bpm > 0 ? `<span class="pulse-stat-pill">${escapeHtml(String(Math.round(Number(s.bpm))))} BPM</span>` : '') +
        (st.playCount > 0 ? `<span class="pulse-stat-pill">${st.playCount}×</span>` : '') +
        svg(ICONS.play, 13);
      makeTrackRow(list, s, right, () => { dialog.close(); togglePlaySong(s.id, null); });
    }
  }

  function artists() {
    const groups = new Map();
    for (const song of state.songs) {
      const name = String(song.artist || '').trim().normalize('NFC');
      const k = norm(name);
      if (!groups.has(k)) groups.set(k, { name, songs: [], plays: 0 });
      const g = groups.get(k);
      g.songs.push(song);
      g.plays += getSongStat(song.id).playCount;
    }
    const all = [...groups.values()].sort((a, b) => {
      if (!a.name || !b.name) return Number(!a.name) - Number(!b.name);
      return a.name.localeCompare(b.name, 'cs', { numeric: true, sensitivity: 'base' });
    });

    const root = panel('Interpreti (' + all.length + ')');
    const q = node(root, 'input', '', 'discovery-input');
    q.type = 'search';
    q.placeholder = 'Hledat interpreta…';
    q.setAttribute('aria-label', 'Hledat interpreta');

    const grid = node(root, 'div', '', 'pulse-artist-grid');
    function draw() {
      const term = fold(q.value.trim());
      const items = all.filter((a) => fold(a.name || 'Neznámý interpret').includes(term));
      grid.replaceChildren();
      if (!items.length) {
        grid.className = '';
        node(grid, 'div', 'Žádný interpret neodpovídá hledání.', 'pulse-empty-note');
        return;
      }
      grid.className = 'pulse-artist-grid';
      for (const a of items) {
        const label = a.name || 'Neznámý interpret';
        const best = bestArtistSong(a.songs);
        const card = node(grid, 'button', '', 'pulse-artist-card');
        card.type = 'button';
        card.onclick = () => artist(best || a.songs[0]);
        const av = node(card, 'div', '', 'pulse-artist-card-avatar');
        av.innerHTML = artistAvatarHtml(label, a.songs, 24);
        node(card, 'strong', label);
        const cnt = a.songs.length + (a.songs.length === 1 ? ' skladba' : a.songs.length < 5 ? ' skladby' : ' skladeb');
        node(card, 'small', `${cnt} · ${a.plays}×`);
      }
    }
    q.oninput = draw;
    draw();
  }

  function bulk(initial = []) {
    const root = panel('Hromadná úprava');
    const selected = new Set(initial.map((s) => s.id));
    const card = node(root, 'div', '', 'pulse-card');
    node(card, 'p', 'Vyplň jen pole, která chceš změnit u všech vybraných skladeb.', 'pulse-muted-note');

    const grid = node(card, 'div', '', 'pulse-form-grid');
    const makeField = (parent, label) => {
      const input = node(parent, 'input', '', 'discovery-input');
      input.placeholder = label;
      input.setAttribute('aria-label', label);
      return input;
    };
    const artistInput = makeField(grid, 'Nový interpret');
    const albumInput = makeField(grid, 'Nové album');
    const q = makeField(card, 'Filtrovat skladby…');

    const acts = node(card, 'div', '', 'pulse-actions-bar');
    button(acts, 'Vybrat zobrazené', () => { for (const s of visible()) selected.add(s.id); draw(); });
    button(acts, 'Zrušit výběr', () => { selected.clear(); draw(); });
    const save = button(acts, 'Uložit', async () => {
      const payload = {};
      if (artistInput.value.trim()) payload.artist = artistInput.value.trim();
      if (albumInput.value.trim()) payload.album = albumInput.value.trim();
      if (!Object.keys(payload).length) { status.textContent = 'Vyplň interpreta nebo album.'; return; }
      if (!confirm('Upravit ' + selected.size + ' skladeb? ' + Object.values(payload).join(' · '))) return;
      const ids = [...selected];
      root.inert = true;
      for (const id of ids) {
        try {
          const r = await fetch('/api/songs/' + encodeURIComponent(id), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!r.ok) throw Error();
          const s = state.songs.find((x) => x.id === id);
          if (s) Object.assign(s, payload);
          selected.delete(id);
        } catch {}
        status.textContent = 'Uloženo ' + (ids.length - selected.size) + ' / ' + ids.length;
      }
      root.inert = false;
      if (selected.size) status.textContent += ' · neúspěšné zůstaly vybrané';
      renderLibrary();
      renderPlayer();
      draw();
    });
    save.className = 'btn btn-primary ' + (mobile ? 'btn-sm' : 'btn-compact');
    save.style.marginLeft = 'auto';

    const status = node(root, 'div', '', 'pulse-muted-note');
    const list = node(root, 'div', '', 'discovery-list');
    const visible = () => state.songs.filter((s) => fold([s.title, s.artist, s.album].join(' ')).includes(fold(q.value)));
    const count = () => {
      save.textContent = 'Uložit (' + selected.size + ')';
      save.disabled = !selected.size;
    };
    function draw() {
      list.replaceChildren();
      for (const s of visible()) {
        const row = node(list, 'label', '', 'pulse-bulk-row');
        const check = node(row, 'input', '');
        check.type = 'checkbox';
        check.checked = selected.has(s.id);
        check.onchange = () => {
          if (check.checked) selected.add(s.id); else selected.delete(s.id);
          count();
        };
        const cover = node(row, 'div', '', 'pulse-track-cover sm');
        cover.innerHTML = coverHtml(s, 15);
        const meta = node(row, 'div', '', 'pulse-track-meta');
        node(meta, 'div', s.title || 'Bez názvu', 'pulse-track-title');
        node(meta, 'div', [s.artist || 'Neznámý interpret', s.album].filter(Boolean).join(' · '), 'pulse-track-sub');
      }
      count();
    }
    q.oninput = draw;
    draw();
  }

  function actions(id, pl) {
    const item = (pl ? state.playlists : state.songs).find((s) => s.id === id);
    if (!item) return;
    const root = panel(pl ? item.name : item.title);
    const hero = node(root, 'div', '', 'pulse-seed-hero');
    const cover = node(hero, 'div', '', 'pulse-seed-cover');
    if (pl) {
      cover.innerHTML = `<div class="pulse-cover-fallback" style="background:linear-gradient(135deg,var(--accent),var(--accent2))">${svg(ICONS.list, 22)}</div>`;
    } else {
      cover.innerHTML = coverHtml(item, 22);
    }
    const meta = node(hero, 'div', '', 'pulse-seed-meta');
    node(meta, 'strong', pl ? item.name : item.title);
    node(meta, 'small', pl ? 'Playlist' : (item.artist || 'Neznámý interpret'));

    const acts = node(root, 'div', '', 'pulse-actions-bar');
    button(acts, pinned(id, pl) ? 'Odepnout' : 'Připnout', () => { dialog.close(); pin(id, pl); }, 'pin');
    if (!pl && item.artist) button(acts, item.artist, () => artist(item), 'artist');
    if (!pl && item.audioFile) button(acts, 'Pulse Radio', () => radio(item), 'radio');
    button(acts, 'Hromadná úprava', () => bulk(pl ? getPlaylistSongs(id) : [item]), 'edit');
  }

  const selector = '.song-card[data-id],.song-row[data-id],.song-card[data-song-id],.song-row[data-song-id],.playlist-card[data-open-pl],.nav-item[data-playlist-id]';
  const idOf = (el) => el.dataset.songId || el.dataset.id || el.dataset.openPl || el.dataset.playlistId;
  let timer, x, y, held;
  function open(el) {
    held = el;
    actions(idOf(el), !!(el.dataset.openPl || el.dataset.playlistId));
  }
  document.addEventListener('contextmenu', (e) => {
    const el = e.target.closest(selector);
    if (!el || (!mobile && !el.dataset.playlistId)) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(timer);
    if (held !== el) open(el);
  }, true);
  document.addEventListener('pointerdown', (e) => {
    clearTimeout(timer);
    held = null;
    const el = e.target.closest(selector);
    if (!el || e.pointerType !== 'touch' || !e.isPrimary) return;
    x = e.clientX;
    y = e.clientY;
    timer = setTimeout(() => open(el), 520);
  }, true);
  document.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) clearTimeout(timer); }, true);
  for (const name of ['pointerup', 'pointercancel', 'scroll']) document.addEventListener(name, () => clearTimeout(timer), true);
  document.addEventListener('click', (e) => {
    const el = e.target.closest(selector);
    if (!el) return;
    if (el === held) { held = null; e.stopPropagation(); return; }
    if (!e.target.closest('.card-artist,.row-artist,.row-sub')) return;
    const song = state.songs.find((s) => s.id === idOf(el));
    if (song?.artist) { e.stopPropagation(); artist(song); }
  }, true);

  return { pin, pinned, order, icon, actions, radio, artist, artists, bulk, similarity };
})();
