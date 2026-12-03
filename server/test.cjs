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
