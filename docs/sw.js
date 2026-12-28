// Bump on every release that changes the cached app or its puzzle data.
const version='duel-solo-21';
const core=[
  './','./style.css','./studio.css','./extras.css','./messages.js','./i18n.js',
  './config.js','./sounds.js','./game.js','./lesson.js','./profiles.js','./extras.js',
  './scan-ui.mjs','./scanner.mjs','./digit-weights.mjs',
  './engine.mjs','./puzzles.mjs','./learn/','./learn/learn.mjs','./learn/learn.css',
  './learn/positions.json','./learn/course.mjs'
];
const media=['./learn/solved.mp3','./learn/complete.mp3','./icons/duel-180.png'];
const address=path=>new URL(path,self.registration.scope).href;
const urls=new Map([...core,...media].map(path=>[new URL(address(path)).pathname,address(path)]));
for(const path of ['./','./learn/']) {
  urls.set(new URL(address(path+'index.html')).pathname,address(path));
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version);
  // Only switch releases once the entire playable app is ready.
  await cache.addAll(core.map(path=>new Request(address(path),{cache:'reload'})));
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) {
    if(key.startsWith('duel-solo-')&&key!==version)await caches.delete(key);
  }
  await self.clients.claim();
})()));

// A slow icon or sound download must not hold up activation or navigation.
self.addEventListener('message',event=>{
  if(event.data!=='warm-media')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(version);
    await Promise.allSettled(media.map(async path=>{
      if(!await cache.match(address(path)))await cache.add(address(path));
    }));
  })());
});

self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
  // Room and offline query strings use the same HTML. Never cache API responses.
  const key=urls.get(url.pathname);
  if(!key)return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const saved=await cache.match(key);
    if(saved)return saved;
    const response=await fetch(key);
    if(response.ok)await cache.put(key,response.clone()).catch(()=>{});
    return response;
  })());
});
