import { BODIES, EARTH_OBLIQUITY_DEG } from '../data/planet-elements.js';
import { TEXTURE_ASSETS } from '../data/visual-textures.js';
import { limitDiscRadiusToOrbit, mapDistance, physicalRadiusScene } from './display-scale.js';
import { gmstDeg } from './coordinates.js';
import { createCameraState, requestCameraZoom, setCameraInertia, setCameraPose, smoothCameraStep } from './camera-motion.js';
import { MOON_ORBIT_VISUAL_FACTOR } from './lunar-ephemeris.js';
import { createStarFieldData } from './starfield.js';

const DEG=Math.PI/180;

function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
function add(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]];}
function scale(a,s){return [a[0]*s,a[1]*s,a[2]*s];}
function length(a){return Math.hypot(a[0],a[1],a[2]);}
function normalize(a){const n=length(a)||1; return scale(a,1/n);}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}

function perspective(fovy,aspect,near,far){
  const f=1/Math.tan(fovy/2), out=new Float32Array(16);
  out[0]=f/aspect; out[5]=f; out[10]=(far+near)/(near-far); out[11]=-1; out[14]=2*far*near/(near-far);
  return out;
}
function lookAt(eye,center,up=[0,0,1]){
  let z=normalize(sub(eye,center)), x=normalize(cross(up,z)), y=cross(z,x);
  const out=new Float32Array(16);
  out[0]=x[0];out[1]=y[0];out[2]=z[0];out[3]=0;
  out[4]=x[1];out[5]=y[1];out[6]=z[1];out[7]=0;
  out[8]=x[2];out[9]=y[2];out[10]=z[2];out[11]=0;
  out[12]=-dot(x,eye);out[13]=-dot(y,eye);out[14]=-dot(z,eye);out[15]=1;
  return out;
}
function multiply(a,b){
  const out=new Float32Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++) out[c*4+r]=a[0*4+r]*b[c*4+0]+a[1*4+r]*b[c*4+1]+a[2*4+r]*b[c*4+2]+a[3*4+r]*b[c*4+3];
  return out;
}
function translation(v){const m=identity();m[12]=v[0];m[13]=v[1];m[14]=v[2];return m;}
function identity(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);}
function rotationX(a){const c=Math.cos(a),s=Math.sin(a);return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]);}
function rotationZ(a){const c=Math.cos(a),s=Math.sin(a);return new Float32Array([c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]);}
function uniformScale(r){const m=identity();m[0]=m[5]=m[10]=r;return m;}
function transformPoint(m,p){const x=p[0],y=p[1],z=p[2];return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];}
function transformDirection(m,p){return normalize([m[0]*p[0]+m[4]*p[1]+m[8]*p[2],m[1]*p[0]+m[5]*p[1]+m[9]*p[2],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]]);}

function compile(gl,type,source){
  const shader=gl.createShader(type); gl.shaderSource(shader,source); gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader)||'Shader error');
  return shader;
}
function program(gl,vertex,fragment){
  const p=gl.createProgram();gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,vertex));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,fragment));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)||'Program error');
  return p;
}

