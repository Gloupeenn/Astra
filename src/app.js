import { BODIES, AU_KM, JPL_SOURCE } from './data/planet-elements.js';
import { TEXTURE_ASSETS } from './data/visual-textures.js';
import { allStates, getModelEnvelope, lightTimePosition, orbitPath, utcToJd, utcToTdbJd } from './core/ephemeris.js';
import { equatorialCoordinates, equatorialToHorizontal, formatAngle, getLocalDate, solarEvents, sunAltitudeAzimuth } from './core/coordinates.js';
import { WebGLSolarRenderer } from './core/webgl-renderer.js';
import { physicalRadiusScene } from './core/display-scale.js';
import { lunarOrbitPath } from './core/lunar-ephemeris.js';
import { upcomingEclipses } from './core/astronomical-events.js';

const $=id=>document.getElementById(id);
const els={
  canvas:$('scene'),bodyList:$('bodyList'),search:$('globalSearch'),searchResults:$('searchResults'),
  objectName:$('objectName'),workspaceLabel:$('workspaceLabel'),viewLabel:$('viewLabel'),
};
const state={date:new Date(),playing:false,direction:1,speed:Number($('speedSelect').value),activeWorkspace:'solar',focusId:'sun',primaryId:'earth',selected:new Set(['earth']),follow:false,measureMode:false,measurement:[],compression:.65,sizeScale:300,showOrbits:true,showGrid:true,showEarthMap:true,earthHigh:false,location:{name:'La Plata',latitude:-34.917,longitude:-57.95,timeZone:'America/Argentina/Buenos_Aires',source:'https://ungegn.un.org/dashboard/cities/details?id=3047',sourceLabel:'Instituto Geográfico Nacional de Argentina · UNGEGN'},cities:[],states:[],orbitPaths:{},lastUpdate:0,lastUi:0,lastOrbit:0,lastEventCalc:0,eventCacheKey:'',eventCache:null,lastTick:performance.now(),modelEnvelope:null,customCoordinates:false};
let renderer,mapWorker,toastTimer=0;

const MODULES={
  observatory:{title:'Observatorio',status:'Visibilidad geométrica planetaria activa',body:'Calcula Sol, Luna y planetas por encima del horizonte para esta ubicación y este instante. El resultado usa el modelo planetario aproximado JPL SSD y la teoría lunar analítica local. No incluye estrellas, magnitudes ni refracción atmosférica.'},
  satellites:{title:'Satélites artificiales',status:'Sin TLE/OMM precargados',body:'La propagación SGP4 y los pasos sobre el observador aún no están implementados. CelesTrak ofrece datos GP/OMM públicos con restricciones de frecuencia y disponibilidad; ASTRA no inventa trayectorias ni consulta su catálogo automáticamente.'},
  catalog:{title:'Catálogo',status:'Catálogo orbital planetario activo',body:'En esta versión están activos el Sol y los ocho planetas. Planetas enanos, lunas, asteroides, cometas, objetos transneptunianos, estrellas y exoplanetas quedan explícitamente pendientes de conjuntos de datos con época, incertidumbre y procedencia.'},
  events:{title:'Fenómenos',status:'Eclipses globales y locales calculados',body:'Busca eclipses solares y lunares posteriores al tiempo de simulación con Astronomy Engine. Para la ubicación seleccionada calcula contactos parciales del próximo eclipse solar local. Tránsitos, ocultaciones, conjunciones y lluvias de meteoros siguen pendientes.'},
  missions:{title:'Misiones',status:'Trayectorias no cargadas',body:'El catálogo de misiones y sus trayectorias no está implementado. No se dibujan recorridos de naves sin efemérides y fuente identificable.'},
  lab:{title:'Laboratorio científico',status:'Posiciones, coordenadas y exportación disponibles',body:'La primera versión exporta los estados planetarios y calcula vectores, distancias, velocidades, aceleraciones, coordenadas ecuatoriales y tiempo de luz aproximado. Conversión horizontal, análisis de incertidumbres y comparación con archivos SPICE quedan pendientes.'},
};

