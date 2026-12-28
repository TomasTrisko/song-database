async function pulseDoctor() {
  const { panel, node, button, dialog, coverHtml } = PulseHome;
  const root = panel('Kontrola knihovny');
  const actions = node(root, 'div', '', 'pulse-actions-bar');
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort(), { once: true });

  button(actions, 'Koš a obnova', async () => {
    controller.abort();
    const box = panel('Koš · obnovit skladbu');
    node(box, 'p', 'Skladby zůstávají na disku. Členství v playlistech se neobnovuje.', 'pulse-muted-note');
    try {
      const items = await (await fetch('/api/trash')).json();
      if (!items.length) {
        node(box, 'div', 'Koš je prázdný.', 'pulse-empty-note');
        return;
      }
      const list = node(box, 'div', '', 'pulse-track-list');
      for (const item of items) {
        const row = node(list, 'button', '', 'pulse-track-row');
        row.type = 'button';
        row.innerHTML =
          `<div class="pulse-track-cover sm">${coverHtml(item, 16)}</div>` +
          `<div class="pulse-track-meta">` +
            `<div class="pulse-track-title">${escapeHtml(item.title || 'Bez názvu')}</div>` +
            `<div class="pulse-track-sub">${escapeHtml(item.artist || 'Neznámý interpret')}</div>` +
          `</div>` +
          `<div class="pulse-track-right"><span class="pulse-track-action">Obnovit</span></div>`;
        row.onclick = async () => {
          try {
            const r = await fetch('/api/restore/' + encodeURIComponent(item.id), { method: 'POST' });
            if (!r.ok) throw Error();
            if (PulseHome.mobile) await refreshSongsAndPlaylistsOnly(); else await refreshSongsAndPlaylists();
            renderLibrary();
            dialog.close();
            showToast('Skladba obnovena');
          } catch {
            node(box, 'p', 'Obnova se nezdařila. Zkontroluj, zda skladba už není v knihovně.');
          }
        };
      }
    } catch {
      node(box, 'div', 'Koš není dostupný.', 'pulse-empty-note');
    }
  }, 'trash');

  button(actions, 'Doplnit chybějící BPM', () => {
    dialog.close();
    $('bpmDetectMissingBtn').click();
  }, 'bpm');

  const cancel = button(actions, 'Zastavit', () => controller.abort(), 'stop');

  const statusCard = node(root, 'div', '', 'pulse-status-card');
  const status = node(statusCard, 'span', 'Kontroluji knihovnu…');

  const tracks = state.songs.slice(), sizes = new Map(), titles = new Map(), issues = new Map();
  let bytes = 0, checked = 0;

  function issue(label, s) {
    if (!issues.has(label)) issues.set(label, new Set());
    issues.get(label).add(s);
  }
  function group(map, key, s) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(s);
  }

  const options = { signal: controller.signal };
  async function check(path) {
    if (!path) return 0;
    const url = new URL(path, location.href);
    if (url.origin !== location.origin) throw Error();
    const res = await fetch(url, { ...options, headers: { Range: 'bytes=0-0' } });
    await res.body?.cancel();
    if (!res.ok) return 0;
    return Number(res.headers.get('Content-Range')?.split('/').pop() || res.headers.get('Content-Length') || 1);
  }

  for (const s of tracks) {
    if (controller.signal.aborted) break;
    status.textContent = 'Kontroluji ' + (++checked) + ' / ' + tracks.length;
    if (!getValidBpm(s)) issue('Bez BPM', s);
    if (!s.lyrics?.trim()) issue('Bez textu', s);
    const title = [s.artist, s.title].join(' ').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (title) group(titles, title, s);
    try {
      const size = await check(s.audioFile);
      if (!size) issue('Chybí audio nebo je prázdné', s);
      else { bytes += size; group(sizes, size, s); }
      if (!(await check(s.coverFile))) issue('Chybí obal', s);
    } catch {
      if (!controller.signal.aborted) issue('Nelze ověřit', s);
    }
  }

  async function duration(song) {
    if (!song.audioFile || controller.signal.aborted) return null;
    const url = new URL(song.audioFile, location.href);
    if (url.origin !== location.origin) return null;
    return new Promise((resolve) => {
      const audio = new Audio();
      function finish() {
        clearTimeout(timeout);
        audio.onloadedmetadata = audio.onerror = null;
        const seconds = Number.isFinite(audio.duration) ? audio.duration : null;
        audio.removeAttribute('src');
        audio.load();
        resolve(seconds);
      }
      const timeout = setTimeout(finish, 3500);
      audio.preload = 'metadata';
      audio.onloadedmetadata = audio.onerror = finish;
      audio.src = url.href;
    });
  }

  for (const list of titles.values()) {
    if (list.length < 2 || controller.signal.aborted) continue;
    const lengths = [];
    for (const s of list) lengths.push(await duration(s));
    list.forEach((s, i) => {
      const close = lengths.some((t, j) => i !== j && t && lengths[i] && Math.abs(t - lengths[i]) < 2);
      issue(close ? 'Stejná metadata a podobná délka' : 'Podobná metadata · ověř verzi', s);
    });
  }

  for (const [size, list] of sizes) {
    if (list.length < 2 || controller.signal.aborted) continue;
    const hashes = new Map();
    for (const s of list) {
      if (controller.signal.aborted) break;
      try {
        if (size > 64000000 || !crypto.subtle) throw Error();
        status.textContent = 'Porovnávám soubory · ' + s.title;
        const response = await fetch(s.audioFile, options);
        if (!response.ok) throw Error();
        const data = await response.arrayBuffer();
        if (data.byteLength !== size) throw Error();
        const hash = await crypto.subtle.digest('SHA-256', data);
        group(hashes, new Uint8Array(hash).join('-'), s);
      } catch {
        issue('Stejná velikost · obsah neověřen', s);
      }
    }
    for (const set of hashes.values()) {
      if (set.length > 1) set.forEach((s) => issue('Shodné audio soubory · ' + set[0].title, s));
    }
  }

  cancel.remove();
  status.textContent =
    (controller.signal.aborted ? 'Přerušeno' : 'Hotovo') +
    ' · ' + checked + ' skladeb · audio ' + (bytes / 1048576).toFixed(1) + ' MB';

  for (const [label, set] of issues) {
    const details = node(root, 'details', '');
    const summary = node(details, 'summary', '');
    node(summary, 'span', label);
    node(summary, 'span', String(set.size), 'pulse-stat-pill');
    const list = node(details, 'div', '', 'pulse-track-list');
    for (const s of set) {
      const row = node(list, 'button', '', 'pulse-track-row');
      row.type = 'button';
      row.innerHTML =
        `<div class="pulse-track-cover sm">${coverHtml(s, 15)}</div>` +
        `<div class="pulse-track-meta">` +
          `<div class="pulse-track-title">${escapeHtml(s.title || 'Bez názvu')}</div>` +
          `<div class="pulse-track-sub">${escapeHtml(s.artist || 'Neznámý interpret')}</div>` +
        `</div>` +
        `<div class="pulse-track-right"><span class="pulse-track-action">Upravit</span></div>`;
      row.onclick = () => { dialog.close(); openEditModal(s.id); };
    }
  }

  if (!issues.size && !controller.signal.aborted) {
    node(root, 'div', 'Kontrola nenašla žádné problémy.', 'pulse-empty-note');
  }
}
