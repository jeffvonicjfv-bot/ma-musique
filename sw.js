// Changer le numéro de version à chaque mise en ligne. L'appli s'ouvre depuis la copie locale, rafraîchie en arrière-plan. Ne touche jamais aux appels Spotify.
const C='mm-22',F=['./','index.html','style.css','app.js','styles.json','map.json','bios.json','time.json','manifest.webmanifest','icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('mm-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
// Pochettes et photos : gardées sur l'appareil, les plus anciennes partent au-delà de 1 200.
const I='images-1',no=new Set();const trim=async c=>{const k=await c.keys();if(k.length>1200)await Promise.all(k.slice(0,300).map(x=>c.delete(x)))};
const img=async e=>{const u=e.request.url,h=new URL(u).host,c=await caches.open(I),m=await c.match(u);if(m)return m;if(!no.has(h))try{const r=await fetch(u,{mode:'cors',credentials:'omit'});if(r.ok){e.waitUntil(c.put(u,r.clone()).then(()=>Math.random()<.02&&trim(c)).catch(()=>{}));return r}}catch{no.add(h)}return fetch(e.request)};
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;if(e.request.destination==='image'&&/\.(scdn\.co|spotifycdn\.com)$/.test(u.host))return e.respondWith(img(e));if(u.origin!==location.origin||u.search)return;
 e.respondWith(caches.open(C).then(async c=>{const m=await c.match(e.request.url),n=fetch(e.request.url,{cache:'no-cache'}).then(r=>{if(r.ok)return c.put(e.request.url,r.clone()).then(()=>r);return r});if(m){e.waitUntil(n.catch(()=>{}));return m}return n.catch(()=>c.match('index.html'))}))});
