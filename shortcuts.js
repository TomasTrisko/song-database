(function initDesktopQol() {
  // 1. Seekbar Hover Time Preview Tooltip (Player + Fullscreen)
  const tip = $("seekHoverTip");
  if (tip) {
    const bindSeekTip = (barId) => {
      const bar = $(barId);
      if (!bar) return;
      const updateTip = (e) => {
        if (!state.playingId || !isFinite(audioEl.duration) || audioEl.duration <= 0) { tip.classList.remove("visible"); return; }
        const r = bar.getBoundingClientRect();
        if (r.width <= 0) return;
        const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        tip.textContent = formatTime(pct * audioEl.duration);
        tip.style.left = `${Math.round(r.left + pct * r.width)}px`;
        tip.style.top = `${Math.round(r.top)}px`;
        tip.classList.add("visible");
      };
      bar.addEventListener("mousemove", updateTip, { passive: true });
      bar.addEventListener("mouseleave", () => tip.classList.remove("visible"), { passive: true });
    };
    bindSeekTip("seekBar");
    bindSeekTip("fsSeekBar");
  }

  // 2. Mouse-Wheel Volume Control over Volume Controls
  const handleVolWheel = (e) => {
    e.preventDefault();
    const step = (Number(state.settings.volumeStep || 5)) / 100;
    const delta = e.deltaY < 0 ? step : -step;
    const nv = Math.max(0, Math.min(1, Math.round(((audioEl.muted ? 0 : audioEl.volume) + delta) * 100) / 100));
    audioEl.volume = nv;
    audioEl.muted = nv === 0;
    syncVolumeUI(nv);
  };
  document.querySelector(".player-volume")?.addEventListener("wheel", handleVolWheel, { passive: false });
  $("fsVolumeBar")?.parentElement?.addEventListener("wheel", handleVolWheel, { passive: false });

  // 2b. Fullscreen Mouse-Idle Auto-Hide Controls
  let fsIdleTimer = null;
  const resetFsIdle = () => {
    const ov = $("fsLyricsOverlay");
    if (!ov) return;
    ov.classList.remove("fs-idle");
    clearTimeout(fsIdleTimer);
    if (state.fsLyricsOpen && state.settings.fsAutoHideControls && !state.settings.lwTextOnlyFs) {
      fsIdleTimer = setTimeout(() => { if (state.fsLyricsOpen && state.settings.fsAutoHideControls) ov.classList.add("fs-idle"); }, 4000);
    }
  };
  $("fsLyricsOverlay")?.addEventListener("mousemove", resetFsIdle, { passive: true });
  $("fsLyricsOverlay")?.addEventListener("mousedown", resetFsIdle, { passive: true });

  // 3. Scroll-to-Top Floating Button on Long Libraries
  const libPane = document.querySelector(".library-pane");
  const topBtn = $("scrollTopBtn");
  if (libPane && topBtn) {
    let scrollTicking = false;
    libPane.addEventListener("scroll", () => {
      if (scrollTicking) return;
      scrollTicking = true;
      requestAnimationFrame(() => {
        scrollTicking = false;
        topBtn.classList.toggle("visible", libPane.scrollTop > 380);
      });
    }, { passive: true });
    topBtn.addEventListener("click", () => {
      libPane.scrollTo({ top: 0, behavior: state.settings.lightweightMode ? "auto" : "smooth" });
    });
  }

  // 4. Global Drag & Drop Audio Files Directly onto Pulse Window
  const dropOverlay = $("fileDropOverlay");
  if (dropOverlay) {
    let dragDepth = 0;
    const isSongModalOpen = () => Boolean($("songModal")?.classList.contains("open"));
    const hasExternalFiles = (dt) => Boolean(dt && dt.types && Array.from(dt.types).includes("Files") && !state.draggingSongId);
    window.addEventListener("dragenter", (e) => {
      if (!hasExternalFiles(e.dataTransfer) || isSongModalOpen()) return;
      dragDepth++;
      dropOverlay.classList.add("visible");
    });
    window.addEventListener("dragover", (e) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      e.preventDefault();
    });
    window.addEventListener("dragleave", () => {
      if (dragDepth <= 0) return;
      dragDepth--;
      if (dragDepth === 0) dropOverlay.classList.remove("visible");
    });
    window.addEventListener("drop", (e) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepth = 0;
      dropOverlay.classList.remove("visible");
      if (isSongModalOpen() || e.target?.closest?.(".dropzone")) return;
      const files = Array.from(e.dataTransfer.files || []);
      const audioFile = files.find((f) => /\.(mp3|m4a|wav|flac|ogg|opus|webm|aac)$/i.test(f.name) || f.type.startsWith("audio/"));
      if (!audioFile) { showToast("Přetáhni prosím audio soubor (MP3, M4A, WAV, FLAC...)", true); return; }
      if (!$("songModal").classList.contains("open")) openAddModal();
      state.pendingAudioFile = audioFile;
      $("audioFileLabel").textContent = audioFile.name;
      $("audioFileSub").textContent = `${(audioFile.size / (1024 * 1024)).toFixed(2)} MB • připraveno k uložení`;
      const baseName = audioFile.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
      if (!$("titleInput").value.trim()) {
        const dash = baseName.match(/^(.+?)\s+-\s+(.+)$/);
        if (dash) {
          if (!$("artistInput").value.trim()) $("artistInput").value = dash[1].trim();
          $("titleInput").value = dash[2].trim();
        } else {
          $("titleInput").value = baseName;
        }
      }
      const coverFile = files.find((f) => f.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(f.name));
      if (coverFile) {
        state.pendingCoverFile = coverFile;
        state.removeCoverFlag = false;
        const rd = new FileReader();
        rd.onload = () => {
          $("coverPreviewBox").innerHTML = `<img src="${rd.result}" alt="" />`;
          $("coverFileLabel").textContent = coverFile.name;
          $("clearCoverBtn").style.display = "inline-flex";
        };
        rd.readAsDataURL(coverFile);
      }
      showToast(`Audio „${audioFile.name}“ připraveno k uložení`);
    });
  }
})();

