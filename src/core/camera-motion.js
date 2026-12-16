const TAU=Math.PI*2;

export function createCameraState({yaw=0,pitch=0,radius=1,target=[0,0,0]}={}){
  const point=[...target];
  return {yaw,pitch,radius,target:point,goalYaw:yaw,goalPitch:pitch,goalRadius:radius,goalTarget:[...point],angularVelocity:[0,0],linearVelocity:[0,0,0],pointerDown:false};
}

export function wrapAngleDelta(target,current){
  return ((target-current+Math.PI)%TAU+TAU)%TAU-Math.PI;
}

export function setCameraPose(camera,{yaw=camera.goalYaw,pitch=camera.goalPitch,radius=camera.goalRadius,target=camera.goalTarget}={},instant=false){
  camera.goalYaw=yaw;
  camera.goalPitch=Math.max(-1.52,Math.min(1.52,pitch));
  camera.goalRadius=Math.max(1e-7,Math.min(1e7,radius));
  camera.goalTarget=[...target];
  camera.angularVelocity=[0,0];
  camera.linearVelocity=[0,0,0];
  if(instant){camera.yaw=camera.goalYaw;camera.pitch=camera.goalPitch;camera.radius=camera.goalRadius;camera.target=[...camera.goalTarget];}
}

export function requestCameraZoom(camera,deltaY){
  camera.goalRadius=Math.max(1e-7,Math.min(1e7,camera.goalRadius*Math.exp(deltaY*.001)));
}

export function setCameraInertia(camera,velocity,maxSpeed=Math.max(camera.goalRadius*1.5,1e-8)){
  const speed=Math.hypot(...velocity),factor=speed>maxSpeed?maxSpeed/speed:1;
  camera.linearVelocity=velocity.map(value=>value*factor);
}

export function smoothCameraStep(camera,elapsedSeconds){
  const dt=Math.max(0,Math.min(.05,elapsedSeconds));
  if(!dt)return;
  if(!camera.pointerDown){
    camera.goalYaw+=camera.angularVelocity[0]*dt;
    camera.goalPitch=Math.max(-1.52,Math.min(1.52,camera.goalPitch+camera.angularVelocity[1]*dt));
    const angularFriction=Math.exp(-5.5*dt);
    camera.angularVelocity[0]*=angularFriction;
    camera.angularVelocity[1]*=angularFriction;
    camera.goalTarget=camera.goalTarget.map((value,index)=>value+camera.linearVelocity[index]*dt);
    const linearFriction=Math.exp(-3.8*dt);
    camera.linearVelocity=camera.linearVelocity.map(value=>value*linearFriction);
  }
  const alpha=1-Math.exp(-15*dt);
  camera.yaw+=wrapAngleDelta(camera.goalYaw,camera.yaw)*alpha;
  camera.pitch+=(camera.goalPitch-camera.pitch)*alpha;
  camera.radius=Math.exp(Math.log(camera.radius)+(Math.log(camera.goalRadius)-Math.log(camera.radius))*alpha);
  camera.target=camera.target.map((value,index)=>value+(camera.goalTarget[index]-value)*alpha);
}
