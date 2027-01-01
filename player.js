function applyPlayerStyle() {
  const isVinyl = (state.settings.playerStyle || "classic") === "vinyl";
  document.body.classList.toggle("player-vinyl", isVinyl);
  const btn = $("playerStyleToggleBtn");
  if (btn) btn.classList.toggle("active", isVinyl);
  syncVinylSpinSpeed();
}

function syncVinylSpinSpeed() {
  const rate = Math.max(0.45, Math.min(2.2, Number(audioEl.playbackRate) || 1));
  document.documentElement.style.setProperty("--vinyl-spin-dur", `${(8 / rate).toFixed(2)}s`);
  document.body.classList.toggle("is-playing", Boolean(state.playingId && !audioEl.paused));
}

let fsStyleAnimTimer = null;
function applyFsStyle(styleVal = null) {
  const allowed = ["lyrics", "vinyl", "poster", "zen"];
  const ov = $("fsLyricsOverlay");
  const prev = ov?.dataset.fsStyle || state.settings.fsStyle || "lyrics";
  const next = allowed.includes(styleVal) ? styleVal : (allowed.includes(state.settings.fsStyle) ? state.settings.fsStyle : "lyrics");
  state.settings.fsStyle = next;
  if (ov) {
    ov.dataset.fsStyle = next;
    if (state.fsLyricsOpen && prev !== next && !state.settings.lightweightMode) {
      ov.classList.remove("fs-style-anim");
      void ov.offsetWidth;
      ov.classList.add("fs-style-anim");
      clearTimeout(fsStyleAnimTimer);
      fsStyleAnimTimer = setTimeout(() => ov.classList.remove("fs-style-anim"), 460);
    }
  }
  $("fsStyleTabs")?.querySelectorAll("[data-fs-style]").forEach((b) => b.classList.toggle("active", b.dataset.fsStyle === next));
  if (state.fsLyricsOpen && next !== "zen") {
    requestAnimationFrame(() => syncFsActiveLyric(state.activeLyricIdx, true));
  }
}

function openFsLyrics(styleOverride = null) {
  const song = getSong(state.playingId || state.selectedId);
  if (!song) return showToast("Nejprve vyber písničku.", true);
  state.fsLyricsOpen = true; $("fsLyricsOverlay").classList.add("open"); setWakeLock(true);
  vizSizeCache.delete("fsVisualizerCanvas");
  applyFsStyle(styleOverride || state.settings.fsStyle || state.settings.fsDefaultStyle || "lyrics"); syncFsVizLabel();
  lastSeekPctStr = ""; updateSeekUI();
  applyDynamicColor(song); renderFsLyrics(true); syncFsActiveLyric(state.activeLyricIdx, true);
  if (!audioEl.paused) { ensureAudioGraph(); startLyricLoop(); }
}

function closeFsGradPopover() {
  $("fsGradPopover")?.classList.remove("open");
  $("fsColorsBtn")?.classList.remove("active");
}

function closeFsLyrics() {
  if (!state.fsLyricsOpen) return;
  closeFsGradPopover();
  $("fsUpNextCard")?.classList.remove("visible");
  state.fsLyricsOpen = false; $("fsLyricsOverlay").classList.remove("open");
  setWakeLock(false);
  releaseCanvas("fsVisualizerCanvas");
}