// ===================== UNIVERSAL SLIDING PILL ENGINE =====================
const SlidingPill = (() => {
  const entries = new Map();
  const savedDynamicRects = new Map();
  const lastSizeMap = new WeakMap();
  const pendingAnimate = new Set();
  const pendingInstant = new Set();
  let rafId = 0;
  let globalBound = false;

  const resizeObs = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver((list) => {
        for (const rec of list) {
          const target = rec.target;
          const w = Math.round(rec.contentRect ? rec.contentRect.width : target.offsetWidth || 0);
          const h = Math.round(rec.contentRect ? rec.contentRect.height : target.offsetHeight || 0);
          const prev = lastSizeMap.get(target);
          lastSizeMap.set(target, { w, h });
          // Skip unchanged sizes and initial observation fire when already visible
          if (prev && prev.w === w && prev.h === h) continue;
          if (!prev && w > 0 && h > 0) continue;
          if (entries.has(target)) {
            scheduleUpdate(target, true);
          } else {
            for (const [container, entry] of entries) {
              if (entry.clipBox === target) {
                scheduleUpdate(container, true);
              }
            }
          }
        }
      })
    : null;

  function pruneDisconnected() {
    for (const [container, entry] of entries) {
      if (!container.isConnected) {
        try { entry.mutObs?.disconnect(); } catch {}
        try { resizeObs?.unobserve(container); } catch {}
        if (entry.clipBox) {
          try { resizeObs?.unobserve(entry.clipBox); } catch {}
          if (entry.onClipScroll) entry.clipBox.removeEventListener("scroll", entry.onClipScroll);
        }
        entries.delete(container);
      }
    }
  }

  function isVisibleBox(el) {
    if (!el || !el.isConnected) return false;
    return el.offsetWidth > 0 && el.offsetHeight > 0;
  }

  function ensurePill(entry) {
    const { container } = entry;
    container.classList.add("has-sliding-pill");
    if (!entry.pill || !entry.pill.isConnected || entry.pill.parentElement !== container) {
      let reused = null;
      try { reused = container.querySelector(":scope > .sliding-pill"); } catch {}
      const pill = reused || document.createElement("span");
      pill.className = "sliding-pill";
      pill.setAttribute("aria-hidden", "true");
      if (!reused) container.prepend(pill);
      entry.pill = pill;
      entry.hasPositioned = false;
      entry.lastApplied = null;
    }
    return entry.pill;
  }

  function isPillOnlyNodeList(nodes, livePill) {
    if (!nodes || nodes.length === 0) return true;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n === livePill) continue;
      if (n && n.nodeType === 1 && n.classList && n.classList.contains("sliding-pill")) continue;
      return false;
    }
    return true;
  }

  function measureRelative(item, container) {
    let x = 0;
    let y = 0;
    let node = item;
    let reached = false;
    while (node && node !== container) {
      x += node.offsetLeft || 0;
      y += node.offsetTop || 0;
      const parent = node.offsetParent;
      if (parent === container) {
        reached = true;
        break;
      }
      node = parent;
    }
    if (reached) {
      // offsetLeft/offsetTop are already in container's scroll-content space;
      // only subtract scroll offsets of scrolling ancestors strictly between item and container
      let anc = item.parentElement;
      while (anc && anc !== container) {
        if (anc.scrollLeft) x -= anc.scrollLeft;
        if (anc.scrollTop) y -= anc.scrollTop;
        anc = anc.parentElement;
      }
      return { x, y, w: item.offsetWidth, h: item.offsetHeight };
    }
    const cr = container.getBoundingClientRect();
    const ir = item.getBoundingClientRect();
    return {
      x: ir.left - cr.left + (container.scrollLeft || 0) - (container.clientLeft || 0),
      y: ir.top - cr.top + (container.scrollTop || 0) - (container.clientTop || 0),
      w: ir.width,
      h: ir.height,
    };
  }

  function computeClipPath(container, rect, activeEl, entry) {
    if (!entry.clipChildSelector) return "";
    const clipBox = entry.clipBox && entry.clipBox.isConnected ? entry.clipBox : container.querySelector(entry.clipChildSelector);
    if (!clipBox || !clipBox.contains(activeEl)) return "";
    const boxRect = measureRelative(clipBox, container);
    const clipTop = Math.max(0, boxRect.y - rect.y);
    const clipBot = Math.max(0, (rect.y + rect.h) - (boxRect.y + boxRect.h));
    if (clipTop >= rect.h || clipBot >= rect.h) return "inset(100% 0 0 0)";
    if (clipTop <= 0.5 && clipBot <= 0.5) return "";
    return `inset(${clipTop.toFixed(1)}px 0 ${clipBot.toFixed(1)}px 0 round var(--radius-sm))`;
  }

  function applyRect(pill, rect, clipPath, opacity) {
    // Keep the library highlight on one composited layer, even between
    // narrow and wide labels. CSS retargets from the current visual state.
    if (pill.parentElement.id === "libraryFilterChips") {
      pill.style.width = "100px";
      pill.style.height = rect.h + "px";
      pill.style.borderRadius = (50 * rect.h / Math.max(1, rect.w)) + "px / 50%";
      pill.style.transform = "translate3d(" + rect.x + "px," + rect.y + "px,0) scaleX(" + rect.w / 100 + ")";
      pill.style.opacity = String(opacity);
      return;
    }
    pill.style.width = `${Math.max(0, rect.w).toFixed(1)}px`;
    pill.style.height = `${Math.max(0, rect.h).toFixed(1)}px`;
    pill.style.transform = `translate3d(${rect.x.toFixed(1)}px, ${rect.y.toFixed(1)}px, 0)`;
    pill.style.clipPath = clipPath || "";
    pill.style.opacity = String(opacity);
  }

  function update(container, instant = false) {
    const entry = entries.get(container);
    if (!entry || !container.isConnected) return;
    const pill = ensurePill(entry);
    const { itemSelector } = entry;
    if (!isVisibleBox(container)) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const activeEl = container.querySelector(`${itemSelector}.active`);
    if (!activeEl || !isVisibleBox(activeEl)) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const rect = measureRelative(activeEl, container);
    if (rect.w <= 0 || rect.h <= 0) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const clipPath = computeClipPath(container, rect, activeEl, entry);
    const isHiddenOverlay = getComputedStyle(container).visibility === "hidden";
    const isLightweight = document.body.classList.contains("lightweight");

    const last = entry.lastApplied;
    if (
      last &&
      entry.hasPositioned &&
      !isHiddenOverlay &&
      Math.abs(rect.x - last.x) < 0.5 &&
      Math.abs(rect.y - last.y) < 0.5 &&
      Math.abs(rect.w - last.w) < 0.5 &&
      Math.abs(rect.h - last.h) < 0.5 &&
      last.clipPath === clipPath &&
      last.opacity === 1
    ) {
      pill.style.opacity = "1";
      pill.classList.remove("sp-no-anim");
      if (!isLightweight) pill.classList.add("sp-ready");
      return;
    }

    const noAnim = Boolean(instant) || !entry.hasPositioned || isHiddenOverlay || isLightweight;

    if (noAnim) {
      pill.classList.add("sp-no-anim");
      pill.classList.remove("sp-ready");
      applyRect(pill, rect, clipPath, 1);
      void pill.offsetWidth;
      entry.hasPositioned = true;
      pill.classList.remove("sp-no-anim");
      if (!isLightweight) pill.classList.add("sp-ready");
    } else {
      pill.classList.remove("sp-no-anim");
      pill.classList.add("sp-ready");
      applyRect(pill, rect, clipPath, 1);
    }

    entry.lastApplied = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, clipPath, opacity: 1 };
    if (entry.persistKey) {
      savedDynamicRects.set(entry.persistKey, { ...rect });
    }
  }

  function flushScheduled() {
    rafId = 0;
    const animList = [...pendingAnimate];
    const instList = [...pendingInstant];
    pendingAnimate.clear();
    pendingInstant.clear();
    for (const c of animList) {
      try { update(c, false); } catch {}
    }
    for (const c of instList) {
      if (!animList.includes(c)) {
        try { update(c, true); } catch {}
      }
    }
  }

  function scheduleUpdate(container, instant = false) {
    if (!container || !entries.has(container)) return;
    if (instant) {
      if (!pendingAnimate.has(container)) pendingInstant.add(container);
    } else {
      pendingInstant.delete(container);
      pendingAnimate.add(container);
    }
    if (!rafId) rafId = requestAnimationFrame(flushScheduled);
  }

  function bindGlobals() {
    if (globalBound) return;
    globalBound = true;
    window.addEventListener("resize", () => updateAll(true), { passive: true });
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      const container = target.closest(".has-sliding-pill");
      if (container && entries.has(container)) {
        setTimeout(() => scheduleUpdate(container, false), 0);
      }
      if (target.closest("#openStatsNav, #openSyncNav, #openTournamentNav, #openQuizNav, #openSettingsBtn, #fsLyricsBtn, #fsColorsBtn")) {
        setTimeout(() => updateAll(true), 40);
      }
    }, true);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => updateAll(true)).catch(() => {});
    }
  }

  function register(container, opts = {}) {
    if (!container) return null;
    pruneDisconnected();
    bindGlobals();
    if (entries.has(container)) {
      const existing = entries.get(container);
      if (opts.persistKey) existing.persistKey = opts.persistKey;
      update(container, false);
      return existing;
    }

    const itemSelector = opts.itemSelector || "button";
    const clipChildSelector = opts.clipChildSelector || "";
    const persistKey = opts.persistKey || "";

    const clipBox = clipChildSelector ? container.querySelector(clipChildSelector) : null;
    const entry = {
      container,
      pill: null,
      itemSelector,
      clipChildSelector,
      clipBox,
      persistKey,
      hasPositioned: false,
      lastApplied: null,
      mutObs: null,
      onClipScroll: null,
    };

    const pill = ensurePill(entry);

    if (clipBox) {
      entry.onClipScroll = () => update(container, true);
      clipBox.addEventListener("scroll", entry.onClipScroll, { passive: true });
      try { resizeObs?.observe(clipBox); } catch {}
    }

    const mutObs = new MutationObserver((muts) => {
      let relevant = false;
      for (const m of muts) {
        if (m.type === "attributes") {
          if (m.target === entry.pill) continue;
          if (m.target && m.target.classList && m.target.classList.contains("sliding-pill")) continue;
          relevant = true;
          break;
        }
        if (m.type === "childList") {
          if (isPillOnlyNodeList(m.addedNodes, entry.pill) && isPillOnlyNodeList(m.removedNodes, entry.pill)) {
            continue;
          }
          relevant = true;
          break;
        }
      }
      if (relevant) scheduleUpdate(container, false);
    });
    mutObs.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    entry.mutObs = mutObs;

    entries.set(container, entry);
    try { resizeObs?.observe(container); } catch {}

    const saved = persistKey ? savedDynamicRects.get(persistKey) : null;
    const isLightweight = document.body.classList.contains("lightweight");
    if (saved && !isLightweight && isVisibleBox(container)) {
      pill.classList.add("sp-no-anim");
      pill.classList.remove("sp-ready");
      applyRect(pill, saved, "", 1);
      void pill.offsetWidth;
      entry.hasPositioned = true;
      entry.lastApplied = null;
      pill.classList.remove("sp-no-anim");
      pill.classList.add("sp-ready");
      requestAnimationFrame(() => update(container, false));
    } else {
      update(container, true);
    }

    return entry;
  }

  function updateAll(instant = true) {
    pruneDisconnected();
    for (const container of entries.keys()) {
      try { update(container, instant); } catch {}
    }
  }

  function clearSavedKey(prefix) {
    if (!prefix) return;
    for (const k of [...savedDynamicRects.keys()]) {
      if (k.startsWith(prefix)) savedDynamicRects.delete(k);
    }
  }

  return { register, update, updateAll, clearSavedKey };
})();
window.SlidingPill = SlidingPill;