function formatNumber(value,digits=6){return Number.isFinite(value)?new Intl.NumberFormat('es-AR',{maximumFractionDigits:digits,minimumFractionDigits:Math.min(2,digits)}).format(value):'—';}
function formatScientific(value,digits=4){
  if(!Number.isFinite(value))return '—';
  const [mantissa,exponent]=value.toExponential(digits-1).split('e');
  return `${mantissa.replace('.',',')} × 10^${Number(exponent)}`;
}
function formatAU(value){return Number.isFinite(value)?`${formatNumber(value,8)} AU`:'—';}
function formatKm(value){return Number.isFinite(value)?`${formatNumber(value,0)} km`:'—';}
function formatIso(date){
  const y=date.getUTCFullYear(),year=y<0?`-${String(Math.abs(y)).padStart(4,'0')}`:String(y).padStart(4,'0');
  const two=n=>String(n).padStart(2,'0');
  return `${year}-${two(date.getUTCMonth()+1)}-${two(date.getUTCDate())}T${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())}Z`;
}
function parseIso(value){
  const m=String(value).trim().match(/^([+-]?\d{1,6})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?Z?$/i);
  if(!m)return null;
  const [year,month,day,hour,minute,second]=m.slice(1).map((x,i)=>i===0?Number(x):Number(x||0));
  const d=new Date(0);d.setUTCFullYear(year,month-1,day);d.setUTCHours(hour,minute,second,0);
  if(d.getUTCFullYear()!==year||d.getUTCMonth()!==month-1||d.getUTCDate()!==day||hour>23||minute>59||second>59)return null;
  return d;
}
function dateYearLabel(date){
  const y=date.getUTCFullYear();
  if(y<=0)return `${1-y} a. C.`;
  return `${y} d. C.`;
}
function showToast(message){
  const el=$('toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2600);
}
function bodyById(id){return BODIES.find(x=>x.id===id);}
function stateById(id){return state.states.find(x=>x.bodyId===id);}
function updateScaleModeLabel(){
  const physical=state.sizeScale===1&&state.compression===0;
  $('scaleModeButton').textContent=physical?'Exploración visual':'Proporciones físicas';
  $('scaleLabel').textContent=physical?'ESCALA FÍSICA · PROPORCIONES REALES':`ESCALA DE EXPLORACIÓN · TAMAÑO ×${state.sizeScale}`;
}

function bodyCategory(body){
  if(body.kind==='star')return 'ESTRELLA · G2V';
  if(body.kind==='satellite')return 'SATÉLITE NATURAL · TIERRA';
  if(['mercury','venus','earth','mars'].includes(body.id))return 'PLANETA TERRESTRE';
  return 'GIGANTE · ATMÓSFERA';
}
function renderBodyList(){
  els.bodyList.replaceChildren();
  for(const body of BODIES){
    const button=document.createElement('button');button.type='button';button.className=`body-item ${state.selected.has(body.id)?'selected':''}`;button.setAttribute('role','option');button.setAttribute('aria-selected',state.selected.has(body.id));button.style.setProperty('--body-color',`rgb(${body.color.map(n=>Math.round(n*255)).join(',')})`);
    const icon=document.createElement('i');icon.className='body-icon';
    const label=document.createElement('span');label.className='body-label';const name=document.createElement('b');name.textContent=body.name;const category=document.createElement('small');category.textContent=bodyCategory(body);label.append(name,category);
    const dot=document.createElement('i');dot.className='selection-dot';button.append(icon,label,dot);
    button.addEventListener('click',event=>selectBody(body.id,event.shiftKey));els.bodyList.append(button);
  }
  $('objectCount').textContent=String(BODIES.length);
}

function setWorkspace(workspace){
  const previousWorkspace=state.activeWorkspace;
  state.activeWorkspace=workspace;
  if(workspace==='earth'||workspace==='observatory'){state.focusId='earth';state.primaryId='earth';state.follow=true;}
  else if(workspace==='solar'&&(previousWorkspace==='earth'||previousWorkspace==='observatory')){state.follow=false;state.focusId='sun';}
  document.querySelectorAll('.workspace-tab').forEach(button=>button.classList.toggle('active',button.dataset.workspace===workspace));
  const isEarth=workspace==='earth'||workspace==='observatory';
  $('bodyPanel').hidden=isEarth||Boolean(MODULES[workspace]);
  $('locationPanel').hidden=!isEarth;
  $('modulePanel').hidden=!MODULES[workspace];
  if(MODULES[workspace]){
    $('moduleName').textContent=MODULES[workspace].title;
    $('moduleStatus').textContent=workspace==='observatory'||workspace==='events'?'ACTIVO':'EN DESARROLLO';
    if(workspace==='observatory')$('moduleContent').innerHTML=`<div class="module-callout"><strong>${MODULES[workspace].status}</strong><p>${MODULES[workspace].body}</p></div><h3>Sobre el horizonte geométrico</h3><div id="visibleBodies" class="module-list"></div><p class="module-note">La altura y el azimut son geocéntricos. No equivalen a visibilidad práctica y no incluyen refracción, atmósfera ni contaminación lumínica.</p>`;
    else if(workspace==='events')$('moduleContent').innerHTML=`<div class="module-callout"><strong>${MODULES[workspace].status}</strong><p>${MODULES[workspace].body}</p></div><h3>Próximos eclipses calculados</h3><div id="eclipseList" class="module-list"></div><h3>En ${state.location.name||'la ubicación elegida'}</h3><div id="localEclipse" class="module-callout"></div><p class="module-note">Resultados locales offline de Astronomy Engine 2.1.19; no sustituyen efemérides SPICE. Se indican solo los fenómenos que el motor encuentra.</p>`;
    else $('moduleContent').innerHTML=`<div class="module-callout"><strong>${MODULES[workspace].status}</strong><p>${MODULES[workspace].body}</p></div><h3>Datos que se incorporarán</h3><ul><li>Archivos versionados con fecha de referencia.</li><li>Fuente e identificadores originales.</li><li>Incertidumbres y límites del modelo.</li></ul>`;
  }
  $('workspaceLabel').textContent=({solar:'SISTEMA SOLAR',earth:'TIERRA',observatory:'OBSERVATORIO',satellites:'SATÉLITES',catalog:'CATÁLOGO',events:'FENÓMENOS',missions:'MISIONES',lab:'LABORATORIO'})[workspace];
  $('viewLabel').textContent=isEarth?'GLOBO · TIEMPO SOLAR':workspace==='solar'?'VISTA HELIOCÉNTRICA': 'MÓDULO CIENTÍFICO';
  if(renderer){
    if(workspace==='earth'||workspace==='observatory')renderer.focusBody('earth',{earthMode:true,location:state.location,date:state.date});
    else if(workspace==='solar')renderer.focusBody(state.focusId||'sun');
    renderer.update({timeMode:isEarth?'earth':'solar',focusId:state.focusId,follow:state.follow,location:state.location});
    if(workspace==='solar'&&(previousWorkspace==='earth'||previousWorkspace==='observatory'))renderer.resetView();
  }
  if(isEarth&&isEarthDetailZoom())requestEarthHighDetail();
  updateUI(true);
}

function selectBody(id,additive=false){
  if(!bodyById(id))return;
  if(state.measureMode){
    state.measurement.push(id);
    if(state.measurement.length>2)state.measurement.shift();
    if(state.measurement.length===2)showMeasurement();
  }
  if(additive){
    if(state.selected.has(id)&&state.selected.size>1)state.selected.delete(id);else state.selected.add(id);
  }else{state.selected.clear();state.selected.add(id);}
  state.primaryId=id;state.follow=true;
  if(state.activeWorkspace==='earth'||state.activeWorkspace==='observatory'){setWorkspace('solar');state.follow=true;}
  state.focusId=id;
  renderBodyList();updateUI(true);
  renderer?.update({focusId:id,follow:true,selectedIds:[...state.selected],timeMode:'solar'});
  $('followButton').setAttribute('aria-pressed','true');
  if(id==='earth'&&state.activeWorkspace==='earth')setWorkspace('earth');
}

function updateScene(){
  const envelope=getModelEnvelope(state.date);state.modelEnvelope=envelope;
  const next=allStates(state.date);
  state.states=next;
  const jd=utcToTdbJd(state.date);
  if(state.showOrbits&&performance.now()-state.lastOrbit>1400){
    state.orbitPaths={};for(const body of BODIES)if(body.kind==='planet')state.orbitPaths[body.id]=orbitPath(body.id,jd,240);
    state.orbitPaths.moon=lunarOrbitPath(state.date,120);
    state.lastOrbit=performance.now();
  }
  renderer?.update({states:next,date:state.date,focusId:state.focusId,follow:state.follow,timeMode:['earth','observatory'].includes(state.activeWorkspace)?'earth':'solar',compression:state.compression,sizeScale:state.sizeScale,showOrbits:state.showOrbits,showGrid:state.showGrid,showEarthMap:state.showEarthMap,earthTextureReady:renderer?.config.earthTextureReady,orbitPaths:state.orbitPaths,selectedIds:[...state.selected],location:state.location});
  if(state.activeWorkspace==='earth'&&isEarthDetailZoom()&&!state.earthHigh)requestEarthHighDetail();
  state.lastUpdate=performance.now();
}

function isEarthDetailZoom(){
  if(!renderer||!['earth','observatory'].includes(state.activeWorkspace))return false;
  const earthRadius=physicalRadiusScene(bodyById('earth').radiusKm)*state.sizeScale;
  return renderer.camera.goalRadius<earthRadius*.2;
}

function modelErrors(result){
  const modern={mercury:[15,1,1],venus:[20,1,4],earth:[20,8,6],mars:[40,2,25],jupiter:[400,10,600],saturn:[600,25,1500],uranus:[50,2,1000],neptune:[10,1,200]};
  const extended={mercury:[20,15,1],venus:[40,30,8],earth:[40,15,15],mars:[100,40,30],jupiter:[600,100,1000],saturn:[1000,100,4000],uranus:[2000,30,8000],neptune:[400,15,4000]};
  return (result.modelId==='modern'?modern:extended)[result.bodyId]||[null,null,null];
}

function updateBodyPanel(){
  const body=bodyById(state.primaryId)||BODIES[2],result=stateById(body.id);
  $('objectName').textContent=body.name;$('objectType').textContent=bodyCategory(body);
  $('objectSummary').textContent=body.id==='moon'&&result?.valid?`Fase iluminada ${(result.phaseFraction*100).toFixed(1)}% · libración ${formatNumber(result.librationLongitudeDeg,2)}° lon / ${formatNumber(result.librationLatitudeDeg,2)}° lat. La separación visual Tierra–Luna se exagera ×8 para hacer visible la órbita; las fichas y medidas conservan el vector físico.`:body.orbitLabel?`La posición orbital usa el ${body.orbitLabel}; se muestra como aproximación al centro terrestre. La Tierra se dibuja como esfera de radio medio.`:body.kind==='star'?'Centro de referencia del modelo heliocéntrico. La esfera está exagerada visualmente junto con los planetas.':'Modelo de posición basado en elementos keplerianos JPL; no integra perturbaciones planetarias en tiempo real.';
  if(!result?.valid){
    $('qualityLabel').textContent='SIN MODELO';$('helioDistance').textContent='—';$('geoDistance').textContent='—';$('orbitalSpeed').textContent='—';$('orbitalAcceleration').textContent='—';$('perihelion').textContent='—';$('aphelion').textContent='—';$('orbitalPeriod').textContent='—';$('eclipticVector').textContent='—';$('geocentricVector').textContent='—';$('equatorialCoordinates').textContent='—';$('sourceMetadata').textContent='La fecha queda fuera de 3000 a. C.–3000 d. C.';return;
  }
  $('qualityLabel').textContent=body.id==='moon'?'LUNA · AE 2.1.19':result.modelId==='modern'?'JPL · 1800–2050':'JPL · AMPLIADO';
  $('helioDistance').textContent=formatAU(result.helioDistanceAu);$('geoDistance').textContent=formatAU(result.geoDistanceAu);
  $('orbitalSpeed').textContent=body.kind==='star'?'—':`${formatNumber(body.id==='moon'?Math.hypot(...result.geocentricVelocityKmS):result.speedKmS,3)} km/s`;
  $('orbitalAcceleration').textContent=body.kind==='star'?'—':`${formatNumber(Math.hypot(...result.accelerationMSS),6)} m/s²`;
  $('perihelion').textContent=formatAU(result.perihelionAu);$('aphelion').textContent=formatAU(result.aphelionAu);
  $('orbitalPeriod').textContent=body.periodDays?`${formatNumber(body.periodDays,2)} d`:'—';
  $('diameter').textContent=body.radiusKm?formatKm(body.radiusKm*2):'—';
  $('semiMajorAxis').textContent=formatAU(result.semiMajorAxisAu);$('eccentricity').textContent=formatNumber(result.eccentricity,7);
  $('inclination').textContent=result.inclinationDeg!=null?`${formatNumber(result.inclinationDeg,5)}°`:'—';
  $('ascendingNode').textContent=result.ascendingNodeDeg!=null?`${formatNumber(result.ascendingNodeDeg,5)}°`:'—';
  $('argumentPerihelion').textContent=result.argumentPerihelionDeg!=null?`${formatNumber(result.argumentPerihelionDeg,5)}°`:'—';
  $('meanAnomaly').textContent=result.meanAnomalyDeg!=null?`${formatNumber(result.meanAnomalyDeg,5)}°`:'—';
  $('eccentricAnomaly').textContent=result.eccentricAnomalyDeg!=null?`${formatNumber(result.eccentricAnomalyDeg,5)}°`:'—';
  $('trueAnomaly').textContent=result.trueAnomalyDeg!=null?`${formatNumber(result.trueAnomalyDeg,5)}°`:'—';
  $('eclipticVector').textContent=result.positionAu?`(${result.positionAu.map(x=>formatNumber(x,7)).join(', ')}) AU`:'—';
  $('geocentricVector').textContent=result.geocentricAu?`(${result.geocentricAu.map(x=>formatNumber(x,7)).join(', ')}) AU`:'—';
  const equatorial=result.geoDistanceAu>0?equatorialCoordinates(result.geocentricAu):null;
  $('equatorialCoordinates').textContent=equatorial?`${formatNumber(equatorial.raDeg/15,5)} h · ${formatNumber(equatorial.decDeg,5)}°`:'—';
  const light=body.id==='earth'||body.id==='sun'?null:lightTimePosition(body.id,'earth',state.date);
  $('apparentStatus').textContent=light?`t luz ${formatNumber(light.lightTimeMinutes,2)} min · geométrica`:'Geométricas · centro a centro';
  $('mass').textContent=body.massKg?`${formatScientific(body.massKg,4)} kg`:'—';$('meanRadius').textContent=body.radiusKm?`${formatNumber(body.radiusKm,1)} km`:'—';
  $('rotationPeriod').textContent=body.periodHours?`${formatNumber(Math.abs(body.periodHours),2)} h${body.periodHours<0?' · retrógrada':''}`:'—';$('axialTilt').textContent=body.axialTiltDeg?`${formatNumber(body.axialTiltDeg,3)}°`:'—';
  const errors=modelErrors(result),errorText=errors[0]==null?'':`Error nominal JPL  λ ${errors[0]}″ · φ ${errors[1]}″ · ρ ${errors[2]}×10³ km. `;
  $('sourceMetadata').textContent=body.id==='moon'?`Vector lunar analítico en EQJ rotado a ECL J2000. Elementos orbitales osculantes no publicados por este adaptador. Época ${formatIso(state.date)} UTC; Astronomy Engine modela TT internamente.`:`${result.modelId==='modern'?'Tabla 1 · 1800–2050':'Tabla 2a/2b · 3000 a. C.–3000 d. C.'}. ${errorText}Época: ${formatIso(state.date)} UTC; TDB aproximado.`;
  $('modelSource').textContent=body.id==='moon'?'Astronomy Engine · MIT':'JPL Solar System Dynamics';$('sourceLink').href=body.id==='moon'?'https://github.com/cosinekitty/astronomy':JPL_SOURCE;
  $('physicalSourceLink').href=body.source;
  $('selectedTag').textContent=`${body.name} · ${dateYearLabel(state.date)}`;$('selectedTag').hidden=state.activeWorkspace!=='solar';
  $('comparisonPanel').hidden=true;
}

function locationSunSnapshot(){
  const loc=state.location,altAz=sunAltitudeAzimuth(state.date,loc.latitude,loc.longitude);
  const above=altAz.altitudeDeg;
  const condition=above>0?'SOL SOBRE EL HORIZONTE':above>=-6?'CREPÚSCULO CIVIL':above>=-12?'CREPÚSCULO NÁUTICO':above>=-18?'CREPÚSCULO ASTRONÓMICO':'NOCHE';
  const tz=loc.timeZone||null;
  let localTime;
  if(tz)localTime=getLocalDate(state.date,tz);
  else{
    const mean=new Date(state.date.getTime()+loc.longitude/15*3600000);
    localTime=`${new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'medium',timeZone:'UTC'}).format(mean)} · solar media`;
  }
  const events=solarEvents(state.date,loc.latitude,loc.longitude,-.833),civil=solarEvents(state.date,loc.latitude,loc.longitude,-6);
  const fmtEvent=(date)=>date?new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:tz||'UTC'}).format(date)+(tz?'':' UTC'):'Sin salida/puesta';
  return {altAz,condition,localTime,events,civil,fmtEvent};
}