// ===================== PLAYBACK, SHUFFLE, QUEUE & A-B LOOP =====================
function selectSong(id, openMobile = false) {
  if (state.syncMode && id !== state.selectedId) cancelSyncMode();
  state.selectedId = id;
  if (openMobile && window.innerWidth <= 960) $("detailPane").classList.add("mobile-open");
  if (!state.playingId || audioEl.paused) applyDynamicColor(getSong(id));
  syncLibraryCardStates(); renderDetail();
  saveUiSession();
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

const QUEUE_FILTER_LABELS = {
  top: "Nejhranější",
  recent: "Nedávno hrané",
  lyrics: "S lyrics",
  instrumental: "S instrumentálem",
};

function getQueueSongs(plId = state.playQueuePlaylistId, filter = state.playQueueFilter || "all") {
  let list = [...getPlaylistSongs(plId)];
  if (filter === "lyrics") list = list.filter((s) => Boolean(s.lyrics?.trim()));
  else if (filter === "instrumental") list = list.filter((s) => Boolean(s.instrumentalFile));
  else if (filter === "top") {
    list = list.filter((s) => { const st = getSongStat(s.id); return st.totalSeconds > 0 || st.playCount > 0; });
    list.sort((a, b) => {
      const sa = getSongStat(a.id), sb = getSongStat(b.id);
      return (sb.totalSeconds - sa.totalSeconds) || (sb.playCount - sa.playCount);
    });
  } else if (filter === "recent") {
    list = list.filter((s) => getSongStat(s.id).lastPlayedAt > 0);
    list.sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
  }
  if (typeof hasActiveAdvFilters === "function" && hasActiveAdvFilters()) {
    list = list.filter(matchesAdvFilters);
  }
  return list;
}

function getPlayableQueue() {
  return getQueueSongs(state.playQueuePlaylistId, state.playQueueFilter || "all").filter((s) => s.audioFile);
}

const getShuffleQueueKey = () => {
  const adv = typeof getAdvFilterSignature === "function" ? getAdvFilterSignature() : "";
  return `${state.playQueuePlaylistId || "__all__"}::${state.playQueueFilter || "all"}${adv ? `::${adv}` : ""}`;
};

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

// 100% Full-Cycle Shuffle Bag + 80% Cross-Cycle Cooldown + Deterministic Preview for Queue Drawer
function ensureShufflePreview(playable, count = 20) {
  const n = playable.length;
  if (n <= 1) { state.shufflePreview = []; return []; }
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  state.shufflePreview = (state.shufflePreview || []).filter((id) => playableIds.has(id) && id !== state.playingId);
  const want = Math.min(count, n - 1);
  if (state.shufflePreview.length >= want) return state.shufflePreview;

  const bagPlayed = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
  if (state.playingId && playableIds.has(state.playingId)) bagPlayed.add(state.playingId);
  state.shufflePreview.forEach((id) => bagPlayed.add(id));

  const noRepeatWindow = Math.min(n - 1, Math.max(1, Math.floor(n * 0.8)));
  const recentOrder = [];
  const startIdx = state.shuffleCursor >= 0 ? Math.min(state.shuffleCursor, state.shuffleHistory.length - 1) : state.shuffleHistory.length - 1;
  for (let i = Math.max(0, startIdx - noRepeatWindow); i <= startIdx; i++) {
    const sid = state.shuffleHistory[i];
    if (sid && playableIds.has(sid)) recentOrder.push(sid);
  }
  if (state.playingId && playableIds.has(state.playingId) && recentOrder[recentOrder.length - 1] !== state.playingId) recentOrder.push(state.playingId);
  state.shufflePreview.forEach((id) => recentOrder.push(id));

  let safety = 0;
  while (state.shufflePreview.length < want && safety++ < want * 4) {
    let unplayed = playable.filter((s) => !bagPlayed.has(s.id));
    if (!unplayed.length) {
      bagPlayed.clear();
      if (state.playingId) bagPlayed.add(state.playingId);
      state.shufflePreview.forEach((id) => bagPlayed.add(id));
      unplayed = playable.filter((s) => !bagPlayed.has(s.id));
      if (!unplayed.length) break;
    }
    const recentSet = new Set(recentOrder.slice(-noRepeatWindow));
    const prevSet = new Set(state.shufflePreview);
    let cands = unplayed.filter((s) => !recentSet.has(s.id) && !prevSet.has(s.id));
    if (!cands.length) cands = unplayed.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) cands = playable.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) break;
    const pick = cands[randInt(cands.length)];
    state.shufflePreview.push(pick.id);
    bagPlayed.add(pick.id);
    recentOrder.push(pick.id);
  }
  return state.shufflePreview;
}

function pickNextShuffleSong(playable) {
  const n = playable.length;
  if (n <= 1) return playable[0] || null;
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  ensureShufflePreview(playable, 20);
  let pickId = null;
  while (state.shufflePreview.length) {
    const cand = state.shufflePreview.shift();
    if (cand && cand !== state.playingId && playableIds.has(cand)) { pickId = cand; break; }
  }
  const pick = (pickId && getSong(pickId)) || playable[randInt(n)];
  if (pick) {
    const bag = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
    if (state.playingId && playableIds.has(state.playingId)) bag.add(state.playingId);
    bag.add(pick.id);
    if (bag.size >= n) state.shuffleBags[qKey] = [pick.id];
    else state.shuffleBags[qKey] = [...bag];
    persistShuffleState();
    ensureShufflePreview(playable, 20);
  }
  return pick;
}

// ===================== INSTRUMENTAL / KARAOKE SWITCHING (RACE-SAFE) =====================
let instrumentalSwitchSeq = 0;
let pendingInstrumentalSwitch = null;
let vizSwitchHoldUntilTs = 0;
const isVizSwitchHolding = () => Boolean(pendingInstrumentalSwitch) || performance.now() < vizSwitchHoldUntilTs;

