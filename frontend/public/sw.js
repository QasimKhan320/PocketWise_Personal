const version="pocketwise-public-v1"
const assets=["/offline.html","/icon-192.png","/icon-512.png","/manifest.webmanifest"]
self.addEventListener("install",e=>e.waitUntil(caches.open(version).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())))
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith("pocketwise-public-")&&k!==version)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener("fetch",e=>{
 const url=new URL(e.request.url)
 if(e.request.method!=="GET"||url.origin!==location.origin||url.pathname.startsWith("/api/"))return
 if(assets.includes(url.pathname))e.respondWith(caches.match(url.pathname).then(r=>r||fetch(e.request)))
 else if(e.request.mode==="navigate")e.respondWith(fetch(e.request).catch(()=>caches.match("/offline.html")))
})