function updateLocationPanel(){
  const loc=state.location,snap=locationSunSnapshot();
  $('locationName').textContent=loc.name||'Punto terrestre';$('locationLat').textContent=`${formatAngle(loc.latitude,'latitude')} · ${formatNumber(loc.latitude,4)}°`;$('locationLon').textContent=`${formatAngle(loc.longitude,'longitude')} · ${formatNumber(loc.longitude,4)}°`;
  $('solarAltitude').textContent=`${formatNumber(snap.altAz.altitudeDeg,2)}°`;$('solarAzimuth').textContent=`${formatNumber(snap.altAz.azimuthDeg,2)}°`;
  $('solarNeedle').style.transform=`rotate(${Math.max(-90,Math.min(90,snap.altAz.altitudeDeg))*-.95}deg)`;
  $('illuminationState').textContent=snap.condition;$('localTime').textContent=snap.localTime;
  $('sunriseTime').textContent=snap.fmtEvent(snap.events.sunrise);$('sunsetTime').textContent=snap.fmtEvent(snap.events.sunset);
  const dayMs=snap.events.sunrise&&snap.events.sunset?Math.abs(snap.events.sunset-snap.events.sunrise):NaN;
  $('dayLength').textContent=Number.isFinite(dayMs)?`${Math.floor(dayMs/3600000)} h ${Math.round(dayMs/60000)%60} min`:'Polar';
  $('civilTwilight').textContent=snap.civil.sunrise&&snap.civil.sunset?`${snap.fmtEvent(snap.civil.sunrise)} – ${snap.fmtEvent(snap.civil.sunset)}`:'Sin crepúsculo civil';
  $('illuminationDot').style.background=snap.altAz.altitudeDeg>0?'#f0c570':snap.altAz.altitudeDeg>-18?'#96a9c6':'#657382';
  $('earthLodLabel').textContent=state.earthHigh?'Natural Earth · 1:10m':'Natural Earth · 1:110m';
  $('lodButton').textContent=state.earthHigh?'Detalle 1:10m cargado':'Cargar detalle 1:10m';$('lodButton').disabled=state.earthHigh;
  $('locationSourceTitle').textContent=loc.sourceLabel||'Coordenadas WGS84 introducidas';
  $('locationSourceInfo').textContent=loc.source?`Coordenada de referencia para ${loc.name}; no representa un punto topográfico de precisión.`:'Coordenada introducida por el usuario; no se asocia a una fuente geográfica externa.';
  $('locationSourceMark').textContent=loc.sourceLabel?.includes('UNGEGN')?'IGN':loc.sourceLabel?.includes('Natural Earth')?'NE':'WGS';
  $('locationSourceLink').hidden=!loc.source;
  if(loc.source)$('locationSourceLink').href=loc.source;
}

