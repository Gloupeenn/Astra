const ENGINE_VERSION='2.1.19';

function engine(){
  const value=globalThis.Astronomy;
  if(!value?.SearchGlobalSolarEclipse||!value?.SearchLunarEclipse)throw new Error('El motor local de fenómenos no está cargado.');
  return value;
}

function peakDate(event){return event?.peak?.date||event?.peak?.time?.date||null;}

function eventRecord(type,event){
  const date=peakDate(event);
  if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null;
  return {type,kind:String(event.kind||'desconocido'),peakUtc:new Date(date.getTime()),obscuration:Number.isFinite(event.obscuration)?event.obscuration:null,source:`Astronomy Engine ${ENGINE_VERSION}`};
}

export function upcomingEclipses(startDate,{latitude=0,longitude=0,heightMeters=0}={}){
  if(!(startDate instanceof Date)||!Number.isFinite(startDate.getTime()))throw new TypeError('La fecha inicial del calendario debe ser UTC válida.');
  if(!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180)throw new RangeError('La ubicación del observador no está dentro de WGS84.');
  const astronomy=engine(),events=[];
  let solar=astronomy.SearchGlobalSolarEclipse(startDate),lunar=astronomy.SearchLunarEclipse(startDate);
  for(let i=0;i<3&&solar;i++,solar=astronomy.NextGlobalSolarEclipse(solar.peak)){const record=eventRecord('solar-global',solar);if(record)events.push(record);}
  for(let i=0;i<3&&lunar;i++,lunar=astronomy.NextLunarEclipse(lunar.peak)){const record=eventRecord('lunar-global',lunar);if(record)events.push(record);}
  let localSolar=null;
  try{
    const observer=new astronomy.Observer(latitude,longitude,heightMeters),event=astronomy.SearchLocalSolarEclipse(startDate,observer);
    const record=eventRecord('solar-local',event);
    if(record){
      const begin=event.partial_begin?.time?.date||null,end=event.partial_end?.time?.date||null,peak=event.peak?.time?.date||null;
      localSolar={...record,beginUtc:begin?new Date(begin.getTime()):null,endUtc:end?new Date(end.getTime()):null,durationMinutes:begin&&end?(end-begin)/60000:null,peakAltitudeDeg:Number.isFinite(event.peak?.altitude)?event.peak.altitude:null};
    }
  }catch(error){localSolar={valid:false,reason:error?.message||String(error)};}
  events.sort((a,b)=>a.peakUtc-b.peakUtc);
  return {valid:true,engineVersion:ENGINE_VERSION,events,localSolar,source:'Astronomy Engine; eclipses calculated locally from analytical ephemerides.'};
}
