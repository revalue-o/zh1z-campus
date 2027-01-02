import {traffic} from './traffic.js';
import * as T from 'three';
import {createInbox} from './inbox.js';
import {characterId,characterOptions,createAvatar,defaultCharacter,disposeAppearance} from './characters.js';
import {colors,kits,reactions,hex,panel} from './live-panel.js';
import {football} from './football.js';
import {kickMotion} from './kick-pose.js';
import {pitchCrowd} from './pitch-crowd.js';
import {nearbyLaughs} from './laugh-audio.js';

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

export function startLive(scene,walking,getPlayer,refresh,halt,canvas,setActionCharacter,setMount,car){
 let field,crowd,gtSupport=false;
 const cars=traffic(scene,refresh,badge,applyLook);
 const box=panel(),$=id=>document.getElementById(id);
 const card=$('liveCard'),people=new Map(),muted=new Set(),characters=new Map();
 const nearby=nearbyLaughs($('nearbyLaughs'),refresh);
 let capacity=null,brooms=false,rideVoice=false,poseFlags=false,uniforms=false,splitLook=false,characterLook=false,mountLook=false;
 const frustum=new T.Frustum(),projection=new T.Matrix4(),bounds=new T.Sphere();
 function inView(point,here){
    const d=point.distanceTo(here);
    if(d>=(field?.active()?85:75))return false;
    if(d<4)return true;
    // Include the floating name and a margin for the next interpolation step.
    bounds.center.copy(point);bounds.center.y+=.9;
    bounds.radius=d<36?Math.max(2.8,d*.16):1.5;
    return frustum.intersectsSphere(bounds)
 }
 const random=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
 const valid=s=>typeof s==='string'&&/^[a-zA-Z0-9_\u4e00-\u9fff]{1,14}$/.test(s);
 const preview=document.body.dataset.live==='preview',storageKey=preview?'zhyz.uniform.preview':'zhyz.look.v2';
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
 let name=valid(saved.name)?saved.name:'zh1z_'+String(random(10000)).padStart(4,'0');
 // Pre-2.8.3 saves used colour slots 8 and 9 for yellow players in uniform.
 const legacyKit=saved.color && kits.has(saved.color)?saved.color:0;
 let kit=kits.has(saved.kit)?saved.kit:legacyKit||(preview&&saved.color==null?8:0);
 let character=characterId(saved.character);
 const mounts={frog:'peacock',niulai:'broom'};
 for(const key of characterOptions.keys()){
    const m=saved.mounts?.[key];
    if(m==='peacock'||m==='broom'||m==='gt')mounts[key]=m
 }
 if(/^#(?:drive|gt(?:Gym)?(?:Up|Down))$/.test(location.hash))mounts[character]='gt';
 const validColor=value=>Number.isInteger(value)&&!!colors[value];
 // Keep the original palette slot for existing saves. Characters with a
 // signature colour remember their own dye.
 const dyeSlot=id=>characterOptions.get(id).defaultColor==null?'shared':id;
 const dyes={};
 for(const key of characterOptions.keys()){
    const slot=dyeSlot(key);
    if(validColor(saved.dyes?.[slot]))dyes[slot]=saved.dyes[slot]
 }
 const colorFor=id=>dyes[dyeSlot(id)]??characterOptions.get(id).defaultColor??(kit?0:random(colors.length));
 let color=validColor(saved.color)?saved.color:colorFor(character);
 function applyLook(actor,character,index,uniform){
    actor.setAppearance(character,colors[index][1],kits.get(uniform)[1])
 }
 let enabled=!preview&&saved.enabled!==false,ws,id=0,retry=0,attempts=0,unread=0,last='',lastAt=0,toastTimer,editTimer;
 let active='look',localCharacter,localTint=-1,localKit=-1,paused=false;
 const inbox=createInbox({people,muted,send,toast,roster,chat:()=>tab('chat'),
    visible:()=>!card.hidden&&active==='chat',count:()=>unread,
    read:()=>{unread=0},self:()=>id,refresh});
 function save(){
    dyes[dyeSlot(character)]=color;
    try{localStorage.setItem(storageKey,JSON.stringify({name,color,kit,character,enabled,dyes,mounts}))}catch{}
 }
 function status(s){
    $('liveCount').textContent=id?people.size+' 在线':s;
    $('roomState').textContent=id?'本地房间 · '+people.size+(capacity?' / '+capacity:' 在线'):s;
    $('mode').textContent=enabled?'切到单机':'加入联机';
    $('chatNote').textContent=id?'':s+' · 联机后可聊天';
    for(const b of $('chat').querySelectorAll('button,input'))b.disabled=!id
 }
 function look(){
    save();
    setActionCharacter(character);
    setMount(mounts[character]);
    for(const b of $('mountChoices').children)b.setAttribute('aria-pressed',String(b.dataset.mount===mounts[character]));
    $('liveName').textContent=name;
    if(document.activeElement!==$('nick'))$('nick').value=name;
    $('lookBtn').querySelector('i').style.background=hex(color);
    for(const b of $('characterChoices').children)b.setAttribute('aria-pressed',String(b.dataset.character===character));
    Array.from($('dyes').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===color)));
    for(const b of $('kits').children)b.setAttribute('aria-pressed',String(Number(b.value)===kit));
    refresh()
 }
 function tab(key){
    card.hidden=!key;
    card.classList.toggle('chatOpen',key==='chat');
    if(!key){box.querySelector(':focus')?.blur();return}
    halt(key);active=key;
    for(const b of box.querySelectorAll('[data-tab]')){
       const on=b.dataset.tab===key;
       $(b.dataset.tab).hidden=!on;b.setAttribute('aria-selected',String(on))
    }
    $('liveToast').hidden=true;
    card.scrollTop=0;
    if(key==='chat'){
       inbox.enter()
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
    if(mountLook)send('look',name,color,kit,character,!gtSupport&&mounts[character]==='gt'?'broom':mounts[character]);
    else if(characterLook)send('look',name,color,kit,character);
    else if(splitLook)send('look',name,color,kit);
    else send('look',name,uniforms&&kit?kit:color)
 }
 function edit(){
    look();clearTimeout(editTimer);
    editTimer=setTimeout(()=>{editTimer=null;if(id)sendLook()},210)
 }
 for(const b of $('mountChoices').children)b.onclick=()=>{
    if(mounts[character]!==b.dataset.mount){mounts[character]=b.dataset.mount;edit()}
 };
 for(const [key,{label,icon}] of characterOptions){
    const b=document.createElement('button'),symbol=document.createElement('span');
    b.type='button';b.dataset.character=key;
    b.setAttribute('aria-label',label);
    symbol.setAttribute('aria-hidden','true');symbol.textContent=icon;
    b.append(symbol,label);
    b.onclick=()=>{if(key!==character){character=key;color=colorFor(key);edit()}};
    $('characterChoices').append(b)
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
    if(!inbox.privateMode&&id&&text&&send('say',$('scope').value,text))$('words').value=''
 };
 function roster(){
    $('roster').replaceChildren();
    for(const [key,p] of people){
       const line=document.createElement('div'),dot=document.createElement('i'),b=document.createElement('button');
       line.className='row';dot.style.background=hex(p.color);
       line.append(dot,p.name);
       b.textContent=key===id?'我':muted.has(key)?'取消屏蔽':'屏蔽';b.disabled=key===id;
       if(key!==id)inbox.addInvite(line,key);
       b.onclick=()=>{if(muted.has(key))muted.delete(key);else muted.add(key);
          inbox.block(key,muted.has(key));roster();refresh()};
       line.append(b);$('roster').append(line)
    }
    if(!people.size)$('roster').textContent='暂未加入公共校园'
 }
 function remove(key){
    const o=characters.get(key);if(!o)return;
    scene.remove(o.group);
    disposeAppearance(o.group);
    characters.delete(key)
 }
 function clear(){
    inbox.disconnect();nearby.silence();
    field?.clear();
    crowd?.hide();
    for(const key of characters.keys())remove(key);
    people.clear();muted.clear();id=0;last='';roster();refresh()
 }
 function receive(data){
    if(typeof data!=='string'){
       const v=new DataView(data);
       if(v.byteLength>=2&&v.getUint16(0,true)===0){field?.receive(v);return}
       const here=walking()?getPlayer().root.position:null;
       let dirty=false,soundChanged=false;
       for(let i=0;i+11<=v.byteLength;i+=11){
          const key=v.getUint16(i,true),p=people.get(key);
          if(!p||key===id)continue;
          const x=v.getInt16(i+2,true)/50,y=v.getInt16(i+4,true)/50,z=v.getInt16(i+6,true)/50;
          const yaw=v.getInt16(i+8,true)/1000,flags=v.getUint8(i+10),air=!!(flags&1);
          const riding=!!(flags&8),laughing=!!(flags&2);
          const windup=!!(flags&4);
          if(windup!==!!p.windup){
             p.windup=windup;
             if(windup)(p.kick??=kickMotion()).begin(performance.now());
             else p.kick?.release(performance.now());
             dirty=true
          }
          if(p.target&&p.target.x===x&&p.target.y===y&&p.target.z===z&&p.yaw===yaw&&p.riding===riding&&p.air===air&&!!p.laughSince===laughing)continue;
          if(laughing||p.laughSince)soundChanged=true;
          p.laughSince=laughing?(p.laughSince||performance.now()):0;
          p.target??=new T.Vector3();
          p.target.set(x,y,z);p.yaw=yaw;p.air=air;p.riding=riding;
          if(here&&(characters.get(key)?.group.visible||inView(p.target,here)))dirty=true
       }
       // Voices behind the camera must start and stop even on a static frame.
       if(soundChanged)nearby.mix(people,muted,id,here?getPlayer():null,performance.now());
       if(dirty)refresh();return
    }
    const [op,a,b,c,d,...features]=JSON.parse(data);
    if(op==='private'){inbox.receive(a,b,c,d,...features);return}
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
       gtSupport=features.includes('gt-v1');
       brooms=features.includes('broom-v1');
       rideVoice=features.includes('ride-voice-v1');
       if(features.includes('private-v1'))inbox.start();
       if(features.includes('football-v1')&&document.body.dataset.sport){
          field??=football(scene,getPlayer,send,refresh,canvas);
          send('football')
       }
       id=a;poseFlags=b==='pose-v2';uniforms=c==='uniform-v1';splitLook=d==='outfit-v2';
       mountLook=features.includes('mounts-v1');characterLook=features.includes('characters-v1');attempts=0;
       if(!editTimer&&((mountLook&&mounts[character]!=='broom')||(uniforms&&kit)||(characterLook&&character!==defaultCharacter)))sendLook();
       return
    }
    if(op==='list'){
       capacity=Number.isInteger(b)&&b>0?b:null;
       const present=new Set(a.map(r=>r[0]));
       for(const key of people.keys())if(!present.has(key)){people.delete(key);muted.delete(key);remove(key)}
       for(const [key,n,k] of a){
          const p=people.get(key)||{};
          p.name=n;p.color=k;p.kit=kits.has(c?.[key])?c[key]:0;p.character=characterId(d?.[key]);
          p.mount=features[0]?.[key]??'broom';people.set(key,p);
          if(key===id&&n!==name&&!editTimer){
             name=n;hint('昵称重复，已分配 '+n,true);look()
          }
       }
       status('在线');roster();inbox.peopleChanged();refresh();return
    }
    if(op==='slow'){$('chatNote').textContent='发送太快，请稍等两秒';return}
    const p=people.get(a);if(!p||muted.has(a))return;
    if(op==='say'){
       const row=document.createElement('p'),author=document.createElement('b'),log=$('messages');
       author.textContent=(b==='near'?'附近':'全服')+' · '+p.name+' ';
       if(a!==id)inbox.link(author,a);
       const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<12;
       row.append(author,c);log.append(row);if(log.childElementCount>60)log.firstChild.remove();
       $('chatNote').textContent='';
       if(atEnd||a===id)log.scrollTop=log.scrollHeight;
       if(card.hidden||active!=='chat'||inbox.privateMode){unread++;inbox.badge();toast(p.name+' · '+c)}
    }
    if(op==='emote'){
       p.emoji=reactions[b];p.until=performance.now()+2600;
       if(a===id){$('chatNote').textContent='已发送 '+p.emoji;toast('我 '+p.emoji)}
       setTimeout(refresh,2650);refresh()
    }
 }
 function disconnect(){
    const old=ws;ws=null;old?.close();clear();status(enabled?'连接中':'单机')
 }
 function connect(){
    if(preview||!enabled||paused||!walking()||ws||Date.now()<retry)return;
    status(attempts?'重连中':'连接中');
    let s;
    const host='127.0.0.1:18785';
    try{s=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+host+'/campus/live')}
    catch{retry=Date.now()+15000;status('单机 · 待重连');return}
    ws=s;s.binaryType='arraybuffer';
    const timer=setTimeout(()=>{if(ws===s&&!id)s.close()},8500);
    s.onopen=()=>{if(ws===s)send('join',name,color)};
    s.onmessage=e=>{if(ws===s)receive(e.data)};
    s.onclose=e=>{
       clearTimeout(timer);if(ws!==s)return;
       ws=null;clear();
       const full=e.code===4013;
       if(e.code===4003){enabled=false;status('暂不可加入');return}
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
 look();status(preview?'换装':enabled?'连接中':'单机');roster();
 if(!preview)setInterval(()=>{
    if(!walking()||paused||document.getElementById('rotateTip')?.hidden===false){
       if(ws)disconnect();
       if(!card.hidden)tab();
       return
    }
    connect();
    sendPose()
 },100);
 function sendPose(){
    if(!id||!walking()||Date.now()-lastAt<60)return;
    const {root,m,laughSince}=getPlayer();
    // Let the room receive a pending character change before its voice flag.
    if(laughSince!=null&&editTimer&&characterLook&&people.get(id)?.character!==character)return;
    // Older relays reject the combined riding + voice flag. Keep flying there.
    const voice=poseFlags&&laughSince!=null;
    const flags=m.riding
       ?(brooms?9|(rideVoice&&voice?2:0):1)
       :voice?2:(m.air?1:0)|(field?.charging()?4:0);
    // Position packets track the chassis, not the offset driver's seat.
    const centre=car.active?car.vehicle.position:root.position;
    const yaw=car.active?car.motor.yaw:root.rotation.y;
    const pose=[...centre.toArray().map(x=>Math.round(x*50)),Math.round(T.MathUtils.euclideanModulo(yaw+Math.PI,Math.PI*2)*1000-Math.PI*1000),flags];
    const key=pose.join(',');
    // Two quick warps can land in the relay's 1 s teleport cooldown. Retry
    // while the local pitch subscription and our position disagree.
    const {x,y,z}=root.position;
    const awaitingField=field&&field.active()!==(Math.hypot(x-46,z-200)<100&&y>=-2&&y<=25);
    if(key!==last||Date.now()-lastAt>(awaitingField?350:3000)){
       if(send(poseFlags?'pose':'move',...pose)){last=key;lastAt=Date.now()}
    }
 }
 let then=0,wingTimer=0;
 draw.applyLocalLook=()=>{
    const player=getPlayer();
    if(player&&(localCharacter!==character||localTint!==color||localKit!==kit)){
       applyLook(player,character,color,kit);
       localCharacter=character;localTint=color;localKit=kit
    }
 };
 draw.sendPose=sendPose;
 draw.cancelKick=()=>field?.cancel();
 draw.kickPose=()=>field?.pose();
 draw.onPitch=()=>field?.active();
 return draw;
 // Only arrange coincident arrivals in the viewfinder. Check the path
 // at foot and body height so the second row cannot cross a hedge or wall.
 function photoSpot(world,origin,yaw,i,places){
    const up=new T.Vector3(0,1,0),side=i%2?-1:1;
    for(const z of [0,.48,-.48,.96,-.96]){
       for(const sign of [side,-side]){
          const delta=new T.Vector3(sign*(.82+.78*Math.floor(i%6/2)),0,z+Math.floor(i/6)).applyAxisAngle(up,yaw);
          const point=origin.clone().add(delta);
          if(places.some(p=>p.distanceToSquared(point)<.55))continue;
          const y=world.ground(point,1.25);
          if(Math.abs(y-origin.y)>.16)continue;
          const reach=delta.length()+.29;
          delta.normalize();
          if([.23,.72,1.14].some(h=>world.distance(origin.clone().addScaledVector(up,h),delta,reach)<reach))continue;
          point.y=y;places.push(point);
          return point.clone().sub(origin)
       }
    }
    return new T.Vector3()
 }
 function draw(night,winter,photo){
    const player=getPlayer(),now=performance.now(),dt=Math.min(.12,(now-then)/1000);then=now;
    const here=walking()?player.root.position:null;
    nearby.mix(people,muted,id,here?player:null,now);
    field?.draw(here,now,dt,night);
    cars.start();
    for(const o of characters.values())o.group.visible=false;
    if(!here||photo?.hideOthers){crowd?.hide();return}
    const lens=photo?.camera??player.camera;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse));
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
    if(!wingTimer&&!document.hidden&&near.some(([,p])=>p.riding&&p.mount==='peacock')){
       wingTimer=setTimeout(()=>{wingTimer=0;if(!document.hidden)refresh(false)},33)
    }
    const places=[];
    let slot=0,rank=0,created=0;
    for(const [key,p] of near){
       if(p.riding&&p.mount==='gt'){
          cars.add(p,lens,now,dt,night,muted.has(key),photo);
          continue
       }
       p.carPosition=null;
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
          const group=new T.Group(),actor=createAvatar(true,p.character),label=badge();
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
       if(o.character!==p.character||o.color!==p.color||o.kit!==p.kit){
          applyLook(actor,p.character,p.color,p.kit);o.character=p.character;o.color=p.color;o.kit=p.kit
       }
       if(o.night!==night){actor.light(night);o.night=night}
       const distance=p.target.distanceTo(here);
       const dest=p.target.clone();
       // Fan out overlapping arrivals visually without changing anyone's physics.
       if(photo&&distance<.68&&!p.air&&!p.riding){
          const i=slot++;
          if(o.session!==photo.session||o.slot!==i||!o.spot||o.origin.distanceToSquared(here)>.01){
             o.session=photo.session;o.slot=i;o.origin=here.clone();o.offset=null;
             o.spot=photoSpot(player.world,here,player.camera.rotation.y,i,places);
             group.position.copy(here).add(o.spot)
          }else places.push(here.clone().add(o.spot));
          dest.copy(here).add(o.spot)
       }else if(distance<.68){
          const i=slot++;
          const bird=p.riding&&p.mount==='peacock';
          if(!o.offset||o.slot!==i||bird!==o.bird){
             o.bird=bird;
             o.slot=i;
             o.offset=(bird?new T.Vector3((i%2?-1:1)*(3.75+2.5*Math.floor(i%4/2)),.48,-2.7-4*Math.floor(i/4)):
                  new T.Vector3((i%2?-1:1)*(.76+0.68*Math.floor(i%6/2)),0,-.7-Math.floor(i/6)))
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
       if(winter&&detailed&&distance<24)winter.trail(group,p.air,now/1000);
       const laughing=p.laughSince&&!muted.has(key);
       const ride=p.riding?{mount:p.mount,night,time:now/1000+key*.173,speed:Math.min(1,d*.48),bank:-.3*Math.sin(angle),
          pitch:T.MathUtils.clamp((group.position.y-dest.y)*.26,-.28,.28)}:null;
       actor.pose(o.phase,laughing?0:o.pace,0,p.air,0,0,0,laughing?(now-p.laughSince)/1000:-1,p.stroke,ride);
       if(laughing||p.stroke||d>.009||Math.abs(angle)>.015||o.pace>.04)refresh();
       const emoji=laughing?(p.character==='niulai'?'📣':'😂'):now<p.until?p.emoji:'';
       const tag=p.name+'/'+p.color+emoji;
       if(tag!==o.tag){label.draw(p.name,p.color,emoji);o.tag=tag}
       label.sprite.visible=!photo?.hideIds&&distance<36;
       label.sprite.scale.set(1.5,.235,1).multiplyScalar(Math.max(1,distance/5.5))
    }
    cars.finish();
    if(onPitch){
       crowd.finish();
       for(const [key,o] of characters)if(!o.group.visible&&now-o.lastDraw>4000)remove(key)
    }
 }
}
