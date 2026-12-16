const CACHE_NAME='astra-static-v4';
const BASE=new URL('./',self.registration.scope);
const FILES=[
  './','./index.html','./styles.css','./manifest.webmanifest','./assets/astra-mark.svg','./assets/textures/manifest.json',
  './assets/textures/sun.jpg','./assets/textures/mercury.jpg','./assets/textures/venus-surface.jpg','./assets/textures/venus-atmosphere.jpg',
  './assets/textures/earth-day.jpg','./assets/textures/earth-night.jpg','./assets/textures/earth-clouds.jpg','./assets/textures/earth-normal.png','./assets/textures/earth-specular.png',
  './assets/textures/mars.jpg','./assets/textures/jupiter.jpg','./assets/textures/saturn.jpg','./assets/textures/saturn-ring-alpha.png','./assets/textures/uranus.jpg','./assets/textures/neptune.jpg','./assets/textures/moon.jpg',
  './src/app.js','./src/core/ephemeris.js','./src/core/lunar-ephemeris.js','./src/core/astronomical-events.js','./src/core/camera-motion.js','./src/core/starfield.js','./src/core/coordinates.js','./src/core/display-scale.js','./src/core/webgl-renderer.js','./src/core/earth-worker.js','./src/data/planet-elements.js','./src/data/visual-textures.js',
  './src/vendor/astronomy-engine.browser.min.js','./src/vendor/ASTRONOMY-ENGINE-LICENSE.txt',
  './data/earth/ne_110m_land.geojson','./data/earth/ne_10m_land.geojson','./data/earth/ne_110m_populated_places.geojson',
  './docs/SCIENTIFIC_MODEL.md','./docs/FEATURE_STATUS.md','./data/manifest.json'
];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{const cache=await caches.open(CACHE_NAME);await cache.addAll(FILES.map(path=>new URL(path,BASE)));await self.skipWaiting();})());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('astra-static-')&&key!==CACHE_NAME)await caches.delete(key);await self.clients.claim();})());
});
self.addEventListener('fetch',event=>{
  const request=event.request;if(request.method!=='GET')return;
  const url=new URL(request.url);if(url.origin!==self.location.origin)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME),cached=await cache.match(request,{ignoreSearch:true});
    if(cached)return cached;
    try{const response=await fetch(request);if(response.ok&&response.type==='basic')cache.put(request,response.clone());return response;}
    catch(error){if(request.mode==='navigate')return cache.match(new URL('./index.html',BASE));throw error;}
  })());
});
