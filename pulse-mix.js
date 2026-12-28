// Keep only the tail of the decoded song. A second source plays it while the main player advances.
const PulseMix = (() => {
  let seconds = Number(localStorage.getItem('pulse.mix.seconds')) || 0;
  let analysis, request, tail, transition, frame;
  const intros = new Map();

  function bounds(decoded) {
    const rate = decoded.sampleRate, limit = Math.min(Math.floor(decoded.length / 4), rate * 10);
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
    const loud = (i) => channels.some((samples) => Math.abs(samples[i]) > 0.003);
    let first = 0, last = 0;
    while (first < limit && !loud(first)) first++;
    while (last < limit && !loud(decoded.length - 1 - last)) last++;
    const trim = (n) => (n < rate * 0.25 || n >= limit ? 0 : n / rate - 0.08);
    return { start: trim(first), end: decoded.duration - trim(last) };
  }

  async function decode(url, signal) {
    const r = await fetch(url, { signal });
    if (!r.ok || Number(r.headers.get('Content-Length')) > 32000000) { await r.body?.cancel(); return; }
    const bytes = await r.arrayBuffer();
    if (bytes.byteLength > 32000000 || signal.aborted) return;
    const context = new OfflineAudioContext(2, 1, 32000);
    return context.decodeAudioData(bytes);
  }

  function next() {
    return state.upNextQueue.map((id) => state.songs.find((s) => s.id === id)).find((s) => s?.audioFile) || getUpcomingQueueSongs(1)[0];
  }

  async function scan() {
    request?.abort();
    analysis = null;
    if (!seconds || !audioEl.currentSrc || audioEl.duration > 600 || audioEl.duration < 12 || audioEl.paused) return;
    const signal = (request = new AbortController()).signal;
    const url = audioEl.currentSrc;
    try {
      const data = await decode(url, signal);
      if (!data || signal.aborted) return;
      const { start, end } = bounds(data);
      intros.set(url, start);
      const offset = Math.max(0, end - 8);
      const audio = new AudioBuffer({
        length: Math.ceil((end - offset) * data.sampleRate),
        numberOfChannels: data.numberOfChannels,
        sampleRate: data.sampleRate,
      });
      for (let i = 0; i < data.numberOfChannels; i++) {
        audio.copyToChannel(data.getChannelData(i).subarray(Math.floor(offset * data.sampleRate)), i);
      }
      analysis = { url, end, audio, offset };
    } catch { /* Standard track change remains available. */ }
  }

  async function prepareNext(song) {
    const url = new URL(getAudioUrlForSong(song, state.instrumentalMode), location.href).href;
    if (intros.has(url)) return;
    intros.set(url, 0);
    const signal = request.signal;
    try {
      const data = await decode(url, signal);
      if (data && !signal.aborted) intros.set(url, bounds(data).start);
      else intros.delete(url);
    } catch {
      intros.delete(url);
    }
  }

  function cancel() {
    if (tail) { tail.stop(); tail = null; }
    cancelAnimationFrame(frame);
    if (transition) { audioEl.volume = transition.volume; transition = null; }
  }

  function tick() {
    if (
      document.hidden || !seconds || !analysis || analysis.url !== audioEl.currentSrc ||
      audioEl.paused || audioEl.seeking || state.syncMode || state.loopA != null ||
      state.repeatMode === 'one' || audioEl.playbackRate !== 1 || transition
    ) return;
    const left = analysis.end - audioEl.currentTime;
    if (left > 22) return;
    const song = next();
    if (!song || song.id === state.playingId) return;
    if (left > seconds) { prepareNext(song); return; }
    if (left < 0.15 || !audioCtx || audioCtx.state !== 'running') return;
    const source = audioCtx.createBufferSource(), gain = audioCtx.createGain();
    source.buffer = analysis.audio;
    source.connect(gain).connect(audioCtx.destination);
    const volume = audioEl.volume;
    gain.gain.value = audioEl.muted ? 0 : volume;
    gain.gain.setValueAtTime(gain.gain.value, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + left);
    source.start(0, Math.max(0, audioEl.currentTime - analysis.offset), left);
    tail = source;
    analysis = null;
    transition = { volume, id: song.id };
    audioEl.volume = 0;
    try { playAdjacent(1, true); } catch { cancel(); return; }
    if (state.playingId !== song.id) { cancel(); return; }
    const start = performance.now();
    function fade() {
      if (!transition) return;
      if (Math.abs(audioEl.volume - (transition.last ?? 0)) > 0.005) { transition.volume = audioEl.volume; cancel(); return; }
      if (state.playingId !== transition.id || audioEl.muted) { cancel(); return; }
      const t = Math.min(1, (performance.now() - start) / (left * 1000));
      transition.last = t * volume;
      audioEl.volume = transition.last;
      if (t < 1) frame = requestAnimationFrame(fade); else cancel();
    }
    frame = requestAnimationFrame(fade);
  }

  audioEl.addEventListener('loadedmetadata', () => {
    const start = intros.get(audioEl.currentSrc);
    if (seconds && transition && start) audioEl.currentTime = start;
  });
  audioEl.addEventListener('playing', () => { if (!analysis || analysis.url !== audioEl.currentSrc) scan(); });
  audioEl.addEventListener('timeupdate', tick);
  audioEl.addEventListener('pause', () => { if (audioEl.paused) cancel(); });
  audioEl.addEventListener('error', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

  function settings() {
    const { panel, node } = PulseHome;
    const root = panel('Přechody skladeb');
    const card = node(root, 'div', '', 'pulse-card');
    node(card, 'p', 'Při automatickém přechodu Pulse vyhledá ticho na konci a začátku nahrávky a plynule ji prolne. Původní soubory zůstávají beze změny.', 'pulse-muted-note');

    const seg = node(card, 'div', '', 'pulse-seg');
    for (const n of [0, 2, 4, 6]) {
      const b = node(seg, 'button', n ? n + ' s' : 'Vypnuto');
      b.type = 'button';
      b.classList.toggle('active', n === seconds);
      b.onclick = () => {
        cancel();
        seconds = n;
        localStorage.setItem('pulse.mix.seconds', n);
        if (n) ensureAudioGraph(true);
        scan();
        for (const el of seg.querySelectorAll('button')) el.classList.toggle('active', el === b);
        statusPill.textContent = n ? 'Aktivní · ' + n + ' s' : 'Vypnuto';
        statusPill.className = 'pulse-stat-pill ' + (n ? 'ok' : '');
      };
    }
    window.SlidingPill?.register(seg, { itemSelector: 'button' });

    const row = node(card, 'div', '', 'pulse-actions-bar');
    const statusPill = node(row, 'span', seconds ? 'Aktivní · ' + seconds + ' s' : 'Vypnuto', 'pulse-stat-pill ' + (seconds ? 'ok' : ''));
    node(root, 'p', 'Funguje při běžné rychlosti přehrávání v popředí pro skladby od 12 s do 10 min (max. 32 MB). U nepodporovaných formátů pokračuje standardní přechod.', 'pulse-muted-note');
  }

  window.pulseMixEnabled = () => seconds > 0;
  return { settings, bounds };
})();
