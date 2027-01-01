function renderQueuePill() {
  const n = state.upNextQueue.length;
  const pill = $("queuePill");
  if (pill) {
    pill.classList.toggle("visible", n > 0);
    if (n) pill.textContent = `Fronta: ${n}`;
  }
  const badge = $("playerQueueBadge");
  if (badge) {
    badge.style.display = n > 0 ? "inline-flex" : "none";
    badge.textContent = String(n);
  }
  if (state.queueDrawerOpen) renderQueueDrawer();
}

function enqueueUpNext(id) {
  const s = getSong(id);
  if (!s?.audioFile) return showToast("Písnička nemá audio soubor.", true);
  state.upNextQueue.push(id); renderQueuePill(); showToast(`Zařazeno jako další: ${s.title}`);
}

function getUpcomingQueueSongs(limit = 25) {
  const playable = getPlayableQueue();
  if (!playable.length) return [];
  const playableIds = new Set(playable.map((s) => s.id));
  if (state.shuffle && playable.length > 1) {
    const out = [];
    const seen = new Set();
    if (state.playingId) seen.add(state.playingId);
    // Future remembered shuffle history if user stepped backward
    if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
      for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length && out.length < limit; i++) {
        const s = getSong(state.shuffleHistory[i]);
        if (s?.audioFile && playableIds.has(s.id) && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
      }
    }
    const previewIds = ensureShufflePreview(playable, limit);
    for (const id of previewIds) {
      if (out.length >= limit) break;
      const s = getSong(id);
      if (s?.audioFile && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
    }
    return out;
  }
  const idx = playable.findIndex((s) => s.id === state.playingId);
  const start = idx >= 0 ? idx + 1 : 0;
  const out = [];
  for (let i = start; i < playable.length && out.length < limit; i++) out.push(playable[i]);
  if (state.repeatMode === "all" && idx > 0) {
    for (let i = 0; i < idx && out.length < limit; i++) out.push(playable[i]);
  }
  return out;
}

function renderQueueDrawer() {
  const pl = state.playQueuePlaylistId ? state.playlists.find((p) => p.id === state.playQueuePlaylistId) : null;
  const filterName = QUEUE_FILTER_LABELS[state.playQueueFilter] || null;
  const advLabel = typeof getAdvFilterLabel === "function" ? getAdvFilterLabel() : "";
  const srcName = [pl ? pl.name : "Všechny písničky", filterName, advLabel || null].filter(Boolean).join(" • ");
  const modeBits = [srcName, state.shuffle ? "Shuffle" : null, state.repeatMode === "one" ? "Opakovat 1" : state.repeatMode === "all" ? "Opakovat vše" : null].filter(Boolean);
  $("queueSourceLabel").textContent = modeBits.join(" • ");

  // 1. Now Playing
  const cur = getSong(state.playingId);
  const isPlaying = Boolean(cur && !audioEl.paused);
  $("queueNowPlaying").innerHTML = cur ? `
    <div class="queue-now-card" data-q-now="${cur.id}">
      <div class="queue-now-cover">${renderCoverHtml(cur, 20)}</div>
      <div class="queue-meta">
        <div class="queue-title">${escapeHtml(cur.title)}</div>
        <div class="queue-artist">${escapeHtml(cur.artist || "Neznámý interpret")}</div>
      </div>
      <div class="queue-eq-bars ${isPlaying ? "active" : ""}"><span></span><span></span><span></span></div>
    </div>` : `<div class="queue-empty-hint">Momentálně nic nehraje. Vyber písničku z knihovny.</div>`;

  // 2. Manual Up Next
  state.upNextQueue = state.upNextQueue.filter((id) => Boolean(getSong(id)?.audioFile));
  const upN = state.upNextQueue.length;
  $("queueUpNextCount").textContent = String(upN);
  $("queueClearBtn").style.display = upN > 0 ? "inline-flex" : "none";
  $("queueUpNextList").innerHTML = upN ? state.upNextQueue.map((id, idx) => {
    const s = getSong(id);
    return `<div class="queue-item" draggable="true" data-q-up-idx="${idx}" data-q-id="${s.id}">
      <span class="queue-drag-handle" title="Přetáhni pro změnu pořadí"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg></span>
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title">${escapeHtml(s.title)}</div><div class="queue-artist">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        ${idx > 0 ? `<button type="button" class="queue-mini-btn" data-q-move="-1" data-q-idx="${idx}" title="Posunout nahoru"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="18 15 12 9 6 15"/></svg></button>` : ""}
        ${idx < upN - 1 ? `<button type="button" class="queue-mini-btn" data-q-move="1" data-q-idx="${idx}" title="Posunout dolů"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg></button>` : ""}
        <button type="button" class="queue-mini-btn danger" data-q-remove="${idx}" title="Odebrat z fronty">${ICON.close(13)}</button>
      </div>
    </div>`;
  }).join("") : `<div class="queue-empty-hint">Zatím nic nepřidáno. Klikni pravým tlačítkem na písničku → <strong>Přehrát jako další</strong>.</div>`;

  // 3. Upcoming from playlist / library / shuffle
  $("queueUpcomingTitle").textContent = state.shuffle ? `Náhodně dál (${srcName})` : `Následuje z: ${srcName}`;
  $("queueReshuffleBtn").style.display = state.shuffle ? "inline-flex" : "none";
  const upcoming = getUpcomingQueueSongs(25);
  $("queueUpcomingList").innerHTML = upcoming.length ? upcoming.map((s, idx) => `
    <div class="queue-item" data-q-upcoming-id="${s.id}">
      <span class="queue-idx">${idx + 1}</span>
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title">${escapeHtml(s.title)}</div><div class="queue-artist">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        <button type="button" class="queue-mini-btn" data-q-enqueue="${s.id}" title="Přehrát jako další">${ICON.plus(13)}</button>
      </div>
    </div>`).join("") : `<div class="queue-empty-hint">Konec seznamu. Zapni <strong>Opakování</strong> nebo <strong>Shuffle</strong>.</div>`;
}

