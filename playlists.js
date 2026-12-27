function selectPlaylist(plId) { state.activePlaylistId = plId; renderSidebar(); renderLibrary(); saveUiSession(); }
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
  const manualPls = state.playlists.filter((p) => !p.smart);
  $("playlistCheckList").innerHTML = manualPls.length
    ? manualPls.map((pl) => `<label class="playlist-check-item"><input type="checkbox" data-pl-toggle="${pl.id}" ${(pl.songIds || []).includes(sid) ? "checked" : ""} /><span style="flex:1;font-size:0.88rem;font-weight:500;">${escapeHtml(pl.name)}</span><span class="nav-count">${(pl.songIds || []).length}</span></label>`).join("")
    : `<div class="playlist-empty-hint" style="padding:4px 0;">Zatím nemáš žádný běžný playlist — vytvoř první dole.</div>`;
}

// ===================== DOWNLOAD SONG FILE (WITH EMBEDDED COVER, LYRICS & METADATA) =====================
function downloadSongFile(id) {
  const s = getSong(id);
  if (!s || !s.audioFile) return showToast("Tato písnička nemá audio soubor.", true);
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  showToast(`Připravuji stažení „${s.title}“ (s coverem a lyrics)...`);
  const a = document.createElement("a");
  a.href = `/api/songs/${encodeURIComponent(id)}/download`;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 500);
}

// ===================== LOCAL AUDIO BPM DETECTOR & BATCH PROCESSOR =====================
let autoTagTimer = null, autoTagLastUpdated = -1, autoTagLastState = "idle", bgCornerKind = "playlist";

function updateAutoTagCoverageBadge() {
  const b = $("autoTagCoverageBadge"); if (!b) return;
  const total = state.songs.length;
  const withBpm = state.songs.filter((s) => getValidBpm(s) !== null).length;
  const verified = state.songs.filter((s) => getValidBpm(s) !== null && s.bpmVerified).length;
  b.textContent = verified > 0
    ? `Namapováno: ${withBpm} / ${total} · ✓ ${verified}`
    : `Namapováno: ${withBpm} / ${total}`;
}

async function runSingleAutoTag(title, artist, bpmInputId, btnId, songId = "") {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const sid = songId || state.editingId || "";
  if (!sid) return showToast("Nejprve skladbu ulož s audio souborem, pak spusť analýzu BPM.", true);
  const btn = $(btnId), orig = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Analyzuji..."; }
  try {
    const r = await fetch("/api/bpm/detect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songId: sid, save: false }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Nepodařilo se zjistit BPM");
    const foundBpm = getValidBpm(d);
    if (foundBpm !== null && $(bpmInputId)) {
      $(bpmInputId).value = String(foundBpm);
      showToast(`Detekováno ${foundBpm} BPM (jistota: ${Math.round((Number(d.confidence) || 0) * 100)}%)`);
    } else {
      showToast(d.error || "BPM nebylo z audia jednoznačně zjištěno", true);
    }
  } catch (err) { showToast(err.message || "Detekce BPM selhala", true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = orig; } }
}

function setBpmBatchButtonsState(stState) {
  const mBtn = $("bpmDetectMissingBtn"), aBtn = $("bpmDetectAllBtn");
  const pBtn = $("bpmBatchPauseBtn"), cBtn = $("cancelAutoTagAllBtn");
  const rBtn = $("bpmResetAllBtn");
  const active = stState === "running" || stState === "paused";
  if (mBtn) mBtn.disabled = active;
  if (aBtn) aBtn.disabled = active;
  if (rBtn) rBtn.disabled = active;
  if (pBtn) {
    pBtn.style.display = active ? "inline-flex" : "none";
    pBtn.textContent = stState === "paused" ? "Pokračovat" : "Pozastavit";
    pBtn.dataset.batchState = stState;
  }
  if (cBtn) cBtn.style.display = active ? "inline-flex" : "none";
}

