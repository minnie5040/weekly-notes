// 작품 검색과 캐릭터 불러오기. AniList(애니·만화·웹툰), Fandom 위키(게임·영화 등), TVMaze(드라마), Wikidata(한글 이름)를 쓴다.
(() => {
  const J = async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout?.(12000) }); if (!r.ok) throw new Error(r.status === 429 ? '요청이 많아 잠시 막혔어요. 1분 뒤에 다시 해보세요.' : '불러오기 실패 (' + r.status + ')'); return r.json(); };
  const soft = (p, d) => p.catch(() => d);
  const gql = (query, variables) => J('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) }).then(r => r.data);
  const sparql = q => J('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q)).then(r => r.results.bindings);
  const norm = s => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣぀-ヿ一-鿿]/g, '');
  const HAN = /[가-힣]/, FMT = { TV: 'TV 애니', TV_SHORT: '짧은 애니', MOVIE: '극장판', OVA: 'OVA', ONA: '웹 애니', SPECIAL: '스페셜', MANGA: '만화', NOVEL: '소설', ONE_SHOT: '단편', MUSIC: '뮤직비디오' };
  const F = 'id format popularity startDate{year} title{romaji english native} synonyms';

  async function wiki(q) {
    const lang = HAN.test(q) ? 'ko' : /[぀-ヿ]/.test(q) ? 'ja' : 'en';
    // 위키데이터는 띄어쓰기나 기호가 다르면 못 찾아서, 한글이면 위키백과 검색도 같이 쓴다 (헌터헌터 -> 헌터 × 헌터)
    const [a, k] = await Promise.all([
      J(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=${lang}&uselang=ko&format=json&limit=7&origin=*`).then(x => (x.search || []).map(y => y.id)),
      lang === 'ko' ? soft(J(`https://ko.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=5&prop=pageprops&ppprop=wikibase_item&format=json&formatversion=2&origin=*`).then(x => (x.query?.pages || []).sort((m, n) => m.index - n.index).map(m => m.pageprops?.wikibase_item).filter(Boolean)), []) : []]);
    const order = [...new Set([...a, ...k])]; if (!order.length) return [];
    const b = await sparql(`SELECT ?i ?w ?an ?mn ?en ?ko WHERE{VALUES ?i{${order.map(x => 'wd:' + x).join(' ')}} OPTIONAL{?i wdt:P4073 ?w} OPTIONAL{?i wdt:P8729 ?an} OPTIONAL{?i wdt:P8731 ?mn} OPTIONAL{?i rdfs:label ?en FILTER(lang(?en)="en")} OPTIONAL{?i rdfs:label ?ko FILTER(lang(?ko)="ko")}}`);
    return b.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.value]))).sort((x, y) => order.indexOf(x.i.split('/').pop()) - order.indexOf(y.i.split('/').pop()));
  }

  async function fandomSite(slug) {
    const r = await J(`https://${slug}.fandom.com/api.php?action=query&meta=siteinfo&siprop=general&format=json&origin=*`);
    return r.query?.general ? { t: 'fd', id: slug, name: r.query.general.sitename.replace(/\s*(Wiki|위키)$/i, ''), sub: '팬덤 위키' } : null;
  }

  async function search(q) {
    q = q.trim(); const direct = q.match(/([a-z0-9-]+)\.fandom\.com(?:\/([a-z-]{2,5})(?:\/|$))?/i);
    if (direct) { const s = await fandomSite(direct[1]); if (!s) throw new Error('위키를 찾지 못했어요.'); return [s]; }
    const A = soft(gql(`query($q:String){Page(perPage:8){media(search:$q,sort:SEARCH_MATCH){${F}}}}`, { q }).then(d => d.Page.media), null);
    let blocked = false; const raw = await wiki(q).catch(() => { blocked = true; return []; }), same = raw.filter(w => norm(w.ko) === norm(q)), wd = same.length ? [...same, ...raw.filter(w => norm(w.ko) !== norm(q) && norm(w.ko).includes(norm(q)))] : raw; let al = await A; const failed = al === null; al ||= [];
    const ids = [...new Set(wd.flatMap(w => [w.an, w.mn]).filter(Boolean).map(Number))].filter(i => !al.some(m => m.id === i)).slice(0, 10);
    const en = wd.find(w => w.en)?.en, eng = HAN.test(q) ? en : q;
    if (ids.length) al.push(...await soft(gql(`query($i:[Int]){Page(perPage:10){media(id_in:$i){${F}}}}`, { i: ids }).then(d => d.Page.media), []));
    else if (!al.length && en) al = await soft(gql(`query($q:String){Page(perPage:5){media(search:$q,sort:SEARCH_MATCH){${F}}}}`, { q: en }).then(d => d.Page.media), []);
    const ko = m => { const s = (m.synonyms || []).filter(x => HAN.test(x)).sort((a, b) => a.length - b.length)[0], w = wd.find(x => x.ko && (+x.an === m.id || +x.mn === m.id)); return (w && norm(w.ko) === norm(q) && w.ko) || s || w?.ko || m.title.english || m.title.romaji; };
    const out = al.sort((a, b) => (norm(ko(b)) === norm(q)) - (norm(ko(a)) === norm(q)) || b.popularity - a.popularity).map(m => ({ t: 'al', id: m.id, name: ko(m), sub: [FMT[m.format] || '', m.startDate?.year].filter(Boolean).join(' · ') }));
    const slugs = [...new Set(wd.map(w => w.w).filter(Boolean).filter(w => /^[a-z0-9-]+$/i.test(w)))].slice(0, 3);
    let fd = slugs.map(id => ({ t: 'fd', id, name: wd.find(w => w.w === id).ko || wd.find(w => w.w === id).en || id, sub: '팬덤 위키' }));
    if (!fd.length && eng && /^[\x20-\x7e]+$/.test(eng)) {
      const base = eng.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim(), g = [...new Set([base.replace(/[ -]+/g, ''), base.replace(/[ -]+/g, '-')])].filter(x => x.length > 2);
      const hit = (await Promise.all(g.map(x => soft(fandomSite(x), null)))).find(Boolean); if (hit) fd = [{ ...hit, name: HAN.test(q) ? q : hit.name }];
    }
    const tv = eng ? await soft(J('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(eng)), []) : [];
    const shows = tv.filter(x => (norm(x.show.name) === norm(eng) || norm(x.show.name).startsWith(norm(eng))) && (x.show.type !== 'Animation' || !out.length)).slice(0, 3).map(({ show: s }) => ({ t: 'tv', id: s.id, name: s.name, sub: ['드라마·방송', s.premiered?.slice(0, 4)].filter(Boolean).join(' · ') }));
    const small = !al.length || Math.max(...al.map(m => m.popularity)) < 5000, all = small ? [...fd, ...out.slice(0, 9), ...shows] : [...out.slice(0, 9), ...fd, ...shows];
    if (!all.length && failed) throw new Error(window.top !== window ? '미리보기 화면에서는 작품을 불러올 수 없어요. 파일을 내려받아 크롬에서 열거나 사이트 주소로 들어와 주세요.' : blocked ? '작품 정보 서버에 하나도 연결하지 못했어요. 회사 네트워크에서 막혔을 수 있으니 휴대폰 데이터로 확인해 보세요.' : '작품 정보 서버(AniList)만 연결되지 않았어요. 1분 뒤에 다시 하거나 팬덤 위키 주소를 넣어 보세요.');
    return all;
  }

  // 한글 이름이 없을 때 로마자 이름을 한글로 옮긴다: "Satoru Gojou" -> "고죠 사토루"
  const CHO = { '': 11, k: 15, g: 0, s: 9, z: 12, j: 12, t: 16, d: 3, n: 2, h: 18, f: 18, b: 7, p: 17, m: 6, r: 5, y: 11, w: 11, sh: 9, ch: 14, ts: 14 };
  const V = { a: 0, i: 20, u: 13, e: 5, o: 8 }, Y = { a: 2, u: 17, o: 12, e: 7, i: 20 };
  function kana(word) {
    let s = word.toLowerCase().replace(/ou|oo|ō/g, 'o').replace(/uu|ū/g, 'u').replace(/aa|ā/g, 'a'), out = [];
    while (s) {
      let m = s.match(/^(k|s|t|p|c)(?=\1|ch)/); if (m && out.length && !(m[1] === 'c' && s[1] === 'h')) { if (out.at(-1)[2]) return null; out.at(-1)[2] = 19; s = s.slice(1); continue; }
      m = s.match(/^(sh|ch|ts|[kgsztdnhfbpmrjyw]?)(y?)([aiueo])/);
      if (m) {
        const [all, c, y, v] = m; let ju = V[v];
        if (y || c === 'y') ju = Y[v]; else if (c === 'sh' || c === 'j') ju = v === 'i' ? 20 : Y[v]; else if (c === 'w') { if (v !== 'a') return null; ju = 9; } else if (v === 'u' && (c === 's' || c === 'z' || c === 'ts')) ju = 18;
        out.push([CHO[c], ju, 0]); s = s.slice(all.length); continue;
      }
      if (s[0] === 'n' || (s[0] === 'm' && /^m[bpm]/.test(s))) { if (!out.length || out.at(-1)[2]) return null; out.at(-1)[2] = 4; s = s.slice(s[1] === "'" ? 2 : 1); continue; }
      return null;
    }
    return out.map(([c, j, b]) => String.fromCharCode(0xac00 + (c * 21 + j) * 28 + b)).join('');
  }
  // 가타카나 이름을 소리대로 옮긴다: "ヒソカ＝モロウ" -> "히소카 모로우"
  const KT = Object.fromEntries('ア아イ이ウ우エ에オ오カ카キ키ク쿠ケ케コ코サ사シ시ス스セ세ソ소タ타チ치ツ츠テ테ト토ナ나ニ니ヌ누ネ네ノ노ハ하ヒ히フ후ヘ헤ホ호マ마ミ미ム무メ메モ모ヤ야ユ유ヨ요ラ라リ리ル르レ레ロ로ワ와ヲ오ガ가ギ기グ구ゲ게ゴ고ザ자ジ지ズ즈ゼ제ゾ조ダ다ヂ지ヅ즈デ데ド도バ바ビ비ブ부ベ베ボ보パ파ピ피プ푸ペ페ポ포ヴ브'.match(/../g).map(x => [...x]));
  const SM = { ァ: 0, ィ: 20, ゥ: 13, ェ: 5, ォ: 8, ャ: 2, ュ: 17, ョ: 12 };
  function kata(w) {
    const out = [], fin = (k) => { const c = out.at(-1); if (c === undefined || (c - 0xac00) % 28) return false; out[out.length - 1] = c + k; return true; };
    for (const ch of w.normalize('NFKC').replace(/ッ[クグ]$/, '1').replace(/ッ[トド]$/, '2').replace(/ッ[プブ]$/, '3').replace(/ッ/g, '').replace(/イェ/g, 'イエ')) { if (ch in { 1: 1, 2: 1, 3: 1 }) { if (!fin({ 1: 1, 2: 19, 3: 17 }[ch])) return null; continue; } if (ch === 'ー') continue; if (ch === 'ン') { if (!fin(4)) return null; } else if (ch in SM) { const c = out.at(-1); if (c === undefined) return null; let cho = Math.floor((c - 0xac00) / 588); if (c === 54980 && 'ァィェォ'.includes(ch)) cho = 17; const prev = Math.floor((c - 0xac00) % 588 / 28); out[out.length - 1] = 0xac00 + (cho * 21 + (cho === 11 && prev === 13 ? { ィ: 16, ェ: 15, ォ: 14 }[ch] ?? SM[ch] : SM[ch])) * 28; } else if (KT[ch]) out.push(KT[ch].charCodeAt(0)); else return null; }
    return out.length ? String.fromCharCode(...out) : null;
  }
  function hangul(n) {
    const kt = (n.native || '').replace(/\s*[(（].*$/, '').trim(); if (/^[ァ-ヴー・＝=\s゠]+$/.test(kt)) { const k = kt.split(/[・＝=\s゠]+/).filter(Boolean).map(kata); if (k.length && k.every(Boolean)) return k.join(' '); }
    if (HAN.test(n.native || '')) return n.native;
    if (!/[぀-ヿ一-鿿]/.test(n.native || '')) return null;
    const west = /[・＝=]/.test(n.native), parts = (west ? [n.first, n.last] : [n.last, n.first]).filter(Boolean).flatMap(x => x.trim().split(/\s+/));
    const k = parts.map(kana); return k.length && k.every(Boolean) ? k.join(' ') : null;
  }

  const lit = s => JSON.stringify(s);
  async function koNames(list, lang) { // 이름 -> 한글 이름. 작품에 나오는 인물로 등록된 것만 믿는다
    const u = [...new Set(list.filter(Boolean))]; if (!u.length) return {};
    const b = await soft(sparql(`SELECT ?n ?ko WHERE{VALUES ?n{${u.map(x => lit(x) + '@' + lang).join(' ')}} ?i rdfs:label ?n; rdfs:label ?ko. FILTER(lang(?ko)="ko") FILTER EXISTS{?i wdt:P1441|wdt:P1080|wdt:P8345 ?x}}`), []);
    const m = {}; for (const r of b) { const k = r.n.value, v = r.ko.value.replace(/\s*\(.*\)$/, ''); if (HAN.test(v)) m[k] ||= v; } return m;
  }

  async function pages(r) {
    const ps = (r.query?.pages || []).filter(p => !/[/:]/.test(p.title) && !/^(list of|characters?$|playable|category)/i.test(p.title)), ko = await koNames(ps.map(p => p.title.replace(/\s*\(.*\)$/, '')), 'en');
    return ps.sort((a, b) => !!b.thumbnail - !!a.thumbnail).map(p => { const t = p.title.replace(/\s*\(.*\)$/, ''); return { n: ko[t] || t, alt: p.title, img: p.thumbnail?.source || '' }; });
  }
  async function look(src, q) { // 목록에 없는 캐릭터를 이름으로 찾는다
    if (src.t === 'al') {
      let names = [q]; if (HAN.test(q)) { const s = await soft(J(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=ko&format=json&limit=5&origin=*`), {}); if (s.search?.length) names = (await soft(sparql(`SELECT ?e WHERE{VALUES ?i{${s.search.map(x => 'wd:' + x.id).join(' ')}} ?i rdfs:label ?e FILTER(lang(?e)="ja")}`), [])).map(b => b.e.value).concat(q); }
      const rs = await Promise.all([...new Set(names)].slice(0, 4).map(x => gql('query($q:String){Page(perPage:6){characters(search:$q){name{full native first last} image{large}}}}', { q: x }).then(d => d.Page.characters))), all = rs.flat(), clean = s => (s || '').replace(/\s/g, ''), ko = await koNames(all.map(x => clean(x.name.native)), 'ja');
      return all.map(x => ({ n: ko[clean(x.name.native)] || hangul(x.name) || x.name.full, alt: [x.name.full, x.name.native, q].filter(Boolean).join(' '), img: /default\.(jpg|png)$/.test(x.image?.large || '') ? '' : x.image?.large || '' }));
    }
    let t = q; if (HAN.test(q)) { const s = await soft(J(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=ko&format=json&limit=5&origin=*`), {}); if (s.search?.length) t = (await soft(sparql(`SELECT ?e WHERE{VALUES ?i{${s.search.map(x => 'wd:' + x.id).join(' ')}} ?i rdfs:label ?e. FILTER(lang(?e)="en") FILTER EXISTS{?i wdt:P1441|wdt:P1080|wdt:P8345 ?x}}`), []))[0]?.e.value || q; }
    const r = await J(`https://${src.id}.fandom.com/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(t)}&gsrlimit=8&gsrnamespace=0&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&formatversion=2&origin=*`);
    r.query?.pages?.sort((a, b) => a.index - b.index); return (await pages(r)).filter(x => x.img).map(x => ({ ...x, alt: x.alt + ' ' + q }));
  }

  async function chars(src, next) { // -> {list:[{n, alt, img}], next}
    if (src.t === 'al') {
      const p = next || 1, d = await gql('query($i:Int,$p:Int){Media(id:$i){characters(sort:[ROLE,FAVOURITES_DESC],page:$p,perPage:25){pageInfo{hasNextPage} nodes{name{full native first last} image{large}}}}}', { i: src.id, p });
      const c = d.Media.characters, clean = s => (s || '').replace(/\s/g, ''), ko = await koNames(c.nodes.map(x => clean(x.name.native)), 'ja');
      return { list: c.nodes.map(x => ({ n: ko[clean(x.name.native)] || hangul(x.name) || x.name.full, alt: [x.name.full, x.name.native].filter(Boolean).join(' '), img: /default\.(jpg|png)$/.test(x.image?.large || '') ? '' : x.image?.large || '' })), next: c.pageInfo.hasNextPage ? p + 1 : 0 };
    }
    if (src.t === 'fd') {
      const get = (cat, cont) => J(`https://${src.id}.fandom.com/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent('Category:' + cat)}&gcmlimit=50&gcmnamespace=0&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&formatversion=2&origin=*${cont ? '&gcmcontinue=' + encodeURIComponent(cont) : ''}`);
      let cat, r; const good = x => (x.query?.pages || []).filter(p => p.thumbnail).length;
      if (next) { [cat, r] = [next.cat, await get(next.cat, next.c)]; } else {
        const cats = ['Playable Characters', 'Main Characters', 'Characters', 'Character', 'Champions', 'Heroes', 'Major Characters', 'Playable characters', 'Main characters', 'Major characters', 'Playable heroes', 'Individuals'], rs = await Promise.all(cats.map(c => soft(get(c), {})));
        let i = rs.findIndex(x => good(x) >= 8); if (i < 0) i = rs.map(good).reduce((b, v, k, a) => v > a[b] ? k : b, 0); [cat, r] = [cats[i], rs[i]];
      }
      const r2 = await pages(r); return { list: r2, next: r.continue?.gcmcontinue ? { cat, c: r.continue.gcmcontinue } : 0 };
    }
    const c = await J(`https://api.tvmaze.com/shows/${src.id}/cast`), seen = new Set(), l = c.map(x => ({ n: x.character.name, alt: x.person.name, img: x.character.image?.medium || '' })).filter(x => !seen.has(x.n) && seen.add(x.n));
    const ko = await koNames(l.map(x => x.n), 'en'); return { list: l.map(x => ({ ...x, alt: x.n + ' ' + x.alt, n: ko[x.n] || x.n })), next: 0 };
  }
  window.DATA = { search, chars, look, hangul };
})();
