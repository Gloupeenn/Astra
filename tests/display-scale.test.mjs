import test from 'node:test';
import assert from 'node:assert/strict';
import { BODIES } from '../src/data/planet-elements.js';
import { limitDiscRadiusToOrbit, mapDistance, physicalRadiusScene } from '../src/core/display-scale.js';

test('exploration mode never draws the solar disk across Mercury orbital path',()=>{
  const sun=BODIES.find(body=>body.id==='sun');
  for(const compression of [0,.65,1])for(const sizeScale of [1,300,500]){
    const perihelionScene=mapDistance(.307,compression);
    const orbitPoints=[];
    for(let i=0;i<360;i++){const angle=i/360*Math.PI*2;orbitPoints.push([perihelionScene*Math.cos(angle),perihelionScene*Math.sin(angle),0]);}
    const rawSolarRadius=physicalRadiusScene(sun.radiusKm)*sizeScale;
    const displayRadius=limitDiscRadiusToOrbit(rawSolarRadius,[0,0,0],orbitPoints,.14);
    assert.ok(displayRadius<perihelionScene,`Sun radius must be inside Mercury perihelion (${compression}, ${sizeScale})`);
    assert.ok(displayRadius<=perihelionScene*.140001);
  }
});

test('physical display mode preserves the compiled radius conversion',()=>{
  for(const body of BODIES)assert.ok(Math.abs(physicalRadiusScene(body.radiusKm)-body.radiusKm/149597870.7*10)<1e-15);
});

test('visual distance compression is monotonic and does not change astronomical AU data',()=>{
  const samples=[.1,.3,.7,1,5,30];
  for(let i=1;i<samples.length;i++)assert.ok(mapDistance(samples[i],.65)>mapDistance(samples[i-1],.65));
  assert.equal(mapDistance(1,0),10);
  assert.ok(mapDistance(30,1)<mapDistance(30,0));
});
