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
  refreshTranslatedViews(s);
});
bindCustomSelect("setThemeModeTrigger", "setThemeModeLabel", "themeMode", () => state.settings.themeMode, (v) => { state.settings.themeMode = v; state.settings.dynamicColor = v === "color-dynamic-dark"; applyDynamicColor(getSong(state.playingId || state.selectedId)); saveSettings(true); });
bindCustomSelect("setVisualizerModeTrigger", "setVisualizerModeLabel", "visualizerMode", () => state.settings.visualizerMode, (v) => { state.settings.visualizerMode = v; clearVisualizers(); if (!audioEl.paused) startLyricLoop(); saveSettings(true); });
bindCustomSelect("setVisualizerStyleTrigger", "setVisualizerStyleLabel", "visualizerStyle", () => state.settings.visualizerStyle || "waves", (v) => { state.settings.visualizerStyle = v; clearVisualizers(); if (!audioEl.paused) startLyricLoop(); saveSettings(true); });
bindCustomSelect("setVisualizerFpsTrigger", "setVisualizerFpsLabel", "visualizerFps", () => String(Number(state.settings.visualizerFps || 30)), (v) => { state.settings.visualizerFps = Number(v) || 30; saveSettings(true); showToast(`Framerate animací nastaven na ${state.settings.visualizerFps} FPS`); });
bindCustomSelect("setLyricsFontSizeTrigger", "setLyricsFontSizeLabel", "lyricsFontSize", () => state.settings.lyricsFontSize, (v) => { state.settings.lyricsFontSize = v; applyLyricsFontSize(); saveSettings(true); });
bindCustomSelect("setSkipSecondsTrigger", "setSkipSecondsLabel", "skipSeconds", () => String(state.settings.skipSeconds || 5), (v) => { state.settings.skipSeconds = +v || 5; saveSettings(true); });
bindCustomSelect("setFsDefaultStyleTrigger", "setFsDefaultStyleLabel", "fsDefaultStyle", () => state.settings.fsDefaultStyle || "lyrics", (v) => { state.settings.fsDefaultStyle = v; state.settings.fsStyle = v; applyFsStyle(v); saveSettings(true); showToast(`Výchozí styl Fullscreenu: ${optionLabel("fsDefaultStyle", v)}`); });
bindCustomSelect("setFsUpNextLeadTrigger", "setFsUpNextLeadLabel", "fsUpNextLeadSec", () => String(Number(state.settings.fsUpNextLeadSec || 18)), (v) => { state.settings.fsUpNextLeadSec = Number(v) || 18; saveSettings(true); });
bindCustomSelect("setLwVisualizerTrigger", "setLwVisualizerLabel", "lwVisualizer", () => state.settings.lwVisualizer || "off", (v) => { state.settings.lwVisualizer = v; applyLightweightMode(); saveSettings(true); });
bindCustomSelect("setLwLyricIntervalTrigger", "setLwLyricIntervalLabel", "lwLyricInterval", () => String(Number(state.settings.lwLyricInterval || 250)), (v) => { state.settings.lwLyricInterval = Number(v) || 250; renderLwStatusStrip(); saveSettings(true); });
bindCustomSelect("setLwAutoOnLagTrigger", "setLwAutoOnLagLabel", "lwAutoOnLag", () => state.settings.lwAutoOnLag || "throttle", (v) => { state.settings.lwAutoOnLag = v; if (v === "off") perfThrottle = false; saveSettings(true); });
bindCustomSelect("setUiDensityTrigger", "setUiDensityLabel", "uiDensity", () => state.settings.uiDensity || "comfortable", (v) => { state.settings.uiDensity = v; applyAppearanceSettings(); saveSettings(true); });
bindCustomSelect("setEqPresetTrigger", "setEqPresetLabel", "eqPreset", () => state.settings.eqPreset || "flat", (v) => { state.settings.eqPreset = v; if (v !== "flat") ensureAudioGraph(); applyEqPreset(); saveSettings(true); showToast(`Ekvalizér: ${optionLabel("eqPreset", v)}`); });
bindCustomSelect("setVolumeStepTrigger", "setVolumeStepLabel", "volumeStep", () => String(Number(state.settings.volumeStep || 5)), (v) => { state.settings.volumeStep = Number(v) || 5; saveSettings(true); });
bindCustomSelect("setDefaultTranslationModeTrigger", "setDefaultTranslationModeLabel", "defaultTranslationMode", () => state.settings.defaultTranslationMode, (v) => { state.settings.defaultTranslationMode = v; saveSettings(true); });
bindCustomSelect("smartPlSortTrigger", "smartPlSortLabel", "smartSortBy", () => state.smartModalSortBy || "newest", (v) => { state.smartModalSortBy = v; updateSmartPlaylistPreview(); });

on("customSelectMenu", "click", (e) => { const b = e.target.closest("[data-opt-val]"); if (!b) return; const v = b.dataset.optVal, cb = csOnPick; closeCustomSelectMenu(); cb?.(v); });

on("settingsNav", "click", (e) => {
  const b = e.target.closest("[data-settings-tab]");
  if (!b) return;
  if ($("settingsSearchInput")?.value) { $("settingsSearchInput").value = ""; filterSettingsSearch(""); }
  setSettingsTab(b.dataset.settingsTab);
});
on("settingsSearchInput", "input", (e) => filterSettingsSearch(e.target.value));
on("settingsSearchClearBtn", "click", () => { $("settingsSearchInput").value = ""; filterSettingsSearch(""); $("settingsSearchInput").focus(); });
on("lwPresetChips", "click", (e) => { const b = e.target.closest("[data-lw-preset]"); if (b) applyLwPreset(b.dataset.lwPreset); });
on("sleepTimerChips", "click", (e) => { const b = e.target.closest("[data-sleep-min]"); if (b) setSleepTimer(b.dataset.sleepMin); });
on("exportSettingsBtn", "click", exportSettingsJson);
on("importSettingsBtn", "click", () => $("importSettingsInput")?.click());
on("importSettingsInput", "change", (e) => { const f = e.target.files?.[0]; if (f) importSettingsJson(f); e.target.value = ""; });

bindSetting("setLightweightMode", "lightweightMode", { onUpdate: (v) => { applyLightweightMode(); showToast(v ? "Lightweight režim zapnut (Reverb i EQ zůstávají aktivní)" : "Lightweight režim vypnut"); } });
bindSetting("setAutoBackgroundLw", "autoBackgroundLw");
bindSetting("setLwKeepCovers", "lwKeepCovers", { onUpdate: applyLightweightMode });
bindSetting("setLwStaticColors", "lwStaticColors", { onUpdate: applyLightweightMode });
bindSetting("setLwTextOnlyFs", "lwTextOnlyFs", { onUpdate: applyLightweightMode });
bindSetting("setLwKeepAnimations", "lwKeepAnimations", { onUpdate: applyLightweightMode });
bindSetting("setLwKeepFsBlur", "lwKeepFsBlur", { onUpdate: applyLightweightMode });
bindSetting("setLwCompactList", "lwCompactList", { onUpdate: applyLightweightMode });
bindSetting("setLoudnessNormalize", "loudnessNormalize", { onUpdate: (v) => { if (v) ensureAudioGraph(); applyLoudnessNormalization(); showToast(v ? "Normalizace hlasitosti zapnuta" : "Normalizace hlasitosti vypnuta"); } });
bindSetting("setSmoothFadePause", "smoothFadePause");
bindSetting("setAutoPlayNext", "autoPlayNext");
bindSetting("setFsUpNextEnabled", "fsUpNextEnabled", { onUpdate: (v) => { if ($("rowFsUpNextLead")) $("rowFsUpNextLead").style.opacity = v ? "" : "0.48"; if (!v) $("fsUpNextCard")?.classList.remove("visible"); } });
bindSetting("setKeepScreenAwake", "keepScreenAwake", { onUpdate: applyAppearanceSettings });
bindSetting("setFsAutoHideControls", "fsAutoHideControls", { onUpdate: applyAppearanceSettings });
bindSetting("setShowLyricTimestamps", "showLyricTimestamps", { onUpdate: applyAppearanceSettings });
bindSetting("setShowPlayTimeBadges", "showPlayTimeBadges", { onUpdate: applyAppearanceSettings });
bindSetting("setShowBpmBadges", "showBpmBadges", { onUpdate: () => renderLibrary() });
bindSetting("setAmoledBlack", "amoledBlack", { onUpdate: (v) => { applyAppearanceSettings(); showToast(v ? "AMOLED Pure Black zapnut" : "AMOLED Pure Black vypnut"); } });
bindSetting("setClipboardUrlPrompt", "clipboardUrlPrompt", { onUpdate: (v) => showToast(v ? "Nabídka vložení URL ze schránky zapnuta" : "Nabídka vložení URL ze schránky vypnuta") });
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

