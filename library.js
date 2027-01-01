function renderCoverHtml(song, iconSize = 36) {
  if (!showCovers()) return "";
  if (song?.coverFile) return `<img class="cover-img" loading="lazy" decoding="async" src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(getCoverVersion(song))}" alt="" />`;
  return `<div class="cover-placeholder" style="background:${song ? gradientFor(song.id) : "linear-gradient(135deg,#1e2235,#141724)"}">${ICON.music(iconSize)}</div>`;
}

function evaluateSmartRules(rules) {
  if (!rules || typeof rules !== "object") return [...state.songs];
  const artistQ = String(rules.artistQuery || "").trim().toLowerCase();
  const minPlays = Math.max(0, Number(rules.minPlays || 0));
  const minBpm = Math.max(0, Number(rules.minBpm || 0));
  const maxBpm = Math.max(0, Number(rules.maxBpm || 0));
  let list = state.songs.filter((s) => {
    if (rules.hasLyrics && !s.lyrics?.trim()) return false;
    if (artistQ && !String(s.artist || "").toLowerCase().includes(artistQ)) return false;
    if (minPlays > 0 && getSongStat(s.id).playCount < minPlays) return false;
    const sBpm = Number(s.bpm || 0);
    if (minBpm > 0 && sBpm < minBpm) return false;
    if (maxBpm > 0 && (sBpm <= 0 || sBpm > maxBpm)) return false;
    return true;
  });
  const sortBy = rules.sortBy || "newest";
  if (sortBy === "top") list.sort((a, b) => (getSongStat(b.id).totalSeconds - getSongStat(a.id).totalSeconds) || (getSongStat(b.id).playCount - getSongStat(a.id).playCount));
  else if (sortBy === "recent") list.sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
  else if (sortBy === "title") list.sort((a, b) => (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" }));
  else if (sortBy === "bpm-asc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (ba - bb) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
  });
  else if (sortBy === "bpm-desc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (bb - ba) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
  });
  const lim = Math.max(0, Number(rules.limit || 0));
  if (lim > 0) list = list.slice(0, lim);
  return list;
}

function getPlaylistSongs(plId) {
  if (!plId) return state.songs;
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl) return [];
  if (pl.smart && pl.rules) return evaluateSmartRules(pl.rules);
  if (!Array.isArray(pl.songIds)) return [];
  return pl.songIds.map((id) => songMap.get(id)).filter(Boolean);
}

function hasActiveAdvFilters() {
  const f = state.advFilters;
  if (!f) return false;
  return Boolean(f.hasLyrics || f.noLyrics || f.instrumental || f.customTranslation || f.noCover || (f.bpmMin && f.bpmMin > 0) || (f.bpmMax && f.bpmMax > 0));
}

function countActiveAdvFilters() {
  const f = state.advFilters;
  if (!f) return 0;
  let n = 0;
  if (f.hasLyrics) n++;
  if (f.noLyrics) n++;
  if (f.instrumental) n++;
  if (f.customTranslation) n++;
  if (f.noCover) n++;
  if (f.bpmMin && f.bpmMin > 0 || f.bpmMax && f.bpmMax > 0) n++;
  return n;
}

function getAdvFilterSignature() {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return "";
  return [
    f.hasLyrics ? "L" : "",
    f.noLyrics ? "NL" : "",
    f.instrumental ? "I" : "",
    f.customTranslation ? "CT" : "",
    f.noCover ? "NC" : "",
    f.bpmMin ? `>=${f.bpmMin}` : "",
    f.bpmMax ? `<=${f.bpmMax}` : "",
  ].filter(Boolean).join(",");
}

function getAdvFilterLabel() {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return "";
  const parts = [];
  if (f.hasLyrics) parts.push("S lyrics");
  if (f.noLyrics) parts.push("Bez lyrics");
  if (f.instrumental) parts.push("S instrumentálem");
  if (f.customTranslation) parts.push("S vlastním překladem");
  if (f.noCover) parts.push("Bez obalu");
  if (f.bpmMin && f.bpmMax) parts.push(`${f.bpmMin}–${f.bpmMax} BPM`);
  else if (f.bpmMin) parts.push(`≥${f.bpmMin} BPM`);
  else if (f.bpmMax) parts.push(`≤${f.bpmMax} BPM`);
  return parts.join(", ");
}