const VERTEX=`#version 300 es
in vec3 aPosition; in vec2 aUv;
uniform mat4 uViewProjection; uniform mat4 uModel;
out vec3 vPosition; out vec3 vNormal; out vec3 vTangent; out vec3 vBitangent; out vec2 vUv;
void main(){
 vec4 world=uModel*vec4(aPosition,1.0); vec3 n=normalize(aPosition);
 vec3 tangent=vec3(-aPosition.y,aPosition.x,0.0); if(length(tangent)<0.001)tangent=vec3(0.0,1.0,0.0);
 vPosition=world.xyz; vNormal=normalize(mat3(uModel)*n); vTangent=normalize(mat3(uModel)*tangent);
 vBitangent=normalize(mat3(uModel)*(-cross(n,tangent))); vUv=aUv; gl_Position=uViewProjection*world;
}`;
const FRAGMENT=`#version 300 es
precision highp float;
in vec3 vPosition; in vec3 vNormal; in vec3 vTangent; in vec3 vBitangent; in vec2 vUv;
uniform vec3 uSunDirection; uniform vec3 uColor; uniform vec3 uCamera;
uniform sampler2D uBodyMap; uniform sampler2D uEarthMap; uniform sampler2D uEarthMapPrevious; uniform sampler2D uEarthNightMap;
uniform sampler2D uEarthCloudMap; uniform sampler2D uEarthNormalMap; uniform sampler2D uEarthSpecularMap;
uniform sampler2D uVenusAtmosphereMap;
uniform float uHasBodyMap; uniform float uHasNight; uniform float uHasClouds; uniform float uEarthMapMix;
uniform float uHasNormal; uniform float uHasSpecular; uniform float uHasVenusAtmosphere;
uniform float uIsEarth; uniform float uIsSun; uniform float uIsVenus; uniform float uUseEarthMap;
out vec4 outColor;
void main(){
 vec3 geometricN=normalize(vNormal), n=geometricN;
 if(uIsEarth>0.5&&uHasNormal>0.5){vec3 mapped=texture(uEarthNormalMap,vUv).xyz*2.0-1.0;mapped.xy*=0.35;n=normalize(mat3(normalize(vTangent),normalize(vBitangent),geometricN)*mapped);}
 vec3 l=normalize(uSunDirection),viewDir=normalize(uCamera-vPosition);
 float mu=dot(n,l),diffuse=max(mu,0.0); vec3 base=uColor;
 if(uHasBodyMap>0.5)base=texture(uBodyMap,vUv).rgb;
 if(uIsEarth>0.5&&uUseEarthMap>0.5){vec3 lowMap=texture(uEarthMapPrevious,vUv).rgb,highMap=texture(uEarthMap,vUv).rgb;vec3 carto=mix(lowMap,highMap,smoothstep(0.0,1.0,uEarthMapMix));base=mix(base,carto,0.32);}
 if(uIsVenus>0.5&&uHasVenusAtmosphere>0.5){vec3 clouds=texture(uVenusAtmosphereMap,vUv).rgb;base=mix(base,clouds,0.78);}
 vec3 night=base*vec3(0.055,0.075,0.11),day=base*(0.13+0.87*diffuse);
 float twilight=smoothstep(-0.16,0.08,mu); vec3 lit=mix(night,day,twilight);
 if(uIsEarth>0.5&&uHasNight>0.5){vec3 city=texture(uEarthNightMap,vUv).rgb;lit+=city*(1.0-twilight)*0.82;}
 if(uIsEarth>0.5&&uHasClouds>0.5){float cloud=texture(uEarthCloudMap,vUv).r;float coverage=smoothstep(0.12,0.58,cloud)*0.52;vec3 cloudLit=vec3(0.72,0.82,0.92)*(0.16+0.84*diffuse);lit=mix(lit,cloudLit,coverage);}
 if(uIsEarth>0.5&&uHasSpecular>0.5){float mask=texture(uEarthSpecularMap,vUv).r;vec3 halfVector=normalize(l+viewDir);lit+=vec3(0.38,0.50,0.63)*pow(max(dot(n,halfVector),0.0),48.0)*mask*0.42;}
 float rim=pow(1.0-max(dot(geometricN,viewDir),0.0),3.0);
 lit+=vec3(0.12,0.36,0.55)*rim*(uIsEarth>0.5?0.42:0.12);
 if(uIsSun>0.5)lit=base*2.4;
 vec3 toneMapped=lit/(lit+vec3(1.0));toneMapped=pow(max(toneMapped,vec3(0.0)),vec3(1.0/2.2));
 outColor=vec4(toneMapped,1.0);
}`;
const RING_VERTEX=`#version 300 es
in vec3 aPosition;in vec2 aUv;uniform mat4 uViewProjection;uniform mat4 uModel;out vec2 vUv;out vec3 vNormal;
void main(){vec4 world=uModel*vec4(aPosition,1.0);vUv=aUv;vNormal=normalize(mat3(uModel)*vec3(0.0,0.0,1.0));gl_Position=uViewProjection*world;}`;
const RING_FRAGMENT=`#version 300 es
precision highp float;in vec2 vUv;in vec3 vNormal;uniform sampler2D uRingMap;uniform vec3 uSunDirection;out vec4 outColor;
void main(){vec4 texel=texture(uRingMap,vUv);float alpha=texel.a;if(alpha<0.035)discard;float light=0.20+0.80*max(dot(normalize(vNormal),normalize(uSunDirection)),0.0);outColor=vec4(texel.rgb*light,alpha*0.86);}`;
const LINE_VERTEX=`#version 300 es
in vec3 aPosition; uniform mat4 uViewProjection; void main(){gl_Position=uViewProjection*vec4(aPosition,1.0);}`;
const LINE_FRAGMENT=`#version 300 es
precision mediump float; uniform vec4 uLineColor; out vec4 outColor; void main(){outColor=uLineColor;}`;
const STAR_VERTEX=`#version 300 es
in vec3 aDirection;in float aSize;in vec3 aColor;uniform vec3 uCameraRight;uniform vec3 uCameraUp;uniform vec3 uCameraForward;uniform float uAspect;uniform float uTanHalfFov;uniform float uPixelRatio;out vec3 vColor;
void main(){float depth=dot(aDirection,uCameraForward);if(depth<=0.001){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=0.0;return;}vec2 ndc=vec2(dot(aDirection,uCameraRight),dot(aDirection,uCameraUp))/(depth*uTanHalfFov);ndc.x/=uAspect;gl_Position=vec4(ndc,0.999,1.0);gl_PointSize=aSize*uPixelRatio;vColor=aColor;}`;
const STAR_FRAGMENT=`#version 300 es
precision mediump float;in vec3 vColor;out vec4 outColor;void main(){float radius=length(gl_PointCoord-vec2(0.5));float alpha=(1.0-smoothstep(0.08,0.5,radius))*0.9;if(alpha<0.015)discard;outColor=vec4(vColor*1.65,alpha);}`;

function makeSphere(gl,latitudes=40,longitudes=64){
  const vertices=[],indices=[];
  for(let iy=0;iy<=latitudes;iy++){
    const v=iy/latitudes, lat=(v-.5)*Math.PI;
    for(let ix=0;ix<=longitudes;ix++){
      const u=ix/longitudes, lon=(u-.5)*Math.PI*2, c=Math.cos(lat);
      vertices.push(c*Math.cos(lon),c*Math.sin(lon),Math.sin(lat),u,1-v);
    }
  }
  for(let iy=0;iy<latitudes;iy++) for(let ix=0;ix<longitudes;ix++){
    const a=iy*(longitudes+1)+ix,b=a+longitudes+1;
    indices.push(a,b,a+1,b,b+1,a+1);
  }
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {vao,vb,ib,indexCount:indices.length,stride:20};
}

