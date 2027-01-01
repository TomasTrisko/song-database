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



function confirmDuplicateModal(matches) {
  return new Promise((resolve) => {
    const m = $("duplicateModal");
    $("duplicateList").innerHTML = matches.map(({ song, reason }) => `<div class="duplicate-item"><div class="duplicate-cover">${song.coverFile ? `<img src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(getCoverVersion(song))}" alt="" />` : ICON.music(18)}</div><div class="duplicate-meta"><div class="duplicate-title">${escapeHtml(song.title)}</div><div class="duplicate-sub">${escapeHtml([song.artist || "Neznámý interpret", song.album].filter(Boolean).join(" • "))}</div></div><span class="duplicate-badge">${escapeHtml(reason)}</span></div>`).join("");
    const done = (ok) => { m.classList.remove("open"); $("confirmDuplicateBtn").onclick = $("cancelDuplicateBtn").onclick = $("closeDuplicateBtn").onclick = null; resolve(ok); };
    $("confirmDuplicateBtn").onclick = () => done(true); $("cancelDuplicateBtn").onclick = $("closeDuplicateBtn").onclick = () => done(false);
    m.classList.add("open");
  });
}

function cleanupStaging() {
  if (state.stagingToken) { fetch(`/api/staging/${state.stagingToken}`, { method: "DELETE" }).catch(() => {}); state.stagingToken = null; }
}

function setImportTab(tab) {
  $("importModeTabs").querySelectorAll(".import-tab").forEach((b) => b.classList.toggle("active", b.dataset.importTab === tab));
  $("importPaneSearch").style.display = tab === "yt-search" ? "flex" : "none";
  $("importPaneUrl").style.display = tab === "url" ? "flex" : "none";
}

