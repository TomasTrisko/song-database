function renderPlayer() {
  const song = getSong(state.playingId), hasAudio = Boolean(song?.audioFile);
  $("playPauseBtn").disabled = $("seekBar").disabled = $("abLoopBtn").disabled = !hasAudio;
  const qLen = getPlaylistSongs(state.playQueuePlaylistId).filter((s) => s.audioFile).length;
  $("prevBtn").disabled = $("nextBtn").disabled = qLen < 2;
  $("shuffleBtn").classList.toggle("active", state.shuffle);
  $("repeatBtn").classList.toggle("active", state.repeatMode !== "off");
  $("repeatBtn").classList.toggle("repeat-one", state.repeatMode === "one");
  $("repeatBtn").title = { off: "Opakování (Vypnuto)", all: "Opakování (Vše)", one: "Opakování (1 písnička)" }[state.repeatMode];
  renderAbLoop();
  syncInstrumentalButtons();

  const cov = $("playerCover"), playing = hasAudio && !audioEl.paused;
  if (!song) {
    cov.dataset.coverKey = ""; cov.innerHTML = renderCoverHtml(null, 22);
    $("playerTitle").textContent = "Nic nehraje"; $("playerArtist").textContent = "Vyberte písničku";
  } else {
    const key = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
    if (cov.dataset.coverKey !== key) { cov.dataset.coverKey = key; cov.innerHTML = renderCoverHtml(song, 22); }
    $("playerTitle").textContent = getDisplaySongTitle(song); $("playerArtist").textContent = song.artist || "Neznámý interpret";
  }
  $("playIcon").style.display = $("fsPlayIcon").style.display = playing ? "none" : "";
  $("pauseIcon").style.display = $("fsPauseIcon").style.display = playing ? "" : "none";
  if (state.fsLyricsOpen) renderFsLyrics();
}

// ===================== LYRICS, SYNC & TRANSLATION =====================