// Cover-Art Custom 2-Color Gradient Picker (Settings + Fullscreen Popover)
["gradSlot1", "gradSlot2", "fsGradSlot1", "fsGradSlot2"].forEach((id) => on(id, "click", (e) => { gradPickerActiveSlot = Number(e.currentTarget.dataset.gradSlot) || 0; updateGradientPickerSlotsUI(); }));
function handleCoverPaletteClick(e) {
  if (!allowCoverColors()) return showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true);
  const sw = e.target.closest("[data-swatch-idx]"); if (!sw) return;
  const rgb = gradPickerPalette[Number(sw.dataset.swatchIdx)]; if (!rgb) return;
  gradPickerDraft[gradPickerActiveSlot] = [...rgb];
  gradPickerActiveSlot = gradPickerActiveSlot === 0 ? 1 : 0;
  const pairCopy = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  colorApplySeq++;
  const song = getGradientPickerSong();
  state.settings.themeMode = "color-dynamic-dark"; state.settings.dynamicColor = true;
  if (state.settings.customGradientMode === "global") {
    state.settings.customGradient = pairCopy;
    lastColorKey = `globalgrad:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  } else if (song) {
    if (!state.settings.songGradients || typeof state.settings.songGradients !== "object") state.settings.songGradients = {};
    state.settings.songGradients[song.id] = pairCopy;
    lastColorKey = `songgrad:${song.id}:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  } else {
    lastColorKey = `preview:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  }
  setAccentColors(pairCopy[0], pairCopy[1]);
  saveSettings(true);
  updateGradientPickerSlotsUI();
}
["coverPaletteSwatches", "fsCoverPaletteSwatches"].forEach((id) => on(id, "click", handleCoverPaletteClick));
function handleGradSaveGlobal() {
  if (!allowCoverColors()) return showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true);
  const song = getGradientPickerSong();
  state.settings.themeMode = "color-dynamic-dark"; state.settings.dynamicColor = true;
  state.settings.customGradientMode = "global";
  state.settings.customGradient = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  if (song && state.settings.songGradients?.[song.id]) delete state.settings.songGradients[song.id];
  $("setThemeModeLabel").textContent = optionLabel("themeMode", "color-dynamic-dark");
  lastColorKey = ""; applyDynamicColor(song); saveSettings(true); updateGradientPickerSlotsUI();
  showToast("Vlastní gradient uložen pro celou aplikaci");
}
function handleGradSaveSong() {
  if (!allowCoverColors()) return showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true);
  const song = getGradientPickerSong(); if (!song) return showToast("Nejprve vyber písničku s obalem.", true);
  state.settings.themeMode = "color-dynamic-dark"; state.settings.dynamicColor = true;
  if (!state.settings.songGradients || typeof state.settings.songGradients !== "object") state.settings.songGradients = {};
  state.settings.songGradients[song.id] = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  $("setThemeModeLabel").textContent = optionLabel("themeMode", "color-dynamic-dark");
  lastColorKey = ""; applyDynamicColor(song); saveSettings(true); updateGradientPickerSlotsUI();
  showToast(`Gradient uložen pro „${song.title}“`);
}
function handleGradResetAuto() {
  const song = getGradientPickerSong();
  state.settings.customGradientMode = "auto"; state.settings.customGradient = null;
  if (song && state.settings.songGradients?.[song.id]) delete state.settings.songGradients[song.id];
  lastColorKey = ""; applyDynamicColor(song); saveSettings(true); renderCoverGradientPicker();
  showToast("Gradient vrácen na automatický podle cover artu");
}
["gradSaveGlobalBtn", "fsGradSaveGlobalBtn"].forEach((id) => on(id, "click", handleGradSaveGlobal));
["gradSaveSongBtn", "fsGradSaveSongBtn"].forEach((id) => on(id, "click", handleGradSaveSong));
["gradResetAutoBtn", "fsGradResetAutoBtn"].forEach((id) => on(id, "click", handleGradResetAuto));
on("fsColorsBtn", "click", (e) => {
  e.stopPropagation();
  if (!allowCoverColors()) return showToast("Dynamické barvy z coveru jsou v Lightweight režimu vypnuté.");
  const pop = $("fsGradPopover");
  if (!pop) return;
  const openNext = !pop.classList.contains("open");
  pop.classList.toggle("open", openNext);
  $("fsColorsBtn")?.classList.toggle("active", openNext);
  if (openNext) renderCoverGradientPicker();
});
on("fsGradCloseBtn", "click", closeFsGradPopover);

on("toggleLeftSidebarBtn", "click", () => { state.settings.leftCollapsed = !state.settings.leftCollapsed; applyPanelStates(); saveSettings(true); });
on("toggleRightPaneBtn", "click", () => { state.settings.rightCollapsed = !state.settings.rightCollapsed; applyPanelStates(); if (!state.settings.rightCollapsed && !audioEl.paused) startLyricLoop(); saveSettings(true); });
["settingsBtn", "lwPill", "openSettingsNav"].forEach((id) => on(id, "click", () => { renderSettingsStats(); syncSettingsControls(); renderCoverGradientPicker(); updateAutoTagCoverageBadge(); pollAutoTagStatus(true); refreshStorageInfo(); $("settingsModal").classList.add("open"); requestAnimationFrame(() => window.SlidingPill?.update($("settingsNav"), true)); }));
on("settingsOpenSyncBtn", "click", () => { $("settingsModal").classList.remove("open"); openSyncModal(); });
on("settingsOpenConnectBtn", "click", () => { $("settingsModal").classList.remove("open"); if (typeof PulseConnect !== "undefined") PulseConnect.open(); });
on("setPulseCardSize", "input", (e) => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  const val = Math.max(120, Math.min(220, Number(e.target.value) || 160));
  PulseHome.config.size = val;
  PulseHome.config.customSize = true;
  if ($("setPulseCardSizeLabel")) $("setPulseCardSizeLabel").textContent = `${val} px`;
  PulseHome.apply();
});
on("setPulseCardSizeReset", "click", () => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  PulseHome.config.size = 160;
  PulseHome.config.customSize = false;
  if ($("setPulseCardSize")) $("setPulseCardSize").value = "160";
  if ($("setPulseCardSizeLabel")) $("setPulseCardSizeLabel").textContent = "Výchozí";
  PulseHome.apply();
});
on("setPulseCompactCards", "change", (e) => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  PulseHome.config.compact = Boolean(e.target.checked);
  PulseHome.apply();
});
on("focusModeBtn", "click", () => toggleFocusMode());
on("exitFocusModeBtn", "click", () => toggleFocusMode(false));

function closeAllPopovers(exceptId = null) {
  const defs = [
    ["lyricsMoreMenu", "lyricsMoreBtn"],
    ["playlistAddMenu", "playlistAddMenuBtn"],
    ["sidebarToolsMenu", "openToolsNav"],
    ["advFiltersPopover", "advFiltersBtn"],
  ];
  for (const [mId, tId] of defs) {
    if (mId === exceptId) continue;
    $(mId)?.classList.remove("open");
    $(tId)?.setAttribute("aria-expanded", "false");
    $(tId)?.classList.remove("popover-open");
  }
}

function togglePopover(triggerEl, menuEl, align = "left", sideRight = false) {
  if (!triggerEl || !menuEl) return;
  const willOpen = !menuEl.classList.contains("open");
  closeAllPopovers(willOpen ? menuEl.id : null);
  if (!willOpen) return;
  menuEl.classList.add("open");
  triggerEl.setAttribute("aria-expanded", "true");
  triggerEl.classList.add("popover-open");
  const tr = triggerEl.getBoundingClientRect();
  const mr = menuEl.getBoundingClientRect();
  let left = sideRight ? tr.right + 8 : (align === "right" ? tr.right - mr.width : tr.left);
  let top = sideRight ? Math.min(tr.top, window.innerHeight - mr.height - 10) : tr.bottom + 6;
  if (!sideRight && top + mr.height > window.innerHeight - 10) top = tr.top - mr.height - 6;
  if (left + mr.width > window.innerWidth - 10) left = window.innerWidth - mr.width - 10;
  menuEl.style.left = `${Math.max(8, left)}px`;
  menuEl.style.top = `${Math.max(8, top)}px`;
}

on("lyricsMoreBtn", "click", (e) => { e.stopPropagation(); togglePopover($("lyricsMoreBtn"), $("lyricsMoreMenu"), "right"); });
on("lyricsMoreMenu", "click", (e) => { if (e.target.closest("button")) setTimeout(() => closeAllPopovers(), 0); });
on("playlistAddMenuBtn", "click", (e) => { e.stopPropagation(); togglePopover($("playlistAddMenuBtn"), $("playlistAddMenu"), "right"); });
on("playlistAddMenu", "click", (e) => { if (e.target.closest("button")) setTimeout(() => closeAllPopovers(), 0); });
on("openToolsNav", "click", (e) => { e.stopPropagation(); togglePopover($("openToolsNav"), $("sidebarToolsMenu"), "left", true); });
on("sidebarToolsMenu", "click", (e) => { if (e.target.closest("button")) setTimeout(() => closeAllPopovers(), 0); });
on("openHomeOverviewNav", "click", () => { if (typeof PulseHome !== "undefined") PulseHome.openHome?.(); });
on("openDoctorNav", "click", () => { if (typeof pulseDoctor === "function") pulseDoctor(); });
on("openBulkEditNav", "click", () => { if (typeof Discovery !== "undefined") Discovery.bulk(); });
on("openConnectNav", "click", () => { if (typeof PulseConnect !== "undefined") PulseConnect.open(); });

function syncAdvFilterUI() {
  const f = state.advFilters || {};
  const count = countActiveAdvFilters();
  const btn = $("advFiltersBtn"), badge = $("advFilterCount"), clr = $("advFiltersClearBtn");
  if (btn) btn.classList.toggle("active", count > 0);
  if (badge) { badge.style.display = count > 0 ? "inline-flex" : "none"; badge.textContent = String(count); }
  if (clr) clr.style.display = count > 0 ? "inline-flex" : "none";
  $("advFiltersPopover")?.querySelectorAll("[data-adv-filter]").forEach((ch) => {
    const active = Boolean(f[ch.dataset.advFilter]);
    ch.classList.toggle("active", active);
    ch.setAttribute("aria-pressed", String(active));
  });
  const minEl = $("filterBpmMin"), maxEl = $("filterBpmMax");
  if (minEl && document.activeElement !== minEl) minEl.value = f.bpmMin ? String(f.bpmMin) : "";
  if (maxEl && document.activeElement !== maxEl) maxEl.value = f.bpmMax ? String(f.bpmMax) : "";
}

function applyAdvFilterChange() {
  state.playQueuePlaylistId = state.activePlaylistId;
  state.playQueueFilter = state.searchFilter || "all";
  state.shufflePreview = [];
  syncAdvFilterUI();
  renderLibrary();
  renderPlayer();
  if (state.queueDrawerOpen) renderQueueDrawer();
}

function resetAdvFilters() {
  state.advFilters = { hasLyrics: false, noLyrics: false, instrumental: false, customTranslation: false, noCover: false, bpmMin: null, bpmMax: null };
  applyAdvFilterChange();
}

on("advFiltersBtn", "click", (e) => { e.stopPropagation(); syncAdvFilterUI(); togglePopover($("advFiltersBtn"), $("advFiltersPopover"), "left"); });
on("advFiltersClearBtn", "click", (e) => { e.stopPropagation(); resetAdvFilters(); });
on("advFiltersResetBtn", "click", () => { resetAdvFilters(); closeAllPopovers(); });
on("advFiltersPopover", "click", (e) => {
  const ch = e.target.closest("[data-adv-filter]");
  if (!ch) return;
  const k = ch.dataset.advFilter;
  const next = !state.advFilters[k];
  state.advFilters[k] = next;
  if (next && k === "hasLyrics") state.advFilters.noLyrics = false;
  if (next && k === "noLyrics") state.advFilters.hasLyrics = false;
  applyAdvFilterChange();
});
let bpmFilterTimer = null;
["filterBpmMin", "filterBpmMax"].forEach((id) => on(id, "input", () => {
  clearTimeout(bpmFilterTimer);
  bpmFilterTimer = setTimeout(() => {
    const minV = Number($("filterBpmMin")?.value || 0);
    const maxV = Number($("filterBpmMax")?.value || 0);
    state.advFilters.bpmMin = Number.isFinite(minV) && minV > 0 ? Math.round(minV) : null;
    state.advFilters.bpmMax = Number.isFinite(maxV) && maxV > 0 ? Math.round(maxV) : null;
    applyAdvFilterChange();
  }, 160);
}));

on("addSourcePicker", "click", (e) => {
  const btn = e.target.closest("[data-add-source]");
  if (!btn) return;
  const src = btn.dataset.addSource;
  if (src === "playlist") {
    closeSongModal();
    $("playlistImportModal").classList.add("open");
    refreshClipboardUrlPill("pasteClipboardPlBtn", "plImportUrlInput");
    pollPlaylistImport(true);
    setTimeout(() => $("plImportUrlInput")?.focus(), 60);
    return;
  }
  setAddModalStep(src);
});
on("addSourceBackBtn", "click", () => setAddModalStep("picker"));
on("addSourceManualToggleBtn", "click", () => {
  const details = $("songDetailsFields");
  if (!details) return;
  const show = details.style.display === "none";
  details.style.display = show ? "flex" : "none";
  if ($("saveSongBtn")) $("saveSongBtn").style.display = show ? "inline-flex" : "none";
  $("addSourceManualToggleBtn").textContent = show ? "Skrýt pole" : "Zobrazit všechna pole";
});
on("cleanupStorageBtn", "click", runStorageCleanup);
on("refreshStorageBtn", "click", refreshStorageInfo);
["closeSettingsBtn", "doneSettingsBtn"].forEach((id) => on(id, "click", () => { closeCustomSelectMenu(); $("settingsModal").classList.remove("open"); }));
["openStatsNav", "openStatsBtn"].forEach((id) => on(id, "click", () => { $("settingsModal").classList.remove("open"); openStatsModal(); }));
["closeStatsBtn", "doneStatsBtn"].forEach((id) => on(id, "click", closeStatsModal));
on("copyWrappedBtn", "click", copyWrappedSummary);
on("statsTabs", "click", (e) => {
  const b = e.target.closest("[data-stats-tab]"); if (!b) return;
  state.statsActiveTab = b.dataset.statsTab; renderStatsModal(); saveUiSession();
});
on("statsChartRange", "click", (e) => {
  const b = e.target.closest("[data-range]"); if (!b) return;
  state.statsChartDays = Number(b.dataset.range) || 7; renderStatsModal();
});
on("statsBody", "click", (e) => {
  const art = e.target.closest("[data-stats-artist]");
  if (art) { closeStatsModal(); setArtistView(false); state.activePlaylistId = null; state.search = art.dataset.statsArtist; $("searchInput").value = state.search; $("clearSearchBtn").style.display = "inline-flex"; renderSidebar(); renderLibrary(); return; }
  const row = e.target.closest("[data-stats-play]"); if (!row) return;
  const id = row.dataset.statsPlay; closeStatsModal(); selectSong(id, false); togglePlaySong(id, null);
});

// Sync PC <-> Mobile bindings
on("openSyncNav", "click", openSyncModal);
["closeSyncBtn", "doneSyncBtn"].forEach((id) => on(id, "click", () => { $("syncModal").classList.remove("open"); stopSyncPolling(); }));
on("syncOpenFirewallBtn", "click", openSyncFirewall);
on("syncEnabledToggle", "change", (e) => toggleSyncServer(e.target.checked, false));
on("syncRegenPinBtn", "click", () => toggleSyncServer(true, true));
on("syncCopyPinBtn", "click", () => { const p = $("syncPinValue").textContent; if (p && p !== "------") navigator.clipboard?.writeText(p).then(() => showToast("PIN zkopírován")); });
on("syncCopyConnectBtn", "click", () => { const v = $("syncConnectString").value; if (v) navigator.clipboard?.writeText(v).then(() => showToast("Kód pro mobil zkopírován")); });
on("syncCopyTunnelBtn", "click", () => { const v = $("syncTunnelUrlText").textContent; if (v) navigator.clipboard?.writeText(v).then(() => showToast("Tunel URL zkopírována")); });
on("syncStartTunnelBtn", "click", startSyncTunnel);
on("syncStopTunnelBtn", "click", stopSyncTunnel);
on("syncRefreshBtn", "click", () => { refreshSyncInfo(); refreshSongsAndPlaylists(); showToast("Stav obnoven"); });
on("syncLanUrlsList", "click", (e) => {
  const b = e.target.closest("[data-copy-text]"); if (!b) return;
  navigator.clipboard?.writeText(b.dataset.copyText).then(() => showToast("Wi-Fi adresa zkopírována"));
});

// Detail Download & Smart Playlists
on("detailDownloadBtn", "click", () => { if (state.selectedId) downloadSongFile(state.selectedId); });

on("newSmartPlaylistBtn", "click", () => openSmartPlaylistModal(null));
["closeSmartPlBtn", "cancelSmartPlBtn"].forEach((id) => on(id, "click", () => $("smartPlaylistModal").classList.remove("open")));
on("smartPlaylistForm", "submit", saveSmartPlaylist);
["smartPlArtistInput", "smartPlMinPlaysInput", "smartPlMinBpmInput", "smartPlMaxBpmInput", "smartPlLimitInput", "smartPlHasLyrics"].forEach((id) => {
  on(id, "input", updateSmartPlaylistPreview); on(id, "change", updateSmartPlaylistPreview);
});
on("smartPlNameInput", "input", () => { $("smartPlNameInput").dataset.autoFilled = ""; });
on("saveAsNormalPlBtn", "click", saveSmartAsNormalPlaylist);
on("smartPlBpmPresets", "click", (e) => {
  const b = e.target.closest("[data-bpm-preset]"); if (!b) return;
  const p = BPM_PLAYLIST_PRESETS[b.dataset.bpmPreset]; if (!p) return;
  $("smartPlMinBpmInput").value = String(p.minBpm);
  $("smartPlMaxBpmInput").value = String(p.maxBpm);
  if (p.sortBy) {
    state.smartModalSortBy = p.sortBy;
    $("smartPlSortLabel").textContent = optionLabel("smartSortBy", state.smartModalSortBy);
  }
  const nameInp = $("smartPlNameInput");
  if (p.name && (!nameInp.value.trim() || nameInp.dataset.autoFilled === "1")) {
    nameInp.value = p.name;
    nameInp.dataset.autoFilled = "1";
  }
  updateSmartPlaylistPreview();
});

// BPM Detector & Tester bindings
on("bpmDetectMissingBtn", "click", () => startBpmBatch("missing"));
on("bpmDetectAllBtn", "click", () => startBpmBatch("all"));
on("bpmBatchPauseBtn", "click", togglePauseBpmBatch);
on("cancelAutoTagAllBtn", "click", cancelBpmBatch);
on("bpmResetAllBtn", "click", resetAllBpmWithConfirm);
on("openBpmTesterSettingsBtn", "click", () => window.pulseFun?.openBpmTester());
on("detailBpmTesterBtn", "click", () => { if (state.selectedId) window.pulseFun?.openBpmTester(state.selectedId); });
on("modalBpmTesterBtn", "click", () => {
  const sid = state.editingId;
  if (!sid) return showToast("Nejprve skladbu ulož s audio souborem.", true);
  window.pulseFun?.openBpmTester(sid);
});
on("modalAutoTagBtn", "click", () => runSingleAutoTag($("titleInput").value.trim(), $("artistInput").value.trim(), "bpmInput", "modalAutoTagBtn", state.editingId || ""));

// YouTube Search inside Add Song Modal
on("importModeTabs", "click", (e) => { const b = e.target.closest("[data-import-tab]"); if (b) setImportTab(b.dataset.importTab); });
on("ytSearchBtn", "click", searchYoutubeTracks); onEnter("ytSearchInput", searchYoutubeTracks);
on("ytSearchResults", "click", (e) => {
  const p = e.target.closest("[data-yt-pick]");
  if (p) { importFromUrl(p.dataset.ytPick, false); return; }
  const q = e.target.closest("[data-yt-quick]");
  if (q) { importFromUrl(q.dataset.ytQuick, true); }
});

// Corner Background Download / Auto-Tag Progress Button
on("bgDownloadCorner", "click", async () => {
  const isFinished = $("bgDownloadCorner").classList.contains("done") || $("bgDownloadCorner").classList.contains("error");
  if (bgCornerKind === "autotag") {
    renderSettingsStats(); syncSettingsControls(); renderCoverGradientPicker(); updateAutoTagCoverageBadge();
    $("settingsModal").classList.add("open");
    pollAutoTagStatus(false);
    if (isFinished) { fetch("/api/bpm/batch/dismiss", { method: "POST" }).catch(() => {}); $("bgDownloadCorner").style.display = "none"; }
  } else {
    $("playlistImportModal").classList.add("open");
    pollPlaylistImport(false);
    if (isFinished) { fetch("/api/playlist-import-dismiss", { method: "POST" }).catch(() => {}); $("bgDownloadCorner").style.display = "none"; }
  }
});
on("abortPlImportBtn", "click", cancelPlaylistImport);
on("resetSettingsBtn", "click", () => openConfirmModal({
  title: "Obnovit výchozí nastavení?", descHtml: "Všechna nastavení vzhledu, výkonu a přehrávání se vrátí na výchozí hodnoty. Skladby a playlisty zůstanou nedotčené.", confirmLabel: "Obnovit",
  onConfirm: () => { state.settings = { ...DEFAULT_SETTINGS, songGradients: {}, lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs } }; applyInitialSettings(); saveSettings(true); closeConfirmModal(); showToast("Nastavení obnoveno na výchozí"); },
}));

let searchTimer = null;
on("searchInput", "input", (e) => { state.search = e.target.value; $("clearSearchBtn").style.display = state.search ? "inline-flex" : "none"; clearTimeout(searchTimer); searchTimer = setTimeout(renderLibrary, 90); });
on("clearSearchBtn", "click", () => { state.search = ""; $("searchInput").value = ""; $("clearSearchBtn").style.display = "none"; renderLibrary(); $("searchInput").focus(); });
let libraryFilterFrame = 0;
on("libraryFilterChips", "click", (e) => {
  const c = e.target.closest("[data-filter]"); if (!c) return;
  if (state.searchFilter === c.dataset.filter) return;
  state.searchFilter = c.dataset.filter;
  state.playQueuePlaylistId = state.activePlaylistId;
  state.playQueueFilter = state.searchFilter || "all";
  state.shufflePreview = [];
  renderPlayer();
  if (state.queueDrawerOpen) renderQueueDrawer();
  const chips = $("libraryFilterChips");
  chips.querySelectorAll(".filter-chip").forEach((x) => {
    x.classList.toggle("active", x === c);
    x.setAttribute("aria-pressed", String(x === c));
  });
  window.SlidingPill?.update(chips);
  cancelAnimationFrame(libraryFilterFrame);
  // Give the highlight a frame to start before rebuilding the song grid.
  libraryFilterFrame = requestAnimationFrame(() => {
    libraryFilterFrame = requestAnimationFrame(() => {
      libraryFilterFrame = 0;
      renderSidebar();
      renderLibrary();
    });
  });
});
[["gridViewBtn", "grid"], ["listViewBtn", "list"]].forEach(([id, m]) => on(id, "click", () => { state.settings.viewMode = m; saveSettings(true); renderLibrary(); }));
on("shuffleAllBtn", "click", () => {
  state.playQueuePlaylistId = state.activePlaylistId;
  state.playQueueFilter = state.searchFilter || "all";
  state.shuffle = true;
  state.shufflePreview = [];
  if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = true; saveSettings(true); }
  const playable = getPlayableQueue();
  if (!playable.length) return showToast("V této kategorii není žádné audio.", true);
  if (playable.length === 1) { togglePlaySong(playable[0].id, state.playQueuePlaylistId, true, null, state.playQueueFilter); return; }
  playAdjacent(1);
});

on("allSongsNav", "click", () => {
  state.searchFilter = "all";
  state.playQueueFilter = "all";
  state.shufflePreview = [];
  selectPlaylist(null);
});
on("recentNav", "click", () => {
  setArtistView(false);
  state.activePlaylistId = null;
  state.searchFilter = "recent";
  state.playQueuePlaylistId = null;
  state.playQueueFilter = "recent";
  state.shufflePreview = [];
  renderSidebar();
  renderLibrary();
  renderPlayer();
  saveUiSession();
});
on("newPlaylistBtn", "click", () => openPlaylistModal(null));
on("importPlaylistBtn", "click", () => { $("playlistImportModal").classList.add("open"); refreshClipboardUrlPill("pasteClipboardPlBtn", "plImportUrlInput"); pollPlaylistImport(true); setTimeout(() => $("plImportUrlInput").focus(), 60); });
on("pasteClipboardSongBtn", "click", () => { const b = $("pasteClipboardSongBtn"), u = b?.dataset?.clipUrl || ""; if (!u) return; $("importUrlInput").value = u; b.style.display = "none"; $("importUrlInput").focus(); });
on("pasteClipboardPlBtn", "click", () => { const b = $("pasteClipboardPlBtn"), u = b?.dataset?.clipUrl || ""; if (!u) return; $("plImportUrlInput").value = u; b.style.display = "none"; $("plImportUrlInput").focus(); });
["closePlImportBtn", "cancelPlImportBtn"].forEach((id) => on(id, "click", () => $("playlistImportModal").classList.remove("open")));
on("playlistImportForm", "submit", startPlaylistImport);
on("openPatchNotesBtn", "click", openPatchNotes);
["closePatchNotesBtn", "donePatchNotesBtn"].forEach((id) => on(id, "click", () => $("patchNotesModal").classList.remove("open")));
on("playPlaylistBtn", "click", () => { const p = getQueueSongs(state.activePlaylistId, state.searchFilter).filter((s) => s.audioFile); if (!p.length) return showToast("Playlist nemá žádné audio.", true); state.playingId = null; togglePlaySong(p[0].id, state.activePlaylistId, true, null, state.searchFilter); });
["closePlaylistModalBtn", "cancelPlaylistModalBtn"].forEach((id) => on(id, "click", closePlaylistModal));
on("playlistForm", "submit", savePlaylist);
on("playlistNav", "click", (e) => {
  const b = e.target.closest("[data-pl-action]");
  if (b) {
    e.stopPropagation();
    if (b.dataset.plAction === "rename") openPlaylistModal(b.dataset.playlistId);
    else if (b.dataset.plAction === "edit-smart") openSmartPlaylistModal(b.dataset.playlistId);
    else deletePlaylist(b.dataset.playlistId);
    return;
  }
  const item = e.target.closest("[data-playlist-id]"); if (item) selectPlaylist(item.dataset.playlistId);
});

on("addSongBtn", "click", openAddModal);
on("importUrlBtn", "click", importFromUrl); onEnter("importUrlInput", importFromUrl);
["importConvertMp3", "importConvertJpg"].forEach((k) => on(k, "change", (e) => { state.settings[k] = e.target.checked; saveSettings(); }));
["closeModalBtn", "cancelModalBtn"].forEach((id) => on(id, "click", closeSongModal));
on("songForm", "submit", saveSong);
on("clearCoverBtn", "click", () => { state.pendingCoverFile = null; state.removeCoverFlag = true; $("coverInput").value = ""; $("coverFileLabel").textContent = "Cover bude odebrán"; $("clearCoverBtn").style.display = "none"; $("coverPreviewBox").innerHTML = ICON.image(22); });
on("clearInstrumentalBtn", "click", () => { state.pendingInstrumentalFile = null; state.removeInstrumentalFlag = true; $("instrumentalInput").value = ""; $("instrumentalFileLabel").textContent = "Instrumentál bude odebrán"; $("instrumentalFileSub").textContent = "Po uložení se odstraní pouze instrumentální soubor"; $("clearInstrumentalBtn").style.display = "none"; });
["instrumentalBtn", "fsInstrumentalBtn"].forEach((id) => on(id, "click", () => toggleInstrumentalMode()));
["detailInstrumentalBtn", "detailInstBadgeBtn"].forEach((id) => on(id, "click", () => toggleInstrumentalMode(null, state.selectedId)));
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
    if (action === "more") {
      const r = ab.getBoundingClientRect();
      openSongContextMenu(id, r.right, r.bottom + 4);
    }
    if (action === "add-to-pl") openAddToPlaylistModal(id);
    if (action === "remove-from-pl" && state.activePlaylistId) { toggleSongInPlaylist(state.activePlaylistId, id, false); showToast("Odebráno z playlistu"); }
    if (action === "edit") openEditModal(id);
    if (action === "delete") openDeleteModal(id);
    return;
  }
  const item = e.target.closest("[data-id]"); if (item) selectSong(item.dataset.id, true);
});
on("songsContainer", "keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const card = e.target.closest?.(".song-card[data-id]");
  if (!card || e.target !== card) return;
  e.preventDefault();
  selectSong(card.dataset.id, true);
});
on("songsContainer", "dblclick", (e) => { if (state.settings.doubleClickToPlay && !e.target.closest("[data-action]")) { const it = e.target.closest("[data-id]"); if (it) togglePlaySong(it.dataset.id); } });

on("detailPlaylistBtn", "click", () => { if (state.selectedId) openAddToPlaylistModal(state.selectedId); });
on("detailEditBtn", "click", () => { if (state.selectedId) openEditModal(state.selectedId); });
on("detailCloseMobile", "click", () => $("detailPane").classList.remove("mobile-open"));
on("copyLyricsBtn", "click", () => {
  if (!state.parsedLyrics) return;
  const plain = state.parsedLyrics.lines.map((l) => l.text).join("\n");
  navigator.clipboard?.writeText(plain).then(() => showToast("Lyrics zkopírovány do schránky")).catch(() => showToast("Kopírování selhalo", true));
});
on("playerTrackBtn", "click", () => {
  if (!state.playingId) return;
  if (state.settings.rightCollapsed) { state.settings.rightCollapsed = false; applyPanelStates(); saveSettings(); }
  selectSong(state.playingId, true);
  let target = libraryWindow.locate(state.playingId);
  if (!target) {
    setArtistView(false);
    state.search = ""; $("searchInput").value = ""; $("clearSearchBtn").style.display = "none";
    if (state.searchFilter !== "all") $("libraryFilterChips").querySelector('[data-filter="all"]').click();
    if (state.activePlaylistId) selectPlaylist(null);
    else renderLibrary();
    target = libraryWindow.locate(state.playingId);
  }
  if (target) {
    target.scrollIntoView({ behavior: state.settings.lightweightMode ? "auto" : "smooth", block: "center" });
    target.classList.remove("locate-flash");
    void target.offsetWidth;
    target.classList.add("locate-flash");
    setTimeout(() => target.classList.remove("locate-flash"), 1750);
  }
});

[["syncLyricsBtn", startSyncMode], ["syncStampBtn", stampNextSyncLine], ["syncUndoBtn", undoSyncLine], ["syncSaveBtn", saveSyncMode], ["syncCancelBtn", cancelSyncMode], ["translateBtn", translateCurrentLyrics], ["openFsLyricsBtn", () => openFsLyrics()], ["playerFsLyricsBtn", () => openFsLyrics()], ["exitFsLyricsBtn", closeFsLyrics], ["fsTextOnlyExitBtn", closeFsLyrics], ["abLoopBtn", handleAbLoopClick]].forEach(([id, fn]) => on(id, "click", fn));
on("playerStyleToggleBtn", "click", () => {
  state.settings.playerStyle = state.settings.playerStyle === "vinyl" ? "classic" : "vinyl";
  applyPlayerStyle(); saveSettings(true);
  showToast(state.settings.playerStyle === "vinyl" ? "Vinyl režim přehrávače zapnut" : "Klasický přehrávač");
});
on("fsStyleTabs", "click", (e) => {
  const btn = e.target.closest("[data-fs-style]");
  if (!btn) return;
  applyFsStyle(btn.dataset.fsStyle); saveSettings(true);
});
function applyFsDockState() {
  const dock = $("fsSideDock");
  if (!dock) return;
  const collapsed = localStorage.getItem("pulse_fs_dock_collapsed") === "1";
  dock.classList.toggle("collapsed", collapsed);
}
applyFsDockState();
function syncFsVizLabel() {
  const lbl = $("fsVizStyleLabel");
  if (!lbl) return;
  if (state.settings.lightweightMode) {
    lbl.textContent = isLwSimpleVizActive() ? "LW: 15 FPS" : "Pozadí: LW";
    return;
  }
  if ((state.settings.visualizerMode || "background") === "off") {
    lbl.textContent = "Pozadí: Vyp.";
    return;
  }
  const full = optionLabel("visualizerStyle", state.settings.visualizerStyle || "waves");
  lbl.textContent = full.replace(/\s*\([^)]*\)/g, "");
}

on("fsVizStyleBtn", "click", (e) => {
  e.stopPropagation();
  if (state.settings.lightweightMode) return showToast("Animace pozadí jsou v Lightweight režimu vypnuté.");
  const isOff = (state.settings.visualizerMode || "background") === "off";
  const curVal = isOff ? "__off__" : (state.settings.visualizerStyle || "waves");
  const opts = [
    { value: "__off__", label: "Vypnuto", sub: "Bez animace na pozadí" },
    ...SELECT_OPTIONS.visualizerStyle,
  ];
  openCustomSelectMenu($("fsVizStyleBtn"), opts, curVal, (val) => {
    if (val === "__off__") {
      state.settings.visualizerMode = "off";
      $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", "off");
      clearVisualizers();
    } else {
      if ((state.settings.visualizerMode || "background") === "off") {
        state.settings.visualizerMode = "background";
        $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", "background");
      }
      state.settings.visualizerStyle = val;
      $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", val);
      clearVisualizers();
      if (!audioEl.paused) { ensureAudioGraph(); startLyricLoop(); }
    }
    syncFsVizLabel();
    saveSettings(true);
  });
});

on("fsDockToggleBtn", "click", () => {
  const dock = $("fsSideDock");
  if (!dock) return;
  const next = !dock.classList.contains("collapsed");
  dock.classList.toggle("collapsed", next);
  try { localStorage.setItem("pulse_fs_dock_collapsed", next ? "1" : "0"); } catch {}
});
on("fsTranslateBtn", "click", async () => {
  const song = getSong(state.playingId || state.selectedId);
  if (!song?.lyrics?.trim()) return showToast("Tato písnička nemá lyrics k překladu.", true);
  if (!state.serverAvailable) return showToast("Pro překlad spusťte server přes spustit.bat.", true);
  const lang = state.activeTranslationLang || getSelectedTranslateLang() || "cs";
  const ck = trCacheKey(song, lang);
  const showingNow = Boolean(state.translationCache[ck] && state.activeTranslationLang === lang && state.translationMode !== "original");
  if (showingNow) {
    state.translationMode = "original";
    refreshTranslatedViews(song);
    return;
  }
  if (state.translationCache[ck]) {
    state.activeTranslationLang = lang;
    state.translationMode = state.settings.defaultTranslationMode === "original" ? "both" : (state.settings.defaultTranslationMode || "both");
    refreshTranslatedViews(song);
    return;
  }
  const btn = $("fsTranslateBtn"), lbl = $("fsTranslateLabel");
  if (btn) { btn.disabled = true; btn.dataset.loading = "1"; }
  if (lbl) lbl.textContent = "Překládám...";
  try {
    const full = await fetchLyricsTranslation(song, lang);
    if (full) {
      state.translationCache[ck] = full;
      state.activeTranslationLang = lang;
      state.translationMode = state.settings.defaultTranslationMode === "original" ? "both" : (state.settings.defaultTranslationMode || "both");
      refreshTranslatedViews(song);
      showToast("Lyrics i název přeloženy");
    }
  } catch (err) {
    showToast(err.message || "Chyba při překladu", true);
  } finally {
    if (btn) { btn.disabled = false; delete btn.dataset.loading; }
    renderFsLyrics(false);
  }
});
onEnter("customLangInput", translateCurrentLyrics);
on("translateModes", "click", (e) => { const b = e.target.closest("[data-tr-mode]"); if (!b) return; state.translationMode = b.dataset.trMode; const s = getSong(state.selectedId); if (s) refreshTranslatedViews(s); });
on("detailLyrics", "click", (e) => { const el = e.target.closest(".lyric-line"); if (!el) return; if (state.syncMode) { state.syncCursor = +el.dataset.lyricIdx; stampNextSyncLine(); return; } seekToLyricIndex(+el.dataset.lyricIdx); });
on("detailLyrics", "contextmenu", (e) => { const el = e.target.closest(".lyric-line"); if (!el || state.syncMode) return; e.preventDefault(); copyLyricLineQuote(+el.dataset.lyricIdx); });
on("fsLyricsContent", "click", (e) => { const el = e.target.closest(".fs-lyric-line[data-fs-idx]"); if (el) seekToLyricIndex(+el.dataset.fsIdx); });
on("fsLiveLyricBox", "click", (e) => { const el = e.target.closest("[data-fs-idx]"); if (el) seekToLyricIndex(+el.dataset.fsIdx); });
on("fsLyricsContent", "contextmenu", (e) => { const el = e.target.closest(".fs-lyric-line[data-fs-idx]"); if (!el) return; e.preventDefault(); copyLyricLineQuote(+el.dataset.fsIdx); });
on("fsShareLyricsBtn", "click", () => copyLyricLineQuote(state.activeLyricIdx));

["playPauseBtn", "fsPlayPauseBtn"].forEach((id) => on(id, "click", smoothPlayOrPause));
["prevBtn", "fsPrevBtn"].forEach((id) => on(id, "click", () => playAdjacent(-1)));
["nextBtn", "fsNextBtn"].forEach((id) => on(id, "click", () => playAdjacent(1)));
on("fsUpNextDismissBtn", "click", (e) => {
  e.stopPropagation();
  fsUpNextDismissedSongId = state.playingId;
  $("fsUpNextCard")?.classList.remove("visible");
});
on("fsUpNextCard", "click", (e) => {
  if (e.target.closest("#fsUpNextDismissBtn")) return;
  $("fsUpNextCard")?.classList.remove("visible");
  if ($("fsUpNextCard")?.dataset.repeatOne === "1") {
    audioEl.currentTime = 0;
    audioEl.play().catch(() => {});
  } else {
    playAdjacent(1);
  }
});
on("shuffleBtn", "click", () => { state.shuffle = !state.shuffle; state.shufflePreview = []; if (state.shuffle) ensureCurrentInShuffleHistory(); if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = state.shuffle; saveSettings(true); } renderPlayer(); if (state.queueDrawerOpen) renderQueueDrawer(); showToast(state.shuffle ? "Shuffle zapnut (100 % cyklus bez opakování)" : "Shuffle vypnut"); });
on("repeatBtn", "click", () => { const ord = ["off", "all", "one"]; state.repeatMode = ord[(ord.indexOf(state.repeatMode) + 1) % 3]; if (state.settings.rememberPlaybackModes) { state.settings.lastRepeat = state.repeatMode; saveSettings(true); } renderPlayer(); if (state.queueDrawerOpen) renderQueueDrawer(); showToast({ off: "Opakování vypnuto", all: "Opakování seznamu", one: "Opakování 1 písničky" }[state.repeatMode]); });
on("queuePill", "click", () => toggleQueueDrawer(true));
on("playerQueueBtn", "click", () => toggleQueueDrawer());
on("closeQueueBtn", "click", () => toggleQueueDrawer(false));
on("queueBackdrop", "click", () => toggleQueueDrawer(false));
on("queueClearBtn", "click", () => { state.upNextQueue = []; renderQueuePill(); showToast("Fronta vyčištěna"); });
on("queueReshuffleBtn", "click", () => { state.shufflePreview = []; renderQueueDrawer(); showToast("Nadcházející pořadí přemícháno"); });
on("queueDrawerBody", "click", (e) => {
  const mv = e.target.closest("[data-q-move]");
  if (mv) {
    e.stopPropagation();
    const idx = +mv.dataset.qIdx, d = +mv.dataset.qMove, to = idx + d;
    if (to >= 0 && to < state.upNextQueue.length) {
      const [item] = state.upNextQueue.splice(idx, 1);
      state.upNextQueue.splice(to, 0, item);
      renderQueuePill();
    }
    return;
  }
  const rm = e.target.closest("[data-q-remove]");
  if (rm) { e.stopPropagation(); state.upNextQueue.splice(+rm.dataset.qRemove, 1); renderQueuePill(); return; }
  const enq = e.target.closest("[data-q-enqueue]");
  if (enq) { e.stopPropagation(); enqueueUpNext(enq.dataset.qEnqueue); return; }
  const nowEl = e.target.closest("[data-q-now]");
  if (nowEl) { selectSong(nowEl.dataset.qNow, false); toggleQueueDrawer(false); return; }
  const upEl = e.target.closest("[data-q-up-idx]");
  if (upEl) {
    const idx = +upEl.dataset.qUpIdx;
    const id = state.upNextQueue[idx];
    if (id) { state.upNextQueue.splice(0, idx + 1); renderQueuePill(); togglePlaySong(id, state.playQueuePlaylistId, true, null, state.playQueueFilter); }
    return;
  }
  const upc = e.target.closest("[data-q-upcoming-id]");
  if (upc) {
    const id = upc.dataset.qUpcomingId;
    if (state.shuffle) state.shufflePreview = state.shufflePreview.filter((x) => x !== id);
    togglePlaySong(id, state.playQueuePlaylistId, true, null, state.playQueueFilter);
  }
});
on("queueUpNextList", "dragstart", (e) => {
  const it = e.target.closest("[data-q-up-idx]"); if (!it) return;
  state.draggingQueueIdx = +it.dataset.qUpIdx;
  it.classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
});
on("queueUpNextList", "dragend", () => {
  state.draggingQueueIdx = null;
  $("queueUpNextList").querySelectorAll(".dragging, .drag-over").forEach((el) => el.classList.remove("dragging", "drag-over"));
});
on("queueUpNextList", "dragover", (e) => {
  const it = e.target.closest("[data-q-up-idx]");
  if (!it || state.draggingQueueIdx === null) return;
  e.preventDefault();
  $("queueUpNextList").querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
  it.classList.add("drag-over");
});
on("queueUpNextList", "drop", (e) => {
  const it = e.target.closest("[data-q-up-idx]");
  if (!it || state.draggingQueueIdx === null) return;
  e.preventDefault();
  const from = state.draggingQueueIdx, to = +it.dataset.qUpIdx;
  if (from !== to && from >= 0 && to >= 0 && from < state.upNextQueue.length && to < state.upNextQueue.length) {
    const [moved] = state.upNextQueue.splice(from, 1);
    state.upNextQueue.splice(to, 0, moved);
    renderQueuePill();
  }
});

["seekBar", "fsSeekBar"].forEach((id) => on(id, "input", (e) => { const p = +e.target.value; setSeekProgress(p); if (isFinite(audioEl.duration) && audioEl.duration > 0) { audioEl.currentTime = (p / 100) * audioEl.duration; $("currentTime").textContent = formatTime(audioEl.currentTime); if (state.fsLyricsOpen) $("fsCurTime").textContent = formatTime(audioEl.currentTime); } }));
["pitchBar", "fsPitchBar"].forEach((id) => { on(id, "input", (e) => setPitch(e.target.value)); on(id, "dblclick", () => setPitch(0)); });
["pitchResetBtn", "fsPitchResetBtn"].forEach((id) => on(id, "click", () => setPitch(0)));
["reverbBar", "fsReverbBar"].forEach((id) => { on(id, "input", (e) => setReverb(e.target.value)); on(id, "dblclick", () => setReverb(0)); });
["reverbResetBtn", "fsReverbResetBtn"].forEach((id) => on(id, "click", () => setReverb(0)));
["volumeBar", "fsVolumeBar"].forEach((id) => on(id, "input", (e) => { audioEl.volume = +e.target.value; audioEl.muted = audioEl.volume === 0; syncVolumeUI(audioEl.volume); if (state.settings.rememberVolume) { state.settings.lastVolume = Math.round(audioEl.volume * 100); saveSettings(); } }));
["muteBtn", "fsMuteBtn"].forEach((id) => on(id, "click", () => { audioEl.muted = !audioEl.muted; syncVolumeUI(audioEl.muted ? 0 : audioEl.volume); }));

// Context menu & Drag-and-drop
const closeContextMenu = () => { $("contextMenu").classList.remove("open"); state.contextSongId = null; };
function openSongContextMenu(songId, x, y) {
  closeCustomSelectMenu();
  closeAllPopovers();
  state.contextSongId = songId;
  const sObj = getSong(songId);
  const menu = $("contextMenu");
  const activePl = state.activePlaylistId ? state.playlists.find((p) => p.id === state.activePlaylistId) : null;
  menu.innerHTML = `<button class="ctx-item" data-ctx="play">${ICON.play(14)}<span>Přehrát</span></button><button class="ctx-item" data-ctx="upnext">${ICON.next(14)}<span>Přehrát jako další</span></button>${sObj?.audioFile ? `<button class="ctx-item" data-ctx="bpm-tester"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg><span>BPM Tester</span></button><button class="ctx-item" data-ctx="instrumental"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg><span>${sObj.instrumentalFile ? "Instrumentál / Karaoke (nahradit)..." : "Instrumentál / Karaoke..."}</span></button><button class="ctx-item" data-ctx="download"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Stáhnout soubor (s coverem a lyrics)</span></button>` : ""}<button class="ctx-item" data-ctx="add-to-pl">${ICON.plus(14)}<span>Přidat do playlistu</span></button>${activePl && !activePl.smart ? `<button class="ctx-item danger" data-ctx="remove-from-pl">${ICON.close(14)}<span>Odebrat z playlistu</span></button>` : ""}<div class="ctx-sep"></div><button class="ctx-item" data-ctx="find-lyrics">${ICON.search(14)}<span>Najít lyrics</span></button><button class="ctx-item" data-ctx="edit">${ICON.edit(14)}<span>Upravit</span></button><button class="ctx-item danger" data-ctx="delete">${ICON.trash(14)}<span>Smazat z databáze</span></button>`;
  menu.insertAdjacentHTML("afterbegin", '<button class="ctx-item" data-ctx="pin">'+(Discovery.pinned(songId)?'Odepnout':'Připnout')+'</button><button class="ctx-item" data-ctx="radio">Pulse Radio</button><button class="ctx-item" data-ctx="bulk">Hromadná úprava</button>');
  menu.classList.add("open"); const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - r.width - 10))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - r.height - 10))}px`;
}
on("songsContainer", "contextmenu", (e) => {
  const it = e.target.closest("[data-id]"); if (!it) return; e.preventDefault();
  openSongContextMenu(it.dataset.id, e.clientX, e.clientY);
});
on("contextMenu", "click", (e) => {
  const b = e.target.closest("[data-ctx]"); if (!b || !state.contextSongId) return;
  const id = state.contextSongId, act = b.dataset.ctx; closeContextMenu();
  if(act==="pin")Discovery.pin(id);
  if(act==="radio")Discovery.radio(getSong(id));
  if(act==="bulk")Discovery.bulk([getSong(id)]);
  if (act === "play") togglePlaySong(id);
  if (act === "upnext") enqueueUpNext(id);
  if (act === "bpm-tester") window.pulseFun?.openBpmTester(id);
  if (act === "instrumental") openEditModal(id, true);
  if (act === "download") downloadSongFile(id);
  if (act === "add-to-pl") openAddToPlaylistModal(id);
  if (act === "remove-from-pl" && state.activePlaylistId) { toggleSongInPlaylist(state.activePlaylistId, id, false); showToast("Odebráno z playlistu"); }
  if (act === "find-lyrics") { selectSong(id, false); findLyricsForSelectedSong(); }
  if (act === "edit") openEditModal(id);
  if (act === "delete") openDeleteModal(id);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#contextMenu") && !e.target.closest(".card-more-btn")) closeContextMenu();
  if (!e.target.closest("#customSelectMenu") && !e.target.closest(".custom-select-btn")) closeCustomSelectMenu();
  if (!e.target.closest("#fsGradPopover") && !e.target.closest("#fsColorsBtn")) closeFsGradPopover();
  if (!e.target.closest(".pulse-popover") && !e.target.closest("#lyricsMoreBtn") && !e.target.closest("#playlistAddMenuBtn") && !e.target.closest("#openToolsNav") && !e.target.closest("#advFiltersBtn")) closeAllPopovers();
});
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
  ["dragenter", "dragover"].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); z.classList.add("dragover"); }));
  ["dragleave", "drop"].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); z.classList.remove("dragover"); }));
  z.addEventListener("drop", (e) => {
    $("fileDropOverlay")?.classList.remove("visible");
    if (e.dataTransfer.files?.[0]) onFile(e.dataTransfer.files[0]);
  });
}
bindDropzone("audioDropzone", "audioInput", (f) => { state.pendingAudioFile = f; $("audioFileLabel").textContent = f.name; $("audioFileSub").textContent = `${(f.size / 1048576).toFixed(2)} MB — připraveno`; if (!$("titleInput").value.trim()) $("titleInput").value = f.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim(); });
bindDropzone("instrumentalDropzone", "instrumentalInput", (f) => { state.pendingInstrumentalFile = f; state.removeInstrumentalFlag = false; $("instrumentalFileLabel").textContent = f.name; $("instrumentalFileSub").textContent = `${(f.size / 1048576).toFixed(2)} MB — připraveno k nahrání`; $("clearInstrumentalBtn").style.display = "inline-flex"; });
bindDropzone("coverDropzone", "coverInput", (f) => { state.pendingCoverFile = f; state.removeCoverFlag = false; $("coverFileLabel").textContent = f.name; $("clearCoverBtn").style.display = "inline-flex"; $("coverPreviewBox").innerHTML = `<img src="${URL.createObjectURL(f)}" alt="" />`; });

