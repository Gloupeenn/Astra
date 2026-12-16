import { ORBIT_MODELS, BODIES, AU_KM } from '../data/planet-elements.js';
import { lunarGeocentricEclipticAu, lunarStateAtUtc } from './lunar-ephemeris.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
export const C_KM_S = 299792.458;
export const DAY_SECONDS = 86400;
export const TDB_MINUS_UTC_SECONDS = 69.184; // current TT-UTC; periodic TDB terms are omitted

export function utcToJd(date) {
  return date.getTime() / DAY_SECONDS / 1000 + 2440587.5;
}

export function utcToTdbJd(date) {
  return utcToJd(date) + TDB_MINUS_UTC_SECONDS / DAY_SECONDS;
}

function wrapRadians(value) {
  return ((value % TAU) + TAU) % TAU;
}

function solveKepler(meanAnomaly, eccentricity) {
  let E = meanAnomaly + eccentricity * Math.sin(meanAnomaly);
  for (let i = 0; i < 12; i++) {
    const delta = (E - eccentricity * Math.sin(E) - meanAnomaly) / (1 - eccentricity * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < 1e-13) break;
  }
  return E;
}

function selectModel(jdTdb) {
  for (const [id, model] of Object.entries(ORBIT_MODELS)) {
    if (jdTdb >= model.validFrom && jdTdb <= model.validTo) return { id, model };
  }
  return null;
}

function elementsAtTdb(selected,bodyId,jdTdb) {
  const pair=selected?.model.coefficients[bodyId];if(!pair)return null;
  const T=(jdTdb-2451545.0)/36525;
  const values=pair[0].map((base,i)=>base+pair[1][i]*T);
  const [a,e,inclinationDeg,meanLongitudeDeg,perihelionLongitudeDeg,ascendingNodeDeg]=values;
  const correction=selected.model.correction[bodyId];
  let meanAnomalyDeg=meanLongitudeDeg-perihelionLongitudeDeg;
  if(correction){const [b,c,s,f]=correction;meanAnomalyDeg+=b*T*T+c*Math.cos(f*T*DEG)+s*Math.sin(f*T*DEG);}
  const meanAnomaly=wrapRadians(meanAnomalyDeg*DEG),eccentricAnomaly=solveKepler(meanAnomaly,e);
  return {a,e,inclinationDeg,meanLongitudeDeg,perihelionLongitudeDeg,ascendingNodeDeg,argumentPerihelionDeg:perihelionLongitudeDeg-ascendingNodeDeg,meanAnomaly,eccentricAnomaly,meanAnomalyDeg,eccentricAnomalyDeg:eccentricAnomaly/DEG,trueAnomalyDeg:Math.atan2(Math.sqrt(1-e*e)*Math.sin(eccentricAnomaly),Math.cos(eccentricAnomaly)-e)/DEG};
}

export function positionAtTdb(bodyId, jdTdb) {
  if (bodyId === 'sun') return [0, 0, 0];
  const selected = selectModel(jdTdb);
  if (!selected) return null;
  if(bodyId==='moon'){
    const earth=positionAtTdb('earth',jdTdb);if(!earth)return null;
    const utcDate=new Date((jdTdb-2440587.5)*DAY_SECONDS*1000-TDB_MINUS_UTC_SECONDS*1000);
    const geocentric=lunarGeocentricEclipticAu(utcDate);
    return earth.map((value,index)=>value+geocentric[index]);
  }
  const elements=elementsAtTdb(selected,bodyId,jdTdb);if(!elements)return null;
  const {a,e,inclinationDeg:incDeg,argumentPerihelionDeg:argPeriDeg,ascendingNodeDeg:nodeDeg,eccentricAnomaly:E}=elements;
  const xPrime = a * (Math.cos(E) - e);
  const yPrime = a * Math.sqrt(1 - e*e) * Math.sin(E);
  const omega = argPeriDeg * DEG;
  const inc = incDeg * DEG;
  const node = nodeDeg * DEG;
  const cosO = Math.cos(omega), sinO = Math.sin(omega);
  const cosN = Math.cos(node), sinN = Math.sin(node);
  const cosI = Math.cos(inc), sinI = Math.sin(inc);
  const x = (cosO*cosN - sinO*sinN*cosI)*xPrime + (-sinO*cosN - cosO*sinN*cosI)*yPrime;
  const y = (cosO*sinN + sinO*cosN*cosI)*xPrime + (-sinO*sinN + cosO*cosN*cosI)*yPrime;
  const z = sinO*sinI*xPrime + cosO*sinI*yPrime;
  return [x,y,z];
}

