// 게임 페이지가 쓰는 저장소를 이 서버에 연결한다.
(() => {
  const meta = { fromCache: false, hasPendingWrites: false }, rooms = {};
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: meta });
  const split = p => { const a = p.split('/'); return [a[1], a.slice(2).join('/')]; };
  const room = code => rooms[code] ??= { base: {}, v: 0, pend: {}, subs: new Set(), es: null, ready: false };
  const view = r => { const d = { ...r.base }; for (const k in r.pend) { if (r.pend[k].val === null) delete d[k]; else d[k] = r.pend[k].val; } return d; };
  const tell = r => { if (r.ready) { const d = view(r); [...r.subs].forEach(f => f(d)); } };
  const settle = r => { for (const k in r.pend) if (r.pend[k].v && r.v >= r.pend[k].v) delete r.pend[k]; };
  function listen(code, f, bad) {
    const r = room(code); r.subs.add(f);
    if (!r.es) {
      r.es = new EventSource('/api/stream?code=' + code);
      r.es.onmessage = e => { const m = JSON.parse(e.data); r.base = m.docs; r.v = m.v; r.ready = true; settle(r); tell(r); };
      r.es.onerror = () => { if (r.es?.readyState === 2) bad?.({ code: 'unavailable' }); };
    } else if (r.ready) queueMicrotask(() => r.subs.has(f) && f(view(r)));
    return () => { r.subs.delete(f); if (!r.subs.size) { r.es?.close(); delete rooms[code]; } };
  }
  async function post(p, v) {
    const [code, key] = split(p), r = room(code), mine = { val: v, v: 0 };
    if (key) { r.pend[key] = mine; tell(r); }
    try {
      const res = await fetch('/api/doc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p, v }) });
      const b = await res.json(); if (!res.ok) throw { code: b.code === 'invalid_argument' ? 'rejected' : b.code };
      mine.v = b.v; settle(r);
    } catch (e) { if (r.pend[key] === mine) delete r.pend[key]; tell(r); throw e?.code ? e : { code: 'unavailable' }; }
  }
  const doc = p => ({
    id: p.split('/').pop(),
    async get() { const [code] = split(p); const b = await (await fetch('/api/room?code=' + encodeURIComponent(code))).json(); return snap(code, b.exists ? {} : undefined); },
    set: v => post(p, v), delete: () => post(p, null),
    onSnapshot(f, bad) { const [c, k] = split(p); return listen(c, d => f(snap(k, d[k])), bad); }
  });
  const db = {
    doc,
    collection: c => ({
      doc: id => doc(c + '/' + id),
      onSnapshot(f, bad) { const [code, k] = split(c), pre = k + '/'; return listen(code, d => f({ metadata: meta, docs: Object.keys(d).filter(x => x.startsWith(pre)).map(x => snap(x.slice(pre.length), d[x])) }), bad); }
    })
  };
  // 방에 들어와 있는 동안 무료 호스팅이 잠들지 않게 한다
  setInterval(() => { if (Object.keys(rooms).length) fetch('/health').catch(() => {}); }, 5 * 60e3);
  window.claude = { use: async n => n === 'db' ? db : null };
})();
