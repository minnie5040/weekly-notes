// 화면과 편집. 시트 하나가 취향표 하나다. cols: 항목(작품), rows: 사람, rows[i].c[항목 id]: 고른 캐릭터
(() => {
  const MIN = 4, MAX = 13, PEOPLE = 30, ROOM = 15, GIF = 5e6, GIFROOM = 1.2e6;
  const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  const clone = o => JSON.parse(JSON.stringify(o)), L = i => i < 26 ? String.fromCharCode(65 + i) : 'A' + String.fromCharCode(39 + i), num = (v, a, b, d) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;
  const eul = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return w + (c >= 0 && c < 11172 ? (c % 28 ? '을' : '를') : '을(를)'); };
  const FONTS = { '': ['기본 고딕', 'inherit'], serif: ['명조', '"Nanum Myeongjo",Batang,serif', 'Nanum+Myeongjo:wght@400;700;800'], jua: ['주아체', 'Jua,sans-serif', 'Jua'], gaegu: ['개구체', 'Gaegu,cursive', 'Gaegu:wght@400;700'] };
  const ST = { font: '', fw: 600, fs: 20, tc: '#2f3336', bg: '#ffffff', bgi: '', ink: '#2f3336', line: '#d9dbdd', bw: 0, ch: 130, hv: 220, cap: 1 };
  const newCol = (name = '') => ({ id: uid(), name, src: null, rep: {} });
  const newSheet = () => ({ id: uid(), kind: 'solo', title: 'XX 취향표', st: { ...ST }, cols: Array.from({ length: MIN }, () => newCol()), rows: [{ id: uid(), n: '나', c: {} }] });

  /* ---------- 저장 ---------- */
  const mem = { kv: {}, img: {} };
  const dbp = new Promise(r => { try { const q = indexedDB.open('sheet-notes', 1); q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('img'); }; q.onsuccess = () => r(q.result); q.onerror = q.onblocked = () => r(null); } catch { r(null); } });
  const idb = async (s, m, ...a) => { const d = await dbp; if (!d) { if (m === 'get') return mem[s][a[0]]; if (m === 'put') mem[s][a[1]] = a[0]; return; } return new Promise((ok, no) => { const t = d.transaction(s, m === 'get' ? 'readonly' : 'readwrite'), q = t.objectStore(s)[m](...a); if (m === 'get') { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); } else { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); } }); };
  let S = { sheets: [newSheet()], cur: 0, view: 0, zoom: 100, nick: '', op: 0 }, sel = { k: 'title' }, room = null, net = '', cover = false, undo = [], saveT, clip = null, ui = { q: '', find: '', tol: 32 };
  const sh = () => S.sheets[S.cur], isRoom = () => sh().kind === 'room', host = () => !isRoom() || sh().host === sh().me, mine = r => !isRoom() || r?.id === sh().me;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 300); };
  const flush = () => idb('kv', 'put', clone(S), 'state').catch(() => say('저장 공간이 부족해요. 백업 파일을 저장해 두세요.'));
  addEventListener('pagehide', flush);
  let msgT; const say = (t, keep) => { $('msg').textContent = t; clearTimeout(msgT); if (!keep) msgT = setTimeout(() => { $('msg').textContent = isRoom() ? net : '이 브라우저에 저장됨'; }, 6000); };

  /* ---------- 사진 ---------- */
  const urls = {}, loading = {};
  const pic = ref => { if (!ref) return ''; if (!ref.startsWith('i:')) return /^https:\/\//.test(ref) ? ref : ''; const id = ref.slice(2); if (urls[id]) return urls[id]; loading[id] ||= idb('img', 'get', id).then(b => { if (b) { urls[id] = URL.createObjectURL(b); grid(); } }).catch(() => {}).finally(() => delete loading[id]); return ''; };
  async function keep(b) { const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 20); await idb('img', 'put', b, h); urls[h] ||= URL.createObjectURL(b); return 'i:' + h; }
  async function blobOf(ref) { if (ref.startsWith('i:')) { const b = await idb('img', 'get', ref.slice(2)); if (!b) throw new Error('사진이 아직 도착하지 않았어요.'); return b; } const r = await fetch(ref, { referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('사진을 받지 못했어요.'); return r.blob(); }
  async function take(b, side = 640) { // 올린 사진을 줄여서 보관. 움직이는 GIF는 원본 그대로
    if (!/^image\//.test(b.type)) throw new Error('사진 파일만 넣을 수 있어요.');
    if (b.type === 'image/gif') { const lim = isRoom() ? GIFROOM : GIF; if (b.size > lim) throw new Error(`GIF는 ${lim / 1e6}MB까지 넣을 수 있어요.`); return keep(b); }
    let m; try { m = await createImageBitmap(b); } catch { throw new Error('열 수 없는 사진이에요.'); }
    const k = Math.min(1, side / Math.max(m.width, m.height)), c = document.createElement('canvas'); c.width = Math.max(1, m.width * k); c.height = Math.max(1, m.height * k); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
    return keep(await new Promise(r => c.toBlob(r, 'image/webp', .86)));
  }
  const shown = (col, c) => { const r = c?.n && col.rep?.[c.n]; return r && r.t > (c.t || 0) ? r.img : c?.img || ''; };
  const grey = c => c?.bw === 1 || (c?.bw !== 0 && !!sh().st.bw);

  /* ---------- 바꾸기, 되돌리기, 보내기 ---------- */
  const metaOf = s => ({ title: s.title, st: s.st, cols: s.cols, host: s.host, v: 1 }), rowOf = (s, id) => { const r = s.rows.find(x => x.id === id); return r && { n: r.n, c: r.c, o: r.o }; };
  function edit(fn, key, quiet) {
    const s = sh(), before = clone(s), now = Date.now(), last = undo.at(-1); fn(s);
    if (JSON.stringify(s) === JSON.stringify(before)) return;
    if (!(key && last?.key === key && last.id === s.id && now - last.at < 1200)) { undo.push({ id: s.id, key, at: now, s: before }); if (undo.length > 60) undo.shift(); } else last.at = now;
    push(s, before); save(); grid(); if (!quiet) panel();
  }
  const pend = {}; function send(k, v) { clearTimeout(pend[k]); pend[k] = setTimeout(async () => { delete pend[k]; const r = room; if (!r) return; const ok = await r.write(k, v()); if (!ok && room === r) say('연결이 불안정해요. 다시 연결되면 보내요.'); r.share(); }, 350); }
  function push(s, b) {
    if (s.kind !== 'room') return; const df = (x, y) => JSON.stringify(x) !== JSON.stringify(y);
    if (s.host === s.me) { if (df(metaOf(s), metaOf(b))) send('meta', () => metaOf(s)); for (const r of b.rows) if (!s.rows.some(x => x.id === r.id)) send('row/' + r.id, () => null); }
    if (df(rowOf(s, s.me), rowOf(b, s.me)) && rowOf(s, s.me)) send('row/' + s.me, () => rowOf(s, s.me));
  }
  function back() {
    const i = undo.findLastIndex(u => u.id === sh().id); if (i < 0) return say('되돌릴 내용이 없어요.'); const [u] = undo.splice(i, 1), s = sh(), b = clone(s);
    if (s.kind === 'solo') Object.assign(s, u.s); else { if (host()) Object.assign(s, { title: u.s.title, st: u.s.st, cols: u.s.cols }); const r = u.s.rows.find(x => x.id === s.me), k = s.rows.findIndex(x => x.id === s.me); if (r && k >= 0) s.rows[k] = { ...clone(r), o: s.rows[k].o }; }
    push(s, b); save(); fix(); all();
  }

  /* ---------- 함께 만들기 ---------- */
  const safeRef = r => typeof r === 'string' && (/^i:[0-9a-f]{20}$/.test(r) || /^https:\/\/[^\s"'<>]+$/.test(r)) ? r : '', color = (c, d) => /^#[0-9a-f]{6}$/i.test(c) ? c : d, txt = (s, n) => String(s ?? '').slice(0, n);
  const cleanCell = c => c && typeof c === 'object' ? { n: txt(c.n, 40), img: safeRef(c.img), ...(safeRef(c.org) ? { org: c.org } : {}), ...(color(c.bg) ? { bg: c.bg } : {}), z: num(c.z, 30, 300, 100), x: num(c.x, -100, 100, 0), y: num(c.y, -100, 100, 0), ...(c.bw === 0 || c.bw === 1 ? { bw: c.bw } : {}), t: num(c.t, 0, 9e15, 0) } : undefined;
  const cleanCells = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => /^\w{1,12}$/.test(k)).slice(0, 40).map(([k, c]) => [k, cleanCell(c)]).filter(x => x[1]));
  const cleanSt = s => { s = { ...ST, ...(s || {}) }; return { font: FONTS[s.font] ? s.font : '', fw: num(s.fw, 100, 900, 600), fs: num(s.fs, 12, 48, 20), tc: color(s.tc, ST.tc), bg: color(s.bg, ST.bg), bgi: safeRef(s.bgi), ink: color(s.ink, ST.ink), line: color(s.line, ST.line), bw: s.bw ? 1 : 0, ch: num(s.ch, 70, 260, 130), hv: num(s.hv, 100, 400, 220), cap: s.cap ? 1 : 0 }; };
  const cleanCols = a => (Array.isArray(a) ? a : []).slice(0, MAX).filter(c => /^\w{1,12}$/.test(c?.id)).map(c => ({ id: c.id, name: txt(c.name, 40), src: c.src && ['al', 'fd', 'tv'].includes(c.src.t) && /^[\w-]{1,60}$/.test(c.src.id) ? { t: c.src.t, id: c.src.t === 'fd' ? String(c.src.id) : +c.src.id, name: txt(c.src.name, 60) } : null, rep: Object.fromEntries(Object.entries(c.rep || {}).slice(0, 60).filter(([, v]) => safeRef(v?.img)).map(([k, v]) => [txt(k, 40), { img: v.img, t: num(v.t, 0, 9e15, 0) }])) }));
  function apply(s, k, v) {
    if (k === 'meta') { if (v) Object.assign(s, { title: txt(v.title, 60), st: cleanSt(v.st), cols: cleanCols(v.cols), host: txt(v.host, 20) }); return; }
    const id = k.slice(4), i = s.rows.findIndex(r => r.id === id);
    if (!v) { if (i >= 0) s.rows.splice(i, 1); if (id === s.me) s.out = 1; return; }
    const r = { id, n: txt(v.n, 20), c: cleanCells(v.c), o: num(v.o, 0, 9e15, 0) }; if (i >= 0) s.rows[i] = r; else s.rows.push(r); s.rows.sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  }
  const refsOf = (s, own) => { const o = new Set(), add = r => r?.startsWith('i:') && o.add(r.slice(2)); if (!own || s.host === s.me) { add(s.st.bgi); s.cols.forEach(c => Object.values(c.rep || {}).forEach(r => add(r.img))); } s.rows.forEach(r => { if (!own || r.id === s.me) Object.values(r.c).forEach(c => add(c.img)); }); return [...o]; };
  function hooks(s) { return {
    doc(k, v) { if (k.startsWith('row/') && pend[k]) return; apply(s, k, v); save(); if (s === sh()) { fix(); grid(); const a = document.activeElement; if (!$('side').contains(a) || a.tagName === 'BUTTON') panel(); if (s.out) say('방장이 내 줄을 지웠어요.'); } },
    async image(id, b) { await idb('img', 'put', b, id).catch(() => {}); urls[id] ||= URL.createObjectURL(b); grid(); },
    refs: own => refsOf(s, own), blob: id => idb('img', 'get', id), state(on) { net = on ? '함께 만드는 중 · 연결됨' : '연결이 끊겼어요. 다시 연결하는 중이에요.'; if (s === sh()) say(net, 1); } }; }
  let joining = 0;
  async function enter() { // 지금 시트가 함께 만드는 방이면 연결한다
    const tick = ++joining; room?.stop(); room = null; const s = sh(); clearTimeout(nt); nt = setTimeout(() => s === sh() && renew(s), 5000); if (s.kind !== 'room') { say('이 브라우저에 저장됨', 1); return; }
    net = '연결하는 중'; say(net, 1); s.docs ||= {}; const docs = Object.fromEntries(Object.entries(s.docs).map(([k, d]) => [k, d]));
    try { const r = await NET.open(s.code, docs, hooks(s)); if (tick !== joining) return r.stop(); room = r; s.docs = r.docs; } catch (e) { if (tick === joining) { net = e.message || '연결하지 못했어요.'; say(net, 1); } }
  }
  const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', busy = (b, t) => { const e = $('shmsg'); if (e) e.textContent = t; document.querySelectorAll('#side [data-a=make],#side [data-a=join]').forEach(x => { x.disabled = b; }); };
  async function make() {
    const nick = $('nick').value.trim(); if (!nick) return busy(false, '닉네임을 먼저 써 주세요.');
    const base = sh(), me = uid(), code = [...crypto.getRandomValues(new Uint32Array(10))].map(n => CODE[n % CODE.length]).join(''), s = clone({ ...base, id: uid(), kind: 'room', code, me, host: me, docs: {}, rows: [{ ...(base.rows[0] || { c: {} }), id: me, n: nick, o: Date.now() }] });
    S.nick = nick; busy(true, '방을 만드는 중이에요.');
    try { const r = await NET.open(code, s.docs, hooks(s)); if (!await r.write('meta', metaOf(s))) { r.stop(); throw new Error('방을 만들지 못했어요. 잠시 뒤에 다시 해보세요.'); } await r.write('row/' + me, rowOf(s, me)); joining++; room?.stop(); room = r; s.docs = r.docs; setTimeout(() => r.share(), 3000); S.sheets.push(s); S.cur = S.sheets.length - 1; sel = { k: 'share' }; net = '함께 만드는 중 · 연결됨'; save(); all(); say(net, 1); } catch (e) { busy(false, e.message); }
  }
  async function join() {
    const nick = $('nick').value.trim(), code = $('codein').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!nick) return busy(false, '닉네임을 먼저 써 주세요.'); if (code.length !== 10) return busy(false, '초대 코드는 10자리예요.');
    const old = S.sheets.findIndex(x => x.code === code && !x.out); if (old >= 0) { S.cur = old; sel = { k: 'title' }; all(); return enter(); }
    S.nick = nick; busy(true, '방을 찾는 중이에요.'); const s = { id: uid(), kind: 'room', code, me: uid(), host: '', title: '', st: { ...ST }, cols: [], rows: [], docs: {} };
    try { const r = await NET.open(code, s.docs, hooks(s)); if (!await r.waitMeta()) { r.stop(); throw new Error('방을 찾지 못했어요. 코드를 확인하거나, 방장이 방을 연 상태에서 다시 해보세요.'); }
      if (s.rows.length >= ROOM) { r.stop(); throw new Error(`이 방은 ${ROOM}명이 다 찼어요.`); }
      const row = { id: s.me, n: nick, c: {}, o: Date.now() }; s.rows.push(row); await r.write('row/' + s.me, rowOf(s, s.me)); joining++; room?.stop(); room = r; s.docs = r.docs; S.sheets = S.sheets.filter(x => !(x.code === code && x.out)); S.sheets.push(s); S.cur = S.sheets.length - 1; sel = { k: 'title' }; net = '함께 만드는 중 · 연결됨'; save(); all(); say(net, 1);
    } catch (e) { busy(false, e.message); }
  }

  /* ---------- 캐릭터 목록 ---------- */
  const lists = {}, lkey = s => s ? s.t + ':' + s.id : '';
  async function fetchList(src, more) {
    const k = lkey(src), l = lists[k] ||= { list: [], next: 0, on: false }; if (l.on || (l.done && !more)) return; l.on = true; l.err = ''; drawList();
    if (!l.done) try { const c = await idb('kv', 'get', 'list5:' + k); if (c && Date.now() - c.at < 7 * 864e5) { Object.assign(l, { list: c.list, next: c.next, done: true, on: false }); rename(src, l.list); return drawList(); } } catch {}
    try { let pages = more ? 2 : 3; do { const r = await DATA.chars(src, l.next); const has = new Set(l.list.map(x => x.alt + x.img)); l.list.push(...r.list.filter(x => !has.has(x.alt + x.img))); l.next = r.next; l.done = true; rename(src, r.list); drawList(); } while (l.next && --pages > 0); if (!l.list.length) l.err = '정리된 목록이 없는 작품이에요. 위에서 캐릭터 이름으로 찾거나 사진을 직접 넣어 주세요.'; } catch (e) { l.err = /fetch/i.test(e.message) ? '캐릭터를 불러오지 못했어요. 짧은 시간에 많이 찾으면 잠시 막히니 1분 뒤에 다시 해보세요. 계속 안 되면 네트워크에서 막힌 걸 수 있어요.' : e.message; }
    if (l.done && l.list.length && !l.err) idb('kv', 'put', { at: Date.now(), list: l.list, next: l.next }, 'list5:' + k).catch(() => {});
    l.on = false; drawList();
  }
  function rename(src, list) { // 예전 자동 이름으로 등록된 칸을 한국 공식 이름으로 바꾼다. 직접 고친 이름은 그대로 둔다
    const s = sh(), b = clone(s), to = {}; list.forEach(x => x.old?.forEach(o => { to[o] ||= x; }));
    s.cols.forEach(col => { if (lkey(col.src) !== lkey(src)) return; s.rows.forEach(r => { const c = r.c[col.id], x = c && to[c.n]; if (x && mine(r)) c.n = x.n; }); if (host()) Object.keys(col.rep || {}).forEach(k => { if (to[k]) { col.rep[to[k].n] ||= col.rep[k]; delete col.rep[k]; } }); });
    if (JSON.stringify(s) !== JSON.stringify(b)) { push(s, b); save(); grid(); }
  }
  const NAMES = 1; let nt; // 이름표가 바뀌면 이 숫자를 올린다. 내 칸의 옛 자동 이름을 천천히(요청 제한 때문에) 바꾼다
  async function renew(s = sh()) {
    clearTimeout(nt); if (s.names === NAMES) return;
    const own = s.kind === 'room' ? s.rows.filter(r => r.id === s.me) : s.rows, col = s.cols.find(c => c.src?.t === 'al' && !lists[lkey(c.src)]?.done && !lists[lkey(c.src)]?.err && own.some(r => r.c[c.id]?.n));
    if (!col) { if (s.rows.length && s.cols.length && !s.cols.some(c => lists[lkey(c.src)]?.err)) { s.names = NAMES; save(); } return; }
    await fetchList(col.src); if (s === sh()) nt = setTimeout(() => s === sh() && renew(s), 7000);
  }
  const users = (col, f) => sh().rows.filter(r => r.c[col.id] && f(r.c[col.id]));
  function drawList() {
    const box = $('chars'); if (!box) return; const col = sh().cols[sel.c]; if (!col?.src) return; const l = lists[lkey(col.src)] || { list: [], on: true }, q = ui.find.trim().toLowerCase(), cur = sel.k === 'cell' ? sh().rows[sel.r]?.c[col.id]?.n : '';
    const hit = l.list.map((x, i) => [x, i]).filter(([x]) => !q || (x.n + ' ' + x.alt).toLowerCase().includes(q)), top = box.scrollTop;
    box.innerHTML = hit.map(([x, i]) => { const n = users(col, c => c.n === x.n).length; return `<button data-a="char" data-i="${i}" class="${cur === x.n ? 'on' : ''}" data-img="${esc(x.img)}"><b>${esc(x.n)}</b>${n ? `<small>${n}명</small>` : ''}</button>`; }).join('') + (l.on ? '<p>캐릭터 불러오는 중</p>' : l.err ? `<p>${esc(l.err)}</p><button data-a="retry"><b>다시 불러오기</b></button>` : !hit.length ? '<p>찾는 이름이 목록에 없어요.</p>' : '') + (q && !l.on && col.src.t !== 'tv' && hit.length < 3 ? `<button data-a="look"><b>‘${esc(ui.find.trim())}’ 더 찾아보기</b></button>` : '') + (l.next && !l.on ? '<button data-a="more"><b>더 불러오기</b></button>' : ''); box.scrollTop = top;
    $('names').innerHTML = l.list.slice(0, 300).map(x => `<option value="${esc(x.n)}">`).join('');
  }
  let sq = 0; async function find() {
    const q = $('work').value.trim(), box = $('works'); if (!q) return; ui.q = q; const t = ++sq; box.innerHTML = '<p>찾는 중</p>';
    try { const r = await DATA.search(q); if (t !== sq || !$('works')) return; ui.found = r; $('works').innerHTML = r.map((x, i) => `<button data-a="work" data-i="${i}"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></button>`).join('') || '<p>찾은 작품이 없어요. 영어나 일본어 제목으로도 해보세요.</p>'; } catch (e) { if (t === sq && $('works')) $('works').innerHTML = `<p>${esc(/fetch/i.test(e.message) ? '연결하지 못했어요. 회사 네트워크에서 막혔을 수 있어요.' : e.message)}</p>`; }
  }

  /* ---------- 표 ---------- */
  const tag = r => { const p = pic(r); return p ? `<img src="${esc(p)}" alt="" referrerpolicy="no-referrer" draggable="false">` : ''; };
  function grid() {
    if (cover) return decoy(); const s = sh(), st = s.st, P = S.view, W = P ? st.ch : 112, n = s.cols.length, tot = Math.max(14, n + 1), filler = Math.max(6, 24 - s.rows.length), on = k => sel.k === k;
    const F = FONTS[st.font]; if (F[2] && !document.querySelector(`link[data-f="${st.font}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.f = st.font; l.href = `https://fonts.googleapis.com/css2?family=${F[2]}&display=swap`; document.head.append(l); }
    let h = `<div id="bgd"></div><table style="--bl:${st.line};--bi:${st.ink};--ch:${st.ch}px"><colgroup><col style="width:36px"><col style="width:96px">${Array.from({ length: tot - 1 }, (_, i) => `<col style="width:${i < n ? W : 80}px">`).join('')}</colgroup><thead><tr><th></th>${Array.from({ length: tot }, (_, i) => `<th class="${sel.c === i - 1 && (on('cell') || on('col')) || (on('row') && !i) ? 'on' : ''}">${L(i)}</th>`).join('')}</tr></thead><tbody>`;
    const pad = tot > n + 1 ? `<td data-k="none"></td>`.repeat(tot - n - 1) : '';
    h += `<tr><th>1</th><td colspan="${n + 1}" class="b t${on('title') ? ' sel' : ''}" data-k="title" style="font-weight:${st.fw};font-size:${st.fs}px;line-height:1.3;font-family:${esc(F[1])};color:${st.tc}">${esc(s.title) || '&nbsp;'}</td>${pad}</tr>`;
    h += `<tr><th class="${on('col') ? 'on' : ''}">2</th><td class="b h" data-k="title">이름</td>${s.cols.map((c, i) => `<td class="b h${c.name ? '' : ' no'}${on('col') && sel.c === i ? ' sel' : ''}" data-k="col" data-c="${i}" title="${esc(c.name)}">${esc(c.name) || '항목' + (i + 1)}</td>`).join('')}${pad}</tr>`;
    s.rows.forEach((r, ri) => {
      h += `<tr><th class="${(on('cell') || on('row')) && sel.r === ri ? 'on' : ''}">${ri + 3}</th><td class="b${P ? ' p pn' : ''} c${on('row') && sel.r === ri ? ' sel' : ''}" data-k="row" data-r="${ri}"${isRoom() && mine(r) ? ' style="font-weight:600"' : ''}>${esc(r.n)}</td>${s.cols.map((c, i) => {
        const x = r.c[c.id], im = x ? shown(c, x) : '', g = x && grey(x), cls = `b c${P ? ' p' : ''}${on('cell') && sel.r === ri && sel.c === i ? ' sel' : ''}`, bg = x?.bg ? ` style="background:${x.bg}"` : '', at = `data-k="cell" data-r="${ri}" data-c="${i}"${im ? ` data-img="${esc(im)}" data-g="${g ? 1 : 0}" data-bg="${x.bg || ''}"` : ''}`;
        const nm = x ? esc(x.n) || (im && !P ? '이름 없음' : '') : ''; if (!P) return `<td class="${cls}${x && !x.n ? ' no' : ''}"${bg} ${at}>${nm}</td>`;
        return `<td class="${cls}"${bg} ${at}><div class="f"${st.cap ? '' : ' style="height:calc(var(--ch) - 8px)"'}>${im ? tag(im).replace('<img ', `<img class="${g ? 'bw' : ''}" style="transform:translate(${x.x || 0}%,${x.y || 0}%) scale(${(x.z || 100) / 100})" `) : ''}</div>${st.cap || !im ? `<span>${nm}</span>` : ''}</td>`; }).join('')}${pad}</tr>`; });
    for (let i = 0; i < filler; i++) h += `<tr><th>${s.rows.length + 3 + i}</th>${'<td data-k="none"></td>'.repeat(tot)}</tr>`;
    $('grid').innerHTML = h + '</tbody></table>'; $('grid').style.zoom = S.zoom / 100;
    const tb = $('grid').querySelector('tbody'), a = tb.rows[0].cells[1], b = tb.rows[s.rows.length + 1].cells[n + 1], d = $('bgd').style, u = pic(st.bgi); d.left = a.offsetLeft + 'px'; d.top = a.offsetTop + 'px'; d.width = b.offsetLeft + b.offsetWidth - a.offsetLeft + 'px'; d.height = b.offsetTop + b.offsetHeight - a.offsetTop + 'px'; d.backgroundColor = st.bg; d.backgroundImage = u ? `url("${u}")` : '';
    $('cnt').textContent = `사람 ${s.rows.length}/${isRoom() ? ROOM : PEOPLE} · 항목 ${n}/${MAX}`; $('view').textContent = S.view ? '사진 접기' : '사진 펼치기'; $('view').setAttribute('aria-pressed', !!S.view); $('undo').disabled = !undo.some(x => x.id === s.id);
    const e = $('fx'); if (document.activeElement !== e) { e.value = value(); e.disabled = !can(); } $('ref').textContent = addr();
  }
  const addr = () => sel.k === 'cell' ? L(sel.c + 1) + (sel.r + 3) : sel.k === 'col' ? L(sel.c + 1) + 2 : sel.k === 'row' ? 'A' + (sel.r + 3) : 'A1';
  const cell = () => sel.k === 'cell' ? sh().rows[sel.r]?.c[sh().cols[sel.c]?.id] : null;
  const value = () => sel.k === 'cell' ? cell()?.n || '' : sel.k === 'col' ? sh().cols[sel.c]?.name || '' : sel.k === 'row' ? sh().rows[sel.r]?.n || '' : sh().title;
  const can = () => sel.k === 'cell' || sel.k === 'row' ? mine(sh().rows[sel.r]) : host();
  function fix() { const s = sh(); if ((sel.k === 'cell' || sel.k === 'col') && !s.cols[sel.c] || (sel.k === 'cell' || sel.k === 'row') && !s.rows[sel.r]) sel = { k: 'title' }; }
  const tabs = () => { $('tabs').innerHTML = S.sheets.map((s, i) => `<button data-a="tab" data-i="${i}" class="${i === S.cur ? 'on' : ''}" title="${esc(s.title)}">Sheet${i + 1}${s.kind === 'room' ? ' (공유)' : ''}</button>`).join('') + '<button data-a="newsheet" aria-label="새 시트">+</button>'; };
  const all = () => { tabs(); grid(); panel(); };
  function go(n) { const k = sel.k + sel.r + '.' + sel.c; sel = n; if (k !== n.k + n.r + '.' + n.c) { ui.find = ''; } grid(); panel(); }

  /* 가림막: Esc */
  const FAKE = [['번호', '업무', '담당', '시작', '마감', '진행'], ...['주간 회의 자료 정리', '거래처 연락처 갱신', '3분기 비용 집계', '비품 신청 내역 확인', '교육 일정 취합', '계약서 보관함 정리', '월간 보고 초안', '회의실 예약 현황', '문의 내역 분류', '재고 수량 대조', '공지 문안 검토'].map((t, i) => [i + 1, t, ['총무', '운영', '기획'][i % 3], `${1 + i % 9}일`, `${10 + i * 2 % 18}일`, ['완료', '진행', '대기'][i * 2 % 3]])];
  function decoy() { const w = [60, 190, 80, 80, 80, 80]; $('grid').innerHTML = `<table><colgroup><col style="width:36px">${Array.from({ length: 14 }, (_, i) => `<col style="width:${w[i] || 80}px">`).join('')}</colgroup><thead><tr><th></th>${Array.from({ length: 14 }, (_, i) => `<th>${L(i)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: 34 }, (_, r) => `<tr><th>${r + 1}</th>${Array.from({ length: 14 }, (_, c) => `<td${r ? '' : ' class="h"'}>${esc(FAKE[r]?.[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`; $('fx').value = ''; $('ref').textContent = 'A1'; $('cnt').textContent = ''; }
  function toggleCover() { cover = !cover; document.body.classList.toggle('cover', cover); hide(); document.activeElement?.blur?.(); if (cover) { $('msg').textContent = '준비'; clearTimeout(msgT); grid(); } else { all(); say(isRoom() ? net : '이 브라우저에 저장됨', 1); } }

  /* ---------- 옆 편집창 ---------- */
  const range = (l, p, v, a, b, u = '%', s = 1) => `<div class="row"><label for="r-${p}">${l}</label><input type="range" id="r-${p}" data-p="${p}" min="${a}" max="${b}" step="${s}" value="${v}"><output>${v}${u}</output></div>`;
  const search = t => `<div class="row"><input id="work" placeholder="작품 이름 (예: 주술회전, 원신)" value="${esc(ui.q)}" aria-label="작품 이름"><button class="btn" data-a="find">${t}</button></div><div class="list" id="works"><p>애니, 만화, 웹툰, 게임, 드라마를 찾을 수 있어요. 안 나오면 팬덤 위키 주소를 넣어 보세요.</p></div>`;
  const gallery = (col, act) => { const m = new Map(); sh().rows.forEach(r => { const c = r.c[col.id], im = c && shown(col, c); if (!im) return; const g = m.get(im) || { n: 0, names: new Set() }; g.n++; g.names.add(c.n || '이름 없음'); m.set(im, g); }); return [...m].map(([im, g], i) => `<button data-a="${act}" data-img="${esc(im)}" data-n="${esc([...g.names][0])}"><b>${esc([...g.names].join(', '))}</b><small>${g.n}명</small></button>`).join(''); };
  function panel() {
    const s = sh(), st = s.st, p = $('side'), top = p.scrollTop, same = p.dataset.k === s.id + sel.k + sel.r + '.' + sel.c; let h = '';
    if (sel.k === 'share') h = sharePanel();
    else if (sel.k === 'cell') {
      const col = s.cols[sel.c], r = s.rows[sel.r], c = r.c[col.id], im = c && shown(col, c), ok = mine(r);
      h = `<h2>${esc(r.n)} · ${esc(col.name || '항목' + (sel.c + 1))}</h2>`;
      if (!ok) h += `<p>${c ? esc(eul(c.n || '이름 없는 사진')) + ' 골랐어요.' : '아직 고르지 않았어요.'} 다른 사람의 칸은 볼 수만 있어요.</p>${im && host() && c.n ? `<button class="btn" data-a="repone" data-img="${esc(im)}" data-n="${esc(c.n)}">이 사진을 대표 사진으로</button>` : ''}`;
      else {
        h += col.src ? `<input id="find" placeholder="캐릭터 이름 찾기" value="${esc(ui.find)}" aria-label="캐릭터 이름 찾기"><div class="list" id="chars"></div>` : `<p>${host() ? '이 항목에 작품을 연결하면 캐릭터가 자동으로 나와요.' : '방장이 작품을 연결하면 캐릭터가 나와요. 직접 넣어도 돼요.'}</p>${host() ? search('찾기') : ''}`;
        const g = gallery(col, 'use'); if (g) h += `<h3>이 항목에 등록된 사진</h3><div class="list">${g}</div>`;
        h += `<h3>사진</h3><div class="row"><button class="btn" data-a="file">${im ? '사진 바꾸기' : '사진 넣기'}</button><button class="btn" data-a="cut">누끼 따기</button><button class="btn" data-a="flat">단색 배경 지우기</button></div><p id="cutmsg">${im ? '사진을 복사해서 Ctrl+V로 바꿀 수도 있어요.' : '누끼 따기를 누르면 사진을 고른 뒤 바로 배경을 지워요. Ctrl+V로 붙여넣어도 돼요.'}</p>`;
        h += range('지울 범위', 'tol', ui.tol, 8, 90, '') + '<p>지울 범위는 단색 배경 지우기에만 쓰여요. 덜 지워지면 올려서 다시 눌러 보세요.</p>';
        if (im) h += `<div class="row"><button class="btn" data-a="copyimg">사진 복사</button>${c.org ? '<button class="btn" data-a="orig">누끼 취소</button>' : ''}${host() && c.n ? `<button class="btn" data-a="repone" data-img="${esc(im)}" data-n="${esc(c.n)}">대표 사진으로</button>` : ''}</div>`;
        h += `<h3>칸</h3><div class="row"><label for="cbg">칸 색</label><input type="color" id="cbg" data-p="cbg" value="${c?.bg || '#ffffff'}"><button data-a="nobg">없음</button></div>`;
        if (c) h += `<div class="row"><label>사진 색</label><span class="seg"><button data-a="cbw" data-v="" class="${c.bw === undefined ? 'on' : ''}">전체 따름</button><button data-a="cbw" data-v="0" class="${c.bw === 0 ? 'on' : ''}">컬러</button><button data-a="cbw" data-v="1" class="${c.bw === 1 ? 'on' : ''}">흑백</button></span></div>${range('크기', 'z', c.z || 100, 30, 300)}${range('좌우 위치', 'x', c.x || 0, -100, 100)}${range('상하 위치', 'y', c.y || 0, -100, 100)}${S.view ? '' : '<p>크기와 위치는 사진 펼치기에서 보여요.</p>'}`;
        h += `<div class="row"><label>자리</label><button class="btn" data-a="mv" data-x="-1" data-y="0" aria-label="왼쪽 칸과 바꾸기">←</button><button class="btn" data-a="mv" data-x="1" data-y="0" aria-label="오른쪽 칸과 바꾸기">→</button>${isRoom() ? '' : '<button class="btn" data-a="mv" data-x="0" data-y="-1" aria-label="위 칸과 바꾸기">↑</button><button class="btn" data-a="mv" data-x="0" data-y="1" aria-label="아래 칸과 바꾸기">↓</button>'}</div>${c ? '<button class="btn" data-a="clear">칸 비우기</button>' : ''}`;
      }
    } else if (sel.k === 'col') {
      const col = s.cols[sel.c]; h = `<h2>${esc(col.name || '항목' + (sel.c + 1))}</h2>`;
      if (host()) h += `<p>${col.src ? '연결된 작품: ' + esc(col.src.name) : '작품을 고르면 캐릭터 이름과 사진이 자동으로 들어와요.'}</p>${search(col.src ? '바꾸기' : '찾기')}<p>작품 없이 쓰려면 위 fx 칸에 항목 이름만 적으세요.</p>`;
      if (col.src) h += `<h3>캐릭터</h3><input id="find" placeholder="캐릭터 이름 찾기" value="${esc(ui.find)}" aria-label="캐릭터 이름 찾기"><div class="list" id="chars"></div><p>누르면 내 칸에 들어가요.</p>`;
      const names = [...new Set(s.rows.map(r => r.c[col.id]?.n).filter(Boolean))];
      if (host() && names.length) h += `<h3>대표 사진 한꺼번에 바꾸기</h3><p>고른 캐릭터가 같은 칸의 사진을 모두 바꿔요.</p><div class="row"><select id="repn" aria-label="캐릭터">${names.map(n => `<option>${esc(n)}</option>`).join('')}</select></div><div class="row"><button class="btn" data-a="repfile">사진 골라서 바꾸기</button><button class="btn" data-a="repoff">각자 사진으로</button></div>${gallery(col, 'repuse') ? `<p>등록된 사진에서 고르기</p><div class="list">${gallery(col, 'repuse')}</div>` : ''}`;
      if (host()) h += `<h3>항목</h3><div class="row"><button class="btn" data-a="cmv" data-x="-1">← 왼쪽으로</button><button class="btn" data-a="cmv" data-x="1">오른쪽으로 →</button><button class="btn" data-a="delcol">항목 삭제</button></div>`;
    } else if (sel.k === 'row') {
      const r = s.rows[sel.r]; h = `<h2>${esc(r.n)}</h2><p>${mine(r) ? '이름은 위 fx 칸에서 바꿔요.' : '다른 사람의 줄은 볼 수만 있어요.'}</p>${isRoom() ? '' : '<div class="row"><button class="btn" data-a="rmv" data-y="-1">↑ 위로</button><button class="btn" data-a="rmv" data-y="1">↓ 아래로</button></div>'}${!isRoom() || (host() && !mine(r)) ? '<button class="btn" data-a="delrow">이 줄 삭제</button>' : ''}`;
    } else {
      h = `<h2>서식</h2>`; if (!host()) h += '<p>제목과 디자인은 방장만 바꿀 수 있어요.</p>';
      else h += `<div class="row"><label for="ttl">제목</label><input id="ttl" data-p="title" value="${esc(s.title)}" maxlength="60"></div><div class="row"><label for="font">글꼴</label><select id="font" data-p="font">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}"${st.font === k ? ' selected' : ''}>${f[0]}</option>`).join('')}</select></div>${range('굵기', 'fw', st.fw, 300, 900, '', 100)}${range('크기', 'fs', st.fs, 12, 48, '')}
<div class="row"><label for="tc">제목 색</label><input type="color" id="tc" data-p="tc" value="${st.tc}"><label for="ink" style="flex:none">글자 색</label><input type="color" id="ink" data-p="ink" value="${st.ink}"></div>
<h3>배경과 선</h3><div class="row"><label for="bg">배경 색</label><input type="color" id="bg" data-p="bg" value="${st.bg}"><button class="btn" data-a="bgfile">배경 사진</button>${st.bgi ? '<button data-a="bgoff">빼기</button>' : ''}</div><div class="row"><label for="line">선 색</label><input type="color" id="line" data-p="line" value="${st.line}"></div>
<h3>사진</h3><div class="row"><label>전체 색</label><span class="seg"><button data-a="bw" data-v="0" class="${st.bw ? '' : 'on'}">컬러</button><button data-a="bw" data-v="1" class="${st.bw ? 'on' : ''}">흑백</button></span></div>${range('칸 크기', 'ch', st.ch, 70, 260, '')}${range('미리보기', 'hv', st.hv, 100, 400, '')}<div class="row"><input type="checkbox" id="cap" data-p="cap"${st.cap ? ' checked' : ''}><label for="cap" style="flex:1">펼쳤을 때 이름도 보이기</label></div>
<h3>칸 수</h3><div class="row"><label for="ncol">항목</label><select id="ncol" data-p="ncol">${Array.from({ length: MAX - MIN + 1 }, (_, i) => `<option${s.cols.length === i + MIN ? ' selected' : ''}>${i + MIN}</option>`).join('')}</select></div>`;
      h += `<h3>내 화면</h3>${range('투명도', 'op', S.op || 0, 0, 90, '%', 5)}<p>마우스를 올렸을 때 뜨는 사진이 옅어져요. 내 화면에만 적용돼요.</p>`;
      h += `<p>혼자서도 만들 수 있어요. 사람은 1명부터 ${PEOPLE}명까지, 함께 만들기는 ${ROOM}명까지예요.</p><h3>단축키</h3><p>Esc: 업무표로 가리기, 다시 누르면 돌아오기<br>Ctrl+C, X, V: 칸 복사, 잘라내기, 붙여넣기<br>Ctrl+Z: 되돌리기 · Delete: 비우기</p>`;
    }
    p.innerHTML = h; p.dataset.k = s.id + sel.k + sel.r + '.' + sel.c; p.scrollTop = same ? top : 0;
    const col = (sel.k === 'cell' || sel.k === 'col') && s.cols[sel.c]; $('names').innerHTML = ''; if (col?.src && $('chars')) { drawList(); const l = lists[lkey(col.src)]; if (!l || (!l.done && !l.on && !l.err)) fetchList(col.src); }
  }
  function sharePanel() {
    const s = sh();
    if (isRoom()) return `<h2>함께 만들기</h2><p>초대 코드</p><div class="row"><span id="code">${s.code}</span><button class="btn" data-a="copycode">복사</button></div><p>친구는 이 페이지에서 함께 만들기를 누르고 코드를 넣으면 돼요.</p><h3>참여자 ${s.rows.length}/${ROOM}</h3><div class="list">${s.rows.map((r, i) => `<button data-a="gorow" data-i="${i}"><b>${esc(r.n)}</b><small>${r.id === s.host ? '방장' : ''}${r.id === s.me ? ' 나' : ''}</small></button>`).join('')}</div><p>각자 자기 줄만 고칠 수 있고, 제목·항목·디자인·대표 사진은 방장이 바꿔요.</p>${limits}<div class="row"><button class="btn" data-a="tosolo">혼자 만들기로 복사</button><button class="btn" data-a="leave">방 나가기</button></div>`;
    return `<h2>함께 만들기</h2><div class="row"><label for="nick">닉네임</label><input id="nick" maxlength="20" value="${esc(S.nick)}" autocomplete="off"></div><div class="row"><label for="codein">초대 코드</label><input id="codein" maxlength="14" value="${esc(ui.code || '')}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="10자리"></div><button class="btn" data-a="join">참여하기</button><h3>새 방 만들기</h3><p>지금 시트의 항목과 디자인, 첫 번째 줄을 가져가요. 이 시트는 그대로 남아요.</p><button class="btn" data-a="make">초대 코드 만들기</button><p id="shmsg" role="status"></p>${limits}`;
  }
  const limits = `<p>1명부터 최대 ${ROOM}명까지예요. 코드를 아는 사람은 누구나 들어와서 볼 수 있어요. 무료 중계 서버에는 최대 이틀 보관되고, 참여자가 다시 열면 이어져요.</p>`;

  /* ---------- 고치기 ---------- */
  const setCell = (ri, cid, f) => s => { const r = s.rows[ri]; if (!r) return; r.c[cid] = { n: '', img: '', z: 100, x: 0, y: 0, ...(r.c[cid] || {}) }; f(r.c[cid], r); };
  const put = (n, img) => { const col = sh().cols[sel.c]; edit(setCell(sel.r, col.id, c => { Object.assign(c, { n: n ?? c.n, img, t: Date.now(), z: 100, x: 0, y: 0 }); delete c.org; })); };
  const myRow = () => isRoom() ? sh().rows.findIndex(r => r.id === sh().me) : 0;
  function link(w) {
    const s = sh(), c = sel.c; if (!host()) return; edit(s => { const col = s.cols[c]; col.src = { t: w.t, id: w.id, name: w.name }; col.name = w.name.slice(0, 40); }); ui.q = ''; ui.found = null; if (sel.k === 'cell') panel(); else { const r = myRow(); go(r >= 0 ? { k: 'cell', r, c } : sel); } say(`${w.name} 캐릭터를 불러와요.`);
  }
  function addCol() { if (!host()) return say('항목은 방장만 추가할 수 있어요.'); const s = sh(); let i = s.cols.findIndex(c => !c.name && !c.src && !users(c, () => 1).length); if (i < 0) { if (s.cols.length >= MAX) return say(`항목은 ${MAX}개까지 넣을 수 있어요.`); edit(s => { s.cols.push(newCol()); }); i = s.cols.length - 1; } go({ k: 'col', c: i }); $('work')?.focus(); $('grid').querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function addRow() { if (isRoom()) { sel = { k: 'share' }; panel(); return say('초대 코드로 들어온 사람의 줄이 자동으로 생겨요.'); } const s = sh(); if (s.rows.length >= PEOPLE) return say(`사람은 ${PEOPLE}명까지 넣을 수 있어요.`); edit(s => { s.rows.push({ id: uid(), n: '친구' + s.rows.length, c: {} }); }); go({ k: 'row', r: s.rows.length - 1 }); $('fx').focus(); $('fx').select(); }
  function setCols(n) { const s = sh(); edit(s => { while (s.cols.length < n) s.cols.push(newCol()); while (s.cols.length > n) { let i = s.cols.findLastIndex(c => !c.name && !users(c, () => 1).length); if (i < 0) i = s.cols.length - 1; const [d] = s.cols.splice(i, 1); if (!isRoom()) s.rows.forEach(r => delete r.c[d.id]); } }); fix(); }
  function commit() {
    const v = $('fx').value.trim(); if (!can() || v === value()) return;
    if (sel.k === 'cell') { const col = sh().cols[sel.c], m = lists[lkey(col.src)]?.list.find(x => x.n === v); if (m) return put(v, m.img); if (!v && !cell()?.img) return clear(); edit(setCell(sel.r, col.id, c => { c.n = v.slice(0, 40); })); }
    else if (sel.k === 'col') edit(s => { s.cols[sel.c].name = v.slice(0, 40); }); else if (sel.k === 'row') { if (v) edit(s => { s.rows[sel.r].n = v.slice(0, 20); }); } else edit(s => { s.title = v.slice(0, 60); });
  }
  const clear = () => { if (sel.k === 'cell' && can()) { const id = sh().cols[sel.c].id; edit(s => { delete s.rows[sel.r].c[id]; }); } };
  async function addImage(b) { const at = target(); if (!at) return; try { const ref = await take(b); at.set(c => { c.img = ref; c.t = Date.now(); c.z = 100; c.x = c.y = 0; delete c.org; }); if (!at.get()?.n) { say('사진을 넣었어요. 위 fx 칸에 이름을 적어 주세요.'); } else say('사진을 넣었어요.'); return at; } catch (e) { say(e.message); } }
  function target() { if (sel.k !== 'cell' || !can()) { say('사진을 넣을 칸을 먼저 골라 주세요.'); return; } const s = sh(), rid = s.rows[sel.r].id, cid = s.cols[sel.c].id, ri = () => s.rows.findIndex(r => r.id === rid); return { get: () => s.rows[ri()]?.c[cid], col: () => s.cols.find(c => c.id === cid), set: f => { if (s !== sh()) { say('시트를 옮겨서 넣지 않았어요.'); return; } if (ri() >= 0) edit(setCell(ri(), cid, f)); } }; }
  async function cut(kind, at = target()) {
    if (!at) return; const c = at.get(), col = at.col(), cur = c && shown(col, c); if (!cur) { ask('cell', async b => { const t = await addImage(b); if (t) cut(kind, t); }); return; }
    const from = c.org || cur, tell = m => { say(m, 1); if ($('cutmsg')) $('cutmsg').textContent = m; };
    try { tell('사진을 준비하는 중'); const b = await blobOf(from), out = kind === 'flat' ? await CUT.flat(b, ui.tol) : await CUT.ai(b, tell), ref = await keep(out), n = at.get(); if (!n || (n.org || shown(col, n)) !== from) return say('그 사이 사진이 바뀌어서 누끼를 넣지 않았어요.'); at.set(x => { x.org = from; x.img = ref; x.t = Date.now(); }); say(b.type === 'image/gif' ? '누끼를 땄어요. GIF는 첫 장면만 남아요.' : '누끼를 땄어요.'); } catch (e) { panel(); tell(/fetch/i.test(e.message) ? '사진을 받지 못했어요. 네트워크에서 막혔을 수 있어요.' : e.message); }
  }
  let picked; const ask = (k, f) => { picked = f; $('pick').value = ''; $('pick').click(); };
  $('pick').onchange = e => { const f = e.target.files[0]; if (f && picked) picked(f); };
  const rep = (n, img, cid = sh().cols[sel.c].id) => { const k = users(sh().cols.find(c => c.id === cid), c => c.n === n).length; edit(s => { const c = s.cols.find(c => c.id === cid); (c.rep ||= {})[n] = { img, t: Date.now() + 1 }; }); say(`${eul(n)} 고른 ${k}명의 사진을 바꿨어요.`); };
  async function copyImg() { const c = cell(), im = c && shown(sh().cols[sel.c], c); if (!im) return; try { const p = (async () => { const m = await createImageBitmap(await blobOf(im)), k = document.createElement('canvas'); k.width = m.width; k.height = m.height; k.getContext('2d').drawImage(m, 0, 0); return new Promise(r => k.toBlob(r, 'image/png')); })(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': p })]); say('사진을 복사했어요.'); } catch { say('사진을 복사하지 못했어요. 칸을 고르고 Ctrl+C를 쓰면 표 안에서 복사돼요.'); } }

  /* ---------- 내보내기 ---------- */
  const down = (b, n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }, fname = () => (sh().title.replace(/[\\/:*?"<>|]/g, '').trim() || '취향표');
  async function png(photo) {
    say('그림을 만드는 중', 1); const s = clone(sh()), st = s.st, k = 2, NW = 110, W = photo ? st.ch : 120, R = photo ? st.ch : 30, TH = Math.round(st.fs * 1.3 + 28), HH = 32, w = NW + W * s.cols.length, h = TH + HH + R * s.rows.length, c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k);
    const cache = {}, load = async ref => cache[ref] ||= createImageBitmap(await blobOf(ref)); let bad = 0; await document.fonts.ready;
    g.fillStyle = st.bg; g.fillRect(0, 0, w, h); if (st.bgi) try { const m = await load(st.bgi), f = Math.max(w / m.width, h / m.height); g.drawImage(m, (w - m.width * f) / 2, (h - m.height * f) / 2, m.width * f, m.height * f); } catch {}
    const base = getComputedStyle(document.body).fontFamily, text = (t, x, y, mw) => { t = String(t); if (g.measureText(t).width > mw) { while (t && g.measureText(t + '…').width > mw) t = t.slice(0, -1); t += '…'; } g.fillText(t, x, y); }; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = st.tc; g.font = `${st.fw} ${st.fs}px ${FONTS[st.font][1] === 'inherit' ? base : FONTS[st.font][1]}`; text(s.title, w / 2, TH / 2, w - 20); g.fillStyle = st.ink; g.font = `600 13px ${base}`; s.cols.forEach((x, i) => text(x.name, NW + W * (i + .5), TH + HH / 2, W - 10));
    for (const [ri, r] of s.rows.entries()) { const y = TH + HH + R * ri; g.fillStyle = st.ink; g.font = `600 13px ${base}`; text(r.n, NW / 2, y + R / 2, NW - 10);
      for (const [i, col] of s.cols.entries()) { const x = r.c[col.id]; if (!x) continue; const X = NW + W * i, im = shown(col, x); if (x.bg) { g.fillStyle = x.bg; g.fillRect(X, y, W, R); } const cap = !photo || st.cap || !im, bh = R - (cap ? 26 : 8);
        if (photo && im) try { const m = await load(im), q = document.createElement('canvas'); q.width = (W - 6) * k; q.height = bh * k; const d = q.getContext('2d'), f = Math.min(q.width / m.width, q.height / m.height) * (x.z || 100) / 100, iw = m.width * f, ih = m.height * f; d.drawImage(m, (q.width - iw) / 2 + q.width * (x.x || 0) / 100, (q.height - ih) / 2 + q.height * (x.y || 0) / 100, iw, ih); if (x.bw === 1 || (x.bw !== 0 && st.bw)) { const p = d.getImageData(0, 0, q.width, q.height); for (let j = 0; j < p.data.length; j += 4) p.data[j] = p.data[j + 1] = p.data[j + 2] = p.data[j] * .213 + p.data[j + 1] * .715 + p.data[j + 2] * .072; d.putImageData(p, 0, 0); } g.drawImage(q, X + 3, y + 4, W - 6, bh); } catch { bad++; }
        if (cap) { g.fillStyle = st.ink; g.font = `12px ${base}`; text(x.n, X + W / 2, photo ? y + R - 12 : y + R / 2, W - 8); } } }
    g.strokeStyle = st.line; g.lineWidth = 1; g.beginPath(); for (const y of [.5, TH, TH + HH, ...s.rows.map((_, i) => TH + HH + R * (i + 1) - (i === s.rows.length - 1 ? .5 : 0))]) { g.moveTo(0, y); g.lineTo(w, y); } for (const x of [.5, w - .5]) { g.moveTo(x, 0); g.lineTo(x, h); } s.cols.forEach((_, i) => { g.moveTo(NW + W * i, TH); g.lineTo(NW + W * i, h); }); g.stroke();
    c.toBlob(b => { if (!b) return say('그림이 너무 커요. 칸 크기를 줄여 주세요.'); down(b, fname() + '.png'); say(bad ? `저장했어요. 사진 ${bad}장은 받지 못해서 빠졌어요.` : 'PNG를 저장했어요.'); });
  }
  const b64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  async function backup() { const s = clone(sh()), img = {}, ids = new Set(refsOf(s, false)); s.rows.forEach(r => Object.values(r.c).forEach(c => c.org?.startsWith('i:') && ids.add(c.org.slice(2)))); for (const id of ids) { const b = await idb('img', 'get', id); if (b) img[id] = await b64(b); } down(new Blob([JSON.stringify({ kind: 'sheet-backup', title: s.title, st: s.st, cols: s.cols, rows: s.rows.map(({ id, n, c }) => ({ id, n, c })), img })], { type: 'application/json' }), fname() + '.json'); say('백업 파일을 저장했어요.'); }
  $('pickjson').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.kind !== 'sheet-backup') throw 0; for (const [id, u] of Object.entries(d.img || {})) if (/^[0-9a-f]{20}$/.test(id) && /^data:image\/(png|jpeg|webp|gif);base64,/.test(u)) await idb('img', 'put', await (await fetch(u)).blob(), id); const s = { ...newSheet(), title: txt(d.title, 60), st: cleanSt(d.st), cols: cleanCols(d.cols), rows: (d.rows || []).slice(0, PEOPLE).map(r => ({ id: uid(), n: txt(r.n, 20), c: cleanCells(r.c) })) }; while (s.cols.length < MIN) s.cols.push(newCol()); if (!s.rows.length) s.rows.push({ id: uid(), n: '나', c: {} }); addSheet(s); say('백업을 새 시트로 불러왔어요.'); } catch { say('이 페이지에서 저장한 백업 파일이 아니에요.'); } e.target.value = ''; };
  function addSheet(s) { S.sheets.push(s); S.cur = S.sheets.length - 1; sel = { k: 'title' }; save(); all(); enter(); }
  let sure = ''; const twice = (k, m) => { if (sure === k) { sure = ''; return true; } sure = k; say(m + ' 한 번 더 누르면 실행돼요.'); setTimeout(() => { if (sure === k) sure = ''; }, 5000); return false; };
  const drop = () => { S.sheets.splice(S.cur, 1); if (!S.sheets.length) S.sheets.push(newSheet()); S.cur = Math.max(0, S.cur - 1); sel = { k: 'title' }; save(); all(); enter(); };

  /* ---------- 단추 ---------- */
  const A = {
    png: () => png(true).catch(() => say('그림을 만들지 못했어요.')), pngname: () => png(false).catch(() => say('그림을 만들지 못했어요.')), backup, restore: () => $('pickjson').click(), undo: back, addcol: addCol, addrow: addRow, fmt: () => go({ k: 'title' }), share: () => go({ k: 'share' }), make, join, find,
    delsheet: () => { if (twice('ds' + sh().id, isRoom() ? '이 브라우저에서 이 방을 지워요.' : '이 시트를 지우면 되돌릴 수 없어요.')) drop(); }, view: () => { S.view = S.view ? 0 : 1; save(); grid(); panel(); hide(); },
    tab: d => { S.cur = +d.i; sel = { k: 'title' }; save(); all(); enter(); }, newsheet: () => addSheet(newSheet()),
    work: d => link(ui.found[d.i]), more: () => fetchList(sh().cols[sel.c].src, true), retry: () => fetchList(sh().cols[sel.c].src, true),
    look: async () => { const src = sh().cols[sel.c].src, l = lists[lkey(src)] ||= { list: [], next: 0 }, q = ui.find.trim(); l.on = true; l.err = ''; drawList(); try { const has = new Set(l.list.map(x => x.img)), n = (await DATA.look(src, q)).filter(x => !has.has(x.img)); l.list.push(...n); say(n.length ? `${n.length}명을 더 찾았어요.` : '더 찾지 못했어요. 사진을 직접 넣어 주세요.'); } catch { say('찾지 못했어요. 잠시 뒤에 다시 해보세요.'); } l.on = false; drawList(); },
    char: d => { const c = sel.c, x = lists[lkey(sh().cols[c].src)].list[d.i], y = $('chars').scrollTop; if (sel.k === 'col') { const r = myRow(); if (r < 0) return; sel = { k: 'cell', r, c }; } put(x.n, x.img); $('chars').scrollTop = y; },
    use: d => put(d.n === '이름 없음' ? cell()?.n || '' : d.n, d.img), file: () => ask('cell', addImage), cut: () => cut('ai'), flat: () => cut('flat'), copyimg: copyImg, orig: () => edit(setCell(sel.r, sh().cols[sel.c].id, c => { c.img = c.org; c.t = Date.now(); delete c.org; })),
    nobg: () => cell() && edit(setCell(sel.r, sh().cols[sel.c].id, c => { delete c.bg; })), cbw: d => edit(setCell(sel.r, sh().cols[sel.c].id, c => { if (d.v === '') delete c.bw; else c.bw = +d.v; })), clear,
    mv: d => { const s = sh(), c2 = sel.c + +d.x, r2 = sel.r + +d.y; if (!s.cols[c2] || !s.rows[r2]) return; const a = s.cols[sel.c].id, b = s.cols[c2].id, r1 = sel.r; edit(s => { const p = s.rows[r1].c, q = s.rows[r2].c, x = p[a], y = q[b]; if (y) p[a] = y; else delete p[a]; if (x) q[b] = x; else delete q[b]; }); go({ k: 'cell', r: r2, c: c2 }); },
    cmv: d => { const i = sel.c, j = i + +d.x; if (!sh().cols[j]) return; edit(s => { [s.cols[i], s.cols[j]] = [s.cols[j], s.cols[i]]; }); go({ k: 'col', c: j }); }, delcol: () => { if (sh().cols.length <= MIN) return say(`항목은 ${MIN}개보다 적게 만들 수 없어요.`); edit(s => { const [d] = s.cols.splice(sel.c, 1); if (!isRoom()) s.rows.forEach(r => delete r.c[d.id]); }); go({ k: 'title' }); },
    rmv: d => { const i = sel.r, j = i + +d.y; if (!sh().rows[j]) return; edit(s => { [s.rows[i], s.rows[j]] = [s.rows[j], s.rows[i]]; }); go({ k: 'row', r: j }); }, delrow: () => { const s = sh(); if (!isRoom() && s.rows.length <= 1) return say('사람은 1명보다 적게 만들 수 없어요.'); if (isRoom() && !twice('dr' + s.rows[sel.r].id, '이 참여자의 줄을 지워요.')) return; edit(s => { s.rows.splice(sel.r, 1); }); go({ k: 'title' }); },
    repone: d => rep(d.n, d.img), repuse: d => rep($('repn').value, d.img), repfile: () => { const n = $('repn').value, id = sh().cols[sel.c].id; ask('rep', async b => { try { rep(n, await take(b), id); } catch (e) { say(e.message); } }); }, repoff: () => { const n = $('repn').value; edit(s => { delete s.cols[sel.c].rep?.[n]; }); say(`${n} 사진을 각자 고른 사진으로 돌렸어요.`); },
    bgfile: () => ask('bg', async b => { try { const r = await take(b, 1400); edit(s => { s.st.bgi = r; }); } catch (e) { say(e.message); } }), bgoff: () => edit(s => { s.st.bgi = ''; }), bw: d => edit(s => { s.st.bw = +d.v; }), gorow: d => go({ k: 'row', r: +d.i }),
    copycode: async () => { try { await navigator.clipboard.writeText(sh().code); say('초대 코드를 복사했어요.'); } catch { say('코드를 직접 드래그해서 복사해 주세요.'); } },
    tosolo: () => { const s = clone(sh()); ['code', 'me', 'host', 'docs', 'out'].forEach(k => delete s[k]); s.rows.sort((a, b) => (b.id === sh().me) - (a.id === sh().me)); addSheet({ ...s, id: uid(), kind: 'solo' }); say('혼자 만들기 시트로 복사했어요.'); },
    leave: async () => { if (!twice('lv', host() ? '방장이 나가도 방은 남지만 디자인을 바꿀 사람이 없어져요.' : '내 줄이 방에서 지워져요.')) return; const s = sh(); if (room) await room.write('row/' + s.me, null); drop(); }
  };
  document.addEventListener('click', e => { document.querySelectorAll('details.m[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('button')) d.open = false; }); if (cover) return; const b = e.target.closest('[data-a]'); if (b && !b.disabled) { hide(); return A[b.dataset.a]?.(b.dataset); } });
  $('grid').addEventListener('pointerdown', e => { if (cover || e.button) return; const t = e.target.closest('td'); if (!t) return; const d = t.dataset; if (document.activeElement === $('fx')) commit(); document.activeElement?.blur?.(); if (d.k === 'none') return; go({ k: d.k, ...(d.r !== undefined && { r: +d.r }), ...(d.c !== undefined && { c: +d.c }) }); });
  $('grid').addEventListener('dblclick', () => { if (!cover && can()) { $('fx').focus(); $('fx').select(); } });
  $('side').addEventListener('input', e => {
    const p = e.target.dataset.p, v = e.target.value; if (e.target.id === 'find') { ui.find = v; return drawList(); } if (e.target.id === 'work') { ui.q = v; return; } if (!p) return; const o = e.target.parentElement.querySelector('output'); if (o) o.textContent = v + (/%$/.test(o.textContent) ? '%' : '');
    if (p === 'op') { S.op = +v; save(); const t = $('grid').querySelector('td[data-img]'); if (t) { clearTimeout(popT); show(t, 0, 0); popT = setTimeout(hide, 1500); } } else if (p === 'tol') ui.tol = +v; else if (p === 'ncol') setCols(+v); else if (p === 'title') edit(s => { s.title = v; }, p, 1); else if (p === 'cap') edit(s => { s.st.cap = e.target.checked ? 1 : 0; }, p, 1); else if (p === 'font') edit(s => { s.st.font = v; }, p, 1); else if (p === 'cbg') edit(setCell(sel.r, sh().cols[sel.c].id, c => { c.bg = v; }), 'cbg' + addr(), 1); else if ('zxy'.includes(p)) edit(setCell(sel.r, sh().cols[sel.c].id, c => { c[p] = +v; }), p + addr(), 1); else edit(s => { s.st[p] = e.target.type === 'range' ? +v : v; }, p, 1);
  });
  $('side').addEventListener('change', e => { if (e.target.type === 'color' && e.target.dataset.p === 'cbg') panel(); });
  $('side').addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; if (e.target.id === 'work') find(); else if (e.target.id === 'codein') join(); else if (e.target.id === 'find') $('chars').querySelector('button')?.click(); });
  $('fx').addEventListener('change', commit); $('fx').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.stopPropagation(); commit(); e.target.blur(); grid(); } });
  $('zoom').oninput = e => { S.zoom = +e.target.value; $('zv').textContent = S.zoom + '%'; save(); grid(); };

  const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) && !/range|color|checkbox/.test(document.activeElement.type);
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); return toggleCover(); } if (cover || typing() || e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return back(); } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^Arrow/.test(e.key) && document.activeElement?.type !== 'range') { const s = sh(), dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0, dy = { ArrowUp: -1, ArrowDown: 1 }[e.key] || 0; let c = sel.k === 'cell' || sel.k === 'col' ? sel.c : -1, r = sel.k === 'cell' || sel.k === 'row' ? sel.r : sel.k === 'col' ? -1 : -2; if (r === -2) { if (dy < 1) return; c = 0; r = -1; } else { c = Math.min(s.cols.length - 1, Math.max(-1, c + dx)); r = Math.min(s.rows.length - 1, r + dy); } e.preventDefault(); go(r < -1 || (r === -1 && c < 0) ? { k: 'title' } : r === -1 ? { k: 'col', c } : c < 0 ? { k: 'row', r } : { k: 'cell', r, c }); $('grid').querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
    if (document.activeElement?.tagName === 'BUTTON' || document.activeElement?.tagName === 'SUMMARY') return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return clear(); }
    if ((e.key === 'Enter' || e.key === 'F2') && can()) { e.preventDefault(); $('fx').focus(); $('fx').select(); } else if ((e.key.length === 1 && e.key !== ' ' || e.key === 'Process') && can() && sel.k !== 'share') { $('fx').focus(); $('fx').select(); }
  });
  for (const t of ['copy', 'cut']) document.addEventListener(t, e => { if (cover || typing() || sel.k !== 'cell' || String(getSelection())) return; const c = cell(); if (!c) return; e.preventDefault(); clip = { c: { ...clone(c), img: shown(sh().cols[sel.c], c) }, key: uid() }; e.clipboardData.setData('text/plain', c.n || ' '); e.clipboardData.setData('text/html', `<span data-sheet="${clip.key}">${esc(c.n)}</span>`); if (t === 'cut') clear(); say(t === 'cut' ? '칸을 잘라냈어요.' : '칸을 복사했어요.'); });
  document.addEventListener('paste', e => {
    if (cover) return; const f = [...e.clipboardData.files].find(x => /^image\//.test(x.type)); if (f && sel.k === 'cell') { e.preventDefault(); return void addImage(f); } if (typing() || sel.k !== 'cell' || !can()) return; e.preventDefault(); const h = e.clipboardData.getData('text/html');
    if (clip && h.includes(clip.key)) { const id = sh().cols[sel.c].id; return edit(s => { s.rows[sel.r].c[id] = { ...clone(clip.c), t: Date.now() }; }); } const x = e.clipboardData.getData('text/plain').trim().split(/[\t\n]/)[0]; if (x) { $('fx').value = x; commit(); }
  });
  $('wrap').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  $('wrap').addEventListener('drop', e => { const f = e.dataTransfer.files[0], t = e.target.closest('td[data-k=cell]'); if (!f) return; e.preventDefault(); if (t) { go({ k: 'cell', r: +t.dataset.r, c: +t.dataset.c }); addImage(f); } });

  /* 올려놓으면 사진 */
  let popT, over; const hide = () => { clearTimeout(popT); over = null; $('pop').hidden = true; };
  function show(t, x, y) { const u = pic(t.dataset.img); if (!u) return; const p = $('pop'), hv = sh().st.hv; p.style.setProperty('--hv', hv + 'px'); p.style.opacity = 1 - (S.op || 0) / 100; p.innerHTML = `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" class="${(t.dataset.g ?? String(sh().st.bw)) === '1' ? 'bw' : ''}" style="background:${/^#\w{6}$/.test(t.dataset.bg || '') ? t.dataset.bg : '#fff'}">`; p.hidden = false; const place = () => { const r = t.isConnected ? t.getBoundingClientRect() : { right: x, left: x, top: y }, w = p.offsetWidth, h = p.offsetHeight; let l = r.right + 6; if (l + w > innerWidth - 4) l = r.left - w - 6; if (l < 4) l = Math.max(4, innerWidth - w - 4); p.style.left = l + 'px'; p.style.top = Math.max(4, Math.min(r.top, innerHeight - h - 4)) + 'px'; }; place(); p.firstChild.onload = place; }
  document.addEventListener('pointerover', e => { if (e.pointerType === 'touch' || cover) return; const t = e.target.closest?.('[data-img]'); if (t === over) return; hide(); if (t?.dataset.img && !(S.view && t.tagName === 'TD')) { over = t; popT = setTimeout(() => show(t, e.clientX, e.clientY), 130); } });
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'touch' || cover) return; const t = e.target.closest?.('[data-img]') || document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-img]'); if (t?.dataset.img) { setTimeout(() => { show(t, e.clientX, e.clientY); popT = setTimeout(hide, 2500); }, 60); } });
  $('wrap').addEventListener('scroll', hide); addEventListener('blur', hide);

  (async () => {
    try { const o = await idb('kv', 'get', 'state'); if (o?.sheets?.length) { S = { ...S, ...o }; S.sheets.forEach(s => { s.st = { ...ST, ...s.st }; }); S.cur = Math.min(S.cur, S.sheets.length - 1); } } catch {}
    $('zoom').value = S.zoom; $('zv').textContent = S.zoom + '%'; const j = location.hash.match(/^#([A-Z2-9]{10})$/); if (j) { ui.code = j[1]; sel = { k: 'share' }; } all(); enter();
  })();
})();