function matchesAdvFilters(s) {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return true;
  if (f.hasLyrics && !s.lyrics?.trim()) return false;
  if (f.noLyrics && s.lyrics?.trim()) return false;
  if (f.instrumental && !s.instrumentalFile) return false;
  if (f.customTranslation) {
    const hasCustom = Array.isArray(s.lyricVersions) && s.lyricVersions.some((v) => v && !v.deleted);
    if (!hasCustom) return false;
  }
  if (f.noCover && s.coverFile) return false;
  const minB = Number(f.bpmMin || 0);
  const maxB = Number(f.bpmMax || 0);
  if (minB > 0 || maxB > 0) {
    const b = getValidBpm(s);
    if (!b) return false;
    if (minB > 0 && b < minB) return false;
    if (maxB > 0 && b > maxB) return false;
  }
  return true;
}

function filteredSongs() {
  let list = [...getPlaylistSongs(state.activePlaylistId)];
  if (state.searchFilter === "lyrics") list = list.filter((s) => Boolean(s.lyrics?.trim()));
  else if (state.searchFilter === "instrumental") list = list.filter((s) => Boolean(s.instrumentalFile));
  else if (state.searchFilter === "top") list = list.filter((s) => { const st = getSongStat(s.id); return st.totalSeconds > 0 || st.playCount > 0; });
  else if (state.searchFilter === "recent") list = list.filter((s) => getSongStat(s.id).lastPlayedAt > 0);
  if (hasActiveAdvFilters()) list = list.filter(matchesAdvFilters);
  const q = state.search.trim().toLowerCase();
  if (q) list = list.filter((s) => (songSearchMap.get(s.id) || "").includes(q));
  if (state.searchFilter === "top") {
    list.sort((a, b) => {
      const sa = getSongStat(a.id), sb2 = getSongStat(b.id);
      return (sb2.totalSeconds - sa.totalSeconds) || (sb2.playCount - sa.playCount);
    });
    return list;
  }
  if (state.searchFilter === "recent") {
    list.sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
    return list;
  }
  const activePl = state.activePlaylistId ? state.playlists.find((p) => p.id === state.activePlaylistId) : null;
  if (activePl?.smart) return list;
  const sb = state.settings.sortBy || "newest";
  if (sb === "title") list.sort((a, b) => (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" }));
  else if (sb === "artist") list.sort((a, b) => (a.artist || "ž").localeCompare(b.artist || "ž", "cs", { sensitivity: "base" }) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" }));
  else if (sb === "lyrics") list.sort((a, b) => (b.lyrics?.trim() ? 1 : 0) - (a.lyrics?.trim() ? 1 : 0));
  else if (sb === "bpm-asc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (ba - bb) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
  });
  else if (sb === "bpm-desc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (bb - ba) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" });
  });
  return list;
}

// ===================== LAUNCH SPLASH, CONFIRM & CUSTOM SELECT =====================
let splashDone = false;
function dismissLaunchSplash() {
  if (splashDone) return;
  splashDone = true;
  const el = $("launchSplash");
  if (!el) return;
  if (state.settings.lightweightMode) { el.style.display = "none"; return; }
  el.classList.add("hide");
  setTimeout(() => { el.style.display = "none"; }, 380);
}
setTimeout(dismissLaunchSplash, 850);

let confirmCallback = null;
function openConfirmModal({ title, descHtml, confirmLabel = "Smazat", onConfirm }) {
  $("deleteModalTitle").textContent = title;
  $("deleteModalDesc").innerHTML = descHtml;
  $("confirmDeleteBtn").textContent = confirmLabel;
  confirmCallback = onConfirm;
  $("deleteModal").classList.add("open");
}
function closeConfirmModal() { $("deleteModal").classList.remove("open"); confirmCallback = null; }

let csTrigger = null, csOnPick = null;
function closeCustomSelectMenu() {
  $("customSelectMenu")?.classList.remove("open");
  csTrigger?.classList.remove("open");
  csTrigger = csOnPick = null;
}