function updateObservatoryModule(){
  const list=$('visibleBodies');if(!list)return;
  const earth=stateById('earth');if(!earth?.valid){list.textContent='La efeméride terrestre no está disponible en esta fecha.';return;}
  const observations=[];
  for(const body of BODIES){
    if(body.id==='earth'||!['sun','planet','satellite'].includes(body.kind))continue;
    const bodyState=stateById(body.id),vector=body.id==='sun'?earth.positionAu.map(value=>-value):bodyState?.geocentricAu;
    if(!bodyState?.valid||!vector)continue;
    const eq=equatorialCoordinates(vector),horizontal=equatorialToHorizontal(state.date,eq.raDeg,eq.decDeg,state.location.latitude,state.location.longitude);
    if(horizontal.altitudeDeg>0)observations.push({body,horizontal,distanceAu:eq.distanceAu});
  }
  observations.sort((a,b)=>b.horizontal.altitudeDeg-a.horizontal.altitudeDeg);
  list.replaceChildren();
  if(!observations.length){list.textContent='Ninguno de los cuerpos del catálogo planetario está sobre el horizonte geométrico en este instante.';return;}
  for(const item of observations){
    const row=document.createElement('div');row.className='module-data-row';
    const name=document.createElement('b');name.textContent=item.body.name;
    const coord=document.createElement('small');coord.textContent=`Alt ${formatNumber(item.horizontal.altitudeDeg,1)}° · Az ${formatNumber(item.horizontal.azimuthDeg,1)}°`;
    const distance=document.createElement('small');distance.textContent=item.body.id==='moon'?formatKm(item.distanceAu*AU_KM):formatAU(item.distanceAu);
    row.append(name,coord,distance);list.append(row);
  }
  $('moduleStatus').textContent=`${observations.length} SOBRE EL HORIZONTE`;
}

