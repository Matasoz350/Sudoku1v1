const version='duel-solo-10';
const assets=['./messages.js','./i18n.js','./learn/solved.mp3','./learn/complete.mp3','./learn/','./learn/index.html','./learn/learn.mjs','./learn/learn.css','./learn/positions.json','./learn/course.mjs','./','./index.html','./style.css','./studio.css','./extras.css','./config.js','./game.js','./lesson.js','./profiles.js','./sounds.js','./extras.js','./engine.mjs','./puzzles.mjs','./icons/duel-180.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(assets))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('duel-solo-')&&key!==version)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==location.origin)return;
  const key=assets.find(path=>new URL(path,self.registration.scope).pathname===url.pathname);
  if(!key)return;
  e.respondWith((async()=>{
    const cache=await caches.open(version);
    try{
      const response=await fetch(e.request);
      if(response.ok)await cache.put(key,response.clone()).catch(()=>{});
      return response;
    }catch{return await cache.match(key)||Response.error();}
  })());
});
