/* AvatarECO v2.0 - integración por turnos, sin credenciales en GitHub. */
(()=>{
'use strict';
const baseExecute=execute, baseStop=stopActive, baseMic=toggleMic, baseUpdateMic=updateMic, baseCloseMic=closeMic;
let live=null, generation=0, recorder=null, recordingTimer=null, sdkPromise=null, closing=Promise.resolve();
const endpointField=document.getElementById('ecoBackend'),check=document.getElementById('ecoCheck'),status=document.getElementById('ecoStatus');
let authPopup=null,peer=null,peerOrigin='',nonce='',pending=new Map(),sequence=0,readyTimer=null,authPromise=null,resolveAuth=null,rejectAuth=null;
let micReserve=null,micPreparation=null,micPermission='pending',setupStarted=false,setupFailure='',setupPromise=null,closedWatch=null,gestureAudioContext=null,micEpoch=0;
const CORPORATE_ENDPOINT="https://script.google.com/a/macros/gocsa.com.mx/s/AKfycbwI2KIFH-JhVWB9bkjvV9WfeI42nEfXzNIePXQ3PybCz5BNA5kg8Z1cKYMkoZsn9Q7b/exec";
endpointField.value=CORPORATE_ENDPOINT;
endpointField.readOnly=true;
function statusText(text,retry=false){status.textContent=text;check.hidden=!retry;check.disabled=false;}
function micReady(){return !!micReserve&&micReserve.getAudioTracks().some(t=>t.readyState==='live');}
function releaseReserve(){micEpoch++;micPreparation=null;if(micReserve){micReserve.getTracks().forEach(t=>t.stop());micReserve=null;}}
function showPreparation(){
 const mic=micReady()?'Micrófono listo':micPermission==='denied'?'Micrófono sin permiso':'Preparando micrófono…';
 const account=authPopup&&!authPopup.closed&&peer;
 if(account&&micReady()){statusText('Ensayo preparado');return;}
 if(setupFailure){check.textContent='Reintentar preparación';statusText(setupFailure+' · '+mic,true);return;}
 if(account){check.textContent='Habilitar micrófono';statusText('Sesión lista · '+mic,micPermission==='denied');return;}
 if(setupStarted&&authPromise){statusText('Preparando ensayo · '+mic);return;}
 check.textContent='Iniciar ensayo';statusText(mic+' · Avatar apagado',true);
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
function prepareEvent(){
 prepareAudioFromGesture();if(setupPromise)return setupPromise;
 setupStarted=true;setupFailure='';
 // Abrir la sesión de Google dentro del único clic de preparación. Nunca desde un bloque posterior.
 const auth=ensureConnected();const mic=prepareMic(true);
 setupPromise=Promise.all([auth,mic]).then(([a])=>{setupFailure='';return a;}).catch(e=>{setupFailure=e.message;throw e;}).finally(()=>{setupPromise=null;showPreparation();});
 showPreparation();return setupPromise;
}
function resetRelay(){clearTimeout(readyTimer);if(rejectAuth)rejectAuth(Error('Conexión corporativa reiniciada.'));resolveAuth=null;rejectAuth=null;authPromise=null;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Conexión corporativa reiniciada.'));}pending.clear();peer=null;peerOrigin='';nonce='';if(authPopup&&!authPopup.closed){try{authPopup.close();}catch{}}authPopup=null;}
function endpoint(){const u=new URL(CORPORATE_ENDPOINT);if(u.origin!=='https://script.google.com'||!/^\/(?:a\/macros\/gocsa\.com\.mx\/|macros\/)s\/[\w-]+\/exec$/.test(u.pathname)||u.search||u.hash)throw Error('La dirección del motor corporativo no es válida.');return u.href;}
function credentials(){if(!authPopup||authPopup.closed||!peer||!nonce)throw Error('La conexión corporativa no está disponible.');return {url:endpoint(),peer,origin:peerOrigin,nonce};}
function request(action,data={},auth=credentials(),ms=60000){return new Promise((resolve,reject)=>{if(!authPopup||authPopup.closed||auth.peer!==peer||auth.nonce!==nonce){reject(Error('Se cerró la conexión corporativa. Selecciona el diálogo otra vez.'));return;}const id=String(++sequence),timer=setTimeout(()=>{pending.delete(id);reject(Error('Tiempo de espera del motor agotado.'));},ms);pending.set(id,{resolve,reject,timer});try{auth.peer.postMessage({eco:'request',nonce:auth.nonce,id,payload:{action,...data}},auth.origin);}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});}
function trustedOrigin(origin){try{const u=new URL(origin);return u.protocol==='https:'&&(u.hostname==='script.google.com'||u.hostname==='script.googleusercontent.com'||/^[a-z0-9-]+-script\.googleusercontent\.com$/.test(u.hostname));}catch{return false;}}
window.addEventListener('message',e=>{const d=e.data;if(!d||!nonce||d.nonce!==nonce||!trustedOrigin(e.origin)||!authPopup)return;let sourceOK=false;try{sourceOK=e.source===authPopup||e.source?.top===authPopup;}catch{}if(!sourceOK)return;
 if(d.eco==='ready'){if(peer&&peer!==e.source)return;peer=e.source;peerOrigin=e.origin;clearTimeout(readyTimer);setupFailure='';showPreparation();const done=resolveAuth;resolveAuth=null;rejectAuth=null;authPromise=null;if(done)done(credentials());try{window.focus();}catch{}return;}
 if(d.eco==='response'&&e.source===peer&&e.origin===peerOrigin){const p=pending.get(d.id);if(!p)return;pending.delete(d.id);clearTimeout(p.timer);if(d.data?.ok)p.resolve(d.data);else p.reject(Error(d.data?.error||'Solicitud rechazada'));}
});
function ensureConnected({automatic=false}={}){
 try{if(authPopup&&!authPopup.closed&&peer)return Promise.resolve(credentials());if(authPopup&&!authPopup.closed&&authPromise)return authPromise;resetRelay();const url=new URL(endpoint());nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');url.searchParams.set('eco',nonce);
 authPopup=window.open(url.href,'AvatarECOAuth','popup,width=540,height=420');
 if(!authPopup||authPopup.closed){resetRelay();statusText('Safari bloqueó la ventana de inicio. Permite ventanas emergentes y reintenta.',true);return Promise.reject(Error('El navegador bloqueó la ventana de conexión de Google.'));}
 authPromise=new Promise((resolve,reject)=>{resolveAuth=resolve;rejectAuth=reject;});const result=authPromise;
 showPreparation();
 readyTimer=setTimeout(()=>{if(peer)return;const reject=rejectAuth;resolveAuth=null;rejectAuth=null;authPromise=null;statusText('No se confirmó la sesión de Google. Reintenta la preparación.',true);if(reject)reject(Error('No se confirmó la sesión de Google.'));},90000);
 return result;
 }catch(err){statusText('No se pudo conectar: '+err.message,true);return Promise.reject(err);}
}
check.onclick=()=>{prepareEvent().catch(()=>{});};
window.addEventListener('pagehide',()=>{releaseReserve();if(authPopup&&!authPopup.closed){try{authPopup.close();}catch{}}});
function alive(s){return live===s&&s.generation===generation&&activeId===s.block.id;}
function sayStatus(s,t,error=false){if(!alive(s))return;mode=t;updateButtons();message(t,error);}
function remember(s,role,content){s.history.push({role,content});s.block.notes=(s.originalNotes?s.originalNotes+'\n':'')+s.history.map(h=>(h.role==='assistant'?'Conductora: ':'Participante: ')+h.content).join('\n');if(activeId===s.block.id&&current().id===s.block.id)$('notes').value=s.block.notes;refreshContext();}
function loadSDK(){if(!sdkPromise)sdkPromise=import('https://esm.sh/@heygen/liveavatar-web-sdk@0.0.20?bundle').catch(e=>{sdkPromise=null;throw e;});return sdkPromise;}
function detach(s){if(!s)return;clearTimeout(s.timer);clearTimeout(s.speechTimer);s.ready=false;s.video?.pause();if(s.video){s.video.srcObject=null;s.video.hidden=true;}if(s.session){const session=s.session;closing=closing.catch(()=>{}).then(async()=>{try{await session.stop();}catch{}});}}
function cancelRecording(){clearTimeout(recordingTimer);if(recorder){const r=recorder;recorder=null;r.cancelled=true;try{if(r.media.state!=='inactive')r.media.stop();}catch{}}}
closeMic=function(){cancelRecording();baseCloseMic();};
function dispose(){generation++;const s=live;live=null;cancelRecording();if(s)detach(s);}
stopActive=function(preserveImage=false){if(preserveImage&&live)freezeTransition();dispose();return baseStop(preserveImage);};
function fail(s,msg){if(!alive(s))return;freezeTransition();dispose();baseCloseMic();mode='Avatar no disponible';showStandby('Avatar no disponible');updateButtons();message(msg+' Selecciona el diálogo para reintentar o continúa el programa.',true);}
async function waitVideo(s){const start=Date.now();while(alive(s)&&Date.now()-start<15000){if(s.attached&&s.video.readyState>=2&&s.video.videoWidth>0&&!s.video.paused)return;await new Promise(r=>setTimeout(r,80));}throw Error('No se recibió video en vivo.');}
function reveal(s){if(!alive(s))return;s.video.hidden=false;if(s.video===$('preview'))$('previewStandby').hidden=true;else{projectionStandby.hidden=true;startMirror();}revealWhenFrame(s.video,transitionEpoch);}
async function speak(s,text){if(!alive(s)||!s.ready)return;s.speaking=true;s.pendingText=text;s.speechStarted=false;s.eventId=null;sayStatus(s,'Conductora hablando…');clearTimeout(s.speechTimer);s.speechTimer=setTimeout(()=>fail(s,'LiveAvatar no confirmó la lectura.'),65000);try{const id=await Promise.resolve(s.session.repeat(text));if(alive(s))s.eventId=id||null;}catch(e){fail(s,'No se pudo reproducir la respuesta del avatar.');}}
async function startLive(b){
 if(live&&alive(live)){if(live.ready){try{await live.video.play();live.video.muted=false;}catch{message('El navegador bloquea el audio. Reintenta con un clic.',true);}}return;}
 // Conservar último fotograma; producción manda sobre cualquier resultado atrasado.
 if(activeId!==b.id){baseStop(true);activeId=b.id;}
 const s={generation:++generation,block:b,auth:null,history:[],originalNotes:b.notes||'',context:buildPrompt(selected),ready:false,speaking:false,busy:true,attached:false,video:getVideo()};
 live=s;mode='Conectando avatar…';renderProgram();updateButtons();refreshContext();message('Preparando sesión de avatar; micrófono cerrado.');
 try{
  // Reutilizar exclusivamente la preparación inicial. No abrir otra ventana durante el evento.
  if(!setupStarted){throw Error('Pulsa Iniciar ensayo una sola vez en la parte superior.');}
  const auth=setupPromise?await setupPromise:credentials();if(!alive(s))return;s.auth=auth;if(!micReady())throw Error('Habilita el micrófono antes de iniciar el diálogo.');
  message('Preparando sesión del avatar…');
  await closing;if(!alive(s))return;
  const sdk=await loadSDK();if(!alive(s))return;
  const d=await request('start',{},auth,90000);if(!alive(s))return;
  const {LiveAvatarSession,SessionEvent,AgentEventsEnum}=sdk;
  if(!LiveAvatarSession||!SessionEvent?.SESSION_STREAM_READY)throw Error('SDK incompatible.');
  const session=s.session=new LiveAvatarSession(d.sessionToken,{autoKeepAlive:false,voiceChat:{defaultMuted:true}});
  const started=AgentEventsEnum?.AVATAR_SPEAK_STARTED||'avatar.speak_started',ended=AgentEventsEnum?.AVATAR_SPEAK_ENDED||'avatar.speak_ended';
  session.on(started,e=>{if(!alive(s)||!s.speaking)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;s.speechStarted=true;const box=document.getElementById('ecoSpokenBox'),output=document.getElementById('ecoSpoken');if(box&&output){box.dataset.block=s.block.id;output.textContent=s.pendingText||'';box.hidden=!s.pendingText;}});
  session.on(ended,e=>{if(!alive(s)||!s.speaking||!s.speechStarted)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;clearTimeout(s.speechTimer);remember(s,'assistant',s.pendingText);s.pendingText='';s.speaking=false;sayStatus(s,'Esperando intervención · abre el micrófono');});
  session.on(SessionEvent.SESSION_DISCONNECTED,()=>{if(alive(s))fail(s,'La sesión del avatar terminó.');});
  session.on(SessionEvent.SESSION_STREAM_READY,async()=>{if(!alive(s)||s.attached)return;try{s.video.muted=false;s.video.defaultMuted=false;s.video.playsInline=true;await session.attach(s.video);if(!alive(s))return;s.attached=true;await s.video.play();}catch(e){if(alive(s))message('Audio/video bloqueado por el navegador. Selecciona de nuevo el diálogo.',true);}});
  let t;try{await Promise.race([session.start(),new Promise((_,rej)=>{t=setTimeout(()=>rej(Error('Tiempo de conexión agotado')),30000);})]);}finally{clearTimeout(t);}
  if(!alive(s)){try{await session.stop();}catch{}return;}
  await waitVideo(s);if(!alive(s))return;s.ready=true;s.busy=false;reveal(s);
  sayStatus(s,'Avatar conectado');await speak(s,b.opening||'Muchas gracias por tu participación. ¿Qué idea te gustaría que nos lleváramos de este momento?');
 }catch(e){if(alive(s))fail(s,e.message||'Error de conexión');}
}
execute=async function(){if(current().type!=='live')return baseExecute();return startLive(current());};
function asBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});}
async function sendTurn(s,data){if(!alive(s)||!s.ready)return;s.busy=true;sayStatus(s,'Procesando intervención…');try{const d=await request('turn',{context:s.context,history:s.history,...data},s.auth,60000);if(!alive(s))return;if(!d.transcript||!d.answer){sayStatus(s,'No se detectó voz. Abre el micrófono nuevamente.');return;}remember(s,'user',d.transcript);await speak(s,d.answer);}catch(e){if(alive(s))sayStatus(s,'No se pudo procesar la intervención: '+e.message,true);}finally{if(alive(s)){s.busy=false;updateButtons();}}}
function finishRecording(){const r=recorder;if(!r)return;clearTimeout(recordingTimer);recorder=null;try{if(r.media.state!=='inactive')r.media.stop();}catch{}baseCloseMic();if(alive(r.s)){r.s.busy=true;sayStatus(r.s,'Procesando intervención…');}}
async function recordVoice(s){if(!alive(s)||!s.ready||s.speaking||s.busy)return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){sayStatus(s,'El navegador no admite grabación de audio.',true);return;}s.busy=true;updateButtons();let stream;try{stream=preparedAudio();if(!alive(s)){stream.getTracks().forEach(t=>t.stop());return;}const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));const media=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);const r={s,media,chunks:[],cancelled:false};recorder=r;micStream=stream;media.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data);};media.onstop=async()=>{if(r.cancelled||!alive(s))return;try{const blob=new Blob(r.chunks,{type:media.mimeType||mime||'audio/webm'});if(blob.size<100){s.busy=false;sayStatus(s,'No se detectó audio.');return;}await sendTurn(s,{audio:await asBase64(blob),mime:blob.type});}catch(e){if(alive(s)){s.busy=false;sayStatus(s,'Error al preparar audio.',true);}}};media.onerror=()=>{if(alive(s)){closeMic();s.busy=false;sayStatus(s,'Error de grabación.',true);}};media.start();s.busy=false;recordingTimer=setTimeout(finishRecording,30000);sayStatus(s,'Escuchando · cierra el micrófono para responder');}catch(e){stream?.getTracks().forEach(t=>t.stop());if(alive(s)){s.busy=false;closeMic();sayStatus(s,e.message||'No se pudo abrir el micrófono.',true);}}}
toggleMic=async function(){if(!live||!alive(live))return;if(recorder)return finishRecording();return recordVoice(live);};
updateMic=function(){baseUpdateMic();if(current().type!=='live'||!live||!alive(live)){$('micToggle').disabled=true;return;}if(live&&alive(live)){const s=live;$('micToggle').disabled=!s.ready||s.speaking||s.busy&&!recorder;$('micToggle').textContent=recorder?'Cerrar micrófono':'Abrir micrófono';$('micState').textContent=recorder?'Escuchando':s.speaking?'Conductora hablando':s.busy?'Procesando…':'Micrófono cerrado';}};
$('micToggle').onclick=toggleMic;
window.addEventListener('beforeunload',dispose);
updateButtons();
// Solicitar solo el micrófono al cargar. No grabar ni iniciar LiveAvatar.
showPreparation();prepareMic().catch(()=>{});
closedWatch=setInterval(()=>{if(setupStarted&&authPopup?.closed&&peer){resetRelay();setupFailure='La sesión de Google se cerró. Reanuda el ensayo.';showPreparation();}},2000);
window.addEventListener('beforeunload',()=>{clearInterval(closedWatch);releaseReserve();try{gestureAudioContext?.close()?.catch(()=>{});}catch{}});
})();
