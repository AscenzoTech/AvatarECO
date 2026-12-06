/* Navidad ECO — una llamada personal. Los datos viven exclusivamente durante la prueba. */
(function(){
'use strict';
const get=id=>document.getElementById(id),dialog=get('santaDialog');if(!dialog)return;
const form=get('santaForm'),video=get('santaVideo'),call=get('santaCall'),overlay=get('santaConnect'),stage=get('santaStage'),status=get('santaCallStatus'),timer=get('santaTimer'),result=get('santaResult'),micButton=get('santaMic');
const fields={nombre:'santaNombre',edad:'santaEdad',papa:'santaPapa',mama:'santaMama',colaborador:'santaColaborador',familia:'santaFamilia',informacion:'santaInfo'};
let current=null,closing=null;
const reset=()=>{form.reset();for(const id of Object.values(fields))get(id).value='';get('santaDemo').checked=false;};
function setMic(s,muted){s.muted=muted;s.bridge?.mute(muted);micButton.setAttribute('aria-pressed',String(muted));get('santaMicText').textContent=muted?'Activar micrófono':'Silenciar micrófono';}
function stopTracks(s){for(const t of s.mic?.getTracks()||[])try{t.stop();}catch{}s.mic=null;}
function finish(message='Llamada finalizada. Puedes iniciar otra.') {
 if(closing)return closing;
 const s=current;if(!s){reset();return Promise.resolve();}
 current=null;s.cancelled=true;clearInterval(s.tick);clearTimeout(s.greetingTimer);clearTimeout(s.setupTimer);video.muted=true;window.ecoSantaAudio?.detach(s.bridge);stopTracks(s);micButton.disabled=true;get('santaHang').disabled=true;status.textContent='Colgando…';
 closing=(async()=>{let warning='';try{await s.bridge?.stop();}catch{warning=' No se pudo confirmar el cierre remoto; revisa la conexión.';}finally{
  try{await s.ctx?.close();}catch{}video.pause();video.srcObject=null;video.hidden=true;overlay.hidden=false;call.hidden=true;form.hidden=false;reset();result.textContent=message+warning;get('santaHang').disabled=false;get('santaBack').disabled=false;get('santaDial').disabled=false;timer.textContent='—:—';closing=null;
 }})();return closing;
}
function valid(s){return current===s&&!s.cancelled;}
function clock(s){if(!valid(s)||!s.deadline)return;const left=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));timer.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' restantes';if(!left)void finish('Tiempo concluido. ¡Feliz Navidad!');}
function event(s,type,data){if(!valid(s))return;
 if(type==='stage'){const labels={'token-request':'Estableciendo conexión especial…','token-ok':'Localizando el taller de Santa Claus…','start-ok':'Conectando con el Polo Norte…','control-connected':'Conectando con el Polo Norte…','media-ready':'Conectando con el Polo Norte…'};if(labels[data.stage])stage.textContent=labels[data.stage];}
 if(type==='voiceReady')status.textContent='Conexión establecida. Esperando a Santa…';
 if(type==='connected'){s.deadline=Date.now()+(Number(data.remainingMs)||s.seconds*1000);s.tick=setInterval(()=>clock(s),250);clock(s);}
 if(type==='speakStart'){s.greeted=true;clearTimeout(s.greetingTimer);status.textContent=s.ending?'Santa se está despidiendo…':'Santa está hablando';}
 if(type==='speakEnd'&&!data?.interrupted){status.textContent=s.ending?'Finalizando llamada…':s.muted?'Micrófono silenciado':'Santa te escucha';}
 if(type==='santaEnding'){s.ending=true;status.textContent='Santa se está preparando para despedirse…';if(data?.fallback&&!s.bridge.requestSantaFarewell())status.textContent='La llamada está por terminar…';}
 if(type==='santaExpired')void finish('Tiempo concluido. ¡Feliz Navidad!');
 if(type==='voiceError')void finish('La llamada se interrumpió. '+(data?.reason||'Vuelve a intentarlo.'));
}
async function dial(ev){
 ev.preventDefault();if(current||closing||!form.reportValidity())return;
 const demoData={};for(const [key,id] of Object.entries(fields))demoData[key]=get(id).value.trim();if(!demoData.nombre){get('santaNombre').focus();return;}
 const minutes=Number(get('santaDuration').value),selectedVoice=get('santaVoice')?.value||'';
 const s=current={cancelled:false,seconds:minutes*60,muted:true,greeted:false,ending:false};
 form.hidden=true;call.hidden=false;overlay.hidden=false;video.hidden=true;video.muted=true;get('santaDial').disabled=true;get('santaBack').disabled=true;micButton.disabled=true;micButton.setAttribute('aria-pressed','true');get('santaMicText').textContent='Micrófono cerrado';stage.textContent='Estableciendo conexión especial…';status.textContent='Habilitando micrófono…';timer.textContent='—:—';result.textContent='';
 s.setupTimer=setTimeout(()=>{if(valid(s))void finish('No se pudo establecer la llamada. Intenta nuevamente.');},100000);
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio||!navigator.mediaDevices?.getUserMedia)throw Error('Este navegador no permite videollamadas con micrófono.');
  s.ctx=new Audio();await s.ctx.resume();if(!valid(s))return;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false});
  if(!valid(s)){stream.getTracks().forEach(t=>t.stop());return;}
  s.mic=stream;for(const t of stream.getAudioTracks())t.enabled=false;
  const bridge=s.bridge=new window.EcoLiveBridge({base:window.ecoLiveBase(),context:'',mic:stream,audioContext:s.ctx,onEvent:(type,data)=>event(s,type,data),onError:err=>{if(valid(s))void finish('No se pudo mantener la llamada. '+err.message);}});
  status.textContent='Conectando con Santa…';await bridge.prepare({mode:'santa',durationMinutes:minutes,demo:true,santaVoice:selectedVoice});if(!valid(s))return;
  await bridge.attach(video);if(!valid(s))return;await window.ecoSantaAudio?.attach(bridge,selectedVoice);if(!valid(s))return;video.hidden=false;video.muted=false;await video.play();if(!valid(s))return;
  stage.textContent='¡Conexión establecida!';status.textContent='Iniciando conversación…';await new Promise(r=>setTimeout(r,400));if(!valid(s))return;overlay.hidden=true;
  await bridge.begin('', '', false,{demoData});if(!valid(s))return;
  clearTimeout(s.setupTimer);overlay.hidden=true;setMic(s,false);micButton.disabled=false;
  if(!s.greeted){status.textContent='Esperando el saludo de Santa…';s.greetingTimer=setTimeout(()=>{if(valid(s)&&!s.greeted)status.textContent='Santa aún no ha saludado. Puedes hablarle o colgar.';},12000);}
  else status.textContent='Conectado con Santa';
  // El formulario no vuelve a utilizar estos datos.
  reset();for(const key of Object.keys(demoData))delete demoData[key];
 }catch(err){if(valid(s))await finish('No se pudo conectar: '+(err?.message||'error de llamada'));}
}
if(get('tabSanta'))get('tabSanta').onclick=()=>{if(!window.ecoCanOpenSanta?.()){window.alert('Finaliza primero la sesión de Eventos GOCSA.');return;}reset();result.textContent='';dialog.showModal();};
get('santaBack').onclick=()=>{if(!current&&!closing){reset();dialog.close?.();}};
dialog.addEventListener('cancel',e=>{e.preventDefault();if(current||closing){void finish();}else{reset();dialog.close?.();}});
get('santaExample').onclick=()=>{get('santaNombre').value='Sofía';get('santaEdad').value='7';get('santaPapa').value='Carlos';get('santaMama').value='Ana';get('santaColaborador').value='Su papá, Carlos';get('santaFamilia').value='Mateo, su hermano';get('santaInfo').value='Le gustan los dinosaurios y tiene una perrita llamada Nube.';};
form.addEventListener('submit',dial);
micButton.onclick=()=>{const s=current;if(s&&!micButton.disabled)setMic(s,!s.muted);};
get('santaHang').onclick=()=>void finish();
window.addEventListener('pagehide',()=>{if(current){current.bridge?.silenceOutput();stopTracks(current);void finish();}});
})();
