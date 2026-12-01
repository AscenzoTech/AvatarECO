/* AvatarECO v2.2 - integración por turnos, sin credenciales en GitHub. */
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
function preparedAudio(){if(!micReady())throw Error('El micrófono no está preparado. Usa Habilitar micrófono en la barra superior.');return micReserve;}
// Mismo desbloqueo de audio por gesto que utiliza Instructor Virtual ECO.
function prepareAudioFromGesture(){try{const AudioAPI=window.AudioContext||window.webkitAudioContext;if(AudioAPI){if(!gestureAudioContext||gestureAudioContext.state==='closed')gestureAudioContext=new AudioAPI();const ctx=gestureAudioContext;if(ctx.state!=='running'){ctx.resume()?.catch(()=>{});const source=ctx.createBufferSource();source.buffer=ctx.createBuffer(1,128,ctx.sampleRate);source.connect(ctx.destination);source.onended=()=>source.disconnect();source.start();}}}catch{}}
document.addEventListener('pointerdown',prepareAudioFromGesture,{capture:true,passive:true});
async function request(action,data={},ms=60000){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),ms);try{const r=await fetch(CORPORATE_ENDPOINT,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action,...data}),redirect:'follow',credentials:'omit',cache:'no-store',signal:ctrl.signal});if(!r.ok)throw Error('Apps Script respondió HTTP '+r.status+'.');let d;try{d=await r.json();}catch{throw Error('Apps Script no devolvió JSON. Revisa la versión y el acceso del despliegue.');}if(!d.ok)throw Error(d.error||'Solicitud rechazada');return d;}catch(e){if(e.name==='AbortError')throw Error('El motor tardó demasiado en responder.');if(e instanceof TypeError)throw Error('No se pudo conectar al motor. Revisa la red y la implementación.');throw e;}finally{clearTimeout(timer);}}
async function connectMotor(){if(connectionTask)return connectionTask;motorState='checking';showPreparation();connectionTask=(async()=>{try{const d=await request('check',{},25000);if(!d.configured)throw Error('Faltan las claves API en Apps Script.');if(d.version!=='2.1')throw Error('Actualiza el motor Apps Script a v2.1.');motorState='ready';motorError='';return true;}catch(e){motorState='error';motorError=e.message;return false;}finally{connectionTask=null;showPreparation();}})();return connectionTask;}
check.onclick=()=>{prepareAudioFromGesture();if(!micReady())prepareMic(true);if(motorState!=='ready')connectMotor();};
window.addEventListener('pagehide',releaseReserve);
function alive(s){return live===s&&s.generation===generation&&activeId===s.block.id;}
function sayStatus(s,t,error=false){if(!alive(s))return;mode=t;updateButtons();message(t,error);}
function remember(s,role,content){s.history.push({role,content});renderConversation(s);s.block.notes=(s.originalNotes?s.originalNotes+'\n':'')+s.history.map(h=>(h.role==='assistant'?'Conductora: ':'Participante: ')+h.content).join('\n');if(activeId===s.block.id&&current().id===s.block.id)$('notes').value=s.block.notes;refreshContext();}
function loadSDK(){if(!sdkPromise)sdkPromise=import('https://esm.sh/@heygen/liveavatar-web-sdk@0.0.20?bundle').catch(e=>{sdkPromise=null;throw e;});return sdkPromise;}
function detach(s){if(!s)return;clearTimeout(s.timer);clearTimeout(s.speechTimer);s.ready=false;stopObserving(s);hideAudioRetry();if(s.video){s.video.pause();s.video.autoplay=false;s.video.srcObject=null;s.video.hidden=true;}if(s.session){const session=s.session;closing=closing.catch(()=>{}).then(async()=>{try{await bounded(Promise.resolve().then(()=>session.stop()),5000,'Cierre no confirmado');}catch{}});}}
function cancelRecording(){clearTimeout(recordingTimer);if(recorder){const r=recorder;recorder=null;r.cancelled=true;releaseRecording(r);try{if(r.media.state!=='inactive')r.media.stop();}catch{}}}
closeMic=function(){cancelRecording();baseCloseMic();};
function dispose(){generation++;const s=live;live=null;cancelRecording();if(s)detach(s);}
stopActive=function(preserveImage=false){if(preserveImage&&live)freezeTransition();dispose();return baseStop(preserveImage);};
function fail(s,msg){if(!alive(s))return;freezeTransition();dispose();baseCloseMic();mode='Avatar no disponible';clearTransition();showStandby('Avatar no disponible');updateButtons();message(msg+' Selecciona el diálogo para reintentar o continúa el programa.',true);}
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
async function speak(s,text){if(!alive(s)||!s.ready)return;s.speaking=true;s.pendingText=text;s.speechStarted=false;s.eventId=null;sayStatus(s,'Conductora hablando…');clearTimeout(s.speechTimer);s.speechTimer=setTimeout(()=>fail(s,'LiveAvatar no confirmó la lectura.'),65000);try{const id=await Promise.resolve(s.session.repeat(text));if(alive(s))s.eventId=typeof id==='string'?id:null;}catch(e){fail(s,'No se pudo reproducir la respuesta del avatar.');}}
async function startLive(b){
 if(live&&alive(live)){if(live.ready){const s=live;prepareAudioFromGesture();await playLive(s);if(alive(s)&&!s.video.muted&&!s.video.paused)await beginOpening(s);}return;}
 // Conservar último fotograma; producción manda sobre cualquier resultado atrasado.
 if(activeId!==b.id){baseStop(true);activeId=b.id;}
 const s={generation:++generation,block:b,history:[],originalNotes:b.notes||'',context:buildPrompt(selected),ready:false,speaking:false,busy:true,attached:false,video:getVideo()};
 live=s;renderConversation(s);mode='Conectando avatar…';renderProgram();updateButtons();refreshContext();message('Preparando sesión de avatar; micrófono cerrado.');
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
  session.on(started,e=>{if(!alive(s)||!s.speaking)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;if(s.speechStarted)return;s.speechStarted=true;const box=document.getElementById('ecoSpokenBox'),output=document.getElementById('ecoSpoken');if(box&&output){box.dataset.block=s.block.id;output.textContent=s.pendingText||'';box.hidden=!s.pendingText;}});
  session.on(ended,e=>{if(!alive(s)||!s.speaking||!s.speechStarted)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;clearTimeout(s.speechTimer);remember(s,'assistant',s.pendingText);s.pendingText='';s.speaking=false;sayStatus(s,'Listo para escuchar · abre el micrófono');});
  session.on(SessionEvent.SESSION_DISCONNECTED,()=>{if(alive(s))fail(s,'La sesión del avatar terminó.');});
  session.on(SessionEvent.SESSION_STREAM_READY,async()=>{if(!alive(s)||s.attached||s.attaching)return;s.attaching=true;try{const v=s.video;v.pause();v.removeAttribute('src');v.srcObject=null;v.autoplay=true;v.playsInline=true;v.hidden=false;v.muted=false;v.defaultMuted=false;await session.attach(v);if(!alive(s))return;s.attached=true;observeFrames(s);sayStatus(s,'Transmisión recibida · esperando imagen');void playLive(s);}catch(e){if(alive(s))s.attachError='No se pudo asociar el reproductor: '+(e.message||'error de LiveAvatar');}finally{s.attaching=false;}});
  let t;try{await Promise.race([session.start(),new Promise((_,rej)=>{t=setTimeout(()=>rej(Error('Tiempo de conexión agotado')),30000);})]);}finally{clearTimeout(t);}
  if(!alive(s)){try{await session.stop();}catch{}return;}
  if(!(await waitVideo(s))||!alive(s))return;s.ready=true;s.busy=false;reveal(s);
  if(s.video.muted||s.video.paused){showAudioRetry(s);sayStatus(s,'Imagen lista · activa el sonido');}else await beginOpening(s);
 }catch(e){if(alive(s))fail(s,e.message||'Error de conexión');}
}
execute=async function(){if(current().type!=='live')return baseExecute();return startLive(current());};
// Captura por turnos: misma estrategia MediaRecorder + muestras PCM del instructor ECO.
// El micrófono preparado no se destruye al terminar un turno; solo se silencia.
function asBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});}
function renderConversation(s){const root=$('ecoConversation');if(!root||!alive(s))return;root.replaceChildren();if(!s.history.length){const p=document.createElement('p');p.className='muted';p.textContent='Aquí aparecerá la conversación del bloque.';root.append(p);return;}for(const turn of s.history){const item=document.createElement('div');item.className='dialog-turn '+(turn.role==='assistant'?'host':'guest');const label=document.createElement('strong');label.textContent=turn.role==='assistant'?'Conductora':s.block.name.replace(/^Diálogo con /i,'');const p=document.createElement('p');p.textContent=turn.content;item.append(label,p);root.append(item);}root.scrollTop=root.scrollHeight;}
function paintMeter(level=0){const bars=$('ecoWave')?.children||[];for(let i=0;i<bars.length;i++){const taper=1-Math.abs(i-(bars.length-1)/2)/(bars.length*.68);bars[i].style.transform='scaleY('+Math.max(.12,Math.min(1,.12+Math.sqrt(level)*3*taper))+')';}}
function stopMeter(r){clearTimeout(r.readyTimer);r.readyTimer=null;if(r.meter){const m=r.meter;r.meter=null;if(m.frame!=null)cancelAnimationFrame(m.frame);for(const node of [m.source,m.analyser,m.silent])try{node.disconnect();}catch{}}paintMeter();}
function releaseRecording(r){stopMeter(r);clearTimeout(r.endTimer);if(r.stream){if(r.stream===micReserve)r.stream.getAudioTracks().forEach(t=>{t.enabled=false;});else r.stream.getTracks().forEach(t=>t.stop());r.stream=null;}if(r.s&&alive(r.s)){r.s.video.muted=false;}}
function markVoiceReady(r){if(recorder!==r||r.stopping||r.cancelled||!r.started||r.capturing)return;const track=r.stream?.getAudioTracks().some(t=>t.enabled&&!t.muted&&t.readyState==='live');if(!track||!r.sampleSeen&&r.chunkCount<2)return;r.capturing=true;clearTimeout(r.readyTimer);sayStatus(r.s,'Escuchando · pulsa Terminar y responder al finalizar');}
function startMeter(r){try{prepareAudioFromGesture();const ctx=gestureAudioContext;if(!ctx)return;const source=ctx.createMediaStreamSource(r.stream),analyser=ctx.createAnalyser(),silent=ctx.createGain();analyser.fftSize=512;silent.gain.value=0;source.connect(analyser);analyser.connect(silent);silent.connect(ctx.destination);const samples=new Float32Array(analyser.fftSize);r.meter={source,analyser,silent,frame:null};const tick=()=>{if(recorder!==r||r.stopping||r.cancelled||!r.meter)return;if(ctx.state==='running'){analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;const rms=Math.sqrt(sum/samples.length);if(rms>.00001)r.sampleSeen=true;markVoiceReady(r);paintMeter(rms);}r.meter.frame=requestAnimationFrame(tick);};r.meter.frame=requestAnimationFrame(tick);}catch{stopMeter(r);}}
function recordingFailed(r,error){if(recorder!==r)return;recorder=null;r.cancelled=true;clearTimeout(recordingTimer);releaseRecording(r);try{if(r.media.state!=='inactive')r.media.stop();}catch{}if(alive(r.s)){r.s.busy=false;sayStatus(r.s,error,true);}}
async function sendTurn(s,data){if(!alive(s)||!s.ready)return;s.busy=true;sayStatus(s,'OpenAI está preparando la respuesta…');try{const d=await request('turn',{context:s.context,history:s.history,...data},90000);if(!alive(s))return;if(!d.transcript||!d.answer){sayStatus(s,'No se detectó voz. Abre el micrófono nuevamente.');return;}remember(s,'user',d.transcript);await speak(s,d.answer);}catch(e){if(alive(s))sayStatus(s,'No se pudo procesar la intervención: '+e.message,true);}finally{if(alive(s)){s.busy=false;updateButtons();}}}
function finishRecording(){const r=recorder;if(!r||r.stopping)return;if(!r.started){recordingFailed(r,'Espera a que aparezca Escuchando antes de terminar.');return;}clearTimeout(recordingTimer);r.stopping=true;stopMeter(r);r.s.busy=true;sayStatus(r.s,'Enviando voz a OpenAI…');r.endTimer=setTimeout(()=>recordingFailed(r,'La grabación no terminó. Intenta nuevamente.'),6000);try{if(r.media.state!=='inactive')r.media.stop();else recordingFailed(r,'La captura ya se detuvo.');}catch{recordingFailed(r,'No se pudo terminar la grabación.');}}
async function recordVoice(s){if(!alive(s)||!s.ready||!s.openingSent||s.speaking||s.busy||recorder)return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){sayStatus(s,'El navegador no admite grabación de audio.',true);return;}prepareAudioFromGesture();let stream,r;try{stream=preparedAudio();if(!alive(s))return;const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported(x));const media=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000});r={s,media,stream,chunks:[],size:0,cancelled:false,started:false,capturing:false,stopping:false,sampleSeen:false,chunkCount:0,meter:null};recorder=r;s.video.muted=true;stream.getAudioTracks().forEach(t=>{t.enabled=true;});sayStatus(s,'Preparando micrófono…');media.onstart=()=>{if(recorder!==r||r.cancelled)return;r.started=true;markVoiceReady(r);};media.ondataavailable=e=>{if(recorder!==r||r.cancelled||!e.data.size)return;r.chunks.push(e.data);r.size+=e.data.size;if(r.size>5000000){finishRecording();return;}if(!r.stopping){r.chunkCount++;markVoiceReady(r);}};media.onerror=()=>recordingFailed(r,'No se pudo grabar. Vuelve a abrir el micrófono.');media.onstop=async()=>{if(recorder!==r||r.cancelled)return;clearTimeout(r.endTimer);releaseRecording(r);recorder=null;if(!alive(s))return;if(!r.stopping){s.busy=false;sayStatus(s,'La grabación se interrumpió. Intenta nuevamente.',true);return;}try{const type=String(media.mimeType||r.chunks[0]?.type||mime||'').split(';')[0];if(!['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(type)||r.size<100)throw Error('Grabación vacía o incompatible.');const blob=new Blob(r.chunks,{type});await sendTurn(s,{audio:await asBase64(blob),mime:type});}catch(e){if(alive(s)){s.busy=false;sayStatus(s,e.message||'Error al preparar audio.',true);}}};startMeter(r);media.start(250);r.readyTimer=setTimeout(()=>{if(recorder===r&&!r.capturing&&!r.stopping)recordingFailed(r,'El micrófono no confirmó captura. Reintenta.');},8000);recordingTimer=setTimeout(finishRecording,120000);}catch(e){if(r&&recorder===r)recordingFailed(r,e.message||'No se pudo abrir el micrófono.');else if(alive(s)){if(stream===micReserve)stream.getAudioTracks().forEach(t=>{t.enabled=false;});s.video.muted=false;s.busy=false;sayStatus(s,e.message||'No se pudo abrir el micrófono.',true);}}}
toggleMic=async function(){if(!live||!alive(live))return;if(recorder)return finishRecording();return recordVoice(live);};
updateMic=function(){baseUpdateMic();const button=$('micToggle'),label=$('ecoMicLabel'),state=$('micState'),hint=$('ecoMicHint'),panel=$('ecoMicPanel');const isLive=current().type==='live';panel.hidden=!isLive;if(!isLive||!live||!alive(live)){button.disabled=true;button.dataset.state='idle';label.textContent='Abrir micrófono';state.textContent='Selecciona el diálogo';hint.textContent='El micrófono se habilita al comenzar el diálogo.';return;}const s=live,r=recorder;let phase='idle',title='Abrir micrófono',detail='Listo para escuchar',help='Pulsa para escuchar al participante. Pulsa nuevamente al terminar.';if(r?.stopping||s.busy&&s.ready){phase='processing';title='Preparando respuesta…';detail='Procesando con OpenAI';help='El avatar responderá automáticamente.';}else if(r){phase='listening';title='Terminar y responder';detail=r.capturing?'Escuchando…':'Preparando micrófono…';help='Pulsa cuando el participante termine de hablar.';}else if(s.speaking){phase='speaking';title='Conductora hablando';detail='Escucha a la conductora';help='El micrófono se habilitará cuando termine.';}else if(!s.ready||!s.openingSent){phase='processing';title='Preparando avatar…';detail='En espera';help='El diálogo comenzará automáticamente.';}button.disabled=phase==='processing'||phase==='speaking';button.dataset.state=phase;button.setAttribute('aria-pressed',String(phase==='listening'));label.textContent=title;state.textContent=detail;hint.textContent=help;if(phase!=='listening')paintMeter();};
$('micToggle').onclick=toggleMic;
window.addEventListener('beforeunload',dispose);
updateButtons();
// Solicitar solo el micrófono al cargar. No grabar ni iniciar LiveAvatar.
showPreparation();prepareMic().catch(()=>{});connectMotor().catch(()=>{});
window.addEventListener('beforeunload',()=>{releaseReserve();try{gestureAudioContext?.close()?.catch(()=>{});}catch{}});
})();
