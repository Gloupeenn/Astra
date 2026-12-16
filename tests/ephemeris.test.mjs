import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BODIES, AU_KM } from '../src/data/planet-elements.js';
import { positionAtTdb, stateAtUtc, getModelEnvelope, lightTimePosition, utcToJd, utcToTdbJd } from '../src/core/ephemeris.js';
import { equatorialCoordinates, solarEvents, sunAltitudeAzimuth } from '../src/core/coordinates.js';

const marsRef=JSON.parse(await readFile(new URL('./fixtures/mars-j2000-horizons.json',import.meta.url),'utf8'));

test('catalog contains the Sun, eight planets and Moon with source links',()=>{
  assert.equal(BODIES.length,10);
  assert.equal(BODIES.filter(body=>body.kind==='planet').length,8);
  assert.equal(BODIES.filter(body=>body.kind==='satellite').length,1);
  assert.ok(BODIES.every(body=>body.source.startsWith('https://nssdc.gsfc.nasa.gov/')));
});

test('J2000 Mars vector is inside the published JPL approximate-position tolerance',()=>{
  const actual=positionAtTdb('mars',2451545.0);
  const expected=marsRef.position;
  const dot=actual.reduce((sum,x,i)=>sum+x*expected[i],0);
  const normA=Math.hypot(...actual),normB=Math.hypot(...expected);
  const angularError=Math.acos(Math.min(1,dot/(normA*normB)))*180/Math.PI*3600;
  const rangeErrorKm=Math.abs(normA-normB)*AU_KM;
  assert.ok(angularError<45,`angular error ${angularError.toFixed(2)} arcsec`);
  assert.ok(rangeErrorKm<26000,`range error ${rangeErrorKm.toFixed(0)} km`);
});

test('J2000 Mars velocity agrees with the geometric Horizons reference',()=>{
  const utc=new Date(Date.parse('2000-01-01T12:00:00.000Z')-69.184*1000);
  const actual=stateAtUtc('mars',utc).velocityKmS;
  const expected=marsRef.velocityAuPerDay.map(value=>value*AU_KM/86400);
  const errorKmS=Math.hypot(...actual.map((value,index)=>value-expected[index]));
  assert.ok(errorKmS<0.01,`velocity vector error ${errorKmS.toFixed(5)} km/s`);
});

test('UTC and TDB conversions use the documented fixed offset',()=>{
  const utc=new Date('2000-01-01T12:00:00.000Z');
  assert.equal(utcToJd(utc),2451545.0);
  assert.ok(Math.abs((utcToTdbJd(utc)-utcToJd(utc))*86400-69.184)<1e-4);
});

test('states include finite position, velocity, acceleration and distinct distances',()=>{
  const result=stateAtUtc('mars',new Date('2026-12-15T00:00:00Z'));
  assert.equal(result.valid,true);
  assert.equal(result.modelId,'modern');
  assert.ok(result.positionAu.every(Number.isFinite));
  assert.ok(result.velocityKmS.every(Number.isFinite));
  assert.ok(result.accelerationMSS.every(Number.isFinite));
  for(const key of ['semiMajorAxisAu','eccentricity','inclinationDeg','ascendingNodeDeg','argumentPerihelionDeg','meanAnomalyDeg','eccentricAnomalyDeg','trueAnomalyDeg'])assert.ok(Number.isFinite(result[key]),`${key} should be finite`);
  assert.ok(result.helioDistanceAu>1);
  assert.ok(result.geoDistanceAu>0);
  assert.ok(result.speedKmS>0);
});

test('the Sun has no fabricated orbital elements',()=>{
  const sun=stateAtUtc('sun',new Date('2026-12-15T00:00:00Z'));
  assert.deepEqual(sun.positionAu,[0,0,0]);
  assert.equal(sun.eccentricity,null);
  assert.equal(sun.inclinationDeg,null);
});

test('JPL model validity limits are explicit',()=>{
  assert.equal(getModelEnvelope(new Date('2026-01-01T00:00:00Z')).valid,true);
  assert.equal(getModelEnvelope(new Date('2500-01-01T00:00:00Z')).id,'extended');
  const oldest=new Date(0);oldest.setUTCFullYear(-2999,0,1);oldest.setUTCHours(0,0,0,0);
  const latest=new Date('3000-12-31T23:59:59Z');
  assert.equal(getModelEnvelope(oldest).valid,true);
  assert.equal(getModelEnvelope(latest).valid,true);
  assert.ok(stateAtUtc('mars',oldest).velocityKmS.every(Number.isFinite));
  assert.ok(stateAtUtc('mars',latest).accelerationMSS.every(Number.isFinite));
  assert.equal(getModelEnvelope(new Date('3001-01-02T00:00:00Z')).valid,false);
  assert.equal(getModelEnvelope(new Date('4000-01-01T00:00:00Z')).valid,false);
  assert.equal(positionAtTdb('mars',3000000),null);
});

test('light-time diagnostic is positive and does not replace the geometric state',()=>{
  const date=new Date('2000-01-01T12:00:00Z');
  const geometric=stateAtUtc('mars',date);
  const retarded=lightTimePosition('mars','earth',date);
  assert.ok(retarded.lightTimeMinutes>0);
  assert.ok(retarded.distanceAu>0);
  assert.ok(geometric.positionAu.every(Number.isFinite));
});

test('equatorial conversion returns bounded declination and normalized right ascension',()=>{
  const coords=equatorialCoordinates([1,2,3]);
  assert.ok(coords.raDeg>=0&&coords.raDeg<360);
  assert.ok(coords.decDeg>=-90&&coords.decDeg<=90);
});

test('solar altitude distinguishes local noon from local night',()=>{
  const noon=sunAltitudeAzimuth(new Date('2026-03-20T12:00:00Z'),0,0);
  const midnight=sunAltitudeAzimuth(new Date('2026-03-20T00:00:00Z'),0,0);
  assert.ok(noon.altitudeDeg>80,`noon altitude ${noon.altitudeDeg}`);
  assert.ok(midnight.altitudeDeg< -80,`night altitude ${midnight.altitudeDeg}`);
  assert.ok(noon.azimuthDeg>=0&&noon.azimuthDeg<360);
});

test('sunrise and sunset are independently calculated for La Plata',()=>{
  const events=solarEvents(new Date('2026-03-20T12:00:00Z'),-34.917,-57.95,-.833);
  assert.ok(events.sunrise instanceof Date);
  assert.ok(events.sunset instanceof Date);
  assert.ok(events.sunrise<events.sunset);
  assert.ok(Math.abs(events.sunset-events.sunrise)<20*3600000);
});

test('solar events stay in longitude-local order across the date line',()=>{
  for(const longitude of [-150,150]){
    const events=solarEvents(new Date('2026-03-20T12:00:00Z'),0,longitude,-.833);
    assert.ok(events.sunrise instanceof Date);
    assert.ok(events.sunset instanceof Date);
    assert.ok(events.sunrise<events.sunset);
    assert.ok(events.sunset-events.sunrise<24*3600000);
  }
});

test('solar events preserve ancient proleptic Gregorian years',()=>{
  const ancientDate=new Date(0);
  ancientDate.setUTCFullYear(50,2,20);
  ancientDate.setUTCHours(12,0,0,0);
  const events=solarEvents(ancientDate,-34.917,-57.95,-.833);
  assert.ok(events.sunrise instanceof Date);
  assert.ok(events.sunset instanceof Date);
  assert.equal(events.sunrise.getUTCFullYear(),50);
  assert.equal(events.sunset.getUTCFullYear(),50);
  assert.ok(events.sunrise<events.sunset);
});
