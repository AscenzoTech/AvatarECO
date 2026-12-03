'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {server,active}=require('./server.cjs');
let url;
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;});
test.after(async()=>{await new Promise(r=>server.close(r));});
test('health no revela claves',async()=>{const r=await fetch(url+'/health');assert.equal(r.status,200);const d=await r.json();assert.equal(d.ok,true);assert.equal(d.model,'gpt-live-1.1');assert.equal(JSON.stringify(d).includes(process.env.OPENAI_API_KEY||'NO_API_KEY_CONFIGURED'),false);});
test('rechaza origen ajeno',async()=>{const r=await fetch(url+'/health',{headers:{Origin:'https://ejemplo.invalid'}});assert.equal(r.status,403);});
test('no hay login ni contraseña',async()=>{const r=await fetch(url+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,404);});
test('cierre idempotente de handle inexistente',async()=>{const r=await fetch(url+'/api/live/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({handle:'invalid'})});assert.equal(r.status,200);assert.equal((await r.json()).closed,false);assert.equal(active.size,0);});

const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
test('consola y scripts de ensayo accesibles',async()=>{for(const p of ['/','/avatar-live.js','/avatar-live-bridge.js','/avatar-pcm-worklet.js']){const r=await fetch(url+p);assert.equal(r.status,200,p);assert.ok((await r.text()).length>100);}});
test('no expone archivos del servidor',async()=>{for(const p of ['/server/.env.example','/server/server.cjs','/Code.gs'])assert.equal((await fetch(url+p)).status,404);});
for(const rate of [44100,48000])test('remuestreo PCM 24 kHz desde '+rate,()=>{let Processor;const chunks=[];const source=fs.readFileSync(path.join(__dirname,'..','avatar-pcm-worklet.js'),'utf8');vm.runInNewContext(source,{AudioWorkletProcessor:class{constructor(){this.port={postMessage:m=>chunks.push(m)};}},registerProcessor:(_,p)=>Processor=p,sampleRate:rate,Int16Array,Math});const p=new Processor();let offset=0;while(offset<rate){const n=Math.min(128,rate-offset),x=new Float32Array(n).fill(.25);p.process([[x]]);offset+=n;}assert.equal(chunks.length,12);assert.equal(p.i,960);assert.equal(chunks[0].pcm.byteLength,3840);assert.equal(new Int16Array(chunks[0].pcm)[0],8192);assert.ok(Math.abs(chunks[0].level-.25)<.00001);});

const {createDirectAudio}=require('./direct-audio.cjs');
test('PCM directo conserva voz, pausas y descarta duplicados',()=>{let pushed=[],ends=0,t=0;const a=createDirectAudio({avatar:{push:x=>{pushed.push(Buffer.from(x,'base64'));return true;},end:()=>{ends++;return true;}},emit:()=>{},now:()=>t,setTimer:()=>1,clearTimer:()=>{}});const b=Buffer.alloc(9600);for(let i=0;i<b.length;i+=2)b.writeInt16LE(3000,i);const event=(start,buf=b)=>({start_ms:start,end_ms:start+200,delta:buf.toString('base64')});a.receive(event(0));a.receive(event(0));a.receive(event(200,Buffer.alloc(9600)));a.receive(event(400));assert.equal(pushed.length,3);assert.equal(ends,0);assert.equal(a.stats.frames,3);a.stop();});

const {stopVoice}=require('./server.cjs');
test('Stop de voz conserva avatar y conexión de evento',async()=>{let interrupted=0,closed=0,side=0;const item={voiceToken:'token-123',id:null,starting:true,avatar:{interrupt:()=>interrupted++,command:()=>{},close:()=>closed++},sideband:{close:()=>side++},directAudio:{stop:()=>{}}};assert.equal(await stopVoice(item,'otro'),false);assert.equal(await stopVoice(item,'token-123'),true);assert.equal(item.voiceToken,null);assert.equal(item.starting,false);assert.equal(interrupted,1);assert.equal(closed,0);assert.equal(side,1);assert.equal(await stopVoice(item,'token-123'),false);});

test('Cancelación anticipada no deja reiniciar el mismo token',async()=>{const item={voiceToken:null};assert.equal(await stopVoice(item,'token-pendiente'),false);assert.equal(item.cancelledTokens.has('token-pendiente'),true);});
test('ruta de cierre de voz inexistente es idempotente',async()=>{const r=await fetch(url+'/api/live/voice-stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({handle:'invalid',voiceToken:'token-123'})});assert.equal(r.status,200);assert.equal((await r.json()).closed,false);});


test('consola carga el primer guion y conserva presencia entre locución y escucha',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const root=path.join(__dirname,'..'),h=fs.readFileSync(path.join(root,'index.html'),'utf8'),a=fs.readFileSync(path.join(root,'avatar-live.js'),'utf8'),b=fs.readFileSync(path.join(root,'avatar-live-bridge.js'),'utf8');
 const ids=new Set([...h.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]));
 const make=()=>({hidden:false,dataset:{},style:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},children:[],options:[],value:'',textContent:'',offsetWidth:200,scrollHeight:100,clientHeight:100,readyState:0,paused:true,duration:0,currentTime:0,setAttribute(){},getAttribute(){return null},hasAttribute(){return false},removeAttribute(){},addEventListener(){},append(...x){this.children.push(...x)},appendChild(x){this.children.push(x);return x},replaceChildren(...x){this.children=x},querySelector(){return make()},querySelectorAll(){return []},remove(){},pause(){this.paused=true},load(){},async play(){this.paused=false},add(x){this.options.push(x)},getBoundingClientRect(){return {top:0,bottom:0}},focus(){}});
 const nodes=Object.fromEntries([...ids].map(id=>[id,make()]));nodes.overview.hidden=true;
 const document={getElementById:id=>nodes[id]||null,body:make(),createElement:make,createTextNode:x=>x,querySelectorAll:()=>[],addEventListener(){}},window={addEventListener(){},scrollTo(){}};
 const location={hostname:'avatereco-live.onrender.com',href:'https://avatereco-live.onrender.com/',origin:'https://avatereco-live.onrender.com',protocol:'https:'};
 const counters={prepare:0,voice:0,stopVoice:0,stop:0,opening:'',context:''};
 class Fake{constructor(x){Object.assign(this,x)}async prepare(){this.ready=true;counters.prepare++}async attach(v){v.srcObject={}}async begin(opening,ctx,scripted){counters.voice++;counters.opening=opening;counters.context=ctx;if(scripted&&counters.voice===2){this.onEvent('speakStart',{});this.onEvent('transcript',{role:'assistant',delta:opening});this.onEvent('speakEnd',{});}}mute(){}async stopVoice(){counters.stopVoice++}async stop(){this.closed=true;counters.stop++}}
 let confirmations=0;const sandbox={document,window,location,URL,localStorage:{getItem:()=>null,setItem(){}},navigator:{},fetch:async()=>({ok:true,json:async()=>({configured:{openai:true,liveavatar:true},model:'gpt-live-1.1',version:'0.3.1'})}),Option:function(t,v){this.value=v},AbortController,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},performance:{now:()=>0},confirm:()=>{confirmations++;return true;},make};
 vm.createContext(sandbox);const inline=h.match(/<script>([\s\S]*?)<\/script>/)[1];vm.runInContext(inline+'\n'+b+'\n'+a+'\nopenProjection=()=>{popup={closed:false,addEventListener(){},focus(){}};projectionVideo=make();projectionStandby=make();};',sandbox);
 window.EcoLiveBridge=Fake;
 assert.equal(nodes.videoFields.hidden,false);assert.match(nodes.script.value,/Muy buenos días/);assert.match(nodes.ecoSpeechPrompt.value,/sonrisa audible/);assert.match(nodes.ecoSpeechPrompt.value,/Bienvenida luminosa/);
 await nodes.ecoEventPower.onclick();assert.equal(counters.prepare,1);assert.equal(counters.voice,0);
 await nodes.micToggle.onclick();assert.equal(counters.voice,1);
 nodes.ecoTalkStop.onclick();for(let i=0;i<15;i++)await Promise.resolve();
 assert.equal(counters.stopVoice,1);assert.equal(counters.stop,0);assert.equal(confirmations,0);assert.match(nodes.message.textContent,/No se inició la locución/);
 await nodes.micToggle.onclick();assert.equal(counters.voice,2);nodes.ecoTalkStop.onclick();for(let i=0;i<15;i++)await Promise.resolve();assert.equal(counters.stopVoice,2);assert.equal(confirmations,0);
 await nodes.micToggle.onclick();assert.equal(counters.voice,2);assert.match(nodes.micState.textContent,/ESCUCHA VISUAL/);
 // Seleccionar la escena 3 mientras la escena 2 está activa debe cerrar la escucha y habilitar Play.
 vm.runInContext("selectBlock(2);",sandbox);
 assert.equal(nodes.micToggle.disabled,false);
 assert.equal(vm.runInContext("activeId",sandbox),null);
 assert.equal(vm.runInContext("completed('02')",sandbox),true);
 // Simular un micrófono disponible sin solicitar permisos reales.
 vm.runInContext("navigator.mediaDevices={getUserMedia:async()=>({getAudioTracks:()=>[{readyState:'live',enabled:false,addEventListener(){}}],getTracks:()=>[]})};window.MediaRecorder=function(){};",sandbox);
 await nodes.micToggle.onclick();assert.equal(counters.voice,3);assert.match(counters.opening,/Muchas gracias, Francisco/);assert.match(counters.context,/AUTORIZACIÓN DE PRODUCCIÓN/);
 assert.equal(counters.prepare,1);assert.equal(counters.stop,0);assert.equal(vm.runInContext("activeId",sandbox),'03');
 // Stop no debe sobreescribir una selección posterior.
 vm.runInContext("selectBlock(4);",sandbox);assert.equal(nodes.micToggle.disabled,false);
 nodes.ecoTalkStop.onclick();for(let i=0;i<15;i++)await Promise.resolve();
 assert.equal(vm.runInContext("selected",sandbox),4);assert.equal(nodes.micToggle.disabled,false);
});

test('locución genera pista activa de silencio y la libera sin micrófono físico',()=>{const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');const window={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','avatar-live-bridge.js'),'utf8'),{window});let started=0,stopped=0,trackStopped=0;const track={stop(){trackStopped++;}};const stream={getTracks:()=>[track]};const source={offset:{value:1},connect(){},start(){started++;},stop(){stopped++;},disconnect(){}};const obj={ctx:{createMediaStreamDestination:()=>({stream}),createConstantSource:()=>source}};assert.equal(window.EcoLiveBridge.prototype.makeSilentInput.call(obj),stream);assert.equal(source.offset.value,0);assert.equal(started,1);window.EcoLiveBridge.prototype.releaseSilentInput.call(obj);assert.equal(stopped,1);assert.equal(trackStopped,1);assert.equal(obj.silentInput,null);});

