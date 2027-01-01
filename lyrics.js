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

function getDisplaySongTitle(song) {
  if (!song) return "Bez názvu";
  const lang = state.activeTranslationLang || getSelectedTranslateLang();
  const ck = lang ? trCacheKey(song, lang) : "";
  const showTr = Boolean(ck && state.translationCache[ck] && state.activeTranslationLang === lang && state.translationMode !== "original");
  if (showTr && state.titleTranslationCache[ck]) return state.titleTranslationCache[ck];
  return song.title || "Bez názvu";
}

async function fetchLyricsTranslation(song, target) {
  const parsed = parseLyrics(song.lyrics);
  const idxMap = [], texts = [];
  const rawTitle = (song.title || "").trim();
  const hasTitle = Boolean(rawTitle);
  if (hasTitle) texts.push(rawTitle);
  parsed.lines.forEach((l, i) => { if (!l.isEmpty) { idxMap.push(i); texts.push(l.text); } });
  if (!texts.length) return null;
  const res = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songId: song.id, source: "auto", target, lines: texts }) });
  if (!res.ok) throw new Error("Překlad se nezdařil");
  const tr = (await res.json()).lines || [];
  const offset = hasTitle ? 1 : 0;
  if (hasTitle && tr[0]) state.titleTranslationCache[trCacheKey(song, target)] = String(tr[0]).trim();
  const full = new Array(parsed.lines.length).fill("");
  idxMap.forEach((li, k) => { full[li] = tr[k + offset] ?? parsed.lines[li].text; });
  return full;
}

function refreshTranslatedViews(song) {
  if (!song) return;
  renderDetail();
  renderPlayer();
  if (state.fsLyricsOpen) renderFsLyrics(true);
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
    refreshTranslatedViews(song); return;
  }
  const btn = $("translateBtn"); btn.disabled = true; btn.textContent = "Překládám...";
  try {
    const full = await fetchLyricsTranslation(song, lang);
    if (full) {
      state.translationCache[ck] = full; state.activeTranslationLang = lang;
      state.translationMode = state.settings.defaultTranslationMode || "both";
      refreshTranslatedViews(song);
      showToast("Lyrics i název přeloženy");
    }
  } catch (e) { showToast(e.message || "Chyba při překladu", true); }
  finally { btn.disabled = false; btn.textContent = "Přeložit"; }
}

let autoTrKey = "", autoTrTimer = null;
function scheduleAutoTranslate(song) {
  if (LyricVersions.active(song)) return;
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
          if ((state.playingId || state.selectedId) === song.id) refreshTranslatedViews(song);
        }
      } catch {} finally { if (autoTrKey === ck) autoTrKey = ""; }
    }, 450);
  };
  if (state.playingId === song.id && audioEl.readyState < 3) audioEl.addEventListener(audioEl.paused ? "playing" : "canplay", run, { once: true });
  else run();
}

