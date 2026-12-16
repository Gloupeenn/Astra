import { AU_KM } from '../data/planet-elements.js';

export const AU_SCENE_SCALE=10;

export function mapDistance(distanceAu,compression=0){
  const r=Math.max(0,distanceAu);
  const c=Math.max(0,Math.min(1,compression));
  const compressed=10*Math.log1p(r/10);
  return ((1-c)*r+c*compressed)*AU_SCENE_SCALE;
}

export function limitDiscRadiusToOrbit(radiusScene,discCenter,orbitPoints,clearance=0.12){
  if(!orbitPoints?.length)return radiusScene;
  let nearest=Infinity;
  for(const point of orbitPoints){
    nearest=Math.min(nearest,Math.hypot(point[0]-discCenter[0],point[1]-discCenter[1],point[2]-discCenter[2]));
  }
  return Number.isFinite(nearest)?Math.min(radiusScene,nearest*Math.max(0,Math.min(.5,clearance))):radiusScene;
}

export function physicalRadiusScene(radiusKm){
  return radiusKm/AU_KM*AU_SCENE_SCALE;
}
