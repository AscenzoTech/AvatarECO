'use strict';
const {randomUUID}=require('node:crypto');
const URL_BASE='https://api.liveavatar.com/v1/sessions';
function avatarConfigured(env){return !!String(env.LIVEAVATAR_API_KEY||'').trim()&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(env.AVATAR_ECO_ID||'').trim());}
function createAvatar({env,WS,send,onReady,onEnd,onFailure,maxSeconds,fetcher=fetch}){
 let socket=null,id=null,closing=false,started=false,mediaReady=false,controlReady=false,stopping=false,utterance=null,playing=new Set(),pcm=Buffer.alloc(0),first=true,heartbeat=null,stopTask=null,stage='token';
 function stopRemote(){
  if(!id||stopTask)return stopTask;
  stopTask=fetcher(URL_BASE+'/stop',{method:'POST',headers:{'X-API-KEY':env.LIVEAVATAR_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({session_id:id,reason:'USER_CLOSED'}),signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)console.warn('LiveAvatar stop HTTP',r.status);}).catch(()=>console.warn('LiveAvatar stop not confirmed'));
  return stopTask;
 }
 function close(){closing=true;clearInterval(heartbeat);try{if(socket?.readyState<2)socket.close();}catch(_){}if(id&&!stopping)void stopRemote();}
 function report(stage){console.info('[LiveAvatar LITE] '+stage);send('avatar_stage',{stage});}
 function fail(stage='control-error'){if(closing)return;report(stage);close();onFailure(stage);}
 function command(type,extra={}){if(closing||!controlReady||socket?.readyState!==1)return false;try{socket.send(JSON.stringify({type,event_id:randomUUID(),...extra}));return true;}catch(_){fail();return false;}}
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
    else if(e.type==='agent.speak_started'){send('avatar_speak_start',{utterance:e.source_event_id});}
    else if(e.type==='agent.speak_ended'){playing.delete(e.source_event_id);onEnd({utterance:e.source_event_id});}
    else if(e.type==='agent.speak_interrupted'){playing.delete(e.source_event_id);onEnd({interrupted:true,utterance:e.source_event_id});}
    else if(e.type==='agent.audio_buffer_cleared'){send('avatar_interrupted');}
    else if(e.type==='error')fail('provider-error');
   }catch(_){fail();}});
   send('avatar_media',{url:data.livekit_url,token:data.livekit_client_token});
  }catch(e){fail(stage+'-exception');}
 }
 function push(encoded){
  if(closing||!controlReady||!mediaReady)return false;
  if(!utterance){utterance=randomUUID();playing.add(utterance);first=true;pcm=Buffer.alloc(0);}
  pcm=Buffer.concat([pcm,Buffer.from(encoded,'base64')]);
  while(pcm.length>=(first?28800:48000)){const len=first?28800:48000;const chunk=pcm.subarray(0,len);pcm=pcm.subarray(len);first=false;if(!command('agent.speak',{event_id:utterance,audio:chunk.toString('base64')}))return false;}
  return true;
 }
 function end(){if(!utterance)return false;const id=utterance;if(pcm.length&&!command('agent.speak',{event_id:id,audio:pcm.toString('base64')}))return false;pcm=Buffer.alloc(0);utterance=null;first=true;return command('agent.speak_end');}
 function interrupt(){utterance=null;pcm=Buffer.alloc(0);first=true;playing.clear();return command('agent.interrupt');}
 return {start,close,command,push,end,interrupt,get ready(){return !closing&&controlReady&&mediaReady;},get closed(){return closing;},media(ok,reason){if(!ok){const r=['sdk','room','video','audio','timeout','disconnected'].includes(reason)?reason:'unknown';fail('browser-'+r);return;}if(!mediaReady){mediaReady=true;report('media-ready');announce();}}};
}
module.exports={avatarConfigured,createAvatar};