function cancelPendingInstrumentalSwitch() {
  instrumentalSwitchSeq++;
  vizSwitchHoldUntilTs = 0;
  if (pendingInstrumentalSwitch) {
    try { pendingInstrumentalSwitch.cleanup(); } catch {}
    pendingInstrumentalSwitch = null;
    restoreFadeGain(false);
  }
}

function getAudioUrlForSong(song, useInstrumental = false) {
  if (!song) return "";
  if (useInstrumental && song.instrumentalFile) {
    const v = encodeURIComponent(String(song.instrumentalUpdatedAt || song._ts || ""));
    return v ? `${song.instrumentalFile}?v=${v}` : song.instrumentalFile;
  }
  return song.audioFile || "";
}

function syncInstrumentalButtons() {
  const playingSong = getSong(state.playingId);
  const selectedSong = getSong(state.selectedId);
  const hasPlayingInst = Boolean(playingSong?.instrumentalFile);
  const hasSelectedInst = Boolean(selectedSong?.instrumentalFile);
  const activePlayingInst = Boolean(hasPlayingInst && state.instrumentalMode);
  const activeSelectedInst = Boolean(hasSelectedInst && state.playingId === selectedSong?.id && state.instrumentalMode);

  const pBtn = $("instrumentalBtn");
  if (pBtn) {
    pBtn.style.display = hasPlayingInst ? "inline-flex" : "none";
    pBtn.classList.toggle("active", activePlayingInst);
    pBtn.title = activePlayingInst ? "Zpět na Originál (K)" : "Přepnout na Instrumentál / Karaoke (K)";
  }

  const dBtn = $("detailInstrumentalBtn");
  if (dBtn) {
    dBtn.style.display = hasSelectedInst ? "inline-flex" : "none";
    dBtn.classList.toggle("active", activeSelectedInst);
    dBtn.title = activeSelectedInst ? "Zpět na Originál (K)" : "Přepnout na Instrumentál / Karaoke (K)";
  }

  const dBadgeBtn = $("detailInstBadgeBtn");
  if (dBadgeBtn) {
    dBadgeBtn.style.display = hasSelectedInst ? "inline-flex" : "none";
    dBadgeBtn.classList.toggle("active", activeSelectedInst);
    dBadgeBtn.title = activeSelectedInst ? "Instrumentál aktivní — kliknutím přepneš na Originál (K)" : "Obsahuje instrumentál — kliknutím přepneš na Karaoke (K)";
  }

  const fBtn = $("fsInstrumentalBtn");
  const fLbl = $("fsInstrumentalLabel");
  if (fBtn) {
    const fsSong = playingSong || selectedSong;
    const fsHasInst = Boolean(fsSong?.instrumentalFile);
    const fsActive = Boolean(fsHasInst && state.playingId === fsSong?.id && state.instrumentalMode);
    fBtn.style.display = fsHasInst ? "flex" : "none";
    fBtn.classList.toggle("active", fsActive);
  }
  if (fLbl) fLbl.textContent = activePlayingInst ? "Instrumentál" : "Karaoke";
}

