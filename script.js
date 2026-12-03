const DEFAULT_SETTINGS = {
  lightweightMode: false, autoBackgroundLw: true, lwKeepCovers: false,
  themeMode: "color-dynamic-dark", dynamicColor: true, visualizerMode: "background",
  autoScrollLyrics: true, mediaSession: true, defaultVolume: 40,
  rememberVolume: false, rememberAudioFx: true, rememberPlaybackModes: true, rememberPlaybackState: true,
  defaultTranslationMode: "both", lastVolume: 40, lastPitch: 0, lastReverb: 0,
  lastShuffle: false, lastRepeat: "off", leftCollapsed: false, rightCollapsed: false,
  doubleClickToPlay: true, lyricsFontSize: "md", skipSeconds: 5,
  checkDuplicates: true, confirmDelete: true, sortBy: "newest", viewMode: "grid",
  lastSongId: null, lastSongTime: 0, importConvertMp3: false, importConvertJpg: false,
};

const SELECT_OPTIONS = {
  sortBy: [
    { value: "newest", label: "Nejnovější", sub: "Podle data přidání" },
    { value: "title", label: "Název A–Z", sub: "Abecedně podle názvu" },
    { value: "artist", label: "Interpret A–Z", sub: "Abecedně podle interpreta" },
    { value: "lyrics", label: "S lyrics první", sub: "Skladby s textem nahoře" },
  ],
  translateLang: [
    { value: "cs", label: "Čeština" }, { value: "sk", label: "Slovenština" }, { value: "en", label: "Angličtina" },
    { value: "de", label: "Němčina" }, { value: "es", label: "Španělština" }, { value: "fr", label: "Francouzština" },
    { value: "it", label: "Italština" }, { value: "pl", label: "Polština" }, { value: "ja", label: "Japonština" },
    { value: "ko", label: "Korejština" }, { value: "custom", label: "Jiný jazyk...", sub: "Vlastní ISO kód" },
  ],
  themeMode: [
    { value: "color-dynamic-dark", label: "Color-Dynamic-Dark", sub: "Barvy podle obalu alba" },
    { value: "dark", label: "Dark", sub: "Čistý tmavý vzhled" },
  ],
  visualizerMode: [
    { value: "background", label: "Pozadí webu" }, { value: "player", label: "Spodní lišta" },
    { value: "both", label: "Obojí" }, { value: "off", label: "Vypnuto" },
  ],
  lyricsFontSize: [{ value: "sm", label: "Malé" }, { value: "md", label: "Střední" }, { value: "lg", label: "Velké" }],
  skipSeconds: [{ value: "5", label: "5 s" }, { value: "10", label: "10 s" }, { value: "15", label: "15 s" }, { value: "30", label: "30 s" }],
  defaultTranslationMode: [
    { value: "both", label: "Obojí", sub: "Originál i překlad pod sebou" },
    { value: "only", label: "Překlad", sub: "Pouze přeložený text" },
    { value: "original", label: "Originál", sub: "Pouze původní text" },
  ],
};

const PATCH_NOTES = [
  {
    version: "Desktop v2.2",
    date: "Aktuální verze",
    items: [
      "<strong>Výkonová optimalizace frontendu i serveru:</strong> O(1) index skladeb, okamžitá aktualizace karet bez překreslování všech položek, mezipaměť Dynamic Colors, kešované gradienty a 30 FPS limit vizualizéru, <code>content-visibility: auto</code>, HTTP cache pro covery a <code>TCP_NODELAY</code> na lokálním serveru.",
      "<strong>Vylepšený Shuffle (80 % bez opakování + historie):</strong> Posledních 80 % skladeb v řadě se neopakuje a tlačítka Zpět/Další si pamatují přesnou historii přehraných skladeb v obou směrech.",
      "<strong>Opravy bugů:</strong> Opraveno zavírání custom selectu při posunu běžících lyrics a zasekávání uploadu na „Ukládám...“ během přehrávání hudby.",
    ],
  },
  {
    version: "Desktop v2.1",
    date: "Předchozí verze",
    items: [
      "<strong>Vylepšené Nastavení &amp; Lightweight režim:</strong> Přidány živé statistiky knihovny, přehled klávesových zkratek, obnovení výchozího nastavení a volby pro automatický Lightweight na pozadí i ponechání coverů v Lightweight režimu (Reverb vždy zůstává funkční).",
      "<strong>Nové QoL zkratky a ovládání:</strong> Klávesy <code>N</code>/<code>P</code> (další/předchozí), <code>S</code> (shuffle), <code>R</code> (repeat), <code>Alt+L</code> (Lightweight), <code>0</code> nebo dvojklik na posuvník pro reset Pitch/Reverb, kopírování lyrics jedním kliknutím a kliknutí na hrající skladbu v liště pro rychlý skok.",
      "<strong>Optimalizace a čistší kód:</strong> Zjednodušený a rychlejší kód HTML/CSS/JS s menším objemem bez ztráty jediné funkce.",
    ],
  },
  {
    version: "Desktop v2.0",
    date: "Předchozí verze",
    items: [
      "<strong>Stahování celých playlistů (YouTube / YT Music):</strong> Hromadný import na pozadí se čtvercovými covery 1:1, MP3 převodem a automatickými lyrics.",
      "<strong>Vlastní custom menu &amp; gradientní scrubber:</strong> Náhrada nativních rozbalovacích seznamů, plynulé animace, Launch splash, Screen Wake Lock u fullscreen lyrics a vektorové SVG ikony bez emoji.",
    ],
  },
];

const GRADIENTS = [
  "linear-gradient(135deg,#4c1d95,#1e1b4b)", "linear-gradient(135deg,#1e3a8a,#172554)",
  "linear-gradient(135deg,#701a75,#3b0764)", "linear-gradient(135deg,#0f766e,#134e4a)",
  "linear-gradient(135deg,#9f1239,#4c0519)", "linear-gradient(135deg,#3730a3,#0f172a)",
  "linear-gradient(135deg,#1d4ed8,#312e81)", "linear-gradient(135deg,#6d28d9,#0f172a)",
];

const ICON = {
  music: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  play: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  next: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.4"/></svg>`,
  plus: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  close: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  search: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  edit: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  trash: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
  check: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  list: (s = 15) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  image: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
};

const $ = (id) => document.getElementById(id);
const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
const onEnter = (id, fn) => on(id, "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fn(); } });
const audioEl = $("audioEl");
audioEl.volume = 0.4;

const loadRawLocalSettings = () => {
  try { const r = JSON.parse(localStorage.getItem("songdb_settings") || "null"); if (r && typeof r === "object") return r; } catch {}
  return {};
};

const state = {
  songs: [], playlists: [], activePlaylistId: null, playQueuePlaylistId: null,
  editingPlaylistId: null, addToPlaylistSongId: null, search: "", searchFilter: "all",
  selectedId: null, playingId: null, editingId: null, deletingId: null,
  pendingAudioFile: null, pendingCoverFile: null, removeCoverFlag: false, stagingToken: null,
  serverAvailable: false, parsedLyrics: null, renderedLyricsKey: "", activeLyricIdx: -1,
  syncMode: false, syncLines: [], syncCursor: -1, pitchSemitones: 0, reverbPercent: 0,
  shuffle: false, repeatMode: "off", loopA: null, loopB: null,
  settings: { ...DEFAULT_SETTINGS, ...loadRawLocalSettings() },
  selectedTranslateLang: "cs", translationCache: {}, activeTranslationLang: null,
  translationMode: "both", fsLyricsOpen: false, upNextQueue: [], shuffleHistory: [], shuffleCursor: -1, shuffleBags: {},
  draggingSongId: null, contextSongId: null,
};

let songMap = new Map();
const rebuildSongMap = () => { songMap = new Map(state.songs.map((s) => [s.id, s])); };

// ===================== HELPERS =====================
const escapeHtml = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const optionLabel = (group, val) => (SELECT_OPTIONS[group] || []).find((o) => String(o.value) === String(val))?.label || String(val);
const getSong = (id) => songMap.get(id) || state.songs.find((s) => s.id === id) || null;
const showCovers = () => !state.settings.lightweightMode || Boolean(state.settings.lwKeepCovers);

function gradientFor(id) {
  let h = 0;
  for (let i = 0; i < String(id || "x").length; i++) h = (h * 31 + String(id).charCodeAt(i)) | 0;
  return GRADIENTS[Math.abs(h) % GRADIENTS.length];
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
}

function formatLrcTime(sec) {
  const s = Math.max(0, isFinite(sec) ? sec : 0);
  return `[${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}.${String(Math.floor((s % 1) * 100)).padStart(2, "0")}]`;
}

function showToast(msg, isError = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (isError ? " error" : "");
  clearTimeout(t._tmr);
  t._tmr = setTimeout(() => t.classList.remove("show"), 3000);
}

function renderCoverHtml(song, iconSize = 36) {
  if (!showCovers()) return "";
  if (song?.coverFile) return `<img class="cover-img" loading="lazy" decoding="async" src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(song._ts || "")}" alt="" />`;
  return `<div class="cover-placeholder" style="background:${song ? gradientFor(song.id) : "linear-gradient(135deg,#1e2235,#141724)"}">${ICON.music(iconSize)}</div>`;
}

function getPlaylistSongs(plId) {
  if (!plId) return state.songs;
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl || !Array.isArray(pl.songIds)) return [];
  return pl.songIds.map((id) => songMap.get(id)).filter(Boolean);
}

