// ===================== LISTENING STATS & OPT-IN CLIPBOARD =====================
let listenStartMs = 0, listenSongId = null, playCountedId = null, statsSaveTimer = null;

function persistStats(immediate = false) {
  
  pulseStats.save(immediate);
}

function getSongStat(id) {
  const st = state.stats && state.stats[id];
  const liveExtra = (listenStartMs > 0 && listenSongId === id) ? Math.max(0, Math.min(7200, Math.floor((Date.now() - listenStartMs) / 1000))) : 0;
  return st
    ? { playCount: Number(st.playCount || 0), totalSeconds: Number(st.totalSeconds || 0) + liveExtra, lastPlayedAt: Number(st.lastPlayedAt || 0) }
    : { playCount: 0, totalSeconds: liveExtra, lastPlayedAt: 0 };
}

function updateSidebarStatsBadge() {
  const el = $("sidebarStatsBadge");
  if (!el) return;
  let tot = 0;
  for (const s of state.songs) tot += getSongStat(s.id).totalSeconds;
  const mins = Math.round(tot / 60);
  el.textContent = mins >= 60 ? `${Math.floor(mins / 60)}h` : `${mins}m`;
}

function getTodayDateKey(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ensureStatsMeta() {
  if (!state.stats || typeof state.stats !== "object") state.stats = {};
  if (!state.stats._meta || typeof state.stats._meta !== "object") state.stats._meta = {};
  if (!state.stats._meta.daily || typeof state.stats._meta.daily !== "object") state.stats._meta.daily = {};
  if (!Array.isArray(state.stats._meta.hourly) || state.stats._meta.hourly.length !== 24) {
    state.stats._meta.hourly = new Array(24).fill(0);
  }
  return state.stats._meta;
}

function startListeningClock() {
  if (!state.playingId) return;
  const sid = state.playingId;
  if (listenSongId && listenSongId !== sid) flushListeningTime(false);
  listenSongId = sid;
  listenStartMs = Date.now();
  if (playCountedId !== sid) {
    playCountedId = sid;
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.playCount = Number(cur.playCount || 0) + 1;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.desktop) cur.byDevice.desktop = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.desktop.playCount = Number(cur.byDevice.desktop.playCount || 0) + 1;
    state.stats[sid] = cur;
    const dk = getTodayDateKey();
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.plays = Number(dayObj.plays || 0) + 1;
    meta.daily[dk] = dayObj;
    persistStats(false);
    updateSidebarStatsBadge();
  }
}

function flushListeningTime(saveNow = true) {
  const sid = listenSongId, start = listenStartMs;
  listenStartMs = 0;
  if (!sid || !start) return;
  const sec = Math.max(0, Math.min(7200, Math.floor((Date.now() - start) / 1000)));
  if (sec > 0) {
    pulseHistory.update(sid,sec);
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.totalSeconds = Number(cur.totalSeconds || 0) + sec;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.desktop) cur.byDevice.desktop = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.desktop.totalSeconds = Number(cur.byDevice.desktop.totalSeconds || 0) + sec;
    state.stats[sid] = cur;
    const now = new Date();
    const dk = getTodayDateKey(now);
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.seconds = Number(dayObj.seconds || 0) + sec;
    meta.daily[dk] = dayObj;
    const hr = now.getHours();
    meta.hourly[hr] = Number(meta.hourly[hr] || 0) + sec;
    if (saveNow) persistStats(true);
    updateSidebarStatsBadge();
  }
}