function updateEventsModule(){
  const list=$('eclipseList'),local=$('localEclipse');if(!list||!local)return;
  const location=state.location,key=`${state.date.toISOString().slice(0,13)}|${location.latitude.toFixed(4)}|${location.longitude.toFixed(4)}`;
  if(key===state.eventCacheKey&&state.eventCache){renderEventResults(state.eventCache);return;}
  const now=performance.now();if(now-state.lastEventCalc<1800&&state.eventCache){renderEventResults(state.eventCache);return;}
  state.lastEventCalc=now;state.eventCacheKey=key;
  try{state.eventCache=upcomingEclipses(state.date,{latitude:location.latitude,longitude:location.longitude});renderEventResults(state.eventCache);}
  catch(error){state.eventCache=null;state.eventCacheKey='';list.textContent=`No se pudo calcular el calendario: ${error?.message||String(error)}`;local.textContent='Comprobá que la fecha esté dentro del intervalo del modelo.';}
}

function renderEventResults(result){
  const list=$('eclipseList'),local=$('localEclipse');if(!list||!local||!result)return;
  list.replaceChildren();
  const rows=result.events.map(event=>({event,date:event.peakUtc,label:`Eclipse ${event.type==='solar-global'?'solar global':'lunar'} · ${event.kind}${event.obscuration!=null?` · fracción ${formatNumber(event.obscuration*100,1)}%`:''}`}));
  for(const item of rows){const row=document.createElement('div');row.className='module-data-row';const label=document.createElement('b');label.textContent=item.label;const date=document.createElement('small');date.textContent=`Máximo · ${formatIso(item.date)}`;row.append(label,date);list.append(row);}
  if(!rows.length)list.textContent='El modelo no encontró eclipses posteriores dentro de su intervalo.';
  const eclipse=result.localSolar;
  if(!eclipse||eclipse.valid===false){local.textContent=eclipse?.reason||'El motor no devolvió un eclipse solar local para el horizonte temporal consultado.';return;}
  const detail=document.createElement('div');detail.className='module-data-row';
  const title=document.createElement('b');title.textContent=`${eclipse.kind==='total'?'Total':eclipse.kind==='annular'?'Anular':'Parcial'} · fracción solar oculta ${formatNumber(eclipse.obscuration*100,1)}%`;
  const maximum=document.createElement('small');maximum.textContent=`Máximo UTC · ${formatIso(eclipse.peakUtc)}${eclipse.peakAltitudeDeg!=null?` · altura ${formatNumber(eclipse.peakAltitudeDeg,1)}°`:''}`;
  const contacts=document.createElement('small');contacts.textContent=eclipse.beginUtc&&eclipse.endUtc?`Contactos parciales · ${formatIso(eclipse.beginUtc)} – ${formatIso(eclipse.endUtc)} · ${formatNumber(eclipse.durationMinutes,1)} min`:'Sin contactos parciales publicados para este cálculo.';
  detail.append(title,maximum,contacts);local.replaceChildren(detail);
}

function updateClock(){
  $('simDate').value=formatIso(state.date);
  const display=new Intl.DateTimeFormat('es-AR',{dateStyle:'medium',timeStyle:'medium',timeZone:'UTC'}).format(state.date);
  $('clockDisplay').textContent=`${display} UTC`;$('clockSubline').textContent=`Simulación · ${dateYearLabel(state.date)} · TDB aprox.`;
  $('jdDisplay').textContent=utcToTdbJd(state.date).toFixed(5);
  const envelope=getModelEnvelope(state.date);$('modelBadge').textContent=envelope.valid?envelope.label:'FUERA DE INTERVALO';
  $('playButton').textContent=state.playing?'Ⅱ':'▶';$('playButton').setAttribute('aria-label',state.playing?'Pausar tiempo':'Reproducir tiempo');
  $('playButton').title=state.playing?'Pausar':'Reproducir';
}

function updateUI(force=false){
  const now=performance.now();if(!force&&now-state.lastUi<800)return;state.lastUi=now;
  updateClock();
  if(['earth','observatory'].includes(state.activeWorkspace))updateLocationPanel();
  else updateBodyPanel();
  if(state.activeWorkspace==='observatory')updateObservatoryModule();
  if(state.activeWorkspace==='events')updateEventsModule();
  positionSelectedTag();
}

