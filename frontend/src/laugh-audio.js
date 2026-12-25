// A short synthesized sound for testing timing and distance without private audio.
function sample(ctx){
 const rate=ctx.sampleRate, notes=[396,325,358,289,0];
 const clip=ctx.createBuffer(1,Math.round(rate*notes.length*.21),rate);
 const data=clip.getChannelData(0);
 for(let i=0;i<data.length;i++){
    const t=i/rate, n=Math.floor(t/.21), u=t-n*.21;
    if(!notes[n]||u>=.17)continue;
    const phase=2*Math.PI*notes[n]*(u-.9*u*u);
    const env=Math.sin(Math.PI*u/.17)**2;
    data[i]=env*(.24*Math.sin(phase)+.1*Math.sin(phase*2)+.04*Math.sin(phase*3))
 }
 return clip
}

// Self and nearby players share one decoded clip and one output device.
// Call from a local input event, never from a network packet.
let context,decoded;
export async function prepareLaugh(){
 context??=new (window.AudioContext||window.webkitAudioContext)();
 const ready=context.state==='running'?null:context.resume();
 decoded??=sample(context);
 const [buffer]=await Promise.all([decoded,ready]);
 return {context,buffer}
}

export function laughLoop({context,buffer}){
 const source=context.createBufferSource();
 source.buffer=buffer;source.loop=true;source.loopEnd=Math.min(7.75,buffer.duration);
 return source
}

const curve=[[3,1],[5,.8],[10,.5],[15,.25],[20,.10],[25,0]];
export function volumeAt(d){
 if(d<=3)return 1;
 for(let i=1;i<curve.length;i++){
    const [end,b]=curve[i];
    if(d<end){
       const [start,a]=curve[i-1];
       return a+(b-a)*(d-start)/(end-start)
    }
 }
 return 0
}

const preference='zhyz.nearbyLaughs',maxVoices=5;
export function nearbyLaughs(button,refresh){
 const voices=new Map(),candidates=[];
 let audio,enabled=true;
 try{enabled=localStorage.getItem(preference)!=='off'}catch{}

 function unlock(e){
    if(!enabled||document.hidden||!e.isTrusted||audio?.context.state==='running')return;
    prepareLaugh().then(ready=>{audio=ready;refresh()}).catch(()=>{})
 }
 // Touch browsers may grant playback on touchend rather than pointerdown.
 for(const event of ['keydown','pointerdown','touchend','click']){
    window.addEventListener(event,unlock,{capture:true,passive:true})
 }
 function retire(v){
    if(v.ending)return;
    v.ending=true;
    const now=audio.context.currentTime;
    v.gain.gain.setTargetAtTime(0,now,.012);
    v.source.stop(now+.065)
 }
 function silence(){
    for(const v of voices.values())retire(v)
 }
 function setEnabled(on){
    enabled=on;
    button.setAttribute('aria-checked',String(on));
    button.title=on?'关闭附近玩家的笑声':'开启附近玩家的笑声';
    if(!on)silence();
    refresh()
 }
 setEnabled(enabled);
 button.onclick=e=>{
    setEnabled(!enabled);
    try{localStorage.setItem(preference,enabled?'on':'off')}catch{}
    if(enabled)unlock(e)
 };
 window.addEventListener('storage',e=>{if(e.key===preference)setEnabled(e.newValue!=='off')});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)silence();else refresh()});
 window.addEventListener('pagehide',silence);

 function start(player,now){
    const {context:ctx}=audio;
    const source=laughLoop(audio),gain=ctx.createGain(),pan=ctx.createStereoPanner?.();
    gain.gain.value=0;
    source.connect(gain);
    if(pan)gain.connect(pan).connect(ctx.destination);
    else gain.connect(ctx.destination);
    const voice={source,gain,pan,since:player.laughSince,ending:false};
    voices.set(player,voice);
    source.onended=()=>{
       source.disconnect();gain.disconnect();pan?.disconnect();
       voices.delete(player);
       if(enabled&&!document.hidden)refresh()
    };
    source.start(0,Math.max(0,now-player.laughSince)/1000%source.loopEnd);
    return voice
 }
 function mix(people,muted,self,listener,now){
    if(!enabled||!audio)return;
    if(!listener||!self||document.hidden||audio.context.state!=='running'){silence();return}
    const here=listener.root.position,right=listener.camera.matrixWorld.elements;
    candidates.length=0;
    for(const [key,p] of people){
       if(key===self||!p.laughSince||!p.target||muted.has(key))continue;
       const d=here.distanceTo(p.target);
       if(d>=25)continue;
       const dx=p.target.x-here.x,dz=p.target.z-here.z;
       const pan=.92*(dx*right[0]+dz*right[8])/Math.max(d,.6);
       candidates.push({p,d,level:volumeAt(d),pan})
    }
    if(!candidates.length){silence();return}
    candidates.sort((a,b)=>a.d-b.d);
    if(candidates.length>maxVoices)candidates.length=maxVoices;
    // Fading sources keep their slots until ended, even when many players swap order.
    for(const [p,v] of voices){
       if(p.laughSince!==v.since||!candidates.some(a=>a.p===p))retire(v)
    }
    const sum=candidates.reduce((total,a)=>total+a.level,0);
    const scale=Math.min(1,(listener.laughSince!=null?.60:1.20)/sum);
    const t=audio.context.currentTime;
    for(const {p,level,pan} of candidates){
       const v=voices.get(p)??(voices.size<maxVoices?start(p,now):null);
       if(!v||v.ending)continue;
       const target=level*scale;
       if(target!==v.level){
          v.gain.gain.setTargetAtTime(target,t,.024);v.level=target
       }
       if(v.pan&&v.side!==pan){
          v.pan.pan.setTargetAtTime(pan,t,.026);v.side=pan
       }
    }
 }
 return {mix,silence}
}
