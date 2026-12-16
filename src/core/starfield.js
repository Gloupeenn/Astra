export function createStarFieldData(count=1800,seed=0x41535452){
  if(!Number.isInteger(count)||count<1||count>10000)throw new RangeError('El fondo visual admite entre 1 y 10000 puntos.');
  let state=seed>>>0;
  const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
  const data=new Float32Array(count*7);
  for(let i=0;i<count;i++){
    const z=random()*2-1,azimuth=random()*Math.PI*2,r=Math.sqrt(1-z*z),index=i*7;
    data[index]=r*Math.cos(azimuth);data[index+1]=r*Math.sin(azimuth);data[index+2]=z;
    data[index+3]=.7+random()*1.1;
    const color=random();
    if(color<.13){data[index+4]=.63;data[index+5]=.74;data[index+6]=1.0;}
    else if(color>.91){data[index+4]=1.0;data[index+5]=.77;data[index+6]=.58;}
    else{data[index+4]=.86;data[index+5]=.91;data[index+6]=1.0;}
  }
  return data;
}