function filteredSongs() {
  let list = [...getPlaylistSongs(state.activePlaylistId)];
  if (state.searchFilter === "lyrics") list = list.filter((s) => Boolean(s.lyrics?.trim()));
  else if (state.searchFilter === "audio") list = list.filter((s) => Boolean(s.audioFile));
  const q = state.search.trim().toLowerCase();
  if (q) list = list.filter((s) => [s.title, s.artist, s.album, s.lyrics].some((v) => String(v || "").toLowerCase().includes(q)));
  const sb = state.settings.sortBy || "newest";
  if (sb === "title") list.sort((a, b) => (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" }));
  else if (sb === "artist") list.sort((a, b) => (a.artist || "ž").localeCompare(b.artist || "ž", "cs", { sensitivity: "base" }) || (a.title || "").localeCompare(b.title || "", "cs", { sensitivity: "base" }));
  else if (sb === "lyrics") list.sort((a, b) => (b.lyrics?.trim() ? 1 : 0) - (a.lyrics?.trim() ? 1 : 0));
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
  $("allSongsCount").textContent = state.songs.length;
  $("allSongsNav").classList.toggle("active", state.activePlaylistId === null);
  const nav = $("playlistNav");
  if (!state.playlists.length) {
    nav.innerHTML = `<div class="playlist-empty-hint">Zatím nemáš žádný playlist. Klikni na <strong>+</strong> nebo na ikonu stažení.</div>`;
    return;
  }
  const valid = new Set(state.songs.map((s) => s.id));
  nav.innerHTML = state.playlists.map((pl) => {
    const cnt = (pl.songIds || []).filter((id) => valid.has(id)).length;
    return `<div class="nav-item ${state.activePlaylistId === pl.id ? "active" : ""}" data-playlist-id="${pl.id}">
      ${ICON.list(15)}<span class="nav-item-name" title="${escapeHtml(pl.name)}">${escapeHtml(pl.name)}</span>
      <span class="nav-count">${cnt}</span>
      <div class="nav-actions">
        <button class="nav-action-btn" data-pl-action="rename" data-playlist-id="${pl.id}" title="Přejmenovat">${ICON.edit(13)}</button>
        <button class="nav-action-btn danger" data-pl-action="delete" data-playlist-id="${pl.id}" title="Smazat">${ICON.trash(13)}</button>
      </div></div>`;
  }).join("");
}

function renderLibrary() {
  const songs = filteredSongs();
  const activePl = state.activePlaylistId ? state.playlists.find((p) => p.id === state.activePlaylistId) : null;
  $("songCount").textContent = state.songs.length;
  $("libraryTitle").textContent = state.search ? `Výsledky hledání (${songs.length})` : activePl ? `${activePl.name} (${songs.length})` : `Všechny písničky (${songs.length})`;
  $("playPlaylistBtn").style.display = activePl && songs.some((s) => s.audioFile) ? "inline-flex" : "none";
  const viewMode = state.settings.viewMode || "grid";
  $("gridViewBtn").classList.toggle("active", viewMode === "grid");
  $("listViewBtn").classList.toggle("active", viewMode === "list");

  const container = $("songsContainer");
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
    container.innerHTML = `<div class="songs-grid">${songs.map((s) => {
      const playing = state.playingId === s.id && !audioEl.paused;
      return `<div class="song-card ${state.selectedId === s.id ? "selected" : ""} ${state.playingId === s.id ? "playing" : ""}" data-id="${s.id}" draggable="true">
        <div class="card-cover-wrap">${renderCoverHtml(s, 42)}${s.audioFile ? `<button class="card-play-btn" data-action="play" data-id="${s.id}" title="${playing ? "Pozastavit" : "Přehrát"}">${playing ? ICON.pause(18) : ICON.play(18)}</button>` : ""}</div>
        <div class="card-title" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</div>
        <div class="card-sub-row">
          <div class="card-artist" title="${escapeHtml(s.artist || "Neznámý interpret")}">${escapeHtml(s.artist || "Neznámý interpret")}</div>
          <div class="card-badges">${s.lyrics?.trim() ? `<span class="badge lyrics">Lyrics</span>` : ""}${!s.audioFile ? `<span class="badge no-audio">Bez audia</span>` : ""}</div>
        </div></div>`;
    }).join("")}</div>`;
  } else {
    const inPl = Boolean(activePl);
    container.innerHTML = `<div class="songs-list">${songs.map((s) => {
      const playing = state.playingId === s.id && !audioEl.paused;
      const sub = [s.artist || "Neznámý interpret", s.album].filter(Boolean).join(" • ");
      return `<div class="song-row ${state.selectedId === s.id ? "selected" : ""} ${state.playingId === s.id ? "playing" : ""}" data-id="${s.id}" draggable="true">
        <button class="row-play-btn" data-action="play" data-id="${s.id}" ${s.audioFile ? "" : "disabled style='opacity:0.35;cursor:not-allowed;'"}>${playing ? ICON.pause(15) : ICON.play(15)}</button>
        <div class="row-cover">${renderCoverHtml(s, 20)}</div>
        <div class="row-info"><div class="row-title">${escapeHtml(s.title)}</div><div class="row-sub">${escapeHtml(sub)}</div></div>
        <div>${s.lyrics?.trim() ? `<span class="badge lyrics">Lyrics</span>` : ""}${!s.audioFile ? `<span class="badge no-audio">Bez audia</span>` : ""}</div>
        <div class="row-actions">
          ${inPl ? `<button class="icon-btn danger" data-action="remove-from-pl" data-id="${s.id}" title="Odebrat z playlistu">${ICON.close(15)}</button>` : `<button class="icon-btn" data-action="add-to-pl" data-id="${s.id}" title="Přidat do playlistu">${ICON.plus(15)}</button>`}
          <button class="icon-btn" data-action="edit" data-id="${s.id}" title="Upravit">${ICON.edit(15)}</button>
          <button class="icon-btn danger" data-action="delete" data-id="${s.id}" title="Smazat">${ICON.trash(15)}</button>
        </div></div>`;
    }).join("")}</div>`;
  }
}

function syncLibraryCardStates() {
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
  const cov = $("detailCover"), key = `${song.id}::${song.coverFile || ""}::${song._ts || ""}::${showCovers() ? 1 : 0}`;
  if (cov.dataset.coverKey !== key) { cov.dataset.coverKey = key; cov.innerHTML = renderCoverHtml(song, 34); }
  $("detailTitle").textContent = song.title || "Bez názvu";
  $("detailArtist").textContent = song.artist || "Neznámý interpret";
  $("detailAlbum").textContent = song.album || "";
  $("detailAlbum").style.display = song.album ? "block" : "none";
  $("detailCloseMobile").style.display = window.innerWidth <= 960 ? "inline-flex" : "none";
  renderLyricsView(song, false);
  if (state.fsLyricsOpen) renderFsLyrics();
}

function renderPlayer() {
  const song = getSong(state.playingId), hasAudio = Boolean(song?.audioFile);
  $("playPauseBtn").disabled = $("seekBar").disabled = $("abLoopBtn").disabled = !hasAudio;
  const qLen = getPlaylistSongs(state.playQueuePlaylistId).filter((s) => s.audioFile).length;
  $("prevBtn").disabled = $("nextBtn").disabled = qLen < 2;
  $("shuffleBtn").classList.toggle("active", state.shuffle);
  $("repeatBtn").classList.toggle("active", state.repeatMode !== "off");
  $("repeatBtn").classList.toggle("repeat-one", state.repeatMode === "one");
  $("repeatBtn").title = { off: "Opakování (Vypnuto)", all: "Opakování (Vše)", one: "Opakování (1 písnička)" }[state.repeatMode];
  renderAbLoop();

  const cov = $("playerCover"), playing = hasAudio && !audioEl.paused;
  if (!song) {
    cov.dataset.coverKey = ""; cov.innerHTML = renderCoverHtml(null, 22);
    $("playerTitle").textContent = "Nic nehraje"; $("playerArtist").textContent = "Vyberte písničku";
  } else {
    const key = `${song.id}::${song.coverFile || ""}::${song._ts || ""}::${showCovers() ? 1 : 0}`;
    if (cov.dataset.coverKey !== key) { cov.dataset.coverKey = key; cov.innerHTML = renderCoverHtml(song, 22); }
    $("playerTitle").textContent = song.title; $("playerArtist").textContent = song.artist || "Neznámý interpret";
  }
  $("playIcon").style.display = $("fsPlayIcon").style.display = playing ? "none" : "";
  $("pauseIcon").style.display = $("fsPauseIcon").style.display = playing ? "" : "none";
  if (state.fsLyricsOpen) renderFsLyrics();
}

// ===================== LYRICS, SYNC & TRANSLATION =====================
function parseLyrics(rawText) {
  const timeRe = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g, metaRe = /^\[(ti|ar|al|by|length|re|ve):.*\]$/i, offRe = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
  let offset = 0, hasTime = false, lastFirst = -1;
  const passes = [[]], plain = [];
  for (const raw of String(rawText || "").replace(/\r\n/g, "\n").split("\n")) {
    const tr = raw.trim(), om = tr.match(offRe);
    if (om) { offset = Number(om[1]) / 1000; continue; }
    if (metaRe.test(tr)) continue;
    const ms = [...raw.matchAll(timeRe)];
    if (ms.length) {
      hasTime = true;
      const text = raw.replace(timeRe, "").trim();
      const times = ms.map((m) => Math.max(0, +m[1] * 60 + +m[2] + (+(m[3] || 0)) / Math.pow(10, (m[3] || "0").length) + offset));
      if (lastFirst >= 0 && times[0] + 15 < lastFirst && passes[passes.length - 1].length >= 4) passes.push([]);
      lastFirst = times[0];
      if (text) times.forEach((t) => passes[passes.length - 1].push({ text, time: t, isEmpty: false }));
    } else plain.push({ text: tr, time: null, isEmpty: !tr });
  }
  if (hasTime) {
    const primary = passes[0]; let all = [...primary];
    for (let p = 1; p < passes.length; p++) {
      const pass = passes[p]; if (!pass.length) continue;
      if (pass.length >= 4 && primary.length >= 4 && pass.filter((x) => primary.some((b) => Math.abs(b.time - x.time) <= 1.5)).length / pass.length >= 0.45) continue;
      all = all.concat(pass);
    }
    all.sort((a, b) => a.time - b.time);
    const dedup = [];
    for (const it of all) {
      const prev = dedup[dedup.length - 1];
      if (!prev || Math.abs(prev.time - it.time) > 0.5 || prev.text.toLowerCase() !== it.text.toLowerCase()) dedup.push(it);
    }
    return { mode: "lrc", lines: dedup };
  }
  const ne = plain.filter((l) => !l.isEmpty);
  if (ne.length >= 8 && ne.length % 2 === 0) {
    const half = ne.length / 2;
    if (ne.slice(0, half).filter((l, i) => l.text.toLowerCase() === ne[i + half].text.toLowerCase()).length / half >= 0.8) {
      const out = []; let seen = 0;
      for (const l of plain) { out.push(l); if (!l.isEmpty && ++seen >= half) break; }
      return { mode: "plain", lines: out };
    }
  }
  return { mode: "plain", lines: plain };
}

function computeAutoTimes(lines, dur) {
  if (!isFinite(dur) || dur <= 0) return null;
  const sm = Math.min(8, dur * 0.04), em = Math.min(6, dur * 0.03), usable = Math.max(1, dur - sm - em);
  const w = lines.map((l) => (l.isEmpty ? 10 : Math.max(14, l.text.length))), tot = w.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return lines.map((_, i) => { const t = sm + (acc / tot) * usable; acc += w[i]; return t; });
}

const findNextNonEmpty = (lines, from) => lines.findIndex((l, i) => i >= from && !l.isEmpty);
const trCacheKey = (song, lang) => `${song.id}::${lang}::${song.lyrics || ""}`;
function getSelectedTranslateLang() {
  if (state.selectedTranslateLang === "custom") {
    const r = ($("customLangInput")?.value || "").trim().toLowerCase();
    return /^[a-z]{2,5}(-[a-z]{2,4})?$/.test(r) ? r : "";
  }
  return state.selectedTranslateLang || "cs";
}

async function fetchLyricsTranslation(song, target) {
  const parsed = state.parsedLyrics && state.selectedId === song.id ? state.parsedLyrics : parseLyrics(song.lyrics);
  const idxMap = [], texts = [];
  parsed.lines.forEach((l, i) => { if (!l.isEmpty) { idxMap.push(i); texts.push(l.text); } });
  if (!texts.length) return null;
  const res = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songId: song.id, source: "auto", target, lines: texts }) });
  if (!res.ok) throw new Error("Překlad se nezdařil");
  const tr = (await res.json()).lines || [];
  const full = new Array(parsed.lines.length).fill("");
  idxMap.forEach((li, k) => { full[li] = tr[k] ?? parsed.lines[li].text; });
  return full;
}

async function translateCurrentLyrics() {
  const song = getSong(state.selectedId);
  if (!song?.lyrics?.trim()) return;
  if (!state.serverAvailable) return showToast("Pro překlad spusťte server přes spustit.bat.", true);
  const lang = getSelectedTranslateLang();
  if (!lang) { showToast("Zadej platný kód jazyka (např. de, es, pl).", true); $("customLangInput")?.focus(); return; }
  const ck = trCacheKey(song, lang);
  if (state.translationCache[ck]) {
    state.activeTranslationLang = lang; state.translationMode = state.settings.defaultTranslationMode || "both";
    renderLyricsView(song, true); if (state.fsLyricsOpen) renderFsLyrics(true); return;
  }
  const btn = $("translateBtn"); btn.disabled = true; btn.textContent = "Překládám...";
  try {
    const full = await fetchLyricsTranslation(song, lang);
    if (full) {
      state.translationCache[ck] = full; state.activeTranslationLang = lang;
      state.translationMode = state.settings.defaultTranslationMode || "both";
      renderLyricsView(song, true); if (state.fsLyricsOpen) renderFsLyrics(true);
      showToast("Lyrics přeloženy");
    }
  } catch (e) { showToast(e.message || "Chyba při překladu", true); }
  finally { btn.disabled = false; btn.textContent = "Přeložit"; }
}

let autoTrKey = "", autoTrTimer = null;
function scheduleAutoTranslate(song) {
  if (!song?.lyrics?.trim() || !state.serverAvailable || !state.activeTranslationLang || state.translationMode === "original") return;
  const ck = trCacheKey(song, state.activeTranslationLang);
  if (state.translationCache[ck] || autoTrKey === ck) return;
  clearTimeout(autoTrTimer);
  const run = () => {
    autoTrTimer = setTimeout(async () => {
      if ((state.playingId || state.selectedId) !== song.id || state.translationCache[ck] || autoTrKey === ck) return;
      autoTrKey = ck;
      try {
        const full = await fetchLyricsTranslation(song, state.activeTranslationLang);
        if (full) {
          state.translationCache[ck] = full;
          if ((state.playingId || state.selectedId) === song.id) { renderLyricsView(song, true); if (state.fsLyricsOpen) renderFsLyrics(true); }
        }
      } catch {} finally { if (autoTrKey === ck) autoTrKey = ""; }
    }, 450);
  };
  if (state.playingId === song.id && audioEl.readyState < 3) audioEl.addEventListener(audioEl.paused ? "playing" : "canplay", run, { once: true });
  else run();
}

function renderLyricsView(song, force = false) {
  const el = $("detailLyrics"), badge = $("syncBadge"), syncBtn = $("syncLyricsBtn"), copyBtn = $("copyLyricsBtn"), bar = $("syncToolbar"), trBar = $("translateBar"), trModes = $("translateModes");
  if (!song?.lyrics?.trim()) {
    state.parsedLyrics = null; state.renderedLyricsKey = ""; state.activeLyricIdx = -1;
    badge.style.display = syncBtn.style.display = copyBtn.style.display = "none";
    bar.classList.remove("active"); trBar.classList.remove("visible");
    el.innerHTML = `<div class="lyrics-empty">Tato písnička zatím nemá zadaný text.<div style="margin-top:12px;"><button type="button" class="btn btn-secondary btn-compact" onclick="findLyricsForSelectedSong()">${ICON.search(14)}<span>Najít lyrics automaticky</span></button></div></div>`;
    return;
  }
  copyBtn.style.display = "inline-flex";
  if (state.syncMode) {
    badge.style.display = "inline-flex"; badge.className = "sync-badge auto"; badge.textContent = "●";
    syncBtn.style.display = "none"; trBar.classList.remove("visible"); bar.classList.add("active");
    el.innerHTML = state.syncLines.map((l, i) => l.isEmpty ? `<div class="lyric-gap"></div>` : `<div class="lyric-line ${i === state.syncCursor ? "sync-next" : l.time !== null ? "past" : ""}" data-lyric-idx="${i}"><span>${escapeHtml(l.text)}</span><span class="lyric-time">${l.time !== null ? formatTime(l.time) : "--:--"}</span></div>`).join("");
    el.querySelector(`[data-lyric-idx="${state.syncCursor >= 0 ? state.syncCursor : state.activeLyricIdx}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  bar.classList.remove("active"); trBar.classList.add("visible");
  const lang = getSelectedTranslateLang(), cached = lang ? state.translationCache[trCacheKey(song, lang)] : null;
  const showTr = Boolean(cached && state.activeTranslationLang === lang && state.translationMode !== "original");
  trModes.classList.toggle("visible", Boolean(cached && state.activeTranslationLang === lang));
  trModes.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.trMode === state.translationMode));

  const key = `${song.id}::${song.lyrics}::${showTr ? `${lang}:${state.translationMode}` : "orig"}`;
  if (force || state.renderedLyricsKey !== key) {
    state.parsedLyrics = parseLyrics(song.lyrics); state.renderedLyricsKey = key; state.activeLyricIdx = -1;
    const isLrc = state.parsedLyrics.mode === "lrc";
    badge.style.display = "inline-flex"; badge.className = "sync-badge " + (isLrc ? "synced" : "auto");
    badge.innerHTML = isLrc ? ICON.check(14) : ICON.close(14);
    badge.title = isLrc ? "Synchronizované LRC lyrics" : "Auto-odhad času";
    syncBtn.style.display = song.audioFile ? "inline-flex" : "none";
    syncBtn.textContent = isLrc ? "Přesync" : "Synchronizovat";
    el.innerHTML = state.parsedLyrics.lines.map((l, i) => {
      if (l.isEmpty) return `<div class="lyric-gap"></div>`;
      const tt = l.time !== null ? `<span class="lyric-time">${formatTime(l.time)}</span>` : "";
      if (showTr && cached[i]) return state.translationMode === "only"
        ? `<div class="lyric-line" data-lyric-idx="${i}"><span>${escapeHtml(cached[i])}</span>${tt}</div>`
        : `<div class="lyric-line" data-lyric-idx="${i}"><div class="lyric-text-wrap"><span>${escapeHtml(l.text)}</span><span class="lyric-sub">${escapeHtml(cached[i])}</span></div>${tt}</div>`;
      return `<div class="lyric-line" data-lyric-idx="${i}"><span>${escapeHtml(l.text)}</span>${tt}</div>`;
    }).join("");
    cachedDetailLyricNodes = Array.from(el.querySelectorAll(".lyric-line"));
  }
  updateActiveLyric(false);
}

let cachedAutoTimesKey = "", cachedAutoTimes = null, cachedDetailLyricNodes = [], cachedFsLyricNodes = [];
function getCachedAutoTimes(lines, dur) {
  if (!isFinite(dur) || dur <= 0) return null;
  const k = `${state.renderedLyricsKey}::${Math.round(dur)}`;
  if (k !== cachedAutoTimesKey) { cachedAutoTimesKey = k; cachedAutoTimes = computeAutoTimes(lines, dur); }
  return cachedAutoTimes;
}

function updateActiveLyric(scroll = true) {
  if (state.syncMode || !state.parsedLyrics) return;
  const song = getSong(state.selectedId);
  if (!song || state.playingId !== song.id) {
    if (state.activeLyricIdx !== -1) { state.activeLyricIdx = -1; (cachedDetailLyricNodes.length ? cachedDetailLyricNodes : $("detailLyrics").querySelectorAll(".lyric-line")).forEach((n) => n.classList.remove("active", "past")); }
    return;
  }
  const lines = state.parsedLyrics.lines, t = audioEl.currentTime; let idx = -1;
  if (state.parsedLyrics.mode === "lrc") {
    for (let i = 0; i < lines.length; i++) if (!lines[i].isEmpty && lines[i].time !== null && lines[i].time <= t + 0.08) idx = i;
  } else {
    const auto = getCachedAutoTimes(lines, audioEl.duration);
    if (auto) for (let i = 0; i < lines.length; i++) if (!lines[i].isEmpty && auto[i] <= t) idx = i;
  }
  if (idx === state.activeLyricIdx) return;
  state.activeLyricIdx = idx;
  const nodes = cachedDetailLyricNodes.length ? cachedDetailLyricNodes : $("detailLyrics").querySelectorAll(".lyric-line");
  let activeEl = null;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], li = +n.dataset.lyricIdx, isAct = li === idx;
    n.classList.toggle("active", isAct); n.classList.toggle("past", idx >= 0 && li < idx);
    if (isAct) activeEl = n;
  }
  if (scroll && state.settings.autoScrollLyrics && activeEl && idx >= 0) {
    const box = $("detailLyrics"), br = box.getBoundingClientRect(), er = activeEl.getBoundingClientRect();
    box.scrollTo({ top: Math.max(0, box.scrollTop + (er.top - br.top) - (box.clientHeight - er.height) / 2), behavior: state.settings.lightweightMode ? "auto" : "smooth" });
  }
  if (state.fsLyricsOpen) syncFsActiveLyric(idx, scroll);
}

function seekToLyricIndex(idx) {
  const song = getSong(state.playingId || state.selectedId);
  if (!song?.audioFile || !state.parsedLyrics) return;
  const line = state.parsedLyrics.lines[idx];
  let t = state.parsedLyrics.mode === "lrc" && line?.time !== null ? line.time : computeAutoTimes(state.parsedLyrics.lines, audioEl.duration)?.[idx] ?? null;
  if (t === null) return;
  ensureAudioGraph();
  if (state.playingId !== song.id) {
    state.playingId = song.id; audioEl.src = song.audioFile;
    audioEl.addEventListener("loadedmetadata", () => { audioEl.currentTime = t; audioEl.play().catch(() => {}); }, { once: true });
    audioEl.load();
  } else {
    audioEl.currentTime = t; if (audioEl.paused) audioEl.play().catch(() => {});
  }
  updateActiveLyric(true); syncLibraryCardStates(); renderDetail(); renderPlayer();
}

function startSyncMode() {
  const song = getSong(state.selectedId);
  if (!song?.audioFile || !song?.lyrics?.trim()) return showToast("Pro synchronizaci je potřeba audio i text.", true);
  state.syncLines = parseLyrics(song.lyrics).lines.map((l) => ({ text: l.text, time: null, isEmpty: l.isEmpty }));
  state.syncCursor = findNextNonEmpty(state.syncLines, 0); state.activeLyricIdx = -1; state.syncMode = true;
  if (state.playingId !== song.id) { state.playingId = song.id; audioEl.src = song.audioFile; }
  audioEl.currentTime = 0; audioEl.play().catch(() => {});
  renderLyricsView(song, true); renderPlayer();
  showToast("Písnička hraje — mačkej Mezerník na začátku každého řádku");
}

function stampNextSyncLine() {
  if (!state.syncMode || state.syncCursor < 0) return;
  state.syncLines[state.syncCursor].time = audioEl.currentTime;
  state.activeLyricIdx = state.syncCursor;
  state.syncCursor = findNextNonEmpty(state.syncLines, state.syncCursor + 1);
  renderLyricsView(getSong(state.selectedId), true);
  if (state.syncCursor < 0) showToast("Všechny řádky označeny — klikni na Uložit sync");
}

function undoSyncLine() {
  if (!state.syncMode) return;
  const from = state.syncCursor >= 0 ? state.syncCursor - 1 : state.syncLines.length - 1;
  for (let i = from; i >= 0; i--) {
    if (!state.syncLines[i].isEmpty && state.syncLines[i].time !== null) {
      audioEl.currentTime = Math.max(0, state.syncLines[i].time - 2);
      state.syncLines[i].time = null; state.syncCursor = i; state.activeLyricIdx = -1;
      renderLyricsView(getSong(state.selectedId), true); return;
    }
  }
}

async function saveSyncMode() {
  const song = getSong(state.selectedId); if (!state.syncMode || !song) return;
  const lyrics = state.syncLines.map((l) => (l.isEmpty ? "" : l.time !== null ? `${formatLrcTime(l.time)} ${l.text}` : l.text)).join("\n");
  try {
    const res = await fetch(`/api/songs/${song.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lyrics }) });
    if (!res.ok) throw new Error();
    const upd = await res.json(); upd._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === upd.id); if (idx >= 0) state.songs[idx] = upd;
    state.syncMode = false; state.renderedLyricsKey = ""; renderLyricsView(upd, true); showToast("Synchronizace lyrics uložena");
  } catch { showToast("Nepodařilo se uložit synchronizaci", true); }
}

