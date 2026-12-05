'use strict';
const {randomUUID}=require('node:crypto');
const URL_BASE='https://api.liveavatar.com/v1/sessions';
function avatarConfigured(env){return !!String(env.LIVEAVATAR_API_KEY||'').trim()&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(env.AVATAR_ECO_ID||'').trim());}
function createAvatar({env,WS,send,onReady,onEnd,onFailure,maxSeconds,fetcher=fetch}){
 let socket=null,id=null,closing=false,started=false,mediaReady=false,controlReady=false,stopping=false,utterance=null,pcm=Buffer.alloc(0),first=true,heartbeat=null,stopTask=null,stage='token';
 let tailTimer=null,clearWait=null,audioSent=false,desiredListening=false,voiceToken=null;const utteranceOwners=new Map();
 function stopRemote(){
  if(!id||stopTask)return stopTask;
  stopTask=fetcher(URL_BASE+'/stop',{method:'POST',headers:{'X-API-KEY':env.LIVEAVATAR_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({session_id:id,reason:'USER_CLOSED'}),signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)console.warn('LiveAvatar stop HTTP',r.status);}).catch(()=>console.warn('LiveAvatar stop not confirmed'));
  return stopTask;
 }
 function close(){closing=true;clearTimeout(tailTimer);tailTimer=null;settleClear(false);clearInterval(heartbeat);try{if(socket?.readyState<2)socket.close();}catch(_){}if(id&&!stopping)return stopRemote();return stopTask;}
 function report(stage){console.info('[LiveAvatar LITE] '+stage);send('avatar_stage',{stage});}
 function fail(stage='control-error'){if(closing)return;report(stage);close();onFailure(stage);}
 function command(type,extra={}){if(closing||!controlReady||socket?.readyState!==1)return false;try{socket.send(JSON.stringify({type,event_id:randomUUID(),...extra}));return true;}catch(_){fail();return false;}}
 function settleClear(ok){if(!clearWait)return;const w=clearWait;clearWait=null;clearTimeout(w.timer);w.resolve(ok);}
 function setVoiceToken(token){voiceToken=token;desiredListening=false;}
 function setListening(on){desiredListening=!!on;if(!audioSent&&!utterance&&!clearWait)command(on?'agent.start_listening':'agent.stop_listening');}
 function announce(){if(!closing&&controlReady&&mediaReady)onReady();}
 async function start(){
  try{
   report('token-request');
   const tokenRes=await fetcher(URL_BASE+'/token',{method:'POST',headers:{'X-API-KEY':env.LIVEAVATAR_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({mode:'LITE',avatar_id:String(env.AVATAR_ECO_ID).trim(),video_settings:{quality:'medium',encoding:'H264'}}),signal:AbortSignal.timeout(18000)});
   if(!tokenRes.ok){fail('token-http-'+tokenRes.status);return;}
   const td=(await tokenRes.json()).data;
   if(!td?.session_token||!td?.session_id)throw Error('token incompleto');id=td.session_id;if(closing){void stopRemote();return;}
   report('token-ok');stage='start';stopping=true; // Si el cliente cierra durante start, detener cuando la petición concluya.
   let data;
   try{
    const r=await fetcher(URL_BASE+'/start',{method:'POST',headers:{Authorization:'Bearer '+td.session_token},signal:AbortSignal.timeout(20000)});
    if(!r.ok){fail('start-http-'+r.status);return;}data=(await r.json()).data;
   }finally{stopping=false;if(closing)void stopRemote();}
   if(closing)return;
   if(!data?.livekit_url||!data?.livekit_client_token||!data?.ws_url){fail('start-incomplete');return;}started=true;stage='control';report('start-ok');
   if(new URL(data.ws_url).protocol!=='wss:'||new URL(data.livekit_url).protocol!=='wss:')throw Error('URL inválida');
   socket=new WS(data.ws_url,{handshakeTimeout:15000,perMessageDeflate:false,maxPayload:1024*1024});
   socket.on('open',()=>report('control-open'));socket.on('error',()=>fail('control-error'));socket.on('close',()=>{if(!closing)fail('control-closed');});
   socket.on('message',raw=>{if(closing)return;try{
    const e=JSON.parse(raw.toString());
    if(e.type==='session.state_updated'&&e.state==='connected'&&!controlReady){controlReady=true;report('control-connected');heartbeat=setInterval(()=>command('session.keep_alive'),120000);announce();}
    else if(e.type==='agent.speak_started'){const owner=utteranceOwners.get(e.source_event_id);if(owner&&owner===voiceToken&&!clearWait)send('avatar_speak_start',{utterance:e.source_event_id,voiceToken:owner});}
    else if(e.type==='agent.speak_ended'){const owner=utteranceOwners.get(e.source_event_id);if(owner&&owner===voiceToken&&!clearWait){if(e.source_event_id!==utterance)utteranceOwners.delete(e.source_event_id);onEnd({utterance:e.source_event_id,voiceToken:owner});if(!utterance&&!utteranceOwners.size){audioSent=false;if(desiredListening)command('agent.start_listening');}}}
    else if(e.type==='agent.speak_interrupted'){const owner=utteranceOwners.get(e.source_event_id);utteranceOwners.delete(e.source_event_id);if(owner&&owner===voiceToken&&!clearWait)onEnd({interrupted:true,utterance:e.source_event_id,voiceToken:owner});}
    else if(e.type==='agent.audio_buffer_cleared'){if(clearWait&&e.source_event_id===clearWait.id){console.info('[LiveAvatar] vaciado confirmado');audioSent=false;utteranceOwners.clear();settleClear(true);}send('avatar_interrupted',{voiceToken});}
    else if(e.type==='warning'){console.warn('[LiveAvatar] aviso',e.warning?.type||'sin tipo');}
    else if(e.type==='error')fail('provider-error');
   }catch(_){fail();}});
   send('avatar_media',{url:data.livekit_url,token:data.livekit_client_token});
  }catch(e){fail(stage+'-exception');}
 }
 function sendChunk(chunk){
  if(!utterance||!chunk.length)return true;
  if(socket?.bufferedAmount>512000){console.warn('[LiveAvatar] cola de salida saturada');return false;}
  utteranceOwners.set(utterance,voiceToken);audioSent=true;first=false;
  return command('agent.speak',{event_id:utterance,audio:chunk.toString('base64')});
 }
 function flush(){clearTimeout(tailTimer);tailTimer=null;if(!pcm.length)return true;const chunk=pcm;pcm=Buffer.alloc(0);return sendChunk(chunk);}
 function push(encoded){
  if(closing||!controlReady||!mediaReady||clearWait||!voiceToken)return false;
  if(!utterance){utterance=randomUUID();first=true;pcm=Buffer.alloc(0);}
  const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length%2)return false;
  pcm=Buffer.concat([pcm,bytes]);clearTimeout(tailTimer);
  // 600 ms prebuffer, then 400 ms: the one-second previous threshold exhausted the initial lead.
  while(pcm.length>=(first?28800:19200)){const len=first?28800:19200;const chunk=pcm.subarray(0,len);pcm=pcm.subarray(len);if(!sendChunk(chunk))return false;}
  if(pcm.length){tailTimer=setTimeout(()=>{if(!flush()&&!closing)fail('audio-backpressure');},350);tailTimer.unref?.();}
  return true;
 }
 function end(){if(!utterance)return false;const id=utterance;if(!flush())return false;utterance=null;first=true;return command('agent.speak_end',{event_id:id});}
 function discard(){clearTimeout(tailTimer);tailTimer=null;utterance=null;pcm=Buffer.alloc(0);first=true;desiredListening=false;utteranceOwners.clear();}
 function interrupt(){discard();audioSent=false;return command('agent.interrupt');}
 function interruptConfirmed(){
  if(clearWait)return clearWait.promise;discard();voiceToken=null;
  if(!audioSent)return Promise.resolve(true);
  const id=randomUUID();let resolve;const promise=new Promise(r=>resolve=r);
  const timer=setTimeout(()=>{console.warn('[LiveAvatar] vaciado sin confirmación');settleClear(false);},3500);timer.unref?.();
  clearWait={id,promise,resolve,timer};
  if(!command('agent.interrupt',{event_id:id}))settleClear(false);
  return promise;
 }
 return {start,close,command,push,end,interrupt,interruptConfirmed,setVoiceToken,setListening,get ready(){return !closing&&controlReady&&mediaReady;},get closed(){return closing;},media(ok,reason){if(!ok){const r=['sdk','room','video','audio','timeout','disconnected'].includes(reason)?reason:'unknown';fail('browser-'+r);return;}if(!mediaReady){mediaReady=true;report('media-ready');announce();}}};
}
module.exports={avatarConfigured,createAvatar};
