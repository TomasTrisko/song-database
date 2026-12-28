async function openSyncFirewall() {
  const btn = $("syncOpenFirewallBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Povoluji..."; }
  try {
    const r = await fetch("/api/sync/open-firewall", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.firewallOk) {
      showToast("Windows Firewall povolen pro Wi-Fi synchronizaci!");
      refreshSyncInfo();
    } else {
      showToast(d.error || "Povolení firewallu bylo zrušeno.", true);
    }
  } catch {
    showToast("Nepodařilo se otevřít firewall.", true);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Povolit ve Windows Firewallu"; }
  }
}

async function refreshSyncInfo() {
  if (!state.serverAvailable) return;
  try {
    const r = await fetch("/api/sync/server-info");
    if (r.ok) updateSyncUI(await r.json());
  } catch {}
}

function openSyncModal() {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  $("syncModal").classList.add("open");
  refreshSyncInfo();
}

async function toggleSyncServer(enabled, regeneratePin = false) {
  try {
    const r = await fetch("/api/sync/toggle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled, regeneratePin }) });
    if (r.ok) {
      updateSyncUI(await r.json());
      showToast(regeneratePin ? "Vygenerován nový párovací PIN" : enabled ? "Synchronizace PC ↔ Mobil zapnuta" : "Synchronizace vypnuta");
    }
  } catch { showToast("Chyba při přepínání synchronizace", true); }
}

async function startSyncTunnel() {
  try {
    const r = await fetch("/api/sync/tunnel/start", { method: "POST" });
    if (r.ok) { updateSyncUI(await r.json()); refreshSyncInfo(); showToast("Spouštím tunel pro mobilní data..."); }
  } catch { showToast("Nepodařilo se spustit tunel", true); }
}

async function stopSyncTunnel() {
  try {
    await fetch("/api/sync/tunnel/stop", { method: "POST" });
    refreshSyncInfo();
    showToast("Tunel zastaven");
  } catch {}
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

// ===================== PLAYLIST IMPORT (NON-BLOCKING + CORNER PROGRESS) & PATCH NOTES =====================
let plTimer = null, plLastDone = -1;
const BG_RING_CIRC = 97.4;

let bgCornerHideTimer = null;

function updateBgDownloadCorner(st, kind = "playlist") {
  const fab = $("bgDownloadCorner"); if (!fab) return;
  if (!st || st.state === "idle") {
    if (bgCornerKind === kind) { clearTimeout(bgCornerHideTimer); bgCornerHideTimer = null; fab.style.display = "none"; }
    return;
  }
  bgCornerKind = kind;
  fab.style.display = "flex";
  fab.classList.toggle("done", st.state === "done");
  fab.classList.toggle("error", st.state === "error" || st.state === "cancelled");
  const pct = st.state === "done" ? 100 : (st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 12);
  const ring = $("bgDlRingFg");
  if (ring) ring.style.strokeDashoffset = String(BG_RING_CIRC * (1 - pct / 100));
  if (kind === "autotag") {
    $("bgDlCornerTitle").textContent = st.state === "running" ? "BPM Detektor" : st.state === "paused" ? "BPM Detektor pozastaven" : st.state === "done" ? "BPM detekce hotova" : "BPM detekce přerušena";
    $("bgDlCornerSub").textContent = (st.state === "running" || st.state === "paused")
      ? `${st.current}/${st.total} (${pct}%) • ${st.currentTitle || ""}`
      : st.state === "done" ? `Naměřeno ${st.updated} skladeb` : (st.error || `Naměřeno ${st.updated}`);
  } else if (st.state === "running") {
    $("bgDlCornerTitle").textContent = st.playlistName || "Stahuji playlist...";
    $("bgDlCornerSub").textContent = st.total > 0 ? `${st.current}/${st.total} (${pct}%) • ${st.currentTitle || ""}` : (st.currentTitle || "Načítám seznam...");
  } else if (st.state === "done") {
    $("bgDlCornerTitle").textContent = `Staženo: ${st.playlistName || "Playlist"}`;
    $("bgDlCornerSub").textContent = `${st.downloaded} nových • klikni pro detail`;
  } else if (st.state === "cancelled") {
    $("bgDlCornerTitle").textContent = "Stahování zrušeno";
    $("bgDlCornerSub").textContent = `Staženo ${st.downloaded} skladeb`;
  } else {
    $("bgDlCornerTitle").textContent = "Chyba stahování";
    $("bgDlCornerSub").textContent = st.error || "Klikni pro detail";
  }
  clearTimeout(bgCornerHideTimer);
  if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
    const dismissUrl = kind === "autotag" ? "/api/bpm/batch/dismiss" : "/api/playlist-import-dismiss";
    bgCornerHideTimer = setTimeout(() => {
      if (bgCornerKind === kind && !fab.classList.contains("running")) {
        fab.style.display = "none";
        fetch(dismissUrl, { method: "POST" }).catch(() => {});
      }
      bgCornerHideTimer = null;
    }, 5000);
  } else {
    bgCornerHideTimer = null;
  }
}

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
    const st = await r.json();
    if (onlyRunning && st.state !== "running") {
      if (st.state === "done" || st.state === "error") updateBgDownloadCorner(st);
      return;
    }
    updateBgDownloadCorner(st);
    const box = $("plImportStatusBox"), txt = $("plImportStatusText"), fill = $("plImportProgressFill"), btn = $("startPlImportBtn"), abortBtn = $("abortPlImportBtn");
    if (st.state === "running") {
      box.style.display = "flex"; fill.style.width = `${st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 8}%`;
      txt.textContent = st.total > 0 ? `${st.playlistName}: ${st.current}/${st.total} — ${st.currentTitle} (staženo: ${st.downloaded}, přeskočeno: ${st.skipped})` : (st.currentTitle || "Načítám playlist...");
      btn.disabled = true; btn.textContent = "Stahuji...";
      if (abortBtn) abortBtn.style.display = "inline-flex";
      const done = (st.downloaded || 0) + (st.skipped || 0);
      if (done !== plLastDone && done > 0) { plLastDone = done; refreshSongsAndPlaylists(); }
      if (!plTimer) plTimer = setInterval(() => pollPlaylistImport(false), 1100);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(plTimer); plTimer = null; plLastDone = -1; box.style.display = "flex";
      if (abortBtn) abortBtn.style.display = "none";
      fill.style.width = st.state === "done" ? "100%" : "0%";
      txt.textContent = st.state === "done" ? `Hotovo: „${st.playlistName}“ — staženo ${st.downloaded}, přeskočeno ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}.`
        : st.state === "cancelled" ? `Zrušeno: staženo ${st.downloaded} skladeb před zastavením.`
        : `Chyba: ${st.error}`;
      btn.disabled = false; btn.textContent = "Stáhnout playlist";
      if (st.state === "done" || st.state === "cancelled") {
        await refreshSongsAndPlaylists();
        if (st.state === "done") showToast(`Playlist „${st.playlistName}“ stažen (${st.downloaded} nových)`);
      }
    }
  } catch {}
}

