// Group the entire artist credit. Splitting on commas or & breaks band names.
function artistKey(song) {
  return (song.artist || '').trim().normalize('NFC').toLowerCase();
}

function libraryArtists() {
  const groups = new Map();
  for (const song of state.songs) {
    const name = (song.artist || '').trim().normalize('NFC');
    const key = artistKey(song);
    if (!groups.has(key)) groups.set(key, { name, songs: [], plays: 0 });
    const group = groups.get(key);
    group.songs.push(song);
    group.plays += getSongStat(song.id).playCount;
  }
  return [...groups.values()]
    .map((g) => {
      const song = PulseHome.bestArtistSong(g.songs) || g.songs[0];
      const playable = g.songs.find((s) => s.audioFile) || null;
      return { name: g.name, songs: g.songs, song, playable, count: g.songs.length, plays: g.plays };
    })
    .sort((a, b) => {
      if (!a.name || !b.name) return Number(!a.name) - Number(!b.name);
      return a.name.localeCompare(b.name, 'cs', { numeric: true, sensitivity: 'base' });
    });
}

function renderArtistDirectory() {
  const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const search = normalize(state.search.trim());
  const artists = libraryArtists().filter((a) => normalize(a.name || 'Neznámý interpret').includes(search));
  $('libraryTitle').textContent = 'Interpreti (' + artists.length + ')';
  $('playPlaylistBtn').style.display = 'none';
  const container = $('songsContainer');
  container.innerHTML = artists.length
    ? '<div class="songs-grid artist-directory">' +
      artists.map((a) => {
        const name = a.name || 'Neznámý interpret';
        const count = a.count + (a.count === 1 ? ' skladba' : a.count < 5 ? ' skladby' : ' skladeb');
        const avatar = PulseHome.artistAvatarHtml(name, a.songs, 32);
        const playBtn = a.playable
          ? `<button type="button" class="artist-play-btn" data-artist-play="${escapeHtml(a.playable.id)}" title="Přehrát — ${escapeHtml(name)}">${ICON.play(16)}</button>`
          : '';
        return `<div class="artist-tile" role="button" tabindex="0" data-artist-song="${escapeHtml(a.song.id)}" title="${escapeHtml(name)}">
          <div class="artist-portrait-wrap">
            <span class="artist-portrait">${avatar}</span>
            ${playBtn}
          </div>
          <span class="card-title">${escapeHtml(name)}</span>
          <span class="card-artist">${count} · ${a.plays}× hráno</span>
        </div>`;
      }).join('') +
      '</div>'
    : '<div class="empty-state">Žádný interpret neodpovídá hledání.</div>';
}

function setArtistView(active) {
  const input = $('searchInput');
  if (state.artistView !== active) {
    if (active) state.songQuery = state.search;
    state.search = active ? '' : state.songQuery || '';
    input.value = state.search;
    $('clearSearchBtn').style.display = state.search ? 'inline-flex' : 'none';
    state.artistView = active;
  }
  input.placeholder = active ? 'Hledat interpreta… (Ctrl+K)' : input.defaultPlaceholder;
  $('libraryFilterBar').style.display = active ? 'none' : '';
  if (!active) {
    requestAnimationFrame(() => window.SlidingPill?.update($('libraryFilterChips'), true));
  }
}

$('searchInput').defaultPlaceholder = $('searchInput').placeholder;
$('artistsNav').addEventListener('click', () => {
  state.activePlaylistId = null;
  setArtistView(true);
  renderSidebar();
  renderLibrary();
  saveUiSession();
});
$('songsContainer').addEventListener('click', (e) => {
  const playBtn = e.target.closest('[data-artist-play]');
  if (playBtn) {
    e.stopPropagation();
    const song = getSong(playBtn.dataset.artistPlay);
    if (song) togglePlaySong(song.id, null);
    return;
  }
  const tile = e.target.closest('[data-artist-song]');
  if (!tile) return;
  const song = getSong(tile.dataset.artistSong);
  if (song) Discovery.artist(song);
});
$('songsContainer').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const tile = e.target.closest?.('.artist-tile[data-artist-song]');
  if (!tile || e.target !== tile) return;
  e.preventDefault();
  const song = getSong(tile.dataset.artistSong);
  if (song) Discovery.artist(song);
});
