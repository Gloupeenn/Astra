import test from 'node:test';
import assert from 'node:assert/strict';
import { createCameraState, requestCameraZoom, setCameraInertia, setCameraPose, smoothCameraStep, wrapAngleDelta } from '../src/core/camera-motion.js';

test('camera pose changes smoothly and zoom interpolates logarithmically',()=>{
  const camera=createCameraState({yaw:0,pitch:0,radius:100,target:[0,0,0]});
  requestCameraZoom(camera,Math.log(4)*1000);
  assert.equal(camera.goalRadius,400);
  assert.equal(camera.radius,100);
  smoothCameraStep(camera,1/60);
  assert.ok(camera.radius>100&&camera.radius<400);
  for(let i=0;i<120;i++)smoothCameraStep(camera,1/60);
  assert.ok(Math.abs(camera.radius-400)<1e-8);
});

test('camera focus uses the short angular path across the wrap boundary',()=>{
  const camera=createCameraState({yaw:Math.PI-.05,pitch:0,radius:10,target:[0,0,0]});
  setCameraPose(camera,{yaw:-Math.PI+.05});
  assert.ok(Math.abs(wrapAngleDelta(camera.goalYaw,camera.yaw)-.1)<1e-10);
  smoothCameraStep(camera,1/60);
  assert.ok(Math.abs(camera.yaw)>3.0);
});

test('camera clips zoom limits and clamps pitch to avoid pole singularities',()=>{
  const camera=createCameraState({yaw:0,pitch:0,radius:1e7,target:[0,0,0]});
  requestCameraZoom(camera,-1e9);
  assert.equal(camera.goalRadius,1e-7);
  setCameraPose(camera,{pitch:9,radius:1e9});
  assert.ok(camera.goalPitch<Math.PI/2&&camera.goalPitch>-Math.PI/2);
  assert.equal(camera.goalRadius,1e7);
});

test('camera drag inertia carries the view briefly and clamps sudden pointer spikes',()=>{
  const camera=createCameraState({radius:10,target:[0,0,0]});
  setCameraInertia(camera,[100,0,0]);
  assert.equal(Math.hypot(...camera.linearVelocity),15);
  const initial=camera.goalTarget[0];
  smoothCameraStep(camera,.05);
  assert.ok(camera.goalTarget[0]>initial);
  assert.ok(camera.linearVelocity[0]<15);
});

test('camera does not add inertial drift while the pointer is still dragging',()=>{
  const camera=createCameraState({radius:10,target:[0,0,0]});
  setCameraInertia(camera,[10,0,0]);camera.pointerDown=true;
  smoothCameraStep(camera,.05);
  assert.equal(camera.goalTarget[0],0);
  assert.equal(camera.linearVelocity[0],10);
  camera.pointerDown=false;smoothCameraStep(camera,.05);
  assert.ok(camera.goalTarget[0]>0);
});
