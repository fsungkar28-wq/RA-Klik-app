const C='rach-klik-v1';
const F=["./", "asset/icon.png", "asset/icon_beranda.jpg", "asset/logo.png", "firebase-config.js", "html5-qrcode.min.js", "icon-192.png", "icon-512.png", "index.html", "laporan.js", "leaflet.css", "leaflet.js", "manifest.json"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('rach-klik-')&&x!==C).map(x=>caches.delete(x)))));self.clients.claim();});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
e.respondWith(fetch(r).then(s=>{if(s.ok){const k=s.clone();caches.open(C).then(c=>c.put(r,k));}return s;}).catch(()=>caches.match(r,{ignoreSearch:true})));});
