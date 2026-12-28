// 서버 없이 브라우저끼리 연결하는 저장소.
// 방을 만든 사람(방장)의 브라우저가 기록을 갖고 있고, 나머지는 방장에게 연결한다.
(() => {
  const PRE = 'weekly-notes-m5-', OPTS = window.PEER_OPTS || {}, meta = { fromCache: false, hasPendingWrites: false };
  const KEY = /^(?:(?:seats|chat)\/[\w-]{1,40}|state\/game)$/, wait = ms => new Promise(r => setTimeout(r, ms));
  const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: meta });
  const split = p => { const a = p.split('/'); return [a[1], a.slice(2).join('/')]; };
  const say = t => dispatchEvent(new CustomEvent('net', { detail: t }));
  const HOST = '내가 방장이에요. 이 창을 닫으면 모두의 게임이 멈춰요.', LOST = '방장과 연결이 끊겼어요. 다시 연결하는 중이에요.';
  let room = null; // 한 번에 방 하나

  const openPeer = id => new Promise((ok, no) => {
    const p = id ? new Peer(id, OPTS) : new Peer(OPTS), t = setTimeout(() => { p.destroy(); no({ type: 'timeout' }); }, 12000);
    p.on('open', () => { clearTimeout(t); ok(p); });
    p.on('error', e => { clearTimeout(t); if (!p.open) p.destroy(); no(e); });
    p.on('disconnected', () => setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 2000));
  });
  const connect = (p, code) => new Promise((ok, no) => {
    const c = p.connect(PRE + code, { reliable: true }), t = setTimeout(() => { c.close(); no({ type: 'timeout' }); }, 12000);
    const bad = e => { if (e.type === 'peer-unavailable') { clearTimeout(t); p.off('error', bad); no(e); } };
    p.on('error', bad);
    c.on('open', () => { clearTimeout(t); p.off('error', bad); ok(c); });
  });

  function base(code) {
    const r = { code, docs: {}, pend: {}, subs: new Set(), ready: false, dead: false };
    r.view = () => { const d = { ...r.docs }; for (const k in r.pend) { if (r.pend[k].v === null) delete d[k]; else d[k] = r.pend[k].v; } return d; };
    r.tell = () => { if (r.ready) { const d = r.view(); [...r.subs].forEach(f => f(d)); } };
    return r;
  }

  async function host(code) {
    const r = base(code), store = 'host-' + code, conns = new Set();
    try { r.docs = JSON.parse(ls(store)) || {}; } catch {}
    for (let i = 0; ; i++) { // 새로고침 직후에는 이전 연결이 잠깐 남아 있을 수 있다
      try { r.peer = await openPeer(PRE + code); break; } catch (e) { if (e.type !== 'unavailable-id' || i >= 4) throw e; await wait(1500); }
    }
    ls(store, JSON.stringify(r.docs)); ls('host-last', code);
    const apply = (k, v) => {
      if (!KEY.test(k) || v !== null && (typeof v !== 'object' || Array.isArray(v)) || JSON.stringify(v).length > 60000) return false;
      if (v !== null && !(k in r.docs) && Object.keys(r.docs).length >= 60) return false;
      r.docs = { ...r.docs }; if (v === null) delete r.docs[k]; else r.docs[k] = v;
      ls(store, JSON.stringify(r.docs));
      const m = { docs: r.docs }; conns.forEach(c => c.open && c.send(m)); r.tell(); return true;
    };
    r.peer.on('connection', c => {
      c.on('open', () => { conns.add(c); c.send({ docs: r.docs }); });
      c.on('data', m => { if (!m) return; if (m.ping) return c.send({ pong: 1 }); if (typeof m.k === 'string') { const ok = apply(m.k, m.v ?? null); c.send({ ack: m.n, ok }); } });
      const gone = () => conns.delete(c); c.on('close', gone); c.on('error', gone);
    });
    r.write = async (k, v) => { if (!apply(k, v)) throw { code: 'rejected' }; };
    r.stop = () => { r.dead = true; r.peer.destroy(); };
    r.ready = true; say(HOST); return r;
  }

  async function guest(code) {
    const r = base(code), jobs = new Map(); let n = 0, conn, miss = 0, busy = false;
    r.peer = await openPeer();
    const attach = c => {
      conn = c; miss = 0;
      c.on('data', m => {
        miss = 0; if (!m || r.dead) return;
        if (m.docs) { r.docs = m.docs; r.ready = true; r.tell(); }
        if (m.ack && jobs.has(m.ack)) { const j = jobs.get(m.ack); jobs.delete(m.ack); clearTimeout(j.t); if (r.pend[j.k] === j) delete r.pend[j.k]; r.tell(); m.ok ? j.ok() : j.no({ code: 'rejected' }); }
      });
      c.on('close', again); jobs.forEach((j, id) => c.send({ k: j.k, v: j.v, n: id })); say('');
    };
    async function again() {
      if (busy || r.dead) return; busy = true; say(LOST); try { conn.close(); } catch {}
      while (!r.dead) {
        try { if (r.peer.destroyed) r.peer = await openPeer(); const c = await connect(r.peer, code); busy = false; if (r.dead) c.close(); else attach(c); return; } catch { await wait(3000); }
      }
    }
    try { attach(await connect(r.peer, code)); } catch (e) { r.peer.destroy(); throw e; }
    const beat = setInterval(() => { if (busy) return; if (++miss > 4) return again(); try { conn.send({ ping: 1 }); } catch {} }, 5000);
    r.write = (k, v) => new Promise((ok, no) => {
      const j = { k, v, ok, no }, id = ++n; r.pend[k] = j; jobs.set(id, j); r.tell();
      j.t = setTimeout(() => { jobs.delete(id); if (r.pend[k] === j) delete r.pend[k]; r.tell(); no({ code: 'unavailable' }); }, 20000);
      if (!busy) try { conn.send({ k, v, n: id }); } catch {}
    });
    r.stop = () => { r.dead = true; clearInterval(beat); r.peer.destroy(); };
    return r;
  }

  const close = () => { room?.stop(); room = null; say(''); };
  async function find(code) { // 방이 있으면 연결해 두고 true
    if (room?.code === code) return true;
    close();
    if (ls('host-' + code)) { try { room = await host(code); return true; } catch (e) { if (e.type !== 'unavailable-id') throw e; } }
    try { room = await guest(code); return true; } catch (e) { if (e.type === 'peer-unavailable') return false; throw e; }
  }
  const listen = (code, f, bad) => {
    const r = room; if (r?.code !== code) { queueMicrotask(() => bad?.({ code: 'unavailable' })); return () => {}; }
    r.subs.add(f); if (r.ready) queueMicrotask(() => r.subs.has(f) && f(r.view()));
    return () => { r.subs.delete(f); if (!r.subs.size && room === r) setTimeout(() => { if (!r.subs.size && room === r) close(); }, 1500); };
  };
  const write = async (p, v) => {
    const [code, k] = split(p);
    if (!k) { close(); const old = ls('host-last'); if (old && old !== code) try { localStorage.removeItem('host-' + old); } catch {} room = await host(code); return; }
    if (room?.code !== code) throw { code: 'unavailable' };
    return room.write(k, v);
  };
  const doc = p => ({
    id: p.split('/').pop(),
    async get() { const [code] = split(p); return snap(code, await find(code) ? {} : undefined); },
    set: v => write(p, v), delete: () => write(p, null),
    onSnapshot(f, bad) { const [c, k] = split(p); return listen(c, d => f(snap(k, d[k])), bad); }
  });
  const db = {
    direct: true,
    doc,
    collection: c => ({
      doc: id => doc(c + '/' + id),
      onSnapshot(f, bad) { const [code, k] = split(c), pre = k + '/'; return listen(code, d => f({ metadata: meta, docs: Object.keys(d).filter(x => x.startsWith(pre)).map(x => snap(x.slice(pre.length), d[x])) }), bad); }
    })
  };
  window.claude = { use: async n => n === 'db' ? db : null };
})();
