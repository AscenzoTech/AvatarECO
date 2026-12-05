/* AvatarECO: WebRTC GPT-Live -> PCM24k -> LiveAvatar LITE; una fuente audible. */
(function(){
'use strict';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function deadline(p,ms,label){let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(label)),ms);})]).finally(()=>clearTimeout(t));}
function baseUrl(){
 const v=new URL(location.href).searchParams.get('liveBackend');
 if(v){const u=new URL(v);if(u.protocol!=='https:')throw Error('El motor requiere HTTPS');return u.origin;}
 return location.hostname==='avatereco-live.onrender.com'?location.origin:'https://avatereco-live.onrender.com';
}
async function post(base,path,body,signal){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal});const d=await r.json();if(!r.ok)throw Error(d.error+(d.upstreamStatus?' (HTTP '+d.upstreamStatus+')':''));return d;}
function encode(bytes){let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return btoa(s);}
class EcoLiveBridge{
 constructor({base,context,mic,audioContext,onEvent,onError}){
  Object.assign(this,{base,context,mic,ctx:audioContext,onEvent,onError});this.media=new MediaStream();this.abort=new AbortController();this.closed=false;this.events=new Map();this.speaking=false;this.suppressed=false;this.lastUser=0;this.audioRoute='pending';this.voiceEpoch=0;this.voiceToken=null;
 }
 emit(type,data){this.onEvent?.(type,data);}
 send(type,data={}){if(this.ws?.readyState===1&&this.ws.bufferedAmount<512000){this.ws.send(JSON.stringify({type,voiceToken:this.voiceToken,...data}));return true;}return false;}
 fail(e){if(this.closed||this.failed)return;this.failed=true;this.onError?.(e instanceof Error?e:Error(String(e)));void this.stop().catch(()=>{});}
 async prepare(options={}){
  this.mode=options.mode==='santa'?'santa':'event';
  const start=performance.now(), d=await post(this.base,'/api/live/prepare',options,this.abort.signal);
  this.handle=d.handle;if(this.closed){await post(this.base,'/api/live/stop',{handle:d.handle}).catch(()=>{});throw Error('Preparación cancelada');}
  const u=new URL(this.base);u.protocol='wss:';u.pathname='/api/avatar/ws';u.searchParams.set('handle',this.handle);
  const ws=this.ws=new WebSocket(u);
  await deadline(new Promise((resolve,reject)=>{
   ws.onmessage=async ev=>{if(this.closed)return;try{const m=JSON.parse(ev.data);
    if(m.type==='avatar_media'){await this.connectRoom(m);return;}
    if(m.type==='avatar_ready'){this.ready=true;this.emit('prepared',{ms:performance.now()-start});resolve();return;}
    if(m.type==='avatar_error'){throw Error('LiveAvatar: '+m.reason);}
    if(m.type==='santa_ending'&&this.mode==='santa'){this.emit('santaEnding',m);return;}
    if(m.type==='santa_expired'&&this.mode==='santa'){this.emit('santaExpired',m);return;}
    if(m.type==='voice_error'){if(!m.voiceToken||m.voiceToken===this.voiceToken)this.emit('voiceError',{reason:m.reason});return;}
    if(['avatar_speak_start','avatar_speak_end','avatar_interrupted','audio_first_pcm','audio_stats','bridge_backpressure'].includes(m.type)&&(!this.voiceToken||(m.voiceToken&&m.voiceToken!==this.voiceToken)))return;
    if(m.type==='bridge_backpressure'){this.emit('voiceError',{reason:'El puente de audio perdió continuidad. La intervención se detendrá.'});return;}
    if(m.type==='avatar_speak_start'){this.speaking=true;this.playingId=m.utterance;this.emit('speakStart',m);}
    if(m.type==='avatar_speak_end'){if(this.playingId&&m.utterance&&m.utterance!==this.playingId)return;this.speaking=false;this.audioPending=false;this.emit('speakEnd',m);}
    if(m.type==='avatar_interrupted'){this.emit('interrupted',m);}
    if(m.type==='audio_first_pcm')this.emit('firstPCM',{});
    if(m.type==='audio_stats')this.emit('audioStats',m);
    if(m.type==='avatar_stage')this.emit('stage',m);
   }catch(e){reject(e);this.fail(e);}};
   ws.onclose=()=>{if(!this.closed){const e=Error('Conexión audiovisual cerrada');reject(e);this.fail(e);}};
   ws.onerror=()=>{const e=Error('Error en canal audiovisual');reject(e);this.fail(e);};
  }),65000,'LiveAvatar no confirmó preparación');
  return this;
 }
 async connectRoom(m){
  const sdk=await import('https://esm.sh/livekit-client@2.26.1?bundle');if(this.closed)return;
  const room=this.room=new sdk.Room({adaptiveStream:false,dynacast:false});
  const add=track=>{if(this.closed||!track?.mediaStreamTrack)return;const t=track.mediaStreamTrack;if(!this.media.getTracks().some(x=>x.id===t.id)){for(const old of this.media.getTracks().filter(x=>x.kind===t.kind))this.media.removeTrack(old);this.media.addTrack(t);}};
  room.on(sdk.RoomEvent.TrackSubscribed,add);
  room.on(sdk.RoomEvent.TrackUnsubscribed,track=>{const t=track.mediaStreamTrack;if(t)this.media.removeTrack(t);});
  room.on(sdk.RoomEvent.Disconnected,()=>{if(!this.closed)this.fail(Error('LiveKit desconectado'));});
  await room.connect(m.url,m.token,{autoSubscribe:true});
  if(this.closed){await room.disconnect();return;}
  for(const p of room.remoteParticipants.values())for(const pub of p.trackPublications.values())if(pub.track)add(pub.track);
  const start=performance.now();while(!this.closed&&(!this.media.getVideoTracks().length||!this.media.getAudioTracks().length)&&performance.now()-start<25000)await sleep(100);
  if(this.closed)return;
  if(!this.media.getVideoTracks().length||!this.media.getAudioTracks().length)throw Error('LiveKit no entregó ambas pistas');
  this.send('media_ready',{ok:true});
 }
 attach(video){if(this.closed)throw Error('Sesión cerrada');this.outputVideo=video;let media=this.media;const track=this.media.getAudioTracks()[0];if(track&&this.ctx?.state==='running'){if(this.gainTrack!==track){for(const n of this.gainNodes||[])try{n.disconnect();}catch{};const source=this.ctx.createMediaStreamSource(new MediaStream([track])),gain=this.ctx.createGain(),compressor=this.ctx.createDynamicsCompressor(),dest=this.ctx.createMediaStreamDestination();gain.gain.value=1.8;compressor.threshold.value=-5;compressor.knee.value=3;compressor.ratio.value=16;compressor.attack.value=.003;compressor.release.value=.12;source.connect(gain);gain.connect(compressor);compressor.connect(dest);this.gainNodes=[source,gain,compressor];this.gainTrack=track;this.gainStream=dest.stream;}media=new MediaStream([...this.media.getVideoTracks(),...this.gainStream.getAudioTracks()]);}video.srcObject=media;video.playsInline=true;video.setAttribute('playsinline','');return Promise.resolve();}
 // GPT-Live needs a running input timeline, even for an opening without a caller.
 makeSilentInput(){
  const dest=this.ctx.createMediaStreamDestination(),source=this.ctx.createConstantSource();
  source.offset.value=0;source.connect(dest);source.start();
  this.silentInput={source,dest};return dest.stream;
 }
 releaseSilentInput(){const s=this.silentInput;this.silentInput=null;if(!s)return;try{s.source.stop();s.source.disconnect();}catch{}for(const t of s.dest.stream.getTracks())t.stop();}
 async begin(opening,context,scripted=false,options={}){
  if(this.closed||!this.ready||this.pc)throw Error('Sesión no preparada o ya iniciada');
  if(!this.ctx)throw Error('El navegador no admite AudioContext');
  await this.ctx.resume();if(this.ctx.state!=='running')throw Error('Activa el sonido del navegador');
  if(this.closed)throw Error('Sesión cerrada');
  const epoch=++this.voiceEpoch, token=this.voiceToken=crypto.randomUUID();this.voiceAbort=new AbortController();this.audioRoute='pending';this.speaking=false;this.audioPending=false;this.suppressed=false;this.lastUser=0;
  const valid=()=>!this.closed&&this.voiceEpoch===epoch;
  const pc=this.pc=new RTCPeerConnection();const ch=this.ch=pc.createDataChannel('oai-events');let started=false;
  ch.onmessage=ev=>{if(!valid())return;try{const m=JSON.parse(ev.data);if(m.type==='session.started'){started=true;this.emit('voiceReady',{});}else if(m.type==='session.input_transcript.delta'){
   const first=performance.now()-this.lastUser>900;this.lastUser=performance.now();
   // GPT-Live owns turn-taking. A transcript fragment alone is not proof of interruption.
   this.emit('transcript',{role:'user',delta:m.delta,start:m.start_ms,end:m.end_ms});
  }else if(m.type==='session.output_transcript.delta'){this.suppressed=false;this.emit('transcript',{role:'assistant',delta:m.delta,start:m.start_ms,end:m.end_ms});}
  else if(m.type==='session.closed')this.emit('voiceError',{reason:'OpenAI cerró la intervención'});
  else if(m.type==='error')this.emit('voiceError',{reason:m.error?.message||'Error GPT-Live'});else if(m.type==='session.usage.updated')this.emit('usage',m);
  }catch(e){if(valid())this.emit('voiceError',{reason:e.message});}};
  ch.onclose=()=>{if(valid())this.emit('voiceError',{reason:'Canal GPT-Live cerrado'});};
  pc.onconnectionstatechange=()=>{if(valid()&&['failed','closed'].includes(pc.connectionState))this.emit('voiceError',{reason:'WebRTC GPT-Live desconectado'});};
  pc.ontrack=e=>{if(valid()&&e.track.kind==='audio'&&this.audioRoute==='browser')this.capture(e.track);};
  // Play confirma la conexión antes de habilitar la captura; beginOpening habilita después.
  if(scripted){const stream=this.makeSilentInput();for(const t of stream.getAudioTracks()){t.enabled=true;pc.addTrack(t,stream);}}else{for(const t of this.mic.getAudioTracks()){t.enabled=false;pc.addTrack(t,this.mic);}}
  const start=performance.now();await pc.setLocalDescription(await pc.createOffer());
  if(pc.iceGatheringState!=='complete')await deadline(new Promise(resolve=>{const f=()=>{if(pc.iceGatheringState==='complete'){pc.removeEventListener('icegatheringstatechange',f);resolve();}};pc.addEventListener('icegatheringstatechange',f);}),10000,'No se completó la conexión de red (ICE)');
  if(!valid())throw Error('Intervención cancelada');
  const d=await post(this.base,'/api/live/start',{handle:this.handle,voiceToken:token,sdp:pc.localDescription.sdp,instructions:context||this.context,opening,scripted,...(this.mode==='santa'?{demoData:options.demoData}:{} )},this.voiceAbort.signal);
  if(!valid())throw Error('Intervención cancelada');
  this.audioRoute=d.audioRoute||'browser';if(this.audioRoute==='browser')await this.ctx.audioWorklet.addModule(new URL('avatar-pcm-worklet.js?v=0.2.4',document.baseURI));
  await pc.setRemoteDescription({type:'answer',sdp:d.sdp});
  await deadline((async()=>{while(valid()&&!started)await sleep(50);if(!valid())throw Error('Intervención cancelada');})(),18000,'GPT-Live no confirmó el inicio');
  this.emit('connected',{ms:performance.now()-start,negotiationMs:d.negotiationMs,audioRoute:this.audioRoute,expiresAt:d.expiresAt,remainingMs:d.remainingMs});
 }
 capture(track){
  const source=this.source=this.ctx.createMediaStreamSource(new MediaStream([track]));
  const node=this.pcm=new AudioWorkletNode(this.ctx,'eco-pcm',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
  const zero=this.zero=this.ctx.createGain();zero.gain.value=0;source.connect(node);node.connect(zero);zero.connect(this.ctx.destination);
  let lastAudio=0,inUtterance=false;const epoch=this.voiceEpoch;
  node.port.onmessage=e=>{if(this.closed||this.voiceEpoch!==epoch||!this.voiceToken)return;const m=e.data;const n=performance.now();
   if(this.suppressed){inUtterance=false;return;}
   if(m.level>.002){if(!inUtterance){inUtterance=true;this.audioPending=true;this.emit('firstPCM',{});}lastAudio=n;}
   if(inUtterance&&n-lastAudio<3000){if(!this.send('pcm',{audio:encode(new Uint8Array(m.pcm))}))this.fail(Error('Conexión de audio saturada'));}
   else if(inUtterance){inUtterance=false;this.send('end');}
  };
 }
 mute(muted){for(const t of this.mic?.getAudioTracks()||[])t.enabled=!muted;this.send('listening',{on:!muted});}
 requestSantaFarewell(){if(this.mode!=='santa'||this.ch?.readyState!=='open')return false;try{this.ch.send(JSON.stringify({type:'session.instructions.append',event_id:crypto.randomUUID(),delegation_id:null,content:'La llamada está por terminar. Despídete ahora brevemente usando el nombre ficticio y agradeciendo a Embotelladora de Colima. Desea feliz Navidad, sin preguntas nuevas.'}));return true;}catch{return false;}}
 silenceOutput(){if(this.outputVideo)this.outputVideo.muted=true;}
 async stopVoice({localOnly=false}={}){
  this.silenceOutput();const token=this.voiceToken;this.voiceEpoch++;this.voiceAbort?.abort();this.mute(true);this.voiceToken=null;
  const ch=this.ch,pc=this.pc;this.ch=null;this.pc=null;this.releaseSilentInput();
  try{if(ch?.readyState==='open')ch.send(JSON.stringify({type:'session.close'}));}catch{}
  try{pc?.close();}catch{}
  if(this.pcm)this.pcm.port.onmessage=null;
  for(const n of [this.source,this.pcm,this.zero])try{n?.disconnect();}catch{}
  this.source=this.pcm=this.zero=null;this.audioRoute='pending';this.speaking=false;this.playingId=null;this.audioPending=false;this.suppressed=false;
  if(!localOnly&&this.handle&&token)await post(this.base,'/api/live/voice-stop',{handle:this.handle,voiceToken:token},AbortSignal.timeout(14000));
 }
 async stop(){
  if(this.mode==='santa'){
   if(this.santaStopTask)return this.santaStopTask;this.closed=true;this.abort.abort();this.silenceOutput();
   this.santaStopTask=(async()=>{try{await this.stopVoice({localOnly:true});if(this.handle)await post(this.base,'/api/live/stop',{handle:this.handle},AbortSignal.timeout(35000));}finally{for(const n of this.gainNodes||[])try{n?.disconnect();}catch{}for(const t of this.gainStream?.getTracks()||[])t.stop();try{this.ws?.close();}catch{}try{await this.room?.disconnect();}catch{}}})();return this.santaStopTask;
  }
  if(this.closed)return;this.closed=true;this.abort.abort();try{await this.stopVoice();}catch{}
  for(const n of this.gainNodes||[])try{n?.disconnect();}catch{}
  for(const t of this.gainStream?.getTracks()||[])t.stop();
  try{this.ws?.close();}catch{}
  try{await this.room?.disconnect();}catch{}
  if(this.handle)await post(this.base,'/api/live/stop',{handle:this.handle}).catch(()=>{});
 }
}
window.EcoLiveBridge=EcoLiveBridge;window.ecoLiveBase=baseUrl;
})();