// Serialize writes. Keep the last unconfirmed snapshot across restarts.
const pulseStats = (() => {
  const key = 'pulse.pending.stats.v2';
  let timer, pending, busy = false, delay = 1500, warned = false;
  function warn() {
    if (!warned) showToast('Statistiky čekají na uložení. Pulse pokus zopakuje.', true);
    warned = true;
  }
  async function send() {
    if (!pending || busy) return;
    busy = true;
    const body = pending;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch('/api/stats', {method:'PUT', body, signal:controller.signal,
        headers:{'Content-Type':'application/json'}, keepalive:new Blob([body]).size < 60000});
      if (!r.ok) throw Error(r.status);
      await r.text?.();
      if (body === pending) {
        pending = null;
        try { if (localStorage.getItem(key) === body) localStorage.removeItem(key); } catch {}
      }
      delay = 1500;
      if (warned) showToast('Statistiky uloženy');
      warned = false;
    } catch { warn(); delay = Math.min(60000, delay * 2); }
    finally {
      clearTimeout(timeout);
      busy = false;
      if (pending) { clearTimeout(timer); timer = setTimeout(send, pending === body ? delay : 50); }
    }
  }
  addEventListener('online', send);
  addEventListener('pagehide', send);
  return {
    recover(server) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return server;
        const saved = JSON.parse(raw);
        if (Object.keys(server).some(id => id !== '_meta' &&
          (server[id]?.totalSeconds > (saved[id]?.totalSeconds || 0) || server[id]?.playCount > (saved[id]?.playCount || 0))) ||
          Number(server._meta?.updatedAt || 0) > Number(saved._meta?.updatedAt || 0)) {
          localStorage.setItem(key+'.conflict',raw);
          localStorage.removeItem(key);
          showToast('Novější statistiky na serveru. Místní kopie uložena zvlášť.',true);
          return server;
        }
        pending = raw;
        timer = setTimeout(send, 100);
        return saved;
      } catch { return server; }
    },
    save(now) {
      pending = JSON.stringify(state.stats);
      try { localStorage.setItem(key,pending); } catch { warn(); }
      clearTimeout(timer);
      if (now) send(); else timer = setTimeout(send,1000);
    }
  };
})();