function distance(a,b) { return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]); }

export function stateAtUtc(bodyId, date) {
  if(bodyId==='moon')return lunarStateAtUtc(date,stateAtUtc('earth',date));
  const jdTdb = utcToTdbJd(date);
  const selected=selectModel(jdTdb);
  if(!selected)return {bodyId,date,jdTdb,valid:false,positionAu:null,source:'JPL Approximate Positions',reason:'Fuera del intervalo 3000 a. C.–3000 d. C.'};
  const positionAu = positionAtTdb(bodyId, jdTdb);
  if (!positionAu) return { bodyId, date, valid:false, positionAu:null, source:'JPL Approximate Positions', reason:'Fuera del intervalo 3000 a. C.–3000 d. C.' };
  const stepDays = 0.25;
  const canStepBackward=jdTdb-stepDays>=selected.model.validFrom,canStepForward=jdTdb+stepDays<=selected.model.validTo;
  let velocityAuDay,accelerationAuDay2;
  if(canStepBackward&&canStepForward){
    const previous=positionAtTdb(bodyId,jdTdb-stepDays),next=positionAtTdb(bodyId,jdTdb+stepDays);
    velocityAuDay=positionAu.map((_,i)=>(next[i]-previous[i])/(2*stepDays));
    accelerationAuDay2=positionAu.map((_,i)=>(next[i]-2*positionAu[i]+previous[i])/(stepDays*stepDays));
  }else if(canStepForward){
    const next=positionAtTdb(bodyId,jdTdb+stepDays),next2=positionAtTdb(bodyId,jdTdb+2*stepDays);
    velocityAuDay=positionAu.map((_,i)=>(-3*positionAu[i]+4*next[i]-next2[i])/(2*stepDays));
    accelerationAuDay2=positionAu.map((_,i)=>(positionAu[i]-2*next[i]+next2[i])/(stepDays*stepDays));
  }else{
    const previous=positionAtTdb(bodyId,jdTdb-stepDays),previous2=positionAtTdb(bodyId,jdTdb-2*stepDays);
    velocityAuDay=positionAu.map((_,i) => (3*positionAu[i]-4*previous[i]+previous2[i])/(2*stepDays));
    accelerationAuDay2=positionAu.map((_,i) => (positionAu[i]-2*previous[i]+previous2[i])/(stepDays*stepDays));
  }
  const velocityKmS=velocityAuDay.map(value=>value*AU_KM/DAY_SECONDS);
  const accelerationMSS=accelerationAuDay2.map(value=>value*AU_KM*1000/(DAY_SECONDS*DAY_SECONDS));
  const earthAu = positionAtTdb('earth', jdTdb);
  const helioDistanceAu = distance(positionAu,[0,0,0]);
  const geoDistanceAu = distance(positionAu,earthAu);
  const {model} = selected;
  const body = BODIES.find(item => item.id === bodyId);
  const radius = body ? (body.radiusKm/AU_KM) : 0;
  const periodDays = body?.periodDays || (bodyId !== 'sun' ? Math.sqrt(helioDistanceAu**3)*365.2568983 : null);
  const elements=elementsAtTdb(selected,bodyId,jdTdb);
  const {a:aElement,e,inclinationDeg,meanLongitudeDeg,perihelionLongitudeDeg,ascendingNodeDeg,argumentPerihelionDeg,meanAnomalyDeg,eccentricAnomalyDeg,trueAnomalyDeg}=elements||{};
  const perihelionAu = aElement != null && e != null ? aElement*(1-e) : null;
  const aphelionAu = aElement != null && e != null ? aElement*(1+e) : null;
  return {
    bodyId, date, jdTdb, valid:true, modelId:selectModel(jdTdb).id, source:'JPL SSD approximate Kepler elements',
    positionAu, geocentricAu:positionAu.map((x,i)=>x-earthAu[i]), velocityKmS,
    speedKmS:Math.hypot(...velocityKmS), accelerationMSS, helioDistanceAu, geoDistanceAu,
    radiusAu:radius, periodDays, semiMajorAxisAu:aElement??null, perihelionAu, aphelionAu, eccentricity:e??null,
    inclinationDeg:inclinationDeg??null,meanLongitudeDeg:meanLongitudeDeg!=null?((meanLongitudeDeg%360)+360)%360:null,
    perihelionLongitudeDeg:perihelionLongitudeDeg!=null?((perihelionLongitudeDeg%360)+360)%360:null,
    ascendingNodeDeg:ascendingNodeDeg!=null?((ascendingNodeDeg%360)+360)%360:null,
    argumentPerihelionDeg:argumentPerihelionDeg!=null?((argumentPerihelionDeg%360)+360)%360:null,
    meanAnomalyDeg:meanAnomalyDeg!=null?((meanAnomalyDeg%360)+360)%360:null,
    eccentricAnomalyDeg:eccentricAnomalyDeg!=null?((eccentricAnomalyDeg%360)+360)%360:null,
    trueAnomalyDeg:trueAnomalyDeg!=null?((trueAnomalyDeg%360)+360)%360:null,
    nominalError:selectModel(jdTdb).model.accuracy,
  };
}

