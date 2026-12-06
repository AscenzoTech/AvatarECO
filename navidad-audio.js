/* Navidad ECO: perfil de voz aprobado; procesamiento local exclusivo de Santa. */
(function(){
'use strict';
const PROFILE=Object.freeze({pitch:-3,bass:7,mid:-1,treble:-8,depth:10,volume:125});
const applied=new WeakSet();
const set=(param,value,ctx)=>{if(!param)return;if(typeof param.setTargetAtTime==='function'){param.cancelScheduledValues?.(ctx.currentTime);param.setTargetAtTime(value,ctx.currentTime,.025);}else param.value=value;};
async function attach(bridge){
 if(!bridge||bridge.mode!=='santa'||bridge.closed||!bridge.ctx||applied.has(bridge))return;
 const ctx=bridge.ctx,[source,gain]=bridge.gainNodes||[];
 if(!source||!gain)return;
 let node=null;
 try{if(ctx.audioWorklet&&typeof AudioWorkletNode==='function'){await ctx.audioWorklet.addModule(new URL('navidad-pitch-worklet.js?v=3.1.4',document.baseURI));if(!bridge.closed)node=new AudioWorkletNode(ctx,'santa-pitch',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});}}catch{}
 if(bridge.closed){try{node?.disconnect();}catch{}return;}
 let low,mid,high;const extra=[];
 try{
  low=ctx.createBiquadFilter();low.type='lowshelf';low.frequency.value=180;
  mid=ctx.createBiquadFilter();mid.type='peaking';mid.frequency.value=1200;mid.Q.value=.85;
  high=ctx.createBiquadFilter();high.type='highshelf';high.frequency.value=3500;
  // Sustituye exclusivamente la conexión fuente -> ganancia. Una sola salida audible.
  source.disconnect(gain);
  if(node){source.connect(node);node.connect(low);}else source.connect(low);
  low.connect(mid);mid.connect(high);high.connect(gain);
  // Reverberación corta y oscura, sin realimentación.
  let depth=null;
  try{
   depth=ctx.createGain();depth.gain.value=0;extra.push(depth);
   const dark=ctx.createBiquadFilter();dark.type='lowpass';dark.frequency.value=2100;extra.push(dark);
   for(const [seconds,level] of [[.023,.60],[.041,.40],[.067,.24],[.093,.13]]){
    const delay=ctx.createDelay(.12),tap=ctx.createGain();delay.delayTime.value=seconds;tap.gain.value=level;extra.push(delay,tap);high.connect(delay);delay.connect(tap);tap.connect(dark);
   }
   dark.connect(depth);depth.connect(gain);
  }catch{for(const x of extra){try{high.disconnect(x);}catch{}try{x.disconnect();}catch{}}extra.length=0;depth=null;}
  set(node?.parameters?.get('semitones'),PROFILE.pitch,ctx);set(low.gain,PROFILE.bass,ctx);set(mid.gain,PROFILE.mid,ctx);set(high.gain,PROFILE.treble,ctx);set(gain.gain,PROFILE.volume/100,ctx);set(depth?.gain,PROFILE.depth/100,ctx);
  bridge.gainNodes.push(...[node,low,mid,high,...extra].filter(Boolean));
  applied.add(bridge);
 }catch{
  try{source.disconnect();source.connect(gain);set(gain.gain,1.8,ctx);}catch{}
  for(const x of [node,low,mid,high,...extra])try{x?.disconnect();}catch{}
 }
}
window.ecoSantaAudio={attach,detach:()=>{}};
})();
