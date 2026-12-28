function saveUiSession() {
  if (!uiSessionReady) return;
  try { localStorage.setItem(UI_SESSION_KEY, JSON.stringify(captureUiSession())); } catch {}
}

function restoreUiSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(UI_SESSION_KEY) || "null"); } catch {}
  if (!s || typeof s !== "object") return;
  if (s.artistView && !s.activePlaylistId) setArtistView(true);
  if (s.activePlaylistId && state.playlists.some((p) => p.id === s.activePlaylistId)) {
    state.activePlaylistId = s.activePlaylistId;
  }
  if (s.selectedId && getSong(s.selectedId)) {
    state.selectedId = s.selectedId;
  } else if (!state.selectedId && s.playingId && getSong(s.playingId)) {
    state.selectedId = s.playingId;
  }
  if (s.statsTab) state.statsActiveTab = s.statsTab;
  renderSidebar(); renderLibrary(); renderDetail(); renderPlayer();
  applyDynamicColor(getSong(state.playingId || state.selectedId));
  if (s.queueOpen) toggleQueueDrawer(true);
  if (s.activeView === "fullscreen") {
    if (getSong(state.playingId || state.selectedId)) {
      openFsLyrics(s.fsStyle || state.settings.fsDefaultStyle || "lyrics");
      if (s.fsGradOpen && allowCoverColors()) {
        $("fsGradPopover")?.classList.add("open");
        $("fsColorsBtn")?.classList.add("active");
        renderCoverGradientPicker();
      }
    }
  } else if (s.activeView === "settings") {
    renderSettingsStats(); syncSettingsControls(); renderCoverGradientPicker(); updateAutoTagCoverageBadge(); pollAutoTagStatus(true); refreshStorageInfo();
    $("settingsModal")?.classList.add("open");
  } else if (s.activeView === "stats") {
    openStatsModal();
  } else if (s.activeView === "sync") {
    openSyncModal();
  } else if (s.activeView === "patchNotes") {
    openPatchNotes();
  } else if (s.activeView === "lyricCard") {
    const song = getSong(state.playingId || state.selectedId);
    if (song && window.pulseFun?.openLyricCard) window.pulseFun.openLyricCard(song);
  }
}

// ===================== LOAD APP DATA =====================
async function loadSongs() {
  try {
    const [sr, pr, setr, statr] = await Promise.all([
      fetch("/api/songs"),
      fetch("/api/playlists").catch(() => null),
      fetch("/api/settings").catch(() => null),
      fetch("/api/stats").catch(() => null),
    ]);
    if (!sr.ok) throw new Error();
    state.serverAvailable = true; $("serverBanner").classList.remove("visible");
    state.songs = (await sr.json()) || []; rebuildSongMap(); restoreShuffleState(); state.playlists = pr?.ok ? await pr.json() : [];
    state.stats = statr?.ok ? pulseStats.recover((await statr.json()) || {}) : {};
    if (setr?.ok) {
      const srv = await setr.json(), loc = loadRawLocalSettings();
      if (srv && Object.keys(srv).length) {
        const mergedSongGrads = { ...(loc.songGradients && typeof loc.songGradients === "object" ? loc.songGradients : {}), ...(srv.songGradients && typeof srv.songGradients === "object" ? srv.songGradients : {}) };
        const mergedLcPrefs = {
          ...DEFAULT_SETTINGS.lyricCardPrefs,
          ...(loc.lyricCardPrefs && typeof loc.lyricCardPrefs === "object" ? loc.lyricCardPrefs : {}),
          ...(srv.lyricCardPrefs && typeof srv.lyricCardPrefs === "object" ? srv.lyricCardPrefs : {}),
        };
        state.settings = { ...DEFAULT_SETTINGS, ...loc, ...srv, songGradients: mergedSongGrads, lyricCardPrefs: mergedLcPrefs };
        try { localStorage.setItem("songdb_settings", JSON.stringify(state.settings)); } catch {}
        applyInitialSettings();
      }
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
  updateSidebarStatsBadge();
  renderSidebar(); renderLibrary(); renderDetail(); renderPlayer();
  restoreUiSession();
  lastColorKey = "";
  applyDynamicColor(getSong(state.playingId || state.selectedId));
  uiSessionReady = true;
  observeUiSessionTargets();
  attachSidebarModalObservers();
  window.SlidingPill?.updateAll(true);
  saveUiSession();
  if (state.serverAvailable) { pollPlaylistImport(true); pollAutoTagStatus(true); refreshSyncInfo(); }
  setTimeout(dismissLaunchSplash, 110);
}