function renderLyricsView(song, force = false) {
  const version = LyricVersions.render(song);
  const el = $("detailLyrics"), badge = $("syncBadge"), syncBtn = $("syncLyricsBtn"), copyBtn = $("copyLyricsBtn"), bar = $("syncToolbar"), trBar = $("translateBar"), trModes = $("translateModes");
  if (!version && !song?.lyrics?.trim()) {
    state.parsedLyrics = null; state.renderedLyricsKey = ""; state.activeLyricIdx = -1;
    badge.style.display = syncBtn.style.display = copyBtn.style.display = "none";
    bar.classList.remove("active"); trBar.classList.remove("visible");
    el.innerHTML = `<div class="lyrics-empty">Tato písnička zatím nemá zadaný text.<div style="margin-top:12px;"><button type="button" class="btn btn-secondary btn-compact" onclick="findLyricsForSelectedSong()">${ICON.search(14)}<span>Najít lyrics automaticky</span></button></div></div>`;
    return;
  }
  copyBtn.style.display = "flex";
  if (state.syncMode) {
    badge.style.display = "inline-flex"; badge.className = "sync-badge auto"; badge.textContent = "●";
    syncBtn.style.display = "none"; trBar.classList.remove("visible"); bar.classList.add("active");
    el.innerHTML = state.syncLines.map((l, i) => l.isEmpty ? `<div class="lyric-gap"></div>` : `<div class="lyric-line ${i === state.syncCursor ? "sync-next" : l.time !== null ? "past" : ""}" data-lyric-idx="${i}"><span>${escapeHtml(l.text)}</span><span class="lyric-time">${l.time !== null ? formatTime(l.time) : "--:--"}</span></div>`).join("");
    el.querySelector(`[data-lyric-idx="${state.syncCursor >= 0 ? state.syncCursor : state.activeLyricIdx}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  bar.classList.remove("active"); trBar.classList.toggle("visible", !version);
  const lang = getSelectedTranslateLang(), cached = !version && lang ? state.translationCache[trCacheKey(song, lang)] : null;
  const showTr = Boolean(cached && state.activeTranslationLang === lang && state.translationMode !== "original");
  trModes.classList.toggle("visible", Boolean(cached && state.activeTranslationLang === lang));
  trModes.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.trMode === state.translationMode));

  const key = `${song.id}::${song.lyrics}::${version ? version.id + ":" + version.text : showTr ? `${lang}:${state.translationMode}` : "orig"}`;
  if (force || state.renderedLyricsKey !== key) {
    state.parsedLyrics = version ? LyricVersions.align(song.lyrics, version.text) : parseLyrics(song.lyrics);
    state.renderedLyricsKey = key; state.activeLyricIdx = -1;
    const isLrc = state.parsedLyrics.mode === "lrc";
    badge.style.display = "inline-flex"; badge.className = "sync-badge " + (isLrc ? "synced" : "auto");
    badge.innerHTML = isLrc ? ICON.check(14) : ICON.close(14);
    badge.title = isLrc ? "Synchronizované LRC lyrics" : "Auto-odhad času";
    syncBtn.style.display = song.audioFile && !version ? "flex" : "none";
    const syncLbl = syncBtn.querySelector("span");
    if (syncLbl) syncLbl.textContent = isLrc ? "Přesync lyrics" : "Synchronizovat lyrics";
    else syncBtn.textContent = isLrc ? "Přesync" : "Synchronizovat";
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

let cachedAutoLines, cachedAutoDuration, cachedAutoTimes = null, cachedDetailLyricNodes = [], cachedFsLyricNodes = [];
function getCachedAutoTimes(lines, dur) {
  if (!isFinite(dur) || dur <= 0) return null;
  if (lines !== cachedAutoLines || Math.round(dur) !== cachedAutoDuration) {
    cachedAutoLines = lines;
    cachedAutoDuration = Math.round(dur);
    cachedAutoTimes = computeAutoTimes(lines, dur);
  }
  return cachedAutoTimes;
}

// Both parsed LRC and estimated timestamps are sorted. Pick the last match
// even on duplicate timestamps, backward seeks and gaps between verses.
function lyricAtTime(lines, times, time) {
  let low = 0, high = lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((times ? times[mid] : lines[mid].time) <= time) low = mid + 1;
    else high = mid;
  }
  while (low && lines[low - 1].isEmpty) low--;
  return low - 1;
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
    idx = lyricAtTime(lines, null, t + 0.08);
  } else {
    const auto = getCachedAutoTimes(lines, audioEl.duration);
    if (auto) idx = lyricAtTime(lines, auto, t);
  }
  if (idx === state.activeLyricIdx) return;
  const previous = state.activeLyricIdx;
  state.activeLyricIdx = idx;
  const nodes = cachedDetailLyricNodes.length ? cachedDetailLyricNodes : $("detailLyrics").querySelectorAll(".lyric-line");
  let activeEl = null;
  const from = Math.min(previous, idx), to = Math.max(previous, idx);
  let start = 0, end = nodes.length;
  while (start < end) {
    const mid = (start + end) >>> 1;
    if (+nodes[mid].dataset.lyricIdx < from) start = mid + 1;
    else end = mid;
  }
  for (let i = start; i < nodes.length; i++) {
    const n = nodes[i], li = +n.dataset.lyricIdx, isAct = li === idx;
    if (li > to) break;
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
  const song = getSong(state.selectedId);
  if (!song?.audioFile || !state.parsedLyrics) return;
  const parsed = state.parsedLyrics && state.selectedId === song.id ? state.parsedLyrics : parseLyrics(song.lyrics);
  const line = parsed?.lines?.[idx];
  let t = parsed.mode === "lrc" && line?.time !== null && line?.time !== undefined ? line.time : computeAutoTimes(parsed.lines, audioEl.duration)?.[idx] ?? null;
  if (t === null) return;
  ensureAudioGraph();
  if (state.playingId !== song.id) {
    cancelPendingInstrumentalSwitch();
    state.instrumentalMode = Boolean(state.instrumentalMode && song.instrumentalFile);
    state.playingId = song.id; audioEl.src = getAudioUrlForSong(song, state.instrumentalMode);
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
    const allowed = onFlag && state.settings.keepScreenAwake !== false;
    if (allowed && "wakeLock" in navigator && !fsWakeLock) {
      fsWakeLock = await navigator.wakeLock.request("screen");
      fsWakeLock.addEventListener("release", () => { fsWakeLock = null; });
    } else if (!allowed && fsWakeLock) { fsWakeLock.release().catch(() => {}); fsWakeLock = null; }
  } catch {}
}

function renderFsLyrics(force = false) {
  const song = getSong(state.playingId || state.selectedId);
  if (!song) return;
  const version = LyricVersions.active(song);
  const changed = fsLastSongId !== song.id; fsLastSongId = song.id;
  if (state.playingId && state.selectedId !== state.playingId) { state.selectedId = state.playingId; renderLyricsView(song, false); }
  if (state.activeTranslationLang && state.translationMode !== "original") scheduleAutoTranslate(song);

  const displayTitle = getDisplaySongTitle(song);
  $("fsTitle").textContent = displayTitle;
  $("fsArtist").textContent = song.artist || "Neznámý interpret";
  const allowFsBg = !state.settings.lightweightMode || Boolean(state.settings.lwKeepFsBlur && !state.settings.lwTextOnlyFs);
  $("fsBgCover").style.backgroundImage = song.coverFile && allowFsBg ? `url("${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}")` : "none";
  const mc = $("fsCoverMini"), mk = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
  if (mc.dataset.coverKey !== mk) {
    mc.dataset.coverKey = mk;
    mc.innerHTML = renderCoverHtml(song, 20);
    const vc = $("fsVinylCover"), pc = $("fsPosterCover");
    if (vc) vc.innerHTML = showCovers() ? renderCoverHtml(song, 42) : `<div class="cover-placeholder fs-lw-placeholder">${ICON.music(42)}</div>`;
    if (pc) pc.innerHTML = showCovers() ? renderCoverHtml(song, 64) : `<div class="cover-placeholder fs-lw-placeholder">${ICON.music(68)}</div>`;
  }
  const pt = $("fsPosterTitle"), pa = $("fsPosterArtist"), pm = $("fsPosterMeta");
  if (pt) pt.textContent = displayTitle;
  if (pa) pa.textContent = song.artist || "";
  if (pm) {
    const bits = [];
    if (song.album) bits.push(`<span class="fs-stage-pill">${escapeHtml(song.album)}</span>`);
    const bpmNum = getValidBpm(song);
    if (bpmNum) bits.push(`<span class="fs-stage-pill">${bpmNum} BPM</span>`);
    pm.innerHTML = bits.join("");
  }

  const lang = state.activeTranslationLang || getSelectedTranslateLang(), cached = !version && lang ? state.translationCache[trCacheKey(song, lang)] : null;
  const showTr = Boolean(cached && state.activeTranslationLang === lang && state.translationMode !== "original");
  const fsTrBtn = $("fsTranslateBtn"), fsTrLbl = $("fsTranslateLabel");
  if (fsTrBtn) {
    fsTrBtn.classList.toggle("active", showTr);
    fsTrBtn.disabled = Boolean(version) || !song.lyrics?.trim();
  }
  if (fsTrLbl && !fsTrBtn?.dataset.loading) fsTrLbl.textContent = showTr ? "Originál" : "Přeložit";
  syncInstrumentalButtons();
  const key = `${song.id}::${song.lyrics || ""}::${version ? version.id + ":" + version.text : showTr ? `${lang}:${state.translationMode}` : "orig"}`;
  if (force || fsRenderedKey !== key) {
    fsRenderedKey = key;
    if (!version && !song.lyrics?.trim()) $("fsLyricsContent").innerHTML = `<div class="fs-lyric-line" style="cursor:default;">Tato písnička zatím nemá lyrics.</div>`;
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
  let activeEl = null, activePos = -1;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], li = +n.dataset.fsIdx, isAct = li === idx;
    n.classList.toggle("active", isAct); n.classList.toggle("past", idx >= 0 && li < idx);
    if (isAct) { activeEl = n; activePos = i; }
  }
  if (scroll && state.settings.autoScrollLyrics && activeEl && idx >= 0) {
    const box = $("fsLyricsScroll");
    if (box && box.clientHeight > 0) {
      const br = box.getBoundingClientRect(), er = activeEl.getBoundingClientRect();
      box.scrollTo({ top: Math.max(0, box.scrollTop + (er.top - br.top) - (box.clientHeight - er.height) / 2), behavior: state.settings.lightweightMode ? "auto" : "smooth" });
    }
  }
  const liveEl = $("fsLiveLyricLine"), next1El = $("fsLiveLyricNext1"), next2El = $("fsLiveLyricNext2");
  if (liveEl) {
    const n1 = activePos >= 0 ? nodes[activePos + 1] : nodes[0];
    const n2 = activePos >= 0 ? nodes[activePos + 2] : nodes[1];
    liveEl.innerHTML = activeEl ? activeEl.innerHTML : "";
    if (activeEl) liveEl.dataset.fsIdx = activeEl.dataset.fsIdx; else delete liveEl.dataset.fsIdx;
    if (next1El) {
      next1El.innerHTML = n1 ? n1.innerHTML : "";
      if (n1) next1El.dataset.fsIdx = n1.dataset.fsIdx; else delete next1El.dataset.fsIdx;
    }
    if (next2El) {
      next2El.innerHTML = n2 ? n2.innerHTML : "";
      if (n2) next2El.dataset.fsIdx = n2.dataset.fsIdx; else delete next2El.dataset.fsIdx;
    }
    $("fsLiveLyricBox")?.classList.toggle("has-text", Boolean((activeEl && activeEl.textContent.trim()) || (n1 && n1.textContent.trim())));
  }
}