function cancelSyncMode() {
  if (!state.syncMode) return;
  state.syncMode = false; state.renderedLyricsKey = "";
  const s = getSong(state.selectedId); if (s) renderLyricsView(s, true);
}

// ===================== FULLSCREEN LYRICS + WAKE LOCK =====================
let fsRenderedKey = "", fsLastSongId = null, fsWakeLock = null;
async function setWakeLock(onFlag) {
  try {
    if (onFlag && "wakeLock" in navigator && !fsWakeLock) {
      fsWakeLock = await navigator.wakeLock.request("screen");
      fsWakeLock.addEventListener("release", () => { fsWakeLock = null; });
    } else if (!onFlag && fsWakeLock) { fsWakeLock.release().catch(() => {}); fsWakeLock = null; }
  } catch {}
}

function renderFsLyrics(force = false) {
  const song = getSong(state.playingId || state.selectedId);
  if (!song) return;
  const changed = fsLastSongId !== song.id; fsLastSongId = song.id;
  if (state.playingId && state.selectedId !== state.playingId) { state.selectedId = state.playingId; renderLyricsView(song, false); }
  if (state.activeTranslationLang && state.translationMode !== "original") scheduleAutoTranslate(song);

  $("fsTitle").textContent = song.title || "Bez názvu";
  $("fsArtist").textContent = song.artist || "Neznámý interpret";
  $("fsBgCover").style.backgroundImage = song.coverFile && !state.settings.lightweightMode ? `url("${song.coverFile}?v=${encodeURIComponent(song._ts || "")}")` : "none";
  const mc = $("fsCoverMini"), mk = `${song.id}::${song.coverFile || ""}::${song._ts || ""}::${showCovers() ? 1 : 0}`;
  if (mc.dataset.coverKey !== mk) { mc.dataset.coverKey = mk; mc.innerHTML = renderCoverHtml(song, 20); }

  const lang = state.activeTranslationLang || getSelectedTranslateLang(), cached = lang ? state.translationCache[trCacheKey(song, lang)] : null;
  const showTr = Boolean(cached && state.activeTranslationLang === lang && state.translationMode !== "original");
  const key = `${song.id}::${song.lyrics || ""}::${showTr ? `${lang}:${state.translationMode}` : "orig"}`;
  if (force || fsRenderedKey !== key) {
    fsRenderedKey = key;
    if (!song.lyrics?.trim()) $("fsLyricsContent").innerHTML = `<div class="fs-lyric-line" style="cursor:default;">Tato písnička zatím nemá lyrics.</div>`;
    else {
      const parsed = state.parsedLyrics && state.selectedId === song.id ? state.parsedLyrics : parseLyrics(song.lyrics);
      $("fsLyricsContent").innerHTML = parsed.lines.map((l, i) => l.isEmpty ? `<div class="fs-lyric-gap"></div>` :
        showTr && cached[i] ? (state.translationMode === "only" ? `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(cached[i])}</div>` : `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(l.text)}<span class="fs-lyric-sub">${escapeHtml(cached[i])}</span></div>`) :
        `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(l.text)}</div>`).join("");
    }
    if (changed) $("fsLyricsScroll").scrollTop = 0;
    cachedFsLyricNodes = Array.from($("fsLyricsContent").querySelectorAll(".fs-lyric-line[data-fs-idx]"));
  }
  syncFsActiveLyric(state.activeLyricIdx, false);
  updateSeekUI(); syncVolumeUI(audioEl.muted ? 0 : audioEl.volume);
}

function syncFsActiveLyric(idx, scroll = true) {
  if (!state.fsLyricsOpen) return;
  const nodes = cachedFsLyricNodes.length ? cachedFsLyricNodes : $("fsLyricsContent").querySelectorAll(".fs-lyric-line[data-fs-idx]");
  let activeEl = null;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], li = +n.dataset.fsIdx, isAct = li === idx;
    n.classList.toggle("active", isAct); n.classList.toggle("past", idx >= 0 && li < idx);
    if (isAct) activeEl = n;
  }
  if (scroll && state.settings.autoScrollLyrics && activeEl && idx >= 0) {
    const box = $("fsLyricsScroll"), br = box.getBoundingClientRect(), er = activeEl.getBoundingClientRect();
    box.scrollTo({ top: Math.max(0, box.scrollTop + (er.top - br.top) - (box.clientHeight - er.height) / 2), behavior: state.settings.lightweightMode ? "auto" : "smooth" });
  }
}

function openFsLyrics() {
  const song = getSong(state.playingId || state.selectedId);
  if (!song) return showToast("Nejprve vyber písničku.", true);
  state.fsLyricsOpen = true; $("fsLyricsOverlay").classList.add("open"); setWakeLock(true);
  applyDynamicColor(song); renderFsLyrics(true); syncFsActiveLyric(state.activeLyricIdx, true);
  if (!audioEl.paused && !state.settings.lightweightMode) { ensureAudioGraph(); startLyricLoop(); }
}

function closeFsLyrics() {
  if (!state.fsLyricsOpen) return;
  state.fsLyricsOpen = false; $("fsLyricsOverlay").classList.remove("open"); setWakeLock(false);
  releaseCanvas("fsVisualizerCanvas");
}

// ===================== PLAYBACK, SHUFFLE, QUEUE & A-B LOOP =====================
function selectSong(id, openMobile = false) {
  if (state.syncMode && id !== state.selectedId) cancelSyncMode();
  state.selectedId = id;
  if (openMobile && window.innerWidth <= 960) $("detailPane").classList.add("mobile-open");
  if (!state.playingId) applyDynamicColor(getSong(id));
  syncLibraryCardStates(); renderDetail();
}

function randInt(max) {
  if (max <= 1) return 0;
  if (window.crypto?.getRandomValues) {
    const buf = new Uint32Array(1), lim = Math.floor(0x100000000 / max) * max;
    let r = 0;
    do { window.crypto.getRandomValues(buf); r = buf[0]; } while (r >= lim);
    return r % max;
  }
  return Math.floor(Math.random() * max);
}

const getShuffleQueueKey = () => state.playQueuePlaylistId || "__all__";

function persistShuffleState() {
  try {
    const maxH = Math.max(500, state.songs.length * 2);
    const hist = state.shuffleHistory.slice(-maxH);
    const shift = state.shuffleHistory.length - hist.length;
    const cur = Math.max(-1, Math.min(hist.length - 1, state.shuffleCursor - shift));
    localStorage.setItem("songdb_shuffle_state", JSON.stringify({ history: hist, cursor: cur, bags: state.shuffleBags }));
  } catch {}
}

function restoreShuffleState() {
  try {
    const raw = JSON.parse(localStorage.getItem("songdb_shuffle_state") || "null");
    if (!raw || typeof raw !== "object") return;
    if (Array.isArray(raw.history)) {
      const valid = raw.history.filter((id) => songMap.has(id));
      state.shuffleHistory = valid;
      const c = Number(raw.cursor);
      state.shuffleCursor = valid.length ? (isFinite(c) && c >= 0 ? Math.min(valid.length - 1, c) : valid.length - 1) : -1;
    }
    if (raw.bags && typeof raw.bags === "object") {
      const cleaned = {};
      for (const [k, arr] of Object.entries(raw.bags)) {
        if (Array.isArray(arr)) cleaned[k] = arr.filter((id) => songMap.has(id));
      }
      state.shuffleBags = cleaned;
    }
  } catch {}
}

function markPlayedInShuffleBag(id, qKey = getShuffleQueueKey()) {
  if (!id) return;
  const cur = Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : [];
  if (!cur.includes(id)) {
    cur.push(id);
    state.shuffleBags[qKey] = cur;
  }
}

function recordShuffleHistory(id) {
  if (!id) return;
  markPlayedInShuffleBag(id);
  if (state.shuffleCursor >= 0 && state.shuffleHistory[state.shuffleCursor] === id) { persistShuffleState(); return; }
  if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
    state.shuffleHistory = state.shuffleHistory.slice(0, state.shuffleCursor + 1);
  }
  state.shuffleHistory.push(id);
  const maxHist = Math.max(500, state.songs.length * 2);
  if (state.shuffleHistory.length > maxHist) state.shuffleHistory.splice(0, state.shuffleHistory.length - maxHist);
  state.shuffleCursor = state.shuffleHistory.length - 1;
  persistShuffleState();
}

function ensureCurrentInShuffleHistory() {
  if (state.playingId && (state.shuffleCursor < 0 || state.shuffleHistory[state.shuffleCursor] !== state.playingId)) {
    recordShuffleHistory(state.playingId);
  }
}

// 100% Full-Cycle Shuffle Bag + 80% Cross-Cycle Cooldown (every song plays once per cycle, zero starvation, persisted across reloads)
function pickNextShuffleSong(playable) {
  const n = playable.length;
  if (n <= 1) return playable[0] || null;
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  const bagPlayed = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
  if (state.playingId && playableIds.has(state.playingId)) bagPlayed.add(state.playingId);

  let unplayed = playable.filter((s) => !bagPlayed.has(s.id));
  if (!unplayed.length) {
    // Completed a full 100% pass of all playable songs -> start a fresh cycle!
    bagPlayed.clear();
    state.shuffleBags[qKey] = [];
    unplayed = playable;
  }

  // Enforce at least 80% cooldown even across cycle boundaries
  const noRepeatWindow = Math.min(n - 1, Math.max(1, Math.floor(n * 0.8)));
  const recent = new Set();
  if (state.playingId && playableIds.has(state.playingId)) recent.add(state.playingId);
  const startIdx = state.shuffleCursor >= 0 ? Math.min(state.shuffleCursor, state.shuffleHistory.length - 1) : state.shuffleHistory.length - 1;
  for (let i = startIdx; i >= 0 && recent.size < noRepeatWindow; i--) {
    if (playableIds.has(state.shuffleHistory[i])) recent.add(state.shuffleHistory[i]);
  }

  let cands = unplayed.filter((s) => !recent.has(s.id));
  if (!cands.length) cands = unplayed.filter((s) => s.id !== state.playingId);
  if (!cands.length) cands = playable.filter((s) => !recent.has(s.id));
  if (!cands.length) cands = playable.filter((s) => s.id !== state.playingId);
  const pool = cands.length ? cands : playable;
  const pick = pool[randInt(pool.length)];
  if (pick) {
    bagPlayed.add(pick.id);
    state.shuffleBags[qKey] = [...bagPlayed];
    persistShuffleState();
  }
  return pick;
}

function togglePlaySong(id, queuePlId = undefined, recordHistory = true) {
  const song = getSong(id);
  if (!song?.audioFile) return showToast("Tato písnička nemá audio soubor.", true);
  if (queuePlId !== undefined) state.playQueuePlaylistId = queuePlId;
  else if (state.playingId !== id) state.playQueuePlaylistId = state.activePlaylistId;

  ensureAudioGraph(); state.selectedId = id;
  if (state.playingId === id) {
    if (audioEl.paused) audioEl.play().catch(() => showToast("Nepodařilo se přehrát soubor.", true));
    else audioEl.pause();
  } else {
    state.playingId = id; state.loopA = state.loopB = null;
    if (recordHistory) recordShuffleHistory(id);
    audioEl.src = song.audioFile; setSeekProgress(0);
    audioEl.play().catch(() => showToast("Nepodařilo se přehrát soubor.", true));
    applyDynamicColor(song); updateMediaSession(song);
    if ($("detailLyrics")) $("detailLyrics").scrollTop = 0;
    if (state.activeTranslationLang && state.translationMode !== "original") scheduleAutoTranslate(song);
  }
  syncLibraryCardStates(); renderDetail(); renderPlayer();
}