async function cancelPlaylistImport() {
  try {
    await fetch("/api/playlist-import-cancel", { method: "POST" });
    showToast("Ruším stahování playlistu...");
    pollPlaylistImport(false);
  } catch {}
}

async function startPlaylistImport(e) {
  e.preventDefault(); if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const url = $("plImportUrlInput").value.trim(), playlistName = $("plImportNameInput").value.trim(), convertToMp3 = $("plImportConvertMp3").checked;
  if (!/^(https?:\/\/|spotify:)/i.test(url)) return showToast("Zadej platný odkaz (YouTube nebo Spotify).", true);
  $("startPlImportBtn").disabled = true; $("startPlImportBtn").textContent = "Spouštím...";
  $("plImportStatusBox").style.display = "flex"; $("plImportProgressFill").style.width = "6%"; $("plImportStatusText").textContent = "Načítám seznam skladeb..."; plLastDone = 0;
  try {
    const r = await fetch("/api/import-playlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, playlistName, convertToMp3 }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit stahování");
    clearInterval(plTimer); plTimer = setInterval(() => pollPlaylistImport(false), 1100); pollPlaylistImport(false);
    showToast("Stahování běží na pozadí — můžeš okno zavřít");
  } catch (err) { $("plImportStatusText").textContent = `Chyba: ${err.message}`; $("startPlImportBtn").disabled = false; $("startPlImportBtn").textContent = "Stáhnout playlist"; }
}

function openPatchNotes() {
  $("patchNotesBody").innerHTML = PATCH_NOTES.map((p) => `<div class="patch-card"><div class="patch-head"><span class="patch-ver">${escapeHtml(p.version)}</span><span class="patch-date">${escapeHtml(p.date)}</span></div><ul class="patch-list">${p.items.map((x) => `<li>${x}</li>`).join("")}</ul></div>`).join("");
  $("patchNotesModal").classList.add("open");
}

// ===================== UI SESSION PERSISTENCE =====================
const UI_SESSION_KEY = "pulse_desktop_ui_session";
let uiSessionReady = false;

function captureUiSession() {
  let activeView = "main";
  if (state.fsLyricsOpen) activeView = "fullscreen";
  else if ($("settingsModal")?.classList.contains("open")) activeView = "settings";
  else if ($("statsModal")?.classList.contains("open")) activeView = "stats";
  else if ($("syncModal")?.classList.contains("open")) activeView = "sync";
  else if ($("patchNotesModal")?.classList.contains("open")) activeView = "patchNotes";
  else if (document.getElementById("lyricCardModal")?.classList.contains("open")) activeView = "lyricCard";
  return {
    selectedId: state.selectedId || null,
    playingId: state.playingId || null,
    activePlaylistId: state.activePlaylistId || null,
    artistView: state.artistView,
    activeView,
    fsStyle: state.settings.fsStyle || "lyrics",
    fsGradOpen: Boolean($("fsGradPopover")?.classList.contains("open")),
    queueOpen: Boolean(state.queueDrawerOpen),
    statsTab: state.statsActiveTab || "overview",
  };
}