function openCustomSelectMenu(triggerEl, options, currentVal, onPick) {
  const menu = $("customSelectMenu");
  if (csTrigger === triggerEl && menu.classList.contains("open")) { closeCustomSelectMenu(); return; }
  closeCustomSelectMenu();
  csTrigger = triggerEl; csOnPick = onPick;
  triggerEl.classList.add("open");
  menu.innerHTML = options.map((o) => {
    const sel = String(o.value) === String(currentVal);
    return `<button type="button" class="custom-select-opt${sel ? " selected" : ""}" data-opt-val="${escapeHtml(o.value)}">
      <div style="min-width:0;flex:1;"><div>${escapeHtml(o.label)}</div>${o.sub ? `<div class="custom-select-sub">${escapeHtml(o.sub)}</div>` : ""}</div>
      ${sel ? `<span class="custom-select-check">${ICON.check(15)}</span>` : ""}</button>`;
  }).join("");
  menu.classList.add("open");
  const r = triggerEl.getBoundingClientRect(), m = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(10, r.left + m.width > window.innerWidth - 10 ? r.right - m.width : r.left)}px`;
  menu.style.top = `${Math.max(10, r.bottom + 6 + m.height > window.innerHeight - 10 ? r.top - m.height - 6 : r.bottom + 6)}px`;
}

// ===================== RENDER: SIDEBAR, LIBRARY, DETAIL, PLAYER =====================
function renderSidebar() {
  if(state.activePlaylistId && state.artistView)setArtistView(false);
  const isRecentView = !state.activePlaylistId && !state.artistView && state.searchFilter === "recent";
  const isAllView = state.activePlaylistId === null && !state.artistView && !isRecentView;
  $("artistsNav").classList.toggle("active",state.artistView);
  $("recentNav")?.classList.toggle("active", isRecentView);
  $("allSongsCount").textContent = state.songs.length;
  $("allSongsNav").classList.toggle("active", isAllView);
  const chips = $("libraryFilterChips");
  if (chips) {
    const chipTarget = state.searchFilter;
    chips.querySelectorAll(".filter-chip").forEach((b) => {
      const act = b.dataset.filter === chipTarget;
      b.classList.toggle("active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    window.SlidingPill?.update(chips);
  }
  const nav = $("playlistNav");
  if (!state.playlists.length) {
    nav.innerHTML = `<div class="playlist-empty-hint">Zatím nemáš žádný playlist. Klikni na <strong>+</strong> nebo na ikonu stažení.</div>`;
    return;
  }
  const valid = new Set(state.songs.map((s) => s.id));
  nav.innerHTML = Discovery.order(state.playlists,true).map((pl) => {
    const isSmart = Boolean(pl.smart && pl.rules);
    const cnt = isSmart ? evaluateSmartRules(pl.rules).length : (pl.songIds || []).filter((id) => valid.has(id)).length;
    return `<div class="nav-item ${state.activePlaylistId === pl.id ? "active" : ""}" data-playlist-id="${pl.id}">
      ${isSmart ? ICON.sparkle(15) : ICON.list(15)}<span class="nav-item-name" title="${escapeHtml(pl.name)}">${Discovery.icon(pl.id,true)}${escapeHtml(pl.name)}</span>
      ${isSmart ? `<span class="smart-pl-badge">SMART</span>` : ""}
      <span class="nav-count">${cnt}</span>
      <div class="nav-actions">
        <button class="nav-action-btn" data-pl-action="${isSmart ? "edit-smart" : "rename"}" data-playlist-id="${pl.id}" title="${isSmart ? "Upravit pravidla" : "Přejmenovat"}">${ICON.edit(13)}</button>
        <button class="nav-action-btn danger" data-pl-action="delete" data-playlist-id="${pl.id}" title="Smazat">${ICON.trash(13)}</button>
      </div></div>`;
  }).join("");
}

function getValidBpm(song) {
  const raw = song?.bpm;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatBpmText(song) {
  const b = getValidBpm(song);
  return b ? `${b} BPM` : "— BPM";
}

function renderLibrary() {
  $("artistCount").textContent = new Set(state.songs.map(artistKey)).size;
  if(state.artistView){
    libraryWindow.clear();
    $("songCount").textContent=state.songs.length;
    return renderArtistDirectory();
  }
  const songs = state.searchFilter === "all" && !state.activePlaylistId ? Discovery.order(filteredSongs()) : filteredSongs();
  const activePl = state.activePlaylistId ? state.playlists.find((p) => p.id === state.activePlaylistId) : null;
  $("songCount").textContent = state.songs.length;
  const viewTitle = state.search
    ? `Výsledky hledání (${songs.length})`
    : activePl
      ? `${activePl.name} (${songs.length})`
      : state.searchFilter === "recent"
        ? `Nedávno hrané (${songs.length})`
        : state.searchFilter === "top"
          ? `Nejhranější (${songs.length})`
          : `Všechny písničky (${songs.length})`;
  $("libraryTitle").textContent = viewTitle;
  $("playPlaylistBtn").style.display = activePl && songs.some((s) => s.audioFile) ? "inline-flex" : "none";
  const viewMode = state.settings.viewMode || "grid";
  $("gridViewBtn").classList.toggle("active", viewMode === "grid");
  $("listViewBtn").classList.toggle("active", viewMode === "list");

  const container = $("songsContainer");
  if (!songs.length) libraryWindow.clear();
  if (!state.songs.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">${ICON.music(30)}</div><h2>Zatím tu nejsou žádné písničky</h2><p>Přidejte svou první písničku, volitelný cover art a lyrics.</p><button class="btn btn-primary" onclick="openAddModal()">+ Přidat první písničku</button></div>`;
    return;
  }
  if (!songs.length) {
    container.innerHTML = activePl && !state.search && state.searchFilter === "all"
      ? `<div class="empty-state"><h2>Playlist „${escapeHtml(activePl.name)}“ je prázdný</h2><p>Přetáhni sem skladby nebo je přidej přes pravé tlačítko.</p><button class="btn btn-secondary" onclick="selectPlaylist(null)">Všechny písničky</button></div>`
      : `<div class="empty-state"><h2>Nic nenalezeno</h2><p>Zadanému filtru neodpovídá žádná písnička.</p></div>`;
    return;
  }

  const useGrid = showCovers() && viewMode === "grid";
  if (useGrid) {
    libraryWindow.render(songs, useGrid, (s) => {
      const playing = state.playingId === s.id && !audioEl.paused;
      const st = getSongStat(s.id);
      const timePill = st.totalSeconds >= 60 ? `<span class="card-time-pill">${formatListenMinutes(st.totalSeconds)}</span>` : "";
      const bpmVal = getValidBpm(s);
      return `<div class="song-card ${state.selectedId === s.id ? "selected" : ""} ${state.playingId === s.id ? "playing" : ""}" data-id="${s.id}" tabindex="0" draggable="true">
        <div class="card-cover-wrap">${renderCoverHtml(s, 42)}${timePill}<div class="card-hover-overlay">
          <button type="button" class="card-more-btn" data-action="more" data-id="${s.id}" title="Další akce" aria-label="Další akce">${ICON.more(14)}</button>
          ${s.audioFile ? `<button type="button" class="card-play-btn" data-action="play" data-id="${s.id}" title="${playing ? "Pozastavit" : "Přehrát"}">${playing ? ICON.pause(18) : ICON.play(18)}</button>` : ""}
          ${bpmVal ? `<span class="card-bpm-pill">${bpmVal} BPM</span>` : ""}
        </div></div>
        <div class="card-title" title="${escapeHtml(s.title)}">${Discovery.icon(s.id)}${escapeHtml(s.title)}</div>
        <div class="card-sub-row">
          <div class="card-artist" title="${escapeHtml(s.artist || "Neznámý interpret")}">${escapeHtml(s.artist || "Neznámý interpret")}</div>
          ${state.settings.showBpmBadges && bpmVal ? `<div class="card-badges"><span class="badge bpm-badge">${bpmVal} BPM</span></div>` : ""}
        </div></div>`;
    });
  } else {
    const inPl = Boolean(activePl && !activePl.smart);
    libraryWindow.render(songs, useGrid, (s) => {
      const playing = state.playingId === s.id && !audioEl.paused;
      const st = getSongStat(s.id);
      const sub = [s.artist || "Neznámý interpret", s.album].filter(Boolean).join(" • ");
      return `<div class="song-row ${state.selectedId === s.id ? "selected" : ""} ${state.playingId === s.id ? "playing" : ""}" data-id="${s.id}" draggable="true">
        <button class="row-play-btn" data-action="play" data-id="${s.id}" ${s.audioFile ? "" : "disabled style='opacity:0.35;cursor:not-allowed;'"}>${playing ? ICON.pause(15) : ICON.play(15)}</button>
        <div class="row-cover">${renderCoverHtml(s, 20)}</div>
        <div class="row-info"><div class="row-title">${Discovery.icon(s.id)}${escapeHtml(s.title)}</div><div class="row-sub">${escapeHtml(sub)}</div></div>
        <div class="row-gap-sm">${st.totalSeconds >= 60 ? `<span class="time-stat-pill">${formatListenMinutes(st.totalSeconds)}</span>` : ""}${state.settings.showBpmBadges ? `<span class="badge bpm-badge${getValidBpm(s) ? "" : " bpm-empty"}">${escapeHtml(formatBpmText(s))}</span>` : ""}${s.lyrics?.trim() ? `<span class="badge lyrics">Lyrics</span>` : ""}${!s.audioFile ? `<span class="badge no-audio">Bez audia</span>` : ""}</div>
        <div class="row-actions">
          ${inPl ? `<button class="icon-btn danger" data-action="remove-from-pl" data-id="${s.id}" title="Odebrat z playlistu">${ICON.close(15)}</button>` : `<button class="icon-btn" data-action="add-to-pl" data-id="${s.id}" title="Přidat do playlistu">${ICON.plus(15)}</button>`}
          <button class="icon-btn" data-action="edit" data-id="${s.id}" title="Upravit">${ICON.edit(15)}</button>
          <button class="icon-btn danger" data-action="delete" data-id="${s.id}" title="Smazat">${ICON.trash(15)}</button>
        </div></div>`;
    });
  }
}