function toggleInstrumentalMode(forceValue = null, songIdOverride = null) {
  const targetId = songIdOverride || state.playingId || state.selectedId;
  const song = getSong(targetId);
  if (!song || !song.instrumentalFile) {
    if (forceValue === null) showToast("Tato skladba nemá nahraný instrumentál.", true);
    return;
  }
  // If user clicked detail button on a different song that isn't currently playing, start it in instrumental mode
  if (state.playingId !== song.id) {
    togglePlaySong(song.id, undefined, true, forceValue === null ? true : Boolean(forceValue));
    return;
  }

  const nextMode = forceValue !== null ? Boolean(forceValue) : !state.instrumentalMode;
  const savedTime = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.resumeTime
    : (isFinite(audioEl.currentTime) ? audioEl.currentTime : 0);
  const savedPlaying = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.wasPlaying
    : !audioEl.paused;
  const switchStartedPerf = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.switchStartedPerf
    : performance.now();

  if (pendingInstrumentalSwitch) {
    try { pendingInstrumentalSwitch.cleanup(); } catch {}
    pendingInstrumentalSwitch = null;
  }
  clearTimeout(fadePauseTimer); fadePauseTimer = null;

  const seq = ++instrumentalSwitchSeq;
  state.instrumentalMode = nextMode;
  syncInstrumentalButtons();

  const nextUrl = getAudioUrlForSong(song, nextMode);
  if (!nextUrl) {
    state.instrumentalMode = false;
    syncInstrumentalButtons();
    restoreFadeGain(false);
    return;
  }

  let settled = false;
  let swapTimer = null;
  let fallbackTimer = null;
  let seekTimer = null;
  let seekDone = false;

  const cleanup = () => {
    audioEl.removeEventListener("loadedmetadata", onLoaded);
    audioEl.removeEventListener("seeked", onSeeked);
    if (swapTimer) { clearTimeout(swapTimer); swapTimer = null; }
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    if (seekTimer) { clearTimeout(seekTimer); seekTimer = null; }
  };

  const finishSwitch = () => {
    if (seekDone || seq !== instrumentalSwitchSeq) return;
    seekDone = true;
    cleanup();
    pendingInstrumentalSwitch = null;
    applyPitchRate();
    if (savedPlaying) {
      vizSwitchHoldUntilTs = performance.now() + 320;
      if (fadeGainNode && audioCtx) {
        const t = audioCtx.currentTime;
        fadeInActiveUntilTs = performance.now() + 100;
        fadeGainNode.gain.cancelScheduledValues(t);
        fadeGainNode.gain.setValueAtTime(0.0001, t);
        fadeGainNode.gain.linearRampToValueAtTime(1, t + 0.065);
      } else {
        restoreFadeGain(false);
      }
      audioEl.play().catch(() => {});
    } else {
      vizSwitchHoldUntilTs = 0;
      restoreFadeGain(false);
    }
    updateSeekUI();
    updateActiveLyric(true);
    updateMediaSession(song);
  };

  const onSeeked = () => {
    if (seq !== instrumentalSwitchSeq) return;
    finishSwitch();
  };

  const onLoaded = () => {
    if (settled || seq !== instrumentalSwitchSeq) { cleanup(); return; }
    settled = true;
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    audioEl.removeEventListener("loadedmetadata", onLoaded);
    const dur = isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : savedTime;
    const elapsed = savedPlaying ? Math.min(0.6, ((performance.now() - switchStartedPerf) / 1000) * (audioEl.playbackRate || 1)) : 0;
    const targetTime = Math.max(0, Math.min(savedTime + elapsed, Math.max(0, dur - 0.08)));
    if (targetTime <= 0.05) {
      finishSwitch();
      return;
    }
    audioEl.addEventListener("seeked", onSeeked);
    seekTimer = setTimeout(() => finishSwitch(), 450);
    try { audioEl.currentTime = targetTime; } catch { finishSwitch(); }
  };

  const startLoad = () => {
    if (seq !== instrumentalSwitchSeq) return;
    audioEl.addEventListener("loadedmetadata", onLoaded);
    fallbackTimer = setTimeout(() => {
      if (!settled && seq === instrumentalSwitchSeq) onLoaded();
    }, 4000);
    audioEl.src = nextUrl;
    audioEl.load();
  };

  pendingInstrumentalSwitch = { seq, resumeTime: savedTime, wasPlaying: savedPlaying, switchStartedPerf, cleanup };
  if (savedPlaying) vizSwitchHoldUntilTs = performance.now() + 900;
  ensureAudioGraph();
  if (savedPlaying && fadeGainNode && audioCtx) {
    const t = audioCtx.currentTime;
    fadeInActiveUntilTs = 0;
    fadeGainNode.gain.cancelScheduledValues(t);
    fadeGainNode.gain.setValueAtTime(Math.max(0.0001, fadeGainNode.gain.value), t);
    fadeGainNode.gain.linearRampToValueAtTime(0.0001, t + 0.04);
    swapTimer = setTimeout(startLoad, 42);
  } else {
    startLoad();
  }
  showToast(nextMode ? "Přepnuto na Instrumentál (Karaoke)" : "Přepnuto na Originál");
}

