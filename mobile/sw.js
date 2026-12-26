const cacheName="flow-mobile-workspace-4",files=["imports.js", "productivity.js", "planner.js", "planner.css", "scenery.js", "scenery.css", "navigation.js", "pages.js", "workspace.js", "workspace.css", "app.js", "attachments.js", "attachment-editor.js", "project-order.js", "task-drag.js", "data.js", "version.js", "studio.js", "direct.js", "peer.min.js", "sync.js", "studio.css", "i18n.js", "styles.css", "assets/flow-logo.svg", "assets/icon-192.png", "assets/icon-512.png", "mobile.js", "pocket.css", "pocket.js", "index.html", "manifest.webmanifest"];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(files.map(file=>new Request(new URL(file,self.registration.scope),{cache:"reload"})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith("flow-mobile-")&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=="GET"||!req.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const file=req.mode==="navigate"?new URL("index.html",self.registration.scope).href:req;
    return await cache.match(file)||fetch(req);
  })());
});
