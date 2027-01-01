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

function formatBytesMb(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function renderStorageInfoUI(d) {
  if (!d) return;
  const mbText = formatBytesMb(d.totalBytes);
  if ($("storageSizeBadge")) $("storageSizeBadge").textContent = mbText;
  if ($("navBadgeStorage")) { $("navBadgeStorage").textContent = mbText; $("navBadgeStorage").style.display = "inline-flex"; }
  const orphTxt = d.orphanCount > 0
    ? `${d.orphanCount} osiřelých souborů (${formatBytesMb(d.orphanBytes)} k uvolnění)`
    : "Žádné osiřelé soubory";
  if ($("storageDetailDesc")) {
    $("storageDetailDesc").textContent = `Audio: ${formatBytesMb(d.audioBytes)} • Covery: ${formatBytesMb(d.coverBytes)} • ${orphTxt}`;
  }
  const btn = $("cleanupStorageBtn");
  if (btn) btn.disabled = d.orphanCount === 0;
}

async function refreshStorageInfo() {
  if (!state.serverAvailable) return;
  try {
    const res = await fetch("/api/storage-info");
    if (res.ok) renderStorageInfoUI(await res.json());
  } catch {}
}

async function runStorageCleanup() {
  if (!state.serverAvailable) return showToast("Pro vyčištění spusťte server přes spustit.bat.", true);
  const btn = $("cleanupStorageBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Čistím..."; }
  try {
    const res = await fetch("/api/storage-cleanup", { method: "POST" });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Chyba při čištění");
    renderStorageInfoUI(d);
    if (d.deletedCount > 0) showToast(`Vyčištěno ${d.deletedCount} souborů (uvolněno ${formatBytesMb(d.freedBytes)})`);
    else showToast("Úložiště je čisté — žádné osiřelé soubory");
  } catch (err) {
    showToast(err.message || "Chyba při čištění úložiště", true);
  } finally {
    if (btn) btn.textContent = "Vyčistit nepoužívané soubory";
  }
}

const LW_PRESETS = {
  ultra: { lwKeepCovers: false, lwStaticColors: false, lwVisualizer: "off", lwTextOnlyFs: true, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: true, lwLyricInterval: 450 },
  balanced: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "off", lwTextOnlyFs: false, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: false, lwLyricInterval: 250 },
  visual: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "simple15", lwTextOnlyFs: false, lwKeepAnimations: true, lwKeepFsBlur: true, lwCompactList: false, lwLyricInterval: 100 },
};

function detectActiveLwPreset() {
  const s = state.settings;
  if (!s.lightweightMode) return "";
  for (const [k, p] of Object.entries(LW_PRESETS)) {
    const match = Boolean(s.lwKeepCovers) === p.lwKeepCovers
      && Boolean(s.lwStaticColors) === p.lwStaticColors
      && (s.lwVisualizer || "off") === p.lwVisualizer
      && Boolean(s.lwTextOnlyFs) === p.lwTextOnlyFs
      && Boolean(s.lwKeepAnimations) === p.lwKeepAnimations
      && Boolean(s.lwKeepFsBlur) === p.lwKeepFsBlur
      && Boolean(s.lwCompactList) === p.lwCompactList
      && Number(s.lwLyricInterval || 250) === p.lwLyricInterval;
    if (match) return k;
  }
  return "custom";
}

function renderLwStatusStrip() {
  const s = state.settings;
  const lw = Boolean(s.lightweightMode);
  if ($("navBadgeLw")) $("navBadgeLw").style.display = lw ? "inline-flex" : "none";
  const activePreset = detectActiveLwPreset();
  $("lwPresetChips")?.querySelectorAll("[data-lw-preset]").forEach((b) => {
    b.classList.toggle("active", b.dataset.lwPreset === activePreset);
  });
  const strip = $("lwStatusStrip");
  if (!strip) return;
  if (!lw) {
    strip.innerHTML = `<span class="lw-status-pill">Stav: Plný vizuál (${Number(s.visualizerFps || 30)} FPS)</span><span class="lw-status-pill">Kliknutím na profil výše zapneš LW</span>`;
    return;
  }
  const pills = [
    [s.lwVisualizer === "simple15" ? "Canvas: 15 FPS" : "Canvas: Vypnut", s.lwVisualizer !== "simple15"],
    [s.lwKeepCovers ? "Covery: Statické" : "Covery: Skryté", !s.lwKeepCovers],
    [s.lwStaticColors ? "Barvy: 1× statické" : "Barvy: Výchozí", !s.lwStaticColors],
    [s.lwKeepAnimations ? "Přechody: Lehké" : "Animace: 0 %", !s.lwKeepAnimations],
    [s.lwTextOnlyFs ? "FS: AMOLED Text-only" : (s.lwKeepFsBlur ? "FS: Statický blur" : "FS: Čistý"), !s.lwKeepFsBlur],
    [`Lyrics: ${Number(s.lwLyricInterval || 250)} ms`, Number(s.lwLyricInterval || 250) >= 250],
  ];
  strip.innerHTML = pills.map(([txt, eco]) => `<span class="lw-status-pill ${eco ? "eco" : ""}">${txt}</span>`).join("");
}