function playAdjacent(step, isAutoEnd = false) {
  if (isAutoEnd && state.repeatMode === "one" && state.playingId) { audioEl.currentTime = 0; audioEl.play().catch(() => {}); return; }
  if (step > 0 && state.upNextQueue.length) {
    while (state.upNextQueue.length) {
      const s = getSong(state.upNextQueue.shift());
      if (s?.audioFile) { renderQueuePill(); togglePlaySong(s.id, state.playQueuePlaylistId); return; }
    }
    renderQueuePill();
  }
  const playable = getPlaylistSongs(state.playQueuePlaylistId).filter((s) => s.audioFile);
  if (!playable.length) return;
  if (state.shuffle && playable.length > 1) {
    ensureCurrentInShuffleHistory();
    if (step < 0) {
      for (let i = state.shuffleCursor - 1; i >= 0; i--) {
        const pid = state.shuffleHistory[i];
        if (pid && pid !== state.playingId && getSong(pid)?.audioFile) {
          state.shuffleCursor = i; persistShuffleState(); togglePlaySong(pid, state.playQueuePlaylistId, false); return;
        }
      }
      if (state.playingId && isFinite(audioEl.currentTime) && audioEl.currentTime > 2) { audioEl.currentTime = 0; updateSeekUI(); return; }
      const pick = pickNextShuffleSong(playable);
      if (pick) { state.shuffleHistory.unshift(pick.id); state.shuffleCursor = 0; persistShuffleState(); togglePlaySong(pick.id, state.playQueuePlaylistId, false); }
      return;
    }
    for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length; i++) {
      const nid = state.shuffleHistory[i];
      if (nid && nid !== state.playingId && getSong(nid)?.audioFile) {
        state.shuffleCursor = i; persistShuffleState(); togglePlaySong(nid, state.playQueuePlaylistId, false); return;
      }
    }
    const pick = pickNextShuffleSong(playable);
    if (pick) togglePlaySong(pick.id, state.playQueuePlaylistId, true);
    return;
  }
  const idx = playable.findIndex((s) => s.id === state.playingId);
  if (isAutoEnd && state.repeatMode === "off" && idx === playable.length - 1) { syncLibraryCardStates(); renderDetail(); renderPlayer(); return; }
  togglePlaySong(playable[(idx + step + playable.length) % playable.length].id, state.playQueuePlaylistId);
}

function renderQueuePill() {
  const pill = $("queuePill");
  pill.classList.toggle("visible", state.upNextQueue.length > 0);
  if (state.upNextQueue.length) pill.textContent = `Fronta: ${state.upNextQueue.length} ×`;
}

function enqueueUpNext(id) {
  const s = getSong(id);
  if (!s?.audioFile) return showToast("Písnička nemá audio soubor.", true);
  state.upNextQueue.push(id); renderQueuePill(); showToast(`Zařazeno jako další: ${s.title}`);
}

function renderAbLoop() {
  const btn = $("abLoopBtn"), bar = $("abRangeBar"), dur = audioEl.duration;
  btn.classList.remove("setting-a", "looping");
  if (state.loopA !== null && state.loopB !== null) {
    btn.classList.add("looping"); btn.textContent = "A–B";
    btn.title = `Smyčka ${formatTime(state.loopA)} – ${formatTime(state.loopB)} (kliknutím zrušíš)`;
    if (isFinite(dur) && dur > 0) { bar.style.left = `${(state.loopA / dur) * 100}%`; bar.style.width = `${Math.max(0.5, ((state.loopB - state.loopA) / dur) * 100)}%`; bar.style.display = "block"; }
  } else if (state.loopA !== null) {
    btn.classList.add("setting-a"); btn.textContent = `A ${formatTime(state.loopA)}`; bar.style.display = "none";
  } else { btn.textContent = "A–B"; bar.style.display = "none"; }
}

function handleAbLoopClick() {
  if (!state.playingId || !isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  if (state.loopA === null) { state.loopA = audioEl.currentTime; showToast(`Bod A: ${formatTime(state.loopA)}`); }
  else if (state.loopB === null) {
    let b = audioEl.currentTime; if (b < state.loopA) [state.loopA, b] = [b, state.loopA];
    state.loopB = b - state.loopA < 0.3 ? Math.min(audioEl.duration, state.loopA + 1) : b;
    audioEl.currentTime = state.loopA; startLyricLoop(); showToast(`A–B smyčka: ${formatTime(state.loopA)} – ${formatTime(state.loopB)}`);
  } else { state.loopA = state.loopB = null; showToast("A–B smyčka zrušena"); }
  renderAbLoop();
}

const enforceAbLoop = () => { if (state.loopA !== null && state.loopB !== null && audioEl.currentTime >= state.loopB) audioEl.currentTime = state.loopA; };

function setSeekProgress(pct) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  ["seekBar", "fsSeekBar"].forEach((id) => { const el = $(id); if (el) { el.value = p; el.style.setProperty("--seek-pct", `${p}%`); } });
}

function updateSeekUI() {
  if (!isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  const pct = (audioEl.currentTime / audioEl.duration) * 100, cur = formatTime(audioEl.currentTime), tot = formatTime(audioEl.duration);
  setSeekProgress(pct); $("currentTime").textContent = cur; $("totalTime").textContent = tot;
  if (state.fsLyricsOpen) { $("fsCurTime").textContent = cur; $("fsTotalTime").textContent = tot; }
}

// ===================== WEB AUDIO (PITCH, REVERB ALWAYS ON, VISUALIZER) =====================
let audioCtx = null, sourceNode = null, dryGain = null, wetGain = null, convolverNode = null, analyserNode = null, freqData = null, lyricRafId = null;

function ensureAudioGraph() {
  // Audio graph stays active in Lightweight mode so Reverb ALWAYS works!
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audioCtx = new AC(); sourceNode = audioCtx.createMediaElementSource(audioEl);
      dryGain = audioCtx.createGain(); wetGain = audioCtx.createGain();
      convolverNode = audioCtx.createConvolver();
      const len = Math.floor(audioCtx.sampleRate * 2.4), imp = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = imp.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      convolverNode.buffer = imp;
      analyserNode = audioCtx.createAnalyser(); analyserNode.fftSize = 128; analyserNode.smoothingTimeConstant = 0.8;
      freqData = new Uint8Array(analyserNode.frequencyBinCount);
      sourceNode.connect(dryGain); dryGain.connect(analyserNode);
      sourceNode.connect(convolverNode); convolverNode.connect(wetGain); wetGain.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);
      applyReverb();
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch {}
}

function applyPitchRate() {
  const st = Math.round(Number(state.pitchSemitones) || 0); state.pitchSemitones = st;
  audioEl.preservesPitch = audioEl.mozPreservesPitch = audioEl.webkitPreservesPitch = false;
  audioEl.playbackRate = Math.pow(2, st / 12);
  const lbl = `${st >= 0 ? "+" : ""}${st} st`;
  [["pitchBar", "pitchValue"], ["fsPitchBar", "fsPitchVal"]].forEach(([b, v]) => { $(b).value = st; $(v).textContent = lbl; $(v).classList.toggle("modified", st !== 0); });
}

function applyReverb() {
  const pct = Math.max(0, Math.min(100, Math.round(Number(state.reverbPercent) || 0))); state.reverbPercent = pct;
  if (dryGain && wetGain && audioCtx) {
    const wet = pct / 100;
    dryGain.gain.setTargetAtTime(1 - wet * 0.45, audioCtx.currentTime, 0.02);
    wetGain.gain.setTargetAtTime(wet * 0.9, audioCtx.currentTime, 0.02);
  }
  [["reverbBar", "reverbValue"], ["fsReverbBar", "fsReverbVal"]].forEach(([b, v]) => { $(b).value = pct; $(v).textContent = `${pct}%`; $(v).classList.toggle("modified", pct > 0); });
}

function setPitch(v) { state.pitchSemitones = +v || 0; applyPitchRate(); if (state.settings.rememberAudioFx) { state.settings.lastPitch = state.pitchSemitones; saveSettings(); } }
function setReverb(v) { if (+v > 0) ensureAudioGraph(); state.reverbPercent = +v || 0; applyReverb(); if (state.settings.rememberAudioFx) { state.settings.lastReverb = state.reverbPercent; saveSettings(); } }

function syncVolumeUI(v) {
  const pct = Math.round(v * 100), muted = audioEl.muted || pct === 0;
  $("volumeBar").value = $("fsVolumeBar").value = v;
  $("volumeLabel").textContent = $("fsVolumeVal").textContent = `${pct}%`;
  $("volIconOn").style.display = $("fsVolIconOn").style.display = muted ? "none" : "";
  $("volIconOff").style.display = $("fsVolIconOff").style.display = muted ? "" : "none";
}

let cachedRgb1 = "139, 92, 246", cachedRgb2 = "6, 182, 212", lastVizTs = 0;
const vizGradCache = new Map();
const releaseCanvas = (id) => { const c = $(id); if (c) { c.width = 0; c.height = 0; } vizGradCache.delete(id); };
const clearVisualizers = () => ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach((id) => { const c = $(id); if (c && c.width > 0) c.getContext("2d").clearRect(0, 0, c.width, c.height); });

function drawBars(id, rgb1, rgb2, barCount, gap, heightScale, alpha) {
  const c = $(id); if (!c) return;
  const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; vizGradCache.delete(id); }
  const ctx = c.getContext("2d"); ctx.clearRect(0, 0, w, h);
  let bass = 0; for (let i = 0; i < 8; i++) bass += freqData[i]; bass /= 8 * 255;
  if (id !== "visualizerCanvas") {
    const gr = Math.max(w, h) * (0.4 + bass * 0.22);
    const py = id === "fsVisualizerCanvas" ? [0.4, 0.62] : [0.95, 0.95];
    const ga = (0.12 + bass * 0.22).toFixed(3);
    [[0.26, py[0], rgb1], [0.76, py[1], rgb2]].forEach(([px, yF, rgb]) => {
      const g = ctx.createRadialGradient(w * px, h * yF, 10, w * px, h * yF, gr);
      g.addColorStop(0, `rgba(${rgb},${ga})`); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }
  const gKey = `${h}|${rgb1}|${rgb2}|${alpha}|${heightScale}`;
  let pair = vizGradCache.get(id);
  if (!pair || pair.key !== gKey) {
    const mk = (rgb) => { const g = ctx.createLinearGradient(0, h, 0, h * (1 - heightScale)); g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0.02)`); return g; };
    pair = { key: gKey, g1: mk(rgb1), g2: mk(rgb2) };
    vizGradCache.set(id, pair);
  }
  const n = Math.min(barCount, freqData.length), half = n / 2, bw = Math.max(2, (w - gap * (n - 1)) / n);
  ctx.fillStyle = pair.g1;
  for (let i = 0; i < n; i++) {
    if (i === Math.ceil(half)) ctx.fillStyle = pair.g2;
    const bh = Math.max(2, (freqData[i] / 255) * h * heightScale);
    ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
  }
}

function drawVisualizerFrame(now) {
  const mode = state.settings.visualizerMode || "background";
  if (state.settings.lightweightMode || !analyserNode || !freqData) { clearVisualizers(); return; }
  if (now - lastVizTs < 32) return;
  lastVizTs = now;
  analyserNode.getByteFrequencyData(freqData);
  if (state.fsLyricsOpen) { drawBars("fsVisualizerCanvas", cachedRgb1, cachedRgb2, 48, 8, 0.22, 0.30); return; }
  if (mode === "off") { clearVisualizers(); return; }
  if (mode === "background" || mode === "both") drawBars("bgVisualizerCanvas", cachedRgb1, cachedRgb2, 44, 8, 0.36, 0.28); else releaseCanvas("bgVisualizerCanvas");
  if (mode === "player" || mode === "both") drawBars("visualizerCanvas", cachedRgb1, cachedRgb2, 48, 3, 0.72, 0.55); else releaseCanvas("visualizerCanvas");
}

function needsRafLoop() {
  if (audioEl.paused || state.settings.lightweightMode || document.hidden) return false;
  if (state.fsLyricsOpen || (state.loopA !== null && state.loopB !== null)) return true;
  if ((state.settings.visualizerMode || "background") !== "off") return true;
  return Boolean(state.parsedLyrics && state.playingId === state.selectedId && !state.settings.rightCollapsed);
}

function startLyricLoop() {
  if (lyricRafId || !needsRafLoop()) return;
  const tick = (now) => {
    if (!needsRafLoop()) { lyricRafId = null; clearVisualizers(); return; }
    enforceAbLoop(); updateActiveLyric(true); drawVisualizerFrame(now);
    lyricRafId = requestAnimationFrame(tick);
  };
  lyricRafId = requestAnimationFrame(tick);
}

// ===================== COLOR-DYNAMIC-DARK THEME & MEDIA SESSION =====================
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = ((max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [Math.round(l * 255), Math.round(l * 255), Math.round(l * 255)];
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1/6 ? p + (q - p) * 6 * t : t < 1/2 ? q : t < 2/3 ? p + (q - p) * (2/3 - t) * 6 : p; };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [Math.round(f(p, q, h + 1/3) * 255), Math.round(f(p, q, h) * 255), Math.round(f(p, q, h - 1/3) * 255)];
}

function setThemeVars(vars, fav1, fav2) {
  const root = document.documentElement.style;
  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
  if (!state.settings.lightweightMode && $("appFavicon")) {
    $("appFavicon").href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='${fav1}'/><stop offset='100%' stop-color='${fav2}'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><g transform='translate(14 14) scale(1.5)' fill='none' stroke='white' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M9 18V5l12-2v13'/><circle cx='6' cy='18' r='3'/><circle cx='18' cy='16' r='3'/></g></svg>`)}`;
  }
}

const dynamicColorCache = new Map();
let lastColorKey = "";

function resetDefaultAccent() {
  cachedRgb1 = "139, 92, 246"; cachedRgb2 = "6, 182, 212"; lastColorKey = "default";
  setThemeVars({
    "--bg-base": "#0b0d12", "--bg-surface": "#12151e", "--bg-elevated": "#181c28", "--bg-hover": "#202536",
    "--bg-input": "#0e1118", "--surface-translucent": "rgba(18,21,30,0.86)", "--player-bg": "#0e1017",
    "--accent": "#8b5cf6", "--accent-hover": "#9f75ff", "--accent-soft": "rgba(139,92,246,0.16)", "--accent-glow": "rgba(167,139,250,0.85)",
    "--accent-text": "#c4b5fd", "--accent-text-light": "#ddd6fe", "--accent-rgb": "139, 92, 246",
    "--accent2": "#06b6d4", "--accent2-soft": "rgba(6,182,212,0.16)", "--accent2-text": "#67e8f9", "--accent2-rgb": "6, 182, 212",
  }, "#8b5cf6", "#06b6d4");
}

function setAccentColors(c1, c2) {
  const [h1, s1, l1] = rgbToHsl(...c1), cs1 = s1 < 0.12 ? s1 : Math.max(0.45, Math.min(0.88, s1)), cl1 = Math.max(0.5, Math.min(0.66, l1));
  const [ar, ag, ab] = hslToRgb(h1, cs1, cl1), [hr, hg, hb] = hslToRgb(h1, cs1, Math.min(0.76, cl1 + 0.1));
  const [tr, tg, tb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.78), [lr, lg, lb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.87);
  const [h2, s2, l2] = rgbToHsl(...(c2 || c1)), cs2 = s2 < 0.12 ? s2 : Math.max(0.45, Math.min(0.88, s2)), cl2 = Math.max(0.5, Math.min(0.66, l2));
  const [a2r, a2g, a2b] = hslToRgb(h2, cs2, cl2), [t2r, t2g, t2b] = hslToRgb(h2, Math.min(0.9, cs2 + 0.05), 0.78);
  const bs = s1 < 0.12 ? 0.06 : Math.min(0.32, Math.max(0.2, s1 * 0.42));
  const b0 = hslToRgb(h1, bs, 0.055), b1 = hslToRgb(h1, bs * 0.92, 0.085), b2 = hslToRgb(h1, bs * 0.85, 0.12), b3 = hslToRgb(h1, bs * 0.82, 0.16), bi = hslToRgb(h1, bs, 0.065), pb = hslToRgb(h1, bs, 0.068);
  cachedRgb1 = `${ar}, ${ag}, ${ab}`; cachedRgb2 = `${a2r}, ${a2g}, ${a2b}`;
  setThemeVars({
    "--accent": `rgb(${ar},${ag},${ab})`, "--accent-hover": `rgb(${hr},${hg},${hb})`, "--accent-soft": `rgba(${ar},${ag},${ab},0.17)`, "--accent-glow": `rgba(${hr},${hg},${hb},0.85)`,
    "--accent-text": `rgb(${tr},${tg},${tb})`, "--accent-text-light": `rgb(${lr},${lg},${lb})`, "--accent-rgb": cachedRgb1,
    "--accent2": `rgb(${a2r},${a2g},${a2b})`, "--accent2-soft": `rgba(${a2r},${a2g},${a2b},0.17)`, "--accent2-text": `rgb(${t2r},${t2g},${t2b})`, "--accent2-rgb": cachedRgb2,
    "--bg-base": `rgb(${b0})`, "--bg-surface": `rgb(${b1})`, "--bg-elevated": `rgb(${b2})`, "--bg-hover": `rgb(${b3})`, "--bg-input": `rgb(${bi})`, "--surface-translucent": `rgba(${b1},0.86)`, "--player-bg": `rgb(${pb})`,
  }, `rgb(${ar},${ag},${ab})`, `rgb(${a2r},${a2g},${a2b})`);
}

function applyDynamicColor(song) {
  if (state.settings.lightweightMode || state.settings.themeMode !== "color-dynamic-dark" || !song?.coverFile) { if (lastColorKey !== "default") resetDefaultAccent(); return; }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(song._ts || "")}`;
  if (lastColorKey === srcKey) return;
  const cached = dynamicColorCache.get(srcKey);
  if (cached) { lastColorKey = srcKey; setAccentColors(cached[0], cached[1]); return; }
  const saveC = (a, b) => { if (dynamicColorCache.size > 200) dynamicColorCache.delete(dynamicColorCache.keys().next().value); dynamicColorCache.set(srcKey, [a, b]); lastColorKey = srcKey; setAccentColors(a, b); };
  const img = new Image(); img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas"); c.width = c.height = 32;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 32, 32);
      const data = ctx.getImageData(0, 0, 32, 32).data, buckets = Array.from({ length: 18 }, () => ({ w: 0, n: 0, r: 0, g: 0, b: 0 })), neu = { n: 0, r: 0, g: 0, b: 0 };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 180) continue;
        const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
        if (l < 0.08 || l > 0.94) continue;
        if (s < 0.12) { neu.n++; neu.r += data[i]; neu.g += data[i + 1]; neu.b += data[i + 2]; continue; }
        const bk = buckets[Math.floor(h * 18) % 18], w = s * (1 - Math.abs(l - 0.52));
        bk.w += w; bk.n++; bk.r += data[i] * w; bk.g += data[i + 1] * w; bk.b += data[i + 2] * w;
      }
      const ranked = buckets.filter((b) => b.n >= 2 && b.w > 0.05).map((b) => ({ w: b.w, rgb: [b.r / b.w, b.g / b.w, b.b / b.w] })).sort((a, b) => b.w - a.w);
      if (!ranked.length) return neu.n ? saveC([neu.r / neu.n, neu.g / neu.n, neu.b / neu.n], [neu.r / neu.n, neu.g / neu.n, neu.b / neu.n]) : resetDefaultAccent();
      const p1 = ranked[0].rgb, [h1] = rgbToHsl(...p1); let p2 = null;
      for (const deg of [40, 20, 0]) {
        let best = null, sc = -1;
        for (let i = 1; i < ranked.length; i++) {
          const [hc] = rgbToHsl(...ranked[i].rgb), dist = Math.min(Math.abs(h1 - hc), 1 - Math.abs(h1 - hc));
          if (dist >= deg / 360 && ranked[i].w * (0.4 + dist) > sc) { sc = ranked[i].w * (0.4 + dist); best = ranked[i].rgb; }
        }
        if (best) { p2 = best; break; }
      }
      saveC(p1, p2 || (neu.n >= 10 ? [neu.r / neu.n, neu.g / neu.n, neu.b / neu.n] : p1));
    } catch { resetDefaultAccent(); }
  };
  img.onerror = resetDefaultAccent;
  img.src = srcKey;
}

