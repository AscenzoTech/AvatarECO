/* Ajuste temporal de tono de Santa: dos cabezales de retardo interpolado, fundido cruzado. */
class SantaPitch extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [{name:'semitones',defaultValue:0,minValue:-8,maxValue:2,automationRate:'k-rate'}];}
 constructor(){super();this.buf=new Float32Array(1<<Math.ceil(Math.log2(sampleRate*.12)));this.mask=this.buf.length-1;this.write=0;this.phase=.25;this.mix=0;this.shift=0;}
 process(inputs,outputs,params){
  const x=inputs[0]?.[0],y=outputs[0]?.[0];if(!y)return true;
  const target=Number.isFinite(params.semitones[0])?Math.max(-8,Math.min(2,params.semitones[0])):0;
  const span=sampleRate*.045,base=sampleRate*.006,alpha=1-Math.exp(-1/(sampleRate*.025)),mixTarget=Math.abs(target)>.01?1:0;
  const b=this.buf,mask=this.mask;
  const read=delay=>{const pos=this.write-delay;const i=Math.floor(pos),f=pos-i;return b[i&mask]*(1-f)+b[(i+1)&mask]*f;};
  for(let i=0;i<y.length;i++){
   const v=x?.[i]||0;b[this.write]=v;
   this.shift+=(target-this.shift)*alpha;this.mix+=(mixTarget-this.mix)*alpha;
   const ratio=Math.pow(2,this.shift/12),down=ratio<=1;
   this.phase=(this.phase+Math.abs(1-ratio)/span)%1;
   const p=this.phase,q=(p+.5)%1,w=Math.sin(Math.PI*p)**2;
   const a=read(base+span*(down?p:1-p)),z=read(base+span*(down?q:1-q));
   const wet=a*w+z*(1-w);
   y[i]=v*(1-this.mix)+wet*this.mix;
   this.write=(this.write+1)&mask;
  }
  return true;
 }
}
registerProcessor('santa-pitch',SantaPitch);