async function pollAutoTagStatus(onlyRunning = false) {
  try {
    const r = await fetch("/api/bpm/batch/status"); if (!r.ok) return;
    const st = await r.json();
    if (onlyRunning && st.state !== "running" && st.state !== "paused") {
      if (st.state === "done" || st.state === "error") updateBgDownloadCorner(st, "autotag");
      return;
    }
    if (st.state !== "idle") updateBgDownloadCorner(st, "autotag");
    const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
    setBpmBatchButtonsState(st.state);

    const prevState = autoTagLastState;
    autoTagLastState = st.state;
    const remaining = Math.max(0, Number(st.remaining ?? ((Number(st.total) || 0) - (Number(st.current) || 0))));

    if (st.state === "running" || st.state === "paused") {
      if (box) box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 4;
      if (fill) fill.style.width = `${pct}%`;
      const prefix = st.state === "paused" ? "Pozastaveno" : "Analyzuji";
      if (txt) txt.textContent = `${prefix}: ${st.current}/${st.total} (${pct}%) · zbývá: ${remaining} — ${st.currentTitle || ""} (uloženo: ${st.updated}, chyby: ${st.failed || 0})`;
      const updatedChanged = (st.updated || 0) !== autoTagLastUpdated && (st.updated || 0) > 0;
      const justPaused = st.state === "paused" && prevState !== "paused";
      if (updatedChanged || justPaused) {
        autoTagLastUpdated = st.updated || 0;
        await refreshSongsAndPlaylists();
        updateAutoTagCoverageBadge();
        renderDetail();
      }
      if (!autoTagTimer) autoTagTimer = setInterval(() => pollAutoTagStatus(false), 900);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(autoTagTimer); autoTagTimer = null; autoTagLastUpdated = -1;
      if (box) box.style.display = "flex";
      if (fill) fill.style.width = st.state === "done" ? "100%" : "0%";
      if (txt) txt.textContent = st.state === "done"
        ? `Hotovo! Naměřeno ${st.updated} skladeb (přeskočeno: ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}). Můžeš je ověřit v BPM Testeru nebo synchronizovat do mobilu.`
        : st.state === "cancelled" ? `Zrušeno: naměřeno ${st.updated} skladeb (zbývalo: ${remaining}).` : `Chyba: ${st.error}`;
      if (st.state === "done" || st.state === "cancelled") {
        await refreshSongsAndPlaylists();
        updateAutoTagCoverageBadge();
        renderDetail();
        renderPlayer();
        if (st.state === "done") showToast(`BPM detekce hotova: ${st.updated} skladeb`);
      }
    }
  } catch {}
}

async function startBpmBatch(mode = "missing") {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  if (mode === "all") {
    openConfirmModal({
      title: "Detekovat všechna BPM znovu?",
      descHtml: "Přepočítá tempo všech skladeb v knihovně včetně již naměřených nebo ověřených hodnot.",
      confirmLabel: "Spustit znovu",
      onConfirm: () => { closeConfirmModal(); executeBpmBatchStart("all"); },
    });
    return;
  }
  executeBpmBatchStart("missing");
}

async function executeBpmBatchStart(mode) {
  setBpmBatchButtonsState("running");
  const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
  if (box) box.style.display = "flex";
  if (fill) fill.style.width = "4%";
  if (txt) txt.textContent = mode === "missing" ? "Spouštím detekci chybějících BPM..." : "Spouštím kompletní analýzu BPM...";
  autoTagLastUpdated = 0;
  try {
    const r = await fetch("/api/bpm/batch/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit detekci BPM");
    clearInterval(autoTagTimer); autoTagTimer = setInterval(() => pollAutoTagStatus(false), 900);
    pollAutoTagStatus(false);
    showToast("Detekce BPM spuštěna na pozadí — můžeš Nastavení zavřít");
  } catch (err) {
    if (txt) txt.textContent = `Chyba: ${err.message}`;
    setBpmBatchButtonsState("idle");
  }
}

async function togglePauseBpmBatch() {
  const pBtn = $("bpmBatchPauseBtn");
  const isPaused = pBtn?.dataset.batchState === "paused";
  const url = isPaused ? "/api/bpm/batch/resume" : "/api/bpm/batch/pause";
  try {
    await fetch(url, { method: "POST" });
    showToast(isPaused ? "Detekce BPM pokračuje" : "Detekce BPM pozastavena");
    pollAutoTagStatus(false);
  } catch {}
}