function applyLwPreset(name) {
  const p = LW_PRESETS[name];
  if (!p) return;
  Object.assign(state.settings, p, { lightweightMode: true });
  applyLightweightMode();
  saveSettings(true);
  const labels = { ultra: "Ultra úspora", balanced: "Vyvážený LW", visual: "Lehký vizuál" };
  showToast(`Lightweight profil: ${labels[name] || name}`);
}

function applyAppearanceSettings() {
  const s = state.settings;
  document.body.classList.toggle("amoled-black", Boolean(s.amoledBlack));
  document.body.classList.toggle("ui-compact", s.uiDensity === "compact");
  document.body.classList.toggle("hide-time-badges", s.showPlayTimeBadges === false);
  document.body.classList.toggle("hide-lyric-times", s.showLyricTimestamps === false);
  if (!s.fsAutoHideControls) $("fsLyricsOverlay")?.classList.remove("fs-idle");
  if (state.fsLyricsOpen) setWakeLock(s.keepScreenAwake !== false);
}

// Sleep Timer (PC)
let sleepTimerEndTs = 0, sleepTimerTrackOnly = false, sleepTimerTickId = null;
function renderSleepTimerUI() {
  const badge = $("sleepTimerBadge"), desc = $("sleepTimerStatusDesc"), navB = $("navBadgeSleep");
  const chips = $("sleepTimerChips");
  if (sleepTimerTrackOnly) {
    if (badge) badge.textContent = "Po skladbě";
    if (desc) desc.textContent = "Přehrávání se zastaví hned po dohrání aktuální písničky.";
    if (navB) { navB.textContent = "1×"; navB.style.display = "inline-flex"; }
    chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "track"));
    return;
  }
  if (sleepTimerEndTs > Date.now()) {
    const remSec = Math.max(1, Math.ceil((sleepTimerEndTs - Date.now()) / 1000));
    const m = Math.floor(remSec / 60), sc = remSec % 60;
    const fmt = `${m}:${String(sc).padStart(2, "0")}`;
    if (badge) badge.textContent = fmt;
    if (desc) desc.textContent = `Hudba se automaticky ztiší a zastaví za ${fmt}.`;
    if (navB) { navB.textContent = `${Math.max(1, Math.ceil(remSec / 60))}m`; navB.style.display = "inline-flex"; }
    return;
  }
  if (badge) badge.textContent = "Vypnuto";
  if (desc) desc.textContent = "Časovač není aktivní.";
  if (navB) navB.style.display = "none";
  chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "0"));
}

function setSleepTimer(mode) {
  clearInterval(sleepTimerTickId); sleepTimerTickId = null;
  sleepTimerEndTs = 0; sleepTimerTrackOnly = false;
  if (mode === "track") {
    sleepTimerTrackOnly = true;
    renderSleepTimerUI();
    showToast("Časovač: hudba se zastaví po této skladbě");
    return;
  }
  const mins = Number(mode) || 0;
  if (mins <= 0) {
    renderSleepTimerUI();
    showToast("Časovač vypnutí zrušen");
    return;
  }
  sleepTimerEndTs = Date.now() + mins * 60000;
  $("sleepTimerChips")?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === String(mins)));
  renderSleepTimerUI();
  showToast(`Časovač nastaven na ${mins} min`);
  sleepTimerTickId = setInterval(() => {
    if (Date.now() >= sleepTimerEndTs) {
      clearInterval(sleepTimerTickId); sleepTimerTickId = null; sleepTimerEndTs = 0;
      renderSleepTimerUI();
      if (!audioEl.paused) {
        if (state.settings.smoothFadePause) smoothPlayOrPause();
        else audioEl.pause();
      }
      showToast("Časovač vypnutí: přehrávání zastaveno");
    } else {
      renderSleepTimerUI();
    }
  }, 1000);
}