function computeStatsInsights() {
  let totSec = 0, totPlays = 0, listened = 0;
  const artistMap = new Map();
  const enriched = state.songs.map((s) => {
    const st = getSongStat(s.id);
    totSec += st.totalSeconds; totPlays += st.playCount;
    if (st.playCount > 0 || st.totalSeconds > 0) listened++;
    if (st.totalSeconds > 0 || st.playCount > 0) {
      const aName = (s.artist || "").trim() || "Neznámý interpret";
      const curA = artistMap.get(aName) || { name: aName, seconds: 0, plays: 0, songCount: 0 };
      curA.seconds += st.totalSeconds; curA.plays += st.playCount; curA.songCount++;
      artistMap.set(aName, curA);
    }
    return { song: s, ...st };
  });

  const meta = state.stats?._meta || {};
  const daily = meta.daily && typeof meta.daily === "object" ? meta.daily : {};
  const hourly = Array.isArray(meta.hourly) && meta.hourly.length === 24 ? meta.hourly.map((x) => Number(x || 0)) : new Array(24).fill(0);
  const activeDays = Object.entries(daily).filter(([, v]) => Number(v?.seconds || 0) > 0 || Number(v?.plays || 0) > 0);
  const dailyTotalSec = activeDays.reduce((acc, [, v]) => acc + Number(v?.seconds || 0), 0);
  const avgSecPerDay = activeDays.length ? Math.round(dailyTotalSec / activeDays.length) : 0;

  // Calculate current streak
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const k = getTodayDateKey(cursor);
    const v = daily[k];
    const has = v && (Number(v.seconds || 0) > 0 || Number(v.plays || 0) > 0);
    if (has) { streak++; cursor.setDate(cursor.getDate() - 1); }
    else if (i === 0) { cursor.setDate(cursor.getDate() - 1); }
    else break;
  }

  let peakHour = -1, peakHourSec = 0;
  hourly.forEach((sec, h) => { if (sec > peakHourSec) { peakHourSec = sec; peakHour = h; } });

  const topSongs = enriched.filter((x) => x.totalSeconds > 0 || x.playCount > 0).sort((a, b) => (b.totalSeconds - a.totalSeconds) || (b.playCount - a.playCount));
  const recentSongs = enriched.filter((x) => x.lastPlayedAt > 0).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
  const topArtists = [...artistMap.values()].sort((a, b) => (b.seconds - a.seconds) || (b.plays - a.plays));

  return { totSec, totPlays, listened, streak, avgSecPerDay, activeDayCount: activeDays.length, peakHour, daily, hourly, topSongs, recentSongs, topArtists };
}

