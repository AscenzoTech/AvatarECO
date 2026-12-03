'use strict';
// GPT-Live PCM16LE/24 kHz. Preserve delivery order and natural pauses.
// Timeline gaps are diagnostic; only bridge small gaps, never seal on a single gap.
function createDirectAudio({avatar,emit,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 let opened=false,pre=[],quiet=0,lastEnd=null,timer=null,closed=false,lastStats=0,lastArrival=null;
 const stats={frames:0,missingMs:0,ends:0,maxGapMs:0,duplicates:0};
 function finish(){clearTimer(timer);timer=null;if(closed)return;if(opened){if(!avatar.end())emit('bridge_backpressure');stats.ends++;opened=false;}pre=[];quiet=0;}
 function push(b){if(avatar.push(b.toString('base64')))return true;emit('bridge_backpressure');return false;}
 function receive(e){
  if(closed||typeof e.delta!=='string')return;
  let b=Buffer.from(e.delta,'base64');if(!b.length||b.length%2)return;
  const start=e.start_ms,end=e.end_ms,n=now();
  if(Number.isFinite(start)&&Number.isFinite(end)){
   if(lastEnd!==null&&end<=lastEnd){stats.duplicates++;return;}
   if(lastEnd!==null&&start<lastEnd)b=b.subarray(Math.min(b.length,Math.round((lastEnd-start)*24)*2));
   if(lastEnd!==null&&start>lastEnd+2){const gap=start-lastEnd;stats.missingMs+=gap;if(opened&&gap<=250&&!push(Buffer.alloc(Math.round(gap*24)*2)))return;}
   lastEnd=end;
  }
  if(!b.length)return;
  stats.frames++;if(lastArrival!==null)stats.maxGapMs=Math.max(stats.maxGapMs,n-lastArrival);lastArrival=n;
  let energy=0;for(let i=0;i<b.length;i+=2){const v=b.readInt16LE(i)/32768;energy+=v*v;}const voice=Math.sqrt(energy/(b.length/2))>.0015;
  quiet=voice?0:quiet+b.length/48;
  if(!opened){if(!voice){pre.push(b);while(pre.reduce((a,x)=>a+x.length,0)>11520&&pre.length>1)pre.shift();return;}opened=true;emit('audio_first_pcm');for(const x of pre)if(!push(x))return;pre=[];}
  if(quiet>=3000){finish();return;}
  if(!push(b))return;
  clearTimer(timer);timer=setTimer(finish,3200);timer?.unref?.();
  if(n-lastStats>=5000){lastStats=n;emit('audio_stats',{route:'direct',...stats});}
 }
 function stop(){closed=true;clearTimer(timer);timer=null;pre=[];opened=false;}
 return {receive,stop,stats};
}
module.exports={createDirectAudio};
