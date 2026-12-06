/* Navidad ECO: panel de escucha local, sin micrófono ni cambios en el transporte. */
(function(){
'use strict';
const by=id=>document.getElementById(id);
const panel=by('santaAudioLab');if(!panel)return;
const specs={pitch:{id:'santaPitch',min:-8,max:2,step:.5,initial:-3,unit:' st'},bass:{id:'santaBass',min:-8,max:10,step:1,initial:3,unit:' dB'},mid:{id:'santaMid',min:-8,max:8,step:1,initial:-1,unit:' dB'},treble:{id:'santaTreble',min:-10,max:8,step:1,initial:-2,unit:' dB'},volume:{id:'santaVolume',min:50,max:180,step:5,initial:125,unit:'%'}};
const preset=()=>Object.fromEntries(Object.entries(specs).map(([k,v])=>[k,v.initial]));
let settings=preset(),bypass=false,graph=null,selectedVoice='';
const set=(param,value,ctx)=>{if(!param)return;if(typeof param.setTargetAtTime==='function'){param.cancelScheduledValues?.(ctx.currentTime);param.setTargetAtTime(value,ctx.currentTime,.025);}else param.value=value;};
function apply(){
 const g=graph;if(!g||g.bridge.closed)return;const v=bypass?{pitch:0,bass:0,mid:0,treble:0,volume:180}:settings;
 set(g.pitch?.parameters?.get('semitones'),v.pitch,g.ctx);set(g.low.gain,v.bass,g.ctx);set(g.mid.gain,v.mid,g.ctx);set(g.high.gain,v.treble,g.ctx);set(g.gain.gain,v.volume/100,g.ctx);
}
function format(k){const v=settings[k];return (k!=='volume'&&v>0?'+':'')+v+specs[k].unit;}
function render(){
 for(const [k,v] of Object.entries(specs)){const input=by(v.id),out=by(v.id+'Value');input.value=String(settings[k]);out.textContent=format(k);input.disabled=!graph||(k==='pitch'&&!graph.pitch);}
 by('santaAudioOriginal').setAttribute('aria-pressed',String(bypass));by('santaAudioOriginal').textContent=bypass?'Escuchar ajuste':'Escuchar original';
 by('santaAudioVoice').textContent=selectedVoice?'Voz base: '+selectedVoice:'';
 by('santaAudioSummary').textContent=(bypass?'Original · ':'Ajustado · ')+Object.keys(specs).map(k=>({pitch:'Tono',bass:'Graves',mid:'Medios',treble:'Agudos',volume:'Volumen'}[k])+': '+format(k)).join(' · ');
 by('santaAudioState').textContent=graph?(graph.pitch?'Ajustes en vivo · solo salida de Santa':'Ecualizador disponible · tono no compatible en este navegador'):'Esperando conexión de audio…';
}
for(const [k,v] of Object.entries(specs)){by(v.id).addEventListener('input',e=>{const n=Number(e.target.value);if(!Number.isFinite(n))return;settings[k]=Math.max(v.min,Math.min(v.max,n));bypass=false;apply();render();});}
by('santaAudioOriginal').onclick=()=>{bypass=!bypass;apply();render();};
by('santaAudioReset').onclick=()=>{settings={pitch:0,bass:0,mid:0,treble:0,volume:180};bypass=false;apply();render();};
by('santaAudioPreset').onclick=()=>{settings=preset();bypass=false;apply();render();};
async function attach(bridge,voice){
 graph=null;selectedVoice=String(voice||'Automática');bypass=false;render();
 // Reuse the one audible stream created by EcoLiveBridge. Never connect to ctx.destination.
 if(bridge.mode!=='santa'||bridge.closed||!bridge.ctx)return;
 const ctx=bridge.ctx,[source,gain]=bridge.gainNodes||[];
 if(!source||!gain){by('santaAudioState').textContent='No se pudo habilitar el ecualizador; audio original.';return;}
 let node=null;
 try{if(ctx.audioWorklet&&typeof AudioWorkletNode==='function'){await ctx.audioWorklet.addModule(new URL('navidad-pitch-worklet.js?v=3.1.4',document.baseURI));if(!bridge.closed)node=new AudioWorkletNode(ctx,'santa-pitch',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});}}catch{}
 if(bridge.closed){try{node?.disconnect();}catch{}return;}
 let low,mid,high;
 try{
  low=ctx.createBiquadFilter();low.type='lowshelf';low.frequency.value=180;
  mid=ctx.createBiquadFilter();mid.type='peaking';mid.frequency.value=1200;mid.Q.value=.85;
  high=ctx.createBiquadFilter();high.type='highshelf';high.frequency.value=3500;
  // Only replace the source->gain edge. The existing compressor and output stream remain.
  source.disconnect(gain);
  if(node){source.connect(node);node.connect(low);}else source.connect(low);
  low.connect(mid);mid.connect(high);high.connect(gain);
  bridge.gainNodes.push(...[node,low,mid,high].filter(Boolean));
  graph={bridge,ctx,pitch:node,low,mid,high,gain};apply();render();
 }catch{
  try{source.disconnect();source.connect(gain);}catch{}
  for(const x of [node,low,mid,high])try{x?.disconnect();}catch{}
  graph=null;render();by('santaAudioState').textContent='No se pudo habilitar el ecualizador; audio original.';
 }
}
function detach(bridge){if(graph?.bridge===bridge){graph=null;render();}}
window.ecoSantaAudio={attach,detach};
render();
})();
