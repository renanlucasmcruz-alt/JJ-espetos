/* Service worker: o app abre mesmo com internet fraca. Os dados (Supabase) nunca passam pelo cache. */
const V='jj-v2';
const SHELL=['/','/index.html','/pedir.html','/manifest.webmanifest','/pedir.webmanifest','/css/fonte.css','/js/config.js','/js/pix.js','/js/nuvem.js','/js/entrada.js','/vendor/supabase.js','/vendor/qrcode.js','/icons/icon-192.png','/fonts/inter-latin-400-normal.woff2','/fonts/inter-latin-500-normal.woff2','/fonts/inter-latin-600-normal.woff2','/fonts/inter-latin-700-normal.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin)return;
 /* Tudo do próprio site: tenta a internet primeiro (pega a versão nova), e usa o guardado se cair. */
 const alvo=e.request.mode==='navigate'?(u.pathname.startsWith('/pedir')?'/pedir.html':'/index.html'):null;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(V).then(c=>c.put(alvo||e.request,cp))}return r})
  .catch(()=>caches.match(alvo||e.request).then(h=>h||caches.match('/index.html'))));
});
