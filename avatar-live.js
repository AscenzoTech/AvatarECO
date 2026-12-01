/* AvatarECO v2.1.2 - integración por turnos, sin credenciales en GitHub. */
(()=>{
'use strict';
const baseExecute=execute, baseStop=stopActive, baseMic=toggleMic, baseUpdateMic=updateMic, baseCloseMic=closeMic;
let live=null, generation=0, recorder=null, recordingTimer=null, sdkPromise=null, closing=Promise.resolve();
const endpointField=document.getElementById('ecoBackend'),check=document.getElementById('ecoCheck'),status=document.getElementById('ecoStatus');
let motorState='checking',motorError='',connectionTask=null;
let micReserve=null,micPreparation=null,micPermission='pending',gestureAudioContext=null,micEpoch=0;
const CORPORATE_ENDPOINT="https://script.google.com/macros/s/AKfycbwGQ6y07RPtejs0pJo_OMJMpU17ft3QETVPFOmYBJPtleevJSiiFScbyqin7s3W1UYxuQ/exec";
endpointField.value=CORPORATE_ENDPOINT;
endpointField.readOnly=true;
function statusText(text,retry=false){status.textContent=text;check.hidden=!retry;check.disabled=false;}
function micReady(){return !!micReserve&&micReserve.getAudioTracks().some(t=>t.readyState==='live');}
function releaseReserve(){micEpoch++;micPreparation=null;if(micReserve){micReserve.getTracks().forEach(t=>t.stop());micReserve=null;}}
function showPreparation(){
 if(motorState==='error'){check.textContent='Reintentar';statusText(motorError,true);return;}
 if(micPermission==='denied'){check.textContent='Habilitar micrófono';statusText('Micrófono sin permiso',true);return;}
 if(motorState==='ready'&&micReady()){statusText('Ensayo preparado');return;}
 statusText('Preparando ensayo…');
}
function prepareMic(retry=false){
 if(micReady())return Promise.resolve(micReserve);
 if(micPreparation)return micPreparation;
 if(micPermission==='denied'&&!retry)return Promise.resolve(null);
 micPermission='pending';showPreparation();
 const epoch=++micEpoch;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){micPermission='denied';showPreparation();return Promise.resolve(null);}
 let timer;const capture=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false}).then(stream=>{if(epoch!==micEpoch){stream.getTracks().forEach(t=>t.stop());return null;}return stream;});
 micPreparation=Promise.race([capture,new Promise(resolve=>{timer=setTimeout(()=>{if(epoch===micEpoch){micEpoch++;micPermission='denied';micPreparation=null;showPreparation();}resolve(null);},20000);})]).then(stream=>{
   if(!stream||epoch!==micEpoch)return null;micReserve=stream;for(const t of stream.getAudioTracks()){t.enabled=false;t.addEventListener('ended',()=>{if(micReserve===stream){releaseReserve();micPermission='denied';showPreparation();}});}
   micPermission='granted';return stream;
 }).catch(()=>{if(epoch===micEpoch)micPermission='denied';return null;}).finally(()=>{clearTimeout(timer);if(epoch===micEpoch){micPreparation=null;showPreparation();}});
 return micPreparation;
}
function preparedAudio(){if(!micReady())throw Error('El micrófono no está preparado. Usa Habilitar micrófono en la barra superior.');const stream=micReserve.clone();for(const t of stream.getAudioTracks())t.enabled=true;return stream;}
// Mismo desbloqueo de audio por gesto que utiliza Instructor Virtual ECO.
function prepareAudioFromGesture(){try{const AudioAPI=window.AudioContext||window.webkitAudioContext;if(AudioAPI){if(!gestureAudioContext||gestureAudioContext.state==='closed')gestureAudioContext=new AudioAPI();const ctx=gestureAudioContext;if(ctx.state!=='running'){ctx.resume()?.catch(()=>{});const source=ctx.createBufferSource();source.buffer=ctx.createBuffer(1,128,ctx.sampleRate);source.connect(ctx.destination);source.onended=()=>source.disconnect();source.start();}}}catch{}}
document.addEventListener('pointerdown',prepareAudioFromGesture,{capture:true,passive:true});
async function request(action,data={},ms=60000){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),ms);try{const r=await fetch(CORPORATE_ENDPOINT,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action,...data}),redirect:'follow',credentials:'omit',cache:'no-store',signal:ctrl.signal});if(!r.ok)throw Error('Apps Script respondió HTTP '+r.status+'.');let d;try{d=await r.json();}catch{throw Error('Apps Script no devolvió JSON. Revisa la versión y el acceso del despliegue.');}if(!d.ok)throw Error(d.error||'Solicitud rechazada');return d;}catch(e){if(e.name==='AbortError')throw Error('El motor tardó demasiado en responder.');if(e instanceof TypeError)throw Error('No se pudo conectar al motor. Revisa la red y la implementación.');throw e;}finally{clearTimeout(timer);}}
async function connectMotor(){if(connectionTask)return connectionTask;motorState='checking';showPreparation();connectionTask=(async()=>{try{const d=await request('check',{},25000);if(!d.configured)throw Error('Faltan las claves API en Apps Script.');if(d.version!=='2.1')throw Error('Actualiza el motor Apps Script a v2.1.');motorState='ready';motorError='';return true;}catch(e){motorState='error';motorError=e.message;return false;}finally{connectionTask=null;showPreparation();}})();return connectionTask;}
check.onclick=()=>{prepareAudioFromGesture();if(!micReady())prepareMic(true);if(motorState!=='ready')connectMotor();};
window.addEventListener('pagehide',releaseReserve);
function alive(s){return live===s&&s.generation===generation&&activeId===s.block.id;}
function sayStatus(s,t,error=false){if(!alive(s))return;mode=t;updateButtons();message(t,error);}
function remember(s,role,content){s.history.push({role,content});s.block.notes=(s.originalNotes?s.originalNotes+'\n':'')+s.history.map(h=>(h.role==='assistant'?'Conductora: ':'Participante: ')+h.content).join('\n');if(activeId===s.block.id&&current().id===s.block.id)$('notes').value=s.block.notes;refreshContext();}
function loadSDK(){if(!sdkPromise)sdkPromise=import('https://esm.sh/@heygen/liveavatar-web-sdk@0.0.20?bundle').catch(e=>{sdkPromise=null;throw e;});return sdkPromise;}
function detach(s){if(!s)return;clearTimeout(s.timer);clearTimeout(s.speechTimer);s.ready=false;stopObserving(s);hideAudioRetry();if(s.video){s.video.pause();s.video.autoplay=false;s.video.srcObject=null;s.video.hidden=true;}if(s.session){const session=s.session;closing=closing.catch(()=>{}).then(async()=>{try{await bounded(Promise.resolve().then(()=>session.stop()),5000,'Cierre no confirmado');}catch{}});}}
function cancelRecording(){clearTimeout(recordingTimer);if(recorder){const r=recorder;recorder=null;r.cancelled=true;try{if(r.media.state!=='inactive')r.media.stop();}catch{}}}
closeMic=function(){cancelRecording();baseCloseMic();};
function dispose(){generation++;const s=live;live=null;cancelRecording();if(s)detach(s);}
stopActive=function(preserveImage=false){if(preserveImage&&live)freezeTransition();dispose();return baseStop(preserveImage);};
function fail(s,msg){if(!alive(s))return;freezeTransition();dispose();baseCloseMic();mode='Avatar no disponible';showStandby('Avatar no disponible');updateButtons();message(msg+' Selecciona el diálogo para reintentar o continúa el programa.',true);}
// Adaptación de la recepción audiovisual probada en Instructor Virtual ECO.
// Safari puede detener un video MediaStream que está display:none.
function bounded(p,ms,error){let timer;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(error)),ms);})]).finally(()=>clearTimeout(timer));}
function hideAudioRetry(){const button=$('ecoAudioRetry');if(button)button.hidden=true;}
function showAudioRetry(s){const button=$('ecoAudioRetry');if(button&&alive(s))button.hidden=false;}
function stopObserving(s){if(s.frameHandle!=null&&s.video.cancelVideoFrameCallback){try{s.video.cancelVideoFrameCallback(s.frameHandle);}catch{}}s.frameHandle=null;}
function observeFrames(s){s.frameAt=0;s.lastTime=Number(s.video.currentTime)||0;stopObserving(s);if(typeof s.video.requestVideoFrameCallback!=='function')return;const tick=()=>{if(!alive(s))return;s.frameAt=Date.now();s.frameHandle=s.video.requestVideoFrameCallback(tick);};s.frameHandle=s.video.requestVideoFrameCallback(tick);}
function validFrame(s){const v=s.video;if(!s.attached||!v.srcObject||v.readyState<2||!v.videoWidth||!v.videoHeight||v.paused)return false;const t=Number(v.currentTime)||0;if(t>s.lastTime+.005)s.frameAt=Date.now();s.lastTime=t;return s.frameAt>0;}
async function playLive(s){if(!alive(s)||!s.attached||s.playingAttempt)return;s.playingAttempt=true;try{const v=s.video;v.muted=false;try{await bounded(v.play(),4000,'Reproducción sin confirmación');s.playBlocked=false;}catch{if(!alive(s))return;v.muted=true;try{await bounded(v.play(),4000,'Reproducción sin confirmación');s.playBlocked=false;}catch{s.playBlocked=true;}}if(alive(s)&&(v.muted||s.playBlocked)){showAudioRetry(s);message('Safari requiere activar el audio. Pulsa Activar sonido.');}}finally{s.playingAttempt=false;}}
async function waitVideo(s){const start=Date.now();while(alive(s)&&Date.now()-start<25000){if(s.attachError)throw Error(s.attachError);if(validFrame(s))return true;await new Promise(r=>setTimeout(r,120));}if(!alive(s))return false;throw Error(!s.attached?'LiveAvatar no entregó la transmisión.':s.playBlocked?'Safari bloqueó la reproducción.':'Transmisión conectada, pero no llegaron fotogramas.');}
function reveal(s){if(!alive(s))return;s.video.hidden=false;if(s.video===$('preview'))$('previewStandby').hidden=true;else if(projectionStandby){projectionStandby.hidden=true;startMirror();}if(transitionFrame){drawMirror();fadeTransition(transitionEpoch);}}
async function beginOpening(s){if(!alive(s)||!s.ready||s.openingSent||s.video.muted||s.video.paused)return;s.openingSent=true;hideAudioRetry();sayStatus(s,'Avatar conectado');await speak(s,s.block.opening||'Muchas gracias por tu participación. ¿Qué idea te gustaría que nos lleváramos de este momento?');}
$('ecoAudioRetry').onclick=async()=>{const s=live;if(!s||!alive(s))return;prepareAudioFromGesture();try{s.video.muted=false;await bounded(s.video.play(),4000,'Reproducción sin confirmación');if(!alive(s))return;s.playBlocked=false;hideAudioRetry();if(s.ready)await beginOpening(s);}catch{if(alive(s))message('No se pudo activar el audio en Safari. Intenta de nuevo.',true);}};
async function speak(s,text){if(!alive(s)||!s.ready)return;s.speaking=true;s.pendingText=text;s.speechStarted=false;s.eventId=null;sayStatus(s,'Conductora hablando…');clearTimeout(s.speechTimer);s.speechTimer=setTimeout(()=>fail(s,'LiveAvatar no confirmó la lectura.'),65000);try{const id=await Promise.resolve(s.session.repeat(text));if(alive(s))s.eventId=id||null;}catch(e){fail(s,'No se pudo reproducir la respuesta del avatar.');}}
async function startLive(b){
 if(live&&alive(live)){if(live.ready){const s=live;prepareAudioFromGesture();await playLive(s);if(alive(s)&&!s.video.muted&&!s.video.paused)await beginOpening(s);}return;}
 // Conservar último fotograma; producción manda sobre cualquier resultado atrasado.
 if(activeId!==b.id){baseStop(true);activeId=b.id;}
 const s={generation:++generation,block:b,history:[],originalNotes:b.notes||'',context:buildPrompt(selected),ready:false,speaking:false,busy:true,attached:false,video:getVideo()};
 live=s;mode='Conectando avatar…';renderProgram();updateButtons();refreshContext();message('Preparando sesión de avatar; micrófono cerrado.');
 try{
  prepareAudioFromGesture();
  if(motorState!=='ready'&&!(await connectMotor()))throw Error(motorError||'Motor no disponible.');
  if(!alive(s))return;
  if(!micReady()&&!(await prepareMic(true)))throw Error('Autoriza el micrófono para dialogar.');
  if(!alive(s))return;
  message('Preparando sesión del avatar…');
  await closing;if(!alive(s))return;
  const sdk=await loadSDK();if(!alive(s))return;
  const d=await request('start',{},90000);if(!alive(s))return;
  const {LiveAvatarSession,SessionEvent,AgentEventsEnum}=sdk;
  if(!LiveAvatarSession||!SessionEvent?.SESSION_STREAM_READY)throw Error('SDK incompatible.');
  const session=s.session=new LiveAvatarSession(d.sessionToken,{autoKeepAlive:false,voiceChat:{defaultMuted:true}});
  const started=AgentEventsEnum?.AVATAR_SPEAK_STARTED||'avatar.speak_started',ended=AgentEventsEnum?.AVATAR_SPEAK_ENDED||'avatar.speak_ended';
  session.on(started,e=>{if(!alive(s)||!s.speaking)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;s.speechStarted=true;const box=document.getElementById('ecoSpokenBox'),output=document.getElementById('ecoSpoken');if(box&&output){box.dataset.block=s.block.id;output.textContent=s.pendingText||'';box.hidden=!s.pendingText;}});
  session.on(ended,e=>{if(!alive(s)||!s.speaking||!s.speechStarted)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;clearTimeout(s.speechTimer);remember(s,'assistant',s.pendingText);s.pendingText='';s.speaking=false;sayStatus(s,'Esperando intervención · abre el micrófono');});
  session.on(SessionEvent.SESSION_DISCONNECTED,()=>{if(alive(s))fail(s,'La sesión del avatar terminó.');});
  session.on(SessionEvent.SESSION_STREAM_READY,async()=>{if(!alive(s)||s.attached||s.attaching)return;s.attaching=true;try{const v=s.video;v.pause();v.removeAttribute('src');v.srcObject=null;v.autoplay=true;v.playsInline=true;v.hidden=false;v.muted=false;v.defaultMuted=false;await session.attach(v);if(!alive(s))return;s.attached=true;observeFrames(s);sayStatus(s,'Transmisión recibida · esperando imagen');void playLive(s);}catch(e){if(alive(s))s.attachError='No se pudo asociar el reproductor: '+(e.message||'error de LiveAvatar');}finally{s.attaching=false;}});
  let t;try{await Promise.race([session.start(),new Promise((_,rej)=>{t=setTimeout(()=>rej(Error('Tiempo de conexión agotado')),30000);})]);}finally{clearTimeout(t);}
  if(!alive(s)){try{await session.stop();}catch{}return;}
  if(!(await waitVideo(s))||!alive(s))return;s.ready=true;s.busy=false;reveal(s);
  if(s.video.muted||s.video.paused){showAudioRetry(s);sayStatus(s,'Imagen lista · activa el sonido');}else await beginOpening(s);
 }catch(e){if(alive(s))fail(s,e.message||'Error de conexión');}
}
execute=async function(){if(current().type!=='live')return baseExecute();return startLive(current());};
function asBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});}
async function sendTurn(s,data){if(!alive(s)||!s.ready)return;s.busy=true;sayStatus(s,'Procesando intervención…');try{const d=await request('turn',{context:s.context,history:s.history,...data},60000);if(!alive(s))return;if(!d.transcript||!d.answer){sayStatus(s,'No se detectó voz. Abre el micrófono nuevamente.');return;}remember(s,'user',d.transcript);await speak(s,d.answer);}catch(e){if(alive(s))sayStatus(s,'No se pudo procesar la intervención: '+e.message,true);}finally{if(alive(s)){s.busy=false;updateButtons();}}}
function finishRecording(){const r=recorder;if(!r)return;clearTimeout(recordingTimer);recorder=null;try{if(r.media.state!=='inactive')r.media.stop();}catch{}baseCloseMic();if(alive(r.s)){r.s.busy=true;sayStatus(r.s,'Procesando intervención…');}}
async function recordVoice(s){if(!alive(s)||!s.ready||s.speaking||s.busy)return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){sayStatus(s,'El navegador no admite grabación de audio.',true);return;}s.busy=true;updateButtons();let stream;try{stream=preparedAudio();if(!alive(s)){stream.getTracks().forEach(t=>t.stop());return;}const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));const media=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);const r={s,media,chunks:[],cancelled:false};recorder=r;micStream=stream;media.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data);};media.onstop=async()=>{if(r.cancelled||!alive(s))return;try{const blob=new Blob(r.chunks,{type:media.mimeType||mime||'audio/webm'});if(blob.size<100){s.busy=false;sayStatus(s,'No se detectó audio.');return;}await sendTurn(s,{audio:await asBase64(blob),mime:blob.type});}catch(e){if(alive(s)){s.busy=false;sayStatus(s,'Error al preparar audio.',true);}}};media.onerror=()=>{if(alive(s)){closeMic();s.busy=false;sayStatus(s,'Error de grabación.',true);}};media.start();s.busy=false;recordingTimer=setTimeout(finishRecording,30000);sayStatus(s,'Escuchando · cierra el micrófono para responder');}catch(e){stream?.getTracks().forEach(t=>t.stop());if(alive(s)){s.busy=false;closeMic();sayStatus(s,e.message||'No se pudo abrir el micrófono.',true);}}}
toggleMic=async function(){if(!live||!alive(live))return;if(recorder)return finishRecording();return recordVoice(live);};
updateMic=function(){baseUpdateMic();if(current().type!=='live'||!live||!alive(live)){$('micToggle').disabled=true;return;}if(live&&alive(live)){const s=live;$('micToggle').disabled=!s.ready||!s.openingSent||s.speaking||s.busy&&!recorder;$('micToggle').textContent=recorder?'Cerrar micrófono':'Abrir micrófono';$('micState').textContent=recorder?'Escuchando':s.speaking?'Conductora hablando':s.busy?'Procesando…':'Micrófono cerrado';}};
$('micToggle').onclick=toggleMic;
window.addEventListener('beforeunload',dispose);
updateButtons();
// Solicitar solo el micrófono al cargar. No grabar ni iniciar LiveAvatar.
showPreparation();prepareMic().catch(()=>{});connectMotor().catch(()=>{});
window.addEventListener('beforeunload',()=>{releaseReserve();try{gestureAudioContext?.close()?.catch(()=>{});}catch{}});
})();