[["deleteModal", closeConfirmModal], ["playlistModal", closePlaylistModal], ["addToPlaylistModal", () => $("addToPlaylistModal").classList.remove("open")], ["settingsModal", () => { closeCustomSelectMenu(); $("settingsModal").classList.remove("open"); }], ["playlistImportModal", () => $("playlistImportModal").classList.remove("open")], ["patchNotesModal", () => $("patchNotesModal").classList.remove("open")], ["statsModal", closeStatsModal], ["smartPlaylistModal", () => $("smartPlaylistModal").classList.remove("open")], ["syncModal", () => { $("syncModal").classList.remove("open"); stopSyncPolling(); }]].forEach(([id, fn]) => on(id, "click", (e) => { if (e.target === $(id)) fn(); }));

function syncQueuePlayState() {
  if (!state.queueDrawerOpen) return;
  const nowEl = $("queueNowPlaying")?.querySelector("[data-q-now]");
  if (!nowEl || nowEl.dataset.qNow !== state.playingId) { renderQueueDrawer(); return; }
  const eq = nowEl.querySelector(".queue-eq-bars");
  if (eq) eq.classList.toggle("active", !audioEl.paused);
}

// Audio & Lifecycle Events
audioEl.addEventListener("play", () => {
  clearTimeout(audioSuspendTimer);
  clearTimeout(fadePauseTimer); fadePauseTimer = null;
  ensureAudioGraph();
  if (pendingInstrumentalSwitch) { startLyricLoop(); return; }
  if (performance.now() > fadeInActiveUntilTs) restoreFadeGain(false);
  applyPitchRate(); syncVinylSpinSpeed(); startListeningClock();
  applyDynamicColor(getSong(state.playingId || state.selectedId));
  syncLibraryCardStates(); renderDetail(); renderPlayer();
  syncQueuePlayState(); updateMediaSession(); startLyricLoop();
});
audioEl.addEventListener("pause", () => {
  if (pendingInstrumentalSwitch) return;
  syncVinylSpinSpeed();
  flushListeningTime(true); persistPlaybackPosition(true); syncLibraryCardStates(); renderDetail(); renderPlayer();
  syncQueuePlayState(); updateMediaSession();
  clearTimeout(audioSuspendTimer);
  const suspendDelay = Number(state.reverbPercent) > 0 ? 3600 : 2500;
  audioSuspendTimer = setTimeout(() => { if (audioEl.paused && audioCtx && audioCtx.state === "running") audioCtx.suspend().catch(() => {}); }, suspendDelay);
});
audioEl.addEventListener("ended", () => {
  flushListeningTime(true); playCountedId = null;
  if (sleepTimerTrackOnly) { sleepTimerTrackOnly = false; renderSleepTimerUI(); showToast("Časovač vypnutí: přehrávání zastaveno"); return; }
  if (state.settings.autoPlayNext === false && state.repeatMode !== "one") return;
  if (!state.syncMode) playAdjacent(1, true);
});
audioEl.addEventListener("loadedmetadata", () => { if (pendingInstrumentalSwitch) return; applyPitchRate(); updateSeekUI(); renderAbLoop(); updateActiveLyric(false); });
audioEl.addEventListener("seeked", () => { if (pendingInstrumentalSwitch) return; updateSeekUI(); updateActiveLyric(true); });

