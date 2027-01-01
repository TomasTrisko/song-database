const LyricVersions = (() => {
  const mobile = !!$("npTabLyrics");
  const currentId = () => mobile ? state.playingId || state.selectedId : state.selectedId;
  const lookup = id => mobile ? getSongById(id) : getSong(id);
  const available = song => (song?.lyricVersions || []).filter(v => !v.deleted);
  const dialog = $("lyricEditor"), picker = $("lyricVersion"), chips = $("lyricVersionChips");
  const label = $("lyricLanguage"), text = $("lyricVersionText"), file = $("lyricFile");
  const error = $("lyricVersionError"), remove = $("deleteLyricVersion");
  const timingInfo = $("lyricTimingInfo"), lineCountEl = $("lyricLineCount");
  const key = id => "pulse.lyrics.version." + id;
  const choices = new Map();
  let songId, editing, saving = false, fileRead = 0, lastSongId = null;

  function active(song) {
    if (!song?.lyricVersions?.length) return null;
    if (!choices.has(song.id)) {
      try { choices.set(song.id, localStorage.getItem(key(song.id))); } catch {}
    }
    return available(song).find(v => v.id === choices.get(song.id)) || null;
  }

  function choose(id, version) {
    if (!id) return;
    choices.set(id, version);
    try { localStorage.setItem(key(id), version); } catch {}
    if (currentId() === id) refreshTranslatedViews(lookup(id));
  }

  function syncChips(versions, current, songChanged) {
    if (!chips) return;
    const signature = JSON.stringify(versions.map(v => [v.id, v.label]));
    const activeId = current?.id || "";
    const rebuilt = chips.dataset.options !== signature;
    if (rebuilt) {
      const items = [{ id: "", label: "Originál" }, ...versions.map(v => ({ id: v.id, label: v.label }))];
      chips.innerHTML = items.map(it =>
        `<button type="button" class="lyric-version-chip${it.id === activeId ? " active" : ""}" role="tab" aria-selected="${it.id === activeId}" data-lv-id="${escapeHtml(it.id)}">${escapeHtml(it.label)}</button>`
      ).join("");
      chips.dataset.options = signature;
    } else {
      chips.querySelectorAll(".lyric-version-chip").forEach(btn => {
        const isAct = (btn.dataset.lvId || "") === activeId;
        btn.classList.toggle("active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });
    }
    if (window.SlidingPill) {
      window.SlidingPill.register(chips, { itemSelector: ".lyric-version-chip" });
      if (rebuilt || songChanged) {
        requestAnimationFrame(() => window.SlidingPill?.update(chips, true));
      } else {
        window.SlidingPill.update(chips, false);
      }
    }
  }

  function render(song) {
    const versions = available(song), current = active(song);
    const bar = $("lyricVersionBar");
    const wasHidden = bar.hidden;
    const songChanged = song?.id !== lastSongId;
    lastSongId = song?.id || null;
    bar.hidden = !versions.length || state.syncMode;
    $("addLyricVersion").disabled = state.syncMode;
    if (versions.length) {
      const signature = JSON.stringify(versions.map(v => [v.id, v.label]));
      if (picker.dataset.options !== signature) {
        picker.replaceChildren(new Option("Originál", ""), ...versions.map(v => new Option(v.label, v.id)));
        picker.dataset.options = signature;
      }
      picker.value = current?.id || "";
      $("editLyricVersion").hidden = !current;
      syncChips(versions, current, songChanged || wasHidden);
    }
    return current;
  }

  // Store the raw text. Recompute inherited timing if the original is re-synced.
  function align(original, raw) {
    const own = parseLyrics(raw);
    if (own.mode === "lrc") {
      return { ...own, tone: "ok", hint: "Použijí se vlastní časové značky LRC." };
    }
    const lines = raw.trim().split(/\r?\n/).map(s => ({ text: s.trim(), isEmpty: !s.trim(), time: null }));
    const rows = lines.filter(l => !l.isEmpty);
    const source = parseLyrics(original);
    if (source.mode !== "lrc" || !source.lines.length) {
      return {
        mode: "plain",
        lines,
        tone: "info",
        hint: "Originál nemá časové značky. Pulse odhadne časy podle délky skladby.",
      };
    }
    const n = source.lines.length;
    rows.forEach((line, i) => {
      const position = i * (n - 1) / Math.max(1, rows.length - 1);
      const left = Math.floor(position), right = Math.ceil(position);
      const start = source.lines[left].time;
      line.time = start + (source.lines[right].time - start) * (position - left);
    });
    const exact = n === rows.length;
    const hint = exact
      ? "Časy se převezmou z originálu přesně řádek po řádku (" + n + ")."
      : "Originál má " + n + " řádků, vlastní text " + rows.length + ". Časy se rozloží přibližně — pro přesnou shodu sjednoť počet řádků.";
    return { mode: "lrc", lines: rows, tone: exact ? "ok" : "warn", hint };
  }

  function formatLineLabel(n) {
    if (!n) return "";
    if (n === 1) return "1 řádek";
    if (n < 5) return n + " řádky";
    return n + " řádků";
  }

  function preview() {
    const song = lookup(songId);
    const raw = text.value;
    const info = align(song?.lyrics, raw);
    if (timingInfo) {
      timingInfo.textContent = info.hint;
      timingInfo.dataset.tone = info.tone || "info";
    }
    if (lineCountEl) {
      const count = raw.trim() ? raw.trim().split(/\r?\n/).filter(l => l.trim()).length : 0;
      lineCountEl.textContent = formatLineLabel(count);
    }
  }

  function fail(message) {
    error.hidden = false;
    error.textContent = message;
  }

  function open(edit) {
    const song = lookup(currentId());
    if (!song || state.syncMode) return;
    songId = song.id;
    editing = edit ? active(song) : null;
    $("lyricEditorTitle").textContent = editing ? "Upravit lyrics" : "Přidat lyrics";
    label.value = editing?.label || "";
    text.value = editing?.text || "";
    remove.hidden = !editing;
    error.hidden = true;
    file.value = "";
    preview();
    dialog.showModal();
  }

  async function save(deleting) {
    if (saving || (deleting && !editing)) return;
    const name = label.value.trim(), raw = text.value.trim();
    if (!deleting && (!name || !raw)) return fail("Doplň název verze i text.");
    if (!deleting && name.toLowerCase() === "originál") return fail("Zvol jiný název než Originál.");
    if (deleting && !confirm("Smazat vlastní lyrics „" + editing.label + "“?")) return;
    const id = editing?.id || crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    const lyricVersion = deleting ? { id, remove: true } : { id, label: name, text: raw };
    saving = true;
    fileRead++;
    for (const el of $("lyricVersionForm").elements) el.disabled = true;
    try {
      const res = await fetch("/api/songs/" + encodeURIComponent(songId), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lyricVersion }),
      });
      if (res.status === 423) return fail("Probíhá synchronizace. Po dokončení ulož text znovu.");
      if (res.status === 409) return fail("Tento název už používáš. Vyber verzi a klikni na Upravit.");
      if (!res.ok) throw Error();
      const saved = await res.json();
      const stored = available(saved).find(v => v.id === id);
      if (!Array.isArray(saved.lyricVersions) || (deleting ? stored : stored?.text !== raw || stored.label !== name)) {
        return fail("Server změnu nepotvrdil. Restartuj server Pulse přes spustit.bat.");
      }
      lookup(songId).lyricVersions = saved.lyricVersions;
      dialog.close();
      choose(songId, deleting ? "" : id);
      showToast(deleting ? "Verze smazána" : "Lyrics uloženy");
    } catch {
      fail("Uložení se nezdařilo. Zkontroluj připojení k serveru Pulse.");
    } finally {
      saving = false;
      for (const el of $("lyricVersionForm").elements) el.disabled = false;
    }
  }

  picker.onchange = () => choose(currentId(), picker.value);
  if (chips) {
    chips.addEventListener("click", e => {
      const btn = e.target.closest(".lyric-version-chip");
      if (!btn) return;
      const next = btn.dataset.lvId || "";
      if (picker.value === next) return;
      picker.value = next;
      choose(currentId(), next);
    });
  }
  $("addLyricVersion").onclick = () => open(false);
  $("editLyricVersion").onclick = () => open(true);
  $("closeLyricEditor").onclick = $("cancelLyricEditor").onclick = () => dialog.close();
  dialog.addEventListener("click", e => {
    if (saving || e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  dialog.oncancel = e => { if (saving) e.preventDefault(); };
  dialog.onclose = () => fileRead++;
  dialog.onkeydown = e => e.stopPropagation();
  $("lyricVersionForm").onsubmit = e => { e.preventDefault(); save(false); };
  remove.onclick = () => save(true);
  text.oninput = () => { fileRead++; preview(); };
  $("chooseLyricFile").onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0], token = ++fileRead;
    if (!f) return;
    file.value = "";
    if (!/\.(txt|lrc)$/i.test(f.name) || f.size > 400000) return fail("Vyber TXT nebo LRC do 400 kB.");
    try {
      const raw = await f.text();
      if (token !== fileRead) return;
      if (!raw.trim() || raw.length > text.maxLength || raw.includes("\u0000")) return fail("Vyber neprázdný text v UTF-8 do 100 000 znaků.");
      text.value = raw;
      error.hidden = true;
      preview();
    } catch {
      fail("Soubor se nepodařilo načíst.");
    }
  };
  return { active, render, align };
})();