function updateMediaSession(songOverride = null) {
  if (!("mediaSession" in navigator)) return;
  if (!state.settings.mediaSession) { try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; } catch {} return; }
  const s = songOverride || getSong(state.playingId); if (!s) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.title || "Bez názvu", artist: s.artist || "Neznámý interpret", album: s.album || "Databáze písniček",
      artwork: showCovers() && s.coverFile ? [{ src: new URL(s.coverFile, location.origin).href, sizes: "512x512" }] : [],
    });
    navigator.mediaSession.playbackState = audioEl.paused ? "paused" : "playing";
    navigator.mediaSession.setActionHandler("play", () => { ensureAudioGraph(); audioEl.play().catch(() => {}); });
    navigator.mediaSession.setActionHandler("pause", () => audioEl.pause());
    navigator.mediaSession.setActionHandler("previoustrack", () => playAdjacent(-1));
    navigator.mediaSession.setActionHandler("nexttrack", () => playAdjacent(1));
    navigator.mediaSession.setActionHandler("seekbackward", (d) => { audioEl.currentTime = Math.max(0, audioEl.currentTime - (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler("seekforward", (d) => { if (isFinite(audioEl.duration)) audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler("seekto", (d) => { if (d.seekTime !== undefined && isFinite(d.seekTime)) audioEl.currentTime = d.seekTime; });
  } catch {}
}

// ===================== SETTINGS, LIGHTWEIGHT & STATS =====================
let saveTimer = null;
function pushSettingsNow() {
  if (!state.serverAvailable) return;
  fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.settings), keepalive: true }).catch(() => {});
}
function saveSettings(immediate = false) {
  try { localStorage.setItem("songdb_settings", JSON.stringify(state.settings)); } catch {}
  if (!state.serverAvailable) return;
  clearTimeout(saveTimer);
  if (immediate) pushSettingsNow(); else saveTimer = setTimeout(pushSettingsNow, 180);
}

function renderSettingsStats() {
  const total = state.songs.length, withAudio = state.songs.filter((s) => s.audioFile).length, withLyrics = state.songs.filter((s) => s.lyrics?.trim()).length;
  $("settingsStatsBadge").textContent = `${total} skladeb`;
  $("settingsStatsBar").innerHTML = [
    [total, "Celkem skladeb"], [state.playlists.length, "Playlistů"], [withAudio, "S audiem"], [withLyrics, "S lyrics"],
  ].map(([v, l]) => `<div class="stat-tile"><span class="stat-val">${v}</span><span class="stat-lbl">${l}</span></div>`).join("");
}

function applyLightweightMode() {
  const lw = Boolean(state.settings.lightweightMode);
  document.body.classList.toggle("lightweight", lw);
  document.body.classList.toggle("lw-keep-covers", Boolean(state.settings.lwKeepCovers));
  if (lw) {
    if (lyricRafId) { cancelAnimationFrame(lyricRafId); lyricRafId = null; }
    clearVisualizers(); ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
    resetDefaultAccent(); state.translationCache = {};
  } else {
    applyDynamicColor(getSong(state.playingId || state.selectedId));
    if (!audioEl.paused) { ensureAudioGraph(); startLyricLoop(); }
  }
  applyReverb(); syncSettingsControls(); renderLibrary(); renderDetail(); renderPlayer();
  if (state.fsLyricsOpen) renderFsLyrics(true);
  updateMediaSession();
}

function applyPanelStates() {
  const ws = $("workspace"), l = Boolean(state.settings.leftCollapsed), r = Boolean(state.settings.rightCollapsed);
  ws.classList.toggle("left-collapsed", l); ws.classList.toggle("right-collapsed", r);
  $("toggleLeftSidebarBtn").classList.toggle("collapsed", l);
  $("toggleRightPaneBtn").classList.toggle("collapsed", r);
  $("leftPanelArrow").innerHTML = `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><polyline points="${l ? "12 9 15 12 12 15" : "15 9 12 12 15 15"}"/>`;
  $("rightPanelArrow").innerHTML = `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/><polyline points="${r ? "12 9 9 12 12 15" : "9 9 12 12 9 15"}"/>`;
}

function applyLyricsFontSize() {
  const sz = state.settings.lyricsFontSize || "md";
  document.body.classList.toggle("lyrics-sm", sz === "sm");
  document.body.classList.toggle("lyrics-lg", sz === "lg");
}

function syncSettingsControls() {
  const s = state.settings;
  $("setLightweightMode").checked = Boolean(s.lightweightMode);
  $("setAutoBackgroundLw").checked = s.autoBackgroundLw !== false;
  $("setLwKeepCovers").checked = Boolean(s.lwKeepCovers);
  $("setThemeModeLabel").textContent = optionLabel("themeMode", s.themeMode || "color-dynamic-dark");
  $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", s.visualizerMode || "background");
  $("setLyricsFontSizeLabel").textContent = optionLabel("lyricsFontSize", s.lyricsFontSize || "md");
  $("setDefaultVolume").value = Number(s.defaultVolume ?? 40);
  $("setDefaultVolLabel").textContent = `${Number(s.defaultVolume ?? 40)}%`;
  $("setSkipSecondsLabel").textContent = optionLabel("skipSeconds", String(s.skipSeconds || 5));
  $("setDoubleClickToPlay").checked = Boolean(s.doubleClickToPlay);
  $("setMediaSession").checked = Boolean(s.mediaSession);
  $("setRememberVolume").checked = Boolean(s.rememberVolume);
  $("setRememberAudioFx").checked = Boolean(s.rememberAudioFx);
  $("setRememberPlaybackModes").checked = Boolean(s.rememberPlaybackModes);
  $("setRememberPlaybackState").checked = Boolean(s.rememberPlaybackState);
  $("setAutoScrollLyrics").checked = Boolean(s.autoScrollLyrics);
  $("setDefaultTranslationModeLabel").textContent = optionLabel("defaultTranslationMode", s.defaultTranslationMode || "both");
  $("setCheckDuplicates").checked = s.checkDuplicates !== false;
  $("setConfirmDelete").checked = Boolean(s.confirmDelete);
  $("sortSelectLabel").textContent = optionLabel("sortBy", s.sortBy || "newest");
  $("translateLangLabel").textContent = optionLabel("translateLang", state.selectedTranslateLang || "cs");
}

function applyInitialSettings() {
  const s = state.settings;
  const vol = Math.max(0, Math.min(100, Number((s.rememberVolume ? s.lastVolume : s.defaultVolume) ?? 40))) / 100;
  audioEl.volume = vol; audioEl.muted = vol === 0; syncVolumeUI(vol);
  state.pitchSemitones = s.rememberAudioFx ? Number(s.lastPitch || 0) : 0;
  state.reverbPercent = s.rememberAudioFx ? Number(s.lastReverb || 0) : 0;
  applyPitchRate(); applyReverb();
  state.shuffle = s.rememberPlaybackModes ? Boolean(s.lastShuffle) : false;
  state.repeatMode = s.rememberPlaybackModes && ["off", "all", "one"].includes(s.lastRepeat) ? s.lastRepeat : "off";
  $("importConvertMp3").checked = Boolean(s.importConvertMp3);
  $("importConvertJpg").checked = Boolean(s.importConvertJpg);
  applyLyricsFontSize(); applyLightweightMode(); applyPanelStates(); renderPlayer();
}

let lastPosSave = 0;
function persistPlaybackPosition(force = false) {
  if (!state.settings.rememberPlaybackState || !state.playingId) return;
  const now = Date.now(); if (!force && now - lastPosSave < 3500) return;
  lastPosSave = now; state.settings.lastSongId = state.playingId; state.settings.lastSongTime = Math.floor(audioEl.currentTime || 0);
  try { localStorage.setItem("songdb_settings", JSON.stringify(state.settings)); } catch {}
  if (force) saveSettings(true);
}

// ===================== CRUD: SONGS, IMPORT, DUPLICATES, PLAYLISTS =====================
const normText = (s, strip = false) => {
  let x = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (strip) x = x.replace(/[\(\[][^\)\]]*(official|lyric|audio|video|hd|4k|visualizer|remaster|explicit|clean|feat\.?|ft\.?)[^\)\]]*[\)\]]/gi, " ").replace(/\s+(feat\.?|ft\.?)\s+.*$/i, " ");
  return x.replace(/[^a-z0-9]+/g, " ").trim();
};

function findDuplicateSongs(title, artist, excludeId = null) {
  const nt = normText(title, true), na = normText(artist); if (!nt) return [];
  const res = [];
  for (const s of state.songs) {
    if (excludeId && s.id === excludeId) continue;
    const st = normText(s.title, true), sa = normText(s.artist); if (!st) continue;
    const eq = nt === st, sim = !eq && nt.length >= 4 && st.length >= 4 && (nt.includes(st) || st.includes(nt));
    const ma = na && sa && (na === sa || na.includes(sa) || sa.includes(na));
    if (eq && ma) res.push({ song: s, reason: "Stejný název i interpret", score: 3 });
    else if (eq) res.push({ song: s, reason: "Stejný název", score: 2 });
    else if (sim && (ma || (!na && !sa))) res.push({ song: s, reason: "Podobný název", score: 1 });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 6);
}

function confirmDuplicateModal(matches) {
  return new Promise((resolve) => {
    const m = $("duplicateModal");
    $("duplicateList").innerHTML = matches.map(({ song, reason }) => `<div class="duplicate-item"><div class="duplicate-cover">${song.coverFile ? `<img src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(song._ts || "")}" alt="" />` : ICON.music(18)}</div><div class="duplicate-meta"><div class="duplicate-title">${escapeHtml(song.title)}</div><div class="duplicate-sub">${escapeHtml([song.artist || "Neznámý interpret", song.album].filter(Boolean).join(" • "))}</div></div><span class="duplicate-badge">${escapeHtml(reason)}</span></div>`).join("");
    const done = (ok) => { m.classList.remove("open"); $("confirmDuplicateBtn").onclick = $("cancelDuplicateBtn").onclick = $("closeDuplicateBtn").onclick = null; resolve(ok); };
    $("confirmDuplicateBtn").onclick = () => done(true); $("cancelDuplicateBtn").onclick = $("closeDuplicateBtn").onclick = () => done(false);
    m.classList.add("open");
  });
}

function cleanupStaging() {
  if (state.stagingToken) { fetch(`/api/staging/${state.stagingToken}`, { method: "DELETE" }).catch(() => {}); state.stagingToken = null; }
}

function openAddModal() {
  cleanupStaging(); state.editingId = state.pendingAudioFile = state.pendingCoverFile = null; state.removeCoverFlag = false;
  $("modalTitle").textContent = "Přidat písničku"; $("saveSongBtn").textContent = "Uložit písničku"; $("songForm").reset();
  $("urlImportBox").style.display = "flex"; $("importStatus").style.display = "none";
  $("importConvertMp3").checked = Boolean(state.settings.importConvertMp3); $("importConvertJpg").checked = Boolean(state.settings.importConvertJpg);
  $("audioFileLabel").textContent = "Klikněte nebo přetáhněte audio soubor"; $("audioFileSub").textContent = "Uloží se přímo do složky data/ u tohoto webu";
  $("coverFileLabel").textContent = "Klikněte nebo přetáhněte obrázek (nemusí být)"; $("clearCoverBtn").style.display = "none";
  $("coverPreviewBox").innerHTML = ICON.image(22); $("songModal").classList.add("open");
}

function openEditModal(id) {
  cleanupStaging(); const s = getSong(id); if (!s) return;
  state.editingId = id; state.pendingAudioFile = state.pendingCoverFile = null; state.removeCoverFlag = false;
  $("modalTitle").textContent = "Upravit písničku"; $("saveSongBtn").textContent = "Uložit změny"; $("urlImportBox").style.display = "none";
  $("titleInput").value = s.title || ""; $("artistInput").value = s.artist || ""; $("albumInput").value = s.album || ""; $("lyricsInput").value = s.lyrics || "";
  $("audioFileLabel").textContent = s.audioFile ? "Audio nahrané (klikněte pro výměnu)" : "Klikněte nebo přetáhněte audio soubor";
  $("coverFileLabel").textContent = s.coverFile ? "Cover nahraný (klikněte pro výměnu)" : "Klikněte nebo přetáhněte obrázek (nemusí být)";
  $("coverPreviewBox").innerHTML = s.coverFile ? `<img src="${escapeHtml(s.coverFile)}?v=${encodeURIComponent(s._ts || "")}" alt="" />` : ICON.image(22);
  $("clearCoverBtn").style.display = s.coverFile ? "inline-flex" : "none"; $("songModal").classList.add("open");
}
function closeSongModal() { cleanupStaging(); $("songModal").classList.remove("open"); }

