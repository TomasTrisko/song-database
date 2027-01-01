// CSS controls column count and card size. Keep whole rows on both sides
// of the viewport so the grid never changes column alignment while scrolling.
const libraryWindow = (() => {
  const host = $("songsContainer");
  const pane = host.closest(".library-pane");
  const html = new WeakMap();
  let grid, songs, template, columns, stride, first, last, frame;
  const observer = new ResizeObserver(() => schedule(true));
  let measure = false;

  function schedule(resize) {
    measure ||= resize;
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      if (grid?.isConnected) paint(measure, false);
      measure = false;
    });
  }
  pane.addEventListener("scroll", () => schedule(false), { passive: true });

  function make(markup) {
    const holder = document.createElement("template");
    holder.innerHTML = markup;
    const node = holder.content.firstElementChild;
    html.set(node, markup);
    return node;
  }

  function paint(resize, refresh) {
    if (resize) {
      const style = getComputedStyle(grid);
      columns = style.gridTemplateColumns.split(/\s+/).length;
      stride = parseFloat(style.gridTemplateRows) + parseFloat(style.rowGap);
      if (!(stride > 0)) return;
    }
    const y = pane.getBoundingClientRect().top - grid.getBoundingClientRect().top;
    const rows = Math.ceil(songs.length / columns);
    const start = Math.max(0, Math.min(rows - 1, Math.floor(y / stride)) - 2);
    const end = Math.min(rows, Math.max(start + 1, Math.ceil((y + pane.clientHeight) / stride) + 2));
    if (!resize && !refresh && start === first && end === last) return;
    first = start;
    last = end;
    const children = [...grid.children];
    const existing = new Map(children.map(el => [el.dataset.id, el]));
    const wanted = [];
    for (let i = start * columns; i < Math.min(end * columns, songs.length); i++) {
      const song = songs[i];
      let node = existing.get(String(song.id));
      if (!node || refresh) {
        const markup = template(song);
        if (!node || html.get(node) !== markup) node = make(markup);
      }
      wanted.push(node);
    }
    const keep = new Set(wanted);
    for (const child of children) {
      if (!keep.has(child)) child.remove();
    }
    wanted.forEach((node, i) => {
      if (grid.children[i] !== node) grid.insertBefore(node, grid.children[i] || null);
    });
    grid.style.paddingTop = start * stride + "px";
    grid.style.paddingBottom = (rows - end) * stride + "px";
    if (refresh) syncLibraryCardStates();
  }

  function clear() {
    observer.disconnect();
    grid = songs = template = null;
  }

  function render(items, cards, draw) {
    const kind = cards ? "songs-grid" : "songs-list";
    songs = items;
    template = draw;
    if (!grid?.isConnected || !grid.classList.contains(kind)) {
      observer.disconnect();
      grid = document.createElement("div");
      grid.className = kind + " windowed";
      grid.append(make(draw(items[0])));
      host.replaceChildren(grid);
      observer.observe(pane);
      observer.observe(grid);
    }
    grid.classList.toggle("has-divider", !cards && items.length > 1);
    paint(true, true);
  }

  function locate(id) {
    if (!grid?.isConnected) return null;
    const index = songs.findIndex(song => song.id === id);
    if (index < 0) return null;
    const row = Math.floor(index / columns);
    if (row < first || row >= last) {
      const top = grid.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      pane.scrollTop += top + (row + 0.5) * stride - pane.clientHeight / 2;
      paint(false, false);
    }
    return grid.children[index - first * columns];
  }
  return { render, clear, locate };
})();
