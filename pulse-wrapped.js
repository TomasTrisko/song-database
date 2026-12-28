// Local detail begins with this version. Never infer past skips from play counts.
const pulseHistory = (() => {
  const key = 'pulse.history.2';
  let data = {}, last = 0, session = 0;
  try { data = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  function update(id, seconds, skip = false) {
    if (!id) return;
    const now = Date.now();
    const month = getTodayDateKey().slice(0, 7);
    const bucket = (data[month] ??= {});
    const item = (bucket[id] ??= { seconds: 0, skips: 0 });
    if (skip) item.skips++;
    else {
      if (now - last - seconds * 1000 > 300000) session = 0;
      last = now;
      session += seconds;
      item.seconds += seconds;
      data.record = Math.max(data.record || 0, session);
    }
    try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
  }
  return { data, update };
})();

function pulseWrapped() {
  const { panel, node, button, coverHtml, dialog } = PulseHome;
  const root = panel('Pulse Wrapped');
  const days = state.stats?._meta?.daily || {};
  const date = new Date(), year = date.getFullYear();
  const daily = [], totals = {};
  let best = 0, run = 0, record = 0;
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    const key = getTodayDateKey(d), s = Number(days[key]?.seconds || 0);
    run = s ? run + 1 : 0;
    best = Math.max(run, best);
    record = Math.max(record, s);
    daily.push([key, s]);
    totals[key.slice(0, 7)] = (totals[key.slice(0, 7)] || 0) + s;
  }
  const month = getTodayDateKey(date).slice(0, 7);
  const prev = getTodayDateKey(new Date(year, date.getMonth() - 1, 1)).slice(0, 7);
  const sum = (m) => Object.keys(days).reduce((n, k) => n + (k.startsWith(m) ? Number(days[k].seconds || 0) : 0), 0);
  const minutes = (s) => Math.round(s / 60).toLocaleString('cs') + ' min';
  const history = pulseHistory.data;
  const ranking = (m, field) =>
    state.songs
      .map((s) => [s, history[m]?.[s.id]?.[field] || 0])
      .filter((x) => x[1])
      .sort((a, b) => b[1] - a[1])[0];
  const skipped = ranking(month, 'skips');
  const top = state.songs.map((s) => [s.title, getSongStat(s.id).playCount]).sort((a, b) => b[1] - a[1])[0];

  const stories = [
    ['Tvůj rok ' + year, minutes(sum(String(year))), daily.filter((x) => x[1]).length + ' dní s hudbou', 'Nejdelší série · ' + best + ' dní'],
    ['Kalendář ' + year, minutes(record), 'Nejdelší den poslechu', 'Každý sloupec představuje týden'],
    ['Tento měsíc', minutes(sum(month)), 'Minulý měsíc · ' + minutes(sum(prev)), 'Rozdíl · ' + minutes(sum(month) - sum(prev))],
    ['Nejhranější celkem', top?.[1] ? top[0] : 'Zatím bez dat', (top?.[1] || 0) + ' přehrání', 'Rekord relace zde · ' + minutes(history.record || 0)],
    ['Přeskočeno tento měsíc', skipped?.[0]?.title || 'Žádné přeskočení', skipped ? skipped[1] + '×' : '', 'Měřeno na tomto zařízení od aktualizace'],
    ['Odznaky', best >= 30 ? 'Maratonec' : best >= 7 ? 'Týden v rytmu' : best ? 'První tóny' : 'Začni poslouchat', best + ' dní v řadě', record >= 3600 ? 'Hodina hudby za den ✓' : 'Další cíl · hodina za den'],
  ];

  const canvas = node(root, 'canvas', '');
  canvas.width = 900;
  canvas.height = 690;
  const ctx = canvas.getContext('2d');
  let i = 0;

  function paint() {
    const theme = getComputedStyle(document.body);
    const tone = (name, fallback) => theme.getPropertyValue(name).trim() || fallback;
    const gradient = ctx.createLinearGradient(0, 0, 900, 690);
    gradient.addColorStop(0, tone('--accent', '#5135ba'));
    gradient.addColorStop(1, tone('--bg-base', '#101427'));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 900, 690);
    const text = (s, y, size, color = '#fff') => {
      ctx.fillStyle = color;
      ctx.font = 'bold ' + size + 'px sans-serif';
      ctx.fillText(s, 48, y, 805);
    };
    text('P U L S E     /     ' + (i + 1) + '   —   ' + stories.length, 72, 25, tone('--accent2-text', '#bdfced'));
    const [title, main, a, b] = stories[i];
    text(title, 160, 40);
    text(main, 265, 76);
    text(a, 345, 34);
    text(b, 408, 31, tone('--accent-text-light', '#dcd5ff'));
    if (i === 1) {
      daily.forEach(([, s], index) => {
        ctx.fillStyle = s ? 'rgba(130,255,213,' + (0.3 + (0.7 * s) / (record || 1)) + ')' : '#ffffff21';
        ctx.fillRect(48 + 15 * Math.floor(index / 7), 475 + 20 * (index % 7), 12, 17);
      });
    } else {
      Object.values(totals).forEach((v, j) => {
        const h = 4 + (139 * v) / Math.max(1, ...Object.values(totals));
        ctx.fillStyle = tone('--accent2-text', '#9cf4df');
        ctx.fillRect(48 + j * 67, 615 - h, 49, h);
      });
    }
    text(i === 1 ? 'Leden → prosinec' : 'Minuty po měsících · ' + year, 660, 22);
    canvas.ariaLabel = stories[i].join(', ');
  }

  const step = (n) => { i = (i + n + stories.length) % stories.length; paint(); };
  canvas.onclick = () => step(1);

  const acts = node(root, 'div', '', 'pulse-actions-bar');
  button(acts, '← Zpět', () => step(-1));
  button(acts, 'Další →', () => step(1));
  const dl = button(acts, 'Uložit PNG', () => {
    const a = document.createElement('a');
    a.download = 'Pulse-' + year + '-' + (i + 1) + '.png';
    a.href = canvas.toDataURL();
    if (window.AndroidApp?.shareImage) window.AndroidApp.shareImage(a.href, a.download); else a.click();
  }, 'download');
  dl.className = 'btn btn-primary ' + (PulseHome.mobile ? 'btn-sm' : 'btn-compact');
  dl.style.marginLeft = 'auto';

  const winners = Object.keys(totals).map((m) => [m, ranking(m, 'seconds')]).filter((x) => x[1]);
  if (winners.length) {
    node(root, 'h3', 'Nejposlouchanější po měsících');
    const list = node(root, 'div', '', 'pulse-track-list');
    for (const [m, [song, secs]] of winners) {
      const row = node(list, 'button', '', 'pulse-track-row');
      row.type = 'button';
      row.disabled = !song.audioFile;
      row.onclick = () => { dialog.close(); togglePlaySong(song.id, null); };
      row.innerHTML =
        `<div class="pulse-track-cover sm">${coverHtml(song, 15)}</div>` +
        `<div class="pulse-track-meta">` +
          `<div class="pulse-track-title">${escapeHtml(song.title || 'Bez názvu')}</div>` +
          `<div class="pulse-track-sub">${escapeHtml(song.artist || 'Neznámý interpret')}</div>` +
        `</div>` +
        `<div class="pulse-track-right">` +
          `<span class="pulse-stat-pill">${escapeHtml(m)}</span>` +
          `<span class="pulse-stat-pill accent">${escapeHtml(minutes(secs))}</span>` +
        `</div>`;
    }
  }

  node(root, 'p', 'Měsíční favorité, přeskočení a relace se měří místně od aktualizace. Pauza delší než 5 minut ukončí relaci.', 'pulse-muted-note');
  paint();
}
