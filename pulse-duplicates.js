function findDuplicateSongs(title, artist, excludeId = null) {
  const normalize = typeof normalizeDupText === "function" ? normalizeDupText : normText;
  const nt = normalize(title, true), na = normalize(artist); if (!nt) return [];
  const res = [];
  for (const s of state.songs) {
    if (excludeId && s.id === excludeId) continue;
    const st = normalize(s.title, true), sa = normalize(s.artist); if (!st) continue;
    const eq = nt === st, sim = !eq && nt.length >= 4 && st.length >= 4 && (nt.includes(st) || st.includes(nt));
    const ma = na && sa && (na === sa || na.includes(sa) || sa.includes(na));
    if (eq && ma) res.push({ song: s, reason: "Stejný název i interpret", score: 3 });
    else if (eq) res.push({ song: s, reason: "Stejný název", score: 2 });
    else if (sim && (ma || (!na && !sa))) res.push({ song: s, reason: "Podobný název", score: 1 });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 6);
}
