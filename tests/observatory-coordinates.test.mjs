import test from 'node:test';
import assert from 'node:assert/strict';
import { equatorialToHorizontal, gmstDeg } from '../src/core/coordinates.js';

test('equatorial-to-horizontal conversion places the local sidereal zenith at 90 degrees',()=>{
  const date=new Date('2026-12-16T00:00:00Z'),latitude=-34.917,longitude=-57.95;
  const rightAscension=(gmstDeg(date)+longitude+360)%360;
  const horizontal=equatorialToHorizontal(date,rightAscension,latitude,latitude,longitude);
  assert.ok(Math.abs(horizontal.altitudeDeg-90)<1e-8);
  assert.equal(horizontal.refractionApplied,false);
});
