import * as T from 'three';
import {createFrog} from './frog.js';
import {isUniformTexture} from './uniform.js';
import {colors,kits,reactions,hex,panel} from './live-panel.js';
import {football} from './football.js';
import {kickMotion} from './kick-pose.js';
import {pitchCrowd} from './pitch-crowd.js';
import {nearbyLaughs} from './laugh-audio.js';
import {resolveRuntimeConfig} from './config.js';
import {createRtcMesh} from './rtc-mesh.js';

function badge(){
 const canvas=document.createElement('canvas');
 canvas.width=512;canvas.height=80;
 const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false,transparent:true}));
 sprite.position.y=1.59;
 return {sprite,draw(name,color,emoji=''){
    ctx.clearRect(0,0,512,80);
    ctx.font='bold 30px sans-serif';
    const text=emoji+' '+name,width=Math.min(502,ctx.measureText(text).width+63);
    ctx.fillStyle='rgba(11,40,49,.89)';
    ctx.beginPath();
    if(ctx.roundRect)ctx.roundRect((512-width)/2,10,width,60,24);
    else ctx.rect((512-width)/2,10,width,60);
    ctx.fill();
    ctx.fillStyle=hex(color);ctx.beginPath();ctx.arc(256-width/2+24,40,10,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='white';ctx.textBaseline='middle';ctx.fillText(text,256-width/2+37,41,width-50);
    texture.needsUpdate=true
 }}
}

