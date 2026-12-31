// 함께 만들기 연결. 공개 MQTT 중계 서버 두 곳에 같은 내용을 암호화해서 보낸다. 한 곳이 막혀도 이어진다.
// meta: 제목·항목·디자인(방장), row/<참여자>: 한 줄, img/<사진>/<조각>: 올린 사진
(() => {
  const O = window.NET_OPTS || { urls: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], version: 5 };
  const KEY = /^(?:meta|row\/\w{1,20})$/, IMG = /^img\/([0-9a-f]{20})\/(\d{1,2})$/, KEEP = 2 * 24 * 3600, PART = 60000;
  const enc = new TextEncoder(), dec = new TextDecoder(), wait = ms => new Promise(r => setTimeout(r, ms));
  let lib;
  const load = () => lib ||= window.mqtt ? Promise.resolve() : ['../mqtt.min.js', 'https://cdn.jsdelivr.net/npm/mqtt@5.10.4/dist/mqtt.min.js'].reduce((p, u) => p.catch(() => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = () => window.mqtt ? ok() : no(); s.onerror = () => { s.remove(); no(new Error('연결 파일을 불러오지 못했어요.')); }; document.head.append(s); })), Promise.reject()).catch(e => { lib = null; throw e; });
  async function secrets(code) {
    const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('weekly-notes-sheet-1'), iterations: 200000 }, raw, 384));
    return { topic: 'wns1/' + [...b.slice(32)].map(x => x.toString(16).padStart(2, '0')).join('') + '/', key: await crypto.subtle.importKey('raw', b.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }

  // hooks: doc(키, 값), image(id, blob), refs() -> 방에서 쓰는 사진 id 목록, blob(id), state(연결됨)
  async function open(code, docs, hooks) {
    await load(); const { topic, key } = await secrets(code), parts = {}, have = new Set(); let stopped = false, live = false;
    const seal = async (k, body) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(k) }, key, body)), m = new Uint8Array(12 + c.length); m.set(iv); m.set(c, 12); return m; };
    const unseal = async (k, b) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(k) }, key, b.slice(12)));
    const opt = { qos: 1, retain: true, ...(O.version === 5 ? { properties: { messageExpiryInterval: KEEP } } : {}) };
    const take = async (c, name, buf) => {
      const k = name.slice(topic.length), im = k.match(IMG); if (buf.length < 29 || buf.length > 200000 || !(im || KEY.test(k))) return;
      try {
        if (im) {
          c.seen[k] = 1; const [, id, i] = im; if (have.has(id)) return;
          const b = await unseal(k, buf), h = JSON.parse(dec.decode(b.slice(1, 1 + b[0]))); if (!(h.n > 0 && h.n < 100) || !/^image\/(png|jpeg|webp|gif)$/.test(h.m)) return;
          const p = parts[id] ||= { n: h.n, a: [] }; p.a[+i] = b.slice(1 + b[0]);
          if (p.a.filter(Boolean).length === p.n) { have.add(id); delete parts[id]; hooks.image(id, new Blob(p.a, { type: h.m })); }
          return;
        }
        const m = JSON.parse(dec.decode(await unseal(k, buf))); if (m.v !== null && (typeof m.v !== 'object' || Array.isArray(m.v)) || !(m.t > 0)) return;
        c.seen[k] = Math.max(c.seen[k] || 0, m.t); if (m.t <= (docs[k]?.t || 0)) return;
        docs[k] = { t: m.t, v: m.v }; hooks.doc(k, m.v); later(heal, 800 + Math.random() * 1500);
      } catch {}
    };
    let ht; const later = (f, ms) => { clearTimeout(ht); ht = setTimeout(f, ms); };
    const heal = async () => { for (const c of links) if (c.connected && c.synced) for (const [k, d] of Object.entries(docs)) if ((c.seen[k] || 0) < d.t) { c.seen[k] = d.t; c.publish(topic + k, await seal(k, enc.encode(JSON.stringify(d))), opt, () => {}); } };
    const share = async ids => {
      for (const id of ids) {
        const need = links.filter(c => c.connected && c.synced); if (!need.length || stopped) return;
        const b = await hooks.blob(id); if (!b) continue; have.add(id);
        const bytes = new Uint8Array(await b.arrayBuffer()), n = Math.ceil(bytes.length / PART), head = enc.encode(JSON.stringify({ n, m: b.type }));
        for (let i = 0; i < n; i++) { const k = `img/${id}/${i}`, to = need.filter(c => !c.seen[k]); if (!to.length) continue; const d = bytes.slice(i * PART, (i + 1) * PART), body = new Uint8Array(1 + head.length + d.length); body[0] = head.length; body.set(head, 1); body.set(d, 1 + head.length); const m = await seal(k, body); for (const c of to) { c.seen[k] = 1; await Promise.race([new Promise(r => c.publish(topic + k, m, opt, r)), wait(5000)]); } }
      }
    };
    let first; const ready = new Promise(r => { first = r; });
    const tell = () => { const on = links.some(c => c.connected); if (on !== live) { live = on; hooks.state(on); } };
    const links = O.urls.map(u => {
      const c = window.mqtt.connect(u, { protocolVersion: O.version, clean: true, connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30, clientId: 'wns-' + Math.random().toString(36).slice(2, 14) }); c.seen = {};
      c.on('connect', () => c.subscribe(topic + '#', { qos: 1 }, e => { if (e || stopped) return; first(true); tell(); setTimeout(async () => { if (stopped) return; c.synced = true; await heal(); await share(hooks.refs(true)); setTimeout(() => !stopped && share(hooks.refs(false)), 6000 + Math.random() * 6000); }, 2500); }));
      c.on('close', () => { c.synced = false; c.seen = {}; setTimeout(tell, 4000); }); c.on('message', (n, b) => take(c, n, new Uint8Array(b))); c.on('error', () => {}); return c;
    });
    const stop = () => { stopped = true; links.forEach(c => c.end(true)); };
    if (!await Promise.race([ready, wait(15000)])) { if (!docs.meta) { stop(); throw new Error('연결하지 못했어요. 회사 네트워크에서 막혔을 수 있으니 휴대폰 데이터로 해보세요.'); } }
    return {
      docs, stop, share: () => share(hooks.refs(true)),
      async write(k, v) { const d = { t: Math.max(Date.now(), (docs[k]?.t || 0) + 1), v }; docs[k] = d; const m = await seal(k, enc.encode(JSON.stringify(d))); const ok = await Promise.race([Promise.any(links.filter(c => c.connected).map(c => new Promise((y, n) => c.publish(topic + k, m, opt, e => { if (e) n(e); else { c.seen[k] = Math.max(c.seen[k] || 0, d.t); y(true); } })))).catch(() => false), wait(8000)]); return !!ok; },
      async waitMeta() { for (let i = 0; i < 30 && !docs.meta?.v; i++) await wait(200); if (docs.meta?.v) await wait(700); return docs.meta?.v; }
    };
  }
  window.NET = { open };
})();