let lastLwTick = 0;
audioEl.addEventListener("timeupdate", () => {
  if (pendingInstrumentalSwitch) return;
  enforceAbLoop(); persistPlaybackPosition(false);
  if (document.hidden) return;
  if (state.settings.lightweightMode) {
    const now = performance.now();
    const baseMs = Number(state.settings.lwLyricInterval || 250);
    const stepMs = state.fsLyricsOpen ? baseMs : Math.max(baseMs, 360);
    if (now - lastLwTick < stepMs) return;
    lastLwTick = now;
  }
  updateSeekUI(); updateActiveLyric(true);
});

document.addEventListener("visibilitychange", () => {
  const autoLw = state.settings.autoBackgroundLw !== false;
  document.body.classList.toggle("auto-lightweight", document.hidden && autoLw);
  if (document.hidden) {
    saveUiSession();
    persistPlaybackPosition(true);
    if (lyricRafId) { cancelAnimationFrame(lyricRafId); lyricRafId = null; }
    resetVizFadeImmediate();
    if (autoLw) { clearVisualizers(); ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas); }
  } else {
    if (state.fsLyricsOpen) setWakeLock(true);
    updateSeekUI(); updateActiveLyric(true);
    if (!audioEl.paused && !state.settings.lightweightMode) startLyricLoop();
  }
});