export function startLive(scene,walking,getPlayer,refresh,halt,canvas){
 let field,crowd;
 const box=panel(),$=id=>document.getElementById(id);
 const card=$('liveCard'),people=new Map(),muted=new Set(),characters=new Map();
 const nearby=nearbyLaughs($('nearbyLaughs'),refresh);
 let capacity=null,brooms=false,poseFlags=false,uniforms=false,splitLook=false;
 const runtimeCfg=resolveRuntimeConfig();
 const rtcCapablePeers=new Set();
 const frustum=new T.Frustum(),projection=new T.Matrix4(),bounds=new T.Sphere();
 function inView(point,here){
    const d=point.distanceTo(here);
    if(d>=(field?.active()?85:75))return false;
    if(d<2)return true;
    // Include the floating name and a margin for the next interpolation step.
    bounds.center.copy(point);bounds.center.y+=.9;
    bounds.radius=d<36?Math.max(1.5,d*.16):1.5;
    return frustum.intersectsSphere(bounds)
 }
 const random=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
 // Per-tab cryptographic session token: evicts half-open zombie connections immediately on mobile Wi-Fi <-> 5G switch
 // while keeping multiple browser tabs independent.
 const sessionToken=(()=>{
    const key='zhyz.sid.v1';
    try{
       const existing=sessionStorage.getItem(key);
       if(existing&&/^[0-9a-f]{32}$/.test(existing))return existing;
    }catch{}
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    const sid=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    try{sessionStorage.setItem(key,sid)}catch{}
    return sid
 })();
 const valid=s=>typeof s==='string'&&/^[a-zA-Z0-9_\u4e00-\u9fff]{1,14}$/.test(s);
 const preview=document.body.dataset.live==='preview',storageKey=preview?'zhyz.uniform.preview':'zhyz.look.v2';
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
 let name=valid(saved.name)?saved.name:'zh1z_'+String(random(10000)).padStart(4,'0');
 // Pre-2.8.3 saves used colour slots 8 and 9 for yellow players in uniform.
 const legacyKit=saved.color && kits.has(saved.color)?saved.color:0;
 let kit=kits.has(saved.kit)?saved.kit:legacyKit||(preview&&saved.color==null?8:0);
 let color=Number.isInteger(saved.color)&&colors[saved.color]?saved.color:kit?0:random(colors.length);
 function applyLook(actor,index,uniform){
    actor.tint(colors[index][1],kits.get(uniform)[1])
 }
 let enabled=!preview&&saved.enabled!==false,ws,id=0,retry=0,attempts=0,unread=0,last='',lastAt=0,lastRtcPose='',lastRtcAt=0,lastRxAt=0,probeTimer=0,toastTimer,editTimer;
 let active='look',localTint=-1,localKit=-1,paused=false,rtcEnabledServer=false;
 function applyRemotePose(key,x,y,z,yaw,flags,fromRtc=false){
    const p=people.get(key);
    if(!p||key===id)return {dirty:false,soundChanged:false};
    // Out-of-range retirement marker (-32768) only comes from authoritative WS AOI
    if(!fromRtc&&x<=-600){
       const wasVisible=!!characters.get(key)?.group.visible;
       p.target=null;
       return {dirty:wasVisible,soundChanged:!!p.laughSince};
    }
    // Ignore slower overseas WS relay packets when a fresh domestic WebRTC P2P channel is active
    if(!fromRtc&&rtcMesh.isDirect(key)&&p.target)return {dirty:false,soundChanged:false};
    const air=!!(flags&1),riding=!!(flags&8),laughing=!!(flags&2),windup=!!(flags&4);
    let dirty=false,soundChanged=false;
    if(windup!==!!p.windup){
       p.windup=windup;
       if(windup)(p.kick??=kickMotion()).begin(performance.now());
       else p.kick?.release(performance.now());
       dirty=true
    }
    if(p.target&&p.target.x===x&&p.target.y===y&&p.target.z===z&&p.yaw===yaw&&p.riding===riding&&p.air===air&&!!p.laughSince===laughing){
       return {dirty,soundChanged};
    }
    if(laughing||p.laughSince)soundChanged=true;
    p.laughSince=laughing?(p.laughSince||performance.now()):0;
    p.target??=new T.Vector3();
    p.target.set(x,y,z);p.yaw=yaw;p.air=air;p.riding=riding;
    const here=walking()?getPlayer().root.position:null;
    if(here&&(characters.get(key)?.group.visible||inView(p.target,here)))dirty=true;
    return {dirty,soundChanged};
 }
 const rtcMesh=createRtcMesh({
    enabled:runtimeCfg.rtcEnabled,
    iceServers:runtimeCfg.iceServers,
    maxPeers:runtimeCfg.maxRtcPeers,
    sendSignal:(...args)=>send(...args),
    onPeerPose(peerUid,x,y,z,yaw,flags){
       const {dirty,soundChanged}=applyRemotePose(peerUid,x,y,z,yaw,flags,true);
       if(soundChanged){
          const here=walking()?getPlayer():null;
          nearby.mix(people,muted,id,here,performance.now());
       }
       if(dirty)refresh();
    },
    onStateChange:()=>status('在线')
 });
 function save(){try{localStorage.setItem(storageKey,JSON.stringify({name,color,kit,enabled}))}catch{}}
 function status(s){
    $('liveCount').textContent=id?people.size+' 在线':s;
    const others=Math.max(0,people.size-1);
    const direct=id&&rtcEnabledServer?rtcMesh.directCount():0;
    const transportTag=!id||others===0?'':direct>0?` · WebRTC直连 ${direct}/${others}`:' · WS中继';
    $('roomState').textContent=id?'联机房间 · '+people.size+(capacity?' / '+capacity:' 在线')+transportTag:s;
    $('mode').textContent=enabled?'切到单机':'加入联机';
    $('chatNote').textContent=id?'':s+' · 联机后可聊天';
    for(const b of $('chat').querySelectorAll('button,input'))b.disabled=!id
 }
 function look(){
    save();
    $('liveName').textContent=name;
    if(document.activeElement!==$('nick'))$('nick').value=name;
    $('lookBtn').querySelector('i').style.background=hex(color);
    Array.from($('dyes').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===color)));
    for(const b of $('kits').children)b.setAttribute('aria-pressed',String(Number(b.value)===kit));
    refresh()
 }
 function tab(key){
    card.hidden=!key;
    card.classList.toggle('chatOpen',key==='chat');
    if(!key){box.querySelector(':focus')?.blur();return}
    halt();active=key;
    for(const b of box.querySelectorAll('[data-tab]')){
       const on=b.dataset.tab===key;
       $(b.dataset.tab).hidden=!on;b.setAttribute('aria-selected',String(on))
    }
    $('liveToast').hidden=true;
    card.scrollTop=0;
    if(key==='chat'){
       unread=0;$('unread').textContent='';$('messages').scrollTop=$('messages').scrollHeight
    }
 }
 function toast(text){
    if(!card.hidden)return;
    $('liveToast').textContent=text;$('liveToast').hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('liveToast').hidden=true,3500)
 }
 function send(...data){
    if(ws?.readyState===1&&ws.bufferedAmount<16384){ws.send(JSON.stringify(data));return true}
    return false
 }
 function sendLook(){
    if(splitLook)send('look',name,color,kit);
    else send('look',name,uniforms&&kit?kit:color)
 }
 function edit(){
    look();clearTimeout(editTimer);
    editTimer=setTimeout(()=>{editTimer=null;if(id)sendLook()},210)
 }
 colors.forEach(([label],i)=>{
    const b=document.createElement('button'),dot=document.createElement('i');
    dot.style.background=hex(i);
    b.append(dot,label);b.onclick=()=>{color=i;edit()};$('dyes').append(b)
 });
 kits.forEach(([label,style],i)=>{
    const b=document.createElement('button');
    b.dataset.kit=style||'none';b.value=i;
    if(style)b.append(document.createElement('i'));
    b.append(label);b.onclick=()=>{kit=i;edit()};$('kits').append(b)
 });
 reactions.forEach((emoji,i)=>{
    const b=document.createElement('button');b.textContent=emoji;
    b.onclick=()=>{if(id)send('emote',i)};$('emotes').append(b)
 });
 $('lookBtn').onclick=()=>tab(!card.hidden&&active==='look'?null:'look');
 const nickRule=$('nickHelp').textContent;
 function hint(message,error=false){
    $('nickHelp').toggleAttribute('data-error',error);
    $('nickHelp').textContent=message
 }
 $('renameBtn').onclick=()=>{
    tab('look');hint(nickRule);
    $('nick').value=name;$('nick').focus();$('nick').select()
 };
 $('nick').oninput=()=>hint(nickRule);
 $('chatBtn').onclick=()=>tab(!card.hidden&&active==='chat'?null:'chat');
 $('closeLive').onclick=()=>tab();
 for(const b of box.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
 document.addEventListener('pointerdown',e=>{if(!card.hidden&&!box.contains(e.target))tab()});
 box.addEventListener('keydown',e=>{
    if(e.key==='Escape'){tab();e.stopPropagation()}
    else if(e.target.matches('input,select')||e.key==='Enter'||e.key===' ')e.stopPropagation()
 });
 $('rename').onsubmit=e=>{
    e.preventDefault();const n=$('nick').value.trim();
    if(!valid(n)){hint('请输入 1–14 个中文、字母、数字或下划线',true);return}
    if([...people].some(([key,p])=>key!==id&&p.name.toLowerCase()===n.toLowerCase())){
       hint('这个昵称已有玩家使用，换一个试试',true);return
    }
    name=n;$('nick').blur();edit();hint('已保存 · 昵称和外观会在此浏览器保留')
 };
 $('sendChat').onsubmit=e=>{
    e.preventDefault();const text=$('words').value.trim();
    if(id&&text&&send('say',$('scope').value,text))$('words').value=''
 };
 function roster(){
    $('roster').replaceChildren();
    for(const [key,p] of people){
       const line=document.createElement('div'),dot=document.createElement('i'),b=document.createElement('button');
       line.className='row';dot.style.background=hex(p.color);
       line.append(dot,p.name);
       b.textContent=key===id?'我':muted.has(key)?'取消屏蔽':'屏蔽';b.disabled=key===id;
       b.onclick=()=>{if(muted.has(key))muted.delete(key);else muted.add(key);roster();refresh()};
       line.append(b);$('roster').append(line)
    }
    if(!people.size)$('roster').textContent='暂未加入公共校园'
 }
 function remove(key){
    const o=characters.get(key);if(!o)return;
    scene.remove(o.group);
    o.group.traverse(c=>{
       if(c.isMesh)c.geometry.dispose();
       if(c.material){if(!isUniformTexture(c.material.map))c.material.map?.dispose();c.material.dispose()}
       c.skeleton?.dispose()
    });
    characters.delete(key)
 }
 function clear(){
    rtcMesh.reset();
    rtcCapablePeers.clear();
    rtcEnabledServer=false;
    nearby.silence();
    field?.clear();
    crowd?.hide();
    for(const key of characters.keys())remove(key);
    people.clear();muted.clear();id=0;last='';lastRtcPose='';roster();refresh()
 }
 function receive(data){
    lastRxAt=Date.now();
    if(probeTimer){clearTimeout(probeTimer);probeTimer=0}
    if(typeof data!=='string'){
       const v=new DataView(data);
       if(v.byteLength>=2&&v.getUint16(0,true)===0){field?.receive(v);return}
       const here=walking()?getPlayer().root.position:null;
       let dirty=false,soundChanged=false;
       for(let i=0;i+11<=v.byteLength;i+=11){
          const key=v.getUint16(i,true);
          if(key===id)continue;
          const rawX=v.getInt16(i+2,true);
          const x=rawX===-32768?-999:rawX/50;
          const y=v.getInt16(i+4,true)/50,z=v.getInt16(i+6,true)/50;
          const yaw=v.getInt16(i+8,true)/1000,flags=v.getUint8(i+10);
          const res=applyRemotePose(key,x,y,z,yaw,flags,false);
          if(res.dirty)dirty=true;
          if(res.soundChanged)soundChanged=true;
       }
       // Voices behind the camera must start and stop even on a static frame.
       if(soundChanged)nearby.mix(people,muted,id,here?getPlayer():null,performance.now());
       if(dirty)refresh();return
    }
    const [op,a,b,c,d,...features]=JSON.parse(data);
    if(op==='pong')return;
    if(op==='rtc'){rtcMesh.handleSignal(a,b,c);return}
    if(op==='fieldExit'){field?.clear();refresh();return}
    if(op==='ballEvent'){field?.event(a,b,c);return}
    if(op==='strike'){
       const p=people.get(a);
       if(a!==id&&p&&!muted.has(a)){
          (p.kick??=kickMotion()).release(performance.now(),b/100);
          refresh()
       }
       return
    }
    if(op==='miss'){field?.miss();return}
    if(op==='self'){
       brooms=features.includes('broom-v1');
       rtcEnabledServer=rtcMesh.supported&&features.includes('rtc-v1');
       const serverIce=features.find(f=>f&&typeof f==='object'&&Array.isArray(f.iceServers))?.iceServers;
       if(features.includes('football-v1')&&document.body.dataset.sport){
          field??=football(scene,getPlayer,send,refresh,canvas);
          send('football')
       }
       id=a;poseFlags=b==='pose-v2';uniforms=c==='uniform-v1';splitLook=d==='outfit-v2';attempts=0;
       if(rtcEnabledServer)rtcMesh.startSession(id,serverIce);
       if(uniforms&&kit&&!editTimer)sendLook();
       return
    }
    if(op==='list'){
       capacity=Number.isInteger(b)&&b>0?b:null;
       rtcCapablePeers.clear();
       if(Array.isArray(d))for(const uid of d)rtcCapablePeers.add(uid);
       const present=new Set(a.map(r=>r[0]));
       for(const key of people.keys())if(!present.has(key)){people.delete(key);muted.delete(key);remove(key)}
       for(const [key,n,k] of a){
          const p=people.get(key)||{};
          p.name=n;p.color=k;p.kit=kits.has(c?.[key])?c[key]:0;people.set(key,p);
          if(key===id&&n!==name&&!editTimer){
             name=n;hint('昵称重复，已分配 '+n,true);look()
          }
       }
       if(rtcEnabledServer){
          const here=walking()?getPlayer()?.root.position:null;
          rtcMesh.reconcile(here,people,rtcCapablePeers);
       }
       status('在线');roster();refresh();return
    }
    if(op==='slow'){$('chatNote').textContent='发送太快，请稍等两秒';return}
    const p=people.get(a);if(!p||muted.has(a))return;
    if(op==='say'){
       const row=document.createElement('p'),author=document.createElement('b'),log=$('messages');
       author.textContent=(b==='near'?'附近':'全服')+' · '+p.name+' ';
       const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<12;
       row.append(author,c);log.append(row);if(log.childElementCount>60)log.firstChild.remove();
       $('chatNote').textContent='';
       if(atEnd||a===id)log.scrollTop=log.scrollHeight;
       if(card.hidden||active!=='chat'){$('unread').textContent=String(++unread);toast(p.name+' · '+c)}
    }
    if(op==='emote'){
       p.emoji=reactions[b];p.until=performance.now()+2600;
       if(a===id){$('chatNote').textContent='已发送 '+p.emoji;toast('我 '+p.emoji)}
       setTimeout(refresh,2650);refresh()
    }
 }
 function disconnect(){
    if(probeTimer){clearTimeout(probeTimer);probeTimer=0}
    const old=ws;ws=null;old?.close();clear();status(enabled?'连接中':'单机')
 }
 function probeNetworkHandover(){
    if(!ws||ws.readyState!==1||!id||probeTimer)return;
    const targetSocket=ws,sentAt=Date.now();
    if(!send('ping')){disconnect();connect();return}
    probeTimer=setTimeout(()=>{
       probeTimer=0;
       if(ws===targetSocket&&lastRxAt<sentAt){
          retry=0;attempts=0;disconnect();connect();
       }
    },1200)
 }
 function connect(){
    if(preview||!enabled||paused||!walking()||ws||Date.now()<retry)return;
    status(attempts?'重连中':'连接中');
    let s;
    try{s=new WebSocket(runtimeCfg.wsUrl)}
    catch{retry=Date.now()+15000;status('单机 · 待重连');return}
    ws=s;s.binaryType='arraybuffer';
    const timer=setTimeout(()=>{if(ws===s&&!id)s.close()},8500);
    const sidTag='sid:'+sessionToken;
    s.onopen=()=>{
       if(ws!==s)return;
       lastRxAt=Date.now();
       if(rtcMesh.supported)send('join',name,color,kit||0,'rtc-v1',sidTag);
       else send('join',name,color,kit||0,sidTag);
    };
    s.onmessage=e=>{if(ws===s)receive(e.data)};
    s.onclose=e=>{
       clearTimeout(timer);if(ws!==s)return;
       if(probeTimer){clearTimeout(probeTimer);probeTimer=0}
       ws=null;clear();
       const full=e.code===4013;
       if(e.code===4003){enabled=false;status('暂不可加入');return}
       if(e.code===4000){status('已在重连连接接管');retry=Date.now()+2000;return}
       status(full?'满员 · 单机':'单机 · 待重连');
       retry=Date.now()+(full?20000:Math.min(20000,1200*2**attempts++))+random(600)
    }
 }
 $('mode').onclick=()=>{
    enabled=!enabled;save();retry=0;attempts=0;
    disconnect();if(enabled)connect()
 };
 window.addEventListener('pagehide',()=>{paused=true;disconnect()});
 window.addEventListener('pageshow',()=>{paused=false});
 window.addEventListener('online',()=>{retry=0;if(ws)probeNetworkHandover();else connect()});
 let lastNetType=navigator.connection?.type;
 navigator.connection?.addEventListener?.('change',()=>{
    const curType=navigator.connection?.type;
    if(curType&&lastNetType&&curType!==lastNetType){
       lastNetType=curType;
       probeNetworkHandover();
    }else lastNetType=curType;
 });
 look();status(preview?'换装':enabled?'连接中':'单机');roster();
 let reconcileTick=0;
 if(!preview)setInterval(()=>{
    if(!walking()||paused||document.getElementById('rotateTip')?.hidden===false){
       if(ws)disconnect();
       if(!card.hidden)tab();
       return
    }
    connect();
    sendPose();
    if(rtcEnabledServer&&id&&(++reconcileTick%40===0)){
       rtcMesh.reconcile(getPlayer()?.root.position,people,rtcCapablePeers);
    }
 },35);
 function sendPose(){
    if(!id||!walking())return;
    const now=Date.now();
    const {root,m,laughSince}=getPlayer();
    const flags=m.riding?(brooms?9:1):poseFlags&&laughSince!=null?2:(m.air?1:0)|(field?.charging()?4:0);
    const pose=[...root.position.toArray().map(x=>Math.round(x*50)),Math.round(T.MathUtils.euclideanModulo(root.rotation.y+Math.PI,Math.PI*2)*1000-Math.PI*1000),flags];
    const key=pose.join(',');
    // 1) High-frequency ~28Hz domestic P2P UDP DataChannel broadcast to connected peers
    if(rtcEnabledServer&&now-lastRtcAt>=33&&(key!==lastRtcPose||now-lastRtcAt>950)){
       if(rtcMesh.broadcastPose(pose)>0){lastRtcPose=key;lastRtcAt=now}
    }
    // 2) Authoritative 10Hz server sync (AOI discovery, football physics, and WS fallback peers)
    if(now-lastAt<90)return;
    const {x,y,z}=root.position;
    const awaitingField=field&&field.active()!==(Math.hypot(x-46,z-200)<100&&y>=-2&&y<=25);
    if(key!==last||now-lastAt>(awaitingField?350:3000)){
       if(send(poseFlags?'pose':'move',...pose)){last=key;lastAt=now}
    }
 }
 let then=0;
 draw.sendPose=sendPose;
 draw.cancelKick=()=>field?.cancel();
 draw.kickPose=()=>field?.pose();
 draw.onPitch=()=>field?.active();
 return draw;
 function draw(night){
    const player=getPlayer(),now=performance.now(),dt=Math.min(.12,(now-then)/1000);then=now;
    if(player&&(localTint!==color||localKit!==kit)){
       localTint=color;localKit=kit;applyLook(player,color,kit)
    }
    const here=walking()?player.root.position:null;
    nearby.mix(people,muted,id,here?player:null,now);
    field?.draw(here,now,dt,night);
    for(const o of characters.values())o.group.visible=false;
    if(!here){crowd?.hide();return}
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(player.camera.projectionMatrix,player.camera.matrixWorldInverse));
    const onPitch=field?.active();
    if(onPitch){crowd??=pitchCrowd(scene);crowd.start(dt)}
    else crowd?.hide();
    const near=[];
    for(const [k,p] of people){
       if(k===id||!p.target||!inView(p.target,here))continue;
       p.metric=p.target.distanceToSquared(here);
       p.stroke=p.kick&&!muted.has(k)?p.kick.sample(now):null;
       if(onPitch){
          // Keep players contesting a ball visible even in front of a crowd.
          let ballDist=Infinity;
          for(const b of field.balls())if(!b.wait)ballDist=Math.min(ballDist,p.target.distanceToSquared(b.pos));
          if(ballDist<36)p.metric=Math.min(p.metric,4+ballDist+p.metric*.008);
          if(p.stroke&&p.metric<22*22)p.metric*=.12;
          if(characters.get(k)?.detailed)p.metric*=.86
       }
       near.push([k,p])
    }
    near.sort((a,b)=>a[1].metric-b[1].metric);
    near.length=Math.min(near.length,onPitch?crowd.limit:15);
    let slot=0,rank=0,created=0;
    for(const [key,p] of near){
       let o=characters.get(key);
       const detailed=!onPitch||(rank++<crowd.detailed&&p.metric<22*22);
       if(o)o.detailed=detailed;
       if(onPitch){
          const d=p.smooth?.distanceTo(p.target)??Infinity;
          const f=1-Math.exp(-dt*19);
          if(d>4||now-p.lastDraw>400){
             p.smooth=p.target.clone();p.facing=p.yaw;p.stride=p.step=0
          }else{
             const angle=p.yaw-p.facing;
             p.facing+=Math.atan2(Math.sin(angle),Math.cos(angle))*f;
             p.smooth.lerp(p.target,f);
             p.stride=T.MathUtils.lerp(p.stride,d>.04&&!p.air?1:0,f);
             p.step+=dt*12*p.stride;
             if(d>.01||p.stride>.04||Math.abs(Math.sin(angle))>.015)refresh()
          }
          p.lastDraw=now;
          if(!detailed||(!o&&created>=1)){
             crowd.add(p,night);
             if(detailed)refresh();
             continue
          }
       }
       if(!o){
          created++;
          const group=new T.Group(),actor=createFrog(true),label=badge();
          group.add(actor.root,label.sprite);scene.add(group);
          group.position.copy(p.target);group.rotation.y=p.yaw;
          o={group,actor,label,phase:0,pace:0,detailed};characters.set(key,o)
       }
       const {group,actor,label}=o;
       if(onPitch&&(!o.lastDraw||now-o.lastDraw>100)){
          group.position.copy(p.smooth);group.rotation.y=p.facing
       }
       group.visible=true;
       o.lastDraw=now;
       if(o.color!==p.color||o.kit!==p.kit){applyLook(actor,p.color,p.kit);o.color=p.color;o.kit=p.kit}
       if(o.night!==night){actor.light(night);o.night=night}
       const distance=p.target.distanceTo(here);
       const dest=p.target.clone();
       // Fan out overlapping arrivals visually without changing anyone's physics.
       if(distance<.68){
          const i=slot++;
          if(!o.offset||o.slot!==i){
             o.slot=i;
             o.offset=new T.Vector3((i%2?-1:1)*(.76+0.68*Math.floor(i%6/2)),0,-.7-Math.floor(i/6))
                  .applyAxisAngle(new T.Vector3(0,1,0),player.camera.rotation.y)
          }
          dest.add(o.offset)
       }else o.offset=null;
       const d=group.position.distanceTo(dest),dy=p.yaw-group.rotation.y;
       const angle=Math.atan2(Math.sin(dy),Math.cos(dy));
       const step=1-Math.exp(-dt*19);
       if(d>4||d<.009)group.position.copy(dest);else group.position.lerp(dest,step);
       group.rotation.y+=angle*step;
       o.pace=T.MathUtils.lerp(o.pace,d>.04&&!p.air?1:0,step);o.phase+=dt*12*o.pace;
       const laughing=p.laughSince&&!muted.has(key);
       const ride=p.riding?{time:now/1000,speed:Math.min(1,d*.48),bank:-.3*Math.sin(angle),
          pitch:T.MathUtils.clamp((group.position.y-dest.y)*.26,-.28,.28)}:null;
       actor.pose(o.phase,laughing?0:o.pace,0,p.air,0,0,0,laughing?(now-p.laughSince)/1000:-1,p.stroke,ride);
       if(laughing||p.stroke||d>.009||Math.abs(angle)>.015||o.pace>.04)refresh();
       const emoji=laughing?'😂':now<p.until?p.emoji:'';
       const tag=p.name+'/'+p.color+emoji;
       if(tag!==o.tag){label.draw(p.name,p.color,emoji);o.tag=tag}
       label.sprite.visible=distance<36;
       label.sprite.scale.set(1.5,.235,1).multiplyScalar(Math.max(1,distance/5.5))
    }
    if(onPitch){
       crowd.finish();
       for(const [key,o] of characters)if(!o.group.visible&&now-o.lastDraw>4000)remove(key)
    }
 }
}