const SIDEBAR_MODAL_MAP = [
  ["statsModal", "openStatsNav"],
  ["settingsModal", "openSettingsNav"],
  ["syncModal", "openToolsNav"],
  ["tournamentModal", "openToolsNav"],
  ["quizModal", "openToolsNav"],
];
const sidebarModalObserved = new Set();

function syncSidebarModalNav() {
  let activeNavId = null;
  for (const [modalId, navId] of SIDEBAR_MODAL_MAP) {
    const m = document.getElementById(modalId);
    if (m && m.classList.contains("open")) {
      activeNavId = navId;
      break;
    }
  }
  const sidebar = document.querySelector("aside.sidebar");
  if (!sidebar) return;
  if (activeNavId) {
    sidebar.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", el.id === activeNavId));
  } else {
    for (const [, navId] of SIDEBAR_MODAL_MAP) {
      document.getElementById(navId)?.classList.remove("active");
    }
    const isRecentView = state.activePlaylistId === null && !state.artistView && state.searchFilter === "recent";
    $("allSongsNav")?.classList.toggle("active", state.activePlaylistId === null && !state.artistView && !isRecentView);
    $("artistsNav")?.classList.toggle("active", state.artistView);
    $("recentNav")?.classList.toggle("active", isRecentView);
    $("playlistNav")?.querySelectorAll("[data-playlist-id]").forEach((el) => {
      el.classList.toggle("active", el.dataset.playlistId === state.activePlaylistId);
    });
  }
}