function syncLibraryCardStates() {
  if (state.artistView) return;
  const box = $("songsContainer");
  if (!box.querySelector(".song-card, .song-row")) { renderLibrary(); return; }
  const setPlayIcon = (el, playing) => {
    const btn = el?.querySelector('[data-action="play"]');
    if (!btn) return;
    const sz = el.classList.contains("song-card") ? 18 : 15;
    const want = playing ? "1" : "0";
    if (btn.dataset.playingState !== want) {
      btn.dataset.playingState = want;
      btn.title = playing ? "Pozastavit" : "Přehrát";
      btn.innerHTML = playing ? ICON.pause(sz) : ICON.play(sz);
    }
  };
  box.querySelectorAll(".song-card.selected, .song-row.selected").forEach((el) => { if (el.dataset.id !== state.selectedId) el.classList.remove("selected"); });
  box.querySelectorAll(".song-card.playing, .song-row.playing").forEach((el) => { if (el.dataset.id !== state.playingId) { el.classList.remove("playing"); setPlayIcon(el, false); } });
  if (state.selectedId) box.querySelector(`[data-id="${CSS.escape(state.selectedId)}"]`)?.classList.add("selected");
  if (state.playingId) {
    const cur = box.querySelector(`[data-id="${CSS.escape(state.playingId)}"]`);
    if (cur) { cur.classList.add("playing"); setPlayIcon(cur, !audioEl.paused); }
  }
}

