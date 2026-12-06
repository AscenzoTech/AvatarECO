'use strict';
// AvatarECO: motor independiente de ensayo. Ninguna clave privada se envía al navegador.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {WebSocketServer,WebSocket}=require('ws');
const {createAvatar,avatarConfigured}=require('./avatar-lite.cjs');
const {createDirectAudio}=require('./direct-audio.cjs');
const {SANTA_ID,FAREWELL,GREETING,duration,demoData,buildSantaPrompt,santaVoice,validateSantaVoice,provisionSantaVoice}=require('./santa.cjs');
const VERSION='0.3.15-gpt-live-lite';
const santaEnv=()=>({...process.env,AVATAR_ECO_ID:process.env.AVATAR_SANTA_ID||SANTA_ID});
const santaClosings=new Map();let santaRequests=[];
const OPENAI='https://api.openai.com/v1/live/sessions';
const MODEL='gpt-live-1.1';
const ORIGIN='https://ascenzotech.github.io';
const allowedOrigins=new Set([ORIGIN,process.env.RENDER_EXTERNAL_URL,process.env.PUBLIC_BASE_URL].filter(Boolean).map(x=>new URL(x).origin));
const staticFiles=new Map([['/','index.html'],['/index.html','index.html'],['/avatar-live.js','avatar-live.js'],['/avatar-live-bridge.js','avatar-live-bridge.js'],['/avatar-pcm-worklet.js','avatar-pcm-worklet.js'],['/navidad-eco.js','navidad-eco.js'],['/navidad-audio.js','navidad-audio.js'],['/navidad-pitch-worklet.js','navidad-pitch-worklet.js'],['/navidad-eco.css','navidad-eco.css'],['/navidad/','navidad/index.html'],['/navidad/index.html','navidad/index.html']]);
const ROOT=path.resolve(__dirname,'..');
const MAX_SECONDS=Math.min(86400,Math.max(0,Number(process.env.MAX_SESSION_SECONDS)||0));
const MAX_SESSIONS=Math.min(100,Math.max(0,Number(process.env.MAX_ACTIVE_SESSIONS)||0));
const active=new Map();
const now=()=>Date.now();
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function cors(req,res){const o=req.headers.origin;if(o&&!allowedOrigins.has(o))return false;if(o){res.setHeader('Access-Control-Allow-Origin',o);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');}return true;}
async function json(req){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>512000)throw Object.assign(Error('Solicitud demasiado grande'),{status:413});}try{return JSON.parse(raw);}catch{throw Object.assign(Error('JSON inválido'),{status:400});}}
async function hangup(id){if(!id||!process.env.OPENAI_API_KEY)return;try{const r=await fetch(OPENAI+'/'+encodeURIComponent(id)+'/hangup',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY},signal:AbortSignal.timeout(7000)});if(!r.ok)console.warn('GPT-Live hangup HTTP',r.status);}catch(e){console.warn('GPT-Live hangup no confirmado',e.message);}}
async function stopVoice(item,token,closingEvent=false){
 if(!item)return false;
 if(token){item.cancelledTokens??=new Set();item.cancelledTokens.add(token);if(item.cancelledTokens.size>128)item.cancelledTokens.delete(item.cancelledTokens.values().next().value);}
 if(item.voiceCloseTask&&(!token||token===item.closingVoiceToken))return item.voiceCloseTask;
 if(!item.voiceToken||(token&&item.voiceToken!==token))return false;
 const id=item.id,side=item.sideband;item.closingVoiceToken=item.voiceToken;item.voiceToken=null;item.id=null;item.starting=false;item.audioRoute=null;
 clearTimeout(item.voiceTimer);item.voiceTimer=null;item.directAudio?.stop();item.directAudio=null;item.sideband=null;
 try{side?.close();}catch{}
 item.voiceClosing=true;
 const task=(async()=>{let cleared=true;const closeModel=hangup(id);if(!closingEvent){if(item.avatar?.interruptConfirmed)cleared=await item.avatar.interruptConfirmed();else item.avatar?.interrupt();if(cleared)item.avatar?.command('agent.stop_listening');}await closeModel;if(!cleared)throw Object.assign(Error('LiveAvatar no confirmó el vaciado de audio'),{status:502});return true;})();
 item.voiceCloseTask=task;try{return await task;}finally{if(item.voiceCloseTask===task){item.voiceClosing=false;item.voiceCloseTask=null;item.closingVoiceToken=null;}}
}
async function stop(handle){if(santaClosings.has(handle))return santaClosings.get(handle);const item=active.get(handle);if(!item)return false;active.delete(handle);clearTimeout(item.timer);clearTimeout(item.santaSetupTimer);clearTimeout(item.santaWarningTimer);clearTimeout(item.santaHardTimer);const task=stopVoice(item,null,true);if(item.mode==='santa'){const closing=(async()=>{try{item.avatar?.close();item.ws?.close(1000,'Llamada finalizada');await task.catch(e=>console.warn('[Audio] cierre de Santa:',e.message));await item.avatarStartTask;await item.avatar?.close();return true;}finally{santaClosings.delete(handle);}})();santaClosings.set(handle,closing);return closing;}try{item.avatar?.close();item.ws?.close(1000,'Evento finalizado');}catch{}await task.catch(e=>console.warn('[Audio] cierre del evento:',e.message));return true;}
function health(){return {ok:true,version:VERSION,model:MODEL,avatar:'LITE',configured:{openai:!!process.env.OPENAI_API_KEY,liveavatar:avatarConfigured(process.env)},activeSessions:active.size,maxActiveSessions:MAX_SESSIONS,maxSessionSeconds:MAX_SECONDS,bridge:'webrtc-sideband-pcm-direct',browserFallback:true,santaDemo:avatarConfigured(santaEnv())&&!!process.env.OPENAI_API_KEY};}
async function attachDirect(item,handle,token){
 const route=new WebSocket('wss://api.openai.com/v1/live/sessions/'+encodeURIComponent(item.id)+'/attach',{headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY},handshakeTimeout:4500,perMessageDeflate:false,maxPayload:2*1024*1024});
 item.sideband=route;let ready=false,settled=false;
 const emit=(type,data={})=>{if(type==='audio_first_pcm')console.info('[Audio] primer PCM audible de OpenAI');if(type==='audio_stats')console.info('[Audio] frames='+data.frames+' huecos_ms='+data.missingMs+' intervalo_max_ms='+data.maxGapMs+' cierres='+data.ends);if(item.ws?.readyState===WebSocket.OPEN)item.ws.send(JSON.stringify({type,voiceToken:token,...data}));};
 return new Promise(resolve=>{
  const done=ok=>{if(settled)return;settled=true;clearTimeout(timeout);resolve(ok);};
  const timeout=setTimeout(()=>{if(!ready){route.terminate();done(false);}},5000);
  route.on('open',()=>{if(settled||active.get(handle)!==item||item.voiceToken!==token){route.close();done(false);return;}ready=true;item.audioRoute='direct';item.directAudio=createDirectAudio({avatar:item.avatar,emit});console.info('[Audio] direct sideband connected');done(true);});
  route.on('message',raw=>{if(!ready||active.get(handle)!==item||item.voiceToken!==token)return;try{const e=JSON.parse(raw.toString());if(e.type==='session.output_audio.delta')item.directAudio?.receive(e);else if(e.type==='session.output_transcript.delta'&&!item.loggedTranscript){item.loggedTranscript=true;console.info('[Audio] primera transcripción de OpenAI');}else if(e.type==='error'){console.warn('[Audio] error comunicado por OpenAI',e.error?.code||'sin código');}else if(e.type==='session.closed'){emit('voice_error',{voiceToken:token,reason:'OpenAI terminó la intervención'});if(item.mode==='santa')void stop(handle).catch(()=>{});else void stopVoice(item,token).catch(e=>{console.warn('[Audio] cierre de voz:',e.message);void stop(handle);});}}catch(e){console.warn('[Audio] sideband event failed',e.message);}});
  route.on('error',()=>{if(!ready){done(false);route.terminate();}});
  route.on('close',()=>{if(!ready){done(false);return;}if(active.get(handle)===item&&item.voiceToken===token){emit('voice_error',{voiceToken:token,reason:item.mode==='santa'?'Conexión de audio cerrada':'Conexión directa de audio cerrada; vuelve a pulsar Play'});if(item.mode==='santa')void stop(handle).catch(()=>{});else void stopVoice(item,token).catch(e=>{console.warn('[Audio] cierre de voz:',e.message);void stop(handle);});}});
 });
}
async function handler(req,res){
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(!cors(req,res))return send(res,403,{error:'Origen no autorizado'});
 if(req.method==='OPTIONS')return send(res,204,{});
 if(req.method==='GET'&&pathname==='/health')return send(res,200,health());
 if(req.method==='GET'&&staticFiles.has(pathname)){try{const name=staticFiles.get(pathname);const data=await fs.promises.readFile(path.join(ROOT,name));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);return;}catch{return send(res,404,{error:'Archivo de consola no disponible; usa la raíz del repositorio en Render'});}}
 if(req.method!=='POST'||!['/api/live/prepare','/api/live/start','/api/live/stop','/api/live/voice-stop'].includes(pathname))return send(res,404,{error:'Ruta desconocida'});
 if(!String(req.headers['content-type']||'').startsWith('application/json'))return send(res,415,{error:'Se requiere JSON'});
 try{
  const body=await json(req);if(!body||typeof body!=='object')return send(res,400,{error:'Solicitud JSON inválida'});
  if(pathname==='/api/live/stop'){return send(res,200,{closed:await stop(String(body.handle||''))});}
  if(pathname==='/api/live/voice-stop'){const item=active.get(String(body.handle||''));if(item?.mode==='santa')return send(res,409,{error:'Para finalizar Santa, cuelga la llamada completa'});return send(res,200,{closed:await stopVoice(item,String(body.voiceToken||'')||null)});}
  if(pathname==='/api/live/prepare'){
   const mode=body.mode==='santa'?'santa':'event';if(body.mode&&body.mode!=='event'&&body.mode!=='santa')return send(res,400,{error:'Modalidad no válida'});
   let seconds=MAX_SECONDS,selectedVoice='';if(mode==='santa'){selectedVoice=validateSantaVoice(body.santaVoice);if(body.demo!==true)return send(res,400,{error:'Navidad ECO solo está habilitado para demostraciones con adultos y datos ficticios'});seconds=duration(body.durationMinutes);if(MAX_SECONDS)seconds=Math.min(seconds,MAX_SECONDS);if([...active.values()].some(x=>x.mode==='santa')||santaClosings.size)return send(res,429,{error:'Ya existe una llamada de Santa. Finalízala antes de iniciar otra.'});santaRequests=santaRequests.filter(x=>now()-x<3600000);if(santaRequests.length>=12)return send(res,429,{error:'Límite de demostraciones por hora alcanzado'});}
   if(!process.env.OPENAI_API_KEY||!avatarConfigured(mode==='santa'?santaEnv():process.env))return send(res,503,{error:'El motor de esta modalidad no está configurado'});
   console.info('[AvatarECO] preparación solicitada');
   if(MAX_SESSIONS&&active.size>=MAX_SESSIONS)return send(res,429,{error:'Se alcanzó el máximo de sesiones simultáneas'});
   const handle=randomBytes(24).toString('hex');const timer=setTimeout(()=>void stop(handle),120000);timer.unref?.();const item={id:null,timer,avatar:null,ws:null,created:now(),starting:false,voiceToken:null,mode,seconds,selectedVoice};active.set(handle,item);if(mode==='santa'){santaRequests.push(now());item.santaSetupTimer=setTimeout(()=>void stop(handle).catch(()=>{}),100000);item.santaSetupTimer.unref?.();}return send(res,201,{handle,maxSessionSeconds:seconds});
  }
  const handle=String(body.handle||''),item=active.get(handle);
  if(!item||!item.avatar?.ready||item.starting||item.voiceClosing||item.voiceToken)return send(res,409,{error:'Primero prepara el avatar; una sesión por diálogo'});
  if(typeof body.sdp!=='string'||!body.sdp.startsWith('v=0')||!body.sdp.includes('m=audio')||body.sdp.length>120000)return send(res,400,{error:'SDP WebRTC no válido'});
  const isSanta=item.mode==='santa';if(!process.env.OPENAI_API_KEY||!avatarConfigured(isSanta?santaEnv():process.env))return send(res,503,{error:'Motor no disponible'});if(isSanta&&item.santaUsed)return send(res,409,{error:'Inicia una llamada nueva de Santa'});
  const instructions=isSanta?buildSantaPrompt(demoData(body.demoData),item.seconds):typeof body.instructions==='string'?body.instructions:'';
  if(instructions.length>90000)return send(res,413,{error:'El prompt completo supera los 90 000 caracteres; reduce el contexto antes de iniciar. No se recortó silenciosamente.'});
  const token=typeof body.voiceToken==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(body.voiceToken)?body.voiceToken:randomBytes(16).toString('hex');
  if(item.cancelledTokens?.has(token))return send(res,409,{error:'Intervención cancelada por producción'});
  const opening=isSanta?GREETING:typeof body.opening==='string'?body.opening:'';if(opening.length>20000)return send(res,413,{error:'El guion supera 20 000 caracteres; no se recortó.'});
  const session={model:MODEL,store:false,instructions:(instructions||'Habla en español de México con naturalidad.')+'\nEscucha con atención, cede la palabra cuando te interrumpan. No hagas preguntas por obligación. Responde directamente, sin delegación ni herramientas.',audio:{output:{voice:isSanta?santaVoice(process.env,item.selectedVoice):(process.env.OPENAI_LIVE_VOICE||'marin')}},client:{data_channel:{allowed_client_events:['session.close'],allowed_server_events:['session.started','session.closed','session.input_transcript.delta','session.output_transcript.delta','session.usage.updated','error'].map(type=>({type}))}}};
  if(isSanta){session.instructions=instructions;session.client.data_channel.allowed_client_events.push('session.instructions.append');session.client.data_channel.allowed_server_events=[{type:'session.started'},{type:'session.closed'},{type:'error'}];session.input=[{role:'developer',content:[{type:'input_text',text:GREETING}]}];item.santaUsed=true;}else if(opening)session.input=[{role:'developer',content:[{type:'input_text',text:body.scripted===true?'Pronuncia AHORA una sola vez el siguiente guion exactamente como está escrito, como una maestra de ceremonias profesional ante un auditorio: alegría audible, entusiasmo positivo, energía, ritmo dinámico, énfasis natural y calidez. No grites ni agregues, resumas, preguntes, saludes de nuevo o improvises palabras. Sigue la dirección vocal del bloque. Luego guarda silencio hasta que producción cierre la intervención. GUION:\n'+opening:'Comienza ahora con esta apertura, en español de México, y después escucha: '+opening}]}];
  item.starting=true;item.voiceToken=token;item.avatar.setVoiceToken(token);item.loggedTranscript=false;console.info('[OpenAI] inicio '+(body.scripted?'locución':'diálogo')+' · caracteres de apertura '+opening.length);
  const start=now();
  try{
  const upstream=await fetch(OPENAI,{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({session,transport:{type:'webrtc',sdp:body.sdp}}),signal:AbortSignal.timeout(25000)});
  if(!upstream.ok){if(item.voiceToken===token){item.starting=false;item.voiceToken=null;}console.warn('GPT-Live start HTTP',upstream.status);return send(res,502,{error:'OpenAI rechazó la negociación WebRTC',upstreamStatus:upstream.status});}
  const data=await upstream.json(),id=data?.session?.id,answer=data?.transport?.sdp;
  if(typeof id!=='string'||typeof answer!=='string'){if(item.voiceToken===token){item.starting=false;item.voiceToken=null;}if(id)void hangup(id);return send(res,502,{error:'Respuesta SDP incompleta'});}
  if(active.get(handle)!==item||item.voiceToken!==token){await hangup(id);return send(res,409,{error:'La preparación fue cancelada'});}
  item.id=id;item.starting=false;clearTimeout(item.voiceTimer);item.voiceTimer=!isSanta&&MAX_SECONDS?setTimeout(()=>{if(item.voiceToken===token){if(item.ws?.readyState===WebSocket.OPEN)item.ws.send(JSON.stringify({type:'voice_error',voiceToken:token,reason:'Tiempo máximo de intervención alcanzado'}));void stopVoice(item,token).catch(e=>{console.warn('[Audio] cierre de voz:',e.message);void stop(handle);});}},MAX_SECONDS*1000):null;item.voiceTimer?.unref?.();
  const direct=process.env.AVATAR_AUDIO_ROUTE!=='browser'&&await attachDirect(item,handle,token);if(active.get(handle)!==item||item.voiceToken!==token)return send(res,409,{error:'La sesión se cerró durante la preparación'});if(!direct){item.audioRoute='browser';console.info('[Audio] browser fallback');}if(isSanta){clearTimeout(item.santaSetupTimer);item.expiresAt=now()+item.seconds*1000;item.santaWarningTimer=setTimeout(()=>{if(active.get(handle)!==item||item.voiceToken!==token)return;let fallback=true;if(item.sideband?.readyState===WebSocket.OPEN){try{item.sideband.send(JSON.stringify({type:'session.instructions.append',event_id:randomBytes(12).toString('hex'),delegation_id:null,content:FAREWELL}));fallback=false;}catch{}}if(item.ws?.readyState===WebSocket.OPEN)item.ws.send(JSON.stringify({type:'santa_ending',voiceToken:token,fallback}));},Math.max(1000,item.seconds*1000-25000));item.santaWarningTimer.unref?.();item.santaHardTimer=setTimeout(()=>{if(item.ws?.readyState===WebSocket.OPEN)item.ws.send(JSON.stringify({type:'santa_expired',voiceToken:token}));void stop(handle).catch(()=>{});},item.seconds*1000);item.santaHardTimer.unref?.();}return send(res,201,{handle,sdp:answer,model:MODEL,audioRoute:item.audioRoute,voiceToken:token,maxSessionSeconds:isSanta?item.seconds:MAX_SECONDS,expiresAt:item.expiresAt,remainingMs:isSanta?Math.max(0,item.expiresAt-now()):undefined,negotiationMs:now()-start});
  }catch(e){if(item.voiceToken===token)await stopVoice(item,token);throw e;}
 }catch(e){console.error('AvatarECO API',e.message);if(!res.headersSent)send(res,e.status||502,{error:e.status?e.message:'Fallo de comunicación con el proveedor'});}
}
const server=http.createServer((req,res)=>void handler(req,res));
server.requestTimeout=70000;
const wss=new WebSocketServer({noServer:true,maxPayload:1024*1024,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{
 let url;try{url=new URL(req.url,'http://localhost');}catch{socket.destroy();return;}
 const handle=url.searchParams.get('handle'),item=active.get(handle);
 if(!allowedOrigins.has(req.headers.origin)||url.pathname!=='/api/avatar/ws'||!item||item.ws){socket.destroy();return;}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req,handle));
});
wss.on('connection',(ws,req,handle)=>{
 const item=active.get(handle);if(!item){ws.close();return;}item.ws=ws;clearTimeout(item.timer);item.timer=null;
 let responsive=true;const pulse=setInterval(()=>{if(!responsive){ws.terminate();return;}responsive=false;try{ws.ping();}catch{ws.terminate();}},30000);pulse.unref?.();ws.on('pong',()=>{responsive=true;});
 const emit=(type,data={})=>{if(type==='avatar_speak_start')console.info('[LiveAvatar] inicio de reproducción de voz');if(type==='avatar_speak_end')console.info('[LiveAvatar] fin de reproducción de voz');if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<1024*1024)ws.send(JSON.stringify({type,...data}));};
 const avatar=createAvatar({env:item.mode==='santa'?santaEnv():process.env,WS:WebSocket,send:(type,data)=>emit(type,data),onReady:()=>emit('avatar_ready'),onEnd:(info)=>emit('avatar_speak_end',info||{}),onFailure:(reason)=>{emit('avatar_error',{reason});void stop(handle);},maxSeconds:item.mode==='santa'?item.seconds:MAX_SECONDS});
 item.avatar=avatar;
 ws.on('message',raw=>{
  let message;try{message=JSON.parse(raw.toString());}catch{return;}
  if(!active.has(handle)||!message||typeof message!=='object')return;
  if(message.type==='media_ready')avatar.media(message.ok===true,message.reason);
  else if(item.voiceToken&&message.voiceToken===item.voiceToken&&item.audioRoute!=='direct'&&message.type==='pcm'&&typeof message.audio==='string'&&message.audio.length<=16000&&/^[A-Za-z0-9+/]+={0,2}$/.test(message.audio)){if(!avatar.push(message.audio))emit('bridge_backpressure',{voiceToken:item.voiceToken});}
  else if(item.voiceToken&&message.voiceToken===item.voiceToken&&item.audioRoute!=='direct'&&message.type==='end')avatar.end();
  else if(item.voiceToken&&message.voiceToken===item.voiceToken&&item.audioRoute!=='direct'&&message.type==='interrupt')avatar.interrupt();
  else if(message.type==='listening'&&item.voiceToken&&message.voiceToken===item.voiceToken)avatar.setListening(message.on);
 });
 ws.on('close',()=>{clearInterval(pulse);if(active.get(handle)===item)void stop(handle);});
 ws.on('error',()=>{if(active.get(handle)===item)void stop(handle);});
 item.avatarStartTask=avatar.start();
});
if(require.main===module){
 if(process.env.SANTA_PROVISION_VOICE==='1'&&!process.env.OPENAI_SANTA_VOICE_ID)void provisionSantaVoice().then(id=>{if(id)console.info('[Navidad ECO] voz creada: '+id);}).catch(err=>console.warn('[Navidad ECO] creación de voz no confirmada: '+err.message));
 server.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('AvatarECO '+VERSION+' listo, claves privadas '+(health().configured.openai?'presentes':'pendientes')));
 const shutdown=()=>{server.close();Promise.allSettled([...active.keys()].map(stop)).finally(()=>process.exit(0));setTimeout(()=>process.exit(1),9000).unref();};
 process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
}
module.exports={server,handler,active,stop,stopVoice,health};