test('audio directo conserva una pausa de 1.8s y no sella la voz por huecos de paquetes',()=>{let ends=0,pushed=0,time=0;const jobs=new Map();let next=0;const audio=createDirectAudio({avatar:{push:()=>{pushed++;return true},end:()=>{ends++;return true}},emit:()=>{},now:()=>time,setTimer:(fn,ms)=>{const id=++next;jobs.set(id,{fn,at:time+ms});return id},clearTimer:id=>jobs.delete(id)});const frame=Buffer.alloc(9600);for(let i=0;i<frame.length;i+=2)frame.writeInt16LE(3000,i);const delta=frame.toString('base64');audio.receive({delta,start_ms:0,end_ms:200});time=1800;audio.receive({delta,start_ms:1800,end_ms:2000});assert.equal(ends,0);assert.equal(pushed,2);assert.equal(audio.stats.missingMs,1600);time=6000;for(const j of [...jobs.values()])if(j.at<=time)j.fn();assert.equal(ends,1);audio.stop();});
test('cierre de voz espera ACK de vaciado y bloquea reinicio hasta recibirlo',async()=>{let ack;const item={voiceToken:'voice-123',id:null,avatar:{interruptConfirmed:()=>new Promise(r=>ack=r),command:()=>{}}};const pending=stopVoice(item,'voice-123');assert.equal(item.voiceToken,null);assert.equal(item.voiceClosing,true);const concurrent=stopVoice(item,'voice-123');ack(true);assert.equal(await concurrent,true);assert.equal(await pending,true);assert.equal(item.voiceClosing,false);});
test('vaciado no confirmado falla en vez de permitir audio residual',async()=>{const item={voiceToken:'voice-456',id:null,avatar:{interruptConfirmed:async()=>false}};await assert.rejects(stopVoice(item,'voice-456'),/no confirmó el vaciado/);assert.equal(item.voiceToken,null);assert.equal(item.voiceClosing,false);});

