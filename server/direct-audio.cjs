'use strict';
// Audio PCM original de OpenAI, sin recaptura en navegador.
function createDirectAudio({avatar,emit,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 let opened=false,pre=[],quiet=0,lastEnd=null,timer=null,closed=false,lastStats=0,lastArrival=0;
 const stats={frames:0,missingMs:0,ends:0,maxGapMs:0};
 function finish(){clearTimer(timer);timer=null;if(opened){avatar.end();stats.ends++;opened=false;}pre=[];quiet=0;}
 function receive(e){
  if(closed||typeof e.delta!=='string')return;
  let b=Buffer.from(e.delta,'base64');if(!b.length||b.length%2)return;
  const start=e.start_ms,end=e.end_ms,n=now();
  if(Number.isFinite(start)&&Number.isFinite(end)){
   if(lastEnd!==null&&end<=lastEnd)return;
   if(lastEnd!==null&&start<lastEnd)b=b.subarray(Math.min(b.length,Math.round((lastEnd-start)*24)*2));
   if(lastEnd!==null&&start>lastEnd+2){const gap=start-lastEnd;stats.missingMs+=gap;if(opened){if(gap<=1000){if(!avatar.push(Buffer.alloc(Math.round(gap*24)*2).toString('base64')))return;}else finish();}}
   lastEnd=end;
  }
  if(!b.length)return;
  stats.frames++;if(lastArrival)stats.maxGapMs=Math.max(stats.maxGapMs,n-lastArrival);lastArrival=n;
  let energy=0;for(let i=0;i<b.length;i+=2){const v=b.readInt16LE(i)/32768;energy+=v*v;}const voice=Math.sqrt(energy/(b.length/2))>.002;
  quiet=voice?0:quiet+b.length/48;
  if(!opened){if(!voice){pre.push(b);while(pre.reduce((a,x)=>a+x.length,0)>11520&&pre.length>1)pre.shift();return;}opened=true;emit('audio_first_pcm');for(const x of pre)if(!avatar.push(x.toString('base64')))return;pre=[];}
  if(quiet>=1250){finish();return;}
  if(!avatar.push(b.toString('base64'))){emit('bridge_backpressure');return;}
  clearTimer(timer);timer=setTimer(finish,1500);timer?.unref?.();
  if(n-lastStats>=5000){lastStats=n;emit('audio_stats',{route:'direct',...stats});}
 }
 function stop(){closed=true;clearTimer(timer);timer=null;pre=[];opened=false;}
 return {receive,stop,stats};
}
module.exports={createDirectAudio};
