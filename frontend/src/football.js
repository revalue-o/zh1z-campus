import * as T from 'three';
import {kickMotion,kickPower} from './kick-pose.js';

const clamp=T.MathUtils.clamp,base=.53,radius=.24;
const names=['比赛球','蓝色练习球','橙色练习球'];
const ballColors=[0xffffff,0x54dfff,0xffa04d];
const $=id=>document.getElementById(id);

// Project a truncated icosahedron onto the sphere. Twelve dark pentagons
// meet the twenty pale panels, with a narrow seam along every join.
function panels(){
 const ico=new T.IcosahedronGeometry(1),v=ico.attributes.position,dirs=[];
 for(let i=0;i<v.count;i++){
    const p=new T.Vector3().fromBufferAttribute(v,i);
    if(!dirs.some(q=>q.distanceToSquared(p)<.001))dirs.push(p)
 }
 ico.dispose();
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
 const c=canvas.getContext('2d'),im=c.createImageData(512,256);
 for(let y=0;y<256;y++){
    const phi=(y+.5)*Math.PI/256,sy=Math.cos(phi),r=Math.sin(phi);
    for(let x=0;x<512;x++){
       const theta=(x+.5)*Math.PI/256,sx=-r*Math.cos(theta),sz=r*Math.sin(theta);
       let a=-2,b=-2;
       for(const d of dirs){
          const t=d.x*sx+d.y*sy+d.z*sz;
          if(t>a){b=a;a=t}else if(t>b)b=t
       }
       const seam=a-b-.217;
       const val=seam>0?20:seam>-.012?100:247;
       im.data.set([val,val+3,val+(val<30?15:6),255],4*(x+y*512))
    }
 }
 c.putImageData(im,0,0);
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 return tex
}

function makeBall(i,parent,texture){
 const tint=ballColors[i],material=new T.MeshStandardMaterial({
    map:texture,color:tint,roughness:.62,emissive:tint,emissiveMap:texture
 });
 const mesh=new T.Mesh(new T.SphereGeometry(radius,28,18),material);
 const shade=new T.Mesh(new T.CircleGeometry(.235,28),new T.MeshBasicMaterial({color:0x082d22,transparent:true,opacity:.52,depthWrite:false}));
 const ring=new T.Mesh(new T.RingGeometry(.34,.383,48),new T.MeshBasicMaterial({color:i?tint:0xffdf62,transparent:true,depthWrite:false}));
 shade.rotation.x=ring.rotation.x=-Math.PI/2;
 mesh.name=names[i];parent.add(mesh,shade,ring);
 return {mesh,shade,ring,i,pos:mesh.position,target:new T.Vector3(),vel:new T.Vector3(),epoch:-1,wait:false}
}

