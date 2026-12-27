// ===================== PULSE FUN STUDIO (DESKTOP): TOURNAMENT, QUIZ, LYRIC CARDS =====================
(() => {
  const previewAudio = new Audio();
  previewAudio.preload = "auto";
  let previewStopTimer = null;
  let previewPlayingId = null;

  function stopPreview() {
    clearTimeout(previewStopTimer);
    previewStopTimer = null;
    previewPlayingId = null;
    try { previewAudio.pause(); previewAudio.removeAttribute("src"); previewAudio.load(); } catch {}
    document.querySelectorAll("[data-preview-btn]").forEach((b) => {
      b.textContent = b.dataset.previewLabel || "Ukázka";
      b.classList.remove("btn-primary");
      b.classList.add("btn-secondary");
    });
  }

  function playSongPreview(song, startFrac = 0.25, durationSec = 14, btnEl = null) {
    if (!song?.audioFile) { showToast("Tato skladba nemá audio soubor.", true); return; }
    if (previewPlayingId === song.id && !previewAudio.paused) {
      stopPreview();
      return;
    }
    stopPreview();
    try { if (!audioEl.paused) audioEl.pause(); } catch {}
    previewPlayingId = song.id;
    previewAudio.volume = Math.max(0.25, audioEl.volume || 0.5);
    previewAudio.src = song.audioFile;
    if (btnEl) {
      btnEl.textContent = "Stop";
      btnEl.classList.remove("btn-secondary");
      btnEl.classList.add("btn-primary");
    }
    const startPlay = () => {
      const dur = isFinite(previewAudio.duration) && previewAudio.duration > 10 ? previewAudio.duration : 0;
      if (dur > 0) {
        const maxStart = Math.max(0, dur - durationSec - 2);
        previewAudio.currentTime = Math.min(maxStart, dur * startFrac);
      }
      previewAudio.play().catch(() => {});
      clearTimeout(previewStopTimer);
      previewStopTimer = setTimeout(() => stopPreview(), durationSec * 1000);
    };
    previewAudio.addEventListener("loadedmetadata", startPlay, { once: true });
    previewAudio.load();
  }

  function shuffleCopy(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getSourcePool(sourceId) {
    if (!sourceId || sourceId === "__all__") return [...state.songs];
    return typeof getPlaylistSongs === "function" ? [...getPlaylistSongs(sourceId)] : [...state.songs];
  }

  function coverHtmlSmall(song, size = 24) {
    const ver = typeof getCoverVersion === "function" ? getCoverVersion(song) : String(song?._ts || song?.coverUpdatedAt || song?.metaUpdatedAt || "");
    if (song?.coverFile) return `<img class="cover-img" src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(ver)}" alt="" />`;
    return `<div class="cover-placeholder" style="background:${song ? gradientFor(song.id) : "#1b1f2e"}">${ICON.music(size)}</div>`;
  }

  // ===================== INJECT MODALS =====================
  const modalsHost = document.createElement("div");
  modalsHost.innerHTML = `
    <!-- SONG TOURNAMENT MODAL -->
    <div class="modal-overlay" id="tournamentModal" style="z-index:135;">
      <div class="modal fun-modal-wide">
        <div class="modal-header">
          <div class="row-gap-md">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent-text)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55-.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
            <h2>Turnaj písniček</h2>
          </div>
          <button type="button" class="icon-btn" id="closeTournamentBtn" title="Zavřít (Esc)">${ICON.close(18)}</button>
        </div>
        <div class="modal-body" id="tournamentBody"></div>
        <div class="modal-footer row-between" id="tournamentFooter"></div>
      </div>
    </div>

    <!-- MUSIC QUIZ MODAL -->
    <div class="modal-overlay" id="quizModal" style="z-index:135;">
      <div class="modal fun-modal-wide">
        <div class="modal-header">
          <div class="row-gap-md">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent-text)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <h2>Hudební kvíz</h2>
          </div>
          <button type="button" class="icon-btn" id="closeQuizBtn" title="Zavřít (Esc)">${ICON.close(18)}</button>
        </div>
        <div class="modal-body" id="quizBody"></div>
        <div class="modal-footer row-between" id="quizFooter"></div>
      </div>
    </div>

    <!-- LYRIC QUOTE CARD MODAL -->
    <div class="modal-overlay" id="lyricCardModal" style="z-index:138;">
      <div class="modal fun-modal-card">
        <div class="modal-header">
          <div class="row-gap-md">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent-text)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 9h6"/><path d="M7 13h10"/><path d="M7 17h4"/></svg>
            <h2>Karta s citátem z lyrics</h2>
          </div>
          <button type="button" class="icon-btn" id="closeLyricCardBtn" title="Zavřít (Esc)">${ICON.close(18)}</button>
        </div>
        <div class="modal-body" id="lyricCardBody"></div>
        <div class="modal-footer row-between" id="lyricCardFooter"></div>
      </div>
    </div>

    <!-- BPM TESTER MODAL -->
    <div class="modal-overlay" id="bpmTesterModal" style="z-index:142;">
      <div class="modal bpm-tester-modal">
        <div class="modal-header">
          <div class="row-gap-md">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent-text)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>
            <h2>BPM Tester &amp; Korekce</h2>
          </div>
          <button type="button" class="icon-btn" id="closeBpmTesterBtn" title="Zavřít (Esc)">${ICON.close(18)}</button>
        </div>
        <div class="modal-body" id="bpmTesterBody"></div>
        <div class="modal-footer row-between" id="bpmTesterFooter"></div>
      </div>
    </div>
  `;
  document.body.appendChild(modalsHost);

  // ===================== 1. SONG TOURNAMENT =====================
  const tourn = {
    phase: "setup", // setup | play | results
    sourceId: "__all__",
    scope: "all", // all | sample | custom
    sampleSize: 16,
    onlyAudio: false,
    customSelected: new Set(),
    pickerSearch: "",
    roundNum: 1,
    currentRound: [],
    nextRound: [],
    matchIdx: 0,
    eliminated: [],
    history: [],
    champion: null,
  };

  function getFilteredSetupPool() {
    let pool = getSourcePool(tourn.sourceId);
    if (tourn.onlyAudio) pool = pool.filter((s) => Boolean(s.audioFile));
    return pool;
  }

  function openTournament() {
    stopPreview();
    if (tourn.phase === "setup") {
      const pool = getFilteredSetupPool();
      if (tourn.customSelected.size === 0) pool.slice(0, Math.min(16, pool.length)).forEach((s) => tourn.customSelected.add(s.id));
    }
    $("tournamentModal").classList.add("open");
    renderTournament();
  }

  function syncFunSlidingPills(root, keyPrefix, tabsKey = "") {
    if (!root || !window.SlidingPill) return;
    const ltabs = root.querySelector(".lcard-tabs");
    if (ltabs) window.SlidingPill.register(ltabs, { itemSelector: ".lcard-tab-btn", persistKey: tabsKey || `${keyPrefix}-tabs` });
    root.querySelectorAll(".fun-pill-group").forEach((grp, idx) => {
      window.SlidingPill.register(grp, { itemSelector: ".fun-pill", persistKey: `${keyPrefix}-grp-${idx}` });
    });
  }

  function closeTournament() {
    stopPreview();
    window.SlidingPill?.clearSavedKey("tourn-");
    $("tournamentModal").classList.remove("open");
  }

  function getRoundLabel(count) {
    if (count <= 2) return "FINÁLE";
    if (count <= 4) return "Semifinále";
    if (count <= 8) return "Čtvrtfinále";
    if (count <= 16) return "Osmifinále";
    return `Kolo ${tourn.roundNum} (${count} skladeb)`;
  }

  function startTournament() {
    stopPreview();
    const pool = getFilteredSetupPool();
    let entrants = [];
    if (tourn.scope === "all") {
      entrants = shuffleCopy(pool);
    } else if (tourn.scope === "sample") {
      entrants = shuffleCopy(pool).slice(0, Math.min(tourn.sampleSize, pool.length));
    } else {
      entrants = shuffleCopy(pool.filter((s) => tourn.customSelected.has(s.id)));
    }
    if (entrants.length < 2) {
      showToast("Vyber alespoň 2 písničky pro spuštění turnaje.", true);
      return;
    }
    tourn.phase = "play";
    tourn.roundNum = 1;
    tourn.currentRound = entrants;
    tourn.nextRound = [];
    tourn.matchIdx = 0;
    tourn.eliminated = [];
    tourn.history = [];
    tourn.champion = null;
    advanceByeIfNeeded();
    renderTournament();
  }

  function advanceByeIfNeeded() {
    while (tourn.phase === "play") {
      const totalPairs = Math.floor(tourn.currentRound.length / 2);
      if (tourn.matchIdx >= totalPairs) {
        if (tourn.currentRound.length % 2 === 1) {
          tourn.nextRound.push(tourn.currentRound[tourn.currentRound.length - 1]);
        }
        if (tourn.nextRound.length <= 1) {
          tourn.champion = tourn.nextRound[0] || tourn.currentRound[0] || null;
          tourn.phase = "results";
          return;
        }
        tourn.currentRound = shuffleCopy(tourn.nextRound);
        tourn.nextRound = [];
        tourn.matchIdx = 0;
        tourn.roundNum++;
      } else {
        return;
      }
    }
  }

  function pickTournamentWinner(side) {
    if (tourn.phase !== "play") return;
    stopPreview();
    const a = tourn.currentRound[tourn.matchIdx * 2];
    const b = tourn.currentRound[tourn.matchIdx * 2 + 1];
    if (!a || !b) return;
    const winner = side === 0 ? a : b;
    const loser = side === 0 ? b : a;
    tourn.history.push({
      roundNum: tourn.roundNum,
      currentRound: [...tourn.currentRound],
      nextRound: [...tourn.nextRound],
      matchIdx: tourn.matchIdx,
      eliminatedLen: tourn.eliminated.length,
    });
    tourn.nextRound.push(winner);
    tourn.eliminated.unshift({ song: loser, roundLabel: getRoundLabel(tourn.currentRound.length) });
    tourn.matchIdx++;
    advanceByeIfNeeded();
    renderTournament();
  }

  function undoTournamentPick() {
    if (!tourn.history.length) return;
    stopPreview();
    const prev = tourn.history.pop();
    tourn.phase = "play";
    tourn.roundNum = prev.roundNum;
    tourn.currentRound = prev.currentRound;
    tourn.nextRound = prev.nextRound;
    tourn.matchIdx = prev.matchIdx;
    tourn.eliminated = tourn.eliminated.slice(tourn.eliminated.length - prev.eliminatedLen);
    tourn.champion = null;
    renderTournament();
  }

  async function saveTournamentPlaylist() {
    const ranked = [tourn.champion, ...tourn.eliminated.map((e) => e.song)].filter(Boolean);
    if (!ranked.length) return;
    const topIds = ranked.slice(0, 32).map((s) => s.id);
    const today = new Date().toLocaleDateString("cs-CZ");
    const name = `Turnaj TOP (${today})`;
    try {
      const r = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, songIds: topIds, smart: false }),
      });
      if (!r.ok) throw new Error();
      const created = await r.json();
      state.playlists.unshift(created);
      if (typeof renderPlaylists === "function") renderPlaylists();
      showToast(`Playlist „${name}“ uložen (${topIds.length} skladeb)`);
    } catch {
      showToast("Nepodařilo se uložit playlist.", true);
    }
  }

  function renderTournament() {
    const body = $("tournamentBody");
    const foot = $("tournamentFooter");
    if (!body || !foot) return;

    if (tourn.phase === "setup") {
      const pool = getFilteredSetupPool();
      const validCustomCount = pool.filter((s) => tourn.customSelected.has(s.id)).length;
      const startCount = tourn.scope === "all" ? pool.length : tourn.scope === "sample" ? Math.min(tourn.sampleSize, pool.length) : validCustomCount;
      const plButtons = [
        `<button type="button" class="fun-pill ${tourn.sourceId === "__all__" ? "active" : ""}" data-t-src="__all__">Celá knihovna (${state.songs.length})</button>`,
        ...state.playlists.map((p) => {
          const cnt = getPlaylistSongs(p.id).length;
          return `<button type="button" class="fun-pill ${tourn.sourceId === p.id ? "active" : ""}" data-t-src="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${cnt})</button>`;
        }),
      ].join("");

      let pickerHtml = "";
      if (tourn.scope === "custom") {
        const q = tourn.pickerSearch.trim().toLowerCase();
        const shown = q ? pool.filter((s) => `${s.title || ""} ${s.artist || ""}`.toLowerCase().includes(q)) : pool;
        pickerHtml = `
          <div class="fun-picker-box">
            <div class="fun-picker-head">
              <input type="text" class="fun-picker-search" id="tournPickerSearch" placeholder="Filtrovat písničky..." value="${escapeHtml(tourn.pickerSearch)}" />
              <button type="button" class="btn btn-secondary btn-xs" id="tournSelectAllBtn">Vybrat vše (${pool.length})</button>
              <button type="button" class="btn btn-secondary btn-xs" id="tournSelectNoneBtn">Zrušit vše</button>
              <span class="setting-desc" style="margin-left:auto;">Vybráno: <strong>${validCustomCount}</strong></span>
            </div>
            <div class="fun-picker-list" id="tournPickerList">
              ${shown.map((s) => {
                const sel = tourn.customSelected.has(s.id);
                return `<button type="button" class="fun-pick-item ${sel ? "selected" : ""}" data-t-pick="${escapeHtml(s.id)}">
                  <span class="fun-pick-check">${sel ? "✓" : ""}</span>
                  <div class="fun-pick-thumb">${coverHtmlSmall(s, 14)}</div>
                  <div class="fun-pick-meta">
                    <div class="fun-pick-title">${escapeHtml(s.title)}</div>
                    <div class="fun-pick-sub">${escapeHtml(s.artist || "Neznámý interpret")}${s.bpm ? ` • ${s.bpm} BPM` : ""}</div>
                  </div>
                </button>`;
              }).join("") || `<div class="setting-desc" style="padding:12px;">Žádné skladby neodpovídají filtru.</div>`}
            </div>
          </div>`;
      }

      body.innerHTML = `
        <div class="field">
          <div class="fun-section-label">1. Zdroj písniček</div>
          <div class="fun-pill-group">${plButtons}</div>
        </div>
        <div class="field">
          <div class="fun-section-label">2. Kolik písniček půjde do turnaje?</div>
          <div class="fun-pill-group">
            <button type="button" class="fun-pill ${tourn.scope === "all" ? "active" : ""}" data-t-scope="all">Všechny skladby (${pool.length})</button>
            <button type="button" class="fun-pill ${tourn.scope === "sample" ? "active" : ""}" data-t-scope="sample">Náhodná část</button>
            <button type="button" class="fun-pill ${tourn.scope === "custom" ? "active" : ""}" data-t-scope="custom">Vybrat ručně z knihovny</button>
          </div>
        </div>
        ${tourn.scope === "sample" ? `
        <div class="field">
          <div class="fun-section-label">Velikost turnaje</div>
          <div class="fun-pill-group">
            ${[8, 16, 32, 64].map((n) => `<button type="button" class="fun-pill ${tourn.sampleSize === n ? "active" : ""}" data-t-size="${n}">${n} skladeb</button>`).join("")}
          </div>
        </div>` : ""}
        ${pickerHtml}
        <label class="inline-check" style="margin-top:8px;">
          <input type="checkbox" class="custom-check" id="tournOnlyAudioCb" ${tourn.onlyAudio ? "checked" : ""} />
          <span>Jen skladby se staženým audiem (pro ukázky v duelu)</span>
        </label>
      `;
      foot.innerHTML = `
        <span class="setting-desc">Do pavouka nastoupí <strong>${startCount}</strong> skladeb (${Math.max(0, startCount - 1)} duelů do TOP 1).</span>
        <div class="row-gap-sm">
          <button type="button" class="btn btn-secondary" id="tournCancelBtn">Zavřít</button>
          <button type="button" class="btn btn-primary" id="tournStartBtn" ${startCount < 2 ? "disabled" : ""}>Spustit turnaj</button>
        </div>
      `;
      on("tournCancelBtn", "click", closeTournament);
      on("tournStartBtn", "click", startTournament);
      on("tournOnlyAudioCb", "change", (e) => { tourn.onlyAudio = e.target.checked; renderTournament(); });
      on("tournPickerSearch", "input", (e) => {
        tourn.pickerSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderTournament();
        const inp = $("tournPickerSearch");
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
      on("tournSelectAllBtn", "click", () => { pool.forEach((s) => tourn.customSelected.add(s.id)); renderTournament(); });
      on("tournSelectNoneBtn", "click", () => { tourn.customSelected.clear(); renderTournament(); });
      syncFunSlidingPills(body, "tourn-setup");
      return;
    }

    if (tourn.phase === "play") {
      const a = tourn.currentRound[tourn.matchIdx * 2];
      const b = tourn.currentRound[tourn.matchIdx * 2 + 1];
      const totalMatchesInRound = Math.floor(tourn.currentRound.length / 2);
      const totalAllSongs = tourn.currentRound.length + tourn.eliminated.length;
      const doneTotal = tourn.eliminated.length;
      const pct = totalAllSongs > 1 ? Math.round((doneTotal / (totalAllSongs - 1)) * 100) : 0;

      const cardHtml = (s, side) => `
        <div class="tourn-card" data-t-vote="${side}">
          <div class="tourn-card-cover">${coverHtmlSmall(s, 48)}</div>
          <div class="tourn-card-title">${escapeHtml(s.title)}</div>
          <div class="tourn-card-artist">${escapeHtml(s.artist || "Neznámý interpret")}${s.bpm ? ` • ${s.bpm} BPM` : ""}</div>
          <div class="tourn-card-actions">
            ${s.audioFile ? `<button type="button" class="btn btn-secondary btn-xs" data-preview-btn="${escapeHtml(s.id)}" data-preview-label="Ukázka">Ukázka</button>` : ""}
            <button type="button" class="btn btn-primary btn-xs" data-t-vote="${side}">Vybrat (${side === 0 ? "←" : "→"})</button>
          </div>
        </div>`;

      body.innerHTML = `
        <div class="tourn-round-bar">
          <span class="tourn-round-badge">${getRoundLabel(tourn.currentRound.length)}</span>
          <span class="setting-desc">Duel <strong>${tourn.matchIdx + 1} / ${totalMatchesInRound}</strong> • Celkem hotovo <strong>${pct}%</strong></span>
        </div>
        <div class="tourn-progress-track"><div class="tourn-progress-fill" style="width:${pct}%"></div></div>
        <div class="tourn-arena">
          ${cardHtml(a, 0)}
          <div class="tourn-vs">VS</div>
          ${cardHtml(b, 1)}
        </div>
      `;
      foot.innerHTML = `
        <div class="row-gap-sm">
          <button type="button" class="btn btn-secondary" id="tournUndoBtn" ${tourn.history.length ? "" : "disabled"}>Zpět</button>
          <button type="button" class="btn btn-secondary" id="tournRestartSetupBtn">Změnit výběr</button>
        </div>
        <span class="setting-desc">Tip: Můžeš kliknout na kartu nebo použít šipky ← / →</span>
      `;
      on("tournUndoBtn", "click", undoTournamentPick);
      on("tournRestartSetupBtn", "click", () => { stopPreview(); tourn.phase = "setup"; renderTournament(); });
      return;
    }

    // RESULTS (TOP 1 + STANDINGS)
    const champ = tourn.champion;
    const standings = [champ, ...tourn.eliminated.map((e) => e.song)].filter(Boolean);
    body.innerHTML = `
      ${champ ? `
      <div class="tourn-champion-box">
        <div class="tourn-champ-label">TOP 1 — ABSOLUTNÍ ŠAMPION</div>
        <div class="tourn-card-cover" style="width:150px;height:150px;">${coverHtmlSmall(champ, 44)}</div>
        <div class="tourn-card-title" style="font-size:1.25rem;">${escapeHtml(champ.title)}</div>
        <div class="tourn-card-artist">${escapeHtml(champ.artist || "Neznámý interpret")}${champ.bpm ? ` • ${champ.bpm} BPM` : ""}</div>
        <div class="row-gap-sm" style="margin-top:6px;">
          ${champ.audioFile ? `<button type="button" class="btn btn-primary btn-compact" id="tournPlayChampBtn">Přehrát šampiona</button>` : ""}
          <button type="button" class="btn btn-secondary btn-compact" id="tournSavePlBtn">Uložit TOP jako playlist</button>
        </div>
      </div>` : ""}
      <div class="fun-section-label">Konečné pořadí (${standings.length} skladeb)</div>
      <div class="tourn-standings">
        ${standings.slice(0, 32).map((s, idx) => `
          <div class="tourn-rank-row">
            <span class="tourn-rank-num">#${idx + 1}</span>
            <div class="fun-pick-thumb">${coverHtmlSmall(s, 14)}</div>
            <div class="fun-pick-meta">
              <div class="fun-pick-title">${escapeHtml(s.title)}</div>
              <div class="fun-pick-sub">${escapeHtml(s.artist || "Neznámý interpret")}</div>
            </div>
            ${idx > 0 && tourn.eliminated[idx - 1] ? `<span class="badge">${escapeHtml(tourn.eliminated[idx - 1].roundLabel)}</span>` : `<span class="badge lyrics">Vítěz</span>`}
          </div>`).join("")}
      </div>
    `;
    foot.innerHTML = `
      <button type="button" class="btn btn-secondary" id="tournNewBtn">Nový turnaj</button>
      <button type="button" class="btn btn-primary" id="tournDoneBtn">Hotovo</button>
    `;
    on("tournPlayChampBtn", "click", () => { if (champ) { closeTournament(); togglePlaySong(champ.id); } });
    on("tournSavePlBtn", "click", saveTournamentPlaylist);
    on("tournNewBtn", "click", () => { tourn.phase = "setup"; renderTournament(); });
    on("tournDoneBtn", "click", closeTournament);
  }

  on("tournamentBody", "click", (e) => {
    const prev = e.target.closest("[data-preview-btn]");
    if (prev) {
      e.stopPropagation();
      playSongPreview(getSong(prev.dataset.previewBtn), 0.25, 14, prev);
      return;
    }
    const vote = e.target.closest("[data-t-vote]");
    if (vote && tourn.phase === "play") {
      pickTournamentWinner(Number(vote.dataset.tVote));
      return;
    }
    const src = e.target.closest("[data-t-src]");
    if (src) { tourn.sourceId = src.dataset.tSrc; renderTournament(); return; }
    const sc = e.target.closest("[data-t-scope]");
    if (sc) { tourn.scope = sc.dataset.tScope; renderTournament(); return; }
    const sz = e.target.closest("[data-t-size]");
    if (sz) { tourn.sampleSize = Number(sz.dataset.tSize); renderTournament(); return; }
    const pk = e.target.closest("[data-t-pick]");
    if (pk) {
      const id = pk.dataset.tPick;
      if (tourn.customSelected.has(id)) tourn.customSelected.delete(id);
      else tourn.customSelected.add(id);
      renderTournament();
    }
  });

  // ===================== 2. MUSIC QUIZ =====================
  const quiz = {
    phase: "setup", // setup | play | results
    sourceId: "__all__",
    mode: "mix", // mix | audio | cover | lyrics
    rounds: 10, // 5 | 10 | 20 | 0 (endless)
    pool: [],
    qIdx: 0,
    score: 0,
    streak: 0,
    bestRunStreak: 0,
    correctCount: 0,
    lives: 3,
    answered: false,
    pickedId: null,
    currentQ: null,
    qStartTs: 0,
  };

  function loadQuizRecords() {
    try { return JSON.parse(localStorage.getItem("pulse_quiz_records") || '{"bestScore":0,"bestStreak":0}'); }
    catch { return { bestScore: 0, bestStreak: 0 }; }
  }
  function saveQuizRecords(score, streak) {
    const rec = loadQuizRecords();
    if (score > (rec.bestScore || 0)) rec.bestScore = score;
    if (streak > (rec.bestStreak || 0)) rec.bestStreak = streak;
    try { localStorage.setItem("pulse_quiz_records", JSON.stringify(rec)); } catch {}
    return rec;
  }

  function extractLyricClue(song) {
    if (!song?.lyrics?.trim()) return null;
    const lines = parseLyrics(song.lyrics).lines.filter((l) => !l.isEmpty && l.text.trim().length >= 8 && !/^\[.*\]$/.test(l.text.trim()));
    if (!lines.length) return null;
    const start = Math.floor(Math.random() * Math.max(1, lines.length - 1));
    return lines.slice(start, start + 2).map((l) => l.text.trim()).join("\n");
  }

  function openQuiz() {
    stopPreview();
    $("quizModal").classList.add("open");
    renderQuiz();
  }

  function closeQuiz() {
    stopPreview();
    window.SlidingPill?.clearSavedKey("quiz-");
    $("quizModal").classList.remove("open");
  }

  function startQuiz() {
    stopPreview();
    let pool = getSourcePool(quiz.sourceId);
    if (quiz.mode === "audio") pool = pool.filter((s) => Boolean(s.audioFile));
    else if (quiz.mode === "cover") pool = pool.filter((s) => Boolean(s.coverFile));
    else if (quiz.mode === "lyrics") pool = pool.filter((s) => Boolean(extractLyricClue(s)));
    if (pool.length < 4) {
      showToast("Pro kvíz v tomto režimu potřebuješ alespoň 4 vhodné písničky.", true);
      return;
    }
    quiz.phase = "play";
    quiz.pool = shuffleCopy(pool);
    quiz.qIdx = 0;
    quiz.score = 0;
    quiz.streak = 0;
    quiz.bestRunStreak = 0;
    quiz.correctCount = 0;
    quiz.lives = 3;
    nextQuizQuestion();
  }

  function nextQuizQuestion() {
    stopPreview();
    if (quiz.rounds > 0 && quiz.qIdx >= quiz.rounds) {
      finishQuiz();
      return;
    }
    if (quiz.rounds === 0 && quiz.lives <= 0) {
      finishQuiz();
      return;
    }
    const target = quiz.pool[quiz.qIdx % quiz.pool.length];
    if (quiz.qIdx > 0 && quiz.qIdx % quiz.pool.length === 0) quiz.pool = shuffleCopy(quiz.pool);

    const availableTypes = [];
    if (target.audioFile) availableTypes.push("audio");
    if (target.coverFile) availableTypes.push("cover");
    const lyr = extractLyricClue(target);
    if (lyr) availableTypes.push("lyrics");
    const clueType = quiz.mode === "mix"
      ? (availableTypes[Math.floor(Math.random() * availableTypes.length)] || "cover")
      : (availableTypes.includes(quiz.mode) ? quiz.mode : (availableTypes[0] || "cover"));

    const allSource = getSourcePool(quiz.sourceId);
    const distractors = shuffleCopy(allSource.filter((s) => s.id !== target.id && (s.title || "").toLowerCase() !== (target.title || "").toLowerCase())).slice(0, 3);
    const options = shuffleCopy([target, ...distractors]);

    quiz.answered = false;
    quiz.pickedId = null;
    quiz.qStartTs = performance.now();
    quiz.currentQ = { target, clueType, lyricText: lyr, options, startFrac: 0.18 + Math.random() * 0.45 };
    renderQuiz();
    if (clueType === "audio") {
      playSongPreview(target, quiz.currentQ.startFrac, 6, $("quizReplayAudioBtn"));
    }
  }

  function answerQuiz(songId) {
    if (quiz.answered || !quiz.currentQ) return;
    quiz.answered = true;
    quiz.pickedId = songId;
    const ok = songId === quiz.currentQ.target.id;
    if (ok) {
      const elapsedSec = (performance.now() - quiz.qStartTs) / 1000;
      const speedPts = Math.max(100, Math.round(250 - elapsedSec * 18));
      quiz.streak++;
      if (quiz.streak > quiz.bestRunStreak) quiz.bestRunStreak = quiz.streak;
      const mult = 1 + Math.min(4, Math.floor((quiz.streak - 1) / 2)) * 0.25;
      quiz.score += Math.round(speedPts * mult);
      quiz.correctCount++;
    } else {
      quiz.streak = 0;
      if (quiz.rounds === 0) quiz.lives = Math.max(0, quiz.lives - 1);
    }
    renderQuiz();
  }

  function finishQuiz() {
    stopPreview();
    saveQuizRecords(quiz.score, quiz.bestRunStreak);
    quiz.phase = "results";
    renderQuiz();
  }

  function renderQuiz() {
    const body = $("quizBody");
    const foot = $("quizFooter");
    if (!body || !foot) return;
    const rec = loadQuizRecords();

    if (quiz.phase === "setup") {
      const plButtons = [
        `<button type="button" class="fun-pill ${quiz.sourceId === "__all__" ? "active" : ""}" data-q-src="__all__">Celá knihovna (${state.songs.length})</button>`,
        ...state.playlists.map((p) => `<button type="button" class="fun-pill ${quiz.sourceId === p.id ? "active" : ""}" data-q-src="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${getPlaylistSongs(p.id).length})</button>`),
      ].join("");
      body.innerHTML = `
        <div class="quiz-hud">
          <span class="quiz-stat-pill accent">Nejlepší skóre: ${rec.bestScore || 0} b.</span>
          <span class="quiz-stat-pill">Nejdelší streak: ${rec.bestStreak || 0}×</span>
        </div>
        <div class="field">
          <div class="fun-section-label">1. Zdroj otázek</div>
          <div class="fun-pill-group">${plButtons}</div>
        </div>
        <div class="field">
          <div class="fun-section-label">2. Režim hádání</div>
          <div class="fun-pill-group">
            ${[["mix", "Mix všeho"], ["audio", "Zvuková ukázka (6s)"], ["cover", "Rozmazaný cover"], ["lyrics", "Řádek z lyrics"]].map(([k, lbl]) =>
              `<button type="button" class="fun-pill ${quiz.mode === k ? "active" : ""}" data-q-mode="${k}">${lbl}</button>`
            ).join("")}
          </div>
        </div>
        <div class="field">
          <div class="fun-section-label">3. Délka hry</div>
          <div class="fun-pill-group">
            ${[[5, "5 kol"], [10, "10 kol"], [20, "20 kol"], [0, "Nekonečný (3 životy)"]].map(([n, lbl]) =>
              `<button type="button" class="fun-pill ${quiz.rounds === n ? "active" : ""}" data-q-rounds="${n}">${lbl}</button>`
            ).join("")}
          </div>
        </div>
      `;
      foot.innerHTML = `
        <button type="button" class="btn btn-secondary" id="quizCancelBtn">Zavřít</button>
        <button type="button" class="btn btn-primary" id="quizStartBtn">Spustit kvíz</button>
      `;
      on("quizCancelBtn", "click", closeQuiz);
      on("quizStartBtn", "click", startQuiz);
      syncFunSlidingPills(body, "quiz-setup");
      return;
    }

    if (quiz.phase === "play" && quiz.currentQ) {
      const q = quiz.currentQ;
      const roundLabel = quiz.rounds > 0 ? `Otázka ${quiz.qIdx + 1} / ${quiz.rounds}` : `Otázka #${quiz.qIdx + 1}`;
      let clueHtml = "";
      if (q.clueType === "audio") {
        clueHtml = `
          ${quiz.answered ? `<div class="quiz-blur-cover revealed">${coverHtmlSmall(q.target, 38)}</div>` : `<div style="width:74px;height:74px;border-radius:50%;background:var(--accent-soft);color:var(--accent-text);display:flex;align-items:center;justify-content:center;">${ICON.music(34)}</div>`}
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Poslouchej ukázku a vyber správnou písničku!"}</div>
          <button type="button" class="btn btn-secondary btn-compact" id="quizReplayAudioBtn" data-preview-btn="${escapeHtml(q.target.id)}" data-preview-label="Přehrát ukázku znovu">Přehrát ukázku znovu</button>
        `;
      } else if (q.clueType === "cover") {
        clueHtml = `
          <div class="quiz-blur-cover ${quiz.answered ? "revealed" : ""}">${coverHtmlSmall(q.target, 40)}</div>
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Poznáš písničku podle rozmazaného obalu?"}</div>
        `;
      } else {
        clueHtml = `
          <div class="quiz-lyric-clue">„${escapeHtml(q.lyricText || "").replace(/\n/g, "<br/>")}“</div>
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Ze které písničky je tento úryvek lyrics?"}</div>
        `;
      }

      body.innerHTML = `
        <div class="quiz-hud">
          <span class="quiz-stat-pill">${roundLabel}</span>
          <span class="quiz-stat-pill accent">Skóre: ${quiz.score} b.</span>
          <span class="quiz-stat-pill">Streak: ${quiz.streak}×</span>
          ${quiz.rounds === 0 ? `<span class="quiz-stat-pill">Životy: ${quiz.lives} / 3</span>` : ""}
        </div>
        <div class="quiz-clue-box">${clueHtml}</div>
        <div class="quiz-options">
          ${q.options.map((o) => {
            let cls = "";
            if (quiz.answered) {
              if (o.id === q.target.id) cls = "correct";
              else if (o.id === quiz.pickedId) cls = "wrong";
            }
            return `<button type="button" class="quiz-opt-btn ${cls}" data-q-ans="${escapeHtml(o.id)}" ${quiz.answered ? "disabled" : ""}>
              <span class="quiz-opt-title">${escapeHtml(o.title)}</span>
              <span class="quiz-opt-artist">${escapeHtml(o.artist || "Neznámý interpret")}</span>
            </button>`;
          }).join("")}
        </div>
      `;
      foot.innerHTML = `
        <button type="button" class="btn btn-secondary" id="quizQuitBtn">Ukončit</button>
        <button type="button" class="btn btn-primary" id="quizNextBtn" ${quiz.answered ? "" : "disabled"}>${quiz.rounds > 0 && quiz.qIdx + 1 >= quiz.rounds ? "Zobrazit výsledek" : (quiz.rounds === 0 && quiz.lives <= 0 ? "Zobrazit výsledek" : "Další otázka")}</button>
      `;
      on("quizQuitBtn", "click", () => { stopPreview(); quiz.phase = "setup"; renderQuiz(); });
      on("quizNextBtn", "click", () => { quiz.qIdx++; nextQuizQuestion(); });
      on("quizReplayAudioBtn", "click", (e) => playSongPreview(q.target, q.startFrac, 6, e.currentTarget));
      return;
    }

    // RESULTS
    const totalDone = quiz.rounds > 0 ? quiz.rounds : quiz.qIdx;
    const acc = totalDone > 0 ? Math.round((quiz.correctCount / totalDone) * 100) : 0;
    body.innerHTML = `
      <div class="tourn-champion-box">
        <div class="tourn-champ-label">KVÍZ DOKONČEN</div>
        <div class="tourn-card-title" style="font-size:2rem;">${quiz.score} bodů</div>
        <div class="tourn-card-artist">Správně ${quiz.correctCount} z ${totalDone} (${acc}%) • Nejdelší streak: ${quiz.bestRunStreak}×</div>
        <div class="quiz-hud" style="margin-top:8px;margin-bottom:0;">
          <span class="quiz-stat-pill accent">Osobní rekord: ${rec.bestScore} b.</span>
          <span class="quiz-stat-pill">Max streak: ${rec.bestStreak}×</span>
        </div>
      </div>
    `;
    foot.innerHTML = `
      <button type="button" class="btn btn-secondary" id="quizAgainBtn">Hrát znovu</button>
      <button type="button" class="btn btn-primary" id="quizDoneBtn">Hotovo</button>
    `;
    on("quizAgainBtn", "click", () => { quiz.phase = "setup"; renderQuiz(); });
    on("quizDoneBtn", "click", closeQuiz);
  }

  on("quizBody", "click", (e) => {
    const ans = e.target.closest("[data-q-ans]");
    if (ans) { answerQuiz(ans.dataset.qAns); return; }
    const src = e.target.closest("[data-q-src]");
    if (src) { quiz.sourceId = src.dataset.qSrc; renderQuiz(); return; }
    const md = e.target.closest("[data-q-mode]");
    if (md) { quiz.mode = md.dataset.qMode; renderQuiz(); return; }
    const rd = e.target.closest("[data-q-rounds]");
    if (rd) { quiz.rounds = Number(rd.dataset.qRounds); renderQuiz(); return; }
  });

  // ===================== 3. LYRIC QUOTE CARD GENERATOR (HD PNG) =====================
  const LCARD_DEFAULT_PREFS = {
    style: "dynamic",
    ratio: "square",
    layout: "classic",
    font: "sans",
    align: "left",
    fontScale: "auto",
    bgTone: "balanced",
    grain: false,
    showCover: true,
    coverShape: "rounded",
    showQuotes: false,
    showWatermark: true,
    watermarkText: "PULSE",
    showMeta: false,
    langMode: "auto",
    translateTitle: true,
    focusLineMode: false,
  };

  const LCARD_RATIOS = {
    square: { w: 1080, h: 1080, maxLines: 6, label: "Čtverec (1:1)" },
    portrait: { w: 1080, h: 1350, maxLines: 6, label: "Portrét (4:5)" },
    story: { w: 1080, h: 1920, maxLines: 8, label: "Story (9:16)" },
    wide: { w: 1920, h: 1080, maxLines: 5, label: "Široký (16:9)" },
  };

  const LCARD_STYLES = [
    ["dynamic", "Color-Dynamic"],
    ["blur", "Rozmazaný obal"],
    ["polaroid", "Polaroid"],
    ["amoled", "AMOLED"],
    ["minimal", "Minimal"],
    ["vinyl", "Vinyl Plakát"],
    ["neon", "Neon Aura"],
    ["player", "Přehrávač"],
  ];

  const LCARD_FONTS = [
    ["sans", "Sans"],
    ["serif", "Serif"],
    ["mono", "Mono"],
    ["condensed", "Plakát"],
  ];

  const lcard = {
    song: null,
    entries: [], // { idx, origText, trText, time, stanzaId }
    hasTranslation: false,
    globalUsesTr: false,
    trTitle: "",
    selected: [],
    focusIdx: null,
    tab: "lines", // lines | look | text
    editMode: false,
    editedOrig: {},
    editedTr: {},
    coverImg: null,
    palette: [],
    customColors: null, // [rgb1, rgb2] per-card override
    colorSlot: 0,
  };

  let lcardGrainCanvas = null;
  let lcardBlurCanvas = null;

  function getCardPrefs() {
    const base = (typeof DEFAULT_SETTINGS !== "undefined" && DEFAULT_SETTINGS.lyricCardPrefs) ? DEFAULT_SETTINGS.lyricCardPrefs : LCARD_DEFAULT_PREFS;
    const saved = (state.settings && state.settings.lyricCardPrefs && typeof state.settings.lyricCardPrefs === "object") ? state.settings.lyricCardPrefs : {};
    return { ...LCARD_DEFAULT_PREFS, ...base, ...saved };
  }

  function saveCardPref(key, val, immediate = false) {
    if (!state.settings.lyricCardPrefs || typeof state.settings.lyricCardPrefs !== "object") {
      state.settings.lyricCardPrefs = { ...getCardPrefs() };
    }
    state.settings.lyricCardPrefs[key] = val;
    if (typeof saveSettings === "function") saveSettings(immediate);
  }

  function getRatioCfg(ratio) {
    return LCARD_RATIOS[ratio] || LCARD_RATIOS.square;
  }

  function resolveCardLangMode(prefs) {
    if (!lcard.hasTranslation) return "original";
    const m = prefs.langMode || "auto";
    if (m === "auto") return lcard.globalUsesTr ? "translated" : "original";
    return m;
  }

  function formatCardTime(sec) {
    if (!isFinite(sec) || sec < 0) return "";
    if (typeof formatTime === "function") return formatTime(sec);
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function getEntryDisplay(entry, mode) {
    const orig = Object.prototype.hasOwnProperty.call(lcard.editedOrig, entry.idx) ? lcard.editedOrig[entry.idx] : entry.origText;
    const hasTrEdit = Object.prototype.hasOwnProperty.call(lcard.editedTr, entry.idx);
    const tr = hasTrEdit ? lcard.editedTr[entry.idx] : (entry.trText || entry.origText);
    if (mode === "translated") return { primary: tr, secondary: "" };
    if (mode === "both") return { primary: orig, secondary: (hasTrEdit || entry.trText) ? tr : "" };
    return { primary: orig, secondary: "" };
  }

  function getCardFontStack(fontKey) {
    if (fontKey === "serif") return 'Georgia, "Times New Roman", "Noto Serif", serif';
    if (fontKey === "mono") return 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    if (fontKey === "condensed") return '"Arial Narrow", "Roboto Condensed", "Segoe UI", system-ui, sans-serif';
    return "system-ui, -apple-system, Segoe UI, sans-serif";
  }

  function getCardGrainCanvas() {
    if (lcardGrainCanvas) return lcardGrainCanvas;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");
    const img = g.createImageData(256, 256);
    const d = img.data;
    let seed = 1337;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = seed & 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    lcardGrainCanvas = c;
    return c;
  }

  function clampSelectedToRatio(prefs) {
    const maxL = getRatioCfg(prefs.ratio).maxLines;
    if (lcard.selected.length > maxL) {
      lcard.selected = [...lcard.selected].sort((a, b) => a - b).slice(0, maxL);
      showToast(`Formát ${getRatioCfg(prefs.ratio).label} podporuje max ${maxL} řádků.`);
    }
    if (lcard.selected.length && !lcard.selected.includes(lcard.focusIdx)) {
      lcard.focusIdx = lcard.selected[0];
    }
  }

  function openLyricCard(songOverride = null) {
    const song = songOverride || getSong(state.playingId || state.selectedId);
    if (!song || !song.lyrics?.trim()) {
      showToast("Vybraná písnička nemá lyrics pro vytvoření karty.", true);
      return;
    }
    lcard.song = song;
    const trLang = state.activeTranslationLang || (typeof getSelectedTranslateLang === "function" ? getSelectedTranslateLang() : "");
    const ck = trLang && typeof trCacheKey === "function" ? trCacheKey(song, trLang) : "";
    const trCached = ck ? state.translationCache?.[ck] : null;
    lcard.hasTranslation = Boolean(trCached && Object.keys(trCached).length);
    lcard.globalUsesTr = Boolean(lcard.hasTranslation && state.activeTranslationLang === trLang && state.translationMode !== "original");
    lcard.trTitle = (lcard.hasTranslation && ck && state.titleTranslationCache?.[ck]) ? String(state.titleTranslationCache[ck]).trim() : "";

    const parsed = parseLyrics(song.lyrics);
    const entries = [];
    let stanzaId = 0;
    let prevTime = null;
    parsed.lines.forEach((l, i) => {
      if (l.isEmpty || !l.text.trim()) {
        if (entries.length) stanzaId++;
        return;
      }
      if (parsed.mode === "lrc" && prevTime !== null && l.time !== null && (l.time - prevTime) >= 4.5 && entries.length) {
        stanzaId++;
      }
      const trLine = lcard.hasTranslation && trCached[i] ? String(trCached[i]).trim() : "";
      entries.push({
        idx: entries.length,
        rawIdx: i,
        origText: l.text.trim(),
        trText: trLine,
        time: isFinite(l.time) ? l.time : null,
        stanzaId,
      });
      if (isFinite(l.time)) prevTime = l.time;
    });
    lcard.entries = entries;
    if (!lcard.entries.length) { showToast("Lyrics jsou prázdné.", true); return; }

    lcard.editedOrig = {};
    lcard.editedTr = {};
    lcard.editMode = false;
    lcard.tab = "lines";
    lcard.palette = [];
    lcard.customColors = null;
    lcard.colorSlot = 0;

    let startIdx = 0;
    if (state.playingId === song.id && state.activeLyricIdx >= 0) {
      const found = entries.findIndex((e) => e.rawIdx === state.activeLyricIdx);
      if (found >= 0) startIdx = found;
    }
    const prefs = getCardPrefs();
    const maxL = getRatioCfg(prefs.ratio).maxLines;
    lcard.selected = [];
    for (let i = startIdx; i < Math.min(lcard.entries.length, startIdx + Math.min(3, maxL)); i++) {
      lcard.selected.push(i);
    }
    lcard.focusIdx = lcard.selected[0] ?? 0;
    lcard.coverImg = null;

    $("lyricCardModal").classList.add("open");
    renderLyricCardModal();

    if (song.coverFile) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => { lcard.coverImg = img; drawLyricCardCanvas(); };
      const ver = typeof getCoverVersion === "function" ? getCoverVersion(song) : String(song?._ts || song?.coverUpdatedAt || song?.metaUpdatedAt || "");
      img.src = `${song.coverFile}?v=${encodeURIComponent(ver)}`;
      if (typeof extractCoverPalette === "function") {
        extractCoverPalette(song, (pal) => {
          if (lcard.song?.id !== song.id) return;
          lcard.palette = Array.isArray(pal) ? pal : [];
          updateLyricCardPaletteDOM();
        });
      }
    } else {
      drawLyricCardCanvas();
    }
  }

  function closeLyricCard() {
    window.SlidingPill?.clearSavedKey("lcard-");
    $("lyricCardModal").classList.remove("open");
  }

  function selectActiveStanza() {
    if (!lcard.entries.length) return;
    const prefs = getCardPrefs();
    const maxL = getRatioCfg(prefs.ratio).maxLines;
    const anchorIdx = lcard.selected.length ? Math.min(...lcard.selected) : 0;
    const targetStanza = lcard.entries[anchorIdx]?.stanzaId ?? 0;
    let group = lcard.entries.filter((e) => e.stanzaId === targetStanza).map((e) => e.idx);
    if (group.length < 2) {
      group = [];
      for (let i = anchorIdx; i < Math.min(lcard.entries.length, anchorIdx + Math.min(4, maxL)); i++) group.push(i);
    }
    lcard.selected = group.slice(0, maxL);
    if (!lcard.selected.includes(lcard.focusIdx)) lcard.focusIdx = lcard.selected[0] ?? 0;
    showToast(`Vybrána sloka (${lcard.selected.length} řádků)`);
    renderLyricCardModal();
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    if (!words.length) return [""];
    const out = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, size, shape, rgb1, rgb2) {
    ctx.save();
    if (shape === "circle") {
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      ctx.closePath();
    } else {
      roundRectPath(ctx, x, y, size, size, Math.round(size * 0.13));
    }
    ctx.clip();
    if (img) {
      const iw = img.naturalWidth || img.width || size;
      const ih = img.naturalHeight || img.height || size;
      const side = Math.min(iw, ih);
      const sx = Math.round((iw - side) / 2);
      const sy = Math.round((ih - side) / 2);
      ctx.drawImage(img, sx, sy, side, side, x, y, size, size);
    } else {
      const cg = ctx.createLinearGradient(x, y, x + size, y + size);
      cg.addColorStop(0, `rgb(${rgb1})`);
      cg.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = cg;
      ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
  }

  function drawBlurredCoverBg(ctx, img, W, H, tone, rgb1, rgb2) {
    if (img) {
      if (!lcardBlurCanvas) {
        lcardBlurCanvas = document.createElement("canvas");
        lcardBlurCanvas.width = 96;
        lcardBlurCanvas.height = 96;
      }
      const bctx = lcardBlurCanvas.getContext("2d");
      const iw = img.naturalWidth || img.width || 100;
      const ih = img.naturalHeight || img.height || 100;
      const targetRatio = W / H;
      const imgRatio = iw / ih;
      let sw = iw, sh = ih, sx = 0, sy = 0;
      if (imgRatio > targetRatio) {
        sw = Math.round(ih * targetRatio);
        sx = Math.round((iw - sw) / 2);
      } else {
        sh = Math.round(iw / targetRatio);
        sy = Math.round((ih - sh) / 2);
      }
      bctx.clearRect(0, 0, 96, 96);
      bctx.drawImage(img, sx, sy, sw, sh, 0, 0, 96, 96);

      ctx.save();
      const pad = Math.round(Math.max(W, H) * 0.08);
      try {
        ctx.filter = "blur(26px) saturate(1.25)";
        ctx.drawImage(lcardBlurCanvas, -pad, -pad, W + pad * 2, H + pad * 2);
      } finally {
        ctx.filter = "none";
      }
      ctx.restore();
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, `rgb(${rgb1})`);
      g.addColorStop(0.5, "#141826");
      g.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    const overlayA = tone === "dark" ? 0.68 : tone === "vivid" ? 0.28 : 0.48;
    const vg = ctx.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, `rgba(6, 8, 14, ${(overlayA * 0.78).toFixed(2)})`);
    vg.addColorStop(0.5, `rgba(6, 8, 14, ${overlayA.toFixed(2)})`);
    vg.addColorStop(1, `rgba(6, 8, 14, ${Math.min(0.86, overlayA + 0.18).toFixed(2)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function getActiveCardRgb() {
    if (Array.isArray(lcard.customColors) && lcard.customColors.length === 2 && lcard.customColors[0] && lcard.customColors[1]) {
      return [
        `${Math.round(lcard.customColors[0][0])}, ${Math.round(lcard.customColors[0][1])}, ${Math.round(lcard.customColors[0][2])}`,
        `${Math.round(lcard.customColors[1][0])}, ${Math.round(lcard.customColors[1][1])}, ${Math.round(lcard.customColors[1][2])}`,
      ];
    }
    const rgb1 = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").trim() || "139, 92, 246";
    const rgb2 = getComputedStyle(document.documentElement).getPropertyValue("--accent2-rgb").trim() || "6, 182, 212";
    return [rgb1, rgb2];
  }

  function drawLyricCardCanvas() {
    const canvas = $("lyricCardCanvas");
    if (!canvas || !lcard.song) return;
    const prefs = getCardPrefs();
    const rCfg = getRatioCfg(prefs.ratio);
    const W = rCfg.w;
    const H = rCfg.h;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const [rgb1, rgb2] = getActiveCardRgb();
    const style = prefs.style || "dynamic";
    const tone = prefs.bgTone || "balanced";
    const isLight = style === "polaroid";
    const isWide = prefs.ratio === "wide";
    const isStory = prefs.ratio === "story";
    const isPortrait = prefs.ratio === "portrait";
    const layout = prefs.layout || "classic";
    const align = prefs.align || "left";
    const fontStack = getCardFontStack(prefs.font);
    const fontWeightMain = prefs.font === "condensed" ? 800 : prefs.font === "serif" ? 700 : prefs.font === "mono" ? 700 : 800;

    // 1. Background by style
    if (style === "blur") {
      drawBlurredCoverBg(ctx, lcard.coverImg, W, H, tone, rgb1, rgb2);
    } else if (style === "polaroid") {
      const paper = tone === "dark" ? "#e9e4d9" : tone === "vivid" ? "#fbf9f4" : "#f4f0e8";
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, W, H);
      const pg = ctx.createRadialGradient(W * 0.85, H * 0.12, 40, W * 0.85, H * 0.12, W * 0.85);
      pg.addColorStop(0, `rgba(${rgb1}, ${tone === "vivid" ? 0.16 : 0.08})`);
      pg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(20, 23, 32, 0.14)";
      ctx.lineWidth = 4;
      roundRectPath(ctx, 36, 36, W - 72, H - 72, 28);
      ctx.stroke();
    } else if (style === "amoled") {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, W, H);
      const glowA = tone === "dark" ? 0.18 : tone === "vivid" ? 0.42 : 0.28;
      const barW = 10;
      const ag = ctx.createLinearGradient(0, 0, 0, H);
      ag.addColorStop(0, `rgb(${rgb1})`);
      ag.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = ag;
      ctx.fillRect(0, 0, barW, H);
      const rad = ctx.createRadialGradient(0, H * 0.5, 20, 0, H * 0.5, W * 0.62);
      rad.addColorStop(0, `rgba(${rgb1}, ${glowA})`);
      rad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, W, H);
    } else if (style === "minimal") {
      ctx.fillStyle = "#090b10";
      ctx.fillRect(0, 0, W, H);
      const strokeA = tone === "dark" ? 0.3 : tone === "vivid" ? 0.72 : 0.48;
      ctx.strokeStyle = `rgba(${rgb1}, ${strokeA})`;
      ctx.lineWidth = 6;
      roundRectPath(ctx, 42, 42, W - 84, H - 84, 42);
      ctx.stroke();
    } else if (style === "vinyl") {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, tone === "vivid" ? "#1b1d2b" : "#12131c");
      bg.addColorStop(1, "#07080d");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W * (isWide ? 0.88 : 0.82), H * 0.22);
      const maxR = Math.round(Math.min(W, H) * 0.46);
      for (let r = 115; r < maxR; r += 18) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,255,255,${tone === "vivid" ? 0.08 : 0.05})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb1}, ${tone === "vivid" ? 0.4 : 0.26})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = "#090b10";
      ctx.fill();
      ctx.restore();
    } else if (style === "neon") {
      ctx.fillStyle = "#06070c";
      ctx.fillRect(0, 0, W, H);
      const gA1 = tone === "dark" ? 0.36 : tone === "vivid" ? 0.72 : 0.55;
      const gA2 = tone === "dark" ? 0.3 : tone === "vivid" ? 0.65 : 0.48;
      const g1 = ctx.createRadialGradient(W * 0.2, H * 0.22, 40, W * 0.2, H * 0.22, W * 0.72);
      g1.addColorStop(0, `rgba(${rgb1}, ${gA1})`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      const g2 = ctx.createRadialGradient(W * 0.84, H * 0.78, 40, W * 0.84, H * 0.78, W * 0.7);
      g2.addColorStop(0, `rgba(${rgb2}, ${gA2})`);
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    } else if (style === "player") {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#101422");
      bg.addColorStop(1, "#07090f");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const gTop = ctx.createRadialGradient(W * 0.5, 0, 40, W * 0.5, 0, Math.max(W, H) * 0.78);
      gTop.addColorStop(0, `rgba(${rgb1}, ${tone === "dark" ? 0.28 : tone === "vivid" ? 0.58 : 0.42})`);
      gTop.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gTop;
      ctx.fillRect(0, 0, W, H);
      const gBot = ctx.createRadialGradient(W * 0.85, H, 30, W * 0.85, H, Math.max(W, H) * 0.55);
      gBot.addColorStop(0, `rgba(${rgb2}, ${tone === "dark" ? 0.16 : 0.28})`);
      gBot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gBot;
      ctx.fillRect(0, 0, W, H);
    } else {
      // Color-Dynamic Gradient
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, `rgb(${rgb1})`);
      bg.addColorStop(0.55, "#151828");
      bg.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      const dim = tone === "dark" ? 0.7 : tone === "vivid" ? 0.3 : 0.5;
      ctx.fillStyle = `rgba(8, 10, 16, ${dim})`;
      ctx.fillRect(0, 0, W, H);
    }

    const inkMain = isLight ? "#141720" : "#ffffff";
    const inkSub = isLight ? "rgba(20, 23, 32, 0.66)" : "rgba(255, 255, 255, 0.74)";
    const inkMuted = isLight ? "rgba(20, 23, 32, 0.48)" : "rgba(255, 255, 255, 0.52)";

    const padX = isWide ? 116 : 92;
    const topPad = isStory ? 180 : isPortrait ? 104 : isWide ? 76 : 84;
    const footerReserve = style === "player" ? (isStory ? 260 : isWide ? 188 : 210) : (isStory ? 150 : isWide ? 96 : 108);

    const langMode = resolveCardLangMode(prefs);
    const useTrTitle = lcard.hasTranslation && prefs.translateTitle !== false && (langMode === "translated" || langMode === "both");
    const cardTitle = (useTrTitle && lcard.trTitle) ? lcard.trTitle : (lcard.song.title || "Bez názvu");
    const cardArtist = lcard.song.artist || "Neznámý interpret";

    // 2. Header / Bottom Song Identity
    let areaTop = topPad;
    let areaBottom = H - footerReserve;

    if (layout === "classic") {
      const covSize = prefs.showCover ? (isWide ? 180 : isStory ? 270 : 230) : 0;
      const metaX = prefs.showCover ? padX + covSize + 36 : padX;
      const metaMaxW = W - metaX - padX;
      if (prefs.showCover) {
        drawCoverImage(ctx, lcard.coverImg, padX, topPad, covSize, prefs.coverShape, rgb1, rgb2);
      }
      ctx.textAlign = "left";
      ctx.fillStyle = inkMain;
      const tSize = isWide ? 48 : 52;
      const tLineH = Math.round(tSize * 1.16);
      const aSize = isWide ? 32 : 36;
      ctx.font = `800 ${tSize}px ${fontStack}`;
      const titleLines = wrapCanvasText(ctx, cardTitle, metaMaxW).slice(0, 2);
      const metaH = titleLines.length * tLineH + 12 + aSize;
      const blockH = prefs.showCover ? covSize : metaH;
      const startY = topPad + Math.max(0, (blockH - metaH) / 2) + Math.round(tSize * 0.86);
      titleLines.forEach((tl, i) => ctx.fillText(tl, metaX, startY + i * tLineH));
      ctx.fillStyle = inkSub;
      ctx.font = `600 ${aSize}px ${fontStack}`;
      const artistTxt = wrapCanvasText(ctx, cardArtist, metaMaxW)[0] || "";
      ctx.fillText(artistTxt, metaX, startY + (titleLines.length - 1) * tLineH + 12 + aSize);
      areaTop = topPad + blockH + (isWide ? 34 : 48);
    } else if (layout === "centered") {
      const covSize = prefs.showCover ? (isWide ? 170 : isStory ? 290 : 210) : 0;
      let curY = topPad;
      if (prefs.showCover) {
        drawCoverImage(ctx, lcard.coverImg, Math.round((W - covSize) / 2), curY, covSize, prefs.coverShape, rgb1, rgb2);
        curY += covSize + (isWide ? 24 : 34);
      }
      ctx.textAlign = "center";
      ctx.fillStyle = inkMain;
      const tSize = isWide ? 44 : 50;
      ctx.font = `800 ${tSize}px ${fontStack}`;
      const titleLines = wrapCanvasText(ctx, cardTitle, W - padX * 2).slice(0, 2);
      titleLines.forEach((tl, i) => ctx.fillText(tl, W / 2, curY + Math.round(tSize * 0.82) + i * Math.round(tSize * 1.15)));
      curY += titleLines.length * Math.round(tSize * 1.15) + 10;
      ctx.fillStyle = inkSub;
      ctx.font = `600 ${isWide ? 30 : 34}px ${fontStack}`;
      const artistTxt = wrapCanvasText(ctx, cardArtist, W - padX * 2)[0] || "";
      ctx.fillText(artistTxt, W / 2, curY + 26);
      curY += 54;
      areaTop = curY + 12;
      ctx.textAlign = "left";
    } else {
      // layout === "bottom"
      const covSize = prefs.showCover ? (isWide ? 96 : 112) : 0;
      const barH = Math.max(covSize, 96);
      const barY = H - footerReserve - barH - (isStory ? 26 : 18);
      if (prefs.showCover) {
        drawCoverImage(ctx, lcard.coverImg, padX, barY, covSize, prefs.coverShape, rgb1, rgb2);
      }
      const metaX = prefs.showCover ? padX + covSize + 28 : padX;
      const metaMaxW = W - metaX - padX;
      ctx.textAlign = "left";
      ctx.fillStyle = inkMain;
      ctx.font = `800 38px ${fontStack}`;
      const tTxt = wrapCanvasText(ctx, cardTitle, metaMaxW)[0] || "";
      ctx.fillText(tTxt, metaX, barY + Math.round(barH * 0.44));
      ctx.fillStyle = inkSub;
      ctx.font = `600 28px ${fontStack}`;
      const aTxt = wrapCanvasText(ctx, cardArtist, metaMaxW)[0] || "";
      ctx.fillText(aTxt, metaX, barY + Math.round(barH * 0.80));
      areaTop = topPad + (isWide ? 16 : 24);
      areaBottom = barY - (isWide ? 30 : 44);
    }

    // 3. Quote Block (auto-fit to available area)
    const chosenIdxs = [...lcard.selected].sort((a, b) => a - b);
    const chosenEntries = chosenIdxs.map((i) => lcard.entries[i]).filter(Boolean);
    const quoteItems = chosenEntries.length ? chosenEntries : [lcard.entries[0]];
    const firstSelectedEntry = quoteItems[0];

    const scaleMult = prefs.fontScale === "sm" ? 0.84 : prefs.fontScale === "lg" ? 1.16 : 1.0;
    const baseMax = isWide ? 62 : isStory ? 68 : quoteItems.length >= 5 ? 46 : quoteItems.length >= 4 ? 52 : quoteItems.length === 3 ? 58 : 66;
    let fontSize = Math.round(baseMax * scaleMult);
    const quoteMaxW = W - padX * 2;
    const availH = Math.max(120, areaBottom - areaTop);

    function measureQuoteBlock(fs) {
      const lh = Math.round(fs * 1.28);
      const secFs = Math.max(20, Math.round(fs * 0.62));
      const secLh = Math.round(secFs * 1.24);
      const itemGap = Math.round(fs * (langMode === "both" ? 0.56 : 0.44));
      const measured = [];
      let totalH = 0;

      quoteItems.forEach((entry, qIdx) => {
        const disp = getEntryDisplay(entry, langMode);
        let pText = disp.primary;
        if (prefs.showQuotes) {
          if (qIdx === 0) pText = `„${pText}`;
          if (qIdx === quoteItems.length - 1 && !disp.secondary) pText = `${pText}“`;
        }
        ctx.font = `${fontWeightMain} ${fs}px ${fontStack}`;
        const pLines = wrapCanvasText(ctx, pText, quoteMaxW);
        let sLines = [];
        if (disp.secondary) {
          let sText = disp.secondary;
          if (prefs.showQuotes && qIdx === quoteItems.length - 1) sText = `${sText}“`;
          ctx.font = `500 ${secFs}px ${fontStack}`;
          sLines = wrapCanvasText(ctx, sText, quoteMaxW);
        }
        const entryH = pLines.length * lh + (sLines.length ? Math.round(fs * 0.14) + sLines.length * secLh : 0);
        measured.push({ entry, pLines, sLines, entryH });
        totalH += entryH + (qIdx < quoteItems.length - 1 ? itemGap : 0);
      });
      return { measured, totalH, lh, secFs, secLh, itemGap };
    }

    let layoutBlock = measureQuoteBlock(fontSize);
    while (layoutBlock.totalH > availH && fontSize > 24) {
      fontSize = Math.max(24, fontSize - 3);
      layoutBlock = measureQuoteBlock(fontSize);
    }

    let curY = areaTop + Math.max(0, (availH - layoutBlock.totalH) / 2);
    const anchorX = align === "center" ? W / 2 : padX;
    ctx.textAlign = align === "center" ? "center" : "left";

    const focusActive = Boolean(prefs.focusLineMode && quoteItems.length > 1);
    const activeFocusIdx = quoteItems.some((e) => e.idx === lcard.focusIdx) ? lcard.focusIdx : quoteItems[0].idx;

    for (let qi = 0; qi < layoutBlock.measured.length; qi++) {
      const m = layoutBlock.measured[qi];
      const isFocused = !focusActive || m.entry.idx === activeFocusIdx;
      const alpha = isFocused ? 1.0 : 0.42;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = inkMain;
      ctx.font = `${fontWeightMain} ${fontSize}px ${fontStack}`;
      if (style === "neon" && isFocused) {
        ctx.shadowColor = `rgba(${rgb1}, 0.72)`;
        ctx.shadowBlur = 24;
      }
      for (const ln of m.pLines) {
        ctx.fillText(ln, anchorX, curY + Math.round(fontSize * 0.86));
        curY += layoutBlock.lh;
      }
      ctx.shadowBlur = 0;
      if (m.sLines.length) {
        curY += Math.round(fontSize * 0.14);
        ctx.globalAlpha = alpha * 0.74;
        ctx.fillStyle = inkSub;
        ctx.font = `500 ${layoutBlock.secFs}px ${fontStack}`;
        for (const sln of m.sLines) {
          ctx.fillText(sln, anchorX, curY + Math.round(layoutBlock.secFs * 0.86));
          curY += layoutBlock.secLh;
        }
      }
      ctx.restore();
      if (qi < layoutBlock.measured.length - 1) curY += layoutBlock.itemGap;
    }
    ctx.textAlign = "left";

    // 4. Optional Player Mini Progress Controls (style === "player")
    if (style === "player") {
      const barY = H - (isStory ? 210 : isWide ? 148 : 168);
      const trackW = W - padX * 2;
      const trackH = 10;
      const dur = (typeof audioEl !== "undefined" && state.playingId === lcard.song.id && isFinite(audioEl.duration) && audioEl.duration > 0)
        ? audioEl.duration
        : (isFinite(Number(lcard.song.duration)) && Number(lcard.song.duration) > 0 ? Number(lcard.song.duration) : 0);
      const curSec = (firstSelectedEntry && firstSelectedEntry.time !== null)
        ? firstSelectedEntry.time
        : ((typeof audioEl !== "undefined" && state.playingId === lcard.song.id && isFinite(audioEl.currentTime)) ? audioEl.currentTime : 0);
      const pct = dur > 0 ? Math.max(0.05, Math.min(0.95, curSec / dur)) : 0.38;

      ctx.fillStyle = "rgba(255,255,255,0.18)";
      roundRectPath(ctx, padX, barY, trackW, trackH, 999);
      ctx.fill();

      const fillW = Math.round(trackW * pct);
      const pg = ctx.createLinearGradient(padX, barY, padX + fillW, barY);
      pg.addColorStop(0, `rgb(${rgb1})`);
      pg.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = pg;
      roundRectPath(ctx, padX, barY, fillW, trackH, 999);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(padX + fillW, barY + trackH / 2, 13, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      if (dur > 0 || curSec > 0) {
        ctx.fillStyle = inkMuted;
        ctx.font = `600 22px ${fontStack}`;
        ctx.textAlign = "left";
        ctx.fillText(formatCardTime(curSec) || "0:00", padX, barY + 38);
        if (dur > 0) {
          ctx.textAlign = "right";
          ctx.fillText(formatCardTime(dur), W - padX, barY + 38);
        }
      }

      // Vector prev / play / next icons
      const cy = barY + (isStory ? 84 : 64);
      const cx = W / 2;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0b0d14";
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 13);
      ctx.lineTo(cx + 14, cy);
      ctx.lineTo(cx - 8, cy + 13);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,0.82)";
      // Prev
      ctx.beginPath();
      ctx.moveTo(cx - 72, cy - 12);
      ctx.lineTo(cx - 92, cy);
      ctx.lineTo(cx - 72, cy + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - 97, cy - 12, 4, 24);
      // Next
      ctx.beginPath();
      ctx.moveTo(cx + 72, cy - 12);
      ctx.lineTo(cx + 92, cy);
      ctx.lineTo(cx + 72, cy + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx + 93, cy - 12, 4, 24);
      ctx.textAlign = "left";
    }

    // 5. Footer: Watermark & Meta chip
    const footY = H - (isStory ? 96 : isWide ? 48 : 56);
    if (prefs.showWatermark !== false) {
      const wm = String(prefs.watermarkText || "PULSE").trim().slice(0, 28) || "PULSE";
      ctx.fillStyle = inkMuted;
      ctx.font = `700 26px ${fontStack}`;
      ctx.textAlign = "left";
      ctx.fillText(wm, padX, footY);
    }
    if (prefs.showMeta) {
      const parts = [];
      if (firstSelectedEntry && firstSelectedEntry.time !== null) parts.push(formatCardTime(firstSelectedEntry.time));
      if (lcard.song.bpm) parts.push(`${Math.round(Number(lcard.song.bpm))} BPM`);
      if (parts.length) {
        ctx.fillStyle = inkMuted;
        ctx.font = `700 24px ${fontStack}`;
        ctx.textAlign = "right";
        ctx.fillText(parts.join(" · "), W - padX, footY);
        ctx.textAlign = "left";
      }
    }

    // 6. Optional Film Grain Overlay
    if (prefs.grain) {
      ctx.save();
      ctx.globalAlpha = isLight ? 0.055 : 0.075;
      const pat = ctx.createPattern(getCardGrainCanvas(), "repeat");
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }
  }

  function downloadLyricCardPng() {
    const canvas = $("lyricCardCanvas");
    if (!canvas || !lcard.song) return;
    const safeName = (lcard.song.title || "lyrics").replace(/[\\/:*?"<>|]+/g, "").trim() || "lyrics";
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Pulse - ${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Karta s lyrics stažena jako PNG");
    }, "image/png");
  }

  function copyLyricCardPng() {
    const canvas = $("lyricCardCanvas");
    if (!canvas || !lcard.song) return;
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      showToast("Prohlížeč nepodporuje kopírování obrázků do schránky.", true);
      return;
    }
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showToast("PNG karta zkopírována do schránky");
      } catch {
        showToast("Nepodařilo se zkopírovat PNG (zkus Stáhnout PNG).", true);
      }
    }, "image/png");
  }

  function updateLyricCardPaletteDOM() {
    const wrap = $("lcardPaletteWrap");
    if (!wrap) return;
    if (!lcard.palette.length) {
      wrap.style.display = "none";
      return;
    }
    wrap.style.display = "";
    const grid = $("lcardSwatches");
    if (grid) {
      grid.innerHTML = lcard.palette.map((rgb, i) => {
        const isC1 = lcard.customColors?.[0] && lcard.customColors[0][0] === rgb[0] && lcard.customColors[0][1] === rgb[1] && lcard.customColors[0][2] === rgb[2];
        const isC2 = lcard.customColors?.[1] && lcard.customColors[1][0] === rgb[0] && lcard.customColors[1][1] === rgb[1] && lcard.customColors[1][2] === rgb[2];
        const badge = isC1 ? "1" : isC2 ? "2" : "";
        return `<button type="button" class="lcard-swatch ${badge ? "active" : ""}" data-lc-swatch="${i}" style="background:rgb(${rgb[0]},${rgb[1]},${rgb[2]})" title="Použít barvu"><span>${badge}</span></button>`;
      }).join("");
    }
    const [rgb1, rgb2] = getActiveCardRgb();
    const d1 = $("lcardSlotDot0"), d2 = $("lcardSlotDot1");
    if (d1) d1.style.background = `rgb(${rgb1})`;
    if (d2) d2.style.background = `rgb(${rgb2})`;
    const s0 = $("lcardSlot0"), s1 = $("lcardSlot1");
    if (s0) s0.classList.toggle("active", lcard.colorSlot === 0);
    if (s1) s1.classList.toggle("active", lcard.colorSlot === 1);
  }

  function buildLinesTabHtml(prefs) {
    const rCfg = getRatioCfg(prefs.ratio);
    const langMode = resolveCardLangMode(prefs);
    const hasEdits = Object.keys(lcard.editedOrig).length > 0 || Object.keys(lcard.editedTr).length > 0;
    const focusActive = Boolean(prefs.focusLineMode && lcard.selected.length > 1);
    const chosenSorted = [...lcard.selected].sort((a, b) => a - b);

    const langBar = lcard.hasTranslation ? `
      <div class="lcard-sub-row">
        <div class="fun-pill-group">
          ${[["auto", "Auto"], ["original", "Originál"], ["translated", "Překlad"], ["both", "Obojí"]].map(([k, lbl]) =>
            `<button type="button" class="fun-pill fun-pill-sm ${(prefs.langMode || "auto") === k ? "active" : ""}" data-lc-lang="${k}">${lbl}</button>`
          ).join("")}
        </div>
        ${(langMode === "translated" || langMode === "both") && lcard.trTitle ? `
          <button type="button" class="lcard-toggle-chip ${prefs.translateTitle !== false ? "active" : ""}" data-lc-toggle="translateTitle">Přeložit název</button>
        ` : ""}
      </div>
    ` : `<div class="lcard-hint">Tip: pro dvojjazyčnou kartu nejdříve zapni překlad skladby.</div>`;

    const editSection = lcard.editMode ? `
      <div class="lcard-edit-list">
        ${chosenSorted.map((idx) => {
          const e = lcard.entries[idx];
          if (!e) return "";
          const d = getEntryDisplay(e, langMode);
          const editTarget = langMode === "translated" ? "tr" : "orig";
          return `
            <div class="lcard-edit-row">
              <input type="text" class="lcard-edit-input" data-lc-edit="${idx}" data-lc-edit-target="${editTarget}" value="${escapeHtml(d.primary)}" placeholder="Text řádku..." />
              ${langMode === "both" ? `<input type="text" class="lcard-edit-input sub" data-lc-edit="${idx}" data-lc-edit-target="tr" value="${escapeHtml(d.secondary)}" placeholder="Překlad řádku..." />` : ""}
            </div>
          `;
        }).join("")}
      </div>
    ` : "";

    const linesHtml = lcard.entries.map((e) => {
      const isSel = lcard.selected.includes(e.idx);
      const isFoc = focusActive && lcard.focusIdx === e.idx;
      const disp = getEntryDisplay(e, langMode);
      const timeStr = e.time !== null ? formatCardTime(e.time) : "";
      return `
        <div class="lcard-line-row ${isSel ? "selected" : ""}">
          <button type="button" class="lcard-line-btn ${isSel ? "selected" : ""}" data-lc-line="${e.idx}">
            <span class="lcard-line-txt">${escapeHtml(disp.primary)}${disp.secondary ? `<span class="lcard-line-sub">${escapeHtml(disp.secondary)}</span>` : ""}</span>
            ${timeStr ? `<span class="lcard-line-time">${timeStr}</span>` : ""}
          </button>
          ${focusActive && isSel ? `<button type="button" class="lcard-focus-btn ${isFoc ? "active" : ""}" data-lc-focus="${e.idx}" title="Zvýraznit jako hlavní řádek">★</button>` : ""}
        </div>
      `;
    }).join("");

    return `
      <div class="lcard-row-head">
        <div class="fun-section-label" style="margin:0;" id="lcardCountLabel">Vyber 1 až ${rCfg.maxLines} řádků (${lcard.selected.length}/${rCfg.maxLines})</div>
        <div class="lcard-head-actions">
          <button type="button" class="lcard-mini-btn" id="lcardStanzaBtn" title="Vybrat celou sloku">+ Sloka</button>
          <button type="button" class="lcard-mini-btn ${lcard.editMode ? "active" : ""}" id="lcardEditToggleBtn" title="Upravit text vybraných řádků jen pro kartu">${lcard.editMode ? "Hotovo" : "Upravit text"}</button>
          ${hasEdits ? `<button type="button" class="lcard-mini-btn" id="lcardResetTextBtn" title="Vrátit původní text">Obnovit</button>` : ""}
        </div>
      </div>
      ${langBar}
      ${editSection}
      <div class="lcard-lines-list" id="lcardLinesList">${linesHtml}</div>
    `;
  }

  function buildLookTabHtml(prefs) {
    return `
      <div class="lcard-group">
        <div class="fun-section-label">Styl karty</div>
        <div class="fun-pill-group">
          ${LCARD_STYLES.map(([k, lbl]) => `<button type="button" class="fun-pill ${prefs.style === k ? "active" : ""}" data-lc-pref="style" data-lc-val="${k}">${lbl}</button>`).join("")}
        </div>
      </div>
      <div class="lcard-group">
        <div class="fun-section-label">Formát</div>
        <div class="fun-pill-group">
          ${Object.entries(LCARD_RATIOS).map(([k, cfg]) => `<button type="button" class="fun-pill ${prefs.ratio === k ? "active" : ""}" data-lc-pref="ratio" data-lc-val="${k}">${cfg.label}</button>`).join("")}
        </div>
      </div>
      <div class="lcard-group">
        <div class="fun-section-label">Rozvržení</div>
        <div class="fun-pill-group">
          ${[["classic", "Nahoře vlevo"], ["centered", "Na střed"], ["bottom", "Patička dole"]].map(([k, lbl]) => `<button type="button" class="fun-pill ${prefs.layout === k ? "active" : ""}" data-lc-pref="layout" data-lc-val="${k}">${lbl}</button>`).join("")}
        </div>
      </div>
      <div class="lcard-group">
        <div class="fun-section-label">Pozadí &amp; textura</div>
        <div class="lcard-sub-row">
          <div class="fun-pill-group">
            ${[["dark", "Tmavší"], ["balanced", "Vyvážené"], ["vivid", "Živé"]].map(([k, lbl]) => `<button type="button" class="fun-pill fun-pill-sm ${prefs.bgTone === k ? "active" : ""}" data-lc-pref="bgTone" data-lc-val="${k}">${lbl}</button>`).join("")}
          </div>
          <button type="button" class="lcard-toggle-chip ${prefs.grain ? "active" : ""}" data-lc-toggle="grain">Filmové zrno</button>
        </div>
      </div>
      <div class="lcard-group" id="lcardPaletteWrap" style="${lcard.palette.length ? "" : "display:none;"}">
        <div class="fun-section-label">Barvy z coveru (jen pro tuto kartu)</div>
        <div class="lcard-color-bar">
          <button type="button" class="lcard-slot-btn ${lcard.colorSlot === 0 ? "active" : ""}" id="lcardSlot0" data-lc-slot="0"><span class="lcard-slot-dot" id="lcardSlotDot0"></span>Barva 1</button>
          <button type="button" class="lcard-slot-btn ${lcard.colorSlot === 1 ? "active" : ""}" id="lcardSlot1" data-lc-slot="1"><span class="lcard-slot-dot" id="lcardSlotDot1"></span>Barva 2</button>
          <button type="button" class="lcard-mini-btn" id="lcardColorAutoBtn">Auto</button>
        </div>
        <div class="lcard-swatches" id="lcardSwatches"></div>
      </div>
    `;
  }

  function buildTextTabHtml(prefs) {
    return `
      <div class="lcard-group">
        <div class="fun-section-label">Písmo</div>
        <div class="fun-pill-group">
          ${LCARD_FONTS.map(([k, lbl]) => `<button type="button" class="fun-pill ${prefs.font === k ? "active" : ""}" data-lc-pref="font" data-lc-val="${k}">${lbl}</button>`).join("")}
        </div>
      </div>
      <div class="lcard-group lcard-two-col">
        <div>
          <div class="fun-section-label">Zarovnání</div>
          <div class="fun-pill-group">
            ${[["left", "Vlevo"], ["center", "Na střed"]].map(([k, lbl]) => `<button type="button" class="fun-pill ${prefs.align === k ? "active" : ""}" data-lc-pref="align" data-lc-val="${k}">${lbl}</button>`).join("")}
          </div>
        </div>
        <div>
          <div class="fun-section-label">Velikost textu</div>
          <div class="fun-pill-group">
            ${[["sm", "Menší"], ["auto", "Auto"], ["lg", "Větší"]].map(([k, lbl]) => `<button type="button" class="fun-pill ${prefs.fontScale === k ? "active" : ""}" data-lc-pref="fontScale" data-lc-val="${k}">${lbl}</button>`).join("")}
          </div>
        </div>
      </div>
      <div class="lcard-group">
        <div class="fun-section-label">Prvky na kartě</div>
        <div class="lcard-toggle-grid">
          <button type="button" class="lcard-toggle-chip ${prefs.showCover !== false ? "active" : ""}" data-lc-toggle="showCover">Obal alba</button>
          ${prefs.showCover !== false ? `<button type="button" class="lcard-toggle-chip ${prefs.coverShape === "circle" ? "active" : ""}" data-lc-pref="coverShape" data-lc-val="${prefs.coverShape === "circle" ? "rounded" : "circle"}">Tvar: ${prefs.coverShape === "circle" ? "Kruh" : "Zaoblený"}</button>` : ""}
          <button type="button" class="lcard-toggle-chip ${prefs.showQuotes ? "active" : ""}" data-lc-toggle="showQuotes">Uvozovky „…“</button>
          <button type="button" class="lcard-toggle-chip ${prefs.focusLineMode ? "active" : ""}" data-lc-toggle="focusLineMode">Focus řádek</button>
          <button type="button" class="lcard-toggle-chip ${prefs.showMeta ? "active" : ""}" data-lc-toggle="showMeta">Čas / BPM</button>
          <button type="button" class="lcard-toggle-chip ${prefs.showWatermark !== false ? "active" : ""}" data-lc-toggle="showWatermark">Vodoznak</button>
        </div>
      </div>
      ${prefs.showWatermark !== false ? `
        <div class="lcard-group">
          <div class="fun-section-label">Text vodoznaku</div>
          <input type="text" id="lcardWatermarkInput" class="lcard-watermark-input" maxlength="28" value="${escapeHtml(prefs.watermarkText || "PULSE")}" placeholder="PULSE" />
        </div>
      ` : ""}
      <div class="lcard-group" style="padding-top:4px;">
        <button type="button" class="lcard-mini-btn" id="lcardResetPrefsBtn">Obnovit výchozí styl karty</button>
      </div>
    `;
  }

  function renderLyricCardModal() {
    const body = $("lyricCardBody");
    const foot = $("lyricCardFooter");
    if (!body || !foot) return;
    const prefs = getCardPrefs();
    const listScroll = $("lcardLinesList")?.scrollTop || 0;

    const panelHtml = lcard.tab === "look" ? buildLookTabHtml(prefs) : lcard.tab === "text" ? buildTextTabHtml(prefs) : buildLinesTabHtml(prefs);

    body.innerHTML = `
      <div class="lcard-layout">
        <div class="lcard-controls-col">
          <div class="lcard-tabs" role="tablist">
            <button type="button" class="lcard-tab-btn ${lcard.tab === "lines" ? "active" : ""}" data-lc-tab="lines">Řádky</button>
            <button type="button" class="lcard-tab-btn ${lcard.tab === "look" ? "active" : ""}" data-lc-tab="look">Vzhled</button>
            <button type="button" class="lcard-tab-btn ${lcard.tab === "text" ? "active" : ""}" data-lc-tab="text">Text &amp; Prvky</button>
          </div>
          <div class="lcard-panel">${panelHtml}</div>
        </div>
        <div class="lcard-preview-col">
          <div class="fun-section-label">Živý náhled (HD PNG)</div>
          <canvas id="lyricCardCanvas" class="lcard-canvas"></canvas>
        </div>
      </div>
    `;
    const newList = $("lcardLinesList");
    if (newList && listScroll) newList.scrollTop = listScroll;

    if (lcard.tab === "look") updateLyricCardPaletteDOM();

    foot.innerHTML = `
      <button type="button" class="btn btn-secondary" id="lcardCancelBtn">Zavřít</button>
      <div class="lcard-footer-actions">
        <button type="button" class="btn btn-secondary" id="lcardCopyBtn">Kopírovat PNG</button>
        <button type="button" class="btn btn-primary" id="lcardDownloadBtn">Stáhnout PNG</button>
      </div>
    `;
    on("lcardCancelBtn", "click", closeLyricCard);
    on("lcardCopyBtn", "click", copyLyricCardPng);
    on("lcardDownloadBtn", "click", downloadLyricCardPng);
    syncFunSlidingPills(body, `lcard-${lcard.tab}`, "lcard-tabs");
    drawLyricCardCanvas();
  }

  on("lyricCardBody", "click", (e) => {
    const tabBtn = e.target.closest("[data-lc-tab]");
    if (tabBtn) { lcard.tab = tabBtn.dataset.lcTab; renderLyricCardModal(); return; }

    if (e.target.closest("#lcardStanzaBtn")) { selectActiveStanza(); return; }
    if (e.target.closest("#lcardEditToggleBtn")) { lcard.editMode = !lcard.editMode; renderLyricCardModal(); return; }
    if (e.target.closest("#lcardResetTextBtn")) { lcard.editedOrig = {}; lcard.editedTr = {}; renderLyricCardModal(); return; }
    if (e.target.closest("#lcardResetPrefsBtn")) {
      state.settings.lyricCardPrefs = { ...LCARD_DEFAULT_PREFS };
      lcard.customColors = null;
      clampSelectedToRatio(getCardPrefs());
      if (typeof saveSettings === "function") saveSettings(true);
      renderLyricCardModal();
      showToast("Styl karty obnoven na výchozí");
      return;
    }

    const foc = e.target.closest("[data-lc-focus]");
    if (foc) {
      lcard.focusIdx = Number(foc.dataset.lcFocus);
      renderLyricCardModal();
      return;
    }

    const ln = e.target.closest("[data-lc-line]");
    if (ln) {
      const idx = Number(ln.dataset.lcLine);
      const maxL = getRatioCfg(getCardPrefs().ratio).maxLines;
      if (lcard.selected.includes(idx)) {
        if (lcard.selected.length > 1) {
          lcard.selected = lcard.selected.filter((x) => x !== idx);
          if (lcard.focusIdx === idx) lcard.focusIdx = lcard.selected[0];
        }
      } else {
        if (lcard.selected.length >= maxL) { showToast(`Pro tento formát můžeš vybrat max ${maxL} řádků.`, true); return; }
        lcard.selected.push(idx);
      }
      renderLyricCardModal();
      return;
    }

    const langBtn = e.target.closest("[data-lc-lang]");
    if (langBtn) { saveCardPref("langMode", langBtn.dataset.lcLang); renderLyricCardModal(); return; }

    const prefBtn = e.target.closest("[data-lc-pref]");
    if (prefBtn) {
      const key = prefBtn.dataset.lcPref;
      const val = prefBtn.dataset.lcVal;
      saveCardPref(key, val);
      if (key === "ratio") clampSelectedToRatio(getCardPrefs());
      renderLyricCardModal();
      return;
    }

    const togBtn = e.target.closest("[data-lc-toggle]");
    if (togBtn) {
      const key = togBtn.dataset.lcToggle;
      const cur = getCardPrefs()[key];
      saveCardPref(key, !cur);
      if (key === "focusLineMode" && !cur && lcard.selected.length) lcard.focusIdx = lcard.selected[0];
      renderLyricCardModal();
      return;
    }

    const slotBtn = e.target.closest("[data-lc-slot]");
    if (slotBtn) {
      lcard.colorSlot = Number(slotBtn.dataset.lcSlot) === 1 ? 1 : 0;
      updateLyricCardPaletteDOM();
      return;
    }

    if (e.target.closest("#lcardColorAutoBtn")) {
      lcard.customColors = null;
      updateLyricCardPaletteDOM();
      drawLyricCardCanvas();
      return;
    }

    const swBtn = e.target.closest("[data-lc-swatch]");
    if (swBtn) {
      const rgb = lcard.palette[Number(swBtn.dataset.lcSwatch)];
      if (!rgb) return;
      if (!lcard.customColors) {
        const cur1 = lcard.palette[0] || rgb;
        const cur2 = lcard.palette[1] || rgb;
        lcard.customColors = [[...cur1], [...cur2]];
      }
      lcard.customColors[lcard.colorSlot] = [...rgb];
      updateLyricCardPaletteDOM();
      drawLyricCardCanvas();
      return;
    }
  });

  on("lyricCardBody", "input", (e) => {
    const wm = e.target.closest("#lcardWatermarkInput");
    if (wm) {
      saveCardPref("watermarkText", wm.value.slice(0, 28));
      drawLyricCardCanvas();
      return;
    }
    const ed = e.target.closest("[data-lc-edit]");
    if (ed) {
      const idx = Number(ed.dataset.lcEdit);
      if (ed.dataset.lcEditTarget === "tr") lcard.editedTr[idx] = ed.value;
      else lcard.editedOrig[idx] = ed.value;
      drawLyricCardCanvas();
    }
  });

  on("lyricCardBody", "keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
      e.stopPropagation();
      if (e.key === "Escape") e.target.blur();
    }
  });

  // ===================== 4. BPM TESTER (VISUAL + METRONOME + CORRECTION) =====================
  const bpmT = {
    open: false,
    songId: null,
    bpm: null,
    offsetMs: 0,
    verified: false,
    metronomeOn: true,
    metronomeVol: 0.65,
    taps: [],
    rafId: null,
    schedTimer: null,
    lastScheduledBeat: -1,
    audioCtx: null,
    audioCtxUnlocked: false,
    audio: new Audio(),
  };
  bpmT.audio.preload = "auto";

  function unlockTesterAudioCtx() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!bpmT.audioCtx) bpmT.audioCtx = new AC();
      if (bpmT.audioCtx.state === "suspended") {
        bpmT.audioCtx.resume().catch(() => {});
      }
      if (!bpmT.audioCtxUnlocked) {
        const silent = bpmT.audioCtx.createBuffer(1, 1, 22050);
        const src = bpmT.audioCtx.createBufferSource();
        src.buffer = silent;
        src.connect(bpmT.audioCtx.destination);
        src.start(0);
        bpmT.audioCtxUnlocked = true;
      }
      return bpmT.audioCtx;
    } catch { return null; }
  }

  function playMetronomeClick(accent, when = 0) {
    if (!bpmT.metronomeOn || bpmT.metronomeVol <= 0.01) return;
    const ctx = bpmT.audioCtx;
    if (!ctx || ctx.state !== "running") return;
    try {
      const t = when > ctx.currentTime ? when : ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = accent ? "triangle" : "sine";
      osc.frequency.setValueAtTime(accent ? 1180 : 840, t);
      osc.frequency.exponentialRampToValueAtTime(accent ? 520 : 390, t + 0.045);
      const peak = Math.max(0.02, bpmT.metronomeVol * (accent ? 0.55 : 0.34));
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    } catch {}
  }

  function stopBpmTesterEngine(clearSrc = true) {
    if (bpmT.rafId !== null) { cancelAnimationFrame(bpmT.rafId); bpmT.rafId = null; }
    if (bpmT.schedTimer !== null) { clearInterval(bpmT.schedTimer); bpmT.schedTimer = null; }
    bpmT.lastScheduledBeat = -1;
    try {
      bpmT.audio.pause();
      if (clearSrc) {
        bpmT.audio.removeAttribute("src");
        bpmT.audio.load();
      }
    } catch {}
    const orb = $("bpmTBeatOrb");
    if (orb) orb.classList.remove("pulse", "accent");
    document.querySelectorAll("#bpmTBeatDots .bpm-t-dot").forEach((d) => d.classList.remove("active", "accent"));
    const pb = $("bpmTPlayBtn");
    if (pb) pb.textContent = "Přehrát";
  }

  function formatTesterTime(sec) {
    if (!isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function getTesterAudioSongs() {
    return state.songs.filter((s) => Boolean(s?.audioFile));
  }

  function getTesterSong() {
    return bpmT.songId ? getSong(bpmT.songId) : null;
  }

  function pickTesterSong(overrideId = null) {
    const list = getTesterAudioSongs();
    if (!list.length) return null;
    if (overrideId) {
      const exact = list.find((s) => s.id === overrideId);
      if (exact) return exact;
    }
    const unverified = list.find((s) => !s.bpmVerified);
    if (unverified) return unverified;
    if (state.playingId) {
      const pl = list.find((s) => s.id === state.playingId);
      if (pl) return pl;
    }
    if (state.selectedId) {
      const sel = list.find((s) => s.id === state.selectedId);
      if (sel) return sel;
    }
    return list[0];
  }

  function getBeatPeriodSec() {
    return bpmT.bpm && bpmT.bpm > 0 ? 60.0 / bpmT.bpm : 0;
  }

  function scheduleTesterMetronome() {
    if (!bpmT.open || bpmT.audio.paused || !bpmT.bpm || bpmT.bpm <= 0) return;
    const period = getBeatPeriodSec();
    if (period <= 0) return;
    const curSec = bpmT.audio.currentTime || 0;
    const offSec = (Number(bpmT.offsetMs) || 0) / 1000.0;
    const lookahead = 0.10;
    const curBeat = Math.floor((curSec - offSec) / period);
    const nextBeat = curBeat + 1;
    const nextBeatAudioSec = offSec + nextBeat * period;
    const deltaSec = nextBeatAudioSec - curSec;
    if (nextBeat >= 0 && deltaSec >= -0.02 && deltaSec <= lookahead && nextBeat !== bpmT.lastScheduledBeat) {
      bpmT.lastScheduledBeat = nextBeat;
      const ctx = bpmT.audioCtx;
      const when = ctx && ctx.state === "running" ? ctx.currentTime + Math.max(0, deltaSec) : 0;
      const isAccent = (nextBeat % 4) === 0;
      playMetronomeClick(isAccent, when);
    }
  }

  function tickBpmTesterVisual() {
    if (!bpmT.open) { bpmT.rafId = null; return; }
    const seek = $("bpmTSeekBar");
    const curEl = $("bpmTCurTime");
    const totEl = $("bpmTTotTime");
    const dur = isFinite(bpmT.audio.duration) && bpmT.audio.duration > 0 ? bpmT.audio.duration : 0;
    const cur = isFinite(bpmT.audio.currentTime) ? bpmT.audio.currentTime : 0;
    if (seek && dur > 0) seek.value = String((cur / dur) * 100);
    if (curEl) curEl.textContent = formatTesterTime(cur);
    if (totEl) totEl.textContent = formatTesterTime(dur);

    const orb = $("bpmTBeatOrb");
    const dots = document.querySelectorAll("#bpmTBeatDots .bpm-t-dot");
    if (!bpmT.audio.paused && bpmT.bpm && bpmT.bpm > 0) {
      const period = getBeatPeriodSec();
      const offSec = (Number(bpmT.offsetMs) || 0) / 1000.0;
      const beatFloat = (cur - offSec) / period;
      const beatIdx = Math.floor(beatFloat);
      const frac = beatFloat - beatIdx;
      const phase = ((beatIdx % 4) + 4) % 4;
      const inPulse = frac >= 0 && frac < 0.24;
      if (orb) {
        orb.classList.toggle("pulse", inPulse);
        orb.classList.toggle("accent", inPulse && phase === 0);
      }
      dots.forEach((d, i) => {
        const active = i === phase;
        d.classList.toggle("active", active);
        d.classList.toggle("accent", active && i === 0);
      });
    } else if (orb) {
      orb.classList.remove("pulse", "accent");
    }

    if (!bpmT.audio.paused) {
      bpmT.rafId = requestAnimationFrame(tickBpmTesterVisual);
    } else {
      bpmT.rafId = null;
    }
  }

  function startBpmTesterLoops() {
    if (bpmT.schedTimer === null) bpmT.schedTimer = setInterval(scheduleTesterMetronome, 25);
    if (bpmT.rafId === null) bpmT.rafId = requestAnimationFrame(tickBpmTesterVisual);
  }

  function loadSongIntoTester(song, autoPlay = false) {
    stopBpmTesterEngine(true);
    if (!song) return;
    bpmT.songId = song.id;
    bpmT.bpm = typeof getValidBpm === "function" ? getValidBpm(song) : (Number(song.bpm) > 0 ? Math.round(Number(song.bpm)) : null);
    bpmT.offsetMs = Math.max(0, Math.round(Number(song.bpmOffsetMs || 0)));
    bpmT.verified = Boolean(song.bpmVerified);
    bpmT.taps = [];
    bpmT.audio.src = song.audioFile;
    bpmT.audio.load();
    renderBpmTester();
    if (autoPlay) {
      try { if (!audioEl.paused) audioEl.pause(); } catch {}
      bpmT.audio.play().then(() => {
        const pb = $("bpmTPlayBtn");
        if (pb) pb.textContent = "Pauza";
        startBpmTesterLoops();
      }).catch(() => {});
    }
  }

  function openBpmTester(songId = null) {
    const song = pickTesterSong(songId);
    if (!song) { showToast("Žádná skladba nemá audio soubor pro testování BPM.", true); return; }
    stopPreview();
    try { if (!audioEl.paused) audioEl.pause(); } catch {}
    bpmT.open = true;
    $("bpmTesterModal").classList.add("open");
    loadSongIntoTester(song, false);
  }

  function closeBpmTester() {
    bpmT.open = false;
    stopBpmTesterEngine(true);
    $("bpmTesterModal").classList.remove("open");
  }

  function setTesterBpm(val) {
    if (val === null || val === "" || val === undefined) { bpmT.bpm = null; }
    else {
      const n = Math.round(Number(val));
      if (!Number.isFinite(n) || n <= 0) bpmT.bpm = null;
      else bpmT.bpm = Math.max(40, Math.min(300, n));
    }
    bpmT.lastScheduledBeat = -1;
    const inp = $("bpmTInput");
    if (inp && document.activeElement !== inp) inp.value = bpmT.bpm ? String(bpmT.bpm) : "";
    const orbVal = $("bpmTOrbVal");
    if (orbVal) orbVal.textContent = bpmT.bpm ? String(bpmT.bpm) : "—";
  }

  function handleTesterTap() {
    unlockTesterAudioCtx();
    playMetronomeClick(true, 0);
    const now = performance.now();
    if (bpmT.taps.length && now - bpmT.taps[bpmT.taps.length - 1] > 2400) bpmT.taps = [];
    bpmT.taps.push(now);
    if (bpmT.taps.length > 8) bpmT.taps.shift();
    if (bpmT.taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < bpmT.taps.length; i++) sum += bpmT.taps[i] - bpmT.taps[i - 1];
      const avgMs = sum / (bpmT.taps.length - 1);
      if (avgMs > 180 && avgMs < 1600) {
        setTesterBpm(Math.round(60000 / avgMs));
        if (!bpmT.audio.paused) {
          const period = getBeatPeriodSec();
          if (period > 0) {
            const curMs = Math.max(0, Math.round((bpmT.audio.currentTime || 0) * 1000));
            const pMs = Math.round(period * 1000);
            bpmT.offsetMs = ((curMs % pMs) + pMs) % pMs;
            syncTesterOffsetLabel();
          }
        }
      }
    }
  }

  function syncTesterOffsetLabel() {
    const lbl = $("bpmTOffsetVal");
    if (lbl) lbl.textContent = `${bpmT.offsetMs} ms`;
  }

  async function saveTesterBpm(goNext = false) {
    const song = getTesterSong();
    if (!song) return;
    if (!bpmT.bpm || bpmT.bpm < 40 || bpmT.bpm > 300) {
      showToast("Zadej nebo detekuj platné BPM (40–300).", true);
      return;
    }
    const payload = {
      bpm: Math.round(bpmT.bpm),
      bpmVerified: true,
      bpmSource: "tester",
      bpmOffsetMs: Math.max(0, Math.round(bpmT.offsetMs || 0)),
      bpmUpdatedAt: Date.now(),
    };
    try {
      const r = await fetch(`/api/songs/${encodeURIComponent(song.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error("Nepodařilo se uložit BPM");
      const saved = await r.json();
      saved._ts = song._ts || Date.now();
      const idx = state.songs.findIndex((s) => s.id === saved.id);
      if (idx >= 0) state.songs[idx] = saved;
      if (typeof rebuildSongMap === "function") rebuildSongMap();
      if (typeof updateAutoTagCoverageBadge === "function") updateAutoTagCoverageBadge();
      if (typeof renderLibrary === "function") renderLibrary();
      if (typeof renderDetail === "function") renderDetail();
      if (typeof renderPlayer === "function") renderPlayer();
      bpmT.verified = true;
      showToast(`Uloženo: ${saved.bpm} BPM ✓`);
      if (goNext) {
        const list = getTesterAudioSongs();
        const curIdx = list.findIndex((s) => s.id === song.id);
        const nextUnv = list.find((s, i) => i > curIdx && !s.bpmVerified) || list.find((s) => s.id !== song.id && !s.bpmVerified) || list[(curIdx + 1) % list.length];
        if (nextUnv && nextUnv.id !== song.id) loadSongIntoTester(nextUnv, !bpmT.audio.paused);
        else renderBpmTester();
      } else {
        renderBpmTester();
      }
    } catch (err) {
      showToast(err.message || "Chyba ukládání BPM", true);
    }
  }

  async function redetectTesterSong() {
    const song = getTesterSong();
    if (!song) return;
    const btn = $("bpmTRedetectBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Analyzuji..."; }
    try {
      const r = await fetch("/api/bpm/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ songId: song.id, save: false }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Analýza selhala");
      const found = getValidBpm(d);
      if (found !== null) {
        setTesterBpm(found);
        bpmT.offsetMs = Math.max(0, Math.round(Number(d.offsetMs || 0)));
        syncTesterOffsetLabel();
        showToast(`Detekováno ${found} BPM (jistota: ${Math.round((Number(d.confidence) || 0) * 100)}%)`);
      } else {
        showToast("BPM se nepodařilo z audia jednoznačně určit.", true);
      }
    } catch (err) {
      showToast(err.message || "Detekce selhala", true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Znovu detekovat"; }
    }
  }

  function renderBpmTester() {
    const body = $("bpmTesterBody");
    const foot = $("bpmTesterFooter");
    const song = getTesterSong();
    if (!body || !foot || !song) return;
    const list = getTesterAudioSongs();
    const curIdx = list.findIndex((s) => s.id === song.id);
    const badgeCls = bpmT.verified ? "ok" : bpmT.bpm ? "warn" : "";
    const badgeTxt = bpmT.verified ? "✓ Ověřeno" : bpmT.bpm ? "Neověřeno" : "— BPM";
    const isPlaying = !bpmT.audio.paused;

    body.innerHTML = `
      <div class="bpm-t-head">
        <div class="bpm-t-cover">${coverHtmlSmall(song, 24)}</div>
        <div class="bpm-t-meta">
          <div class="bpm-t-title ellipsis">${escapeHtml(song.title || "Bez názvu")}</div>
          <div class="bpm-t-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")} · ${curIdx + 1}/${list.length}</div>
        </div>
        <span class="bpm-t-badge ${badgeCls}">${badgeTxt}</span>
        <div class="row-gap-sm">
          <button type="button" class="btn btn-secondary btn-xs" id="bpmTPrevSongBtn" title="Předchozí skladba">←</button>
          <button type="button" class="btn btn-secondary btn-xs" id="bpmTNextSongBtn" title="Další skladba">→</button>
        </div>
      </div>

      <div class="bpm-t-stage">
        <div class="bpm-t-orb" id="bpmTBeatOrb">
          <div class="bpm-t-orb-val" id="bpmTOrbVal">${bpmT.bpm ? bpmT.bpm : "—"}</div>
          <div class="bpm-t-orb-lbl">BPM</div>
        </div>
        <div class="bpm-t-dots" id="bpmTBeatDots">
          <span class="bpm-t-dot">1</span>
          <span class="bpm-t-dot">2</span>
          <span class="bpm-t-dot">3</span>
          <span class="bpm-t-dot">4</span>
        </div>
      </div>

      <div class="bpm-t-transport">
        <button type="button" class="btn btn-primary btn-sm" id="bpmTPlayBtn">${isPlaying ? "Pauza" : "Přehrát"}</button>
        <span class="time-label" id="bpmTCurTime">${formatTesterTime(bpmT.audio.currentTime || 0)}</span>
        <input type="range" id="bpmTSeekBar" class="seek-scrubber" min="0" max="100" step="0.1" value="0" style="flex:1;" />
        <span class="time-label" id="bpmTTotTime">${formatTesterTime(bpmT.audio.duration || 0)}</span>
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTJump30Btn" title="Skočit na 30 % skladby">30 %</button>
      </div>

      <div class="bpm-t-controls-row">
        <button type="button" class="btn btn-secondary btn-sm" id="bpmTHalfBtn" title="Half-time (÷ 2)">÷ 2</button>
        <button type="button" class="btn btn-secondary btn-sm" id="bpmTMinusBtn">−1</button>
        <input type="number" id="bpmTInput" class="bpm-t-input" min="40" max="300" step="1" value="${bpmT.bpm ? bpmT.bpm : ""}" placeholder="BPM" />
        <button type="button" class="btn btn-secondary btn-sm" id="bpmTPlusBtn">+1</button>
        <button type="button" class="btn btn-secondary btn-sm" id="bpmTDoubleBtn" title="Double-time (× 2)">× 2</button>
      </div>

      <div class="bpm-t-tools-row">
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTTapBtn">Tap Tempo</button>
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTRedetectBtn">Znovu detekovat</button>
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTSyncBeatBtn" title="Nastavit 1. dobu na aktuální čas">Teď je 1. doba</button>
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTOffMinusBtn">−25 ms</button>
        <span class="bpm-t-offset" id="bpmTOffsetVal">${bpmT.offsetMs} ms</span>
        <button type="button" class="btn btn-secondary btn-xs" id="bpmTOffPlusBtn">+25 ms</button>
      </div>

      <div class="bpm-t-metro-row">
        <button type="button" class="lcard-toggle-chip ${bpmT.metronomeOn ? "active" : ""}" id="bpmTMetroToggleBtn">Metronom: ${bpmT.metronomeOn ? "ZAP" : "VYP"}</button>
        <div class="row-gap-sm" style="flex:1;max-width:240px;">
          <span class="fun-section-label" style="margin:0;">Hlasitost kliku</span>
          <input type="range" id="bpmTMetroVol" min="0" max="1" step="0.05" value="${bpmT.metronomeVol}" style="flex:1;" />
        </div>
      </div>
    `;

    foot.innerHTML = `
      <button type="button" class="btn btn-secondary" id="bpmTCloseBtn">Zavřít</button>
      <div class="lcard-footer-actions">
        <button type="button" class="btn btn-secondary" id="bpmTSaveNextBtn">Uložit a další →</button>
        <button type="button" class="btn btn-primary" id="bpmTSaveBtn">Potvrdit a uložit BPM</button>
      </div>
    `;
    on("bpmTCloseBtn", "click", closeBpmTester);
    on("bpmTSaveBtn", "click", () => saveTesterBpm(false));
    on("bpmTSaveNextBtn", "click", () => saveTesterBpm(true));
    if (isPlaying) startBpmTesterLoops();
  }

  bpmT.audio.addEventListener("ended", () => {
    stopBpmTesterEngine(false);
  });

  on("bpmTesterBody", "click", (e) => {
    if (e.target.closest("#bpmTPlayBtn")) {
      unlockTesterAudioCtx();
      if (bpmT.audio.paused) {
        try { if (!audioEl.paused) audioEl.pause(); } catch {}
        bpmT.lastScheduledBeat = -1;
        bpmT.audio.play().then(() => {
          const pb = $("bpmTPlayBtn");
          if (pb) pb.textContent = "Pauza";
          startBpmTesterLoops();
        }).catch(() => showToast("Nepodařilo se spustit přehrávání.", true));
      } else {
        stopBpmTesterEngine(false);
      }
      return;
    }
    if (e.target.closest("#bpmTJump30Btn")) {
      if (isFinite(bpmT.audio.duration) && bpmT.audio.duration > 0) {
        bpmT.audio.currentTime = bpmT.audio.duration * 0.30;
        bpmT.lastScheduledBeat = -1;
      }
      return;
    }
    if (e.target.closest("#bpmTHalfBtn")) { if (bpmT.bpm) setTesterBpm(Math.round(bpmT.bpm / 2)); return; }
    if (e.target.closest("#bpmTDoubleBtn")) { if (bpmT.bpm) setTesterBpm(Math.round(bpmT.bpm * 2)); return; }
    if (e.target.closest("#bpmTMinusBtn")) { setTesterBpm((bpmT.bpm || 120) - 1); return; }
    if (e.target.closest("#bpmTPlusBtn")) { setTesterBpm((bpmT.bpm || 120) + 1); return; }
    if (e.target.closest("#bpmTTapBtn")) { handleTesterTap(); return; }
    if (e.target.closest("#bpmTRedetectBtn")) { redetectTesterSong(); return; }
    if (e.target.closest("#bpmTSyncBeatBtn")) {
      const period = getBeatPeriodSec();
      if (period > 0) {
        const curMs = Math.max(0, Math.round((bpmT.audio.currentTime || 0) * 1000));
        const pMs = Math.round(period * 1000);
        bpmT.offsetMs = ((curMs % pMs) + pMs) % pMs;
        bpmT.lastScheduledBeat = -1;
        syncTesterOffsetLabel();
        showToast("1. doba zarovnána na aktuální čas");
      }
      return;
    }
    if (e.target.closest("#bpmTOffMinusBtn")) {
      const pMs = getBeatPeriodSec() > 0 ? Math.round(getBeatPeriodSec() * 1000) : 1000;
      bpmT.offsetMs = (bpmT.offsetMs - 25 + pMs) % pMs;
      bpmT.lastScheduledBeat = -1;
      syncTesterOffsetLabel();
      return;
    }
    if (e.target.closest("#bpmTOffPlusBtn")) {
      const pMs = getBeatPeriodSec() > 0 ? Math.round(getBeatPeriodSec() * 1000) : 1000;
      bpmT.offsetMs = (bpmT.offsetMs + 25) % pMs;
      bpmT.lastScheduledBeat = -1;
      syncTesterOffsetLabel();
      return;
    }
    if (e.target.closest("#bpmTMetroToggleBtn")) {
      unlockTesterAudioCtx();
      bpmT.metronomeOn = !bpmT.metronomeOn;
      const b = $("bpmTMetroToggleBtn");
      if (b) { b.classList.toggle("active", bpmT.metronomeOn); b.textContent = `Metronom: ${bpmT.metronomeOn ? "ZAP" : "VYP"}`; }
      return;
    }
    if (e.target.closest("#bpmTPrevSongBtn") || e.target.closest("#bpmTNextSongBtn")) {
      const list = getTesterAudioSongs();
      if (!list.length) return;
      const idx = list.findIndex((s) => s.id === bpmT.songId);
      const dir = e.target.closest("#bpmTNextSongBtn") ? 1 : -1;
      const next = list[(idx + dir + list.length) % list.length];
      if (next) loadSongIntoTester(next, !bpmT.audio.paused);
    }
  });

  on("bpmTesterBody", "input", (e) => {
    if (e.target.id === "bpmTSeekBar" && isFinite(bpmT.audio.duration) && bpmT.audio.duration > 0) {
      bpmT.audio.currentTime = (Number(e.target.value) / 100) * bpmT.audio.duration;
      bpmT.lastScheduledBeat = -1;
      return;
    }
    if (e.target.id === "bpmTInput") {
      setTesterBpm(e.target.value);
      return;
    }
    if (e.target.id === "bpmTMetroVol") {
      bpmT.metronomeVol = Number(e.target.value);
    }
  });

  on("bpmTesterBody", "keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
      e.stopPropagation();
      if (e.key === "Escape") e.target.blur();
    }
  });

  // ===================== WIRING & KEYBOARD =====================
  on("openTournamentNav", "click", openTournament);
  on("closeTournamentBtn", "click", closeTournament);
  on("tournamentModal", "click", (e) => { if (e.target === $("tournamentModal")) closeTournament(); });

  on("openQuizNav", "click", openQuiz);
  on("closeQuizBtn", "click", closeQuiz);
  on("quizModal", "click", (e) => { if (e.target === $("quizModal")) closeQuiz(); });

  on("openLyricCardBtn", "click", () => openLyricCard(getSong(state.selectedId)));
  on("fsLyricCardBtn", "click", () => openLyricCard(getSong(state.playingId || state.selectedId)));
  on("closeLyricCardBtn", "click", closeLyricCard);
  on("lyricCardModal", "click", (e) => { if (e.target === $("lyricCardModal")) closeLyricCard(); });

  on("closeBpmTesterBtn", "click", closeBpmTester);
  on("bpmTesterModal", "click", (e) => { if (e.target === $("bpmTesterModal")) closeBpmTester(); });

  document.addEventListener("keydown", (e) => {
    if ($("bpmTesterModal").classList.contains("open") && e.key === "Escape") { e.preventDefault(); closeBpmTester(); return; }
    if ($("tournamentModal").classList.contains("open")) {
      if (e.key === "Escape") { e.preventDefault(); closeTournament(); return; }
      if (tourn.phase === "play") {
        if (e.key === "ArrowLeft") { e.preventDefault(); pickTournamentWinner(0); return; }
        if (e.key === "ArrowRight") { e.preventDefault(); pickTournamentWinner(1); return; }
        if (e.key === "Backspace") { e.preventDefault(); undoTournamentPick(); return; }
      }
    }
    if ($("quizModal").classList.contains("open") && e.key === "Escape") { e.preventDefault(); closeQuiz(); return; }
    if ($("lyricCardModal").classList.contains("open") && e.key === "Escape") { e.preventDefault(); closeLyricCard(); return; }
  });

  window.pulseFun = {
    openTournament, closeTournament,
    openQuiz, closeQuiz,
    openLyricCard, closeLyricCard,
    openBpmTester, closeBpmTester,
  };
})();