function renderDetail() {
  const song = getSong(state.selectedId);
  $("detailEmpty").style.display = song ? "none" : "flex";
  $("detailContent").style.display = song ? "flex" : "none";
  if (!song) return;
  const cov = $("detailCover"), key = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
  if (cov.dataset.coverKey !== key) { cov.dataset.coverKey = key; cov.innerHTML = renderCoverHtml(song, 42); }
  $("detailTitle").textContent = getDisplaySongTitle(song);
  const st = getSongStat(song.id);
  const statStr = st.totalSeconds >= 60 ? `${formatListenMinutes(st.totalSeconds)} (${st.playCount}×)` : (st.playCount > 0 ? `${st.playCount}× přehráno` : "");
  const bpmNum = getValidBpm(song);
  const bpmStr = bpmNum ? `${song.bpmVerified ? "✓ " : ""}${bpmNum} BPM` : "— BPM";
  $("detailArtist").textContent = song.artist || "Neznámý interpret";
  $("detailAlbum").textContent = song.album || "";
  $("detailAlbum").style.display = song.album ? "block" : "none";
  const statsRow = $("detailStatsRow");
  if (statsRow) {
    const chips = [];
    if (statStr) chips.push(`<span class="detail-stat-chip">${escapeHtml(statStr)}</span>`);
    if (bpmStr) chips.push(`<span class="detail-stat-chip">${escapeHtml(bpmStr)}</span>`);
    statsRow.innerHTML = chips.join("");
    statsRow.style.display = chips.length ? "flex" : "none";
  }
  const dlBtn = $("detailDownloadBtn");
  if (dlBtn) dlBtn.style.display = song.audioFile ? "inline-flex" : "none";
  const btBtn = $("detailBpmTesterBtn");
  if (btBtn) btBtn.style.display = song.audioFile ? "flex" : "none";
  $("detailCloseMobile").style.display = window.innerWidth <= 960 ? "inline-flex" : "none";
  syncInstrumentalButtons();
  renderLyricsView(song, false);
  if (state.fsLyricsOpen) renderFsLyrics();
}

