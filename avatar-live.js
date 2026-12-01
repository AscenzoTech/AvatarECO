/* AvatarECO v2.5 - integración por turnos, sin credenciales en GitHub. */
(()=>{
'use strict';
const baseExecute=execute, baseStop=stopActive, baseMic=toggleMic, baseUpdateMic=updateMic, baseCloseMic=closeMic;
let live=null, prepared=null, generation=0, recorder=null, recordingTimer=null, sdkPromise=null, closing=Promise.resolve(), launching=false, cueError='', autoListenTimer=null, programEnded=false;
const baseSelect=selectBlock,baseUpdateButtons=updateButtons,baseRender=render;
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
function alive(s){return !!s&&((live===s&&activeId===s.block.id)||prepared===s);}
function onAir(s){return !!s&&live===s&&activeId===s.block.id;}
function sayStatus(s,t,error=false){if(!alive(s))return;if(prepared===s){s.status=t;updateButtons();return;}mode=t;updateButtons();message(t,error);}
function remember(s,role,content){s.history.push({role,content});renderConversation(s);s.block.notes=(s.originalNotes?s.originalNotes+'\n':'')+s.history.map(h=>(h.role==='assistant'?'Conductora: ':'Participante: ')+h.content).join('\n');if(activeId===s.block.id&&current().id===s.block.id)$('notes').value=s.block.notes;refreshContext();}
function loadSDK(){if(!sdkPromise)sdkPromise=import('https://esm.sh/@heygen/liveavatar-web-sdk@0.0.20?bundle').catch(e=>{sdkPromise=null;throw e;});return sdkPromise;}
function detach(s){if(!s)return;clearTimeout(s.timer);clearTimeout(s.speechTimer);s.ready=false;stopObserving(s);if(s!==prepared)hideAudioRetry();for(const v of new Set([s.video,s.warmVideo])){if(v){v.pause();v.autoplay=false;v.srcObject=null;v.hidden=true;}}if(s.warmVideo){s.warmVideo.remove();s.warmVideo=null;}if(s.session){const session=s.session;closing=closing.catch(()=>{}).then(async()=>{try{await bounded(Promise.resolve().then(()=>session.stop()),5000,'Cierre no confirmado');}catch{}});}}
function cancelRecording(){clearTimeout(recordingTimer);if(recorder){const r=recorder;recorder=null;r.cancelled=true;releaseRecording(r);try{if(r.media.state!=='inactive')r.media.stop();}catch{}}}
closeMic=function(){cancelRecording();baseCloseMic();};
function disposeLive(){generation++;clearTimeout(autoListenTimer);const s=live;live=null;cancelRecording();if(s)detach(s);}
function cancelPrepared(){const s=prepared;prepared=null;if(s)detach(s);}
function dispose(){disposeLive();cancelPrepared();programEnded=false;}
stopActive=function(preserveImage=false){programEnded=false;if(preserveImage&&live)freezeTransition();disposeLive();if(!launching)cancelPrepared();return baseStop(preserveImage);};
function fail(s,msg){if(!alive(s))return;if(prepared===s){cueError=msg;cancelPrepared();updateButtons();message(msg+' Pulsa Preparar de nuevo para reintentar.',true);return;}freezeTransition();disposeLive();baseCloseMic();activeId=null;mode='Avatar no disponible';clearTransition();showStandby('Avatar no disponible');renderProgram();updateButtons();message(msg+' Prepara nuevamente el diálogo.',true);}
// Adaptación de la recepción audiovisual probada en Instructor Virtual ECO.
// Safari puede detener un video MediaStream que está display:none.
function bounded(p,ms,error){let timer;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(error)),ms);})]).finally(()=>clearTimeout(timer));}
function hideAudioRetry(){const button=$('ecoAudioRetry');if(button)button.hidden=true;}
function showAudioRetry(s){const button=$('ecoAudioRetry');if(button&&onAir(s))button.hidden=false;}
function stopObserving(s){const v=s.observedVideo||s.video;if(s.frameHandle!=null&&v?.cancelVideoFrameCallback){try{v.cancelVideoFrameCallback(s.frameHandle);}catch{}}s.frameHandle=null;s.observedVideo=null;}
function observeFrames(s){stopObserving(s);const v=s.video;s.frameAt=0;s.lastTime=Number(v.currentTime)||0;s.observedVideo=v;if(typeof v.requestVideoFrameCallback!=='function')return;const tick=()=>{if(!alive(s)||s.observedVideo!==v)return;s.frameAt=Date.now();s.frameHandle=v.requestVideoFrameCallback(tick);};s.frameHandle=v.requestVideoFrameCallback(tick);}
function validFrame(s){const v=s.video;if(!s.attached||!v.srcObject||v.readyState<2||!v.videoWidth||!v.videoHeight||v.paused)return false;const t=Number(v.currentTime)||0;if(t>s.lastTime+.005)s.frameAt=Date.now();s.lastTime=t;return s.frameAt>0;}
async function playLive(s){if(!alive(s)||!s.attached||s.playingAttempt)return;s.playingAttempt=true;try{const v=s.video;v.muted=false;try{await bounded(v.play(),4000,'Reproducción sin confirmación');s.playBlocked=false;}catch{if(!alive(s))return;v.muted=true;try{await bounded(v.play(),4000,'Reproducción sin confirmación');s.playBlocked=false;}catch{s.playBlocked=true;}}if(alive(s)&&(v.muted||s.playBlocked)){showAudioRetry(s);message('Safari requiere activar el audio. Pulsa Activar sonido.');}}finally{s.playingAttempt=false;}}
async function waitVideo(s){const start=Date.now();while(alive(s)&&Date.now()-start<25000){if(s.attachError)throw Error(s.attachError);if(validFrame(s))return true;await new Promise(r=>setTimeout(r,120));}if(!alive(s))return false;throw Error(!s.attached?'LiveAvatar no entregó la transmisión.':s.playBlocked?'Safari bloqueó la reproducción.':'Transmisión conectada, pero no llegaron fotogramas.');}
function reveal(s){if(!alive(s))return;s.video.hidden=false;if(s.video===$('preview'))$('previewStandby').hidden=true;else if(projectionStandby){projectionStandby.hidden=true;startMirror();}if(transitionFrame){drawMirror();fadeTransition(transitionEpoch);}}
async function beginOpening(s){if(!onAir(s)||!s.ready||s.openingSent||s.video.muted||s.video.paused)return;s.openingSent=true;hideAudioRetry();sayStatus(s,'Avatar conectado');await speak(s,s.block.opening||'Muchas gracias por tu participación. ¿Qué idea te gustaría que nos lleváramos de este momento?');}
$('ecoAudioRetry').onclick=async()=>{const s=live;if(!s||!onAir(s))return;prepareAudioFromGesture();try{s.video.muted=false;await bounded(s.video.play(),4000,'Reproducción sin confirmación');if(!alive(s))return;s.playBlocked=false;hideAudioRetry();if(s.ready)await beginOpening(s);}catch{if(alive(s))message('No se pudo activar el audio en Safari. Intenta de nuevo.',true);}};
async function speak(s,text){if(!onAir(s)||!s.ready)return;clearTimeout(autoListenTimer);s.speaking=true;s.pendingText=text;s.speechStarted=false;s.eventId=null;sayStatus(s,'Conductora hablando…');clearTimeout(s.speechTimer);s.speechTimer=setTimeout(()=>fail(s,'LiveAvatar no confirmó la lectura.'),65000);try{const id=await Promise.resolve(s.session.repeat(text));if(alive(s))s.eventId=typeof id==='string'?id:null;}catch(e){fail(s,'No se pudo reproducir la respuesta del avatar.');}}
// Una sola sesión preparada; nunca se comparte su imagen o sonido con el público.
function createWarmVideo(){const v=document.createElement('video');v.className='eco-warm-video';v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');v.setAttribute('muted','');v.muted=true;v.defaultMuted=true;v.playsInline=true;v.autoplay=false;v.hidden=false;$('ecoCueScreen').insertBefore(v,$('ecoCueStandby'));return v;}
async function warmPlayback(s){const v=s.warmVideo;if(!alive(s)||!v||s.warmPlaying)return;s.warmPlaying=true;try{v.muted=true;v.defaultMuted=true;v.hidden=false;await bounded(Promise.resolve().then(()=>v.play()),3500,'Reproducción sin confirmación');s.playBlocked=false;}catch(e){if(alive(s)){s.playBlocked=true;s.lastPlayError=e.name||'Error';}}finally{s.warmPlaying=false;}}
async function attachWarm(s){if(!alive(s)||s.attached||s.attaching)return;s.attaching=true;const v=s.warmVideo;try{v.muted=true;v.defaultMuted=true;v.hidden=false;try{await s.session.attach(v);}catch(e){if(!v.srcObject)throw e;}if(!alive(s))return;s.attached=true;v.muted=true;observeFrames(s);sayStatus(s,'Transmisión recibida · esperando imagen');$('ecoCueStandby').hidden=true;void warmPlayback(s);}catch(e){if(alive(s)){s.lastAttachError=e.message||'No se pudo asociar la transmisión';sayStatus(s,'Recuperando transmisión…');}}finally{s.attaching=false;}}
async function waitWarm(s){const deadline=Date.now()+35000;let nextPlay=0,nextAttach=0;while(alive(s)&&Date.now()<deadline){const now=Date.now();if(validFrame(s))return true;if(s.streamReady&&!s.attached&&!s.attaching&&now>=nextAttach){nextAttach=now+1800;void attachWarm(s);}if(s.attached&&now>=nextPlay&&s.video.paused){nextPlay=now+1400;void warmPlayback(s);}await new Promise(r=>setTimeout(r,150));}if(!alive(s))return false;throw Error(!s.streamReady?'LiveAvatar no entregó la transmisión.':!s.attached?'No se pudo asociar la transmisión al video.':s.playBlocked?'Safari no permitió reproducir la vista previa.':'La transmisión llegó, pero no se recibieron imágenes.');}
async function prepareLive(b){
 if(prepared?.block.id===b.id)return prepared.task;
 cancelPrepared();cueError='';
 if(live&&onAir(live)){updateButtons();return false;}
 const v=createWarmVideo();const s={generation:++generation,block:b,history:[],originalNotes:b.notes||'',context:'',ready:false,speaking:false,busy:true,attached:false,video:v,warmVideo:v,status:'Conectando avatar…',micBlocked:false};
 prepared=s;updateButtons();s.task=(async()=>{let phase='Comprobación del motor';try{
  if(motorState!=='ready'&&!(await connectMotor()))throw Error(motorError||'Motor no disponible.');
  if(!alive(s))return false;
  await closing;if(!alive(s))return false;
  phase='Carga del SDK';sayStatus(s,'Cargando conexión audiovisual…');const sdk=await loadSDK();if(!alive(s))return false;
  phase='Solicitud de sesión';sayStatus(s,'Solicitando sesión LiveAvatar…');const d=await request('start',{},90000);if(!alive(s))return false;
  const {LiveAvatarSession,SessionEvent,AgentEventsEnum}=sdk;
  if(!LiveAvatarSession||!SessionEvent?.SESSION_STREAM_READY)throw Error('SDK incompatible.');
  const session=s.session=new LiveAvatarSession(d.sessionToken,{autoKeepAlive:false,voiceChat:{defaultMuted:true}});
  const started=AgentEventsEnum?.AVATAR_SPEAK_STARTED||'avatar.speak_started',ended=AgentEventsEnum?.AVATAR_SPEAK_ENDED||'avatar.speak_ended';
  session.on(started,e=>{if(!onAir(s)||!s.speaking)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;if(s.speechStarted)return;s.speechStarted=true;const box=document.getElementById('ecoSpokenBox'),output=document.getElementById('ecoSpoken');if(box&&output){box.dataset.block=s.block.id;output.textContent=s.pendingText||'';box.hidden=!s.pendingText;}});
  session.on(ended,e=>{if(!onAir(s)||!s.speaking||!s.speechStarted)return;if(e?.source_event_id&&s.eventId&&e.source_event_id!==s.eventId)return;clearTimeout(s.speechTimer);remember(s,'assistant',s.pendingText);s.pendingText='';s.speaking=false;sayStatus(s,'Esperando intervención');scheduleListening(s);});
  session.on(SessionEvent.SESSION_DISCONNECTED,()=>{if(alive(s))fail(s,'LiveAvatar cerró la sesión'+(s.ready?'':' antes de recibir imágenes')+'.');});
  session.on(SessionEvent.SESSION_STREAM_READY,()=>{if(!alive(s))return;s.streamReady=true;void attachWarm(s);});
  phase='Conexión WebRTC';sayStatus(s,'Conectando transmisión LiveAvatar…');await bounded(session.start(),45000,'Tiempo de conexión agotado');if(!alive(s)){try{await session.stop();}catch{}return false;}
  phase='Recepción de video';if(!(await waitWarm(s))||!alive(s))return false;s.ready=true;s.busy=false;s.status='Avatar listo · en silencio';updateButtons();return true;
 }catch(e){if(alive(s)){console.warn('AvatarECO preparación',phase,e);fail(s,phase+': '+(e.name==='AbortError'||/operation was aborted/i.test(e.message||'')?'la operación fue interrumpida.':e.message||'Error de conexión'));}return false;}})();return s.task;
}
function cueSelection(i){if(launching)return false;programEnded=false;if(!baseSelect(i))return false;const b=current();if(prepared&&prepared.block.id!==b.id)cancelPrepared();cueError='';if(b.type==='live'&&activeId!==b.id&&!live){void prepareLive(b);}updateButtons();return true;}
selectBlock=cueSelection;
activateBlock=function(i){showView('production');if(!selectBlock(i))return;};
function recordPrevious(next){if(!activeId||activeId===next.id)return;const old=byId(activeId);if(old&&old.type!=='video'&&!completed(old.id))record(old);}
async function launchSelected(){
 if(launching)return;prepareAudioFromGesture();const b=current();if(activeId===b.id&&(b.type!=='live'||onAir(live)))return;
 if(hasMedia(b)&&!files.has(b.id)){message('Carga el video de este bloque antes de lanzarlo.',true);return;}
 if(b.type==='live'&&(!prepared||prepared.block.id!==b.id||!prepared.ready)&&!live){if(!prepared)void prepareLive(b);return;}
 launching=true;let launched=false;updateButtons();try{
  // Si el bloque previo es un diálogo, no se abre una segunda sesión facturable.
  if(b.type==='live'&&live&&!prepared){recordPrevious(b);stopActive(true);if(!(await prepareLive(b)))return;}
  if(current().id!==b.id)return;
  if(b.type==='live'){
   const s=prepared;if(!s?.ready||s.block.id!==b.id)return;
   const stream=s.warmVideo.srcObject;if(!stream){fail(s,'Se perdió la transmisión preparada.');return;}
   recordPrevious(b);stopActive(true);prepared=null;live=s;activeId=b.id;$('ecoWarmParking').append(s.warmVideo);s.context=buildPrompt(config.blocks.findIndex(x=>x.id===b.id));s.originalNotes=b.notes||'';s.video=getVideo();s.ready=false;s.busy=true;s.attached=true;
   const v=s.video;v.removeAttribute('src');v.srcObject=stream;v.autoplay=true;v.playsInline=true;v.hidden=false;v.muted=false;v.defaultMuted=false;observeFrames(s);
   // La sesión sigue adjunta al reproductor de preparación, siempre silenciado.
   // El reproductor al aire usa la misma pista WebRTC; no inicia una segunda sesión.
   render();sayStatus(s,'Lanzando avatar…');await playLive(s);if(!alive(s))return;
   if(!(await waitVideo(s))||!onAir(s))return;s.ready=true;s.busy=false;reveal(s);launched=true;updateButtons();
   if(v.muted||v.paused){showAudioRetry(s);sayStatus(s,'Imagen al aire · activa el sonido');}else await beginOpening(s);
  }else{
   cancelPrepared();recordPrevious(b);if(activeId&&activeId!==b.id)stopActive(true);
   await baseExecute();launched=activeId===b.id&&(mode==='Reproduciendo'||mode==='Escucha en bucle'||mode.startsWith('Video finalizado'));
  }
 }catch(e){if(live&&onAir(live))fail(live,e.message||'No se pudo lanzar');else message(e.message||'No se pudo lanzar',true);}finally{launching=false;if(launched&&activeId===b.id){const next=config.blocks.findIndex(x=>x.id===b.id)+1;if(next<config.blocks.length){cueSelection(next);}else{programEnded=true;updateButtons();}}else updateButtons();}
}
execute=launchSelected;
$('ecoLaunch').onclick=launchSelected;
let cueMediaUrl='',cueMediaId='',cueLoadEpoch=0;
function drawCueFrame(v){const canvas=$('ecoCueFrame');if(v.readyState<2||!v.videoWidth||!v.videoHeight)return false;try{canvas.width=v.videoWidth;canvas.height=v.videoHeight;canvas.getContext('2d',{alpha:false}).drawImage(v,0,0);canvas.hidden=false;v.hidden=true;$('ecoCueStandby').hidden=true;return true;}catch{return false;}}
function loadCueFrame(v,id,epoch){const valid=()=>epoch===cueLoadEpoch&&cueMediaId===id&&current().id===id&&id!==activeId;const freeze=()=>{if(!valid()||v.readyState<2)return false;v.pause();if(!drawCueFrame(v)){v.hidden=false;$('ecoCueStandby').hidden=true;}return true;};if(freeze())return;let done=false;const finish=()=>{if(done||!valid())return;if(freeze())done=true;};v.addEventListener('loadeddata',finish,{once:true});v.addEventListener('seeked',finish,{once:true});v.addEventListener('playing',finish,{once:true});v.addEventListener('loadedmetadata',()=>{if(valid()&&v.readyState<2){try{v.currentTime=Math.min(.08,Number.isFinite(v.duration)?v.duration/2:.08);}catch{}}},{once:true});setTimeout(()=>{if(!valid()||done||freeze())return;v.muted=true;Promise.resolve().then(()=>v.play()).then(finish).catch(()=>{if(valid()&&!done)showCueStandby('Video local','Esperando fotograma del archivo…');});},1200);}
function showCueStandby(title,hint){$('ecoCueStandbyTitle').textContent=title;$('ecoCueStandbyHint').textContent=hint;$('ecoCueStandby').hidden=false;}
function resetLocalCue(){const v=$('ecoCueLocal');if(cueMediaUrl||v.hasAttribute('src')){cueLoadEpoch++;v.pause();v.removeAttribute('src');v.load();}cueMediaUrl='';cueMediaId='';v.hidden=true;$('ecoCueFrame').hidden=true;}
function updateCueMonitor(b,s,label){const v=$('ecoCueLocal');$('ecoCueName').textContent=stepNumber(config.blocks.findIndex(x=>x.id===b.id))+' · '+b.name;
 if(b.id===activeId){resetLocalCue();if(programEnded){$('ecoCueName').textContent='Fin del programa';showCueStandby('Fin del programa','No hay más escenas');}else showCueStandby('Bloque al aire','Selecciona el siguiente paso');return;}
 if(b.type==='live'){resetLocalCue();if(s?.block.id===b.id&&s.attached&&s.warmVideo?.srcObject){$('ecoCueStandby').hidden=true;}else showCueStandby('Avatar',label);return;}
 const entry=files.get(b.id);if(!entry){resetLocalCue();showCueStandby('Video local','Falta cargar el archivo');return;}
 if(cueMediaUrl!==entry.url||cueMediaId!==b.id){resetLocalCue();cueMediaUrl=entry.url;cueMediaId=b.id;v.muted=true;v.defaultMuted=true;v.playsInline=true;v.preload='auto';v.hidden=false;showCueStandby('Video local','Preparando vista previa…');v.src=entry.url;v.load();loadCueFrame(v,b.id,++cueLoadEpoch);}
 if(v.readyState>=2&&!v.error){if($('ecoCueFrame').hidden&&!drawCueFrame(v)){v.hidden=false;$('ecoCueStandby').hidden=true;}}else if(v.error)showCueStandby('Video local','No se pudo mostrar la vista previa');
}
$('ecoCueLocal').addEventListener('loadeddata',()=>{const b=current(),v=$('ecoCueLocal');if(cueMediaId===b.id&&v.readyState>=2&&b.id!==activeId){v.pause();if(!drawCueFrame(v)){v.hidden=false;$('ecoCueStandby').hidden=true;}}});
$('ecoCueLocal').addEventListener('error',()=>{if(cueMediaId===current().id)showCueStandby('Video local','Vista previa no disponible');});
function updateCue(){
 const b=current(),on=activeId?byId(activeId):null,s=prepared,idx=config.blocks.findIndex(x=>x.id===b.id);
 $('ecoAirScreen').classList.toggle('air-black',!on&&!transitionFrame);
 $('ecoOnAir').textContent=on?stepNumber(config.blocks.findIndex(x=>x.id===on.id))+' · '+on.name:'Sin bloque al aire';
 let label='Listo para lanzar',disabled=launching||b.id===activeId&&(!live||onAir(live)),text='LANZAR BLOQUE '+stepNumber(idx);
 if(hasMedia(b)&&!files.has(b.id)){label='Falta cargar el video';disabled=true;}
 if(b.type==='live'&&b.id!==activeId){if(s?.block.id===b.id){label=s.status;disabled=launching||!s.ready;}else if(live){label='Listo · se conectará al lanzar';disabled=launching;}else{label=cueError||'Preparar avatar';text='PREPARAR DE NUEVO';disabled=launching;}}
 if(on?.id===b.id&&(!live||onAir(live))){label=programEnded?'Fin del programa':'Bloque al aire';text=programEnded?'PROGRAMA FINALIZADO':'AL AIRE';}
 $('ecoCueStatus').textContent=label;$('ecoLaunch').textContent=text;$('ecoLaunch').disabled=disabled;
 $('ecoWarmState').textContent=s?.status||'';updateCueMonitor(b,s,label);
}
updateButtons=function(){baseUpdateButtons();updateCue();};
render=function(){baseRender();const s=live;if(onAir(s)){$('ecoConversationPanel').hidden=false;$('ecoConversationTitle').textContent='Conversación al aire · '+s.block.name;renderConversation(s);if(s.pendingText){$('ecoSpokenBox').hidden=false;$('ecoSpokenBox').dataset.block=s.block.id;$('ecoSpoken').textContent=s.pendingText;}}else{$('ecoConversationTitle').textContent='Conversación en vivo';if(current().type==='live')$('ecoConversation').textContent='La conversación aparecerá al lanzar este diálogo.';}};
function scheduleListening(s,delay=250){clearTimeout(autoListenTimer);if(!onAir(s)||s.micBlocked)return;autoListenTimer=setTimeout(()=>{if(onAir(s)&&!s.micBlocked&&!s.speaking&&!s.busy&&!recorder)void recordVoice(s);},delay);}
// Captura por turnos: misma estrategia MediaRecorder + muestras PCM del instructor ECO.
// El micrófono preparado no se destruye al terminar un turno; solo se silencia.
function asBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});}
function renderConversation(s){const root=$('ecoConversation');if(!root||!onAir(s))return;root.replaceChildren();if(!s.history.length){const p=document.createElement('p');p.className='muted';p.textContent='Aquí aparecerá la conversación del bloque.';root.append(p);return;}for(const turn of s.history){const item=document.createElement('div');item.className='dialog-turn '+(turn.role==='assistant'?'host':'guest');const label=document.createElement('strong');label.textContent=turn.role==='assistant'?'Conductora':s.block.name.replace(/^Diálogo con /i,'');const p=document.createElement('p');p.textContent=turn.content;item.append(label,p);root.append(item);}root.scrollTop=root.scrollHeight;}
function paintMeter(level=0){const bars=$('ecoWave')?.children||[];for(let i=0;i<bars.length;i++){const taper=1-Math.abs(i-(bars.length-1)/2)/(bars.length*.68);bars[i].style.transform='scaleY('+Math.max(.12,Math.min(1,.12+Math.sqrt(level)*3*taper))+')';}}
function stopMeter(r){clearTimeout(r.readyTimer);r.readyTimer=null;if(r.meter){const m=r.meter;r.meter=null;if(m.frame!=null)cancelAnimationFrame(m.frame);for(const node of [m.source,m.analyser,m.silent])try{node.disconnect();}catch{}}paintMeter();}
function releaseRecording(r){stopMeter(r);clearTimeout(r.endTimer);if(r.stream){if(r.stream===micReserve)r.stream.getAudioTracks().forEach(t=>{t.enabled=false;});else r.stream.getTracks().forEach(t=>t.stop());r.stream=null;}if(r.s&&alive(r.s)){r.s.video.muted=false;}}
function markVoiceReady(r){if(recorder!==r||r.stopping||r.cancelled||!r.started||r.capturing)return;const track=r.stream?.getAudioTracks().some(t=>t.enabled&&!t.muted&&t.readyState==='live');if(!track||!r.sampleSeen&&r.chunkCount<2)return;r.capturing=true;clearTimeout(r.readyTimer);sayStatus(r.s,'Escuchando automáticamente');}
function startMeter(r){try{prepareAudioFromGesture();const ctx=gestureAudioContext;if(!ctx)return;const source=ctx.createMediaStreamSource(r.stream),analyser=ctx.createAnalyser(),silent=ctx.createGain();analyser.fftSize=512;silent.gain.value=0;source.connect(analyser);analyser.connect(silent);silent.connect(ctx.destination);const samples=new Float32Array(analyser.fftSize);r.meter={source,analyser,silent,frame:null};const tick=()=>{if(recorder!==r||r.stopping||r.cancelled||!r.meter)return;if(ctx.state==='running'){analyser.getFloatTimeDomainData(samples);let sum=0;for(const x of samples)sum+=x*x;const rms=Math.sqrt(sum/samples.length);if(rms>.00001)r.sampleSeen=true;markVoiceReady(r);paintMeter(rms);detectVoice(r,rms);}r.meter.frame=requestAnimationFrame(tick);};r.meter.frame=requestAnimationFrame(tick);}catch{stopMeter(r);}}
function detectVoice(r,rms){if(!r.capturing||r.stopping||r.cancelled)return;const now=performance.now();const dt=Math.min(150,Math.max(0,now-(r.lastSample||now)));r.lastSample=now;const threshold=Math.max(.012,Math.min(.06,(r.noise||.003)*3.5));if(rms>=threshold){r.voicedMs=(r.voicedMs||0)+dt;r.lastVoice=now;if(r.voicedMs>=300&&!r.heardVoice){r.heardVoice=true;updateMic();}}else if(!r.heardVoice){r.noise=(r.noise||.003)*.985+Math.min(rms,.018)*.015;}if(r.heardVoice&&now-r.lastVoice>=2000){finishRecording();}}
function recordingFailed(r,error){if(recorder!==r)return;recorder=null;r.cancelled=true;clearTimeout(recordingTimer);releaseRecording(r);try{if(r.media.state!=='inactive')r.media.stop();}catch{}if(onAir(r.s)){r.s.busy=false;r.s.micBlocked=true;sayStatus(r.s,error,true);}}
async function sendTurn(s,data){if(!alive(s)||!s.ready)return;s.busy=true;sayStatus(s,'OpenAI está preparando la respuesta…');try{const d=await request('turn',{context:s.context,history:s.history,...data},90000);if(!alive(s))return;if(!d.transcript||!d.answer){sayStatus(s,'No se detectó voz. Volviendo a escuchar…');return;}remember(s,'user',d.transcript);await speak(s,d.answer);}catch(e){if(onAir(s)){s.micBlocked=true;sayStatus(s,'No se pudo procesar la intervención: '+e.message,true);}}finally{if(onAir(s)){s.busy=false;updateButtons();if(!s.speaking&&!s.micBlocked)scheduleListening(s,500);}}}
function finishRecording(){const r=recorder;if(!r||r.stopping)return;if(!r.started){recordingFailed(r,'Espera a que aparezca Escuchando antes de terminar.');return;}clearTimeout(recordingTimer);r.stopping=true;stopMeter(r);r.s.busy=true;sayStatus(r.s,'Enviando voz a OpenAI…');r.endTimer=setTimeout(()=>recordingFailed(r,'La grabación no terminó. Intenta nuevamente.'),6000);try{if(r.media.state!=='inactive')r.media.stop();else recordingFailed(r,'La captura ya se detuvo.');}catch{recordingFailed(r,'No se pudo terminar la grabación.');}}
async function recordVoice(s){if(!onAir(s)||s.micBlocked||!s.ready||!s.openingSent||s.speaking||s.busy||recorder)return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){sayStatus(s,'El navegador no admite grabación de audio.',true);return;}prepareAudioFromGesture();let stream,r;try{stream=preparedAudio();if(!alive(s))return;const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported(x));const media=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000});r={s,media,stream,chunks:[],size:0,cancelled:false,started:false,capturing:false,stopping:false,sampleSeen:false,chunkCount:0,meter:null};recorder=r;s.video.muted=true;stream.getAudioTracks().forEach(t=>{t.enabled=true;});sayStatus(s,'Preparando micrófono…');media.onstart=()=>{if(recorder!==r||r.cancelled)return;r.started=true;markVoiceReady(r);};media.ondataavailable=e=>{if(recorder!==r||r.cancelled||!e.data.size)return;r.chunks.push(e.data);r.size+=e.data.size;if(r.size>5000000){if(r.heardVoice)finishRecording();else restartQuietCapture(r);return;}if(!r.stopping){r.chunkCount++;markVoiceReady(r);}};media.onerror=()=>recordingFailed(r,'No se pudo grabar. Vuelve a abrir el micrófono.');media.onstop=async()=>{if(recorder!==r||r.cancelled)return;clearTimeout(r.endTimer);releaseRecording(r);recorder=null;if(!alive(s))return;if(!r.stopping){s.busy=false;sayStatus(s,'La grabación se interrumpió. Intenta nuevamente.',true);return;}try{const type=String(media.mimeType||r.chunks[0]?.type||mime||'').split(';')[0];if(!['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(type)||r.size<100)throw Error('Grabación vacía o incompatible.');const blob=new Blob(r.chunks,{type});await sendTurn(s,{audio:await asBase64(blob),mime:type});}catch(e){if(alive(s)){s.busy=false;sayStatus(s,e.message||'Error al preparar audio.',true);}}};startMeter(r);media.start(250);r.readyTimer=setTimeout(()=>{if(recorder===r&&!r.capturing&&!r.stopping)recordingFailed(r,'El micrófono no confirmó captura. Reintenta.');},8000);recordingTimer=setTimeout(()=>{if(recorder!==r)return;if(r.heardVoice)finishRecording();else restartQuietCapture(r);},120000);}catch(e){if(r&&recorder===r)recordingFailed(r,e.message||'No se pudo abrir el micrófono.');else if(onAir(s)){if(stream&&stream===micReserve)stream.getAudioTracks().forEach(t=>{t.enabled=false;});s.video.muted=false;s.busy=false;s.micBlocked=true;sayStatus(s,e.message||'No se pudo abrir el micrófono.',true);}}}
function restartQuietCapture(r){if(recorder!==r)return;const s=r.s;cancelRecording();if(onAir(s)&&!s.micBlocked){s.busy=false;scheduleListening(s,100);}}
toggleMic=async function(){const s=live;if(!onAir(s))return;if(s.micBlocked){if(!micReady()&&!(await prepareMic(true)))return;if(!onAir(s))return;s.micBlocked=false;sayStatus(s,'Escucha automática habilitada');scheduleListening(s,0);}else{s.micBlocked=true;clearTimeout(autoListenTimer);if(recorder&&!recorder.stopping)cancelRecording();sayStatus(s,'Micrófono bloqueado');}};
$('ecoEndTurn').onclick=()=>{if(recorder&&!recorder.stopping)finishRecording();};
updateMic=function(){const button=$('micToggle'),label=$('ecoMicLabel'),state=$('micState'),hint=$('ecoMicHint'),panel=$('ecoMicPanel'),end=$('ecoEndTurn'),s=live,r=recorder;panel.hidden=!onAir(s);end.hidden=true;if(!onAir(s)){button.disabled=true;return;}let phase='idle',title=s.micBlocked?'Activar escucha automática':'Bloquear micrófono',detail=s.micBlocked?'Micrófono bloqueado':'Escucha automática',help='Al terminar el avatar, se abre solo el micrófono.';if(s.speaking){phase='speaking';detail='Conductora hablando';help='El micrófono permanece cerrado.';}else if(r?.stopping||s.busy&&s.ready){phase='processing';detail='Preparando respuesta con OpenAI';help='La conductora responderá automáticamente.';}else if(r){phase='listening';detail=r.heardVoice?'Escuchando intervención…':r.capturing?'Escuchando · esperando voz':'Preparando micrófono…';help='Responderá después de 2 segundos de silencio.';end.hidden=!r.capturing;}else if(!s.ready||!s.openingSent){phase='processing';detail='Preparando salida al aire';help='La apertura comenzará automáticamente.';}if(s.micBlocked&&phase==='idle')detail='Micrófono bloqueado';button.disabled=false;button.dataset.state=s.micBlocked?'idle':phase;button.setAttribute('aria-pressed',String(s.micBlocked));label.textContent=title;state.textContent=detail;hint.textContent=help;if(phase!=='listening')paintMeter();};
$('micToggle').onclick=toggleMic;
$('openProjection').addEventListener('click',()=>{const p=popup;if(p&&!p.closed&&!p.__ecoCloseBound){p.__ecoCloseBound=true;p.addEventListener('beforeunload',()=>{dispose();activeId=null;});}});
window.addEventListener('beforeunload',dispose);
updateButtons();
// Solicitar solo el micrófono al cargar. No grabar ni iniciar LiveAvatar.
showPreparation();prepareMic().catch(()=>{});connectMotor().catch(()=>{});
window.addEventListener('beforeunload',()=>{releaseReserve();try{gestureAudioContext?.close()?.catch(()=>{});}catch{}});
})();
