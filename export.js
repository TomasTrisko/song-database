// Desktop download dialog. All trim points use the original media timeline.
function downloadSongFile(id) {
  const song = getSong(id);
  if (!song?.audioFile || !state.serverAvailable) return showToast('Skladba nebo server není dostupný.', true);

  const svgIcon = (paths, size = 14) =>
    `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const ICO_CLOSE = svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', 16);
  const ICO_PLAY = svgIcon('<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>', 13);
  const ICO_STOP = svgIcon('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>', 12);
  const ICO_DL = svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>', 14);
  const ICO_PITCH = svgIcon('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>', 14);
  const ICO_TRIM = svgIcon('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>', 14);

  const cover = typeof PulseHome !== 'undefined' && PulseHome.coverHtml
    ? PulseHome.coverHtml(song, 22)
    : renderCoverHtml(song, 22);
  const bpm = typeof getValidBpm === 'function' ? getValidBpm(song) : null;

  const dialog = document.createElement('dialog');
  dialog.className = 'pulse-panel export-panel';
  dialog.setAttribute('aria-label', 'Stáhnout skladbu');
  dialog.innerHTML = `
    <header class="modal-header">
      <h2>Stáhnout MP3</h2>
      <button type="button" class="icon-btn" aria-label="Zavřít" data-close>${ICO_CLOSE}</button>
    </header>
    <section>
      <div class="pulse-seed-hero export-hero">
        <div class="pulse-seed-cover">${cover}</div>
        <div class="pulse-seed-meta">
          <strong></strong>
          <small></small>
        </div>
        ${bpm ? `<span class="pulse-stat-pill accent">${bpm} BPM</span>` : ''}
      </div>

      <div class="pulse-card">
        <div class="export-card-head">
          <label for="exportPitch" class="export-card-label">${ICO_PITCH}<span>Pitch</span></label>
          <div class="export-head-right">
            <span class="pulse-stat-pill accent" data-pitch-val>0 st</span>
            <button type="button" class="btn btn-secondary btn-xs" data-zero disabled>Reset</button>
          </div>
        </div>
        <div class="export-pitch">
          <span>−12</span>
          <input id="exportPitch" type="range" min="-12" max="12" step="1">
          <span>+12</span>
        </div>
      </div>

      <div class="pulse-card">
        <div class="export-card-head">
          <span class="export-card-label">${ICO_TRIM}<span>Výřez</span></span>
          <button type="button" class="btn btn-secondary btn-xs" data-full disabled>Celá skladba</button>
        </div>
        <div class="export-track">
          <input type="range" min="0" step="1" aria-label="Začátek výřezu" data-start>
          <input type="range" min="0" step="1" aria-label="Konec výřezu" data-end>
          <i hidden></i>
        </div>
        <div class="export-times-row">
          <label class="export-time-pill"><span>Od</span><input type="text" aria-label="Od, minuty a sekundy"></label>
          <label class="export-time-pill"><span>Do</span><input type="text" aria-label="Do, minuty a sekundy"></label>
        </div>
      </div>

      <div class="pulse-status-card" role="status">Načítám délku…</div>

      <div class="export-footer">
        <button type="button" class="btn btn-secondary btn-compact" data-play disabled>${ICO_PLAY}<span>Náhled</span></button>
        <button type="button" class="btn btn-primary btn-compact" data-save disabled>${ICO_DL}<span>Stáhnout MP3</span></button>
      </div>
    </section>`;

  const el = selector => dialog.querySelector(selector);
  const pitch = el('#exportPitch'), pitchVal = el('[data-pitch-val]'), zero = el('[data-zero]');
  const fullBtn = el('[data-full]'), track = el('.export-track');
  const start = el('[data-start]'), end = el('[data-end]'), status = el('[role=status]');
  const [from, to] = dialog.querySelectorAll('input[type=text]');
  const play = el('[data-play]'), save = el('[data-save]');
  el('.export-hero strong').textContent = song.title;
  el('.export-hero small').textContent = song.artist || 'Neznámý interpret';

  const player = new Audio();
  player.preload = 'metadata';
  player.preservesPitch = player.mozPreservesPitch = player.webkitPreservesPitch = false;
  let duration = 0, frame, timeout, resumeSrc = '', busy = false;

  const stamp = ms => {
    const t = Math.round(ms / 10);
    return Math.floor(t / 6000) + ':' + String(Math.floor(t / 100) % 60).padStart(2, '0') + '.' + String(t % 100).padStart(2, '0');
  };
  function parse(value) {
    const m = /^(?:(\d+):)?(\d+)(?:[.,](\d{1,3}))?$/.exec(value.trim());
    if (!m || (m[1] && +m[2] >= 60)) return NaN;
    return ((+m[1] || 0) * 60 + +m[2]) * 1000 + +(m[3] || '').padEnd(3, '0');
  }
  function stop() {
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    player.pause();
    play.innerHTML = `${ICO_PLAY}<span>Náhled</span>`;
    track.querySelector('i').hidden = true;
  }
  function update() {
    const pv = +pitch.value;
    player.playbackRate = 2 ** (pv / 12);
    pitchVal.textContent = (pv > 0 ? '+' : '') + pv + ' st';
    zero.disabled = pv === 0;
    if (!duration) return;
    const isTrimmed = +start.value > 0 || +end.value < duration;
    fullBtn.disabled = !isTrimmed;
    from.value = stamp(+start.value);
    to.value = stamp(+end.value);
    track.style.setProperty('--from', (100 * start.value) / duration + '%');
    track.style.setProperty('--to', (100 * end.value) / duration + '%');
    start.style.zIndex = +end.value < duration * 0.05 ? '1' : '2';
    end.style.zIndex = +end.value < duration * 0.05 ? '2' : '1';
    status.textContent =
      'Výsledná délka ' + stamp((end.value - start.value) / player.playbackRate) +
      ' · ' + player.playbackRate.toFixed(2) + '×' +
      (isTrimmed ? ' · výřez bez textu' : '');
    play.disabled = save.disabled = busy;
    if (!player.paused) watch();
  }
  function watch() {
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    if (player.paused) return;
    const remaining = (+end.value - player.currentTime * 1000) / player.playbackRate;
    if (remaining <= 0) { stop(); return; }
    timeout = setTimeout(stop, remaining);
    const marker = track.querySelector('i');
    marker.hidden = false;
    marker.style.left = (100000 * player.currentTime) / duration + '%';
    frame = requestAnimationFrame(watch);
  }
  function trim(handle, value) {
    if (!duration) return;
    stop();
    const gap = Math.min(duration, 100);
    if (handle === start) start.value = Math.max(0, Math.min(+end.value - gap, value));
    else end.value = Math.min(duration, Math.max(+start.value + gap, value));
    update();
  }
  for (const [handle, field] of [[start, from], [end, to]]) {
    handle.oninput = () => trim(handle, +handle.value);
    field.onchange = () => {
      const v = parse(field.value);
      if (!Number.isFinite(v)) { update(); status.textContent = 'Zadej čas jako 1:25.50 nebo v sekundách.'; return; }
      trim(handle, v);
    };
    field.onkeydown = e => { if (e.key === 'Enter') field.blur(); };
  }
  pitch.value = state.pitchSemitones || 0;
  pitch.oninput = update;
  zero.onclick = () => { pitch.value = 0; update(); };
  fullBtn.onclick = () => { stop(); start.value = 0; end.value = duration; update(); };
  player.onloadedmetadata = () => {
    if (!Number.isFinite(player.duration) || player.duration <= 0) { player.onerror(); return; }
    duration = Math.max(1, Math.round(player.duration * 1000));
    start.max = end.max = duration;
    start.value = 0;
    end.value = duration;
    update();
  };
  player.onerror = () => { stop(); status.textContent = 'Náhled není dostupný.'; save.disabled = false; };
  player.onended = stop;
  player.onplaying = watch;
  play.onclick = async () => {
    if (!player.paused) { stop(); return; }
    if (!audioEl.paused) { resumeSrc = audioEl.currentSrc; audioEl.pause(); }
    player.volume = audioEl.volume;
    player.currentTime = start.value / 1000;
    play.innerHTML = `${ICO_STOP}<span>Zastavit</span>`;
    try { await player.play(); } catch { stop(); status.textContent = 'Náhled nelze přehrát.'; }
  };
  save.onclick = async () => {
    if (busy) return;
    stop();
    busy = true;
    save.disabled = play.disabled = true;
    const params = new URLSearchParams({ pitch: pitch.value });
    if (duration && +start.value) params.set('from', start.value);
    if (duration && +end.value < duration) params.set('to', end.value);
    status.textContent = 'Připravuji soubor…';
    try {
      const response = await fetch('/api/songs/' + encodeURIComponent(id) + '/download?' + params);
      if (!response.ok) throw Error();
      const filename = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get('Content-Disposition') || '');
      const link = document.createElement('a');
      link.download = filename ? decodeURIComponent(filename[1]) : song.title + '.mp3';
      link.href = URL.createObjectURL(await response.blob());
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      dialog.close();
    } catch {
      busy = false;
      update();
      save.disabled = false;
      status.textContent = 'Export se nezdařil. Zkontroluj FFmpeg a zvolený čas.';
    }
  };
  el('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', e => {
    if (busy || e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => {
    stop();
    player.onerror = null;
    player.removeAttribute('src');
    player.load();
    dialog.remove();
    if (resumeSrc && audioEl.currentSrc === resumeSrc && audioEl.paused) audioEl.play().catch(() => {});
  };
  document.body.append(dialog);
  dialog.showModal();
  update();
  player.src = song.audioFile;
}
