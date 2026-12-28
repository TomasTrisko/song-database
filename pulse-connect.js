const PulseConnect = (() => {
  const { mobile, panel, button, node, dialog, svg, ICONS, coverHtml } = PulseHome;
  let enabled = false, ack = '', busy = false, timer, lastError = '';

  const snapshot = () => {
    const s = state.songs.find((x) => x.id === state.playingId);
    return {
      enabled,
      ack,
      title: s?.title || '',
      artist: s?.artist || '',
      id: s?.id || '',
      time: audioEl.currentTime,
      paused: audioEl.paused,
      volume: audioEl.volume,
    };
  };

  function matchLocalSong(data) {
    if (!data) return null;
    const same = state.songs.filter((s) => s.audioFile && s.title === data.title && (s.artist || '') === (data.artist || ''));
    return same.find((s) => s.id === data.id) || (same.length === 1 ? same[0] : null);
  }

  async function take(data) {
    const song = matchLocalSong(data);
    if (!song) throw Error('Chybí jednoznačná shoda. Nejdřív synchronizuj knihovny.');
    if (state.playingId !== song.id) togglePlaySong(song.id, null);
    if (mobile) userPauseUntilTs = 0;
    audioEl.currentTime = Math.max(0, Number(data.time) || 0);
    await audioEl.play();
    if (audioEl.paused || state.playingId !== song.id) throw Error('Přehrávání nezačalo.');
  }

  async function post(url, body) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Pulse-Player': '1' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error('Zkontroluj adresu, PIN, Sync a zapnutí Pulse Connect na PC.');
    return r.json();
  }

  async function poll() {
    if (!enabled || busy) return;
    busy = true;
    try {
      const { command: c } = await post('/api/connect/player', snapshot());
      if (!enabled || !c) return;
      switch (c.action) {
        case 'take': await take(c.track); break;
        case 'play': await audioEl.play(); break;
        case 'pause': if (!c.id || state.playingId === c.id) audioEl.pause(); break;
        case 'prev': playAdjacent(-1); break;
        case 'next': playAdjacent(1); break;
        case 'volume':
          audioEl.volume = Math.max(0, Math.min(1, Number(c.value)));
          audioEl.muted = false;
          syncVolumeUI(audioEl.volume);
          break;
        default: return;
      }
      ack = c.token;
    } catch (error) {
      if (lastError !== error.message) showToast(error.message, true);
      lastError = error.message;
    } finally {
      busy = false;
    }
  }

  function remote(command = { action: 'status' }) {
    return post('/api/connect/remote', { url: state.settings.syncPcUrl, pin: state.settings.syncPin, command });
  }

  function open() {
    const root = panel('Pulse Connect');
    node(root, 'p', 'Používej jen v důvěryhodné síti. Zapni Sync na PC a spáruj telefon přes PIN. Pro předání musí být skladba v obou knihovnách.', 'pulse-muted-note');

    if (!mobile) {
      const card = node(root, 'div', '', 'pulse-card');
      const statusRow = node(card, 'div', '', 'pulse-actions-bar');
      statusRow.style.justifyContent = 'space-between';
      const statusPill = node(statusRow, 'span', enabled ? 'Aktivní' : 'Vypnuto', 'pulse-stat-pill ' + (enabled ? 'ok' : ''));
      const acts = node(card, 'div', '', 'pulse-actions-bar');
      const toggle = button(acts, enabled ? 'Vypnout ovládání' : 'Povolit ovládání', async () => {
        enabled = !enabled;
        toggle.innerHTML = svg(ICONS.connect, 14) + `<span>${enabled ? 'Vypnout ovládání' : 'Povolit ovládání'}</span>`;
        toggle.className = 'btn btn-compact ' + (enabled ? 'btn-secondary' : 'btn-primary');
        statusPill.textContent = enabled ? 'Aktivní' : 'Vypnuto';
        statusPill.className = 'pulse-stat-pill ' + (enabled ? 'ok' : '');
        clearInterval(timer);
        if (enabled) { poll(); timer = setInterval(poll, 850); }
        else await post('/api/connect/player', { enabled: false }).catch(() => {});
      }, 'connect');
      toggle.className = 'btn btn-compact ' + (enabled ? 'btn-secondary' : 'btn-primary');
      button(acts, 'Nastavit synchronizaci', () => { dialog.close(); openSyncModal(); }, 'pc');
      node(card, 'p', 'Nech toto okno prohlížeče otevřené. Po obnovení stránky se vzdálené ovládání vypne.', 'pulse-muted-note');
      return;
    }

    const nowCard = node(root, 'div', '', 'pulse-connect-card');
    const coverBox = node(nowCard, 'div', '', 'pulse-seed-cover');
    coverBox.innerHTML = coverHtml(null, 20);
    const meta = node(nowCard, 'div', '', 'pulse-seed-meta');
    const titleEl = node(meta, 'strong', 'Připojuji se k PC…');
    const subEl = node(meta, 'small', 'Kontroluji stav přehrávače');

    const ctrlCard = node(root, 'div', '', 'pulse-card');
    const transport = node(ctrlCard, 'div', '', 'pulse-transport-grid');
    const tBtn = (iconKey, title, action, primary = false) => {
      const b = node(transport, 'button', '', 'pulse-transport-btn' + (primary ? ' primary' : ''));
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = svg(ICONS[iconKey], 18);
      b.onclick = () => command(action);
      return b;
    };
    tBtn('prev', 'Předchozí', 'prev');
    tBtn('play', 'Přehrát', 'play', true);
    tBtn('pause', 'Pauza', 'pause');
    tBtn('next', 'Další', 'next');

    const volRow = node(ctrlCard, 'div', '', 'pulse-vol-row');
    volRow.insertAdjacentHTML('beforeend', svg(ICONS.volume, 16));
    const volume = node(volRow, 'input', '');
    volume.type = 'range';
    volume.min = 0;
    volume.max = 100;
    volume.value = 50;
    volume.setAttribute('aria-label', 'Hlasitost PC');
    const volOut = node(volRow, 'output', '50 %');
    volume.oninput = () => { volOut.textContent = volume.value + ' %'; };
    volume.onchange = () => command('volume');

    const handoff = node(root, 'div', '', 'pulse-handoff-grid');
    button(handoff, 'Pokračovat na mobilu', () => command('here'), 'phone');
    button(handoff, 'Pokračovat na PC', () => command('take'), 'pc');

    const foot = node(root, 'div', '', 'pulse-actions-bar');
    button(foot, 'Nastavit synchronizaci', () => { dialog.close(); openSyncSheet(); }, 'connect');

    let waiting = false;
    function display(d) {
      const localMatch = matchLocalSong(d);
      coverBox.innerHTML = coverHtml(localMatch, 20);
      titleEl.textContent = d.title || 'Nic nehraje';
      subEl.textContent = (d.paused ? 'Pozastaveno' : 'Hraje') + (d.artist ? ' · ' + d.artist : '') + ' · ' + formatTime(d.time || 0);
      if (document.activeElement !== volume && typeof d.volume === 'number') {
        const pct = Math.round(d.volume * 100);
        volume.value = String(pct);
        volOut.textContent = pct + ' %';
      }
    }
    async function refresh() {
      if (waiting) return;
      try { display(await remote()); } catch (e) { titleEl.textContent = 'Nepřipojeno'; subEl.textContent = e.message; }
    }
    async function command(action) {
      if (waiting) return;
      waiting = true;
      try {
        const track = snapshot(), token = String(Date.now());
        if (action === 'take' && !track.id) throw Error('Vyber skladbu na telefonu.');
        const data = await remote();
        if (action === 'here') await take(data);
        await remote({
          action: action === 'here' ? 'pause' : action,
          id: action === 'here' ? data.id : null,
          track: action === 'take' ? track : null,
          token,
          value: +volume.value / 100,
        });
        for (let i = 0; i < 8; i++) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          const status = await remote();
          if (status.ack !== token) continue;
          if (action === 'take' && !status.paused && track.id === state.playingId) {
            markIntentionalPause();
            audioEl.pause();
          }
          display(status);
          return;
        }
        throw Error('PC nepotvrdilo akci. Zkontroluj přehrávání a shodu skladeb.');
      } catch (e) {
        subEl.textContent = e.message;
      } finally {
        waiting = false;
      }
    }

    refresh();
    const id = setInterval(() => {
      if (!root.isConnected || !dialog.open) clearInterval(id);
      else refresh();
    }, 4000);
  }

  return { open };
})();
