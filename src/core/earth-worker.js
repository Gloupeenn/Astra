const BASE_URL = new URL('../../data/earth/', import.meta.url);
let lowBitmap = null;
let highBitmap = null;
let busy = new Set();

function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function drawRing(ctx, ring, width, height) {
  if (!ring.length) return;
  ctx.moveTo((ring[0][0]+180)*width/360, (90-ring[0][1])*height/180);
  for (let i=1;i<ring.length;i++) ctx.lineTo((ring[i][0]+180)*width/360, (90-ring[i][1])*height/180);
  ctx.closePath();
}

function drawGraticule(ctx,width,height) {
  ctx.save();
  ctx.strokeStyle='rgba(104,180,206,.18)'; ctx.lineWidth=Math.max(1,width/2400);
  for(let lat=-60;lat<=60;lat+=30){
    const y=(90-lat)*height/180; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke();
  }
  for(let lon=-150;lon<=180;lon+=30){
    const x=(lon+180)*width/360; ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,height); ctx.stroke();
  }
  ctx.restore();
}

async function buildTexture(level) {
  const high=level==='high';
  if(high && highBitmap) return highBitmap;
  if(!high && lowBitmap) return lowBitmap;
  if(busy.has(level)) return null;
  busy.add(level);
  const width=high?4096:2048, height=width/2;
  try {
    const filename=high?'ne_10m_land.geojson':'ne_110m_land.geojson';
    const response=await fetch(new URL(filename,BASE_URL));
    if(!response.ok) throw new Error(`No se pudo cargar ${filename}: HTTP ${response.status}`);
    const data=await response.json();
    const canvas=new OffscreenCanvas(width,height), ctx=canvas.getContext('2d',{alpha:false});
    const ocean=ctx.createLinearGradient(0,0,0,height);
    ocean.addColorStop(0,'#0a2132'); ocean.addColorStop(.5,'#071b2b'); ocean.addColorStop(1,'#081d30');
    ctx.fillStyle=ocean; ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#183f48'; ctx.strokeStyle=high?'#7caa81':'#729887'; ctx.lineWidth=high?1.15:1.35;
    let index=0;
    for(const feature of data.features){
      for(const polygon of polygonsOf(feature.geometry)){
        ctx.beginPath();
        for(const ring of polygon) drawRing(ctx,ring,width,height);
        ctx.fill('evenodd'); ctx.stroke();
      }
      index++;
      if(index%250===0) postMessage({type:'progress',level,done:index,total:data.features.length});
    }
    drawGraticule(ctx,width,height);
    const bitmap=await createImageBitmap(canvas);
    if(high) highBitmap=bitmap; else lowBitmap=bitmap;
    return bitmap;
  } finally { busy.delete(level); }
}

onmessage=async event=>{
  const {type='texture',level='low'}=event.data||{};
  if(type==='texture'){
    try {
      const bitmap=await buildTexture(level);
      if(bitmap) postMessage({type:'texture',level,bitmap},[bitmap]);
    } catch(error) {
      postMessage({type:'error',level,message:error?.message||String(error)});
    }
  }
};