test('LiveAvatar descarta cola pendiente y espera ACK correlacionado antes del siguiente bloque',async()=>{const {EventEmitter}=require('node:events');const {createAvatar}=require('./avatar-lite.cjs');let sock,ready=0,ends=0,starts=0;class WS extends EventEmitter{constructor(){super();sock=this;this.readyState=1;this.bufferedAmount=0;this.sent=[];}send(raw){this.sent.push(JSON.parse(raw));}close(){this.readyState=3;this.emit('close');}}const env={LIVEAVATAR_API_KEY:'mock',AVATAR_ECO_ID:'11111111-1111-1111-1111-111111111111'};const avatar=createAvatar({env,WS,send:(type)=>{if(type==='avatar_speak_start')starts++;},onReady:()=>ready++,onEnd:()=>ends++,onFailure:e=>assert.fail(e),fetcher:async url=>({ok:true,json:async()=>({data:url.endsWith('/token')?{session_token:'token',session_id:'id'}:{livekit_url:'wss://test.example',livekit_client_token:'x',ws_url:'wss://test.example'}})})});try{await avatar.start();const event=e=>sock.emit('message',Buffer.from(JSON.stringify(e)));event({type:'session.state_updated',state:'connected'});avatar.media(true);assert.equal(ready,1);avatar.setVoiceToken('old');assert.equal(avatar.push(Buffer.alloc(28800,1).toString('base64')),true);const first=sock.sent.find(e=>e.type==='agent.speak');assert.ok(first);event({type:'agent.speak_started',source_event_id:first.event_id});assert.equal(starts,1);avatar.push(Buffer.alloc(9600,1).toString('base64'));const stopped=avatar.interruptConfirmed();const cmd=sock.sent.at(-1);assert.equal(cmd.type,'agent.interrupt');assert.equal(avatar.push(Buffer.alloc(9600,1).toString('base64')),false);event({type:'agent.speak_ended',source_event_id:first.event_id});assert.equal(ends,0);event({type:'agent.audio_buffer_cleared',source_event_id:cmd.event_id});assert.equal(await stopped,true);avatar.setVoiceToken('new');assert.equal(avatar.push(Buffer.alloc(28800,1).toString('base64')),true);const next=sock.sent.at(-1);assert.equal(next.type,'agent.speak');assert.notEqual(next.event_id,first.event_id);assert.equal(Buffer.from(next.audio,'base64').length,28800);}finally{avatar.close();}});
