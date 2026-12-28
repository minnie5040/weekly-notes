// 서버 없이 쓰는 저장소. 공개 MQTT 중계 서버 두 곳에 같은 내용을 함께 보내서 한 곳이 막혀도 이어진다.
// 내용은 플레이 코드로 만든 키로 암호화한다. 중계 서버는 마지막 값을 최대 이틀 보관한다.
(() => {
  const O = window.NET_OPTS || { urls: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], version: 5 };
  const KEY = /^(?:(?:seats|chat)\/[\w-]{1,40}|state\/g\w{1,8}|meta)$/, KEEP = 2 * 24 * 3600, meta = { fromCache: false, hasPendingWrites: false };
  const enc = new TextEncoder(), dec = new TextDecoder(), wait = ms => new Promise(r => setTimeout(r, ms));
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: meta });
  const split = p => { const a = p.split('/'); return [a[1], a.slice(2).join('/')]; };
  let note = '', room = null;
  const say = t => { if (t !== note) { note = t; dispatchEvent(new CustomEvent('net', { detail: t })); } };

  async function secrets(code) {
    const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('weekly-notes-m5'), iterations: 300000 }, raw, 384));
    return { topic: 'wn5/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('') + '/', key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }

  // 이 브라우저에 마지막 상태를 남겨서, 새로고침하거나 중계 서버가 늦어도 방에서 튕기지 않게 한다
  const CK = 'wn-cache', recall = () => { try { return JSON.parse(localStorage.getItem(CK)) || {}; } catch { return {}; } };
  const remember = r => { clearTimeout(r.saving); r.saving = setTimeout(() => { try {
    const all = { ...recall(), [r.code]: { at: Date.now(), docs: r.docs } };
    localStorage.setItem(CK, JSON.stringify(Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 2))));
  } catch {} }, 300); };

  async function open(code) {
    const { topic, key } = await secrets(code);
    const old = recall()[code], r = { code, docs: old && Date.now() - old.at < KEEP * 1000 && old.docs || {}, subs: new Set(), ready: false, up: 0 }; // docs: 이름 -> {t, v}
    r.view = () => Object.fromEntries(Object.entries(r.docs).filter(([, d]) => d.v !== null).map(([k, d]) => [k, d.v]));
    r.tell = () => { if (r.ready) { const d = r.view(); [...r.subs].forEach(f => f(d)); } };
    r.cached = !!r.docs.meta?.v;
    const take = async (c, name, buf) => {
      const k = name.slice(topic.length); if (!KEY.test(k) || buf.length < 29 || buf.length > 90000) return;
      try {
        const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12), additionalData: enc.encode(k) }, key, buf.slice(12))));
        if (m.v !== null && (typeof m.v !== 'object' || Array.isArray(m.v)) || !(m.t > 0)) return;
        c.seen[k] = Math.max(c.seen[k] || 0, m.t);
        if (m.t <= (r.docs[k]?.t || 0)) return;
        r.docs[k] = { t: m.t, v: m.v }; r.tell(); remember(r); setTimeout(heal, 800 + Math.random() * 1500);
      } catch {}
    };
    const opt = { qos: 1, retain: true, ...(O.version === 5 ? { properties: { messageExpiryInterval: KEEP } } : {}) };
    const seal = async (k, d) => {
      const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(k) }, key, enc.encode(JSON.stringify(d))));
      const msg = new Uint8Array(12 + body.length); msg.set(iv); msg.set(body, 12); return msg;
    };
    // 한쪽 중계 서버에 빠진 내용이 있으면 채워 준다
    const heal = async () => {
      for (const c of r.links) if (c.connected && c.synced) for (const [k, d] of Object.entries(r.docs)) if ((c.seen[k] || 0) < d.t) { c.seen[k] = d.t; c.publish(topic + k, await seal(k, d), opt, () => {}); }
    };
    let subscribed; const first = new Promise(ok => { subscribed = ok; });
    r.links = O.urls.map(u => {
      const c = mqtt.connect(u, { protocolVersion: O.version, clean: true, connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30, clientId: 'wn5-' + crypto.randomUUID().slice(0, 13) });
      let on = false; c.seen = {};
      c.on('connect', () => { c.subscribe(topic + '#', { qos: 1 }, e => { if (!e) { if (!on) { on = true; r.up++; } clearTimeout(r.down); say(''); subscribed(true); setTimeout(() => { c.synced = true; heal(); }, 2500); } }); });
      c.on('close', () => { c.synced = false; c.seen = {}; if (on) { on = false; if (!--r.up) { clearTimeout(r.down); r.down = setTimeout(() => { if (!r.up && room === r) say('연결이 끊겼어요. 다시 연결하는 중이에요. 고른 내용은 그대로 있어요.'); }, 5000); } } });
      c.on('message', (n, b) => take(c, n, new Uint8Array(b))); c.on('error', () => {});
      return c;
    });
    r.stop = () => clearTimeout(r.down) || r.links.forEach(c => c.end(true));
    r.write = async (k, v, must) => {
      const d = { t: Math.max(Date.now(), (r.docs[k]?.t || 0) + 1), v }; r.docs[k] = d; r.tell(); remember(r);
      const msg = await seal(k, d), sent = r.links.map(c => new Promise((ok, no) => c.publish(topic + k, msg, opt, e => e ? no(e) : ok(true))));
      const ok = await Promise.race([Promise.any(sent).catch(() => false), wait(must ? 15000 : 4000)]);
      if (must && !ok) throw { code: 'unavailable' }; // 그 밖에는 다시 연결되면 보낸다
    };
    if (!r.cached && !await Promise.race([first, wait(15000)])) { r.stop(); throw { code: 'unavailable' }; }
    return r;
  }

  const close = () => { room?.stop(); room = null; say(''); };
  async function find(code) { // 방이 있으면 연결해 두고 true
    if (room?.code === code) return true;
    close(); const r = await open(code);
    for (let i = 0; i < 20 && !r.docs.meta?.v; i++) await wait(200);
    if (!r.docs.meta?.v) { r.stop(); return false; }
    if (!r.cached) await wait(400); r.ready = true; room = r; return true;
  }
  const listen = (code, f, bad) => {
    const r = room; if (r?.code !== code) { queueMicrotask(() => bad?.({ code: 'unavailable' })); return () => {}; }
    r.subs.add(f); queueMicrotask(() => r.subs.has(f) && f(r.view()));
    return () => { r.subs.delete(f); if (!r.subs.size && room === r) setTimeout(() => { if (!r.subs.size && room === r) close(); }, 1500); };
  };
  const write = async (p, v) => {
    const [code, k] = split(p);
    if (!k) { close(); const r = await open(code); try { await r.write('meta', v, true); } catch (e) { r.stop(); throw e; } r.ready = true; room = r; return; }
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
    direct: true, doc,
    collection: c => ({
      doc: id => doc(c + '/' + id),
      onSnapshot(f, bad) { const [code, k] = split(c), pre = k + '/'; return listen(code, d => f({ metadata: meta, docs: Object.keys(d).filter(x => x.startsWith(pre)).map(x => snap(x.slice(pre.length), d[x])) }), bad); }
    })
  };
  window.claude = { use: async n => n === 'db' ? db : null };
})();