async function cancelBpmBatch() {
  try { await fetch("/api/bpm/batch/cancel", { method: "POST" }); showToast("Ruším detekci BPM..."); pollAutoTagStatus(false); } catch {}
}

function resetAllBpmWithConfirm() {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  openConfirmModal({
    title: "Vynulovat všechna BPM?",
    descHtml: "Vymaže všechny uložené hodnoty BPM, fáze i značky ověření u celé knihovny (nastaví <code>null</code>).",
    confirmLabel: "Vynulovat",
    onConfirm: async () => {
      closeConfirmModal();
      try {
        const r = await fetch("/api/bpm/reset-all", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Reset BPM selhal");
        await refreshSongsAndPlaylists();
        updateAutoTagCoverageBadge();
        renderDetail();
        renderPlayer();
        showToast(`BPM vynulováno u ${d.count || state.songs.length} skladeb`);
      } catch (err) { showToast(err.message || "Chyba resetu BPM", true); }
    },
  });
}

function readSmartRulesFromForm() {
  return {
    artistQuery: $("smartPlArtistInput").value.trim(),
    minPlays: Math.max(0, Number($("smartPlMinPlaysInput").value || 0)),
    minBpm: Math.max(0, Number($("smartPlMinBpmInput").value || 0)),
    maxBpm: Math.max(0, Number($("smartPlMaxBpmInput").value || 0)),
    sortBy: state.smartModalSortBy || "newest",
    limit: Math.max(0, Number($("smartPlLimitInput").value || 0)),
    hasLyrics: Boolean($("smartPlHasLyrics").checked),
  };
}

const BPM_PLAYLIST_PRESETS = {
  slow:  { minBpm: 1,   maxBpm: 95,  sortBy: "bpm-asc",  name: "Pomalé skladby (≤ 95 BPM)" },
  chill: { minBpm: 95,  maxBpm: 120, sortBy: "bpm-asc",  name: "Pohodové tempo (95–120 BPM)" },
  fast:  { minBpm: 120, maxBpm: 145, sortBy: "bpm-asc",  name: "Rychlé skladby (120–145 BPM)" },
  hyper: { minBpm: 145, maxBpm: 0,   sortBy: "bpm-desc", name: "Extrémní tempo (145+ BPM)" },
  any:   { minBpm: 0,   maxBpm: 0,   sortBy: null,       name: "" },
};

function syncSmartBpmPresetChips() {
  const mn = Math.max(0, Number($("smartPlMinBpmInput")?.value || 0));
  const mx = Math.max(0, Number($("smartPlMaxBpmInput")?.value || 0));
  document.querySelectorAll("#smartPlBpmPresets [data-bpm-preset]").forEach((btn) => {
    const p = BPM_PLAYLIST_PRESETS[btn.dataset.bpmPreset];
    const active = p && mn === p.minBpm && mx === p.maxBpm;
    btn.classList.toggle("active", Boolean(active));
  });
}

function updateSmartPlaylistPreview() {
  const matched = evaluateSmartRules(readSmartRulesFromForm());
  const bpms = matched.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const rangeTxt = bpms.length ? ` (${Math.min(...bpms)}–${Math.max(...bpms)} BPM)` : "";
  const sample = matched.slice(0, 3).map((s) => s.title).join(", ");
  const countWord = matched.length === 1 ? "skladba" : matched.length >= 2 && matched.length <= 4 ? "skladby" : "skladeb";
  $("smartPlPreview").textContent = `Odpovídá ${matched.length} ${countWord}${rangeTxt}${sample ? ` • ${sample}${matched.length > 3 ? "…" : ""}` : ""}`;
  syncSmartBpmPresetChips();
}

function openSmartPlaylistModal(plId = null) {
  state.editingSmartPlaylistId = plId;
  const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  const r = pl?.rules || {};
  $("smartPlModalTitle").textContent = pl ? "Upravit chytrý playlist" : "Nový chytrý / BPM playlist";
  $("smartPlNameInput").value = pl?.name || "";
  $("smartPlNameInput").dataset.autoFilled = "";
  state.smartModalSortBy = r.sortBy || "newest";
  $("smartPlSortLabel").textContent = optionLabel("smartSortBy", state.smartModalSortBy);
  $("smartPlArtistInput").value = r.artistQuery || "";
  $("smartPlMinPlaysInput").value = Number(r.minPlays || 0);
  $("smartPlMinBpmInput").value = Number(r.minBpm || 0);
  $("smartPlMaxBpmInput").value = Number(r.maxBpm || 0);
  $("smartPlLimitInput").value = Number(r.limit || 0);
  $("smartPlHasLyrics").checked = Boolean(r.hasLyrics);
  if ($("saveAsNormalPlBtn")) $("saveAsNormalPlBtn").style.display = pl ? "none" : "inline-flex";
  updateSmartPlaylistPreview();
  $("smartPlaylistModal").classList.add("open");
  setTimeout(() => $("smartPlNameInput").focus(), 60);
}

async function saveSmartAsNormalPlaylist() {
  const rules = readSmartRulesFromForm();
  const matched = evaluateSmartRules(rules);
  if (!matched.length) return showToast("Žádná skladba neodpovídá vybraným pravidlům / BPM.", true);
  const name = $("smartPlNameInput").value.trim() || "Můj BPM playlist";
  try {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: false, songIds: matched.map((s) => s.id) }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    state.playlists.push(saved);
    state.activePlaylistId = saved.id;
    $("smartPlaylistModal").classList.remove("open");
    renderSidebar(); renderLibrary();
    showToast(`Playlist „${saved.name}“ vytvořen (${matched.length} skladeb)`);
  } catch { showToast("Chyba při vytváření playlistu", true); }
}