async function searchYoutubeTracks() {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const q = $("ytSearchInput").value.trim();
  if (!q) return showToast("Zadej název skladby nebo interpreta.", true);
  const btn = $("ytSearchBtn"), box = $("ytSearchResults"), st = $("importStatus");
  btn.disabled = true; btn.textContent = "Hledám...";
  box.style.display = "none";
  st.style.display = "block"; st.style.color = "var(--text-secondary)"; st.textContent = `Vyhledávám „${q}“ na YouTube...`;
  try {
    const r = await fetch("/api/yt-search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q, limit: 8 }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Vyhledávání selhalo");
    const list = Array.isArray(d.results) ? d.results : [];
    if (!list.length) { st.style.color = "#fde047"; st.textContent = "Žádné výsledky na YouTube."; return; }
    st.style.display = "none";
    box.style.display = "flex";
    box.innerHTML = list.map((it) => `
      <div class="yt-result-row">
        <img class="yt-result-thumb" src="${escapeHtml(it.thumbnail || "")}" alt="" loading="lazy" />
        <div class="yt-result-meta">
          <div class="yt-result-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
          <div class="yt-result-sub">${escapeHtml(it.uploader || "YouTube")}${it.duration ? ` • ${formatTime(it.duration)}` : ""}</div>
        </div>
        <div class="yt-result-actions">
          <button type="button" class="btn btn-secondary btn-xs" data-yt-pick="${escapeHtml(it.url)}" title="Načíst do formuláře">Načíst</button>
          <button type="button" class="btn btn-primary btn-xs" data-yt-quick="${escapeHtml(it.url)}" title="Stáhnout a rovnou uložit do knihovny">+ Přidat</button>
        </div>
      </div>`).join("");
  } catch (err) {
    st.style.color = "#fca5a5"; st.textContent = `Chyba: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Hledat";
  }
}

let addModalStep = "picker";
function setAddModalStep(step) {
  addModalStep = step;
  const picker = $("addSourcePicker");
  const backBar = $("addSourceBackBar");
  const importBox = $("urlImportBox");
  const details = $("songDetailsFields");
  const saveBtn = $("saveSongBtn");
  const manualToggle = $("addSourceManualToggleBtn");
  if (step === "picker") {
    if (picker) picker.style.display = "flex";
    if (backBar) backBar.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "none";
    if (saveBtn) saveBtn.style.display = "none";
  } else if (step === "yt-search" || step === "url") {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "flex";
    if (manualToggle) { manualToggle.style.display = "inline-flex"; manualToggle.textContent = "Zobrazit všechna pole"; }
    if (importBox) importBox.style.display = "flex";
    if (details) details.style.display = "none";
    if (saveBtn) saveBtn.style.display = "none";
    setImportTab(step);
    if (step === "yt-search") setTimeout(() => $("ytSearchInput")?.focus(), 60);
    else { refreshClipboardUrlPill("pasteClipboardSongBtn", "importUrlInput"); setTimeout(() => $("importUrlInput")?.focus(), 60); }
  } else if (step === "details" || step === "file") {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "flex";
    if (manualToggle) manualToggle.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "flex";
    if (saveBtn) saveBtn.style.display = "inline-flex";
  } else {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "flex";
    if (saveBtn) saveBtn.style.display = "inline-flex";
  }
}

function openAddModal() {
  cleanupStaging(); state.editingId = state.pendingAudioFile = state.pendingCoverFile = state.pendingInstrumentalFile = null; state.removeCoverFlag = state.removeInstrumentalFlag = false;
  $("modalTitle").textContent = "Přidat písničku"; $("saveSongBtn").textContent = "Uložit písničku"; $("songForm").reset();
  $("bpmInput").value = "";
  $("importStatus").style.display = "none";
  $("ytSearchResults").style.display = "none"; $("ytSearchResults").innerHTML = "";
  $("importConvertMp3").checked = Boolean(state.settings.importConvertMp3); $("importConvertJpg").checked = Boolean(state.settings.importConvertJpg);
  $("audioFileLabel").textContent = "Klikněte nebo přetáhněte audio soubor"; $("audioFileSub").textContent = "Uloží se přímo do složky data/ u tohoto webu";
  if ($("instrumentalFileLabel")) $("instrumentalFileLabel").textContent = "Importovat instrumentální verzi (volitelné)";
  if ($("instrumentalFileSub")) $("instrumentalFileSub").textContent = "Stejná skladba, sdílené lyrics — přepínání jedním klikem";
  if ($("clearInstrumentalBtn")) $("clearInstrumentalBtn").style.display = "none";
  $("instrumentalDropzone")?.classList.remove("inst-highlight");
  $("coverFileLabel").textContent = "Klikněte nebo přetáhněte obrázek (nemusí být)"; $("clearCoverBtn").style.display = "none";
  $("coverPreviewBox").innerHTML = ICON.image(22);
  setAddModalStep("picker");
  $("songModal").classList.add("open");
}

function openEditModal(id, focusInstrumental = false) {
  cleanupStaging(); const s = getSong(id); if (!s) return;
  state.editingId = id; state.pendingAudioFile = state.pendingCoverFile = state.pendingInstrumentalFile = null; state.removeCoverFlag = state.removeInstrumentalFlag = false;
  $("modalTitle").textContent = "Upravit písničku"; $("saveSongBtn").textContent = "Uložit změny";
  setAddModalStep("edit");
  $("titleInput").value = s.title || ""; $("artistInput").value = s.artist || ""; $("albumInput").value = s.album || ""; $("lyricsInput").value = s.lyrics || "";
  $("bpmInput").value = Number(s.bpm || 0) > 0 ? String(Number(s.bpm)) : "";
  $("audioFileLabel").textContent = s.audioFile ? "Audio nahrané (klikněte pro výměnu)" : "Klikněte nebo přetáhněte audio soubor";
  if ($("instrumentalFileLabel")) $("instrumentalFileLabel").textContent = s.instrumentalFile ? "Instrumentál nahraný (klikněte pro nahrazení)" : "Importovat instrumentální verzi (volitelné)";
  if ($("instrumentalFileSub")) $("instrumentalFileSub").textContent = s.instrumentalFile ? "Připraveno pro Karaoke režim • kliknutím nahradíš" : "Stejná skladba, sdílené lyrics — přepínání jedním klikem";
  if ($("clearInstrumentalBtn")) $("clearInstrumentalBtn").style.display = s.instrumentalFile ? "inline-flex" : "none";
  $("instrumentalDropzone")?.classList.remove("inst-highlight");
  $("coverFileLabel").textContent = s.coverFile ? "Cover nahraný (klikněte pro výměnu)" : "Klikněte nebo přetáhněte obrázek (nemusí být)";
  $("coverPreviewBox").innerHTML = s.coverFile ? `<img src="${escapeHtml(s.coverFile)}?v=${encodeURIComponent(getCoverVersion(s))}" alt="" />` : ICON.image(22);
  $("clearCoverBtn").style.display = s.coverFile ? "inline-flex" : "none"; $("songModal").classList.add("open");
  if (focusInstrumental) {
    setTimeout(() => {
      const dz = $("instrumentalDropzone");
      if (dz) {
        dz.scrollIntoView({ behavior: "smooth", block: "center" });
        dz.classList.add("inst-highlight");
        setTimeout(() => dz.classList.remove("inst-highlight"), 2000);
      }
    }, 80);
  }
}
function closeSongModal() { cleanupStaging(); $("songModal").classList.remove("open"); }

async function importFromUrl(overrideUrl = null, autoSave = false) {
  if (!state.serverAvailable) return showToast("Spusťte server přes spustit.bat.", true);
  const explicitUrl = typeof overrideUrl === "string" ? overrideUrl.trim() : "";
  const url = explicitUrl || $("importUrlInput").value.trim();
  if (!/^(https?:\/\/|spotify:|(?:www\.|app\.)?suno\.(?:com|ai)\/)/i.test(url)) return showToast("Vlož platný odkaz (YouTube, Spotify nebo Suno).", true);
  if (explicitUrl) $("importUrlInput").value = url;
  cleanupStaging();
  const btn = $("importUrlBtn"), st = $("importStatus");
  btn.disabled = true; btn.textContent = "Načítám..."; st.style.display = "block"; st.style.color = "var(--text-secondary)";
  st.textContent = /suno\.(?:com|ai)\//i.test(url) ? "Stahuji skladbu, cover, autora a lyrics ze Suno AI..." : "Stahuji audio, čtvercový cover, metadata a lyrics...";
  try {
    const convertToMp3 = $("importConvertMp3").checked, convertCoverToJpg = $("importConvertJpg").checked;
    state.settings.importConvertMp3 = convertToMp3; state.settings.importConvertJpg = convertCoverToJpg; saveSettings();
    const res = await fetch("/api/import-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, convertToMp3, convertCoverToJpg }) });
    const d = await res.json(); if (!res.ok) throw new Error(d.error || "Import se nezdařil");
    state.stagingToken = d.token || null;
    if (d.hasAudio) { $("audioFileLabel").textContent = `${d.audioName || "audio"} (z odkazu)`; $("audioFileSub").textContent = "Připraveno k uložení"; }
    if (d.hasCover && d.coverPreviewUrl) { $("coverPreviewBox").innerHTML = `<img src="${escapeHtml(d.coverPreviewUrl)}" alt="" />`; $("coverFileLabel").textContent = "Cover načten z odkazu"; $("clearCoverBtn").style.display = "inline-flex"; }
    if (d.title) $("titleInput").value = d.title; if (d.artist) $("artistInput").value = d.artist; if (d.album) $("albumInput").value = d.album; if (d.lyrics) $("lyricsInput").value = d.lyrics;
    if (autoSave && d.hasAudio) {
      await saveSong({ preventDefault() {} });
      return;
    }
    if (!state.editingId && $("songDetailsFields")) {
      $("songDetailsFields").style.display = "flex";
      if ($("saveSongBtn")) $("saveSongBtn").style.display = "inline-flex";
      if ($("addSourceManualToggleBtn")) $("addSourceManualToggleBtn").style.display = "none";
    }
    const dups = findDuplicateSongs(d.title || "", d.artist || "");
    if (d.warning) {
      st.style.color = "#fde047";
      st.textContent = d.warning;
      showToast("Cover, metadata a lyrics načteny — přilož audio soubor");
    } else {
      st.style.color = dups.length ? "#fde047" : "#4ade80";
      st.textContent = dups.length ? `Pozor: Podobná písnička už v databázi je (${dups[0].song.title}).` : "Audio, cover i metadata načteny — klikni na Uložit písničku.";
      showToast(dups.length ? "Načteno (možný duplikát)" : "Písnička načtena z odkazu");
    }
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
    const rawBpm = Number($("bpmInput").value || 0);
    const bpmPayload = Number.isFinite(rawBpm) && rawBpm > 0 ? Math.max(40, Math.min(300, Math.round(rawBpm))) : null;
    const payload = { title, artist, album: $("albumInput").value.trim(), lyrics: $("lyricsInput").value, bpm: bpmPayload, bpmVerified: bpmPayload !== null, bpmSource: bpmPayload !== null ? "manual" : null, bpmUpdatedAt: Date.now(), stagingToken: !state.editingId ? state.stagingToken : null, useStagedAudio: !state.pendingAudioFile, useStagedCover: !state.pendingCoverFile && !state.removeCoverFlag };
    const res = await fetch(state.editingId ? `/api/songs/${state.editingId}` : "/api/songs", { method: state.editingId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!res.ok) throw new Error("Nepodařilo se uložit písničku");
    let saved = await res.json();
    const hadNewInst = Boolean(state.pendingInstrumentalFile);
    const removedInst = Boolean(state.removeInstrumentalFlag && state.editingId && !state.pendingInstrumentalFile);
    if (state.pendingAudioFile) saved = await uploadBinary(`/api/songs/${saved.id}/audio`, state.pendingAudioFile);
    if (state.pendingInstrumentalFile) saved = await uploadBinary(`/api/songs/${saved.id}/instrumental`, state.pendingInstrumentalFile);
    else if (removedInst) { const di = await fetch(`/api/songs/${saved.id}/instrumental`, { method: "DELETE" }); if (di.ok) saved = await di.json(); }
    if (state.pendingCoverFile) saved = await uploadBinary(`/api/songs/${saved.id}/cover`, state.pendingCoverFile);
    else if (state.removeCoverFlag && state.editingId) { const dc = await fetch(`/api/songs/${saved.id}/cover`, { method: "DELETE" }); if (dc.ok) saved = await dc.json(); }
    saved._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === saved.id);
    if (idx >= 0) state.songs[idx] = saved; else state.songs.unshift(saved);
    rebuildSongMap();
    if (state.playingId === saved.id && state.instrumentalMode) {
      if (removedInst || !saved.instrumentalFile) toggleInstrumentalMode(false, saved.id);
      else if (hadNewInst) toggleInstrumentalMode(true, saved.id);
    }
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