window.addEventListener("pagehide", saveUiSession);
window.addEventListener("beforeunload", () => { saveUiSession(); setWakeLock(false); flushListeningTime(true); persistPlaybackPosition(true); saveSettings(true); });

let uiSessionObserved = false;
function observeUiSessionTargets() {
  if (uiSessionObserved || typeof MutationObserver === "undefined") return;
  uiSessionObserved = true;
  const obs = new MutationObserver(() => saveUiSession());
  ["fsLyricsOverlay", "fsGradPopover", "settingsModal", "statsModal", "syncModal", "patchNotesModal", "lyricCardModal", "queueDrawer"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { attributes: true, attributeFilter: ["class", "data-fs-style"] });
  });
}

// Keyboard Shortcuts
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("searchInput").focus(); $("searchInput").select(); return; }
  if (e.altKey && e.key.toLowerCase() === "l") { e.preventDefault(); state.settings.lightweightMode = !state.settings.lightweightMode; applyLightweightMode(); saveSettings(true); showToast(state.settings.lightweightMode ? "Lightweight režim zapnut" : "Lightweight režim vypnut"); return; }
  if (e.altKey && e.key.toLowerCase() === "f") { e.preventDefault(); toggleFocusMode(); return; }
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (state.syncMode && !typing) {
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); stampNextSyncLine(); return; }
    if (e.code === "Backspace") { e.preventDefault(); undoSyncLine(); return; }
    if (e.key === "Escape") { e.preventDefault(); cancelSyncMode(); return; }
  }
  if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
    const k = e.key.toLowerCase();
    if (e.key === "/") { e.preventDefault(); $("searchInput").focus(); $("searchInput").select(); return; }
    if (k === "l" || k === "f") { e.preventDefault(); state.fsLyricsOpen ? closeFsLyrics() : openFsLyrics(); return; }
    if (state.fsLyricsOpen && ["1", "2", "3", "4"].includes(e.key)) {
      e.preventDefault();
      const map = { "1": "lyrics", "2": "vinyl", "3": "poster", "4": "zen" };
      applyFsStyle(map[e.key]); saveSettings(true);
      return;
    }
    if (k === "q") { e.preventDefault(); toggleQueueDrawer(); return; }
    if (k === "k") { e.preventDefault(); toggleInstrumentalMode(); return; }
    if (k === "m") { e.preventDefault(); $("muteBtn").click(); return; }
    if (k === "s") { e.preventDefault(); $("shuffleBtn").click(); return; }
    if (k === "r") { e.preventDefault(); $("repeatBtn").click(); return; }
    if (k === "n") { e.preventDefault(); playAdjacent(1); return; }
    if (k === "p") { e.preventDefault(); playAdjacent(-1); return; }
    if (k === "0") { e.preventDefault(); setPitch(0); setReverb(0); showToast("Pitch a Reverb resetovány"); return; }
    if (k === "v") { e.preventDefault(); $("playerStyleToggleBtn")?.click(); return; }
    if (e.key === "ArrowLeft" && state.playingId && isFinite(audioEl.duration)) { e.preventDefault(); const step = e.shiftKey ? 15 : (+state.settings.skipSeconds || 5); audioEl.currentTime = Math.max(0, audioEl.currentTime - step); return; }
    if (e.key === "ArrowRight" && state.playingId && isFinite(audioEl.duration)) { e.preventDefault(); const step = e.shiftKey ? 15 : (+state.settings.skipSeconds || 5); audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + step); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const vStep = (Number(state.settings.volumeStep || 5)) / 100; const nv = Math.max(0, Math.min(1, Math.round((audioEl.volume + (e.key === "ArrowUp" ? vStep : -vStep)) * 100) / 100)); audioEl.volume = nv; audioEl.muted = nv === 0; syncVolumeUI(nv); return; }
    if (e.code === "Space" && state.playingId) { e.preventDefault(); smoothPlayOrPause(); return; }
  }
  if (e.key === "Escape") {
    if (document.activeElement === $("searchInput")) {
      if ($("searchInput").value) {
        $("searchInput").value = ""; state.searchQuery = ""; $("searchClearBtn").style.display = "none"; renderLibrary();
      }
      $("searchInput").blur();
      return;
    }
    closeContextMenu(); closeCustomSelectMenu(); closeAllPopovers();
    if ($("bpmTesterModal")?.classList.contains("open")) { window.pulseFun?.closeBpmTester(); return; }
    if ($("fsGradPopover")?.classList.contains("open")) { closeFsGradPopover(); return; }
    if (state.fsLyricsOpen) { closeFsLyrics(); return; }
    if (state.queueDrawerOpen) { toggleQueueDrawer(false); return; }
    const anyModalOpen = ["statsModal", "patchNotesModal", "playlistImportModal", "playlistModal", "addToPlaylistModal", "settingsModal", "smartPlaylistModal", "syncModal"].some((id) => $(id)?.classList.contains("open"));
    if (anyModalOpen) {
      ["statsModal", "patchNotesModal", "playlistImportModal", "playlistModal", "addToPlaylistModal", "settingsModal", "smartPlaylistModal", "syncModal"].forEach((id) => $(id).classList.remove("open"));
    } else if (state.focusMode) {
      toggleFocusMode(false);
    }
    closeConfirmModal();
  }
});

// ===================== QUALITY OF LIFE: SEEK TOOLTIP, WHEEL VOLUME, SCROLL-TOP, GLOBAL FILE DROP =====================