function renderStatsModal() {
  const ins = computeStatsInsights();
  const peakLabel = ins.peakHour >= 0 ? `${String(ins.peakHour).padStart(2, "0")}:00` : "–";
  $("statsSummaryGrid").innerHTML = `
    <div class="stats-tile"><span class="stats-val">${formatListenMinutes(ins.totSec)}</span><span class="stats-lbl">Celkem poslechu</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.totPlays}</span><span class="stats-lbl">Přehrání</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.streak} d</span><span class="stats-lbl">Denní série</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.avgSecPerDay ? formatListenMinutes(ins.avgSecPerDay) : "0m"}</span><span class="stats-lbl">Průměr / den</span></div>
    <div class="stats-tile"><span class="stats-val">${peakLabel}</span><span class="stats-lbl">Špička dne</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.listened}</span><span class="stats-lbl">Poslouchaných</span></div>
  `;

  // Panel 1: Overview
  const top = ins.topSongs.slice(0, 10);
  $("statsTopList").innerHTML = top.length ? top.map((x, i) => `
    <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
      <span class="stats-rank">#${i + 1}</span>
      <div class="stats-row-cover">${renderCoverHtml(x.song, 18)}</div>
      <div style="min-width:0;flex:1;">
        <div class="row-title ellipsis">${escapeHtml(x.song.title)}</div>
        <div class="row-sub ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")}</div>
      </div>
      <div style="text-align:right;flex-shrink:0;">
        <span class="time-stat-pill">${formatListenMinutes(x.totalSeconds)}</span>
        <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px;">${x.playCount}×</div>
      </div>
    </div>`).join("") : `<div class="setting-desc">Zatím žádná data. Pusť si pár písniček a statistiky se začnou počítat!</div>`;

  const recent = ins.recentSongs.slice(0, 10);
  $("statsRecentList").innerHTML = recent.length ? recent.map((x) => `
    <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
      <div class="stats-row-cover">${renderCoverHtml(x.song, 18)}</div>
      <div style="min-width:0;flex:1;">
        <div class="row-title ellipsis">${escapeHtml(x.song.title)}</div>
        <div class="row-sub ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")} • ${formatRelativeTime(x.lastPlayedAt)}</div>
      </div>
      <span class="time-stat-pill">${formatListenMinutes(x.totalSeconds)}</span>
    </div>`).join("") : `<div class="setting-desc">Zatím jsi nepřehrál žádnou skladbu.</div>`;

  // Panel 2: Top Artists & Moods
  const maxArtistSec = Math.max(1, ins.topArtists[0]?.seconds || 1);
  $("statsTopArtistsList").innerHTML = ins.topArtists.length ? ins.topArtists.slice(0, 10).map((a, i) => {
    const pct = Math.max(4, Math.round((a.seconds / maxArtistSec) * 100));
    return `<div class="stats-bar-row" data-stats-artist="${escapeHtml(a.name)}">
      <div class="row-between">
        <span style="font-size:0.86rem;font-weight:600;"><span class="stats-rank" style="margin-right:6px;">#${i + 1}</span>${escapeHtml(a.name)}</span>
        <span class="time-stat-pill">${formatListenMinutes(a.seconds)} • ${a.plays}×</span>
      </div>
      <div class="stats-bar-track"><div class="stats-bar-inner" style="width:${pct}%;"></div></div>
    </div>`;
  }).join("") : `<div class="setting-desc">Zatím žádní poslouchaní interpreti.</div>`;

  // Panel 3: Activity charts (7d / 30d + 24h)
  const daysCount = state.statsChartDays || 7;
  const daysArr = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const k = getTodayDateKey(dt);
    const v = ins.daily[k] || { seconds: 0, plays: 0 };
    const lbl = daysCount <= 7 ? dt.toLocaleDateString("cs-CZ", { weekday: "short" }) : `${dt.getDate()}.${dt.getMonth() + 1}.`;
    daysArr.push({ key: k, lbl, seconds: Number(v.seconds || 0), plays: Number(v.plays || 0) });
  }
  const maxDaySec = Math.max(60, ...daysArr.map((d) => d.seconds));
  $("statsDailyChart").innerHTML = `<div class="bar-chart">${daysArr.map((d, idx) => {
    const hPct = d.seconds > 0 ? Math.max(6, Math.round((d.seconds / maxDaySec) * 100)) : 2;
    const showLbl = daysCount <= 7 || idx % 5 === 0 || idx === daysArr.length - 1;
    return `<div class="bar-col" title="${d.key}: ${formatListenMinutes(d.seconds)} (${d.plays}×)">
      <div class="bar-fill" style="height:${hPct}%;opacity:${d.seconds > 0 ? 1 : 0.22};"></div>
      <span class="bar-lbl">${showLbl ? escapeHtml(d.lbl) : ""}</span>
    </div>`;
  }).join("")}</div>`;

  const maxHrSec = Math.max(60, ...ins.hourly);
  $("statsHourlyChart").innerHTML = `<div class="bar-chart" style="height:95px;">${ins.hourly.map((sec, h) => {
    const hPct = sec > 0 ? Math.max(6, Math.round((sec / maxHrSec) * 100)) : 2;
    return `<div class="bar-col" title="${String(h).padStart(2, "0")}:00 – ${formatListenMinutes(sec)}">
      <div class="bar-fill" style="height:${hPct}%;opacity:${sec > 0 ? 1 : 0.2};"></div>
      <span class="bar-lbl">${h % 3 === 0 ? h : ""}</span>
    </div>`;
  }).join("")}</div>`;

  // Panel 4: Pulse Wrapped
  const topSong = ins.topSongs[0];
  const topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const vibeDesc = ins.peakHour >= 22 || (ins.peakHour >= 0 && ins.peakHour < 5) ? "Noční sova" : ins.peakHour >= 5 && ins.peakHour < 11 ? "Ranní ptáče" : ins.peakHour >= 11 && ins.peakHour < 17 ? "Denní posluchač" : ins.peakHour >= 17 ? "Večerní pohoda" : "Začínající posluchač";
  $("statsWrappedCard").innerHTML = `
    <div class="wrapped-card">
      <div class="wrapped-kicker">PULSE WRAPPED • TVŮJ HUDEBNÍ PŘEHLED</div>
      <div class="wrapped-headline">${formatListenMinutes(ins.totSec)} hudby &amp; ${ins.totPlays} přehrání</div>
      <div class="wrapped-grid">
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Nejoblíbenější skladba</div>
          <div class="wrapped-box-val ellipsis">${topSong ? escapeHtml(topSong.song.title) : "Zatím žádná"}</div>
          <div class="wrapped-box-sub ellipsis">${topSong ? `${escapeHtml(topSong.song.artist || "Neznámý")} • ${formatListenMinutes(topSong.totalSeconds)}` : "Pusť si něco!"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Top interpret</div>
          <div class="wrapped-box-val ellipsis">${topArtist ? escapeHtml(topArtist.name) : "Zatím žádný"}</div>
          <div class="wrapped-box-sub">${topArtist ? `${formatListenMinutes(topArtist.seconds)} • ${topArtist.plays}×` : "–"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Průměrné tempo</div>
          <div class="wrapped-box-val ellipsis">${avgBpm ? `${avgBpm} BPM` : "Nezjištěno"}</div>
          <div class="wrapped-box-sub">${bpmsAll.length ? `${bpmsAll.length} z ${state.songs.length} skladeb s BPM` : "Zjisti BPM v Nastavení"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Styl poslechu &amp; série</div>
          <div class="wrapped-box-val">${vibeDesc}</div>
          <div class="wrapped-box-sub">Špička v ${peakLabel} • Série ${ins.streak} dní</div>
        </div>
      </div>
    </div>
  `;

  // Sync active tab visuals
  $("statsTabs").querySelectorAll(".stats-tab").forEach((b) => b.classList.toggle("active", b.dataset.statsTab === state.statsActiveTab));
  const panelMap = { overview: "statsPanelOverview", artists: "statsPanelArtists", activity: "statsPanelActivity", wrapped: "statsPanelWrapped" };
  Object.entries(panelMap).forEach(([k, id]) => $(id)?.classList.toggle("active", state.statsActiveTab === k));
  $("statsChartRange").querySelectorAll(".filter-chip").forEach((b) => b.classList.toggle("active", Number(b.dataset.range) === state.statsChartDays));
}