async function importFromUrl() {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const url = $("importUrlInput").value.trim();
  if (!/^https?:\/\//i.test(url)) return showToast("Vlož platný odkaz (http/https).", true);
  cleanupStaging();
  const btn = $("importUrlBtn"), st = $("importStatus");
  btn.disabled = true; btn.textContent = "Načítám..."; st.style.display = "block"; st.style.color = "var(--text-secondary)";
  st.textContent = "Stahuji audio, čtvercový cover, metadata a lyrics...";
  try {
    const convertToMp3 = $("importConvertMp3").checked, convertCoverToJpg = $("importConvertJpg").checked;
    state.settings.importConvertMp3 = convertToMp3; state.settings.importConvertJpg = convertCoverToJpg; saveSettings();
    const res = await fetch("/api/import-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, convertToMp3, convertCoverToJpg }) });
    const d = await res.json(); if (!res.ok) throw new Error(d.error || "Import se nezdařil");
    state.stagingToken = d.token || null;
    if (d.hasAudio) { $("audioFileLabel").textContent = `${d.audioName || "audio"} (z odkazu)`; $("audioFileSub").textContent = "Připraveno k uložení"; }
    if (d.hasCover && d.coverPreviewUrl) { $("coverPreviewBox").innerHTML = `<img src="${escapeHtml(d.coverPreviewUrl)}" alt="" />`; $("coverFileLabel").textContent = "Cover načten z odkazu"; $("clearCoverBtn").style.display = "inline-flex"; }
    if (d.title) $("titleInput").value = d.title; if (d.artist) $("artistInput").value = d.artist; if (d.album) $("albumInput").value = d.album; if (d.lyrics) $("lyricsInput").value = d.lyrics;
    const dups = findDuplicateSongs(d.title || "", d.artist || "");
    st.style.color = dups.length ? "#fde047" : "#4ade80";
    st.textContent = dups.length ? `Pozor: Podobná písnička už v databázi je (${dups[0].song.title}).` : "Audio, cover i metadata načteny — klikni na Uložit písničku.";
    showToast(dups.length ? "Načteno (možný duplikát)" : "Písnička načtena z odkazu");
  } catch (e) { st.style.color = "#fca5a5"; st.textContent = `Chyba: ${e.message}`; showToast(e.message, true); }
  finally { btn.disabled = false; btn.textContent = "Načíst"; }
}

async function uploadBinary(url, file) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(file.name) }, body: file });
  if (!res.ok) throw new Error("Chyba při nahrávání souboru");
  return res.json();
}

async function saveSong(e) {
  e.preventDefault();
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const title = $("titleInput").value.trim(), artist = $("artistInput").value.trim();
  if (!title) return showToast("Zadejte název písničky.", true);
  if (!state.editingId && state.settings.checkDuplicates !== false) {
    const dups = findDuplicateSongs(title, artist);
    if (dups.length && !(await confirmDuplicateModal(dups))) return;
  }
  const btn = $("saveSongBtn"), orig = btn.textContent; btn.disabled = true; btn.textContent = "Ukládám...";
  try {
    const payload = { title, artist, album: $("albumInput").value.trim(), lyrics: $("lyricsInput").value, stagingToken: !state.editingId ? state.stagingToken : null, useStagedAudio: !state.pendingAudioFile, useStagedCover: !state.pendingCoverFile && !state.removeCoverFlag };
    const res = await fetch(state.editingId ? `/api/songs/${state.editingId}` : "/api/songs", { method: state.editingId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!res.ok) throw new Error("Nepodařilo se uložit písničku");
    let saved = await res.json();
    if (state.pendingAudioFile) saved = await uploadBinary(`/api/songs/${saved.id}/audio`, state.pendingAudioFile);
    if (state.pendingCoverFile) saved = await uploadBinary(`/api/songs/${saved.id}/cover`, state.pendingCoverFile);
    else if (state.removeCoverFlag && state.editingId) { const dc = await fetch(`/api/songs/${saved.id}/cover`, { method: "DELETE" }); if (dc.ok) saved = await dc.json(); }
    saved._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === saved.id);
    if (idx >= 0) state.songs[idx] = saved; else state.songs.unshift(saved);
    rebuildSongMap();
    state.stagingToken = null; state.selectedId = saved.id;
    closeSongModal(); renderSidebar(); renderLibrary(); renderDetail(); renderPlayer();
    showToast(state.editingId ? "Písnička aktualizována" : "Písnička uložena");
  } catch (err) { showToast(err.message || "Chyba při ukládání", true); }
  finally { btn.disabled = false; btn.textContent = orig; }
}

async function deleteSongNow(id) {
  try {
    const res = await fetch(`/api/songs/${id}`, { method: "DELETE" }); if (!res.ok) throw new Error();
    state.songs = state.songs.filter((s) => s.id !== id);
    rebuildSongMap();
    if (state.shuffleHistory.length) {
      let remBefore = 0;
      state.shuffleHistory = state.shuffleHistory.filter((x, i) => { if (x === id) { if (i <= state.shuffleCursor) remBefore++; return false; } return true; });
      state.shuffleCursor = Math.min(state.shuffleHistory.length - 1, state.shuffleCursor - remBefore);
    }
    for (const k of Object.keys(state.shuffleBags)) {
      if (Array.isArray(state.shuffleBags[k])) state.shuffleBags[k] = state.shuffleBags[k].filter((x) => x !== id);
    }
    persistShuffleState();
    state.playlists.forEach((p) => { if (Array.isArray(p.songIds)) p.songIds = p.songIds.filter((x) => x !== id); });
    if (state.playingId === id) { audioEl.pause(); audioEl.src = ""; state.playingId = null; }
    if (state.selectedId === id) state.selectedId = state.songs[0]?.id || null;
    closeConfirmModal(); renderSidebar(); renderLibrary(); renderDetail(); renderPlayer(); showToast("Písnička smazána");
  } catch { showToast("Chyba při mazání", true); }
}

function openDeleteModal(id) {
  const s = getSong(id); if (!s) return;
  if (!state.settings.confirmDelete) return deleteSongNow(id);
  openConfirmModal({ title: "Smazat písničku?", descHtml: `Opravdu smazat <strong style="color:var(--text-primary);">${escapeHtml(s.title)}</strong> včetně audia, coveru a lyrics ze složky <code>data/</code>?`, onConfirm: () => deleteSongNow(id) });
}

async function findLyricsForSelectedSong() {
  const s = getSong(state.selectedId); if (!s) return;
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  showToast("Hledám lyrics...");
  try {
    const r = await fetch("/api/find-lyrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: s.title, artist: s.artist || "", album: s.album || "", duration: state.playingId === s.id && isFinite(audioEl.duration) ? Math.round(audioEl.duration) : 0 }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Lyrics nebyly nalezeny");
    const sr = await fetch(`/api/songs/${s.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lyrics: d.lyrics }) });
    if (!sr.ok) throw new Error("Nepodařilo se uložit lyrics");
    const upd = await sr.json(); upd._ts = Date.now();
    const idx = state.songs.findIndex((x) => x.id === upd.id); if (idx >= 0) state.songs[idx] = upd;
    rebuildSongMap();
    state.renderedLyricsKey = ""; renderLibrary(); renderDetail();
    showToast(d.synced ? `Nalezeny synchronizované lyrics (${d.source})` : `Nalezeny lyrics (${d.source})`);
  } catch (e) { showToast(e.message || "Lyrics nenalezeny", true); }
}

function selectPlaylist(plId) { state.activePlaylistId = plId; renderSidebar(); renderLibrary(); }
function openPlaylistModal(plId = null) {
  state.editingPlaylistId = plId; const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  $("playlistModalTitle").textContent = pl ? "Přejmenovat playlist" : "Nový playlist";
  $("savePlaylistBtn").textContent = pl ? "Uložit" : "Vytvořit";
  $("playlistNameInput").value = pl?.name || "";
  $("playlistModal").classList.add("open"); setTimeout(() => $("playlistNameInput").focus(), 60);
}
function closePlaylistModal() { $("playlistModal").classList.remove("open"); }

async function savePlaylist(e) {
  e.preventDefault(); const name = $("playlistNameInput").value.trim(); if (!name) return;
  try {
    const res = await fetch(state.editingPlaylistId ? `/api/playlists/${state.editingPlaylistId}` : "/api/playlists", { method: state.editingPlaylistId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state.editingPlaylistId ? { name } : { name, songIds: [] }) });
    if (!res.ok) throw new Error();
    const saved = await res.json(), idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved; else { state.playlists.push(saved); state.activePlaylistId = saved.id; }
    closePlaylistModal(); renderSidebar(); renderLibrary(); showToast(state.editingPlaylistId ? "Playlist přejmenován" : `Playlist „${saved.name}“ vytvořen`);
  } catch { showToast("Chyba při ukládání playlistu", true); }
}

function deletePlaylist(plId) {
  const pl = state.playlists.find((p) => p.id === plId); if (!pl) return;
  openConfirmModal({
    title: "Smazat playlist?", descHtml: `Opravdu smazat playlist <strong style="color:var(--text-primary);">${escapeHtml(pl.name)}</strong>? Písničky zůstanou v databázi.`,
    onConfirm: async () => {
      try {
        const r = await fetch(`/api/playlists/${plId}`, { method: "DELETE" }); if (!r.ok) throw new Error();
        state.playlists = state.playlists.filter((p) => p.id !== plId);
        if (state.activePlaylistId === plId) state.activePlaylistId = null;
        if (state.playQueuePlaylistId === plId) state.playQueuePlaylistId = null;
        closeConfirmModal(); renderSidebar(); renderLibrary(); renderPlayer(); showToast("Playlist smazán");
      } catch { showToast("Chyba při mazání playlistu", true); }
    },
  });
}

function renderAddToPlaylistChecklist() {
  const sid = state.addToPlaylistSongId;
  $("playlistCheckList").innerHTML = state.playlists.length
    ? state.playlists.map((pl) => `<label class="playlist-check-item"><input type="checkbox" data-pl-toggle="${pl.id}" ${(pl.songIds || []).includes(sid) ? "checked" : ""} /><span style="flex:1;font-size:0.88rem;font-weight:500;">${escapeHtml(pl.name)}</span><span class="nav-count">${(pl.songIds || []).length}</span></label>`).join("")
    : `<div class="playlist-empty-hint" style="padding:4px 0;">Zatím nemáš žádný playlist — vytvoř první dole.</div>`;
}

function openAddToPlaylistModal(id) {
  const s = getSong(id); if (!s) return;
  state.addToPlaylistSongId = id; $("addToPlSongName").textContent = s.title; $("quickNewPlaylistInput").value = "";
  renderAddToPlaylistChecklist(); $("addToPlaylistModal").classList.add("open");
}

async function toggleSongInPlaylist(plId, sid, inc) {
  const pl = state.playlists.find((p) => p.id === plId); if (!pl) return;
  const set = new Set(pl.songIds || []); if (inc) set.add(sid); else set.delete(sid);
  try {
    const r = await fetch(`/api/playlists/${plId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songIds: [...set] }) });
    if (!r.ok) throw new Error();
    const upd = await r.json(), i = state.playlists.findIndex((p) => p.id === upd.id); if (i >= 0) state.playlists[i] = upd;
    renderSidebar(); renderLibrary(); renderPlayer(); if (state.addToPlaylistSongId) renderAddToPlaylistChecklist();
  } catch { showToast("Chyba při úpravě playlistu", true); }
}

async function createQuickPlaylist() {
  const name = $("quickNewPlaylistInput").value.trim(); if (!name || !state.addToPlaylistSongId) return;
  try {
    const r = await fetch("/api/playlists", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, songIds: [state.addToPlaylistSongId] }) });
    if (!r.ok) throw new Error();
    const created = await r.json(); state.playlists.push(created); $("quickNewPlaylistInput").value = "";
    renderAddToPlaylistChecklist(); renderSidebar(); renderLibrary(); showToast(`Přidáno do „${created.name}“`);
  } catch { showToast("Chyba při vytváření playlistu", true); }
}

// ===================== PLAYLIST IMPORT & PATCH NOTES =====================
let plTimer = null, plLastDone = -1;
async function refreshSongsAndPlaylists() {
  try {
    const [sr, pr] = await Promise.all([fetch("/api/songs"), fetch("/api/playlists").catch(() => null)]);
    if (sr.ok) { state.songs = await sr.json(); rebuildSongMap(); } if (pr?.ok) state.playlists = await pr.json();
    renderSidebar(); renderLibrary();
  } catch {}
}

async function pollPlaylistImport(onlyRunning = false) {
  try {
    const r = await fetch("/api/playlist-import-status"); if (!r.ok) return;
    const st = await r.json(); if (onlyRunning && st.state !== "running") return;
    const box = $("plImportStatusBox"), txt = $("plImportStatusText"), fill = $("plImportProgressFill"), btn = $("startPlImportBtn");
    if (st.state === "running") {
      box.style.display = "flex"; fill.style.width = `${st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 8}%`;
      txt.textContent = st.total > 0 ? `${st.playlistName}: ${st.current}/${st.total} — ${st.currentTitle} (staženo: ${st.downloaded}, přeskočeno: ${st.skipped})` : (st.currentTitle || "Načítám playlist...");
      btn.disabled = true; btn.textContent = "Stahuji...";
      const done = (st.downloaded || 0) + (st.skipped || 0);
      if (done !== plLastDone && done > 0) { plLastDone = done; refreshSongsAndPlaylists(); }
      if (!plTimer) plTimer = setInterval(() => pollPlaylistImport(false), 1000);
    } else if (st.state === "done" || st.state === "error") {
      clearInterval(plTimer); plTimer = null; plLastDone = -1; box.style.display = "flex";
      fill.style.width = st.state === "done" ? "100%" : "0%";
      txt.textContent = st.state === "done" ? `Hotovo: „${st.playlistName}“ — staženo ${st.downloaded}, přeskočeno ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}.` : `Chyba: ${st.error}`;
      btn.disabled = false; btn.textContent = "Stáhnout playlist";
      if (st.state === "done") { await refreshSongsAndPlaylists(); showToast(`Playlist „${st.playlistName}“ stažen (${st.downloaded} nových)`); }
    }
  } catch {}
}