function makeRing(gl,segments=256,innerRadius=1.11,outerRadius=2.27){
  const vertices=[],indices=[];
  for(let i=0;i<=segments;i++){
    const angle=i/segments*Math.PI*2;
    for(const radius of [innerRadius,outerRadius])vertices.push(radius*Math.cos(angle),radius*Math.sin(angle),0,(radius-innerRadius)/(outerRadius-innerRadius),.5);
  }
  for(let i=0;i<segments;i++){
    const a=i*2,b=a+1,c=a+2,d=a+3;indices.push(a,b,c,b,d,c);
  }
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {vao,vb,ib,indexCount:indices.length};
}

export class WebGLSolarRenderer {
  constructor(canvas,{onSelect,onLocation,onStatus}={}){
    this.canvas=canvas;this.onSelect=onSelect;this.onLocation=onLocation;this.onStatus=onStatus;
    this.gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
    if(!this.gl) throw new Error('Este navegador no ofrece WebGL 2.');
    const gl=this.gl;
    this.sphereProgram=program(gl,VERTEX,FRAGMENT);this.lineProgram=program(gl,LINE_VERTEX,LINE_FRAGMENT);this.ringProgram=program(gl,RING_VERTEX,RING_FRAGMENT);this.starProgram=program(gl,STAR_VERTEX,STAR_FRAGMENT);
    this.sphere=makeSphere(gl);this.ring=makeRing(gl);this.starData=createStarFieldData(2200);this.starVao=gl.createVertexArray();this.starBuffer=gl.createBuffer();
    gl.bindVertexArray(this.starVao);gl.bindBuffer(gl.ARRAY_BUFFER,this.starBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.starData,gl.STATIC_DRAW);
    for(const [name,size,offset] of [['aDirection',3,0],['aSize',1,12],['aColor',3,16]]){const attr=gl.getAttribLocation(this.starProgram,name);gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,size,gl.FLOAT,false,28,offset);}
    gl.bindVertexArray(null);
    this.textures=new Map();this.textureErrors=[];
    this.earthTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.earthTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([12,33,49]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    this.earthTexturePrevious=this.earthTexture;this.earthMapBlend=1;this.earthMapBlendStart=0;
    this.orbitBuffer=gl.createBuffer();this.vertexBuffer=gl.createBuffer();
    this.config={states:[],date:new Date(),focusId:'sun',follow:false,originAu:[0,0,0],timeMode:'solar',compression:.65,sizeScale:300,showOrbits:true,showGrid:true,selectedIds:['earth'],earthTextureReady:false};
    this.camera=createCameraState({yaw:1.05,pitch:.55,radius:260,target:[0,0,0]});this.keys=new Set();this.lastNavTime=performance.now();
    this.visualCompression=this.config.compression;this.visualSizeScale=this.config.sizeScale;this.renderOriginAu=[0,0,0];this.renderOriginInitialized=false;
    this.frame=null;this.viewport={width:1,height:1};this.lastFrameInfo=null;
    this.bindSphereAttributes();this.bindInput();this.resize();
  }
  bindSphereAttributes(){
    const gl=this.gl;gl.bindVertexArray(this.sphere.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.sphere.vb);
    const p=gl.getAttribLocation(this.sphereProgram,'aPosition'),u=gl.getAttribLocation(this.sphereProgram,'aUv');
    gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,3,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(u);gl.vertexAttribPointer(u,2,gl.FLOAT,false,20,12);gl.bindVertexArray(null);
  }
  setEarthTexture(bitmap){
    const gl=this.gl,previous=this.earthTexture,next=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,next);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8,gl.RGB,gl.UNSIGNED_BYTE,bitmap);gl.generateMipmap(gl.TEXTURE_2D);bitmap.close?.();
    if(this.earthTexturePrevious!==this.earthTexture)gl.deleteTexture(this.earthTexturePrevious);
    this.earthTexturePrevious=previous;this.earthTexture=next;this.earthMapBlend=0;this.earthMapBlendStart=performance.now();
    this.config.earthTextureReady=true;
  }
  async loadPlanetTextures(onProgress=()=>{}){
    const entries=Object.entries(TEXTURE_ASSETS);let done=0;
    await Promise.all(entries.map(async([key,asset])=>{
      try{
        const url=new URL(`../../assets/textures/${asset.file}`,import.meta.url),response=await fetch(url);
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        let bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
        const maxResolution=(navigator.deviceMemory||8)<=4?1024:2048;
        if(bitmap.width>maxResolution){const resized=await createImageBitmap(bitmap,{resizeWidth:maxResolution,resizeHeight:Math.max(1,Math.round(bitmap.height*maxResolution/bitmap.width)),resizeQuality:'high'});bitmap.close();bitmap=resized;}
        this.uploadTexture(key,bitmap);
      }catch(error){this.textureErrors.push({key,file:asset.file,message:error?.message||String(error)});}
      done++;onProgress({done,total:entries.length,failed:this.textureErrors.length});
    }));
    return {loaded:this.textures.size,failed:this.textureErrors};
  }
  uploadTexture(key,bitmap){
    const gl=this.gl,texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    const linearMap=['cloud opacity','derived surface normal','water specular mask'].includes(TEXTURE_ASSETS[key]?.role),format=linearMap?gl.RGBA8:gl.SRGB8_ALPHA8;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,format,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.generateMipmap(gl.TEXTURE_2D);
    bitmap.close?.();this.textures.set(key,texture);
  }
  update(config){this.config={...this.config,...config};}
  advanceNavigation(){
    const now=performance.now(),dt=Math.max(0,Math.min(.05,(now-this.lastNavTime)/1000));this.lastNavTime=now;
    if(!dt)return dt;
    const cp=Math.cos(this.camera.pitch),forward=normalize([-cp*Math.cos(this.camera.yaw),-cp*Math.sin(this.camera.yaw),-Math.sin(this.camera.pitch)]);
    const right=normalize(cross(forward,Math.abs(forward[2])>.98?[0,1,0]:[0,0,1])),up=normalize(cross(right,forward));
    const movement=[0,0,0],addInput=(axis,amount)=>{for(let i=0;i<3;i++)movement[i]+=axis[i]*amount;};
    if(this.keys.has('w')||this.keys.has('arrowup'))addInput(forward,1);
    if(this.keys.has('s')||this.keys.has('arrowdown'))addInput(forward,-1);
    if(this.keys.has('d')||this.keys.has('arrowright'))addInput(right,1);
    if(this.keys.has('a')||this.keys.has('arrowleft'))addInput(right,-1);
    if(this.keys.has('e'))addInput(up,1);
    if(this.keys.has('q'))addInput(up,-1);
    const inputLength=length(movement),reference=Math.max(this.camera.radius,physicalRadiusScene(6371)*this.visualSizeScale*.15,1e-7);
    if(inputLength>0){const acceleration=reference*7.5;for(let i=0;i<3;i++)this.camera.linearVelocity[i]+=movement[i]/inputLength*acceleration*dt;
      const speed=length(this.camera.linearVelocity),maximum=reference*1.4;if(speed>maximum)this.camera.linearVelocity=scale(this.camera.linearVelocity,maximum/speed);}
    smoothCameraStep(this.camera,dt);
    const blend=1-Math.exp(-7*dt);this.visualCompression+=(this.config.compression-this.visualCompression)*blend;this.visualSizeScale+=(this.config.sizeScale-this.visualSizeScale)*blend;
    if(this.earthMapBlend<1){const t=Math.max(0,Math.min(1,(now-this.earthMapBlendStart)/900));this.earthMapBlend=t*t*(3-2*t);if(t>=1&&this.earthTexturePrevious!==this.earthTexture){this.gl.deleteTexture(this.earthTexturePrevious);this.earthTexturePrevious=this.earthTexture;}}
    return dt;
  }
  resize(){
    const gl=this.gl,rect=this.canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.75);
    const width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr));
    if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;gl.viewport(0,0,width,height);}
    this.viewport={width,height,dpr};
  }
  render(){
    const gl=this.gl;this.resize();const dt=this.advanceNavigation();
    const cfg=this.config,states=cfg.states||[],selected=states.find(x=>x.bodyId===cfg.focusId)||states.find(x=>x.bodyId==='sun');
    let followedPosition=selected?.positionAu||[0,0,0];
    if(selected?.bodyId==='moon'){const earth=states.find(item=>item.bodyId==='earth');if(earth?.positionAu&&selected.geocentricAu)followedPosition=earth.positionAu.map((value,i)=>value+selected.geocentricAu[i]*MOON_ORBIT_VISUAL_FACTOR);}
    const targetOrigin=cfg.timeMode==='earth' ? (states.find(x=>x.bodyId==='earth')?.positionAu||[0,0,0]) : (cfg.follow?followedPosition:[0,0,0]);
    if(!this.renderOriginInitialized){this.renderOriginAu=[...targetOrigin];this.renderOriginInitialized=true;}
    else{const originBlend=1-Math.exp(-5.5*dt);this.renderOriginAu=this.renderOriginAu.map((value,i)=>value+(targetOrigin[i]-value)*originBlend);}
    const originAu=this.renderOriginAu,compression=this.visualCompression,sizeScale=this.visualSizeScale;
    cfg.originAu=originAu;
    const center=this.camera.target;
    const radius=Math.max(this.camera.radius,0.00001),cp=Math.cos(this.camera.pitch);
    const offset=[radius*cp*Math.cos(this.camera.yaw),radius*cp*Math.sin(this.camera.yaw),radius*Math.sin(this.camera.pitch)],eye=add(center,offset);
    const focusBody=BODIES.find(body=>body.id===cfg.focusId),focusExtent=focusBody?physicalRadiusScene(focusBody.radiusKm)*sizeScale:0;
    const far=Math.max(1e-4,radius*20,length(center)+radius*2.5+focusExtent*24),near=Math.max(1e-8,Math.min(radius*.02,far/100000));
    const proj=perspective(45*DEG,this.viewport.width/this.viewport.height,near,far),view=lookAt(eye,center),vp=multiply(proj,view);
    const currentJd=cfg.date.getTime()/86400000+2440587.5+69.184/86400;
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(.012,.023,.041,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this.drawStars();
    if(cfg.showGrid&&cfg.timeMode!=='earth') this.drawGrid(vp,originAu,compression);
    if(cfg.showOrbits)this.drawOrbits(vp,currentJd,originAu,compression);
    this.drawBodies(vp,eye,currentJd,originAu,compression,sizeScale);
    this.lastFrameInfo={vp,eye,originAu,states,currentJd};
    this.frame=requestAnimationFrame(()=>this.render());
  }
  drawStars(){
    const gl=this.gl,camera=this.camera,program=this.starProgram,cp=Math.cos(camera.pitch);
    const forward=normalize([-cp*Math.cos(camera.yaw),-cp*Math.sin(camera.yaw),-Math.sin(camera.pitch)]),right=normalize(cross(forward,Math.abs(forward[2])>.98?[0,1,0]:[0,0,1])),up=normalize(cross(right,forward));
    gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.useProgram(program);gl.bindVertexArray(this.starVao);
    gl.uniform3fv(gl.getUniformLocation(program,'uCameraRight'),right);gl.uniform3fv(gl.getUniformLocation(program,'uCameraUp'),up);gl.uniform3fv(gl.getUniformLocation(program,'uCameraForward'),forward);
    gl.uniform1f(gl.getUniformLocation(program,'uAspect'),this.viewport.width/this.viewport.height);gl.uniform1f(gl.getUniformLocation(program,'uTanHalfFov'),Math.tan(45*DEG/2));gl.uniform1f(gl.getUniformLocation(program,'uPixelRatio'),Math.min(this.viewport.dpr,1.5));
    gl.drawArrays(gl.POINTS,0,this.starData.length/7);gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.useProgram(this.sphereProgram);
  }
  toRender(positionAu,originAu,compression){
    const relative=sub(positionAu,originAu),r=length(relative);
    if(!r) return [0,0,0];
    return scale(relative,mapDistance(r,compression)/r);
  }
  renderPosition(state,originAu,compression){
    if(state.bodyId==='moon'&&state.geocentricAu){
      const earth=this.config.states.find(item=>item.bodyId==='earth');
      if(earth?.positionAu){const visualAu=earth.positionAu.map((value,i)=>value+state.geocentricAu[i]*MOON_ORBIT_VISUAL_FACTOR);return this.toRender(visualAu,originAu,compression);}
    }
    return this.toRender(state.positionAu,originAu,compression);
  }
  drawBodies(vp,eye,jd,originAu,compression,sizeScale){
    const gl=this.gl,p=this.sphereProgram,cfg=this.config;gl.useProgram(p);
    gl.bindVertexArray(this.sphere.vao);
    gl.uniformMatrix4fv(gl.getUniformLocation(p,'uViewProjection'),false,vp);
    gl.uniform3fv(gl.getUniformLocation(p,'uCamera'),eye);
    const textureUnits={uBodyMap:0,uEarthMap:1,uEarthNightMap:2,uEarthCloudMap:3,uEarthNormalMap:4,uEarthSpecularMap:5,uVenusAtmosphereMap:6,uEarthMapPrevious:7};
    for(const [uniform,unit] of Object.entries(textureUnits))gl.uniform1i(gl.getUniformLocation(p,uniform),unit);
    const bind=(unit,texture)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture||this.earthTexture);};
    bind(1,this.earthTexture);bind(7,this.earthTexturePrevious);bind(2,this.textures.get('earthNight'));bind(3,this.textures.get('earthClouds'));bind(4,this.textures.get('earthNormal'));bind(5,this.textures.get('earthSpecular'));bind(6,this.textures.get('venusAtmosphere'));
    gl.uniform1f(gl.getUniformLocation(p,'uEarthMapMix'),this.earthMapBlend);
    const mercuryOrbit=cfg.orbitPaths?.mercury||[];
    for(const body of BODIES){
      const state=cfg.states.find(s=>s.bodyId===body.id);if(!state?.valid) continue;
      const pos=this.renderPosition(state,originAu,compression);
      const lightDirection=body.id==='sun'?[1,0,0]:normalize(scale(state.positionAu,-1));
      const radius=this.displayRadius(body,pos,originAu,compression,sizeScale,mercuryOrbit);
      const orientation=body.id==='earth' ? (gmstDeg(cfg.date)*DEG) : (jd-2451545)*86400/body.periodHours/3600*2*Math.PI;
      const tilt=(body.id==='earth'?EARTH_OBLIQUITY_DEG:body.axialTiltDeg)*DEG;
      let model=multiply(translation(pos),multiply(rotationX(-tilt),multiply(rotationZ(orientation),uniformScale(radius))));
      gl.uniformMatrix4fv(gl.getUniformLocation(p,'uModel'),false,model);
      gl.uniform3fv(gl.getUniformLocation(p,'uSunDirection'),lightDirection);
      gl.uniform3fv(gl.getUniformLocation(p,'uColor'),body.color);
      gl.uniform1f(gl.getUniformLocation(p,'uIsEarth'),body.id==='earth'?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uIsSun'),body.id==='sun'?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uIsVenus'),body.id==='venus'?1:0);
      const bodyMap=this.textures.get(body.id),useBodyMap=Boolean(bodyMap)&&(body.id!=='earth'||cfg.showEarthMap);
      bind(0,useBodyMap?bodyMap:null);
      gl.uniform1f(gl.getUniformLocation(p,'uHasBodyMap'),useBodyMap?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uHasNight'),this.textures.has('earthNight')?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uHasClouds'),this.textures.has('earthClouds')?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uHasNormal'),this.textures.has('earthNormal')?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uHasSpecular'),this.textures.has('earthSpecular')?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uHasVenusAtmosphere'),this.textures.has('venusAtmosphere')?1:0);
      gl.uniform1f(gl.getUniformLocation(p,'uUseEarthMap'),body.id==='earth'&&cfg.showEarthMap&&cfg.earthTextureReady?1:0);
      gl.drawElements(gl.TRIANGLES,this.sphere.indexCount,gl.UNSIGNED_SHORT,0);
      if(body.id==='saturn')this.drawSaturnRings(vp,model,lightDirection);
      if(body.id==='earth'&&cfg.location){
        const loc=cfg.location,lat=loc.latitude*DEG,lon=loc.longitude*DEG;
        const n=[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];
        const earthRot=multiply(rotationX(-tilt),rotationZ(orientation));
        const surface=transformDirection(earthRot,n),markerPos=add(pos,scale(surface,radius*1.012));
        this.drawMarker(vp,markerPos,radius*.018,loc);
      }
    }
    gl.bindVertexArray(null);
  }
  displayRadius(body,position,originAu,compression,sizeScale,mercuryOrbit=this.config.orbitPaths?.mercury||[]){
    const physical=physicalRadiusScene(body.radiusKm)*sizeScale;
    if(body.id!=='sun')return physical;
    const orbit=mercuryOrbit.length?mercuryOrbit.map(point=>this.toRender(point,originAu,compression)):
      [this.toRender(this.config.states.find(item=>item.bodyId==='mercury')?.positionAu||[.307,0,0],originAu,compression)];
    return limitDiscRadiusToOrbit(physical,position,orbit,.14);
  }
  drawSaturnRings(vp,model,lightDirection){
    const texture=this.textures.get('saturnRing');if(!texture)return;
    const gl=this.gl,p=this.ringProgram;gl.useProgram(p);gl.bindVertexArray(this.ring.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.ring.vb);
    const position=gl.getAttribLocation(p,'aPosition'),uv=gl.getAttribLocation(p,'aUv');
    gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
    gl.uniformMatrix4fv(gl.getUniformLocation(p,'uViewProjection'),false,vp);gl.uniformMatrix4fv(gl.getUniformLocation(p,'uModel'),false,model);
    gl.uniform3fv(gl.getUniformLocation(p,'uSunDirection'),lightDirection);gl.uniform1i(gl.getUniformLocation(p,'uRingMap'),0);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES,this.ring.indexCount,gl.UNSIGNED_SHORT,0);gl.depthMask(true);gl.disable(gl.BLEND);
    gl.useProgram(this.sphereProgram);gl.bindVertexArray(this.sphere.vao);
  }
  drawMarker(vp,pos,radius){
    const gl=this.gl,p=this.sphereProgram;
    gl.uniformMatrix4fv(gl.getUniformLocation(p,'uModel'),false,multiply(translation(pos),uniformScale(radius)));
    gl.uniform3fv(gl.getUniformLocation(p,'uColor'),[1,.69,.25]);
    gl.uniform1f(gl.getUniformLocation(p,'uIsEarth'),0);gl.uniform1f(gl.getUniformLocation(p,'uIsSun'),1);gl.uniform1f(gl.getUniformLocation(p,'uIsVenus'),0);gl.uniform1f(gl.getUniformLocation(p,'uHasBodyMap'),0);
    gl.drawElements(gl.TRIANGLES,this.sphere.indexCount,gl.UNSIGNED_SHORT,0);
  }
  drawGrid(vp,origin,compression){
    const gl=this.gl,p=this.lineProgram,vertices=[];
    for(let k=-3;k<=3;k++){
      const coord=k*10;
      for(let i=-6;i<=6;i++){
        const a=this.toRender([i*10,coord,0],origin,compression),b=this.toRender([(i+1)*10,coord,0],origin,compression);
        const c=this.toRender([coord,i*10,0],origin,compression),d=this.toRender([coord,(i+1)*10,0],origin,compression);
        vertices.push(...a,...b,...c,...d);
      }
    }
    gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,this.vertexBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.DYNAMIC_DRAW);
    const loc=gl.getAttribLocation(p,'aPosition');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);
    gl.uniformMatrix4fv(gl.getUniformLocation(p,'uViewProjection'),false,vp);gl.uniform4f(gl.getUniformLocation(p,'uLineColor'),.10,.23,.33,.48);
    gl.drawArrays(gl.LINES,0,vertices.length/3);
  }
  drawOrbits(vp,jd,origin,compression){
    const gl=this.gl,p=this.lineProgram,vertices=[];
    if(this.config.timeMode!=='earth')for(const body of BODIES){
      if(body.kind!=='planet') continue;
      const points=this.config.orbitPaths?.[body.id];if(!points) continue;
      for(let i=0;i<points.length-1;i++) vertices.push(...this.toRender(points[i],origin,compression),...this.toRender(points[i+1],origin,compression));
    }
    const moonPath=this.config.orbitPaths?.moon,earth=this.config.states.find(item=>item.bodyId==='earth');
    if(moonPath?.length&&earth?.positionAu)for(let i=0;i<moonPath.length-1;i++){
      const a=earth.positionAu.map((value,j)=>value+moonPath[i][j]*MOON_ORBIT_VISUAL_FACTOR),b=earth.positionAu.map((value,j)=>value+moonPath[i+1][j]*MOON_ORBIT_VISUAL_FACTOR);
      vertices.push(...this.toRender(a,origin,compression),...this.toRender(b,origin,compression));
    }
    gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,this.orbitBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.DYNAMIC_DRAW);
    const loc=gl.getAttribLocation(p,'aPosition');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);
    gl.uniformMatrix4fv(gl.getUniformLocation(p,'uViewProjection'),false,vp);gl.uniform4f(gl.getUniformLocation(p,'uLineColor'),.18,.48,.59,.76);
    gl.drawArrays(gl.LINES,0,vertices.length/3);
  }
  project(positionAu,bodyId=null){
    const info=this.lastFrameInfo;if(!info) return null;
    const state=bodyId?this.config.states.find(item=>item.bodyId===bodyId):null,point=state?this.renderPosition(state,info.originAu,this.visualCompression):this.toRender(positionAu,info.originAu,this.visualCompression),m=info.vp;
    const x=point[0],y=point[1],z=point[2],cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13],cz=m[2]*x+m[6]*y+m[10]*z+m[14],cw=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(cw<=0) return null;
    return {x:(cx/cw*.5+.5)*this.viewport.width/this.viewport.dpr,y:(1-(cy/cw*.5+.5))*this.viewport.height/this.viewport.dpr,depth:cz/cw};
  }
  getEarthLocation(clientX,clientY){
    const info=this.lastFrameInfo;if(!info) return null;
    const rect=this.canvas.getBoundingClientRect(),nx=(clientX-rect.left)/rect.width*2-1,ny=1-(clientY-rect.top)/rect.height*2;
    const radius=this.camera.radius,cp=Math.cos(this.camera.pitch),eye=add(this.camera.target,[radius*cp*Math.cos(this.camera.yaw),radius*cp*Math.sin(this.camera.yaw),radius*Math.sin(this.camera.pitch)]);
    const forward=normalize(sub(this.camera.target,eye)),right=normalize(cross(forward,Math.abs(forward[2])>.98?[0,1,0]:[0,0,1])),up=normalize(cross(right,forward)),tan=Math.tan(45*DEG/2);
    const dir=normalize(add(forward,add(scale(right,nx*tan*rect.width/rect.height),scale(up,ny*tan))));
    const earth=BODIES.find(b=>b.id==='earth'),earthState=this.config.states.find(s=>s.bodyId==='earth');if(!earthState) return null;
    const earthPos=this.toRender(earthState.positionAu,info.originAu,this.visualCompression),r=physicalRadiusScene(earth.radiusKm)*this.visualSizeScale;
    const oc=sub(eye,earthPos),b=dot(oc,dir),c=dot(oc,oc)-r*r,disc=b*b-c;if(disc<0)return null;
    const t=-b-Math.sqrt(disc);if(t<=0)return null;
    const hit=add(eye,scale(dir,t)),normal=normalize(sub(hit,earthPos));
    const orientation=gmstDeg(this.config.date)*DEG,tilt=EARTH_OBLIQUITY_DEG*DEG;
    const earthRot=multiply(rotationX(-tilt),rotationZ(orientation));
    // The orientation matrix is orthogonal, so its transpose is its inverse.
    const fixed=[earthRot[0]*normal[0]+earthRot[1]*normal[1]+earthRot[2]*normal[2],earthRot[4]*normal[0]+earthRot[5]*normal[1]+earthRot[6]*normal[2],earthRot[8]*normal[0]+earthRot[9]*normal[1]+earthRot[10]*normal[2]];
    const latitude=Math.asin(Math.max(-1,Math.min(1,fixed[2])))/DEG,longitude=((Math.atan2(fixed[1],fixed[0])/DEG+540)%360)-180;
    return {latitude,longitude};
  }
  pick(clientX,clientY){
    if(this.config.timeMode==='earth') return null;
    const states=this.config.states.filter(s=>s.valid),rect=this.canvas.getBoundingClientRect();let best=null;
    for(const state of states){
      const point=this.project(state.positionAu,state.bodyId);if(!point)continue;
      const body=BODIES.find(b=>b.id===state.bodyId),distancePx=Math.hypot(clientX-rect.left-point.x,clientY-rect.top-point.y);
      if(distancePx<24&&(!best||distancePx<best.distancePx)) best={id:state.bodyId,distancePx};
    }
    return best?.id||null;
  }
  bindInput(){
    let dragMode=null,lastX=0,lastY=0,lastMoveTime=0,moved=0;
    this.canvas.addEventListener('pointerdown',e=>{
      if(e.button===0)dragMode=e.shiftKey?'pan':'orbit';else if(e.button===1)dragMode='pan';else if(e.button===2)dragMode='fly';else return;
      lastX=e.clientX;lastY=e.clientY;lastMoveTime=e.timeStamp;moved=0;this.camera.pointerDown=true;this.camera.linearVelocity=[0,0,0];this.canvas.setPointerCapture(e.pointerId);e.preventDefault();
    });
    this.canvas.addEventListener('pointermove',e=>{
      if(!dragMode)return;const dx=e.clientX-lastX,dy=e.clientY-lastY,moveDt=Math.max(.008,Math.min(.08,(e.timeStamp-lastMoveTime)/1000));lastX=e.clientX;lastY=e.clientY;lastMoveTime=e.timeStamp;moved+=Math.abs(dx)+Math.abs(dy);
      if(dragMode==='orbit'){
        const yawDelta=-dx*.0052,pitchDelta=dy*.0052;this.camera.goalYaw+=yawDelta;this.camera.goalPitch=Math.max(-1.52,Math.min(1.52,this.camera.goalPitch+pitchDelta));
        this.camera.angularVelocity=[Math.max(-3.8,Math.min(3.8,yawDelta/moveDt)),Math.max(-3.8,Math.min(3.8,pitchDelta/moveDt))];return;
      }
      const cp=Math.cos(this.camera.pitch),forward=normalize([-cp*Math.cos(this.camera.yaw),-cp*Math.sin(this.camera.yaw),-Math.sin(this.camera.pitch)]);
      const right=normalize(cross(forward,Math.abs(forward[2])>.98?[0,1,0]:[0,0,1])),up=normalize(cross(right,forward)),speed=this.camera.radius*.00125;
      const delta=dragMode==='pan'?add(scale(right,-dx*speed),scale(up,dy*speed)):add(scale(right,dx*speed),scale(forward,-dy*speed));
      this.camera.goalTarget=add(this.camera.goalTarget,delta);setCameraInertia(this.camera,scale(delta,1/moveDt));
    });
    const endDrag=e=>{
      if(!dragMode)return;const mode=dragMode;dragMode=null;this.camera.pointerDown=false;if(moved<5)this.camera.linearVelocity=[0,0,0];
      if(mode==='orbit'&&moved<5){if(this.config.timeMode==='earth'){const where=this.getEarthLocation(e.clientX,e.clientY);if(where)this.onLocation?.(where);}else{const id=this.pick(e.clientX,e.clientY);if(id)this.onSelect?.(id,e.shiftKey);}}
    };
    this.canvas.addEventListener('pointerup',endDrag);this.canvas.addEventListener('pointercancel',()=>{dragMode=null;this.camera.pointerDown=false;});
    this.canvas.addEventListener('wheel',e=>{
      e.preventDefault();
      const deltaY=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.canvas.clientHeight:1);
      if(e.shiftKey){const cp=Math.cos(this.camera.pitch),forward=[-cp*Math.cos(this.camera.yaw),-cp*Math.sin(this.camera.yaw),-Math.sin(this.camera.pitch)];this.camera.goalTarget=add(this.camera.goalTarget,scale(forward,deltaY*Math.max(this.camera.goalRadius*.001,1e-8)));}
      else requestCameraZoom(this.camera,deltaY);
    },{passive:false});
    this.canvas.addEventListener('contextmenu',e=>e.preventDefault());
    this.canvas.addEventListener('dblclick',()=>{const selected=this.config.states.find(s=>s.bodyId===this.config.focusId);if(selected){const b=BODIES.find(x=>x.id===selected.bodyId);setCameraPose(this.camera,{target:[0,0,0],radius:physicalRadiusScene(b.radiusKm)*this.visualSizeScale*2.3});}});
    const navKeys=new Set(['w','a','s','d','q','e','arrowup','arrowdown','arrowleft','arrowright']);
    window.addEventListener('keydown',event=>{
      if(event.target?.matches?.('input,textarea,select')||event.ctrlKey||event.metaKey||event.altKey)return;
      const key=event.key.toLowerCase();if(navKeys.has(key)){this.keys.add(key);event.preventDefault();}
    });
    window.addEventListener('keyup',event=>this.keys.delete(event.key.toLowerCase()));window.addEventListener('blur',()=>{this.keys.clear();this.camera.pointerDown=false;});
    window.addEventListener('resize',()=>this.resize());
  }
  focusBody(bodyId,{earthMode=false,location=null,date=this.config.date}={}){
    this.config.focusId=bodyId;this.config.timeMode=earthMode?'earth':'solar';this.config.follow=earthMode||bodyId!=='sun';
    const body=BODIES.find(b=>b.id===bodyId);let target=[0,0,0],yaw=1.0,pitch=.48,radius=this.camera.goalRadius;
    if(body){
      const bodyRadius=this.displayRadius(body,[0,0,0],[0,0,0],this.visualCompression,this.visualSizeScale);
      radius=bodyRadius*(earthMode ? 0.35 : bodyId==='sun'?2.8:28);
    }
    if(earthMode&&location){
      const lat=location.latitude*DEG,lon=location.longitude*DEG;
      const fixed=[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];
      const orientation=multiply(rotationX(-EARTH_OBLIQUITY_DEG*DEG),rotationZ(gmstDeg(date)*DEG));
      const normal=transformDirection(orientation,fixed);
      const earthRadius=physicalRadiusScene(BODIES.find(item=>item.id==='earth').radiusKm)*this.visualSizeScale;
      target=scale(normal,earthRadius);yaw=Math.atan2(normal[1],normal[0]);pitch=Math.asin(Math.max(-1,Math.min(1,normal[2])));
    }
    setCameraPose(this.camera,{target,yaw,pitch,radius});
  }
  resetView(){
    setCameraPose(this.camera,{target:[0,0,0],yaw:1.05,pitch:.55,radius:260});
  }
  zoom(deltaY){requestCameraZoom(this.camera,deltaY);}
  stop(){if(this.frame)cancelAnimationFrame(this.frame);this.frame=null;}
}