function copyWrappedSummary() {
  const ins = computeStatsInsights();
  const topSong = ins.topSongs[0];
  const topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const lines = [
    `Pulse Wrapped`,
    `Celkem: ${formatListenMinutes(ins.totSec)} (${ins.totPlays} přehrání, série ${ins.streak} dní)`,
    topSong ? `Top skladba: ${topSong.song.artist ? `${topSong.song.artist} – ` : ""}${topSong.song.title} (${formatListenMinutes(topSong.totalSeconds)})` : "",
    topArtist ? `Top interpret: ${topArtist.name} (${formatListenMinutes(topArtist.seconds)})` : "",
    avgBpm ? `Průměrné tempo: ${avgBpm} BPM` : "",
  ].filter(Boolean).join("\n");
  navigator.clipboard?.writeText(lines).then(() => showToast("Shrnutí Pulse Wrapped zkopírováno")).catch(() => showToast("Kopírování selhalo", true));
}

function openStatsModal() { renderStatsModal(); $("statsModal").classList.add("open"); }
function closeStatsModal() { $("statsModal").classList.remove("open"); }

async function refreshClipboardUrlPill(btnId, inputId) {
  const btn = $(btnId);
  if (!btn) return;
  btn.style.display = "none";
  btn.dataset.clipUrl = "";
  if (!state.settings.clipboardUrlPrompt || !navigator.clipboard?.readText) return;
  try {
    const raw = await navigator.clipboard.readText();
    const match = String(raw || "").trim().match(/(?:https?:\/\/[^\s"'<>]+|spotify:(?:track|playlist|album):[a-zA-Z0-9]+)/i);
    if (!match) return;
    const url = match[0];
    if ($(inputId)?.value?.trim() === url) return;
    btn.dataset.clipUrl = url;
    const shortUrl = url.length > 52 ? url.slice(0, 52) + "..." : url;
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="flex-shrink:0;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg><span class="ellipsis">Vložit ze schránky: ${escapeHtml(shortUrl)}</span>`;
    btn.style.display = "flex";
  } catch {}
}

function copyLyricLineQuote(idx) {
  const song = getSong(state.playingId || state.selectedId);
  if (!song || !song.lyrics?.trim()) return showToast("Skladba nemá lyrics.", true);
  const parsed = parseLyrics(song.lyrics);
  let i = Number.isFinite(idx) ? idx : state.activeLyricIdx;
  if (i < 0 || !parsed.lines[i] || parsed.lines[i].isEmpty) i = parsed.lines.findIndex((l) => !l.isEmpty);
  if (i < 0) return;
  const orig = parsed.lines[i].text;
  const lang = getSelectedTranslateLang();
  const cachedTr = lang ? state.translationCache[trCacheKey(song, lang)] : null;
  const tr = cachedTr && state.activeTranslationLang === lang && state.translationMode !== "original" && cachedTr[i] ? cachedTr[i] : "";
  const mainLine = state.translationMode === "only" && tr ? tr : orig;
  const subLine = state.translationMode === "both" && tr && tr !== orig ? `\n${tr}` : "";
  const label = `${song.artist ? `${song.artist} – ` : ""}${song.title || "Bez názvu"}`;
  const quote = `„${mainLine}“${subLine}\n— ${label}`;
  navigator.clipboard?.writeText(quote).then(() => showToast("Řádek lyrics zkopírován")).catch(() => showToast("Kopírování selhalo", true));
}

function showToast(msg, isError = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (isError ? " error" : "");
  clearTimeout(t._tmr);
  t._tmr = setTimeout(() => t.classList.remove("show"), 3000);
}

function getCoverVersion(song) {
  return String(song?._ts || song?.coverUpdatedAt || song?.metaUpdatedAt || "");
}

