import { EARTH_OBLIQUITY_DEG } from '../data/planet-elements.js';
import { utcToJd, positionAtTdb, utcToTdbJd } from './ephemeris.js';

const DEG=Math.PI/180, RAD=180/Math.PI;
export const EARTH_RADIUS_KM=6371.0084;

export function eclipticToEquatorial(vector) {
  const eps=EARTH_OBLIQUITY_DEG*DEG, [x,y,z]=vector;
  return [x,y*Math.cos(eps)-z*Math.sin(eps),y*Math.sin(eps)+z*Math.cos(eps)];
}

export function cartesianToSpherical(vector) {
  const [x,y,z]=vector, r=Math.hypot(x,y,z);
  return {radius:r, longitude:Math.atan2(y,x)*RAD, latitude:Math.asin(z/r)*RAD};
}

export function equatorialCoordinates(vectorAu) {
  const [x,y,z]=eclipticToEquatorial(vectorAu);
  const r=Math.hypot(x,y,z);
  return {raDeg:(Math.atan2(y,x)*RAD+360)%360, decDeg:Math.asin(z/r)*RAD, distanceAu:r};
}

export function gmstDeg(date) {
  const jd=utcToJd(date), T=(jd-2451545)/36525;
  const angle=280.46061837+360.98564736629*(jd-2451545)+0.000387933*T*T-T*T*T/38710000;
  return ((angle%360)+360)%360;
}

export function equatorialToHorizontal(date,raDeg,decDeg,latitudeDeg,longitudeDeg) {
  const lat=latitudeDeg*DEG, dec=decDeg*DEG;
  const hourAngle=((gmstDeg(date)+longitudeDeg-raDeg+540)%360-180)*DEG;
  const sinAlt=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(hourAngle);
  const altitude=Math.asin(Math.max(-1,Math.min(1,sinAlt)));
  const east=-Math.cos(dec)*Math.sin(hourAngle);
  const north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(hourAngle);
  const azimuth=(Math.atan2(east,north)*RAD+360)%360;
  return {altitudeDeg:altitude*RAD, azimuthDeg:azimuth, raDeg, decDeg,refractionApplied:false};
}

export function sunAltitudeAzimuth(date, latitudeDeg, longitudeDeg) {
  const sun=positionAtTdb('earth',utcToTdbJd(date)).map(x=>-x),eq=equatorialCoordinates(sun);
  return equatorialToHorizontal(date,eq.raDeg,eq.decDeg,latitudeDeg,longitudeDeg);
}

export function earthFixedNormal(latitudeDeg, longitudeDeg, date) {
  const lat=latitudeDeg*DEG, lon=longitudeDeg*DEG;
  const sidereal=(gmstDeg(date)+longitudeDeg)*DEG;
  const theta=EARTH_OBLIQUITY_DEG*DEG;
  const x=Math.cos(lat)*Math.cos(sidereal), y=Math.cos(lat)*Math.sin(sidereal), z=Math.sin(lat);
  // Rotate the Earth-fixed equatorial vector into the J2000 ecliptic frame.
  return [x, y*Math.cos(theta)+z*Math.sin(theta), -y*Math.sin(theta)+z*Math.cos(theta)];
}

export function solarEvents(date, latitudeDeg, longitudeDeg, threshold=-0.833) {
  // Start at local mean midnight rather than UTC midnight so sunrise and
  // sunset belong to the same longitude-local solar day across the dateline.
  // Date.UTC treats years 0–99 as 1900–1999. setUTCFullYear preserves the
  // proleptic Gregorian year used by the extended JPL element table.
  const midnight=new Date(0);
  midnight.setUTCFullYear(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate());
  midnight.setUTCHours(0,0,0,0);
  const utcMidnight=midnight.getTime();
  const start=new Date(utcMidnight-longitudeDeg/15*3600000);
  const events={sunrise:null,sunset:null};
  let previousTime=start, previousAlt=sunAltitudeAzimuth(previousTime,latitudeDeg,longitudeDeg).altitudeDeg-threshold;
  const step=5*60*1000;
  for (let ms=start.getTime()+step;ms<=start.getTime()+36*60*60*1000;ms+=step) {
    const currentTime=new Date(ms), currentAlt=sunAltitudeAzimuth(currentTime,latitudeDeg,longitudeDeg).altitudeDeg-threshold;
    if ((previousAlt<0 && currentAlt>=0 && !events.sunrise) || (previousAlt>=0 && currentAlt<0 && !events.sunset)) {
      let lo=previousTime.getTime(), hi=currentTime.getTime(), sign=previousAlt<0;
      for (let i=0;i<22;i++) {
        const mid=(lo+hi)/2, value=sunAltitudeAzimuth(new Date(mid),latitudeDeg,longitudeDeg).altitudeDeg-threshold;
        if ((value<0)===sign) lo=mid; else hi=mid;
      }
      const event=new Date((lo+hi)/2);
      if (previousAlt<0) events.sunrise=event; else events.sunset=event;
    }
    previousTime=currentTime; previousAlt=currentAlt;
  }
  return events;
}

export function formatAngle(value, kind='longitude') {
  if (!Number.isFinite(value)) return '—';
  const hemi=kind==='longitude' ? (value<0?'O':'E') : (value<0?'S':'N');
  const abs=Math.abs(value);
  return `${abs.toFixed(4)}° ${hemi}`;
}

export function getLocalDate(date, timeZone) {
  try { return new Intl.DateTimeFormat('es-AR',{dateStyle:'medium',timeStyle:'medium',timeZone}).format(date); }
  catch { return new Intl.DateTimeFormat('es-AR',{dateStyle:'medium',timeStyle:'medium'}).format(date); }
}
