import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';

const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
function vertexCount(value){
  if(!Array.isArray(value))return 0;
  if(value.length>=2&&typeof value[0]==='number'&&typeof value[1]==='number')return 1;
  return value.reduce((sum,item)=>sum+vertexCount(item),0);
}

test('GitHub Pages assets resolve under a repository subpath',async()=>{
  const html=await read('index.html');
  assert.match(html,/<base href="\.\/">/);
  assert.match(html,/<script type="module" src="\.\/src\/app\.js">/);
  assert.match(html,/estrellas de fondo: ilustrativas/i);
  const appUrl=new URL('./src/app.js','https://example.github.io/astra-site/');
  assert.equal(new URL('../sw.js',appUrl).pathname,'/astra-site/sw.js');
  assert.equal(new URL('../',appUrl).pathname,'/astra-site/');
  assert.equal(new URL('../data/earth/ne_110m_land.geojson',appUrl).pathname,'/astra-site/data/earth/ne_110m_land.geojson');
});

test('service worker precaches the application, scientific modules and offline data',async()=>{
  const sw=await read('sw.js');
  for(const path of ['index.html','src/app.js','src/core/ephemeris.js','src/core/lunar-ephemeris.js','src/core/astronomical-events.js','src/core/camera-motion.js','src/core/starfield.js','src/core/display-scale.js','src/core/earth-worker.js','src/vendor/astronomy-engine.browser.min.js','src/vendor/ASTRONOMY-ENGINE-LICENSE.txt','data/earth/ne_110m_land.geojson','data/earth/ne_10m_land.geojson','data/earth/ne_110m_populated_places.geojson','assets/textures/manifest.json']){
    assert.ok(sw.includes(`'./${path}'`),`${path} should be cached for offline use`);
    await access(new URL(path,root),constants.R_OK);
  }
  assert.match(sw,/url\.origin!==self\.location\.origin/);
});

test('bundled Natural Earth files are valid and the 1:10m land set has more geometry',async()=>{
  const [lowText,highText,cityText]=await Promise.all([read('data/earth/ne_110m_land.geojson'),read('data/earth/ne_10m_land.geojson'),read('data/earth/ne_110m_populated_places.geojson')]);
  const low=JSON.parse(lowText),high=JSON.parse(highText),cities=JSON.parse(cityText);
  assert.equal(low.type,'FeatureCollection');assert.equal(high.type,'FeatureCollection');assert.equal(cities.type,'FeatureCollection');
  assert.ok(vertexCount(high.features.map(feature=>feature.geometry.coordinates))>vertexCount(low.features.map(feature=>feature.geometry.coordinates)));
  assert.ok(cities.features.some(feature=>feature.properties.TIMEZONE==='America/Argentina/Buenos_Aires'));
});

test('runtime data acquisition stays local and the provenance manifest is versioned',async()=>{
  const [app,worker,manifestText]=await Promise.all([read('src/app.js'),read('src/core/earth-worker.js'),read('data/manifest.json')]);
  assert.doesNotMatch(app,/fetch\(['"]https?:/);
  assert.doesNotMatch(worker,/fetch\(['"]https?:/);
  const manifest=JSON.parse(manifestText);
  assert.equal(manifest.datasetSnapshotDate,'2026-12-15');
  assert.ok(manifest.earth.some(item=>item.resolution==='1:10m'));
  assert.equal(manifest.astronomy.provider,'NASA/JPL Solar System Dynamics');
  for(const dataset of manifest.earth){
    const bytes=await readFile(new URL(`data/earth/${dataset.file}`,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(),dataset.sha256,`${dataset.file} checksum`);
  }
});

test('planet textures are licensed, versioned, hashed and included in the offline cache',async()=>{
  const [manifestText,sw]=await Promise.all([read('assets/textures/manifest.json'),read('sw.js')]);
  const manifest=JSON.parse(manifestText);
  assert.match(manifest.license,/CC BY 4\.0/);
  assert.match(manifest.attribution,/Solar System Scope/);
  assert.ok(manifest.assets.length>=15);
  for(const asset of manifest.assets){
    const path=`assets/textures/${asset.file}`,bytes=await readFile(new URL(path,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256,`${asset.file} checksum`);
    assert.ok(sw.includes(`'./${path}'`),`${asset.file} should be available offline`);
  }
});