async function startPlaylistImport(e) {
  e.preventDefault(); if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const url = $("plImportUrlInput").value.trim(), playlistName = $("plImportNameInput").value.trim(), convertToMp3 = $("plImportConvertMp3").checked;
  if (!/^https?:\/\//i.test(url)) return showToast("Zadej platný odkaz (http/https).", true);
  $("startPlImportBtn").disabled = true; $("startPlImportBtn").textContent = "Spouštím...";
  $("plImportStatusBox").style.display = "flex"; $("plImportProgressFill").style.width = "6%"; $("plImportStatusText").textContent = "Načítám seznam skladeb..."; plLastDone = 0;
  try {
    const r = await fetch("/api/import-playlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, playlistName, convertToMp3 }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit stahování");
    clearInterval(plTimer); plTimer = setInterval(() => pollPlaylistImport(false), 1000); pollPlaylistImport(false);
    showToast("Stahování playlistu spuštěno na pozadí");
  } catch (err) { $("plImportStatusText").textContent = `Chyba: ${err.message}`; $("startPlImportBtn").disabled = false; $("startPlImportBtn").textContent = "Stáhnout playlist"; }
}

function openPatchNotes() {
  $("patchNotesBody").innerHTML = PATCH_NOTES.map((p) => `<div class="patch-card"><div class="patch-head"><span class="patch-ver">${escapeHtml(p.version)}</span><span class="patch-date">${escapeHtml(p.date)}</span></div><ul class="patch-list">${p.items.map((x) => `<li>${x}</li>`).join("")}</ul></div>`).join("");
  $("patchNotesModal").classList.add("open");
}

// ===================== LOAD APP DATA =====================
async function loadSongs() {
  try {
    const [sr, pr, setr] = await Promise.all([fetch("/api/songs"), fetch("/api/playlists").catch(() => null), fetch("/api/settings").catch(() => null)]);
    if (!sr.ok) throw new Error();
    state.serverAvailable = true; $("serverBanner").classList.remove("visible");
    state.songs = (await sr.json()) || []; rebuildSongMap(); restoreShuffleState(); state.playlists = pr?.ok ? await pr.json() : [];
    if (setr?.ok) {
      const srv = await setr.json(), loc = loadRawLocalSettings();
      if (srv && Object.keys(srv).length) { state.settings = { ...DEFAULT_SETTINGS, ...loc, ...srv }; try { localStorage.setItem("songdb_settings", JSON.stringify(state.settings)); } catch {} applyInitialSettings(); }
      else if (Object.keys(loc).length) saveSettings(true);
    }
    if (state.songs.length && !state.selectedId) state.selectedId = state.songs[0].id;
    if (state.settings.rememberPlaybackState && state.settings.lastSongId) {
      const last = getSong(state.settings.lastSongId);
      if (last) {
        state.selectedId = last.id;
        if (last.audioFile) {
          state.playingId = last.id; recordShuffleHistory(last.id); audioEl.src = last.audioFile;
          const t = Number(state.settings.lastSongTime || 0);
          if (t > 0) audioEl.addEventListener("loadedmetadata", () => { if (isFinite(audioEl.duration) && t < audioEl.duration) { audioEl.currentTime = t; updateSeekUI(); updateActiveLyric(false); } }, { once: true });
          audioEl.load();
        }
      }
    }
  } catch { state.serverAvailable = false; $("serverBanner").classList.add("visible"); }
  renderSidebar(); renderLibrary(); renderDetail(); renderPlayer();
  const sel = getSong(state.selectedId); if (sel) applyDynamicColor(sel);
  setTimeout(dismissLaunchSplash, 110);
}

// ===================== EVENT BINDINGS =====================
const bindSetting = (id, key, { ev = "change", parse = (el) => (el.type === "checkbox" ? el.checked : el.value), onUpdate, immediate = true } = {}) =>
  on(id, ev, (e) => { const v = parse(e.target); state.settings[key] = v; onUpdate?.(v); saveSettings(immediate); });

const bindCustomSelect = (triggerId, labelId, group, getVal, onPick) =>
  on(triggerId, "click", (e) => { e.stopPropagation(); openCustomSelectMenu($(triggerId), SELECT_OPTIONS[group], getVal(), (val) => { $(labelId).textContent = optionLabel(group, val); onPick(val); }); });

bindCustomSelect("sortSelectTrigger", "sortSelectLabel", "sortBy", () => state.settings.sortBy || "newest", (v) => { state.settings.sortBy = v; saveSettings(true); renderLibrary(); });
bindCustomSelect("translateLangTrigger", "translateLangLabel", "translateLang", () => state.selectedTranslateLang, (v) => {
  state.selectedTranslateLang = v; const ci = $("customLangInput"); ci.style.display = v === "custom" ? "inline-block" : "none"; if (v === "custom") ci.focus();
  const s = getSong(state.selectedId); if (!s) return;
  const l = getSelectedTranslateLang(); state.activeTranslationLang = l && state.translationCache[trCacheKey(s, l)] ? l : null;
  renderLyricsView(s, true); if (state.fsLyricsOpen) renderFsLyrics(true);
});
bindCustomSelect("setThemeModeTrigger", "setThemeModeLabel", "themeMode", () => state.settings.themeMode, (v) => { state.settings.themeMode = v; state.settings.dynamicColor = v === "color-dynamic-dark"; applyDynamicColor(getSong(state.playingId || state.selectedId)); saveSettings(true); });
bindCustomSelect("setVisualizerModeTrigger", "setVisualizerModeLabel", "visualizerMode", () => state.settings.visualizerMode, (v) => { state.settings.visualizerMode = v; clearVisualizers(); if (!audioEl.paused) startLyricLoop(); saveSettings(true); });
bindCustomSelect("setLyricsFontSizeTrigger", "setLyricsFontSizeLabel", "lyricsFontSize", () => state.settings.lyricsFontSize, (v) => { state.settings.lyricsFontSize = v; applyLyricsFontSize(); saveSettings(true); });
bindCustomSelect("setSkipSecondsTrigger", "setSkipSecondsLabel", "skipSeconds", () => String(state.settings.skipSeconds || 5), (v) => { state.settings.skipSeconds = +v || 5; saveSettings(true); });
bindCustomSelect("setDefaultTranslationModeTrigger", "setDefaultTranslationModeLabel", "defaultTranslationMode", () => state.settings.defaultTranslationMode, (v) => { state.settings.defaultTranslationMode = v; saveSettings(true); });

on("customSelectMenu", "click", (e) => { const b = e.target.closest("[data-opt-val]"); if (!b) return; const v = b.dataset.optVal, cb = csOnPick; closeCustomSelectMenu(); cb?.(v); });

bindSetting("setLightweightMode", "lightweightMode", { onUpdate: (v) => { applyLightweightMode(); showToast(v ? "Lightweight režim zapnut (Reverb zůstává aktivní)" : "Lightweight režim vypnut"); } });
bindSetting("setAutoBackgroundLw", "autoBackgroundLw");
bindSetting("setLwKeepCovers", "lwKeepCovers", { onUpdate: applyLightweightMode });
bindSetting("setAutoScrollLyrics", "autoScrollLyrics");
bindSetting("setMediaSession", "mediaSession", { onUpdate: () => updateMediaSession() });
bindSetting("setDefaultVolume", "defaultVolume", { ev: "input", immediate: false, parse: (el) => +el.value, onUpdate: (v) => { $("setDefaultVolLabel").textContent = `${v}%`; } });
bindSetting("setRememberVolume", "rememberVolume", { onUpdate: () => { state.settings.lastVolume = Math.round(audioEl.volume * 100); } });
bindSetting("setRememberAudioFx", "rememberAudioFx", { onUpdate: () => { state.settings.lastPitch = state.pitchSemitones; state.settings.lastReverb = state.reverbPercent; } });
bindSetting("setRememberPlaybackModes", "rememberPlaybackModes", { onUpdate: () => { state.settings.lastShuffle = state.shuffle; state.settings.lastRepeat = state.repeatMode; } });
bindSetting("setRememberPlaybackState", "rememberPlaybackState");
bindSetting("setDoubleClickToPlay", "doubleClickToPlay");
bindSetting("setCheckDuplicates", "checkDuplicates");
bindSetting("setConfirmDelete", "confirmDelete");

on("toggleLeftSidebarBtn", "click", () => { state.settings.leftCollapsed = !state.settings.leftCollapsed; applyPanelStates(); saveSettings(true); });
on("toggleRightPaneBtn", "click", () => { state.settings.rightCollapsed = !state.settings.rightCollapsed; applyPanelStates(); if (!state.settings.rightCollapsed && !audioEl.paused) startLyricLoop(); saveSettings(true); });
["settingsBtn", "lwPill"].forEach((id) => on(id, "click", () => { renderSettingsStats(); syncSettingsControls(); $("settingsModal").classList.add("open"); }));
["closeSettingsBtn", "doneSettingsBtn"].forEach((id) => on(id, "click", () => { closeCustomSelectMenu(); $("settingsModal").classList.remove("open"); }));
on("resetSettingsBtn", "click", () => openConfirmModal({
  title: "Obnovit výchozí nastavení?", descHtml: "Všechna nastavení vzhledu, výkonu a přehrávání se vrátí na výchozí hodnoty. Skladby a playlisty zůstanou nedotčené.", confirmLabel: "Obnovit",
  onConfirm: () => { state.settings = { ...DEFAULT_SETTINGS }; applyInitialSettings(); saveSettings(true); closeConfirmModal(); showToast("Nastavení obnoveno na výchozí"); },
}));

let searchTimer = null;
on("searchInput", "input", (e) => { state.search = e.target.value; $("clearSearchBtn").style.display = state.search ? "inline-flex" : "none"; clearTimeout(searchTimer); searchTimer = setTimeout(renderLibrary, 90); });
on("clearSearchBtn", "click", () => { state.search = ""; $("searchInput").value = ""; $("clearSearchBtn").style.display = "none"; renderLibrary(); $("searchInput").focus(); });
on("libraryFilterChips", "click", (e) => {
  const c = e.target.closest("[data-filter]"); if (!c) return;
  state.searchFilter = c.dataset.filter;
  $("libraryFilterChips").querySelectorAll(".filter-chip").forEach((x) => x.classList.toggle("active", x === c));
  renderLibrary();
});
[["gridViewBtn", "grid"], ["listViewBtn", "list"]].forEach(([id, m]) => on(id, "click", () => { state.settings.viewMode = m; saveSettings(true); renderLibrary(); }));
on("shuffleAllBtn", "click", () => { state.playQueuePlaylistId = state.activePlaylistId; state.shuffle = true; if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = true; saveSettings(true); } playAdjacent(1); });

on("allSongsNav", "click", () => selectPlaylist(null));
on("newPlaylistBtn", "click", () => openPlaylistModal(null));
on("importPlaylistBtn", "click", () => { $("playlistImportModal").classList.add("open"); pollPlaylistImport(true); setTimeout(() => $("plImportUrlInput").focus(), 60); });
["closePlImportBtn", "cancelPlImportBtn"].forEach((id) => on(id, "click", () => $("playlistImportModal").classList.remove("open")));
on("playlistImportForm", "submit", startPlaylistImport);
on("openPatchNotesBtn", "click", openPatchNotes);
["closePatchNotesBtn", "donePatchNotesBtn"].forEach((id) => on(id, "click", () => $("patchNotesModal").classList.remove("open")));
on("playPlaylistBtn", "click", () => { const p = getPlaylistSongs(state.activePlaylistId).filter((s) => s.audioFile); if (!p.length) return showToast("Playlist nemá žádné audio.", true); state.playingId = null; togglePlaySong(p[0].id, state.activePlaylistId); });
["closePlaylistModalBtn", "cancelPlaylistModalBtn"].forEach((id) => on(id, "click", closePlaylistModal));
on("playlistForm", "submit", savePlaylist);
on("playlistNav", "click", (e) => {
  const b = e.target.closest("[data-pl-action]");
  if (b) { e.stopPropagation(); if (b.dataset.plAction === "rename") openPlaylistModal(b.dataset.playlistId); else deletePlaylist(b.dataset.playlistId); return; }
  const item = e.target.closest("[data-playlist-id]"); if (item) selectPlaylist(item.dataset.playlistId);
});

on("addSongBtn", "click", openAddModal);
on("importUrlBtn", "click", importFromUrl); onEnter("importUrlInput", importFromUrl);
["importConvertMp3", "importConvertJpg"].forEach((k) => on(k, "change", (e) => { state.settings[k] = e.target.checked; saveSettings(); }));
["closeModalBtn", "cancelModalBtn"].forEach((id) => on(id, "click", closeSongModal));
on("songForm", "submit", saveSong);
on("clearCoverBtn", "click", () => { state.pendingCoverFile = null; state.removeCoverFlag = true; $("coverInput").value = ""; $("coverFileLabel").textContent = "Cover bude odebrán"; $("clearCoverBtn").style.display = "none"; $("coverPreviewBox").innerHTML = ICON.image(22); });
on("lrcFileInput", "change", async (e) => { const f = e.target.files?.[0]; if (!f) return; $("lyricsInput").value = await f.text(); showToast(`Načteno: ${f.name}`); e.target.value = ""; });
on("modalFindLyricsBtn", "click", async () => {
  const title = $("titleInput").value.trim(); if (!title) return showToast("Nejprve zadej název písničky.", true);
  const b = $("modalFindLyricsBtn"); b.disabled = true; b.textContent = "Hledám...";
  try {
    const r = await fetch("/api/find-lyrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, artist: $("artistInput").value.trim(), album: $("albumInput").value.trim() }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nenalezeno");
    $("lyricsInput").value = d.lyrics; showToast(`Načteny lyrics (${d.source})`);
  } catch (err) { showToast(err.message || "Nenalezeno", true); } finally { b.disabled = false; b.textContent = "Najít lyrics"; }
});

["closeAddToPlBtn", "doneAddToPlBtn"].forEach((id) => on(id, "click", () => { $("addToPlaylistModal").classList.remove("open"); state.addToPlaylistSongId = null; }));
on("quickNewPlaylistBtn", "click", createQuickPlaylist); onEnter("quickNewPlaylistInput", createQuickPlaylist);
on("playlistCheckList", "change", (e) => { const cb = e.target.closest("[data-pl-toggle]"); if (cb && state.addToPlaylistSongId) toggleSongInPlaylist(cb.dataset.plToggle, state.addToPlaylistSongId, cb.checked); });
on("cancelDeleteBtn", "click", closeConfirmModal);
on("confirmDeleteBtn", "click", () => confirmCallback?.());

on("songsContainer", "click", (e) => {
  const ab = e.target.closest("[data-action]");
  if (ab) {
    e.stopPropagation(); const { action, id } = ab.dataset;
    if (action === "play") togglePlaySong(id);
    if (action === "add-to-pl") openAddToPlaylistModal(id);
    if (action === "remove-from-pl" && state.activePlaylistId) { toggleSongInPlaylist(state.activePlaylistId, id, false); showToast("Odebráno z playlistu"); }
    if (action === "edit") openEditModal(id);
    if (action === "delete") openDeleteModal(id);
    return;
  }
  const item = e.target.closest("[data-id]"); if (item) selectSong(item.dataset.id, true);
});
on("songsContainer", "dblclick", (e) => { if (state.settings.doubleClickToPlay && !e.target.closest("[data-action]")) { const it = e.target.closest("[data-id]"); if (it) togglePlaySong(it.dataset.id); } });

on("detailPlaylistBtn", "click", () => { if (state.selectedId) openAddToPlaylistModal(state.selectedId); });
on("detailEditBtn", "click", () => { if (state.selectedId) openEditModal(state.selectedId); });
on("detailCloseMobile", "click", () => $("detailPane").classList.remove("mobile-open"));
on("copyLyricsBtn", "click", () => {
  const s = getSong(state.selectedId); if (!s?.lyrics?.trim()) return;
  const plain = parseLyrics(s.lyrics).lines.map((l) => l.text).join("\n");
  navigator.clipboard?.writeText(plain).then(() => showToast("Lyrics zkopírovány do schránky")).catch(() => showToast("Kopírování selhalo", true));
});
on("playerTrackBtn", "click", () => {
  if (!state.playingId) return;
  if (state.settings.rightCollapsed) { state.settings.rightCollapsed = false; applyPanelStates(); saveSettings(); }
  selectSong(state.playingId, true);
  $("songsContainer").querySelector(`[data-id="${state.playingId}"]`)?.scrollIntoView({ behavior: state.settings.lightweightMode ? "auto" : "smooth", block: "center" });
});