let focusSavedPanels = null;
function toggleFocusMode(force = null) {
  const next = force !== null ? Boolean(force) : !state.focusMode;
  if (next === state.focusMode) return;
  if (next) {
    focusSavedPanels = {
      leftCollapsed: Boolean(state.settings.leftCollapsed),
      rightCollapsed: Boolean(state.settings.rightCollapsed),
    };
    if (!state.selectedId) {
      state.selectedId = state.playingId || state.songs[0]?.id || null;
      if (state.selectedId) renderDetail();
    }
    state.focusMode = true;
    document.body.classList.add("focus-mode");
  } else {
    state.focusMode = false;
    document.body.classList.remove("focus-mode");
    if (focusSavedPanels) {
      state.settings.leftCollapsed = focusSavedPanels.leftCollapsed;
      state.settings.rightCollapsed = focusSavedPanels.rightCollapsed;
      focusSavedPanels = null;
      applyPanelStates();
    }
    requestAnimationFrame(() => window.SlidingPill?.updateAll(true));
  }
}

// Settings Navigation Tabs + Live Search + JSON Backup
let activeSettingsTab = "appearance";
function setSettingsTab(tab) {
  activeSettingsTab = tab || "appearance";
  $("settingsNav")?.querySelectorAll("[data-settings-tab]").forEach((b) => b.classList.toggle("active", b.dataset.settingsTab === activeSettingsTab));
  $("settingsMain")?.querySelectorAll("[data-settings-pane]").forEach((p) => p.classList.toggle("active", p.dataset.settingsPane === activeSettingsTab));
  if ($("settingsMain")) $("settingsMain").scrollTop = 0;
  window.SlidingPill?.update($("settingsNav"));
}