function toggleQueueDrawer(forceState = null) {
  const open = forceState !== null ? Boolean(forceState) : !state.queueDrawerOpen;
  state.queueDrawerOpen = open;
  $("queueDrawer").classList.toggle("open", open);
  $("queueBackdrop").classList.toggle("open", open);
  $("playerQueueBtn").classList.toggle("active", open);
  if (open) renderQueueDrawer();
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

let lastSeekPctStr = "", lastSeekCurStr = "", lastSeekTotStr = "";
function setSeekProgress(pct) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  const pStr = `${p.toFixed(1)}%`;
  if (pStr === lastSeekPctStr) return;
  lastSeekPctStr = pStr;
  const sb = $("seekBar"); if (sb) { sb.value = p; sb.style.setProperty("--seek-pct", pStr); }
  if (state.fsLyricsOpen) { const fsb = $("fsSeekBar"); if (fsb) { fsb.value = p; fsb.style.setProperty("--seek-pct", pStr); } }
}

let fsUpNextDismissedSongId = null, lastFsUpNextKey = "", lastFsUpNextSec = -1;

function getNextUpTrack() {
  if (!state.playingId) return null;
  if (state.repeatMode === "one") {
    const cur = getSong(state.playingId);
    return cur ? { song: cur, isRepeatOne: true, baseLabel: "Opakuje se" } : null;
  }
  if (state.upNextQueue.length) {
    for (const id of state.upNextQueue) {
      const s = getSong(id);
      if (s?.audioFile) return { song: s, isRepeatOne: false, baseLabel: "Další ve frontě" };
    }
  }
  const upcoming = getUpcomingQueueSongs(1);
  if (upcoming.length) {
    return { song: upcoming[0], isRepeatOne: false, baseLabel: state.shuffle ? "Další · Shuffle" : "Další ve frontě" };
  }
  return null;
}

function updateFsUpNextCard(curSec, durSec) {
  const card = $("fsUpNextCard");
  if (!card) return;
  if (state.settings.fsUpNextEnabled === false || !state.fsLyricsOpen || !state.playingId || !isFinite(durSec) || durSec <= 2) {
    card.classList.remove("visible");
    return;
  }
  if (fsUpNextDismissedSongId && fsUpNextDismissedSongId !== state.playingId) fsUpNextDismissedSongId = null;
  if (fsUpNextDismissedSongId === state.playingId) {
    card.classList.remove("visible");
    return;
  }
  const cfgLead = Math.max(5, Math.min(60, Number(state.settings.fsUpNextLeadSec || 18)));
  const leadWindow = durSec < cfgLead + 8 ? Math.max(4, durSec * 0.38) : cfgLead;
  const rem = durSec - curSec;
  if (rem <= 0.25 || rem > leadWindow) {
    card.classList.remove("visible");
    return;
  }
  const info = getNextUpTrack();
  if (!info?.song) {
    card.classList.remove("visible");
    return;
  }
  const song = info.song;
  const key = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}::${info.baseLabel}`;
  if (lastFsUpNextKey !== key) {
    lastFsUpNextKey = key;
    $("fsUpNextTitle").textContent = song.title || "Bez názvu";
    $("fsUpNextArtist").textContent = song.artist || "Neznámý interpret";
    const cov = $("fsUpNextCover");
    if (cov) cov.innerHTML = showCovers() ? renderCoverHtml(song, 18) : "";
    card.dataset.repeatOne = info.isRepeatOne ? "1" : "0";
  }
  const secLeft = Math.max(1, Math.ceil(rem));
  if (secLeft !== lastFsUpNextSec || !card.classList.contains("visible")) {
    lastFsUpNextSec = secLeft;
    $("fsUpNextLabel").textContent = `${info.baseLabel} · ${secLeft} s`;
  }
  const fill = $("fsUpNextBarFill");
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (rem / leadWindow) * 100)).toFixed(1)}%`;
  card.classList.add("visible");
}

function updateSeekUI() {
  if (!isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  const pct = (audioEl.currentTime / audioEl.duration) * 100, cur = formatTime(audioEl.currentTime), tot = formatTime(audioEl.duration);
  setSeekProgress(pct);
  if (cur !== lastSeekCurStr) {
    lastSeekCurStr = cur;
    $("currentTime").textContent = cur;
    if (state.fsLyricsOpen) $("fsCurTime").textContent = cur;
  } else if (state.fsLyricsOpen && $("fsCurTime").textContent !== cur) {
    $("fsCurTime").textContent = cur;
  }
  if (tot !== lastSeekTotStr) {
    lastSeekTotStr = tot;
    $("totalTime").textContent = tot;
    if (state.fsLyricsOpen) $("fsTotalTime").textContent = tot;
  } else if (state.fsLyricsOpen && $("fsTotalTime").textContent !== tot) {
    $("fsTotalTime").textContent = tot;
  }
  if (state.fsLyricsOpen) updateFsUpNextCard(audioEl.currentTime, audioEl.duration);
}

// ===================== WEB AUDIO (PITCH, REVERB, EQ, LOUDNESS NORMALIZATION, VISUALIZER) =====================