function attachSidebarModalObservers() {
  if (typeof MutationObserver === "undefined") return;
  for (const [modalId] of SIDEBAR_MODAL_MAP) {
    if (sidebarModalObserved.has(modalId)) continue;
    const modalEl = document.getElementById(modalId);
    if (!modalEl) continue;
    sidebarModalObserved.add(modalId);
    const obs = new MutationObserver(() => syncSidebarModalNav());
    obs.observe(modalEl, { attributes: true, attributeFilter: ["class"] });
  }
  syncSidebarModalNav();
}

function initSlidingPills() {
  SlidingPill.register($("libraryFilterChips"), { itemSelector: ".filter-chip" });
  SlidingPill.register(document.querySelector(".view-toggle"), { itemSelector: "button" });
  SlidingPill.register($("translateModes"), { itemSelector: "button" });
  SlidingPill.register(document.querySelector("aside.sidebar"), { itemSelector: ".nav-item", clipChildSelector: "#playlistNav" });
  SlidingPill.register($("settingsNav"), { itemSelector: ".settings-nav-btn" });
  SlidingPill.register($("lwPresetChips"), { itemSelector: ".lw-preset-chip" });
  SlidingPill.register($("sleepTimerChips"), { itemSelector: ".lw-preset-chip" });
  SlidingPill.register($("importModeTabs"), { itemSelector: ".import-tab" });
  SlidingPill.register($("statsTabs"), { itemSelector: ".stats-tab" });
  SlidingPill.register($("statsChartRange"), { itemSelector: ".filter-chip" });
  SlidingPill.register($("smartPlBpmPresets"), { itemSelector: ".bpm-preset-chip" });
  SlidingPill.register($("fsStyleTabs"), { itemSelector: ".fs-style-tab" });
  document.querySelectorAll(".grad-slots-row").forEach((row) => SlidingPill.register(row, { itemSelector: ".grad-slot" }));
  attachSidebarModalObservers();
  requestAnimationFrame(attachSidebarModalObservers);
}

applyInitialSettings();
initSlidingPills();
loadSongs();