function positionSelectedTag(){
  const tag=$('selectedTag');
  if(state.activeWorkspace!=='solar'){tag.hidden=true;return;}
  const result=stateById(state.primaryId);if(!result?.positionAu||!renderer){tag.hidden=true;return;}
  const point=renderer.project(result.positionAu),rect=$('stage').getBoundingClientRect();
  if(!point||point.x<0||point.x>rect.width||point.y<0||point.y>rect.height||point.depth>1){tag.hidden=true;return;}
  tag.hidden=false;tag.style.left=`${point.x}px`;tag.style.top=`${point.y}px`;tag.textContent=`${bodyById(state.primaryId).name} · ${dateYearLabel(state.date)}`;
}

function tick(now){
  const elapsed=Math.min((now-state.lastTick)/1000,.5);state.lastTick=now;
  if(state.playing){
    const next=new Date(state.date.getTime()+elapsed*state.speed*state.direction*86400000);
    if(!getModelEnvelope(next).valid){state.playing=false;showToast('Se alcanzó el límite temporal publicado del modelo JPL.');}
    else state.date=next;
  }
  if(now-state.lastUpdate>220)updateScene();
  updateUI();
  requestAnimationFrame(tick);
}

function setLocation(latitude,longitude,{name='Punto seleccionado',timeZone=null,sourceLabel='Coordenadas elegidas en el globo',source=null}={}){
  state.location={name,latitude:Number(latitude),longitude:Number(longitude),timeZone,sourceLabel,source};
  state.customCoordinates=true;
  $('locationName').textContent=name;
  if(renderer){renderer.update({location:state.location});if(['earth','observatory'].includes(state.activeWorkspace))renderer.focusBody('earth',{earthMode:true,location:state.location,date:state.date});}
  updateUI(true);
}

function closeSearchResults(){els.searchResults.hidden=true;els.searchResults.replaceChildren();}
function showSearchResults(query){
  closeSearchResults();if(query.trim().length<2)return;
  const q=query.toLocaleLowerCase('es');const matches=[];
  for(const body of BODIES) if(body.name.toLocaleLowerCase('es').includes(q)||body.id.includes(q))matches.push({type:'body',item:body,label:body.name,sub:bodyCategory(body)});
  if(/la\s+plata/i.test(query))matches.push({type:'city',item:{name:'La Plata',latitude:-34.917,longitude:-57.95,timeZone:'America/Argentina/Buenos_Aires',source:'https://ungegn.un.org/dashboard/cities/details?id=3047',sourceLabel:'Instituto Geográfico Nacional de Argentina · UNGEGN'},label:'La Plata',sub:'Buenos Aires · Argentina · coordenadas IGN'});
  for(const city of state.cities){
    const p=city.properties||{},label=p.NAME_ES||p.NAME||p.NAMEASCII||'';
    if(label.toLocaleLowerCase('es').includes(q)&&!matches.some(x=>x.type==='city'&&x.label===label))matches.push({type:'city',item:{name:label,longitude:city.geometry.coordinates[0],latitude:city.geometry.coordinates[1],timeZone:p.TIMEZONE||null,source:'https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-populated-places/',sourceLabel:'Natural Earth populated places'},label,sub:[p.ADM0NAME,p.FEATURECLA==='Admin-0 capital'?'capital':null].filter(Boolean).join(' · ')});
    if(matches.length>=12)break;
  }
  if(matches.length===0){
    const coords=query.trim().match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if(coords&&Math.abs(Number(coords[1]))<=90&&Math.abs(Number(coords[2]))<=180)matches.push({type:'coords',item:{latitude:Number(coords[1]),longitude:Number(coords[2])},label:`${formatNumber(Number(coords[1]),4)}°, ${formatNumber(Number(coords[2]),4)}°`,sub:'Coordenadas decimales · WGS84'});
  }
  for(const match of matches.slice(0,12)){
    const button=document.createElement('button');button.type='button';button.className='search-result';button.innerHTML=`<span></span><small></small>`;button.querySelector('span').textContent=match.label;button.querySelector('small').textContent=match.sub;
    button.addEventListener('click',()=>{
      if(match.type==='body'){selectBody(match.item.id);}
      else if(match.type==='city'){
        state.location={...match.item};state.primaryId='earth';state.selected=new Set(['earth']);renderBodyList();setWorkspace('earth');
      }else if(match.type==='coords'){state.location={...match.item,name:'Coordenadas seleccionadas',timeZone:null,source:null,sourceLabel:'Coordenadas WGS84 introducidas por el usuario'};state.primaryId='earth';state.selected=new Set(['earth']);renderBodyList();setWorkspace('earth');}
      closeSearchResults();els.search.value='';
    });els.searchResults.append(button);
  }
  if(matches.length)els.searchResults.hidden=false;
}

function showMeasurement(){
  const [aId,bId]=state.measurement.slice(-2),a=stateById(aId)?.positionAu,b=stateById(bId)?.positionAu;
  if(!a||!b)return;
  const au=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  $('measureReadout').innerHTML=`<b>Distancia geométrica</b><br>${bodyById(aId).name} ↔ ${bodyById(bId).name}<br>${formatAU(au)} · ${formatKm(au*AU_KM)}`;$('measureReadout').hidden=false;
}

function handleCanvasSelection(id,additive){
  selectBody(id,additive);
}

function renderComparison(){
  const ids=[...state.selected];if(ids.length<2){showToast('Seleccioná dos o más cuerpos para comparar.');return;}
  const html=ids.map(id=>{const body=bodyById(id),s=stateById(id);return `<div><b>${body.name}</b> · r ${formatAU(s?.helioDistanceAu)} · v ${formatNumber(s?.speedKmS,3)} km/s · a ${formatNumber(Math.hypot(...(s?.accelerationMSS||[])),6)} m/s²</div>`;}).join('');
  const panel=$('comparisonPanel');panel.innerHTML=html;panel.hidden=false;
}

