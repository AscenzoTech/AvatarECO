/* PCM signed 16-bit LE, 24 kHz mono; no audible output. */
class EcoPCM extends AudioWorkletProcessor{
 constructor(){super();this.pos=0;this.sum=0;this.count=0;this.frame=new Int16Array(1920);this.i=0;this.energy=0;}
 process(inputs){const channels=inputs[0];if(!channels?.length||!channels[0]?.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let x=0;for(const ch of channels)x+=ch[i]||0;x/=channels.length;
   this.sum+=x;this.count++;this.pos+=24000;
   if(this.pos>=sampleRate){
    this.pos-=sampleRate;const y=Math.max(-1,Math.min(1,this.sum/this.count));this.sum=0;this.count=0;
    this.frame[this.i++]=Math.round(y*(y<0?32768:32767));this.energy+=y*y;
    if(this.i===this.frame.length){
     const pcm=this.frame.buffer,level=Math.sqrt(this.energy/this.i);this.port.postMessage({pcm,level},[pcm]);this.frame=new Int16Array(1920);this.i=0;this.energy=0;
    }
   }
  }
  return true;
 }
}
registerProcessor('eco-pcm',EcoPCM);
