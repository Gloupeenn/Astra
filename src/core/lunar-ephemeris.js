import { AU_KM, BODIES } from '../data/planet-elements.js';

const DAY_MS=86400000,DAY_S=86400,LUNAR_PERIOD_DAYS=27.321661,VELOCITY_STEP_S=600;
export const MOON_ORBIT_VISUAL_FACTOR=8;

function astronomy(){
  const engine=globalThis.Astronomy;
  if(!engine?.GeoVector||!engine?.Libration)throw new Error('El motor astronómico local no está cargado.');
  return engine;
}

export function lunarGeocentricEclipticAu(date){
  const engine=astronomy(),time=engine.MakeTime(date);
  const equatorial=engine.GeoVector(engine.Body.Moon,time,false);
  const ecliptic=engine.RotateVector(engine.Rotation_EQJ_ECL(),equatorial);
  return [ecliptic.x,ecliptic.y,ecliptic.z];
}

export function lunarStateAtUtc(date,earthState){
  if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw new TypeError('La fecha lunar debe ser una fecha UTC válida.');
  if(!earthState?.valid||!earthState.positionAu)return {bodyId:'moon',date,valid:false,positionAu:null,source:'Astronomy Engine lunar theory',reason:'No hay estado terrestre válido en esta fecha.'};
  const engine=astronomy(),time=engine.MakeTime(date),geo=lunarGeocentricEclipticAu(date),stepMs=VELOCITY_STEP_S*1000;
  const before=lunarGeocentricEclipticAu(new Date(date.getTime()-stepMs)),after=lunarGeocentricEclipticAu(new Date(date.getTime()+stepMs));
  const velocityAuS=geo.map((_,i)=>(after[i]-before[i])/(2*VELOCITY_STEP_S));
  const accelerationAuS2=geo.map((_,i)=>(after[i]-2*geo[i]+before[i])/(VELOCITY_STEP_S**2));
  const geocentricVelocityKmS=velocityAuS.map(value=>value*AU_KM);
  const earthVelocityKmS=earthState.velocityKmS||[0,0,0],velocityKmS=geocentricVelocityKmS.map((value,i)=>value+earthVelocityKmS[i]);
  const earthAccelerationMSS=earthState.accelerationMSS||[0,0,0];
  const accelerationMSS=accelerationAuS2.map((value,i)=>earthAccelerationMSS[i]+value*AU_KM*1000);
  const positionAu=earthState.positionAu.map((value,i)=>value+geo[i]),geoDistanceAu=Math.hypot(...geo),helioDistanceAu=Math.hypot(...positionAu);
  const illumination=engine.Illumination(engine.Body.Moon,time),libration=engine.Libration(time);
  const moon=BODIES.find(body=>body.id==='moon');
  return {
    bodyId:'moon',date,valid:true,modelId:'astronomy-engine-v2.1.19',source:'Astronomy Engine 2.1.19 · vector lunar geocéntrico EQJ transformado a ECL J2000',
    positionAu,geocentricAu:geo,geocentricVelocityKmS,speedKmS:Math.hypot(...velocityKmS),velocityKmS,accelerationMSS,
    helioDistanceAu,geoDistanceAu,radiusAu:moon.radiusKm/AU_KM,periodDays:LUNAR_PERIOD_DAYS,
    perihelionAu:null,aphelionAu:null,semiMajorAxisAu:null,eccentricity:null,inclinationDeg:null,ascendingNodeDeg:null,argumentPerihelionDeg:null,
    phaseAngleDeg:illumination.phase_angle,phaseFraction:illumination.phase_fraction,apparentMagnitude:illumination.mag,
    librationLongitudeDeg:libration.elon,librationLatitudeDeg:libration.elat,lunarDistanceKm:libration.dist_km,
    jdUtc:time.date.getTime()/DAY_MS+2440587.5,nominalError:'Teoría lunar analítica de Astronomy Engine; ver límites del modelo upstream.',
  };
}

export function lunarOrbitPath(date,count=180){
  if(!Number.isInteger(count)||count<16||count>720)throw new RangeError('El trazado lunar debe contener entre 16 y 720 segmentos.');
  const points=[];
  for(let i=0;i<=count;i++)points.push(lunarGeocentricEclipticAu(new Date(date.getTime()+LUNAR_PERIOD_DAYS*DAY_MS*i/count)));
  return points;
}