function exportData(format='json'){
  const result={application:'ASTRA',version:'0.1',simulationTimeUtc:formatIso(state.date),julianDateTdbApprox:utcToTdbJd(state.date),model:getModelEnvelope(state.date),scale:{visualDistanceCompression:state.compression,uniformBodySizeFactor:state.sizeScale},source:JPL_SOURCE,bodies:state.states.map(s=>({id:s.bodyId,positionEclipticJ2000Au:s.positionAu,geocentricVectorAu:s.geocentricAu,distanceHeliocentricAu:s.helioDistanceAu,distanceGeocentricAu:s.geoDistanceAu,velocityKmS:s.velocityKmS,speedKmS:s.speedKmS,accelerationMS2:s.accelerationMSS,semiMajorAxisAu:s.semiMajorAxisAu,eccentricity:s.eccentricity,inclinationDeg:s.inclinationDeg,ascendingNodeDeg:s.ascendingNodeDeg,argumentPerihelionDeg:s.argumentPerihelionDeg,meanAnomalyDeg:s.meanAnomalyDeg,eccentricAnomalyDeg:s.eccentricAnomalyDeg,trueAnomalyDeg:s.trueAnomalyDeg,perihelionAu:s.perihelionAu,aphelionAu:s.aphelionAu,valid:s.valid,model:s.modelId,source:s.source,nominalError:s.nominalError}))};
  let content,mime,extension;
  if(format==='csv'){
    const headers=['id','valid','x_heliocentric_au','y_heliocentric_au','z_heliocentric_au','distance_heliocentric_au','distance_geocentric_au','speed_km_s','acceleration_m_s2','model'];
    const rows=[headers.join(','),...result.bodies.map(b=>[b.id,b.valid,...(b.positionEclipticJ2000Au||[null,null,null]),b.distanceHeliocentricAu,b.distanceGeocentricAu,b.speedKmS,b.accelerationMS2?Math.hypot(...b.accelerationMS2):null,b.model||''].join(','))];content=rows.join('\n');mime='text/csv';extension='csv';
  }else{content=JSON.stringify(result,null,2);mime='application/json';extension='json';}
  const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`astra-efemerides-${formatIso(state.date).replaceAll(':','-')}.${extension}`;a.click();URL.revokeObjectURL(url);showToast(`Archivo ${extension.toUpperCase()} exportado.`);
}

function requestEarthHighDetail(){
  if(state.earthHigh||!mapWorker)return;
  $('earthLodLabel').textContent='Cargando Natural Earth 1:10m…';$('lodButton').textContent='Cargando…';$('lodButton').disabled=true;
  mapWorker.postMessage({type:'texture',level:'high'});
}

function setupEvents(){
  document.querySelectorAll('.workspace-tab').forEach(button=>button.addEventListener('click',()=>setWorkspace(button.dataset.workspace)));
  $('orbitsToggle').addEventListener('change',event=>{state.showOrbits=event.target.checked;state.lastOrbit=0;updateScene();});
  $('gridToggle').addEventListener('change',event=>{state.showGrid=event.target.checked;});
  $('earthLayerToggle').addEventListener('change',event=>{state.showEarthMap=event.target.checked;renderer.update({showEarthMap:state.showEarthMap});});
  $('sizeScale').addEventListener('input',event=>{state.sizeScale=Number(event.target.value);$('sizeScaleLabel').value=`×${state.sizeScale}`;updateScaleModeLabel();$('scaleNote').textContent='Escala visual modificada; el Sol queda acotado por la órbita interior. Las mediciones conservan AU físicos.';updateScene();});
  $('distanceScale').addEventListener('input',event=>{state.compression=Number(event.target.value)/100;$('distanceScaleLabel').value=`${event.target.value}%`;updateScaleModeLabel();$('scaleNote').textContent='Compresión sólo visual; las fichas y mediciones usan posiciones y distancias físicas sin comprimir.';updateScene();});
  $('scaleModeButton').addEventListener('click',()=>{
    const physical=Number($('sizeScale').value)===1&&Number($('distanceScale').value)===0;
    $('sizeScale').value=physical?'300':'1';$('distanceScale').value=physical?'65':'0';
    state.sizeScale=Number($('sizeScale').value);state.compression=Number($('distanceScale').value)/100;
    $('sizeScaleLabel').value=`×${state.sizeScale}`;$('distanceScaleLabel').value=`${$('distanceScale').value}%`;updateScaleModeLabel();
    $('scaleNote').textContent=physical?'Exploración: escala visual alterada; el Sol se limita para no cubrir la órbita de Mercurio.':'Diámetros y distancias proporcionales; los planetas quedan diminutos a escala del sistema.';updateScene();
  });
  $('homeButton').addEventListener('click',()=>{state.follow=false;state.focusId='sun';$('followButton').setAttribute('aria-pressed','false');setWorkspace('solar');renderer.resetView();});
  $('objectViewButton').addEventListener('click',()=>{
    const body=bodyById(state.primaryId);
    state.focusId=body.id;state.follow=true;$('followButton').setAttribute('aria-pressed','true');
    if(body.id==='earth'){
      setWorkspace('earth');renderer.focusBody('earth',{earthMode:true,location:state.location,date:state.date});
    }else{
      setWorkspace('solar');renderer.focusBody(body.id);renderer.update({focusId:body.id,follow:true});
    }
  });
  $('followButton').addEventListener('click',event=>{state.follow=!state.follow;state.focusId=state.primaryId;event.currentTarget.setAttribute('aria-pressed',String(state.follow));renderer.update({focusId:state.focusId,follow:state.follow});showToast(state.follow?`Siguiendo ${bodyById(state.primaryId).name}.`:'Vista heliocéntrica fijada al Sol.');});
  $('measureButton').addEventListener('click',event=>{state.measureMode=!state.measureMode;state.measurement=[];event.currentTarget.setAttribute('aria-pressed',String(state.measureMode));$('measureReadout').hidden=!state.measureMode;if(state.measureMode)showToast('Seleccioná dos cuerpos para medir la distancia geométrica.');});
  $('selectAllButton').addEventListener('click',()=>{state.selected.clear();state.measurement=[];state.primaryId='sun';state.focusId='sun';state.follow=false;renderer.update({focusId:'sun',follow:false,selectedIds:[]});$('followButton').setAttribute('aria-pressed','false');renderBodyList();$('comparisonPanel').hidden=true;$('measureReadout').hidden=true;updateUI(true);});
  $('playButton').addEventListener('click',()=>{state.playing=!state.playing;state.lastTick=performance.now();updateClock();});
  $('nowButton').addEventListener('click',()=>{state.date=new Date();state.playing=false;updateScene();updateUI(true);});
  $('reverseButton').addEventListener('click',()=>{state.direction*=-1;$('reverseButton').classList.toggle('reverse-active',state.direction<0);showToast(state.direction<0?'Tiempo en dirección pasada.':'Tiempo en dirección futura.');});
  $('speedSelect').addEventListener('change',event=>{state.speed=Number(event.target.value);});
  $('applyDateButton').addEventListener('click',()=>{
    const date=parseIso($('simDate').value);if(!date){showToast('Formato inválido. Usá YYYY-MM-DDTHH:mm:ssZ.');return;}
    if(!getModelEnvelope(date).valid){showToast('La fecha excede el intervalo publicado por JPL (3000 a. C.–3000 d. C.).');return;}
    state.date=date;state.playing=false;state.lastOrbit=0;updateScene();updateUI(true);showToast(`Tiempo fijado: ${formatIso(date)}.`);
  });
  $('simDate').addEventListener('keydown',event=>{if(event.key==='Enter')$('applyDateButton').click();});
  $('globalSearch').addEventListener('input',event=>showSearchResults(event.target.value));
  $('globalSearch').addEventListener('keydown',event=>{if(event.key==='Escape')closeSearchResults();if(event.key==='Enter'&&!els.searchResults.hidden)els.searchResults.querySelector('button')?.click();});
  document.addEventListener('click',event=>{if(!els.searchResults.contains(event.target)&&event.target!==els.search)closeSearchResults();});
  $('lodButton').addEventListener('click',requestEarthHighDetail);
  $('compareButton').addEventListener('click',renderComparison);
  $('exportButton').addEventListener('click',()=>exportData('json'));
  $('exportCsvButton').addEventListener('click',()=>exportData('csv'));
  $('sourceInfoButton').addEventListener('click',()=>showToast('JPL Kepleriano aproximado; fecha de simulación UTC, elementos evaluados en TDB aproximado.'));
  $('copyCoordinatesButton').addEventListener('click',async()=>{
    const text=`${state.location.latitude.toFixed(6)}, ${state.location.longitude.toFixed(6)}`;
    try{await navigator.clipboard.writeText(text);showToast(`Coordenadas copiadas: ${text}`);}catch{showToast(text);}
  });
  $('aboutButton').addEventListener('click',()=>$('aboutDialog').showModal());$('closeAboutButton').addEventListener('click',()=>$('aboutDialog').close());
  document.addEventListener('keydown',event=>{
    if(event.target.matches('input,textarea,select'))return;
    if(event.key==='/'){event.preventDefault();els.search.focus();}
    if(event.code==='Space'){event.preventDefault();state.playing=!state.playing;state.lastTick=performance.now();updateClock();}
    if(event.key==='Escape')closeSearchResults();
    if(event.key==='+'||event.key==='=')renderer.zoom(-150);
    if(event.key==='-')renderer.zoom(150);
  });
  $('sizeScaleLabel').value=`×${state.sizeScale}`;$('distanceScaleLabel').value=`${Math.round(state.compression*100)}%`;
}