async function saveSmartPlaylist(e) {
  e.preventDefault();
  const name = $("smartPlNameInput").value.trim(); if (!name) return;
  const rules = readSmartRulesFromForm();
  try {
    const isEdit = Boolean(state.editingSmartPlaylistId);
    const res = await fetch(isEdit ? `/api/playlists/${state.editingSmartPlaylistId}` : "/api/playlists", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: true, rules, songIds: [] }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved; else { state.playlists.push(saved); state.activePlaylistId = saved.id; }
    $("smartPlaylistModal").classList.remove("open");
    renderSidebar(); renderLibrary();
    showToast(isEdit ? `Chytrý playlist „${saved.name}“ upraven` : `Chytrý playlist „${saved.name}“ vytvořen`);
  } catch { showToast("Chyba při ukládání chytrého playlistu", true); }
}

// ===================== PC <-> MOBILE SYNC (WI-FI + MOBILE DATA TUNNEL) =====================
let syncPollTimer = null;
let syncPollIntervalMs = 0;
let lastSyncDataVersion = null;
function stopSyncPolling() {
  if (syncPollTimer) { clearInterval(syncPollTimer); syncPollTimer = null; }
  syncPollIntervalMs = 0;
}
function updateSyncUI(info) {
  if (!info) return;
  const enabled = Boolean(info.enabled);
  const dot = $("sidebarSyncDot");
  if (dot) { dot.textContent = enabled ? "ON" : "OFF"; dot.classList.toggle("on", enabled); }
  const badge = $("syncModalStatusBadge");
  if (badge) { badge.textContent = enabled ? (info.syncBusy ? "Přenos..." : "Aktivní") : "Vypnuto"; badge.classList.toggle("on", enabled); }
  const tog = $("syncEnabledToggle");
  if (tog) tog.checked = enabled;
  $("syncActivePanel").style.display = enabled ? "block" : "none";

  const dv = Number(info.dataVersion || 0);
  if (lastSyncDataVersion !== null && dv > lastSyncDataVersion) {
    coverPaletteCache.clear();
    dynamicColorCache.clear();
    lastColorKey = "";
    Promise.resolve(refreshSongsAndPlaylists()).then(() => {
      if (typeof updateAutoTagCoverageBadge === "function") updateAutoTagCoverageBadge();
      renderDetail();
      renderPlayer();
      applyDynamicColor(getSong(state.playingId || state.selectedId));
    });
    fetch("/api/stats").then((r) => r.ok ? r.json() : null).then((st) => { if (st) { state.stats = st; renderSidebar(); renderDetail(); } }).catch(() => {});
    if (info.lastSyncInfo) showToast(`Sync v2 dokončen: ${info.lastSyncInfo}`);
  }
  lastSyncDataVersion = dv;

  if (!enabled) { stopSyncPolling(); return; }

  $("syncPinValue").textContent = info.pin || "------";
  const lanList = Array.isArray(info.lanUrls) ? info.lanUrls : [];
  $("syncLanUrlsList").innerHTML = lanList.length
    ? lanList.map((u) => `<div class="sync-url-row"><code>${escapeHtml(u)}</code><button type="button" class="btn btn-secondary btn-xs" data-copy-text="${escapeHtml(u)}">Kopírovat</button></div>`).join("")
    : `<div class="setting-desc">Žádná LAN IP nenalezena (zkontroluj Wi-Fi).</div>`;

  const fwOk = Boolean(info.firewallOk);
  const fwStatus = $("syncFirewallStatus"), fwBtn = $("syncOpenFirewallBtn");
  if (fwStatus && fwBtn) {
    if (fwOk) {
      fwStatus.textContent = `Windows Firewall: port ${info.port || 8080} povolen`;
      fwStatus.style.color = "#4ade80";
      fwBtn.style.display = "none";
    } else {
      fwStatus.textContent = `Windows Firewall může blokovat Wi-Fi spojení (port ${info.port || 8080}).`;
      fwStatus.style.color = "#fde047";
      fwBtn.style.display = "inline-flex";
    }
  }

  const ts = info.tunnelState || "idle";
  const tUrl = info.tunnelUrl || "";
  $("syncStartTunnelBtn").style.display = (ts === "running" || ts === "starting") ? "none" : "inline-flex";
  $("syncStopTunnelBtn").style.display = (ts === "running" || ts === "starting") ? "inline-flex" : "none";
  $("syncTunnelUrlRow").style.display = tUrl ? "flex" : "none";
  if (tUrl) $("syncTunnelUrlText").textContent = tUrl;
  $("syncTunnelStatus").textContent =
    ts === "running" ? `Tunel běží (${info.tunnelProvider || "HTTPS"}) — připraveno pro mobilní data!` :
    ts === "starting" ? `Spouštím šifrovaný tunel (${info.tunnelProvider || "..."}) — čekej 5–15 s...` :
    ts === "error" ? `Chyba tunelu: ${info.tunnelError || "neznámá chyba"}` :
    "Tunel není spuštěný.";

  const bestUrl = tUrl || lanList[0] || `http://127.0.0.1:${info.port || 8080}`;
  $("syncConnectString").value = `pulse-sync://${bestUrl.replace(/^https?:\/\//, "")}?proto=${bestUrl.startsWith("https") ? "https" : "http"}&pin=${info.pin || ""}`;
  const busyPrefix = info.syncBusy ? "Probíhá přenos z mobilu... • " : "";
  const lastTxt = info.lastSyncAt ? `Poslední sync: ${info.lastSyncInfo || "OK"} (${new Date(info.lastSyncAt).toLocaleTimeString("cs-CZ")})` : "";
  $("syncLastInfo").textContent = busyPrefix + lastTxt;
  $("syncLastInfo").style.color = info.syncBusy ? "var(--accent-text)" : "";

  const modalOpen = Boolean($("syncModal")?.classList.contains("open"));
  if (ts === "starting" || modalOpen) {
    const desiredMs = info.syncBusy ? 10000 : (ts === "starting" ? 2000 : 6000);
    if (!syncPollTimer || syncPollIntervalMs !== desiredMs) {
      stopSyncPolling();
      syncPollIntervalMs = desiredMs;
      syncPollTimer = setInterval(refreshSyncInfo, desiredMs);
    }
  } else {
    stopSyncPolling();
  }
}

