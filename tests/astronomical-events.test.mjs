import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { upcomingEclipses } from '../src/core/astronomical-events.js';

if(!globalThis.Astronomy){const sandbox={Date};sandbox.globalThis=sandbox;runInNewContext(readFileSync(new URL('../src/vendor/astronomy-engine.browser.min.js',import.meta.url),'utf8'),sandbox);globalThis.Astronomy=sandbox.Astronomy;}

test('eclipse engine returns dated global events and a local eclipse with timed contacts',()=>{
  const result=upcomingEclipses(new Date('2026-12-16T00:00:00Z'),{latitude:-34.917,longitude:-57.95});
  assert.equal(result.valid,true);
  assert.equal(result.engineVersion,'2.1.19');
  assert.ok(result.events.some(event=>event.type==='solar-global'&&event.peakUtc instanceof Date));
  assert.ok(result.events.some(event=>event.type==='lunar-global'&&event.peakUtc instanceof Date));
  assert.ok(result.events.every((event,index)=>index===0||event.peakUtc>=result.events[index-1].peakUtc));
  assert.ok(result.localSolar.peakUtc instanceof Date);
  assert.ok(result.localSolar.beginUtc instanceof Date&&result.localSolar.endUtc instanceof Date);
  assert.ok(result.localSolar.durationMinutes>0);
  assert.ok(result.localSolar.obscuration>0&&result.localSolar.obscuration<=1);
});

test('eclipse observer validates geodetic coordinates',()=>{
  assert.throws(()=>upcomingEclipses(new Date('2026-12-16T00:00:00Z'),{latitude:91,longitude:0}),RangeError);
});