function togglePlaySong(id, queuePlId = undefined, recordHistory = true, startInstrumental = null, queueFilter = undefined) {
  const song = getSong(id);
  if (!song?.audioFile) return showToast("Tato písnička nemá audio soubor.", true);
  const prevQueuePl = state.playQueuePlaylistId;
  const prevQueueFilter = state.playQueueFilter || "all";
  if (queuePlId !== undefined) state.playQueuePlaylistId = queuePlId;
  else if (state.playingId !== id) state.playQueuePlaylistId = state.activePlaylistId;
  if (queueFilter !== undefined) state.playQueueFilter = queueFilter || "all";
  else if (queuePlId !== undefined && queuePlId !== prevQueuePl) state.playQueueFilter = "all";
  else if (queuePlId === undefined && state.playingId !== id) state.playQueueFilter = state.searchFilter || "all";
  if ((state.playQueueFilter === "instrumental" && !song.instrumentalFile) || (state.playQueueFilter === "lyrics" && !song.lyrics?.trim())) {
    state.playQueueFilter = "all";
  }
  if (prevQueuePl !== state.playQueuePlaylistId || prevQueueFilter !== state.playQueueFilter) state.shufflePreview = [];

  ensureAudioGraph(); state.selectedId = id;
  clearTimeout(fadePauseTimer); fadePauseTimer = null;
  if (state.playingId === id) {
    smoothPlayOrPause();
  } else {
    cancelPendingInstrumentalSwitch();
    const wantInstrumental = startInstrumental !== null ? Boolean(startInstrumental) : Boolean(state.instrumentalMode);
    state.instrumentalMode = Boolean(wantInstrumental && song.instrumentalFile);
    flushListeningTime(true);
    playCountedId = null;
    state.playingId = id; state.loopA = state.loopB = null;
    if (recordHistory) recordShuffleHistory(id);
    restoreFadeGain(false);
    audioEl.src = getAudioUrlForSong(song, state.instrumentalMode); setSeekProgress(0);
    audioEl.play().catch(() => showToast("Nepodařilo se přehrát soubor.", true));
    applyDynamicColor(song); updateMediaSession(song);
    if ($("detailLyrics")) $("detailLyrics").scrollTop = 0;
    if (state.activeTranslationLang && state.translationMode !== "original") scheduleAutoTranslate(song);
  }
  syncLibraryCardStates(); renderDetail(); renderPlayer();
  if (state.queueDrawerOpen) renderQueueDrawer();
}

function playAdjacent(step, isAutoEnd = false) {
  if(step>0 && !isAutoEnd && !audioEl.paused && audioEl.currentTime<audioEl.duration*.8) pulseHistory.update(state.playingId,0,true);
  if (isAutoEnd && state.repeatMode === "one" && state.playingId) { audioEl.currentTime = 0; audioEl.play().catch(() => {}); return; }
  if (step > 0 && state.upNextQueue.length) {
    while (state.upNextQueue.length) {
      const s = getSong(state.upNextQueue.shift());
      if (s?.audioFile) { renderQueuePill(); togglePlaySong(s.id, state.playQueuePlaylistId, true, null, state.playQueueFilter); return; }
    }
    renderQueuePill();
  }
  const playable = getPlayableQueue();
  if (!playable.length) return;
  const playableIds = new Set(playable.map((s) => s.id));
  if (playable.length === 1 && playable[0].id === state.playingId) {
    if (isAutoEnd && state.repeatMode === "off") { syncLibraryCardStates(); renderDetail(); renderPlayer(); return; }
    audioEl.currentTime = 0; audioEl.play().catch(() => {}); return;
  }
  if (state.shuffle && playable.length > 1) {
    ensureCurrentInShuffleHistory();
    if (step < 0) {
      for (let i = state.shuffleCursor - 1; i >= 0; i--) {
        const pid = state.shuffleHistory[i];
        if (pid && pid !== state.playingId && playableIds.has(pid) && getSong(pid)?.audioFile) {
          state.shuffleCursor = i; persistShuffleState(); togglePlaySong(pid, state.playQueuePlaylistId, false, null, state.playQueueFilter); return;
        }
      }
      if (state.playingId && isFinite(audioEl.currentTime) && audioEl.currentTime > 2) { audioEl.currentTime = 0; updateSeekUI(); return; }
      const pick = pickNextShuffleSong(playable);
      if (pick) { state.shuffleHistory.unshift(pick.id); state.shuffleCursor = 0; persistShuffleState(); togglePlaySong(pick.id, state.playQueuePlaylistId, false, null, state.playQueueFilter); }
      return;
    }
    for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length; i++) {
      const nid = state.shuffleHistory[i];
      if (nid && nid !== state.playingId && playableIds.has(nid) && getSong(nid)?.audioFile) {
        state.shuffleCursor = i; persistShuffleState(); togglePlaySong(nid, state.playQueuePlaylistId, false, null, state.playQueueFilter); return;
      }
    }
    const pick = pickNextShuffleSong(playable);
    if (pick) togglePlaySong(pick.id, state.playQueuePlaylistId, true, null, state.playQueueFilter);
    return;
  }
  const idx = playable.findIndex((s) => s.id === state.playingId);
  if (isAutoEnd && state.repeatMode === "off" && idx === playable.length - 1) { syncLibraryCardStates(); renderDetail(); renderPlayer(); return; }
  togglePlaySong(playable[(idx + step + playable.length) % playable.length].id, state.playQueuePlaylistId, true, null, state.playQueueFilter);
}