async function loadCities(){
  try{const response=await fetch(new URL('../data/earth/ne_110m_populated_places.geojson',import.meta.url));if(response.ok){const geo=await response.json();state.cities=geo.features||[];}}
  catch{state.cities=[];}
}

async function init(){
  try{renderer=new WebGLSolarRenderer(els.canvas,{onSelect:handleCanvasSelection,onLocation:coords=>setLocation(coords.latitude,coords.longitude),onStatus:showToast});}
  catch(error){$('loadingCover').innerHTML=`<div class="module-callout"><strong>WebGL 2 no disponible</strong><p>${error.message}. Probá con un navegador moderno y aceleración gráfica habilitada.</p></div>`;return;}
  state.date=new Date();state.lastTick=performance.now();renderBodyList();setupEvents();
  mapWorker=new Worker(new URL('./core/earth-worker.js',import.meta.url),{type:'module'});
  renderer.loadPlanetTextures(progress=>{
    $('loadingCover').querySelector('span').textContent=`Cargando mapas de superficie ${progress.done}/${progress.total}…`;
  }).then(result=>{
    if(result.failed.length)showToast(`Texturas disponibles: ${result.loaded}; ${result.failed.length} faltan.`);
    else showToast('Mapas de superficie cargados para uso offline.');
  });
  mapWorker.onmessage=event=>{
    const data=event.data;
    if(data.type==='texture'){renderer.setEarthTexture(data.bitmap);if(data.level==='high'){state.earthHigh=true;$('earthLodLabel').textContent='Natural Earth · 1:10m';$('lodButton').textContent='Detalle 1:10m cargado';$('lodButton').disabled=true;updateUI(true);}else $('loadingCover').classList.add('done');}
    if(data.type==='progress'&&data.level==='high')$('earthLodLabel').textContent=`Preparando detalle 1:10m · ${Math.round(data.done/data.total*100)}%`;
    if(data.type==='error'){$('loadingCover').classList.add('done');$('earthLodLabel').textContent='Cartografía local no disponible';$('lodButton').disabled=false;showToast(data.message);}
  };
  mapWorker.postMessage({type:'texture',level:'low'});
  loadCities();updateScene();updateUI(true);renderer.render();requestAnimationFrame(tick);
  if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
    navigator.serviceWorker.register(new URL('../sw.js',import.meta.url),{scope:new URL('../',import.meta.url).pathname}).then(()=>{$('connectionLabel').textContent=navigator.onLine?'LOCAL · CACHÉ OFFLINE':'MODO OFFLINE';}).catch(()=>{});
  }
  addEventListener('online',()=>{$('connectionLabel').textContent='DATOS LOCALES';});addEventListener('offline',()=>{$('connectionLabel').textContent='MODO OFFLINE';});
}

init();
