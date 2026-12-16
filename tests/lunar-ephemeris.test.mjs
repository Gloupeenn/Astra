import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { AU_KM } from '../src/data/planet-elements.js';
import { allStates, stateAtUtc } from '../src/core/ephemeris.js';
import { lunarGeocentricEclipticAu, lunarOrbitPath } from '../src/core/lunar-ephemeris.js';

if(!globalThis.Astronomy){const sandbox={Date};sandbox.globalThis=sandbox;runInNewContext(readFileSync(new URL('../src/vendor/astronomy-engine.browser.min.js',import.meta.url),'utf8'),sandbox);globalThis.Astronomy=sandbox.Astronomy;}

test('Moon state uses an engine vector in the same ecliptic frame and retains physical distance',()=>{
  const date=new Date('2026-12-16T00:00:00Z'),states=allStates(date),earth=states.find(item=>item.bodyId==='earth'),moon=states.find(item=>item.bodyId==='moon');
  assert.equal(moon.valid,true);
  assert.equal(moon.modelId,'astronomy-engine-v2.1.19');
  assert.ok(moon.positionAu.every(Number.isFinite));
  assert.ok(Math.abs(moon.geoDistanceAu*AU_KM-396234.04)<2);
  assert.ok(moon.velocityKmS.every(Number.isFinite));
  assert.ok(moon.accelerationMSS.every(Number.isFinite));
  assert.ok(Math.abs(moon.positionAu.reduce((sum,value,i)=>sum+value-earth.positionAu[i]-moon.geocentricAu[i],0))<1e-12);
  assert.ok(moon.phaseFraction>=0&&moon.phaseFraction<=1);
  assert.ok(Number.isFinite(moon.librationLongitudeDeg)&&Number.isFinite(moon.librationLatitudeDeg));
});

test('Moon orbital path is date-driven, bounded, and generated from lunar vectors',()=>{
  const date=new Date('2026-12-16T00:00:00Z'),path=lunarOrbitPath(date,48),instant=lunarGeocentricEclipticAu(date);
  assert.equal(path.length,49);
  assert.ok(path.every(point=>point.every(Number.isFinite)));
  assert.ok(Math.hypot(...path[0].map((value,i)=>value-instant[i]))<1e-12);
  assert.ok(Math.hypot(...path[0].map((value,i)=>value-path.at(-1)[i]))<6e-5);
  assert.equal(stateAtUtc('moon',date).bodyId,'moon');
});