export function football(scene,getPlayer,send,refresh,canvas){
 const hud=document.createElement('div');hud.id='pitch';hud.hidden=true;
 hud.innerHTML=`
 <div id="pitchHint" role="status" hidden>建议使用沉浸模式<kbd>Alt</kbd></div>
 <div id="match"><span>北球门</span><strong id="northGoals">0</strong><i></i><strong id="southGoals">0</strong><span>南球门</span></div>
 <div id="ballCall" role="status" hidden></div>
 <div id="shootHelp"><span id="ballInfo"></span><span id="kickTip"></span><div id="powerBar"><i></i></div></div>
 <button type="button" id="shoot" aria-label="按住蓄力，松开踢球"><svg viewBox="0 0 32 32" width="29" height="29" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="white" stroke="currentColor" stroke-width="1.5"/><path fill="currentColor" d="M16 9l7 5-3 8h-8l-3-8zM12 3h8l-4 3zM3 12l5 1-4 6zM29 12l-5 1 4 6zM8 27l4-4 2 6zM24 27l-4-4-2 6z"/><path stroke="currentColor" fill="none" d="M16 3v9M4 13l8 2m16-2-8 2M9 27l4-7m10 7-4-7"/></svg>踢球</button>`;
 document.body.append(hud);
 const group=new T.Group();group.name='足球场 · 联机';group.visible=false;scene.add(group);
 const guide=new T.Group();group.add(guide);
 const line=new T.MeshBasicMaterial({color:0xffef89,transparent:true,opacity:.92,side:T.DoubleSide});
 for(let j=0;j<6;j++){
    const dash=new T.Mesh(new T.PlaneGeometry(.064,.34),line);
    dash.rotation.x=-Math.PI/2;dash.position.z=-.65-j*.60;guide.add(dash)
 }
 const arrow=new T.Mesh(new T.ConeGeometry(.20,.5,3),line);
 arrow.rotation.x=-Math.PI/2;arrow.position.z=-4.05;arrow.scale.z=.05;guide.add(arrow);
 let balls=[],ready=false,charge=null,lastKick=-1000,callTimer,latest=0,near=null;
 const aim=new T.Vector3(),axis=new T.Vector3(),predicted=new T.Vector3();
 const bar=$('powerBar').firstElementChild,button=$('shoot'),info=$('ballInfo'),tip=$('kickTip');
 const motion=kickMotion(),hint=$('pitchHint'),anchor=new T.Vector3();
 let entered=false,hintTimer;
 function entryHint(here){
    if(onPhone())return;
    const player=getPlayer();
    const within=!hud.hidden&&Math.abs(here.x-46)<=34&&Math.abs(here.z-200)<=52.5;
    const disabled=!!document.pointerLockElement||!!charge||!player.root.visible;
    if(!within||disabled)hint.hidden=true;
    if(within&&!entered&&!disabled){
       hint.hidden=false;
       clearTimeout(hintTimer);hintTimer=setTimeout(()=>hint.hidden=true,4600)
    }
    if(within)entered=true;
    else if(hud.hidden||Math.abs(here.x-46)>36||Math.abs(here.z-200)>54.5)entered=false;
    if(hint.hidden)return;
    anchor.copy(here);anchor.y+=1.43;anchor.project(player.camera);
    hint.style.left=((anchor.x+1)*50)+'%';
    hint.style.top=((1-anchor.y)*50)+'%'
 }
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value};
 const onPhone=()=>document.body.classList.contains('touchMode');
 function announce(line){
    const note=$('ballCall');note.textContent=line;note.hidden=false;
    clearTimeout(callTimer);callTimer=setTimeout(()=>note.hidden=true,2050)
 }
 function cancel(){
    if(charge){motion.release(performance.now());refresh()}
    charge=null;bar.style.transform='scaleX(0)';button.classList.remove('charging');
    hint.hidden=true
 }
 function clear(){
    cancel();ready=false;near=null;group.visible=false;hud.hidden=true;
    $('ballCall').hidden=true;hint.hidden=true;entered=false
 }
 function receive(v){
    if(v.byteLength!==48)return;
    if(!balls.length){
       const tex=panels();balls=names.map((_,i)=>makeBall(i,group,tex))
    }
    text($('northGoals'),String(v.getUint16(2,true)));text($('southGoals'),String(v.getUint16(4,true)));
    latest=performance.now();
    for(const b of balls){
       const offset=6+b.i*14,epoch=v.getUint8(offset);
       const get=n=>v.getInt16(offset+2+n*2,true)*.01;
       b.wait=!!v.getUint8(offset+1);
       b.target.set(46+get(0),get(1),200+get(2));
       b.vel.set(get(3),get(4),get(5));
       if(!ready||b.epoch!==epoch||b.pos.distanceTo(b.target)>5)b.pos.copy(b.target);
       b.epoch=epoch
    }
    ready=true;refresh()
 }
 function event(i,goal,who){
    if(goal==null)announce(names[i]+'出界，即将复位');
    else if(i)announce('练习球进了！');
    else announce((who||'比赛球')+'  攻入'+(goal?'南':'北')+'球门！')
 }
 function eligible(){
    return ready&&!getPlayer()?.m.riding&&!hud.hidden&&!document.hidden&&!document.querySelector('dialog[open],#liveCard:not([hidden]),#touchMenu:not([hidden]),#tourBox:not([hidden]),input:focus,textarea:focus,select:focus,[contenteditable]:focus')
 }
 function begin(source){
    if(charge||!eligible())return;
    if(!near){announce('靠近足球再踢');return}
    if(getPlayer().laughSince!=null){announce('先松开大笑键');return}
    charge={at:performance.now(),source,ball:near};
    motion.begin(charge.at);
    button.classList.add('charging');refresh()
 }
 function finish(source){
    if(charge?.source!==source)return;
    const {at,ball:b}=charge,now=performance.now();
    if(!eligible()||now-lastKick<350||getPlayer().laughSince!=null){cancel();return}
    if(!inReach(b,getPlayer().root.position)){cancel();announce('离球太远了');return}
    getPlayer().camera.getWorldDirection(aim);
    const yaw=Math.atan2(-aim.x,-aim.z);
    const power=Math.round(100*kickPower(now-at));
    const loft=Math.round(100*clamp((aim.y+.06)*2.4,0,1));
    if(send('kick',b.i,Math.round(yaw*1000),power,loft)){
       motion.release(now,power/100);
       lastKick=now;
       const speed=8+power*.2;
       b.target.copy(b.pos);b.vel.set(-Math.sin(yaw)*speed,.55+power*.012+loft*(.045+.00065*power),-Math.cos(yaw)*speed);
       latest=now;refresh()
    }
    cancel()
 }
 function inReach(b,p){
    return !b.wait&&b.pos.y>=p.y-.25&&b.pos.y<=p.y+1.55&&Math.hypot(p.x-b.pos.x,p.z-b.pos.z)<=2.15
 }
 window.addEventListener('keydown',e=>{
    if(e.code!=='KeyQ'||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||!eligible())return;
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)begin('key')
 },true);
 window.addEventListener('keyup',e=>{if(e.code==='KeyQ')finish('key')},true);
 canvas.addEventListener('mousedown',e=>{if(e.button===0&&document.pointerLockElement===canvas)begin('mouse')});
 window.addEventListener('mouseup',e=>{if(e.button===0)finish('mouse')});
 document.addEventListener('pointerlockchange',cancel);
 button.onpointerdown=e=>{
    if(e.button||charge)return;
    e.preventDefault();button.setPointerCapture(e.pointerId);begin(e.pointerId)
 };
 button.onpointerup=e=>finish(e.pointerId);
 button.onpointercancel=button.onlostpointercapture=e=>{if(charge?.source===e.pointerId)cancel()};
 button.oncontextmenu=e=>e.preventDefault();
 function draw(here,now,dt,night){
    const active=ready&&here&&Math.hypot(here.x-46,here.z-200)<100;
    group.visible=!!active;
    hud.hidden=!active||getPlayer()?.m.riding||Math.abs(here.x-46)>41||Math.abs(here.z-200)>61||here.y>5;
    entryHint(here);
    if(hud.hidden){if(charge)cancel();near=null}
    if(!active)return;
    guide.visible=false;
    const age=Math.min(.115,(now-latest)/1000);
    let rolling=false;
    near=null;
    for(const b of balls){
       const {mesh,ring,shade,pos,vel}=b;
       predicted.copy(b.target).addScaledVector(vel,age);
       predicted.y=Math.max(base,predicted.y-7.5*age*age);
       if(b.wait||vel.lengthSq()===0)predicted.copy(b.target);
       const dx=predicted.x-pos.x,dz=predicted.z-pos.z;
       const distance=predicted.distanceTo(pos);
       const k=distance<.004?1:1-Math.exp(-dt*28);
       pos.lerp(predicted,k);
       if(dx||dz)mesh.rotateOnWorldAxis(axis.set(dz,0,-dx).normalize(),Math.hypot(dx,dz)*k/radius);
       mesh.material.emissiveIntensity=night?.54:.025;
       ring.position.set(pos.x,.321,pos.z);shade.position.set(pos.x,.316,pos.z);
       shade.material.opacity=.54/Math.max(1,pos.y+.25);
       const reach=inReach(b,here);
       ring.visible=!b.wait;ring.material.opacity=reach?1:.48;
       ring.scale.setScalar(reach?1.24:1);
       if(reach&&(!near||pos.distanceToSquared(here)<near.pos.distanceToSquared(here)))near=b;
       if(distance>.004||(age<.115&&vel.lengthSq()>0))rolling=true
    }
    if(!hud.hidden){
       if(charge&&(!eligible()||getPlayer().laughSince!=null))cancel();
       const ball=charge?.ball||near||balls.reduce((a,b)=>a.pos.distanceToSquared(here)<b.pos.distanceToSquared(here)?a:b);
       if(near){
          guide.visible=true;guide.position.set(near.pos.x,.327,near.pos.z);
          getPlayer().camera.getWorldDirection(aim);
          guide.rotation.y=Math.atan2(-aim.x,-aim.z);
          guide.scale.z=charge?1+clamp((now-charge.at)/900,0,1):1
       }
       const d=Math.round(Math.hypot(here.x-ball.pos.x,here.z-ball.pos.z));
       let bearing='';
       if(!near){
          getPlayer().camera.getWorldDirection(aim);
          const x=ball.pos.x-here.x,z=ball.pos.z-here.z;
          const turn=Math.atan2(aim.x*z-aim.z*x,aim.x*x+aim.z*z);
          bearing='↑↗→↘↓↙←↖'[(Math.round(turn*4/Math.PI)+8)%8]+' '
       }
       text(info,ball.wait?'即将复位':bearing+names[ball.i]+(near?'':' · '+d+' m'));
       text(tip,charge?'松开射门':onPhone()?'按住蓄力':document.pointerLockElement===canvas?'按住左键蓄力':'按住 Q 蓄力 · 抬镜挑射');
       if(charge)bar.style.transform='scaleX('+kickPower(now-charge.at)+')';
       button.classList.toggle('ready',!!near)
    }
    if(rolling||charge)refresh()
 }
 return {receive,event,draw,cancel,clear,miss(){announce('没踢到，再试一次')},
    charging:()=>!!charge,pose:()=>motion.sample(performance.now()),
    active:()=>ready,balls:()=>balls}
}