function filterSettingsSearch(rawQ) {
  const q = String(rawQ || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const main = $("settingsMain"), empty = $("settingsSearchEmpty"), clr = $("settingsSearchClearBtn");
  if (!main) return;
  if (clr) clr.style.display = q ? "inline-flex" : "none";
  if (!q) {
    main.classList.remove("searching");
    main.querySelectorAll(".search-hidden").forEach((el) => el.classList.remove("search-hidden"));
    main.querySelectorAll("details.settings-advanced[data-search-opened='1']").forEach((d) => {
      d.open = false;
      delete d.dataset.searchOpened;
    });
    if (empty) empty.style.display = "none";
    setSettingsTab(activeSettingsTab);
    return;
  }
  main.classList.add("searching");
  let totalVisible = 0;
  main.querySelectorAll("[data-settings-pane]").forEach((pane) => {
    let paneHits = 0;
    pane.querySelectorAll("details.settings-advanced").forEach((d) => {
      d.classList.remove("search-hidden");
      if (!d.open) d.dataset.searchOpened = "1";
    });
    pane.querySelectorAll(".settings-group, .lw-hero-card, .cover-grad-box").forEach((box) => {
      const rows = box.querySelectorAll(".setting-row, .sleep-timer-card");
      if (rows.length) {
        let boxHits = 0;
        rows.forEach((row) => {
          const hay = (row.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const ok = hay.includes(q);
          row.classList.toggle("search-hidden", !ok);
          if (ok) boxHits++;
        });
        box.classList.toggle("search-hidden", boxHits === 0);
        paneHits += boxHits;
      } else {
        const hay = (box.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const ok = hay.includes(q);
        box.classList.toggle("search-hidden", !ok);
        if (ok) paneHits++;
      }
    });
    pane.querySelectorAll("details.settings-advanced").forEach((d) => {
      const innerBoxes = d.querySelectorAll(".settings-group, .lw-hero-card, .cover-grad-box, .settings-stats-bar");
      const anyMatch = Array.from(innerBoxes).some((b) => !b.classList.contains("search-hidden"))
        || (innerBoxes.length === 0 && (d.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q));
      d.classList.toggle("search-hidden", !anyMatch);
      if (anyMatch) d.open = true;
      else if (d.dataset.searchOpened === "1") { d.open = false; delete d.dataset.searchOpened; }
    });
    pane.classList.toggle("search-hidden", paneHits === 0);
    totalVisible += paneHits;
  });
  if (empty) empty.style.display = totalVisible === 0 ? "block" : "none";
}

function exportSettingsJson() {
  try {
    const blob = new Blob([JSON.stringify(state.settings, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pulse-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast("Nastavení exportováno do JSON");
  } catch { showToast("Export nastavení selhal", true); }
}

function importSettingsJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || "{}"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Neplatný JSON");
      state.settings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        songGradients: parsed.songGradients && typeof parsed.songGradients === "object" ? parsed.songGradients : {},
        lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...(parsed.lyricCardPrefs && typeof parsed.lyricCardPrefs === "object" ? parsed.lyricCardPrefs : {}) },
      };
      applyInitialSettings();
      saveSettings(true);
      renderCoverGradientPicker();
      showToast("Nastavení úspěšně importováno");
    } catch { showToast("Neplatný soubor s nastavením", true); }
  };
  reader.readAsText(file);
}

function applyLightweightMode() {
  const lw = Boolean(state.settings.lightweightMode);
  const staticColors = Boolean(state.settings.lwStaticColors);
  const viz15 = state.settings.lwVisualizer === "simple15";
  const textOnlyFs = Boolean(state.settings.lwTextOnlyFs);
  document.body.classList.toggle("lightweight", lw);
  document.body.classList.toggle("lw-keep-covers", Boolean(state.settings.lwKeepCovers));
  document.body.classList.toggle("lw-static-colors", staticColors);
  document.body.classList.toggle("lw-viz-15", viz15);
  document.body.classList.toggle("lw-text-only-fs", textOnlyFs);
  document.body.classList.toggle("lw-keep-anim", Boolean(state.settings.lwKeepAnimations));
  document.body.classList.toggle("lw-keep-fs-blur", Boolean(state.settings.lwKeepFsBlur));
  document.body.classList.toggle("lw-compact-list", Boolean(state.settings.lwCompactList));
  if (lw) {
    if (!staticColors) closeFsGradPopover();
    if (lyricRafId) { cancelAnimationFrame(lyricRafId); lyricRafId = null; }
    clearVisualizers(); ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
    if (staticColors) { lastColorKey = ""; applyDynamicColor(getSong(state.playingId || state.selectedId)); }
    else resetDefaultAccent();
    if (viz15 && !audioEl.paused) { ensureAudioGraph(); startLyricLoop(); }
  } else {
    vizSizeCache.delete("fsVisualizerCanvas");
    lastColorKey = "";
    applyDynamicColor(getSong(state.playingId || state.selectedId));
    if (!audioEl.paused) { ensureAudioGraph(); startLyricLoop(); }
  }
  applyReverb(); applyEqPreset(); applyLoudnessNormalization(); syncSettingsControls(); renderLwStatusStrip(); syncFsVizLabel(); renderLibrary(); renderDetail(); renderPlayer();
  if (state.fsLyricsOpen) { renderFsLyrics(true); syncFsActiveLyric(state.activeLyricIdx, true); }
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

function applyAmoledBlack() {
  document.body.classList.toggle("amoled-black", Boolean(state.settings.amoledBlack));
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
  $("setLwStaticColors").checked = Boolean(s.lwStaticColors);
  $("setLwVisualizerLabel").textContent = optionLabel("lwVisualizer", s.lwVisualizer || "off");
  $("setLwTextOnlyFs").checked = Boolean(s.lwTextOnlyFs);
  $("setLwKeepAnimations").checked = Boolean(s.lwKeepAnimations);
  $("setLwKeepFsBlur").checked = Boolean(s.lwKeepFsBlur);
  $("setLwCompactList").checked = Boolean(s.lwCompactList);
  $("setLwLyricIntervalLabel").textContent = optionLabel("lwLyricInterval", String(Number(s.lwLyricInterval || 250)));
  $("setLwAutoOnLagLabel").textContent = optionLabel("lwAutoOnLag", s.lwAutoOnLag || "throttle");
  $("setAmoledBlack").checked = Boolean(s.amoledBlack);
  $("setUiDensityLabel").textContent = optionLabel("uiDensity", s.uiDensity || "comfortable");
  $("setShowPlayTimeBadges").checked = s.showPlayTimeBadges !== false;
  $("setShowBpmBadges").checked = Boolean(s.showBpmBadges);
  $("setThemeModeLabel").textContent = optionLabel("themeMode", s.themeMode || "color-dynamic-dark");
  $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", s.visualizerMode || "background");
  $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", s.visualizerStyle || "waves");
  $("setVisualizerFpsLabel").textContent = optionLabel("visualizerFps", String(Number(s.visualizerFps || 30)));
  $("setLyricsFontSizeLabel").textContent = optionLabel("lyricsFontSize", s.lyricsFontSize || "md");
  $("setEqPresetLabel").textContent = optionLabel("eqPreset", s.eqPreset || "flat");
  $("setLoudnessNormalize").checked = Boolean(s.loudnessNormalize);
  $("setSmoothFadePause").checked = Boolean(s.smoothFadePause);
  $("setAutoPlayNext").checked = s.autoPlayNext !== false;
  $("setVolumeStepLabel").textContent = optionLabel("volumeStep", String(Number(s.volumeStep || 5)));
  $("setFsDefaultStyleLabel").textContent = optionLabel("fsDefaultStyle", s.fsDefaultStyle || "lyrics");
  $("setFsUpNextEnabled").checked = s.fsUpNextEnabled !== false;
  $("setFsUpNextLeadLabel").textContent = optionLabel("fsUpNextLeadSec", String(Number(s.fsUpNextLeadSec || 18)));
  if ($("rowFsUpNextLead")) $("rowFsUpNextLead").style.opacity = s.fsUpNextEnabled === false ? "0.48" : "";
  $("setKeepScreenAwake").checked = s.keepScreenAwake !== false;
  $("setFsAutoHideControls").checked = Boolean(s.fsAutoHideControls);
  $("setShowLyricTimestamps").checked = s.showLyricTimestamps !== false;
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
  $("setClipboardUrlPrompt").checked = Boolean(s.clipboardUrlPrompt);
  $("setCheckDuplicates").checked = s.checkDuplicates !== false;
  $("setConfirmDelete").checked = Boolean(s.confirmDelete);
  $("sortSelectLabel").textContent = optionLabel("sortBy", s.sortBy || "newest");
  $("translateLangLabel").textContent = optionLabel("translateLang", state.selectedTranslateLang || "cs");
  if (typeof PulseHome !== "undefined" && PulseHome.config) {
    const cs = $("setPulseCardSize"), csl = $("setPulseCardSizeLabel"), csc = $("setPulseCompactCards");
    if (cs) cs.value = String(PulseHome.config.size || 160);
    if (csl) csl.textContent = PulseHome.config.customSize ? `${PulseHome.config.size} px` : "Výchozí";
    if (csc) csc.checked = Boolean(PulseHome.config.compact);
  }
  renderLwStatusStrip();
  renderSleepTimerUI();
}

function applyInitialSettings() {
  const s = state.settings;
  const vol = Math.max(0, Math.min(100, Number((s.rememberVolume ? s.lastVolume : s.defaultVolume) ?? 40))) / 100;
  audioEl.volume = vol; audioEl.muted = vol === 0; syncVolumeUI(vol);
  state.pitchSemitones = s.rememberAudioFx ? Number(s.lastPitch || 0) : 0;
  state.reverbPercent = s.rememberAudioFx ? Number(s.lastReverb || 0) : 0;
  applyPitchRate(); applyReverb(); applyEqPreset(); applyPlayerStyle(); applyFsStyle(); syncFsVizLabel();
  state.shuffle = s.rememberPlaybackModes ? Boolean(s.lastShuffle) : false;
  state.repeatMode = s.rememberPlaybackModes && ["off", "all", "one"].includes(s.lastRepeat) ? s.lastRepeat : "off";
  $("importConvertMp3").checked = Boolean(s.importConvertMp3);
  $("importConvertJpg").checked = Boolean(s.importConvertJpg);
  applyAppearanceSettings(); applyLyricsFontSize(); applyLightweightMode(); applyPanelStates(); renderPlayer();
}

let lastPosSave = 0;