[["syncLyricsBtn", startSyncMode], ["syncStampBtn", stampNextSyncLine], ["syncUndoBtn", undoSyncLine], ["syncSaveBtn", saveSyncMode], ["syncCancelBtn", cancelSyncMode], ["translateBtn", translateCurrentLyrics], ["openFsLyricsBtn", openFsLyrics], ["playerFsLyricsBtn", openFsLyrics], ["exitFsLyricsBtn", closeFsLyrics], ["abLoopBtn", handleAbLoopClick]].forEach(([id, fn]) => on(id, "click", fn));
onEnter("customLangInput", translateCurrentLyrics);
on("translateModes", "click", (e) => { const b = e.target.closest("[data-tr-mode]"); if (!b) return; state.translationMode = b.dataset.trMode; const s = getSong(state.selectedId); if (s) renderLyricsView(s, true); if (state.fsLyricsOpen) renderFsLyrics(true); });
on("detailLyrics", "click", (e) => { const el = e.target.closest(".lyric-line"); if (!el) return; if (state.syncMode) { state.syncCursor = +el.dataset.lyricIdx; stampNextSyncLine(); return; } seekToLyricIndex(+el.dataset.lyricIdx); });
on("fsLyricsContent", "click", (e) => { const el = e.target.closest(".fs-lyric-line[data-fs-idx]"); if (el) seekToLyricIndex(+el.dataset.fsIdx); });

["playPauseBtn", "fsPlayPauseBtn"].forEach((id) => on(id, "click", () => { if (!state.playingId) { if (state.selectedId) togglePlaySong(state.selectedId); return; } ensureAudioGraph(); audioEl.paused ? audioEl.play().catch(() => {}) : audioEl.pause(); }));
["prevBtn", "fsPrevBtn"].forEach((id) => on(id, "click", () => playAdjacent(-1)));
["nextBtn", "fsNextBtn"].forEach((id) => on(id, "click", () => playAdjacent(1)));
on("shuffleBtn", "click", () => { state.shuffle = !state.shuffle; if (state.shuffle) ensureCurrentInShuffleHistory(); if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = state.shuffle; saveSettings(true); } renderPlayer(); showToast(state.shuffle ? "Shuffle zapnut (100 % cyklus bez opakování)" : "Shuffle vypnut"); });
on("repeatBtn", "click", () => { const ord = ["off", "all", "one"]; state.repeatMode = ord[(ord.indexOf(state.repeatMode) + 1) % 3]; if (state.settings.rememberPlaybackModes) { state.settings.lastRepeat = state.repeatMode; saveSettings(true); } renderPlayer(); showToast({ off: "Opakování vypnuto", all: "Opakování seznamu", one: "Opakování 1 písničky" }[state.repeatMode]); });
on("queuePill", "click", () => { state.upNextQueue = []; renderQueuePill(); showToast("Fronta vyčištěna"); });

["seekBar", "fsSeekBar"].forEach((id) => on(id, "input", (e) => { const p = +e.target.value; setSeekProgress(p); if (isFinite(audioEl.duration) && audioEl.duration > 0) { audioEl.currentTime = (p / 100) * audioEl.duration; $("currentTime").textContent = formatTime(audioEl.currentTime); if (state.fsLyricsOpen) $("fsCurTime").textContent = formatTime(audioEl.currentTime); } }));
["pitchBar", "fsPitchBar"].forEach((id) => { on(id, "input", (e) => setPitch(e.target.value)); on(id, "dblclick", () => setPitch(0)); });
["pitchResetBtn", "fsPitchResetBtn"].forEach((id) => on(id, "click", () => setPitch(0)));
["reverbBar", "fsReverbBar"].forEach((id) => { on(id, "input", (e) => setReverb(e.target.value)); on(id, "dblclick", () => setReverb(0)); });
["reverbResetBtn", "fsReverbResetBtn"].forEach((id) => on(id, "click", () => setReverb(0)));
["volumeBar", "fsVolumeBar"].forEach((id) => on(id, "input", (e) => { audioEl.volume = +e.target.value; audioEl.muted = audioEl.volume === 0; syncVolumeUI(audioEl.volume); if (state.settings.rememberVolume) { state.settings.lastVolume = Math.round(audioEl.volume * 100); saveSettings(); } }));
["muteBtn", "fsMuteBtn"].forEach((id) => on(id, "click", () => { audioEl.muted = !audioEl.muted; syncVolumeUI(audioEl.muted ? 0 : audioEl.volume); }));

// Context menu & Drag-and-drop
const closeContextMenu = () => { $("contextMenu").classList.remove("open"); state.contextSongId = null; };
on("songsContainer", "contextmenu", (e) => {
  const it = e.target.closest("[data-id]"); if (!it) return; e.preventDefault(); closeCustomSelectMenu();
  state.contextSongId = it.dataset.id; const menu = $("contextMenu");
  menu.innerHTML = `<button class="ctx-item" data-ctx="play">${ICON.play(14)}<span>Přehrát</span></button><button class="ctx-item" data-ctx="upnext">${ICON.next(14)}<span>Přehrát jako další</span></button><button class="ctx-item" data-ctx="add-to-pl">${ICON.plus(14)}<span>Přidat do playlistu</span></button>${state.activePlaylistId ? `<button class="ctx-item danger" data-ctx="remove-from-pl">${ICON.close(14)}<span>Odebrat z playlistu</span></button>` : ""}<div class="ctx-sep"></div><button class="ctx-item" data-ctx="find-lyrics">${ICON.search(14)}<span>Najít lyrics</span></button><button class="ctx-item" data-ctx="edit">${ICON.edit(14)}<span>Upravit</span></button><button class="ctx-item danger" data-ctx="delete">${ICON.trash(14)}<span>Smazat z databáze</span></button>`;
  menu.classList.add("open"); const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(e.clientX, window.innerWidth - r.width - 10))}px`;
  menu.style.top = `${Math.max(8, Math.min(e.clientY, window.innerHeight - r.height - 10))}px`;
});
on("contextMenu", "click", (e) => {
  const b = e.target.closest("[data-ctx]"); if (!b || !state.contextSongId) return;
  const id = state.contextSongId, act = b.dataset.ctx; closeContextMenu();
  if (act === "play") togglePlaySong(id);
  if (act === "upnext") enqueueUpNext(id);
  if (act === "add-to-pl") openAddToPlaylistModal(id);
  if (act === "remove-from-pl" && state.activePlaylistId) { toggleSongInPlaylist(state.activePlaylistId, id, false); showToast("Odebráno z playlistu"); }
  if (act === "find-lyrics") { selectSong(id, false); findLyricsForSelectedSong(); }
  if (act === "edit") openEditModal(id);
  if (act === "delete") openDeleteModal(id);
});
document.addEventListener("click", (e) => { if (!e.target.closest("#contextMenu")) closeContextMenu(); if (!e.target.closest("#customSelectMenu") && !e.target.closest(".custom-select-btn")) closeCustomSelectMenu(); });
window.addEventListener("scroll", (e) => {
  const t = e.target;
  if (t && (t.id === "detailLyrics" || t.id === "fsLyricsScroll" || t.id === "fsLyricsContent" || t.id === "customSelectMenu" || $("customSelectMenu")?.contains(t))) return;
  if (state.contextSongId && (t === document || t === window || (t instanceof Node && t.contains($("songsContainer"))))) closeContextMenu();
  if (csTrigger && (t === document || t === window || (t instanceof Node && t.contains(csTrigger)))) closeCustomSelectMenu();
}, true);

on("songsContainer", "dragstart", (e) => { const it = e.target.closest("[data-id]"); if (!it) return; state.draggingSongId = it.dataset.id; it.classList.add("dragging"); e.dataTransfer.setData("text/plain", state.draggingSongId); });
on("songsContainer", "dragend", () => { state.draggingSongId = null; document.querySelectorAll(".dragging,.drag-over-song,.drag-over-pl").forEach((el) => el.classList.remove("dragging", "drag-over-song", "drag-over-pl")); });
on("songsContainer", "dragover", (e) => { const t = e.target.closest("[data-id]"); if (!state.draggingSongId || !state.activePlaylistId || !t || t.dataset.id === state.draggingSongId) return; e.preventDefault(); document.querySelectorAll(".drag-over-song").forEach((x) => x.classList.remove("drag-over-song")); t.classList.add("drag-over-song"); });
on("songsContainer", "drop", async (e) => {
  const t = e.target.closest("[data-id]"); if (!state.draggingSongId || !state.activePlaylistId || !t || t.dataset.id === state.draggingSongId) return;
  e.preventDefault(); t.classList.remove("drag-over-song");
  const pl = state.playlists.find((p) => p.id === state.activePlaylistId); if (!pl?.songIds) return;
  const from = pl.songIds.indexOf(state.draggingSongId), to = pl.songIds.indexOf(t.dataset.id); if (from < 0 || to < 0) return;
  const ids = [...pl.songIds]; ids.splice(to, 0, ids.splice(from, 1)[0]);
  if (state.settings.sortBy !== "newest") { state.settings.sortBy = "newest"; $("sortSelectLabel").textContent = optionLabel("sortBy", "newest"); saveSettings(true); }
  try { const r = await fetch(`/api/playlists/${pl.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songIds: ids }) }); if (r.ok) { const u = await r.json(); state.playlists[state.playlists.findIndex((x) => x.id === u.id)] = u; renderLibrary(); showToast("Pořadí uloženo"); } } catch {}
});
on("playlistNav", "dragover", (e) => { const n = e.target.closest("[data-playlist-id]"); if (!state.draggingSongId || !n) return; e.preventDefault(); document.querySelectorAll(".drag-over-pl").forEach((x) => x.classList.remove("drag-over-pl")); n.classList.add("drag-over-pl"); });
on("playlistNav", "drop", async (e) => { const n = e.target.closest("[data-playlist-id]"); if (!state.draggingSongId || !n) return; e.preventDefault(); n.classList.remove("drag-over-pl"); await toggleSongInPlaylist(n.dataset.playlistId, state.draggingSongId, true); const pl = state.playlists.find((p) => p.id === n.dataset.playlistId); if (pl) showToast(`Přidáno do „${pl.name}“`); });

// Dropzones & Backdrop clicks
function bindDropzone(zId, iId, onFile) {
  const z = $(zId), inp = $(iId);
  inp.addEventListener("change", () => { if (inp.files?.[0]) onFile(inp.files[0]); });
  ["dragenter", "dragover"].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); z.classList.add("dragover"); }));
  ["dragleave", "drop"].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); z.classList.remove("dragover"); }));
  z.addEventListener("drop", (e) => { if (e.dataTransfer.files?.[0]) onFile(e.dataTransfer.files[0]); });
}
bindDropzone("audioDropzone", "audioInput", (f) => { state.pendingAudioFile = f; $("audioFileLabel").textContent = f.name; $("audioFileSub").textContent = `${(f.size / 1048576).toFixed(2)} MB — připraveno`; if (!$("titleInput").value.trim()) $("titleInput").value = f.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim(); });
bindDropzone("coverDropzone", "coverInput", (f) => { state.pendingCoverFile = f; state.removeCoverFlag = false; $("coverFileLabel").textContent = f.name; $("clearCoverBtn").style.display = "inline-flex"; $("coverPreviewBox").innerHTML = `<img src="${URL.createObjectURL(f)}" alt="" />`; });

[["deleteModal", closeConfirmModal], ["playlistModal", closePlaylistModal], ["addToPlaylistModal", () => $("addToPlaylistModal").classList.remove("open")], ["settingsModal", () => { closeCustomSelectMenu(); $("settingsModal").classList.remove("open"); }], ["playlistImportModal", () => $("playlistImportModal").classList.remove("open")], ["patchNotesModal", () => $("patchNotesModal").classList.remove("open")]].forEach(([id, fn]) => on(id, "click", (e) => { if (e.target === $(id)) fn(); }));

// Audio & Lifecycle Events
audioEl.addEventListener("play", () => { ensureAudioGraph(); applyPitchRate(); syncLibraryCardStates(); renderDetail(); renderPlayer(); updateMediaSession(); startLyricLoop(); });
audioEl.addEventListener("pause", () => { persistPlaybackPosition(true); syncLibraryCardStates(); renderDetail(); renderPlayer(); updateMediaSession(); });
audioEl.addEventListener("ended", () => { if (!state.syncMode) playAdjacent(1, true); });
audioEl.addEventListener("loadedmetadata", () => { applyPitchRate(); updateSeekUI(); renderAbLoop(); updateActiveLyric(false); });
audioEl.addEventListener("seeked", () => { updateSeekUI(); updateActiveLyric(true); });

let lastLwTick = 0;
audioEl.addEventListener("timeupdate", () => {
  enforceAbLoop(); persistPlaybackPosition(false);
  if (document.hidden) return;
  if (state.settings.lightweightMode) { const now = performance.now(); if (now - lastLwTick < 900) return; lastLwTick = now; }
  updateSeekUI(); updateActiveLyric(true);
});

document.addEventListener("visibilitychange", () => {
  const autoLw = state.settings.autoBackgroundLw !== false;
  document.body.classList.toggle("auto-lightweight", document.hidden && autoLw);
  if (document.hidden) {
    persistPlaybackPosition(true);
    if (lyricRafId) { cancelAnimationFrame(lyricRafId); lyricRafId = null; }
    if (autoLw) { clearVisualizers(); ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas); }
  } else {
    if (state.fsLyricsOpen) setWakeLock(true);
    updateSeekUI(); updateActiveLyric(true);
    if (!audioEl.paused && !state.settings.lightweightMode) startLyricLoop();
  }
});

window.addEventListener("beforeunload", () => { setWakeLock(false); persistPlaybackPosition(true); saveSettings(true); });

// Keyboard Shortcuts
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("searchInput").focus(); $("searchInput").select(); return; }
  if (e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); state.settings.lightweightMode = !state.settings.lightweightMode; applyLightweightMode(); saveSettings(true); showToast(state.settings.lightweightMode ? "Lightweight režim zapnut" : "Lightweight režim vypnut"); return; }
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (state.syncMode && !typing) {
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); stampNextSyncLine(); return; }
    if (e.code === "Backspace") { e.preventDefault(); undoSyncLine(); return; }
    if (e.key === "Escape") { e.preventDefault(); cancelSyncMode(); return; }
  }
  if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === "l") { e.preventDefault(); state.fsLyricsOpen ? closeFsLyrics() : openFsLyrics(); return; }
    if (k === "m") { e.preventDefault(); $("muteBtn").click(); return; }
    if (k === "s") { e.preventDefault(); $("shuffleBtn").click(); return; }
    if (k === "r") { e.preventDefault(); $("repeatBtn").click(); return; }
    if (k === "n") { e.preventDefault(); playAdjacent(1); return; }
    if (k === "p") { e.preventDefault(); playAdjacent(-1); return; }
    if (k === "0") { e.preventDefault(); setPitch(0); setReverb(0); showToast("Pitch a Reverb resetovány"); return; }
    if (e.key === "ArrowLeft" && state.playingId && isFinite(audioEl.duration)) { e.preventDefault(); audioEl.currentTime = Math.max(0, audioEl.currentTime - (+state.settings.skipSeconds || 5)); return; }
    if (e.key === "ArrowRight" && state.playingId && isFinite(audioEl.duration)) { e.preventDefault(); audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + (+state.settings.skipSeconds || 5)); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const nv = Math.max(0, Math.min(1, Math.round((audioEl.volume + (e.key === "ArrowUp" ? 0.05 : -0.05)) * 100) / 100)); audioEl.volume = nv; audioEl.muted = nv === 0; syncVolumeUI(nv); return; }
    if (e.code === "Space" && state.playingId) { e.preventDefault(); ensureAudioGraph(); audioEl.paused ? audioEl.play().catch(() => {}) : audioEl.pause(); return; }
  }
  if (e.key === "Escape") {
    closeContextMenu(); closeCustomSelectMenu();
    if (state.fsLyricsOpen) { closeFsLyrics(); return; }
    ["patchNotesModal", "playlistImportModal", "playlistModal", "addToPlaylistModal", "settingsModal"].forEach((id) => $(id).classList.remove("open"));
    closeConfirmModal();
  }
});

applyInitialSettings();
loadSongs();