export function allStates(date) {
  return BODIES.map(body => stateAtUtc(body.id,date));
}

export function orbitPath(bodyId, jdTdb, count=300) {
  if (bodyId === 'sun') return [];
  const selected=selectModel(jdTdb);
  if (!selected) return [];
  const pair=selected.model.coefficients[bodyId];
  if (!pair) return [];
  const T=(jdTdb-2451545.0)/36525;
  const vals=pair[0].map((base,i)=>base+pair[1][i]*T);
  const [a,e,incDeg,,periDeg,nodeDeg]=vals;
  const omega=(periDeg-nodeDeg)*DEG, inc=incDeg*DEG, node=nodeDeg*DEG;
  const points=[];
  for (let j=0;j<=count;j++) {
    const E=TAU*j/count;
    const xp=a*(Math.cos(E)-e), yp=a*Math.sqrt(1-e*e)*Math.sin(E);
    const co=Math.cos(omega), so=Math.sin(omega), cn=Math.cos(node), sn=Math.sin(node), ci=Math.cos(inc), si=Math.sin(inc);
    points.push([(co*cn-so*sn*ci)*xp+(-so*cn-co*sn*ci)*yp,(co*sn+so*cn*ci)*xp+(-so*sn+co*cn*ci)*yp,so*si*xp+co*si*yp]);
  }
  return points;
}

export function lightTimePosition(bodyId, observerId, date) {
  const jd=utcToTdbJd(date);
  const observer=positionAtTdb(observerId,jd);
  let emissionJd=jd;
  let target=positionAtTdb(bodyId,emissionJd);
  if (!observer || !target) return null;
  for (let i=0;i<3;i++) {
    const rangeKm=distance(target,observer)*AU_KM;
    emissionJd=jd-rangeKm/C_KM_S/DAY_SECONDS;
    target=positionAtTdb(bodyId,emissionJd);
    if (!target) return null;
  }
  const vector=target.map((v,i)=>v-observer[i]);
  return { vectorAu:vector, distanceAu:Math.hypot(...vector), lightTimeMinutes:(jd-emissionJd)*DAY_SECONDS/60, emissionJd };
}

export function getModelEnvelope(date) {
  const jd=utcToTdbJd(date), selected=selectModel(jd);
  if (!selected) return {valid:false,label:'Sin modelo dentro del intervalo publicado'};
  const year=date.getUTCFullYear();
  const range=selected.id==='modern' ? 'JPL 1800–2050' : 'JPL 3000 a. C.–3000 d. C.';
  const quality=selected.id==='modern' ? 'aproximación planetaria (mejor intervalo)' : 'aproximación ampliada; incertidumbre mayor';
  return {valid:true,id:selected.id,label:range,quality,year};
}
