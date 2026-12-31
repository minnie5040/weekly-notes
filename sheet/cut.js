// 누끼. AI(그림 전용 모델, 브라우저 안에서 실행)와 단색 배경 지우기 두 가지.
(() => {
  const src = `const CDN='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/',HF='https://huggingface.co/onnx-community/anime-seg-ONNX/resolve/main/onnx/';
importScripts(CDN+'ort.webgpu.min.js');ort.env.wasm.wasmPaths=CDN;ort.env.wasm.numThreads=1;let S;
async function file(name){const u=HF+name;let c;try{c=await caches.open('sheet-model');const h=await c.match(u);if(h)return new Uint8Array(await h.arrayBuffer())}catch{}
const r=await fetch(u);if(!r.ok)throw new Error('download');const total=+r.headers.get('content-length')||0,rd=r.body.getReader(),a=[];let n=0,last=-1;for(;;){const {done,value}=await rd.read();if(done)break;a.push(value);n+=value.length;const p=total?Math.min(99,n/total*100|0):-1,mb=n/1e6|0;if((p<0?mb:p)!==last){last=p<0?mb:p;postMessage({p,mb})}}
const b=new Uint8Array(await new Blob(a).arrayBuffer());try{await c?.put(u,new Response(b))}catch{}return b}
function patch(u){const T=[101,105,108,95,109,111,100,101];for(let i=u.indexOf(99);i>=0;i=u.indexOf(99,i+1)){let j=0;while(j<8&&u[i+1+j]===T[j])j++;if(j===8&&u[i+9]===24&&u[i+10]===1)u[i+10]=0}return u}
async function load(){let gpu=false;try{const a=await navigator.gpu?.requestAdapter();gpu=!!a?.features.has('shader-f16')}catch{}
if(gpu)try{return await ort.InferenceSession.create(patch(await file('model_fp16.onnx')),{executionProviders:['webgpu']})}catch(e){if(e.message==='download')throw e}
postMessage({slow:1});return ort.InferenceSession.create(await file('model_uint8.onnx'),{executionProviders:['wasm']})}
let q=Promise.resolve();onmessage=e=>{q=q.then(()=>go(e.data))};
async function go({id,b}){try{S||=load();let s;try{s=await S}catch(e){S=null;throw e}postMessage({run:1});const N=1024,bm=await createImageBitmap(b),k=N/Math.max(bm.width,bm.height),w=Math.round(bm.width*k),h=Math.round(bm.height*k),x=(N-w)>>1,y=(N-h)>>1,c=new OffscreenCanvas(N,N),g=c.getContext('2d',{willReadFrequently:true});g.fillRect(0,0,N,N);g.drawImage(bm,x,y,w,h);
const p=g.getImageData(0,0,N,N).data,n=N*N,f=new Float32Array(3*n);for(let i=0;i<n;i++){f[i]=p[i*4]/255;f[n+i]=p[i*4+1]/255;f[2*n+i]=p[i*4+2]/255}
const o=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',f,[1,3,N,N])}),m=o[s.outputNames[0]].data,im=g.createImageData(N,N);let on=0;for(let i=0;i<n;i++){const v=Math.max(0,Math.min(1,m[i]));on+=v;im.data[i*4+3]=v*255}if(on<n*.004)throw new Error('empty');g.putImageData(im,0,0);
const r=new OffscreenCanvas(bm.width,bm.height),G=r.getContext('2d');G.drawImage(bm,0,0);G.globalCompositeOperation='destination-in';G.drawImage(c,x,y,w,h,0,0,bm.width,bm.height);postMessage({id,b:await r.convertToBlob({type:'image/webp',quality:.88})})}catch(e){postMessage({id,e:e.message==='empty'?'인물을 찾지 못했어요. 단색 배경 지우기를 써보세요.':e.message==='download'||/fetch|network/i.test(e.message)?'누끼 파일을 받지 못했어요. 네트워크에서 막혔을 수 있어요.':'누끼를 따지 못했어요. 단색 배경 지우기를 써보세요.'})}}`;
  let w, n = 0; const jobs = new Map();
  function ai(b, say) {
    if (!w) {
      try { w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); } catch { return Promise.reject(new Error('이 브라우저에서는 자동 누끼를 쓸 수 없어요.')); }
      const all = m => jobs.forEach(j => j.say(m));
      w.onmessage = ({ data: d }) => {
        if ('p' in d) all(`누끼 파일 받는 중 ${d.p >= 0 ? d.p + '%' : d.mb + 'MB'} (처음 한 번만)`); else if (d.slow) all('그래픽 가속이 없어 1분쯤 걸려요'); else if (d.run) all('누끼 따는 중');
        const j = jobs.get(d.id); if (j) { jobs.delete(d.id); d.b ? j.ok(d.b) : j.no(new Error(d.e)); }
      };
      w.onerror = () => { jobs.forEach(j => j.no(new Error('누끼 기능을 불러오지 못했어요. 네트워크에서 막혔을 수 있어요.'))); jobs.clear(); w.terminate(); w = null; };
    }
    say('누끼 준비 중'); return new Promise((ok, no) => { jobs.set(++n, { ok, no, say }); w.postMessage({ id: n, b }); });
  }
  async function flat(b, tol) { // 가장자리와 이어진 비슷한 색을 지운다
    const bm = await createImageBitmap(b), W = bm.width, H = bm.height, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0);
    const im = g.getImageData(0, 0, W, H), d = im.data, seen = new Uint8Array(W * H), st = [], lim = tol * tol * 3;
    const edge = []; for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
    const count = {}; for (const i of edge) { const k = (d[i * 4] >> 4) + ',' + (d[i * 4 + 1] >> 4) + ',' + (d[i * 4 + 2] >> 4); (count[k] ||= []).push(i); }
    const top = Object.values(count).sort((a, z) => z.length - a.length)[0], ref = [0, 1, 2].map(k => top.reduce((s, i) => s + d[i * 4 + k], 0) / top.length);
    const near = i => (d[i * 4] - ref[0]) ** 2 + (d[i * 4 + 1] - ref[1]) ** 2 + (d[i * 4 + 2] - ref[2]) ** 2;
    const push = i => { if (!seen[i] && near(i) < lim) { seen[i] = 1; st.push(i); } }; edge.forEach(push);
    while (st.length) { const i = st.pop(), x = i % W; d[i * 4 + 3] = 0; if (x) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < W * (H - 1)) push(i + W); }
    for (let i = 0; i < W * H; i++) if (!seen[i] && near(i) < lim * 2.2 && ((i % W && seen[i - 1]) || seen[i + 1] || seen[i - W] || seen[i + W])) d[i * 4 + 3] = 120;
    g.putImageData(im, 0, 0); return new Promise(r => c.toBlob(r, 'image/webp', .88));
  }
  window.CUT = { ai, flat };
})();
