import * as T from 'three';
import {campusCatsView,catStops} from './cats.js';
import {screenQuality} from './quality.js';
import {graphicsRecovery} from './graphics-recovery.js';
import {levelFor} from './ride.js';
import {carIcon,driving} from './drive.js';
import {driveStarts,north as drivePoint} from './drive-stairs.js';
import {thirdPerson} from './follow.js';
import {createMotor} from './motor.js';
import {createAvatar} from './characters.js';
import {startLive} from './live.js';
import {loadPublicMap} from './map-cache.js';
import {campusName,mapLabels,girlsNorth,girlsSouth,girlsWing} from './campus-names.js';
import {pondEncounter} from './pond.js';
import {petController} from './petting.js';
import {classroomExam} from './exam.js';
import {phoneControls} from './mobile.js';
import {mouseLook} from './mouse-look.js';
import {instantCamera} from './instant.js';
import {laughControl} from './laugh-control.js';
let drawLive,mobile,exam;
import {surfaces} from './surfaces.js';
import playerConfig from './player.json';
import {mapSpec,toWorld,toMap} from './campus-data.js';
let player;
import {newYearScene} from './newyear.js';
import {skinPicker} from './skins.js';
import {winterScene} from './winter.js';
import {nightScene} from './night.js';
import {optimize,bytes,canopySimplifier} from './preview-mesh.js';
let visibleSet;
import * as outside from './outdoors.js';
import * as walk from './walk.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {labels,rooms,places,layout} from './campus-data.js';
import {presets,N,roomTitle,landings,heightAt,isVenue,towerStops,venueText,spotList,lookAtStop,shopNext,starts} from './campus.js';
const el=id=>document.getElementById(id), scene=new T.Scene();
const v=(x,y,z)=>new T.Vector3(x,z,-y);
const survey=new T.OrthographicCamera(-1,1,1,-1,1,3500);
const fly=new T.PerspectiveCamera(59,innerWidth/innerHeight,.12,4500);
fly.rotation.order='YXZ';
let camera=survey;
const cover=el('cover'),publicTour=!!cover.dataset.model;
const announce=(message,value)=>{
 el('loadState').textContent=message;
 el('progress').value=value
};
function failed(message){
 el('loadState').textContent=message;el('progress').hidden=true;
 el('retry').hidden=false;el('retry').onclick=()=>location.reload()
}
let webgl;
try{webgl=new T.WebGLRenderer({antialias:true,alpha:false})}
catch(e){failed('浏览器无法启动 WebGL 2。请开启硬件加速，或换用支持 WebGL 2 的浏览器。');throw e}
const quality=screenQuality(webgl,()=>redraw());
webgl.setClearColor(0xd2dade);el('stage').append(webgl.domElement);
webgl.shadowMap.enabled=true;webgl.shadowMap.type=T.PCFSoftShadowMap;webgl.shadowMap.autoUpdate=false;
const sun=new T.DirectionalLight(0xfff6e7,2.22);
sun.position.copy(v(340,-630,715));sun.castShadow=true;
const shadowSize=matchMedia('(pointer:coarse)').matches?2048:3072;
sun.shadow.mapSize.set(shadowSize,shadowSize);
Object.assign(sun.shadow.camera,{top:400,left:-400,right:400,bottom:-400,near:50,far:1900});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00015;sun.shadow.normalBias=.175;
const hemi=new T.HemisphereLight(0xf4faff,0xdee6f2,1.58);
scene.add(sun,hemi);
const floor=new T.Mesh(new T.PlaneGeometry(18000,18000),new T.MeshStandardMaterial({color:0xa5b8b4,roughness:1}));
floor.rotation.x=-Math.PI/2;floor.position.y=-3.84;floor.receiveShadow=true;scene.add(floor);
const sky=new T.Mesh(new T.SphereGeometry(3400,48,24),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,
 vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
 fragmentShader:'varying vec3 dir; void main(){float k=pow(max(normalize(dir).y,0.),.54); gl_FragColor=vec4(mix(vec3(.83,.91,.93),vec3(.062,.354,.83),k),1.);\n#include <colorspace_fragment>\n}'
}));
sky.visible=false;sky.renderOrder=32000;floor.renderOrder=31000;scene.add(sky);
const mist=new T.FogExp2(0xdde9ef,.0025);
let illuminate,night=false,winter=null;
const holiday=document.createElement('button');
holiday.id='newYear';holiday.className='holidaySwitch';holiday.setAttribute('aria-pressed','false');
el('walkNight').after(holiday);
const overviewHoliday=holiday.cloneNode(true);
overviewHoliday.id='overviewNewYear';el('night').after(overviewHoliday);
let gala=null,galaTimer=0,skinRequest=0;
const skinName=()=>winter?'winter':gala?'year':'none';
const {dialog:festival,sync:syncSkins}=skinPicker([holiday,overviewHoliday],skinName,selectSkin,()=>halt());
async function selectSkin(name){
 const request=++skinRequest;
 if(name===skinName())return;
 // Keep the current scene intact until the new one is ready.
 let snow;
 if(name==='winter'){
    try{snow=await winterScene(webgl)}
    catch(error){console.error('圣诞皮肤载入失败',error);return}
    if(request!==skinRequest){snow.dispose();return}
 }
 if(gala){
    clearTimeout(galaTimer);galaTimer=0;gala.dispose();gala=null
 }
 if(winter){winter.dispose();winter=null}
 if(snow){winter=snow;scene.add(winter.group)}
 if(name==='year')gala=newYearScene(scene,webgl,Date.now);
 document.body.classList.toggle('christmas',!!winter);
 document.body.classList.toggle('newYear',!!gala);
 syncSkins();
 if(name==='none')redraw();
 else setNight(true)
}
function setNight(value){
 night=value;
 document.body.classList.toggle('night',night);
 for(const id of ['night','walkNight']){
    toggle(id,night);
    const text=night?'日景':'夜景';
    el(id).querySelector('span').textContent=text;
    el(id).title='切换到'+text+' (N)';
    el(id).setAttribute('aria-label','切换到'+text);
 }
 redraw()
}
for(const id of ['night','walkNight'])el(id).onclick=()=>{setNight(!night);el(id).blur()};

const orbit=new OrbitControls(camera,webgl.domElement);
orbit.minPolarAngle=.001;orbit.maxPolarAngle=Math.PI*.482;orbit.zoomToCursor=true;orbit.screenSpacePanning=false;
orbit.minZoom=.21;orbit.maxZoom=52;orbit.rotateSpeed=.78;
const point=(a)=>v(...a);
let model,idx=0,names=false,trees=true,picked=null,down=null;
const anchors=mapLabels(labels).sort((a,b)=>a.view-b.view).map(l=>{
  const t=document.createElement('span'),parts=l.name.match(/^(.+?)(（.+?）)(.*)$/);
  if(parts){
     const alias=document.createElement('em');alias.textContent=parts[2];
     if(!parts[3])t.className='buildingLabel';
     t.append(parts[1],alias,parts[3])
  }else t.textContent=l.name;
  const width=t.className?Math.max(parts[1].length,parts[2].length):l.name.length;
  el('labels').append(t);return {l,t,p:v(l.x,l.y,l.z),half:width*6+9,h:t.className?44:32};
}).sort((a,b)=>b.h-a.h);
const labelOffsets=[[0,0],[0,7]];
for(let step=1;step<=5;step++){
   for(let side=0;side<=step;side++){
      const lift=(step-side)*11;
      labelOffsets.push([-side*13,lift]);
      if(side)labelOffsets.push([side*13,lift])
   }
}
// Draw on demand. Multiple orbit/pointer events in the same refresh only need one pass.
let pendingMove=false,pending=0,inLayout=false,waterTimer=0,pendingWater=false;
const waterMode=el('waterMode'),waterKey='zhyz.water.v1';
waterMode.value=matchMedia('(pointer:coarse)').matches||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)?'waves':'full';
try{
 const saved=localStorage.getItem(waterKey);
 if(['full','waves','off'].includes(saved))waterMode.value=saved
}catch{}
const recoveryURL=new URL(location.href);
if(recoveryURL.searchParams.has('recoverWater')){
 const safe=recoveryURL.searchParams.get('recoverWater');
 if(safe==='waves'||safe==='off')waterMode.value=safe;
 recoveryURL.searchParams.delete('recoverWater');
 history.replaceState(history.state,'',recoveryURL)
}
const graphics=graphicsRecovery(webgl,{
 water:waterMode,
 pause(){
    halt();photo.pause();quality.pause();cancelWaterFrame();
    // Release the old renderer’s event listeners for objects that can be
    // resized, replaced or removed after recovery. Keep their CPU data.
    const owned=new Set();
    scene.traverse(o=>{
       if(o.geometry)owned.add(o.geometry);
       if(o.isInstancedMesh)owned.add(o);
       if(o.skeleton?.boneTexture)owned.add(o.skeleton.boneTexture);
       if(o.isReflector)owned.add(o.getRenderTarget());
       if(o.material)for(const m of [o.material].flat()){
          if(m.map&&!m.map.isRenderTargetTexture)owned.add(m.map);
          owned.add(m)
       }
    });
    if(sun.shadow.map)owned.add(sun.shadow.map);
    for(const item of owned)item.dispose();
    cancelAnimationFrame(pending);pending=0;
    clearTimeout(turnTimer);clearTimeout(flightTimer);
    turnUntil=turnTime=flightUntil=flightTime=0;
    turnRate=0;turnSwift=false
 },
 resume(){
    quality.resize();
    if(!visibleSet||inLayout)return;
    if(photo.active)photo.layout();
    redraw();
    if(visit&&(visit.guide||player.settling())&&el('liveCard')?.hidden!==false)startMoving()
 }
});
waterMode.onchange=()=>{
 try{localStorage.setItem(waterKey,waterMode.value)}catch{}
 waterMode.blur();redraw()
};
const measure=el('perfPanel'),meter=el('meter'),fps=el('fps');
let lastDraw=0,windowStart=0,frames=0,recent=0,reportTime=0,sleepTimer=0;
function scheduleView(moving=true,forWater=false){
 if(inLayout||graphics.paused)return;
 if(pending){if(moving)pendingMove=true;if(!forWater)pendingWater=false;return}
 pendingMove=moving;pendingWater=forWater;
 pending=requestAnimationFrame(()=>{
    const waterOnly=pendingWater;moving=pendingMove;
    pending=0;pendingWater=false;
    if(waterOnly&&document.hidden)return;
    // A pending movement tick renders after stepping the motor. Let it own
    // this frame. redraw() cancels the fallback, unless movement just ended.
    if(raf)scheduleView(moving,waterOnly);else redraw(moving)
 })
}
function cancelWaterFrame(){
 if(waterTimer){clearTimeout(waterTimer);waterTimer=0}
 if(pendingWater){cancelAnimationFrame(pending);pending=0;pendingWater=false}
}
function scheduleWaterFrame(){
 const water=visibleSet?.water;
 if(waterTimer||pending||raf||inLayout||section||!colored||document.hidden||!water?.waiting())return;
 waterTimer=setTimeout(()=>{
    waterTimer=0;
    if(pending||raf||inLayout||section||!colored||document.hidden)return;
    if(water.wantsFrame())scheduleView(false,true);
    else scheduleWaterFrame(); // Wait for the GPU sample without drawing another frame.
 },water.interval);
}
function stats(moving){
 if(measure.hidden)return;
 const now=performance.now(),info=webgl.info.render;
 if(moving){
   if(!lastDraw||now-lastDraw>300){windowStart=now;frames=0;recent=0}
   else if(now-lastDraw>4)frames++;
   lastDraw=now;
   if(now-windowStart>=430){recent=Math.round(1000*frames/(now-windowStart));windowStart=now;frames=0}
 }
 if(now-reportTime>165){
   reportTime=now;
   fps.textContent=recent?(moving?'':'上次 ')+recent+' FPS':moving?'采样中':'静止';
   el('calls').textContent=info.calls.toLocaleString();
   el('triangles').textContent=(info.triangles/1e4).toFixed(1)+' 万';
   el('pixels').textContent=webgl.domElement.width+' × '+webgl.domElement.height
 }
 clearTimeout(sleepTimer);
 sleepTimer=setTimeout(()=>{
   if(!measure.hidden){fps.textContent=recent?'上次 '+recent+' FPS':'静止';
     el('calls').textContent=webgl.info.render.calls.toLocaleString();
     el('triangles').textContent=(webgl.info.render.triangles/1e4).toFixed(1)+' 万';
     el('pixels').textContent=webgl.domElement.width+' × '+webgl.domElement.height}
 },360)
}
function performancePanel(){
 measure.hidden=!measure.hidden;toggle('meter',!measure.hidden);
 if(!measure.hidden){reportTime=lastDraw=recent=0;redraw()}
}
meter.onclick=performancePanel;
el('hideMeter').onclick=performancePanel;
const lastView=new T.Matrix4(),lastProjection=new T.Matrix4();
function sampleQuality(lens,moving){
 const changed=!lens.matrixWorld.equals(lastView)||!lens.projectionMatrix.equals(lastProjection);
 lastView.copy(lens.matrixWorld);lastProjection.copy(lens.projectionMatrix);
 quality.sample(changed&&moving&&!section&&!photo.active&&!document.hidden)
}
// Use actual translation, not redraw frequency: hovering, turning in place and
// photo mode should keep the selected water quality. Free flight is on demand,
// so it also needs a final redraw after the last movement event.
const flightEye=new T.Vector3();
let flightTime=0,flightUntil=0,flightTimer=0;
function passingBy(){
 if(camera!==fly||photo.active||section||document.hidden||(visit&&!player.m.riding)){
    if(flightTimer)clearTimeout(flightTimer);
    flightTime=flightUntil=flightTimer=0;
    return false
 }
 const now=performance.now(),dt=now-flightTime;
 const distance=flightEye.distanceTo(fly.position);
 const speed=visit?Math.hypot(player.m.flightSpeed,player.m.vy):distance*1000/Math.max(1,dt);
 flightTime=now;flightEye.copy(fly.position);
 if(distance>.001&&dt<250&&speed>(now<flightUntil?3:6)){
    flightUntil=now+220;
    clearTimeout(flightTimer);
    flightTimer=setTimeout(()=>{flightTimer=0;scheduleView(false)},225)
 }
 return now<flightUntil
}
// Only explicit camera rotation activates turn LOD. Network redraws and
// water animation alone must not change the surroundings.
let turnTime=0,turnUntil=0,turnTimer=0,turnRate=0,turnSwift=false
function noteTurn(radians){
 const now=performance.now(),dt=Math.min(80,Math.max(8,now-turnTime))
 turnRate=(now-turnTime>140?0:turnRate)*.6+Math.min(6,radians*1000/dt)*.4
 turnTime=now
 const active=now<turnUntil
 if(turnRate<(active ? .09 : .18))return
 turnSwift=turnRate>(active&&turnSwift ? .48 : .82)
 turnUntil=now+195
 clearTimeout(turnTimer)
 turnTimer=setTimeout(()=>scheduleView(false),205)
}
const updateCats=campusCatsView(scene,scheduleView),petting=petController();
const pond=pondEncounter(scene,scheduleView);
let pondTimer=0;
function redraw(moving=false){
 if(!visibleSet||inLayout||graphics.paused)return;
 cancelWaterFrame();
 if(pending){cancelAnimationFrame(pending);pending=0}
 illuminate?.(night,section,winter?.mask);
 sky.visible=camera===fly;scene.fog=sky.visible?mist:null;
 drawLive?.applyLocalLook();
 if(visit)player.world.setTrees(trees);
 pond.update(visit?player:null,visibleSet.water.garden,photo.active);
 const kick=visit&&!player.m.riding&&drawLive?.kickPose();
 const follow=car.active?car.view(fly,night):visit?player.view(visit,fly,night,player.laughSince,drawLive?.onPitch(),kick,mountName,levelFor(quality.light),petting.active||pond.pose):camera;
 const lens=photo.active?photo.camera:follow;
 if(car.active)car.updateDetail(lens,photo.active&&photo.hideSelf);
 else if(photo.active){
    player.root.visible=!photo.hideSelf;
    if(photo.hideSelf)player.shadow.visible=false
 }
 if(visit){
    const mode=el('perspective');
    const next=player.first?'第三人称':'第一人称';
    if(mode.textContent!==next){
       mode.textContent=next;
       mode.title='切换至'+next+' (X)'
    }
    if((!car.active&&player.cameraMoving)||player.laughSince!=null||kick)scheduleView()
 }
 lens.updateMatrixWorld();
 sampleQuality(lens,moving);
 drawLive?.(night,winter,photo.active?photo:null);
 if(winter){
    winter.update(lens,visit?player:null,night,el('winterHat')?.checked??true,section);
    if(!section&&!raf&&!document.hidden)scheduleView(false)
 }
 if(gala){
    clearTimeout(galaTimer);galaTimer=0;
    if(gala.update(lens,section||document.hidden||!night||camera!==fly,quality.reduced)&&!raf){
       galaTimer=setTimeout(()=>{if(!document.hidden&&gala&&!raf)scheduleView(false)},mobile||quality.reduced?25:12)
    }
 }
 sky.position.copy(lens.position);
 const transit=passingBy();
 const nearbyCat=updateCats(lens,night,section||document.hidden||transit);
 exam?.update();
 petting.feedback(lens);
 pond.feedback(lens);
 const turning=camera===fly&&!photo.active&&!section&&!picked&&colored&&performance.now()<turnUntil
 const hopping=visibleSet(lens,section,quality.reduced&&moving&&!photo.active,visit?player.root:null,{
    normalView:!photo.active&&!picked&&colored,
    turning,swift:turning&&turnSwift,transit,enabled:!transit&&waterMode.value!=='off'&&colored&&!section&&!document.hidden,
    reflect:waterMode.value==='full',night,trees,winter:!!winter,shoot:photo.shooting,
    campus:model,sky,floor
 });
 visibleSet.water.render(lens,photo.active?photo:null);
 stats(moving);
 if((hopping||nearbyCat||pond.locked)&&!raf&&!document.hidden)scheduleView(false);
 if(pond.active&&!pondTimer&&!raf&&!document.hidden){
    pondTimer=setTimeout(()=>{pondTimer=0;if(pond.active&&!raf&&!document.hidden)scheduleView(false)},40)
 }
 scheduleWaterFrame();
 if(section){
   for(const {el,node} of section.marks||[]){
      const p=node.clone().project(survey);
      el.style.left=(p.x+1)*innerWidth/2+'px';el.style.top=(1-p.y)*innerHeight/2+'px';
   }
   return
 }
 if(!names)return;
 const boxes=[],W=innerWidth,H=innerHeight;
 for(const {t,l,p,half:w,h} of anchors){
  const a=p.clone().project(camera),baseX=(1+a.x)*W/2,baseY=(1-a.y)*H/2-13;
  if(a.z < -1||a.z>1||baseX<w||baseX>W-w||baseY>H-85||(camera.zoom<1.2&&idx===0&&l.view>0)){
    t.style.display='none';continue
  }
  // Keep adjacent wings legible. Only the caption moves, never the roof anchor.
  let x,y,placed=false;
  for(const [dx,dy] of labelOffsets){
     x=baseX+dx;y=baseY-dy;
     if(x>=w&&x<=W-w&&y>=(W<620?119:66)+h&&
        !boxes.some(([X,Y,r,height])=>y>Y-height&&Y>y-h&&Math.abs(X-x)<w+r+5)){
        placed=true;break
     }
     if(!t.className)break
  }
  if(!placed){t.style.display='none';continue}
  if(t.className){
     t.style.setProperty('--leader',Math.hypot(x-baseX,12+baseY-y)+'px');
     t.style.setProperty('--angle',Math.atan2(x-baseX,12+baseY-y)+'rad')
  }
  t.style.display='block';t.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-100%)';
  boxes.push([x,y,w,h]);
 }
}
orbit.addEventListener('change',scheduleView);
const forest=[];
const shades=[];
let colored=true;
el('paint').onclick=()=>{
 unpick();colored=!colored;toggle('paint',colored);
 for(const [mesh,paint,white] of shades)mesh.material=colored?paint:white;
 redraw()
};
function unpick(){if(picked)picked.traverse(o=>{if(o.isMesh)o.material.emissive.set(0x000000)});picked=null;el('info').style.display='none'}
function frame(i){
 if(!model)return;
 if(visit)endWalk();
 if(section)restoreCampus();
 if(i>=19&&camera!==fly){
   beforeFlight=idx;camera=fly;orbit.enabled=false;
   document.body.classList.add('flying');toggle('fly',true);el('fly').textContent='退出飞行'
 }
 idx=i;unpick();
 if(camera===fly){goFly(i);return}
 const W=innerWidth,H=innerHeight,ratio=W/H;
 let [,dir,c,w,h]=presets[i];
 if(i===0&&ratio<.98)dir=[.38,-1,1.21];
 const d=point(dir).normalize();const right=new T.Vector3().crossVectors(camera.up,d).normalize(),up=new T.Vector3().crossVectors(d,right);
 let target;
 if(!c){
   let x0=1e6,x1=-1e6,y0=1e6,y1=-1e6;
   for(const b of border){
      const p=v(...b,0),x=p.dot(right),y=p.dot(up);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   }
   w=x1-x0+20;h=y1-y0+24;
   target=right.multiplyScalar((x1+x0)/2).addScaledVector(up,(y1+y0)/2+6)
 }else target=point(c);
 const ht=Math.max(h/Math.max(.38,1-(W<620?232:192)/H),w/ratio*1.08);
 if(W<620)target.addScaledVector(up,ht*.034);
 Object.assign(camera,{left:-ht*ratio/2,right:ht*ratio/2,top:ht/2,bottom:-ht/2,zoom:1});
 camera.position.copy(target).addScaledVector(d,1120);
 orbit.target.copy(target);camera.lookAt(target);camera.updateProjectionMatrix();orbit.update();
 activePreset(i);
 redraw()
}
function activePreset(i){
 const list=el('sights');
 list.value=i>=0?String(i):'';
}
function toggle(id,flag){el(id).classList.toggle('active',flag);el(id).setAttribute('aria-pressed',flag)}
el('trees').onclick=()=>{trees=!trees;toggle('trees',trees);for(const a of forest)a.visible=trees;webgl.shadowMap.needsUpdate=true;redraw()};
el('names').onclick=()=>{names=!names;toggle('names',names);el('labels').hidden=!names;redraw()};
el('visit').onclick=()=>teleport('classroom');
el('reset').onclick=()=>{if(camera===fly)setFlying(false);frame(0)};
const extras=el('extras');
presets.forEach(([name],i)=>el('sights').add(new Option(campusName(name),i)));
el('sights').onchange=e=>{
 const i=Number(e.target.value);
 extras.open=false;e.target.blur();
 if(i===40||i===41)westStart(i-40);else frame(i)
};
el('actions').addEventListener('click',e=>{
 if(e.target.closest('button')&&!['paint','trees'].includes(e.target.id))extras.open=false
});
document.addEventListener('pointerdown',e=>{if(!extras.contains(e.target))extras.open=false});
for(const [id,title] of places){el('pano').append(new Option(campusName(title),id))}
el('pano').onchange=e=>{extras.open=false;if(e.target.value)window.open('https://www.720yun.com/t/40vkcl2mrpw?scene_id='+e.target.value,'_blank','noopener');e.target.selectedIndex=0;e.target.blur()};
// Slice an actual storey of the GLB. No second floor-plan model or remote assets.
let section=null,chosenWing='厚德楼 ①',chosenLevel=3;
const wingPicker=el('wing'),levelPicker=el('level');
const classroomNames=[...new Set(rooms.filter(r=>!r.dorm).map(r=>r.wing))].sort((a,b)=>campusName(a).localeCompare(campusName(b),'zh'));
for(const w of classroomNames)wingPicker.add(new Option(campusName(w),w));
const dormGroup=document.createElement('optgroup');dormGroup.label='宿舍与教师公寓';
for(const name of new Set(walk.cores.filter(c=>c.dorm).map(c=>c.name)))dormGroup.append(new Option(campusName(name),name));
wingPicker.append(dormGroup);
function servicePins(cores,z){
 const host=el('pins');host.replaceChildren();section.marks=[];
 function add(c,u,v,label,i,isWash=false){
    const b=document.createElement('button');b.textContent=label;
    b.className=isWash?'wcPin':'stairPin';b.title=campusName(chosenWing)+' · '+chosenLevel+' 层 · '+(isWash?'洗手区':c.desc+'楼梯');
    b.onclick=()=>{selectWalk(i,chosenLevel-1);if(isWash)autoWalk('wash')};
    host.appendChild(b);section.marks.push({el:b,node:point(walk.pt(c,u,v,z+1.66))});
 }
 cores.forEach((c,i)=>{
    if(chosenLevel>(c.start||0)&&chosenLevel<=c.n)add(c,0,-3.94,'梯'+(i+1),walk.cores.indexOf(c))
 });
 const wc=walk.washes[cores[0].wc];
 if(chosenLevel>wc.n)return;
 const near=cores.reduce((a,b)=>Math.hypot(wc.x-b.x,wc.y-b.y)<Math.hypot(wc.x-a.x,wc.y-a.y)?b:a);
 add(wc,0,-1.3,'洗手',walk.cores.indexOf(near),true)
}
const sectionKit=new T.Group();
const sectionBar=new T.BoxGeometry(1,1,1);
const ink=new T.MeshBasicMaterial({color:0x34515a});
const focusMat=new T.MeshBasicMaterial({color:0x219783,transparent:true,opacity:.24,depthWrite:false});
const highlight=new T.Mesh(sectionBar,focusMat);highlight.visible=false;
scene.add(sectionKit,highlight);
// Cap only the cut edges of the classroom partitions. Doors and windows stay open.
function showPartitions(bays){
 sectionKit.clear();highlight.visible=false;
 for(const r of bays){
   // The double doors, angled podium and pantry walls are in the model.
   if(r.wingBounds)continue;
   const c=Math.cos(r.a),s=Math.sin(r.a),[x,y,z]=r.centre,w=r.width,d=r.depth;
   function cap(u,t,width,depth){
      const bar=new T.Mesh(sectionBar,ink);
      bar.position.copy(v(x+c*u-s*t,y+s*u+c*t,z+1.74));bar.scale.set(width,.015,depth);
      bar.rotation.y=r.a;sectionKit.add(bar)
   }
   if(r.dorm){
     for(const side of [-1,1]){
       cap(side*w*.5,0,.161,d+.15);
       cap(side*(w+1.19)*.25,d*.5,(w-1.19)/2,.174);
       if(!r.gateRoom)cap(side*(w+2.38)*.25,-d*.5,(w-2.38)/2,.227)
     }
     if(r.gateRoom){
       let start=-w/2;
       for(const x of r.windows){
          cap((start+x-.803)/2,-d*.5,x-.803-start,.233);
          start=x+.803
       }
       cap((start+w/2)/2,-d*.5,w/2-start,.233)
     }
     continue
   }
   for(const side of [-1,1]){
     cap(side*w*.5,0,.221,d+.21);
     cap(side*(w*.5-.21),d*.5,.42,.24);
     cap(side*(w*.5-1.805),d*.5,.41,.24);
     cap(side*(w*.5-.03275*w),-d*.5,w*.0655,.24);
     cap(side*w*.5,d*.5+r.walk-.208,.44,.436)
   }
   cap(0,d*.5+r.walk-.208,.44,.436);cap(0,-d*.5,.131*w,.238);cap(0,d*.5,.574,.238)
 }
}
function restoreCampus(){
 if(!section)return;
 sectionKit.clear();highlight.visible=false;
 for(const [mesh,visible] of section.hidden)mesh.visible=visible;
 webgl.clippingPlanes=[];webgl.shadowMap.enabled=true;webgl.shadowMap.needsUpdate=true;
 floor.visible=true;el('labels').hidden=!names;
 webgl.domElement.style.cursor='';section=null;document.body.classList.remove('section');
}
function sliceFloor(){
 const row=rooms.filter(r=>r.wing===chosenWing);
 const cores=walk.cores.filter(w=>w.name===chosenWing);
 const stair=cores[0];
 el('slice').querySelector('strong').textContent=stair.dorm?'宿舍剖视':'教学楼剖视';
 const storeys=Array.from({length:Math.max(...cores.map(c=>c.n))},(_,i)=>i+1);
 if(!storeys.includes(chosenLevel))chosenLevel=storeys[0];
 wingPicker.value=chosenWing;levelPicker.replaceChildren(...storeys.map(i=>new Option(i+' 层',i)));
 levelPicker.value=String(chosenLevel);
 const bays=row.filter(r=>r.floor===chosenLevel);
 const z=stair.z+(chosenLevel-1)*stair.step,a=bays[0]?.a??stair.a;
 servicePins(cores,z);
 const c=Math.cos(a),s=Math.sin(a);
 const boundary=cores.flatMap(t=>[walk.pt(t,2.26,2.9),walk.pt(t,-2.26,-7)]);
 const wc=walk.washes[stair.wc];boundary.push(walk.pt(wc,-3.65,-6.9),walk.pt(wc,3.65,2.9));
 const vertices=[...boundary,...bays.map(b=>b.centre)];
 const u=vertices.map(p=>p[0]*c+p[1]*s),v=vertices.map(p=>-p[0]*s+p[1]*c);
 const lo=Math.min(...u),hi=Math.max(...u),bot=Math.min(...v),top=Math.max(...v);
 const id=stair.k;
 const m=(lo+hi)*.5+(id===27?-4:id===69?3:[40,41,65].includes(id)?1.4:id===29?2:!stair.room?0:-1.4);
 const n=(bot+top)*.5+(id===27?1.4:!stair.room?0:-1.3);
 const target=point([m*c-n*s,m*s+n*c,z+.63]);
 const direction=point([-s+.14*c,c+.14*s,1.53]).normalize();
 const ratio=innerWidth/innerHeight;
 const height=Math.max((hi-lo+(id===27?21:id===29?15:!stair.room?6:12))*1.07/ratio,(top-bot+(id===27?22:!stair.room?4:12))*.99/Math.max(.43,1-193/innerHeight));
 el('sliceHelp').textContent=stair.room?'红色楼梯和蓝色洗手区可进入　·　点击房间到门口　·　房间划分为估计':'点击寝室到门口　·　红色楼梯和蓝色洗手区可进入　·　分间与床位为示意';
 if(id===63&&chosenLevel===1)el('sliceHelp').textContent='一楼架空层可穿行　·　红色楼梯和蓝色洗手区可进入';
 showPartitions(bays);
 section.hover=null;section.bays=bays;
 section.z=z;
 for(const [o] of section.hidden)o.visible=(o.userData.wing||o.userData.name||o.name)===chosenWing;
 webgl.clippingPlanes=[new T.Plane(new T.Vector3(0,-1,0),z+1.75),new T.Plane(new T.Vector3(0,1,0),.23-z)];
 Object.assign(survey,{left:-height*ratio/2,right:height*ratio/2,top:height/2,bottom:-height/2,zoom:1});
 survey.position.copy(target).addScaledVector(direction,110);survey.lookAt(target);
 survey.updateProjectionMatrix();orbit.target.copy(target);orbit.update();redraw()
}
function openSection(){
 if(!model||section)return;
 if(camera===fly){
   const closest=rooms.reduce((a,b)=>point(a.centre).distanceToSquared(fly.position)<point(b.centre).distanceToSquared(fly.position)?a:b);
   if(visit?.core&&!visit.core.facility){chosenWing=visit.core.name;chosenLevel=floorAt()+1}
   else if(point(closest.centre).distanceTo(fly.position)<13){
     chosenWing=closest.wing;chosenLevel=closest.floor
   }
   setFlying(false)
 }
 unpick();activePreset(-1);
 section={hidden:model.children.map(o=>[o,o.visible])};
 floor.visible=false;webgl.shadowMap.enabled=false;el('labels').hidden=true;
 document.body.classList.add('section');sliceFloor()
}
function hitBay(ray){
 const pos=new T.Vector3();
 if(!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-section.z),pos))return;
 for(const r of section.bays){
   const [x,y,z]=r.centre;
   const dx=pos.x-x,dy=-pos.z-y,c=Math.cos(r.a),s=Math.sin(r.a);
   if(Math.abs(dx*c+dy*s)>r.width/2||Math.abs(dy*c-dx*s)>r.depth/2)continue;
   return r
 }
}
webgl.domElement.addEventListener('pointermove',e=>{
 if(!section||e.buttons)return;
 const ray=new T.Raycaster();ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera);
 const r=hitBay(ray);
 if(section.hover===r)return;
 section.hover=r;highlight.visible=!!r;
 webgl.domElement.style.cursor=r?'pointer':'grab';
 if(r){
    highlight.position.copy(point(r.centre));highlight.position.y+=.029;
    highlight.scale.set(r.width-.24,.02,r.depth-.24);highlight.rotation.y=r.a
 }
 redraw()
});
function enterBay(ray){
   const r=hitBay(ray);
   if(!r)return;
   const [u,v,z]=r.entry,c=Math.cos(r.a),s=Math.sin(r.a);
   if(r.wingBounds){
      enterGymWing(r);
      return
   }
   if(r.dorm){
      const ci=walk.cores.findIndex(t=>t.k===r.block);
      selectWalk(ci,r.floor-1);walkPosition([u-s*1.33,v+c*1.33,z]);
      fly.lookAt(point([u+s*4,v-c*4,z+1.42]));visit.place='寝室门口';walkHud();redraw();return
   }
   const view=t=>point([u-s*t,v+c*t,z+1.58]);
   restoreCampus();frame(0);frame(20);
   fly.position.copy(view(r.walk-.63));fly.lookAt(view(-3.5));
   groundHeight=grade();updateFlight()
}
el('section').onclick=openSection;
el('back').onclick=()=>{restoreCampus();frame(0)};
wingPicker.onchange=()=>{chosenWing=wingPicker.value;wingPicker.blur();sliceFloor()};
levelPicker.onchange=()=>{chosenLevel=Number(levelPicker.value);levelPicker.blur();sliceFloor()};
function size(){
 if(!graphics.paused)quality.resize();fly.aspect=innerWidth/innerHeight;fly.updateProjectionMatrix();
 if(photo.active)photo.layout();
 if(section)sliceFloor();else if(camera===fly)redraw();else frame(idx)
}
window.addEventListener('resize',size);
webgl.domElement.addEventListener('pointerdown',e=>down=mouse.locked()?null:[e.clientX,e.clientY]);
webgl.domElement.addEventListener('pointerup',e=>{
  if(visit||e.button!==0||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return;
  const ray=new T.Raycaster();ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera);
  if(section){enterBay(ray);return}
  unpick();
  for(const hit of ray.intersectObjects(model.children.filter(a=>!a.userData.layer?.startsWith('08')),true)){
    let a=hit.object;while(a.parent!==model&&a.parent)a=a.parent;
    const m=a.userData;if(!m.layer||m.layer.startsWith('08'))continue;
    if(m.layer.startsWith('07')&&!(m.name||a.name).startsWith('创美'))break;
    picked=a;a.traverse(o=>{if(o.isMesh)o.material.emissive.set(0x126d64)});
    const box=el('info');box.replaceChildren();
    const sourceName=m.name||a.name;
    const four=(m.wing||sourceName)===girlsFour.name;
    const title=document.createElement('strong');title.textContent=sourceName==='至美楼'?girlsWing(-hit.point.z):campusName(sourceName);box.append(title);
    const siteIndex=walk.cores.findIndex(c=>c.facility&&sourceName.startsWith(c.name));
    const access=walk.cores[siteIndex];
    const landmark=/疯狂水世界/.test(title.textContent)?'market':/架空停车/.test(title.textContent)?'parking':/^东门/.test(title.textContent)?'east':null;
    const src=four?'共 '+girlsFour.n+' 层（据在校生反馈）　·　寝室分间和床位为示意':landmark?(landmark==='market'?'按照片推绘门面，招牌和瓶装水陈列为创作布置':'按实拍和标注推绘，尺寸为估算'):access?(access.k===940?'窗带参考航拍，七个停靠层与内部折返梯为推绘':isVenue(access)?'外观参考全景照片，内部布局和尺寸为示意':access.theater?'孔雀园正门与一饭侧拱门由内通道相连。后厅楼梯通往二楼后排，前厅楼梯可上屋顶':access.facility==='hall'?'外观参考航拍，桌椅、档口与梯段按示意布置':'楼梯通往屋顶，笃行楼三层可到露台'):m.sleep_bays?'可进入寝室 · 分间、床位及楼梯位置为示意':m.classroom_bays?'外廊与教室按照片推绘，办公室与座位布局为示意':/女生[五六]栋宿舍/.test(title.textContent)?'层数按校方航拍中的相对高度估计':/门楼|内院外廊|男生[一二三]栋宿舍/.test(title.textContent)?'低门楼按 720 云与同型楼推绘':/棚下|排球场|篮球棚|张拉膜/.test(title.textContent)?'场地用途已核，划线数量与尺寸为估计':/石台|跨水/.test(title.textContent)?'参照池岸实拍及学校导览图，桥形为推绘':m.osm?'参考 OSM 图形　·　记录更新于 '+String(m.source_date).slice(0,4)+' 年':'依据校方资料推绘';
    box.append(document.createTextNode(src+(!four&&m.levels?'　·　'+(m.levels_estimated?'估计 ':'地图标注 ')+m.levels+' 层':'')));
    const place=labels.find(l=>l.scene&&l.name===(m.name||a.name)) || labels.find(l=>l.scene&&(m.name||a.name).startsWith(l.name+' ·'));
    if(place){
      const link=document.createElement('a');link.href='https://www.720yun.com/t/40vkcl2mrpw?scene_id='+place.scene;
      link.textContent='对照相关全景 ↗';link.target='_blank';link.rel='noopener';link.style.cssText='display:block;color:#006861;margin-top:5px';
      box.append(link);
    }
    if(/宿舍|门楼/.test(title.textContent)&&!place){
      const ref=document.createElement('a');ref.textContent='对照至贤楼（男生三栋宿舍） ↗';ref.href='https://www.720yun.com/t/40vkcl2mrpw?scene_id=59921634';
      ref.target='_blank';ref.rel='noopener';ref.style.cssText='display:block;color:#006861;margin-top:4px';box.append(ref)
    }else if(/排球场|棚下|篮球棚|张拉膜/.test(title.textContent)){
      const ref=document.createElement('a');ref.textContent='校方场地公告 ↗';ref.href='https://zhdyzx.cn/?q=node/18029';
      ref.target='_blank';ref.rel='noopener';ref.style.cssText='display:block;color:#006861;margin-top:4px';box.append(ref)
    }else if(/高三楼|体育馆|图书馆|创美泉|篮球场/.test(title.textContent)){
      const ref=document.createElement('a');ref.textContent='校方 2026 年实景照片 ↗';ref.href='https://zhdyzx.cn/?q=node/18142';
      ref.target='_blank';ref.rel='noopener';ref.style.cssText='display:block;color:#006861;margin-top:4px';box.append(ref)
    }
    if(landmark||four){
       const link=document.createElement('button');link.textContent=four?'去 '+girlsFour.n+' 楼走廊':landmark==='market'?'步行进店':'到这里步行';
       link.style.cssText='display:block;background:#00685e;color:white;margin-top:9px;padding:7px 12px';
       link.onclick=()=>teleport(four?'girlsFourTop':landmark);box.append(link)
    }
    if(access){
       const start=document.createElement('button');
       start.textContent=access.k===940?'从一楼上天文台':isVenue(access)?'步行进馆':access.facility==='hall'?'从饭堂外梯出发':'从一楼登顶';
       start.style.cssText='display:block;background:#00685e;color:white;margin-top:9px;padding:7px 12px';
       start.onclick=()=>selectWalk(siteIndex);box.append(start)
    }
    box.style.display='block';break
  }
  redraw()
});
// Flight controls use the same scene and raycaster as the survey view.
const grade=()=>heightAt(fly.position);
let groundHeight=0;
const canvas=webgl.domElement, held=new Set(), pad=new Map();
let beforeFlight=0,drag=null,raf=0,last=0,hasMoved=false;
const mouse=mouseLook(canvas,()=>!mobile&&model&&camera===fly&&!drag&&!el('cover'),rotateView);
const movement=['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
function halt({keepPet=false,keepLook=false}={}){
 car.stop();
 if(!keepPet)petting.stop();
 drawLive?.cancelKick?.();
 if(!keepLook)mouse.release();
 laughter.release();
 mobile?.reset();
 held.clear();pad.clear();drag=null;down=null;
 cancelAnimationFrame(raf);raf=0;
 for(const b of el('pad').children)b.classList.remove('pressed')
}
// Architectural stair walks. Free flight always remains available.
let visit=null;
const photo=instantCamera(webgl,scene,{
 prepare(){
   if(!visit||el('cover')||document.querySelector('dialog[open]'))return;
   mobile?.close();
   if(visit.guide)manualTakeover();
   halt({keepPet:true});
   if(petting.active||player.settling())startMoving();
   return player
 },
 redraw,scheduleView
});
exam=classroomExam({
 rooms,
 position:()=>visit?feet():null,
 pond:{
    get action(){return pond.action},
    ready:()=>visit&&!car.active&&(!player.m.air||player.m.riding)&&!photo.active&&!petting.active,
    start(){pond.interact(player,fly);if(player.settling())startMoving()}
 },
 eligible:()=>visit&&!player.m.riding&&!player.m.air&&!photo.active&&!petting.active,
 nearby:()=>updateCats.nearby(player),
 pet(cat){petting.start(cat,player,fly);startMoving()},
 prepare(keepLook){
    if(visit.guide)manualTakeover();
    mobile?.close();showNav(false);halt({keepLook})
 },
 resume(){if(visit&&player.settling())startMoving()}
});
const stairPick=el('stairPick');
stairPick.append(new Option('校园室外','campus'));
const stairName=c=>c.k===32?(c.x<-140?girlsSouth+' · 共用西梯':girlsNorth+' · 共用东梯'):campusName(c.name)+' · '+c.desc;
const academic=[['南区教学与实验楼',[65,41,40,63,66,64,62]],['行政区',[69,67]],['北区教学楼',[27,29]]];
for(const [label,keys] of academic){
 const group=document.createElement('optgroup');group.label=label;
 for(const k of keys)walk.cores.forEach((c,i)=>{if(c.k===k)group.append(new Option(stairName(c),i))});
 stairPick.append(group)
}
for(const [label,match] of [['图书馆、体育馆与天文台',isVenue],['宿舍与教师公寓',c=>c.dorm],['登顶楼梯',c=>c.facility==='roof'],['饭堂',c=>c.facility==='hall']]){
 const group=document.createElement('optgroup');group.label=label;
 walk.cores.forEach((c,i)=>{if(match(c))group.append(new Option(stairName(c),i))});stairPick.append(group)
}
const eye=1.56;
// Outdoor routing and the wayfinding panel share the same floor graphs as walking.
const tour=el('tourBox'),dest=el('targetList'),toLevel=el('targetLevel'),toPlace=el('targetRoom');
const homeIndex=walk.cores.findIndex(c=>c.k===206);
const stops=new Map();
function stopGroup(title,entries){
 const group=document.createElement('optgroup');group.label=title;
 for(const [key,name,site] of entries){
    stops.set(key,site);group.append(new Option(campusName(name),key))
 }
 dest.append(group)
}
const outdoorStops=outside.places.map((p,i)=>['p'+i,p.name,p]);
stopGroup('校园地标',outdoorStops.filter(([,name])=>name!=='教师公寓2'));
const mainWings=walk.cores.filter((t,i,a)=>a.findIndex(q=>q.k===t.k)===i);
stopGroup('图书馆、体育馆与天文台',mainWings.filter(isVenue).map(c=>['b'+c.k,c.name,c]));
stopGroup('登顶楼梯',mainWings.filter(c=>c.facility==='roof').map(c=>['b'+c.k,c.name,c]));
stopGroup('饭堂',mainWings.filter(c=>c.facility==='hall').map(c=>['b'+c.k,c.name,c]));
function destination(k){
 const c=walk.cores.find(c=>c.k===k&&c.primary)||mainWings.find(c=>c.k===k);
 return ['b'+k,c.name,c]
}
const sharedDorm=mainWings.find(c=>c.k===32);
stopGroup('宿舍楼',[...[209,206,208,207].map(destination),['b32s',girlsSouth,sharedDorm],['b32',girlsNorth,sharedDorm]]);
stopGroup('教师公寓',[destination(31),...outdoorStops.filter(([,name])=>name==='教师公寓2')]);
for(const [title,keys] of academic)stopGroup(title,keys.map(destination));
function markerFor(key,target){
 if(target?.k===32)return outside.routeGraph(target).targets[key==='b32s'?'0southWing':'0northWing'];
 return target?.k?walk.pt(target,0,1.34):target?.p
}
const theaterNames={foyer:'红毯前厅',sideDoor:'舞台侧门',stalls:'池座',dreamStage:'舞台',orchestra:'台前',balcony:'二层楼座',upperSeats:'楼座后排',
  rearEntry:'一饭侧拱门',rearFoyer:'池座后厅',rearStair:'后厅楼梯',innerHall:'前后厅内通道',rearUpper:'二楼后厅'};
const floorText=(c,j)=>c?.k===940&&j===6?'7 层 · 观景层':c?.facility==='gym'?(j?'看台':'场地'):c?.facility==='roof'&&j===c.n-1?'屋顶':(j+1)+' 层';
function destinationOptions(reset=true){
 const c=stops.get(dest.value);
 const inside=!!c?.k;
 el('targetFloor').hidden=!inside;
 if(!inside)return;
 if(reset){
   toLevel.replaceChildren(...Array.from({length:c.n},(_,j)=>new Option(floorText(c,j),j)));
   toLevel.value=c.theater?'0':c.facility==='roof'||c.k===940?String(c.n-1):c.facility?'0':'1'
 }
 const level=Number(toLevel.value);
 if(c.landingOnly===level+1){
    toPlace.replaceChildren(new Option('北端楼梯 · 饮水平台',''));return
 }
 if(isVenue(c)){
   const keys=c.k===940?(level===6?[...towerStops]:[]):c.k===28?['reading','shelves','desk']:level?['stand']:['court','stage','passage','wc'];
   if(!level)keys.push('gate');
   toPlace.replaceChildren(...keys.map(key=>new Option(campusName(venueText[key]),key)),new Option('楼梯口',''));return
 }
 if(c.facility){
   const opts=c.facility==='hall'?[new Option('就餐区','dine'),new Option('打饭窗口','serve')]:
       level===c.n-1?[new Option('屋面平台','deck')]:[];
   if(c.theater)for(const key of Object.keys(c.destinations[level])){
      if(theaterNames[key])opts.push(new Option(theaterNames[key],key))
   }
   if(c.k===219){
      if(level===2)opts.push(new Option('泳池屋顶露台','poolDeck'));
      if(!level)opts.push(new Option('游泳馆','pool'),new Option('校医室','clinic'),new Option('西侧架空层','colonnade'));
      outside.routeGraph(c).bays[level].forEach((r,j)=>opts.push(new Option((r.a?'西翼':'南翼')+'教室 '+(j+1),'bay'+j)));
   }
   if(!level&&c.lobby)opts.push(new Option('首层展厅','exhibit'));
   if(!level&&c.entry)opts.push(new Option('一楼正门','gate'));
   if(c.destinations?.[level]?.veranda)opts.push(new Option('二楼外廊','veranda'));
   if(c.destinations?.[level]?.balcony)opts.push(new Option('露天阳台','balcony'));
   toPlace.replaceChildren(...opts,new Option(level&&level<c.n-1&&c.facility==='roof'&&c.k!==219&&(!c.theater||level===2)?'休息平台':'楼梯口',''));return
 }
 const bays=outside.routeGraph(c).bays[level];
 const options=[],south=dest.value==='b32s';
 if(c.k===32)options.push(new Option('本栋走廊',south?'southWing':'northWing'));
 bays.forEach((r,i)=>{
    if(c.k===32&&girlsWing(r.centre[1])!==(south?girlsSouth:girlsNorth))return;
    options.push(new Option(r.title||roomTitle(r)+' '+(i+1)+(r.gateRoom?' · 门楼':' · 示意'),'bay'+i))
 });
 const tower=layout.towers?.[c.k]?.levels[level];
 if(tower)options.push(new Option(tower.label,'towerRoom'));
 if(c.restBay?.eastRoom)options.push(new Option('东端小黑屋','eastRoom'));
 if(c.k===29&&level===4)options.push(new Option('观景露台','terrace'));
 if(walk.washes[c.wc]?.courtWash)for(const [key,label] of Object.entries(walk.bathStops))options.push(new Option(label,key));
 options.push(new Option('楼梯口',''));
 if(level<walk.washes[c.wc]?.n)options.push(new Option('洗手区','wash'));
 toPlace.replaceChildren(...options)
}
dest.onchange=()=>{destinationOptions();drawMap(true)};
toLevel.onchange=()=>destinationOptions(false);
function showNav(flag){
 tour.hidden=!flag;el('openNav').setAttribute('aria-expanded',String(flag));if(flag)drawMap(true)
}
el('openNav').onclick=()=>showNav(tour.hidden);
el('hideNav').onclick=()=>showNav(false);
const map=el('tourMap'),pen=map.getContext('2d');
const mx=x=>(x+209)*.565,my=y=>(372-y)*.565;
// Static base cache adapted from YZDame, zh1z-campus PR #6.
let mapTime=0,mapBase=null;
function strokeOn(ctx,pts,color,width,fill=false){
 if(!pts?.length)return;
 ctx.beginPath();for(const q of pts)ctx.lineTo(mx(q[0]),my(q[1]));
 if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.stroke()
}
function ensureMapBase(){
 if(mapBase)return mapBase;
 mapBase=document.createElement('canvas');
 mapBase.width=480;mapBase.height=800;
 const ctx=mapBase.getContext('2d');
 ctx.setTransform(2,0,0,2,0,0);
 strokeOn(ctx,border,'#9ab8a6',1,'#d5e4d5');
 for(const trail of campusPlan.roads)strokeOn(ctx,trail,'#ffffff',3.5);
 for(const p of campusPlan.walls)strokeOn(ctx,p,'#91a49e',.5,'#f8f8f2');
 ctx.fillStyle='#cb9884';ctx.beginPath();ctx.roundRect(mx(0),my(-111),52,100,26);ctx.fill();
 ctx.fillStyle='#9cbea0';ctx.beginPath();ctx.roundRect(mx(9),my(-120),42,90,21);ctx.fill();
 ctx.fillStyle='#435f5b';ctx.font='bold 9px Microsoft YaHei UI';ctx.textAlign='center';
 for(const [name,x,y] of [['体育馆',-118,320],['厚德楼①',-150,174],['厚德楼②',-72,234],['生活区',-114,69],['教学区',-91,-97],['田径场',46,-196],['南门',-91,-289]]){
    const caption=campusName(name),i=caption.indexOf('（');
    if(i<0)ctx.fillText(caption,mx(x),my(y));
    else{
       ctx.fillText(caption.slice(0,i),mx(x),my(y)-5);
       ctx.fillText(caption.slice(i),mx(x),my(y)+6)
    }
 }
 return mapBase
}
function drawMap(force=false){
 if(!visit||tour.hidden||(!force&&performance.now()-mapTime<95))return;
 mapTime=performance.now();
 pen.setTransform(1,0,0,1,0,0);pen.clearRect(0,0,480,800);
 pen.drawImage(ensureMapBase(),0,0);
 pen.setTransform(2,0,0,2,0,0);
 const target=stops.get(dest.value);
 const marker=markerFor(dest.value,target);
 if(marker){pen.fillStyle='#c5472c';pen.beginPath();pen.arc(mx(marker[0]),my(marker[1]),4.25,0,Math.PI*2);pen.fill()}
 if(visit.guide)strokeOn(pen,visit.guide.points,'#017565',1.93);
 const [x,y]=feet();pen.save();pen.translate(mx(x),my(y));pen.rotate(-fly.rotation.y);
 pen.beginPath();pen.moveTo(0,-8);pen.lineTo(6,6);pen.lineTo(0,3);pen.lineTo(-6,6);pen.closePath();
 pen.fillStyle='#0e4f9f';pen.fill();pen.lineWidth=1.35;pen.strokeStyle='#fff';pen.stroke();pen.restore()
}
map.onclick=e=>{
 const b=map.getBoundingClientRect(),x=(e.clientX-b.left)*map.width/(b.width*2),y=(e.clientY-b.top)*map.height/(b.height*2);
 let key='',r=Infinity;
 for(const [id,s] of stops){
    const t=markerFor(id,s);
    const d=Math.hypot(mx(t[0])-x,my(t[1])-y);
    if(d<r){r=d;key=id}
 }
 dest.value=key;destinationOptions();drawMap(true)
};
function contextFor(c){
 const w=visit;if(w.core===c)return;
 w.core=c;w.level=-1;w.g=c?outside.routeGraph(c):null;w.surface=c?outside.building(c).surface:null;
 stairPick.value=c?String(walk.cores.indexOf(c)):'campus'
}
// Outdoor spawns use the validated pedestrian grid. Interior transfers go
// through selectWalk to reset the active stair, camera, controls and route.
const jumpList=el('warp'),jumps=new Map();
// The full set of bookmarked starts remains addressable through #walk=...
// The offline map review page keeps its full set of inspection points.
function registerStart(id,run){jumps.set(id,run)}
function startAt(p,look,label,target,gate=false){
 selectWalk(homeIndex);
 contextFor(null);
 visit.place=label;visit.gateDemo=gate;
 walkPosition(p);fly.lookAt(point(look));
 dest.value=target;destinationOptions();walkHud();redraw();drawMap(true)
}
for(const [id,start] of starts){
 registerStart(id,()=>{
    const {kind,position,look,label,core,level}=start;
    if(kind==='outside')return startAt(position,look,label,start.dest,start.gate);
    if(kind==='stair')return selectWalk(core);
    selectWalk(core,level-1);
    walkPosition(position);fly.lookAt(point(look));visit.place=label;
    toLevel.value=String(level-1);destinationOptions(false);toPlace.value=kind==='room'?'bay0':kind==='tower'?'towerRoom':'';
    walkHud();redraw()
 })
}
if(!publicTour)for(const id of [...mapSpec.quick,'libraryWest','ramp','gymNorth','gymEast','gymLower','gym','gymPlaza','courtWall','arches','waterStone','rootStele','gezhi1','gezhi2','gezhi3','clockWalk','clockDeck','gateStone','archWestPass','archEastPass',...(mapSpec.landings||[]).map(p=>p.id),...(mapSpec.towers||[]).map(p=>p.id)]){
 const item=starts.get(id);
 jumpList.add(new Option(campusName(item.short||item.label),id))
}
const penStop=outside.places.findIndex(p=>p.name==='孔雀园');
const penLook=[-23.35,-32.34,2.35];
if(penStop>=0){
 const {p,name}=outside.places[penStop];
 registerStart('peacock',()=>startAt(p,penLook,name,'p'+penStop));
 if(!publicTour)jumpList.add(new Option(name,'peacock'))
}
const fieldIndex=outside.places.findIndex(p=>p.name==='田径场');
if(document.body.dataset.sport){
 for(const [id,title,x,z] of [['football','足球场 · 中圈',46,200],['practiceBlue','练习球 · 蓝',18,235],['practiceOrange','练习球 · 橙',74,165]]){
    const dir=z<200?1:-1;
    registerStart(id,()=>startAt([x,-z+dir*1.52,.30],[x,-z-dir*18,1.1],title,'p'+fieldIndex));
 }
}
function quickStop(id,title,run){
 registerStart(id,run);
 if(!publicTour)jumpList.add(new Option(title,id))
}
// Visit points are local preview shortcuts, separate from the six map spawns.
const girlsFour=stops.get('b207');
const girlsFourTopLabel='女生四栋 · '+girlsFour.n+' 楼走廊';
quickStop('girlsFourTop',girlsFourTopLabel,()=>{
 const level=girlsFour.n-1;
 selectWalk(walk.cores.indexOf(girlsFour),level);
 const landing=visit.g.targets[level];
 walkPosition(landing);
 fly.lookAt(point([...walk.lanes[girlsFour.k][0].at(-1),landing[2]+eye]));
 if(!player.first)player.toggleView();
 toLevel.value=String(level);destinationOptions(false);toPlace.value='';
 visit.place=girlsFourTopLabel;
 walkHud();redraw()
});
for(const [id,route] of Object.entries(catStops)){
 const [x,y,z]=route.view;
 quickStop(id,route.label,()=>{
    const area={catGarden:'garden',catDining:'dining',catCanteen:'canteen',catPeacock:'peacock'}[id];
    updateCats.wait(id);
    const {x:a,y:h,z:c}=updateCats.position(id);
    startAt([x,-z,y],[a+(id==='catDining'&&a< -44 ? .88 : 0),-c,h+.17],route.label,area==='peacock'?'p'+penStop:starts.get(area).dest);
    if(player.first)player.toggleView();
    redraw()
 })
}
for(const [key,spring] of [['newyear',false],['newyearSpring',true]]){
 registerStart(key,()=>{
    selectSkin('year');setNight(true);
    const y=spring?182:-160;
    startAt([-94,y-(spring?19:32),.2],[-94,y,21.8],spring?'创美泉 · 跨年烟花':'胜券广场 · 跨年烟花',starts.get('plaza').dest);
    if(!player.first)player.toggleView();
    fly.rotation.set(spring ? .535 : .366,0,0,'YXZ');redraw()
 })
}
registerStart('christmas',()=>{
 startAt([-94,165,.2],[innerWidth<innerHeight?-96:-98,182,6.9],'创美泉 · 圣诞树',starts.get('plaza').dest);
 selectSkin('winter')
});
quickStop('lookout','天文台 · 观景层',()=>{
 const index=walk.cores.findIndex(c=>c.k===940),level=walk.cores[index].n-1;
 selectWalk(index,level);
 walkPosition(visit.g.targets[level+'window']);
 fly.lookAt(point(lookAtStop(visit.core,level,'window')));
 toLevel.value=String(level);destinationOptions(false);toPlace.value='window';
 visit.place='天文台 · 北窗看胜券广场';walkHud();redraw()
});
const artsStops=[
 ['artsHall','艺体楼 · 一楼训练厅',[51.59,-94.47,.5],[34.78,-96.66,1.86]],
 ['artsGym','艺体楼 · 健身房',[18.13,-80.43,.5],[20.88,-73.46,1.86]],
 ['tableTennis','艺体楼 · 乒乓球区',[53.93,-89.69,.5],[61.78,-84.96,1.86]],
 ['artsSouth','艺体楼 · 运动场侧门',[48.9425,-105.09,.1],[48.9425,-94.37,1.86]],
 ['artsStairs','艺体楼 · 首层楼梯',[7.34,-87.59,.5],[6.86,-96.31,3.46]]
];
for(const [id,title,pos,look] of artsStops){
 const dest=outside.places.findIndex(p=>p.name===title);
 quickStop(id,title,()=>startAt(pos,look,title,'p'+dest))
}
quickStop('palmStair','胜券广场 · 东连廊楼梯',()=>{
 startAt([-72.05,-199.3,.32],[-71.21,-203.71,2.68],'胜券广场 · 东连廊楼梯','b66');
 toLevel.value='3';destinationOptions(false);toPlace.value=''
});
for(const [key,label,index,pos,look] of [
 ['palmTop','胜券广场 · 四层梯口',3,[-76.47,-195.77,11.57],[-72.45,-201.55,12.88]],
 ['plazaLink','胜券广场 · 环廊南接',1,[-75.94,-179.98,4.07],[-79.4,-174.65,5.54]]
])quickStop(key,label,()=>{
 selectWalk(walk.cores.findIndex(c=>c.k===66),index);
 walkPosition(pos);fly.lookAt(point(look));visit.place=label;
 dest.value=index===1?'b64':'b67';destinationOptions();toLevel.value=String(index);destinationOptions(false);toPlace.value='';walkHud();redraw()
});
function enterGymWing(room){
 const level=room.floor-1;
 selectWalk(walk.cores.findIndex(c=>c.classWing),level);
 walkPosition(room.inside.at(-1));fly.lookAt(point(room.aim));
 visit.place='厚德楼② · '+(level+1)+'层'+room.title;
 dest.value='b29';destinationOptions();toLevel.value=String(level);destinationOptions(false);
 toPlace.value='bay'+visit.g.bays[level].indexOf(room);
 walkHud();redraw()
}
registerStart('pondFish',()=>{
 startAt([-114,7,.331],[-102,11,1.64],'耕读园 · 西池',starts.get('garden').dest)
});
// Classroom shortcut. Ordinary campus spawns are unchanged.
registerStart('exam',()=>{
 const room=rooms.find(r=>r.block===65&&r.floor===1&&r.kind==='classroom');
 selectWalk(walk.cores.findIndex(c=>c.k===room.block),0);
 walkPosition(room.inside.at(-1));fly.lookAt(point(room.aim));
 visit.place='立德楼① · 一楼教室';toLevel.value='0';destinationOptions(false);toPlace.value='bay0';
 walkHud();redraw()
});
const houdeStops={hd2Lecture:'lecture',hd2Class:'classroom',hd2Storage:'storage',hd2Tea:'pantry'};
for(const [id,kind] of Object.entries(houdeStops)){
 const room=rooms.find(r=>r.wingBounds&&r.floor===3&&r.kind===kind);
 quickStop(id,'厚德楼② · 三楼'+room.title,()=>enterGymWing(room))
}
for(const [num,k] of [[1,65],[2,41],[3,40]]){
 registerStart('eastRoom'+num,()=>{
    selectWalk(walk.cores.findIndex(c=>c.k===k),3);
    const bay=visit.core.restBay;
    walkPosition(walk.pt(bay,0,-1.62,11.59));fly.lookAt(point(walk.pt(bay,0,-bay.depth+.45,13.12)));
    visit.place='教学楼'+num+'栋 · 四楼小黑屋';
    toLevel.value='3';destinationOptions(false);toPlace.value='eastRoom';walkHud();redraw()
 });
 const id='westClass'+num;
 const title='教学楼'+num+'栋 · 四楼东端';
 quickStop(id,title,()=>{
    selectWalk(walk.cores.findIndex(c=>c.k===k),3);
    const room=visit.g.bays[3][3];
    const ref={x:room.entry[0],y:room.entry[1],a:room.a,reverseU:room.reverseU};
    walkPosition(walk.pt(ref,room.width-.62,1.4,11.57));
    fly.lookAt(point(walk.pt(ref,room.width-8.01,.87,13.12)));
    visit.place=title;dest.value='b'+k;destinationOptions();toLevel.value='3';destinationOptions(false);toPlace.value='bay3';walkHud();redraw()
 })
}
quickStop('badminton','艺体楼 · 七楼羽毛球馆',()=>{
 startAt([15.65,-96.96,23.21],[36,-84.6,24.92],'艺体楼 · 七楼羽毛球馆',starts.get('arts').dest)
});
const archArrival='三拱门顶上 · 五层连廊';
quickStop('archTop','三拱门顶上',()=>{
 const bridge=layout.walkways.find(net=>net.name==='厚德楼三拱连廊');
 const level=Math.max(...bridge.levels)-1;
 selectWalk(bridge.doors[27],level);
 // Stand between the two central railing posts, facing the fountain.
 walkPosition(N(-1.7,19.56,visit.core.z+level*visit.core.step));
 fly.lookAt(point(N(0,0,18.4)));
 toLevel.value=String(level);destinationOptions(false);toPlace.value='';
 visit.place=archArrival;walkHud();redraw()
});
// Keep the public menu short without removing deep links or navigation targets.
if(publicTour){
 registerStart('roadGT',()=>startAt(roadStart,roadAim,'东环路 · 试驾起点',starts.get('plaza').dest));
 for(const [id,[label,u,v,h,sign]] of Object.entries(driveStarts)){
    registerStart(id,()=>startAt(drivePoint(u,v,h),drivePoint(u,v+sign*12,h+1.1),label,starts.get('atrium').dest))
 }
 const shortcuts=[['roadGT','东环路 · 试驾起点'],
    ['gate','南门'],['plaza','胜券广场'],['atrium','三拱内院'],['lookout','天文台'],
    ['football','足球场'],['garden','耕读园'],['dining','一饭堂'],['dorm','宿舍区']
 ];
 for(const [id,label] of shortcuts){
    if(jumps.has(id))jumpList.add(new Option(label,id))
 }
}
let lastJump=mapSpec.defaultSpawn;
function teleport(id,remember=true){
 if(!jumps.has(id))id=mapSpec.defaultSpawn;
 if(remember)lastJump=id;
 jumps.get(id)();
 jumpList.selectedIndex=0;jumpList.blur();
 showNav(false)
}
jumpList.onchange=()=>{if(jumpList.value)teleport(jumpList.value)};
function startCampus(dorm=false){
 teleport(dorm?'dorm':'gate',false);
 showNav(!dorm&&innerWidth>850)
}
function stopInside(points,r){
 if(!r?.dorm||points.length<2)return;
 const [x,y,z]=r.entry,entry={x,y,z,a:r.a};
 // Keep the first pair of bunks in view, with room to keep walking to the window.
 if(points.length>2&&walk.dist(points.at(-2),walk.pt(entry,0,-1.69))<.055)points.splice(-2,1);
 points[points.length-1]=walk.pt(entry,0,-1.05)
}
function campusGuide(){
 if(petting.active)return;
 const w=visit;if(!w||player.m.air)return;
 w.bridgeDemo=null;
 if(w.guide)manualTakeover();
 const t=stops.get(dest.value),c=t.k?(w.core?.k===t.k&&Number(toLevel.value)<w.core.n?w.core:t):null;
 const level=c?Number(toLevel.value):0,kind=c?toPlace.value:'';
 const stop=level+kind;
 const route=outside.travel(feet(),w.core,t,stop);
 if(!route){el('tourNote').textContent='请先沿走廊走回梯口或校道，再选择目的地。';return}
 const {points,leave,entry}=route;
 if(c?.dorm&&kind.startsWith('bay'))stopInside(points,outside.routeGraph(c).bays[level][Number(kind.slice(3))]);
 if(points.length<2){w.place='已到达';walkHud();return}
 const d=[0];for(let j=1;j<points.length;j++)d.push(d.at(-1)+walk.dist(points[j-1],points[j]));
 if(d.at(-1)<.04){w.place='已到达';walkHud();return}
 const end=points.at(-1),prior=points.at(-2);
 let aim=[end[0]+(end[0]-prior[0])*10,end[1]+(end[1]-prior[1])*10,end[2]+eye];
 const building=c?.k===32?dest.selectedOptions[0].text:c?.name;
 const place=c?building+' '+(c.k===17?'':floorText(c,level)+' ')+(kind==='towerRoom'?toPlace.selectedOptions[0].text:toPlace.selectedOptions[0].text.split(' · ')[0]):t.name;
 if(c){
    if(isVenue(c))aim=lookAtStop(c,level,kind);
    else if(kind==='towerRoom')aim=layout.towers[c.k].levels[level].look;
    else if(kind==='gate')aim=[...(c.entryLook||[-46.4,56.53]),end[2]+1.61];
    else if(c.theater&&theaterNames[kind])aim=c.destinations[level][kind][1];
    else if(c.k===219&&c.destinations[level]?.[kind])aim=[...c.destinations[level][kind][1],end[2]+1.57];
      else if(kind==='veranda'||kind==='balcony')aim=[...c.destinations[level][kind][1],end[2]+1.43];
    else if(c.spots?.[kind])aim=[...c.spots[kind][1],end[2]+(kind==='dine'?1.17:1.73)];
    else if(c.broad)aim=[...(c.flights[level]?.[1]||c.roots[1]).slice(0,2),end[2]+(level===2?1.6:3.32)];
    else if(kind==='terrace')aim=walk.terraceLook;
    else if(walk.bathStops[kind])aim=walk.bathLook(c,kind,end[2]);
    else if(kind==='southWing'||kind==='northWing')aim=[end[0]+(kind==='southWing'?4:-4),end[1],end[2]+1.55];
    else if(kind==='eastRoom')aim=walk.pt(c.restBay,0,-.3,end[2]+1.52);
      else if(kind==='wash')aim=walk.pt(walk.washes[c.wc],0,-2.48,end[2]+1.2);
    else if(kind.startsWith('bay')){
       const r=outside.routeGraph(c).bays[level][Number(kind.slice(3))];
       aim=r.dorm?walk.pt({a:r.a,x:r.entry[0],y:r.entry[1]},0,-r.depth,end[2]+1.48):r.aim
    }else aim=walk.pt(level<c.start?walk.cores[c.lower]:c,c.transverse?.landing??-1,c.transverse?.rear??-4.38,end[2]+1.88);
 }else if(t.name==='孔雀园')aim=penLook;
 else if(t.name==='疯狂水世界')aim=N(41.4,12.6,1.44);
 else if(t.name==='瓶装水货架')aim=N(40.17,8.64,1.36);
 else if(t.name==='超市收银台')aim=N(35.89,5.31,1.21);
 else if(t.name==='架空车位')aim=N(-47.2,9.27,1.21);
 else if(t.name==='东门')aim=N(45,1,2);
 else if(walk.dist(prior,end)<.03)aim=[end[0],end[1]+4,end[2]+eye];
 w.guide={points,d,length:d.at(-1),distance:0,aim,settle:0,name:place,note:'步行至 '+place,cross:true,gallery:route.gallery,source:route.source,origin:w.core,goal:route.arrival||c,outAt:d[leave],inAt:d[entry]};
 w.gateDemo=false;el('tourNote').textContent=mobile?'推动摇杆可接管移动':'沿校道行走 · Shift 加速 · 拖动可接管';
 if(mobile||innerWidth<950)showNav(false);
 walkHud();drawMap(true);startMoving()
}
el('navigate').onclick=campusGuide;
el('whole').onclick=()=>teleport(lastJump);
el('stopWalk').onclick=manualTakeover;
el('fastWalk').onclick=()=>{if(visit){visit.speedy=!visit.speedy;toggle('fastWalk',!!visit.speedy)}}
function shifted(){return visit?.speedy||held.has('ShiftLeft')||held.has('ShiftRight')}

const feet=()=>toMap(player.motor.position);
function walkPosition(p){
 toWorld(p,player.motor.position);
 fly.position.set(p[0],p[2]+eye,-p[1]);
 el('altitude').textContent=fly.position.y.toFixed(1)+' m'
}
function floorAt(){
 const {core:c}=visit;if(!c)return 0;
 return walk.clamp(Math.round((feet()[2]-c.z)/c.step),0,c.n-1)
}
function walkLevel(w,i){
 const c=w.core,pos=feet();
 // A raised seat aisle is still on the same floor as the podium.
 const tier=c.k===29&&w.g.bays[i].some(r=>{
    if(r.kind!=='lecture')return false;
    const [u,v]=walk.local({x:r.centre[0],y:r.centre[1],a:r.a},...pos);
    return Math.abs(u)<r.width/2&&Math.abs(v)<r.depth/2
 });
 return tier?i:(pos[2]-c.z)/c.step;
}
function walkHud(){
 const w=visit,c=w.core,i=floorAt(),t=c?walkLevel(w,i):0;
 document.body.classList.toggle('outdoors',!c);
 drawMap();
 const onStage=(c?.theater&&feet()[1]<c.theater.stageEdge+.05&&i===0)||c?.k===17&&walk.local(c,...feet())[0]>2.82&&t>0.025;
 const busy=!!w.guide,onStair=Math.abs(t-i)>.04&&!onStage&&(!c?.theater||feet()[0]<10.6);
 const progress=onStair?floorText(c,Math.floor(t))+' → '+floorText(c,Math.floor(t)+1):floorText(c,i);
 const label=!c?'校园':onStage?'舞台':onStair&&w.guide?.down?floorText(c,Math.floor(t)+1)+' → '+floorText(c,Math.floor(t)):progress;
 if(el('floorName').textContent!==label)el('floorName').textContent=label;
 const current=c?.k===32?girlsWing(feet()[1]):c?.name;
 if(mobile&&!onStair){
    const location=c&&w.place!==archArrival?campusName(current)+' · '+label:campusName(w.place);
    mobile.announce(location==='手动步行'?'':location)
 }
 const note=campusName(busy?w.guide.note+(w.guide.cross?' · '+Math.ceil(w.guide.length-w.guide.distance)+' m':''):w.place);
 el('stopWalk').hidden=!busy;
 el('wayProgress').style.width=(busy?w.guide.distance/w.guide.length*100:0)+'%';
 el('tourDistance').textContent=busy?'剩余 '+Math.ceil(w.guide.length-w.guide.distance)+' m':note;
 if(el('walkState').textContent!==note)el('walkState').textContent=el('walkState').title=note;
 if(w.lastOutdoor!==!c||w.prevWing!==c?.k){el('walkReset').textContent=isVenue(c)?'回到门前':c?'回到一楼':'回到南门';w.lastOutdoor=!c}
 el('walkPanel').dataset.floor=String(i+1);
 el('walkPanel').dataset.motion=busy?'moving':'still';
 const roof=c?.facility==='roof',hall=c?.facility==='hall';
 el('walkFloor').hidden=!!c?.facility;
 el('toWash').hidden=i>=walk.washes[c?.wc]?.n||!!roof||c?.k===940||c?.landingOnly===i+1;
 el('toWash').textContent=c?.k===17?'卫生间':c?.k===28?'书架区':hall?'打饭窗口':'洗手区';
 el('goUp').textContent=c?.k===17?'↑ 上看台':'↑ 上一层';
 el('returnStair').textContent=isVenue(c)?'回入口':'回梯口';
 if(!c){
    el('demoWalk').textContent=shopNext(w)?.[0]??(w.place==='体育馆西坡道'?'沿坡进体育馆':w.gateDemo?'进楼看寝室':'选择目的地');
    el('demoWalk').disabled=busy;return
 }
 el('goUp').disabled=busy||(!onStair&&i===c.n-1);
 el('goDown').disabled=busy||(!onStair&&!i);
 const transfer=c.start===i&&!onStair;
 if(transfer!==w.transfer||w.prevWing!==c.k){
   w.prevWing=c.k;
   w.transfer=transfer;el('goDown').textContent=c.k===17?'↓ 下看台':transfer?'换梯下楼':'↓ 下一层'
 }
 const choice=el('bayChoice');
 if(w.level!==i){
   if(isVenue(c)){
     const opts=c.k===940?towerStops:c.k===17?['court','stage','stand','passage','wc']:['reading','shelves','desk'];
     choice.replaceChildren(new Option(c.k===940?'选观景窗':'馆内位置',''),...opts.map(q=>new Option(campusName(venueText[q]),q)))
   }else choice.replaceChildren(new Option(c.dorm?'选本层寝室':'选本层房间',''),...w.g.bays[i].map((r,j)=>new Option(r.title||(c.k===32?girlsWing(r.centre[1])+' · ':'')+roomTitle(r)+' '+(j+1)+(r.gateRoom?' · 门楼':' · 示意'),'bay'+j)));
   if(w.g.targets[i+'terrace'])choice.add(new Option('观景露台','terrace'));
   for(const [key,label] of Object.entries(walk.bathStops))if(w.g.targets[i+key])choice.add(new Option(label,key));
   w.level=i
 }
 choice.hidden=!isVenue(c)&&!w.g.bays[i].length;choice.disabled=busy||onStair;
 if(isVenue(c)){
    el('demoWalk').textContent=c.k===940?(i===6&&!onStair?'下楼到入口':'上楼到窗边'):c.k===17?(i?'回排球场':'上看台观景'):(i===2?'回一楼':'上楼阅览');
    el('demoWalk').disabled=busy;
    el('toRoom').hidden=false;el('toRoom').textContent=c.k===940?'去二层连廊':c.k===17?'去舞台':'阅览区';
    el('toRoom').disabled=el('toWash').disabled=el('returnStair').disabled=busy;
    return
 }
 if(c.facility){
    el('demoWalk').textContent=roof?(i===c.n-1&&!onStair?'去屋面平台':'登上屋顶'):'上楼就餐';
    el('demoWalk').disabled=busy||(hall&&!onStair&&i===c.n-1);
    el('toRoom').hidden=roof&&!(c.lobby&&i===0)&&!(c.theater&&i<2);
    el('toRoom').textContent=c.theater?(i?'去楼座':'去舞台'):c.lobby?'进展厅':'就餐区';
    el('toRoom').disabled=el('toWash').disabled=busy||onStair;
    el('returnStair').disabled=busy;
    return
 }
 el('toRoom').hidden=!w.g.bays[i].length;
 el('toRoom').disabled=busy;
 el('toRoom').textContent=c.dorm?'进寝室':w.g.bays[i][0]?.kind==='office'?'去办公室':'进教室';
 el('demoWalk').textContent=campusName(w.bridgeDemo==='west'?'沿西廊进图书馆':w.bridgeDemo==='towers'?'穿双塔到格致楼①':w.bridgeDemo||w.ringPath?'走环廊到尚德楼①':'上楼进'+roomTitle(w.g.bays[Math.min(i+1,c.n-1)][0]));
 if(c.landingOnly===i+2&&!w.bridgeDemo&&!w.ringPath)el('demoWalk').textContent='上楼到饮水平台';
 el('demoWalk').disabled=busy||(!w.bridgeDemo&&!w.ringPath&&!onStair&&i===c.n-1);
 el('toWash').disabled=busy;el('returnStair').disabled=busy;
 el('stopWalk').hidden=!busy;
 el('wayProgress').style.width=(busy?w.guide.distance/w.guide.length*100:0)+'%';
}
function endWalk(){
 if(!visit)return;
 rideRequest++;if(car.active)car.leave();
 pond.reset();
 photo.close(false);
 mobile?.close();
 broomUI(false);player.reset();showNav(false);toggle('fastWalk',false);document.body.classList.remove('outdoors');halt();visit=null;document.body.classList.remove('walking');groundHeight=grade();
 fly.fov=59;fly.updateProjectionMatrix();
 el('flightBar').querySelector('span').textContent='WASD 移动　 Q 降 / E 升　 Shift 加速　 拖动转向　 Esc 退出'
}
function selectWalk(i=3,level=0){
 if(!model)return;
 endWalk();if(section)restoreCampus();
 if(camera!==fly){frame(0);setFlying(true)}
 halt();unpick();activePreset(-1);idx=-1;
 stairPick.value=String(i);stairPick.blur();
 if(!player){
   const world=surfaces(visibleSet.geometry,mapSpec.killY);
   const slide=world.slide;
   world.slide=(p,q,air,body)=>{
      slide(p,q,air,body);
      winter?.blockTree(p,q)
   };
   player=thirdPerson(scene,{world,actor:createAvatar(),motor:createMotor(world,playerConfig)})
 }
 player.reset();
 const core=walk.cores[i];
 level=Math.max(core.start||0,level);
 visit={core,g:outside.routeGraph(core),surface:outside.building(core).surface,place:'楼梯口',guide:null};
 document.body.classList.add('walking');dest.value=core.k===32&&core.x<-140?'b32s':'b'+core.k;destinationOptions();
 fly.fov=70;fly.updateProjectionMatrix();
 const startSide=core.rounded?(level===core.n-1?-1:1):core.transverse?.landing??-1;
 walkPosition(core.broad?visit.g.targets[level]:walk.pt(core,startSide,1.59,core.z+level*core.step));
 fly.lookAt(point(core.broad?[...(core.flights[level]?.[1]||core.roots[1]).slice(0,2),core.z+level*core.step+3.5]:walk.pt(core,startSide,core.transverse?.rear??-4.1,core.z+level*core.step+(core.transverse?1.58:2.18))));
 if(isVenue(core)&&!level){
   walkPosition(visit.g.targets['0gate']);visit.place=core.name+'入口';
   fly.lookAt(point(lookAtStop(core,0,'gate')))
 }
 walkHud();redraw()
}
function viewWalk(p,dt){
 const dir=point(p).sub(fly.position);
 if(dir.length()<.016)return;
 const q=fly.quaternion.clone();
 fly.lookAt(point(p));
 const targetQ=fly.quaternion.clone();
 fly.quaternion.copy(q).slerp(targetQ,1-Math.exp(-dt*9))
}
function autoWalk(action){
 if(petting.active)return;
 const w=visit,c=w.core;if(w.guide||player.m.air)return;
 if(!c){
    const trip=shopNext(w);
    if(trip){
       dest.value='p'+outside.places.findIndex(p=>p.name===trip[1]);
       destinationOptions();campusGuide();return
    }
    if(w.place==='体育馆西坡道'){
       dest.value='b17';destinationOptions();toPlace.value='court';campusGuide();return
    }
    if(w.gateDemo){
       const gate=w.gateDemo===true?206:w.gateDemo;
       dest.value='b'+gate;destinationOptions();
       if(w.gateDemo!==true)toPlace.value='bay'+outside.routeGraph(stops.get(dest.value)).bays[1].findIndex(r=>r.gateRoom);
       campusGuide()
    }else showNav(true);
    return
 }
 if(w.bridgeDemo&&action==='demo'){
    if(w.bridgeDemo==='west'){
       dest.value='b28';destinationOptions();toLevel.value=String(floorAt());destinationOptions(false);
       toPlace.value='reading';campusGuide();return
    }
    const high=w.bridgeDemo==='towers';w.bridgeDemo=null;
    dest.value=high?'b69':'b64';destinationOptions();toLevel.value=high?'3':'1';destinationOptions(false);
    toPlace.value='';campusGuide();return
 }
 w.bridgeDemo=null;
 if(w.ringPath&&action==='demo'){
    w.ringPath=false;dest.value='b64';destinationOptions();toLevel.value='1';destinationOptions(false);
    toPlace.value='';campusGuide();return
 }
 w.ringPath=false;
 const i=floorAt(),val=walkLevel(w,i);
 const up=Math.min(c.n-1,Math.floor(val+.04)+1),down=Math.max(0,Math.ceil(val-.04)-1);
 const roof=c.facility==='roof',hall=c.facility==='hall';
 let floor=action==='demo'&&roof?c.n-1:action==='up'||action==='demo'?up:action==='down'?down:i;
 let type=action==='demo'&&roof?'deck':hall&&['demo','room','wash'].includes(action)?(action==='wash'?'serve':'dine'):
      action==='demo'?'room':['up','down','stair'].includes(action)?'':action;
 if(c.theater&&action==='room')type=i?'balcony':'dreamStage';
 if(c.theater?.rear&&feet()[1]>=0){
    if(action==='up'&&i===0){floor=1;type='rearUpper'}
    if(action==='down'&&i===1){floor=0;type='rearFoyer'}
 }
 if(c.theater&&feet()[0]>11.65&&action==='down')floor=Math.max(0,i-1);
 if(c.lobby&&action==='room'&&i===0)type='exhibit';
 if(c.k===940){
   type=({demo:i===6?'gate':'window',stair:'gate',up:'',down:'',room:'bridge'})[action]??action;
   if(type==='bridge'){
      dest.value='b69';destinationOptions();toLevel.value='1';destinationOptions(false);
      toPlace.value='';campusGuide();return
   }
   if(type)floor=type==='gate'?0:6
 }else if(isVenue(c)){
   const lib=c.k===28;
   type=({demo:lib?(i===2?'gate':'reading'):(i?'court':'stand'),room:lib?'reading':'stage',wash:lib?'shelves':'wc',stair:'gate',up:'',down:''})[action]??action;
   if(type)floor=type==='gate'?0:lib?(action==='demo'?up:i):type==='stand'?1:0
 }
 if(c.landingOnly===floor+1&&action==='demo')type='';
 const goal=floor+type;
 const points=walk.plan(w.g,feet(),goal);
 const chosen=type==='room'?w.g.bays[floor].find(b=>walk.dist(b.wingBounds?b.inside.at(-1):b.centre,w.g.targets[goal])<.03):type.startsWith('bay')?w.g.bays[floor][Number(type.slice(3))]:null;
 stopInside(points,chosen);
 if(points.length<2)return;
 const d=[0];
 for(let j=1;j<points.length;j++)d.push(d[j-1]+walk.dist(points[j-1],points[j]));
 const name=(c.theater&&theaterNames[type])||venueText[type]||walk.bathStops[type]||({terrace:'观景露台',deck:'屋面平台',exhibit:'首层展厅',dine:'就餐区',serve:'打饭窗口',balcony:'露天阳台',veranda:'二楼外廊'})[type]|| (type.startsWith('bay')?chosen.title||roomTitle(chosen)+' '+(Number(type.slice(3))+1):type==='room'?chosen?.title||roomTitle(chosen):type==='wash'?'洗手区':'楼梯口');
 let aim;
 if(isVenue(c))aim=lookAtStop(c,floor,type);
 else if(c.theater&&theaterNames[type])aim=c.destinations[floor][type][1];
 else if(c.destinations?.[floor]?.[type])aim=[...c.destinations[floor][type][1],c.z+floor*c.step+1.58];
 else if(c.spots?.[type])aim=[...c.spots[type][1],c.z+floor*c.step+(type==='dine'?1.15:1.75)];
 else if(c.broad)aim=[...(c.flights[floor]?.[1]||c.roots[1]).slice(0,2),c.z+floor*c.step+2];
 else if(type==='terrace')aim=walk.terraceLook;
 else if(walk.bathStops[type])aim=walk.bathLook(c,type,c.z+floor*c.step);
 else if(type==='wash')aim=walk.pt(walk.washes[c.wc],0,-2.48,c.z+floor*c.step+1.19);
 else if(c.dorm&&type!==''){
    const r=chosen;
    aim=walk.pt({x:r.entry[0],y:r.entry[1],a:r.a},0,-r.depth,r.entry[2]+1.45)
 }
 else if(chosen)aim=chosen.aim;
 else if(c.transverse)aim=walk.pt(c,c.transverse.landing,c.transverse.rear,c.z+floor*c.step+1.6);
 else aim=walk.pt(floor<c.start?walk.cores[c.lower]:c,floor===c.n-1?1:-1,-4.35,c.z+floor*c.step+(floor===c.n-1?.48:2.32));
 w.guide={points,d,length:d.at(-1),distance:0,aim,settle:0,name,lower:floor<c.start?walk.cores[c.lower]:null,
   note:'前往 '+(c.k===17?'':floorText(c,floor))+name,down:floor<i};
 walkHud();startMoving()
}
function manualTakeover(){
 if(!visit)return;
 if(visit.guide?.cross)contextFor(outside.indoorAt(feet(),visit.core));
 visit.guide=null;visit.gateDemo=false;visit.place='手动步行';walkHud()
}
let mountName='broom',rideRequest=0;
const car=driving(scene,()=>scheduleView(),startMoving);
const initialDrive=document.body.dataset.live==='2'&&(location.hash==='#drive'||Object.hasOwn(driveStarts,location.hash.slice(1)));
const roadStart=[-13.63,-235,.21],roadAim=[-13.32,-155,1.21];
for(const [id,[label]] of Object.entries(driveStarts))el('gtRoute').add(new Option(label,id));
el('gtRoute').onchange=e=>{
  const id=e.target.value;e.target.selectedIndex=0;e.target.blur();
  if(id){teleport(id);toggleBroom()}
};
function resetDrive(){
  teleport(Object.hasOwn(driveStarts,lastJump)?lastJump:'roadGT');
  if(mountName==='gt')toggleBroom()
}
function leaveCar(){
  halt();car.leave();broomUI(false);
  fly.rotation.set(-.08,car.motor.yaw+Math.PI,0,'YXZ');
  walkPosition(feet());walkHud();redraw();startMoving()
}
el('gtExit').onclick=()=>toggleBroom();
el('gtView').onclick=()=>perspective();
el('gtChat').onclick=()=>el('chatBtn').click();
el('gtLook').onclick=()=>el('lookBtn').click();
el('gtTools').addEventListener('click',e=>e.target.closest('button')?.blur());
el('gtReset').onclick=()=>resetDrive();
const broomGraphic=el('broom').querySelector('svg').outerHTML;
const featherGraphic='<svg width="23" height="23" viewBox="0 0 32 32" aria-hidden="true"><path fill="#55dfa9" d="M9 24C1 16 11 2 24 2Q31 2 29 11C26 23 18 29 9 24Z"/><path fill="#36babc" d="M9 24Q13 13 28 4Q24 21 9 24Z"/><path d="M3 30Q10 22 20 13" stroke="#ffe19b" stroke-width="2.3" stroke-linecap="round"/><ellipse cx="20" cy="12" rx="6" ry="8" transform="rotate(42 20 12)" fill="#ffcf60"/><circle cx="20" cy="12" r="5" fill="#168ec8"/><circle cx="20" cy="12" r="3" fill="#153575"/><circle cx="21" cy="11" r="1" fill="white"/></svg>';
function mountLabel(){return mountName==='gt'?'欧陆 GT':mountName==='peacock'?'孔雀':'扫帚'}
function setMount(next){
 if(mountName!==next){
    rideRequest++;
    if(car.active)leaveCar();
    else if(next==='gt'&&player?.m.riding){
       halt();player.motor.ride(false);startMoving()
    }
 }
 mountName=next;
 broomUI(!!player?.m.riding)
}
function broomUI(on){
 laughter.setRiding(on);
 document.body.classList.toggle('riding',on);
 toggle('broom',on);
 const b=el('broom');
 if(b.dataset.mount!==mountName){
    b.dataset.mount=mountName;
    b.querySelector('svg').outerHTML=mountName==='gt'?carIcon:mountName==='peacock'?featherGraphic:broomGraphic
 }
 b.querySelector('span').textContent=mountName==='gt'?(on?'下车':'上车'):on?'收起':mountLabel();
 b.title=mountName==='gt'?(on?'下车 (F)':'驾驶欧陆 GT (F)'):(on?'收起':'骑上')+mountLabel()+' (F)';
 b.setAttribute('aria-label',b.title);
 if(mobile)el('touchStick').querySelector('span').textContent=on?'加速':'奔跑'
}
async function toggleBroom(){
 if(petting.active||pond.locked)return;
 if(!visit||el('cover')||document.querySelector('dialog[open]'))return;
 if(car.active){leaveCar();return}
 if(mountName==='gt'){
    if(player.m.air||visit.core){car.tell('请在室外平地上车，或从快速传送选择试驾起点');return}
    const ticket=++rideRequest;
    if(!car.ready){
       car.tell('正在准备欧陆 GT…');
       await car.prepare();
       if(!car.ready||ticket!==rideRequest||!visit||player.m.air||photo.active||visit.core||document.querySelector('dialog[open]'))return
    }
    halt();mobile?.close();showNav(false);
    const heading=fly.rotation.y+Math.PI;
    if(!car.enter(player,heading)){
       car.tell('此处空间不足，请到宽阔校道或从快速传送选择试驾起点');return
    }
    manualTakeover();broomUI(true);redraw();startMoving();return
 }
 const on=!player.m.riding;
 laughter.release();drawLive?.cancelKick?.();
 held.delete('KeyE');held.delete('Space');
 if(on){
    manualTakeover();contextFor(null);
    if(player.first)player.toggleView();
    fly.rotation.x=walk.clamp(fly.rotation.x,-.55,.22)
 }else mobile?.reset();
 player.motor.ride(on);broomUI(on);
 walkHud();redraw();startMoving()
}
el('broom').onclick=()=>{el('broom').blur();toggleBroom()};
const laughter=laughControl(
 ()=>!!visit&&!petting.active&&!pond.locked&&(player.m.riding||!player.m.air)&&!document.hidden&&!photo.active&&!document.querySelector('dialog[open],#liveCard:not([hidden]),#touchMenu:not([hidden])')&&!el('cover')&&!el('rotateTip')?.matches(':not([hidden])'),
 on=>{
    if(!player)return;
    if(on&&!player.m.riding){
       if(visit.guide)manualTakeover();
       held.clear();pad.clear();mobile?.center()
    }
    player.laughSince=on?performance.now():null;
    drawLive?.sendPose?.();
    scheduleView()
 });
function jump(){
 if(petting.active||pond.locked)return;
 if(!visit||player.m.air)return;
 laughter.release();
 manualTakeover();player.jump();startMoving()
}
function restart(){
 if(car.active){resetDrive();return}
 if(petting.active)return;
 if(!visit)return;
 teleport(lastJump)
}
// The plaza opens facing the character once its spawn yaw is known.
function framePlaza(){
 fly.rotation.y=player.root.rotation.y+.42;
 drawMap(true);redraw()
}
el('jump').onpointerdown=e=>{if(e.button===0){e.preventDefault();jump()}};
el('jump').onclick=e=>{if(!e.detail)jump()};
function perspective(){
 if(car.active){car.toggle();return}
 if(!visit)return;
 player.toggleView();redraw();
 mobile?.announce(player.first?'第一人称':'第三人称')
}
el('perspective').onclick=perspective;
el('restart').onclick=restart;
function moveVisitor(velocity,dt){
 const w=visit,p=toMap(player.motor.step(velocity,dt));
 if(player.motor.fallen){restart();return}
 if(player.m.air){
    walkPosition(p);
    el('walkState').textContent=player.m.riding?mountLabel()+' · '+p[2].toFixed(1)+' m':player.m.vy>0?'起跳':'落下';
    redraw(true);return
 }
 const link=outside.onGallery(w.core,p);
 if(link)contextFor(link.core);
 else if((w.core?.court||w.core?.primary||w.core?.westLimits)&&p[2]>w.core.z+.26){
    // Only switch shafts within a landing, never across the open courtyard.
    for(const q of outside.building(w.core).cores){
       if(p[2]<q.z+(q.start||0)*q.step-.09||p[2]>q.z+(q.n-1)*q.step+.25)continue;
       const [u,v]=walk.local(q,p[0],p[1]);
       if(Math.abs(u)<1.63&&v<1.69&&v> -q.back+.36){contextFor(q);break}
    }
 }
 else if(!w.core||p[2]<w.core.z+.26){
    contextFor(outside.indoorAt(p,w.core))
 }
 walkPosition(p);walkHud();redraw(true)
}
function guided(dt){
 const w=visit,g=w.guide;
 const pos=s=>{
    if(s>=g.length)return [...g.points.at(-1)];
    const j=g.d.findIndex(a=>a>s);
    return walk.lerp(g.points[j-1],g.points[j],(s-g.d[j-1])/(g.d[j]-g.d[j-1]))
 };
 let speed=2.78;
 for(const v of g.d)if(Math.abs(v-g.distance)<.44)speed=1.84;
 const street=g.cross&&!g.gallery&&g.distance>=g.outAt&&g.distance<g.inAt;
 speed=street?(shifted()?23:5.6):speed*(shifted()?3.6:1);
 g.distance=Math.min(g.length,g.distance+dt*speed);
 const now=pos(g.distance);
 if(g.cross){
    const mid=g.gallery?(outside.onGallery(g.source,now)?.core||g.source):null;
    contextFor(g.distance>=g.inAt?g.goal:g.distance>=g.outAt?mid:g.origin);
 }
 walkPosition(now);
 if(g.length-g.distance<.24){
    viewWalk(g.aim,dt);
    if(g.distance===g.length)g.settle+=dt;
    if(g.settle>.62){
       if(g.lower)contextFor(g.lower);
       else if(w.core?.start&&floorAt()<w.core.start)contextFor(walk.cores[w.core.lower]);
       w.place='已到达'+g.name;w.guide=null;drawMap(true)}
 }else{
    const next=pos(g.distance+(street?3.26:1.28));
    next[2]=now[2]+eye+(next[2]-now[2])*.64-.12;viewWalk(next,dt)
 }
 walkHud();redraw(true)
}
el('bayChoice').onchange=e=>{
 const kind=e.target.value;e.target.selectedIndex=0;e.target.blur();if(kind)autoWalk(kind)
};
el('walk').onclick=()=>selectWalk();
el('toFly').onclick=()=>{endWalk();redraw()};
el('walkFloor').onclick=openSection;
el('walkReset').onclick=()=>visit?.core?selectWalk(visit.core.lower??Number(stairPick.value)):teleport('gate');
stairPick.onchange=()=>stairPick.value==='campus'?startCampus():selectWalk(Number(stairPick.value));
el('stopWalk').onclick=manualTakeover;
for(const [key,dest] of Object.entries({goUp:'up',goDown:'down',returnStair:'stair',toWash:'wash',toRoom:'room',demoWalk:'demo'})){
 el(key).onclick=()=>autoWalk(dest)
}

if(landings.length!==presets.length)throw Error('预览机位数量不匹配');
function goFly(i){
 halt();hasMoved=false;
 const [from,to]=landings[i];
 fly.fov=(i===53?43:i===48?48:i===50?57:i===51?63:i===54?63:i===32?75:i===31?68:i===21?56:i===57?67:i===24?39:i===23?54:59);fly.updateProjectionMatrix();
 el('flightBar').querySelector('span').textContent=i===20?'按住 W 穿过前门　·　S 后退　·　拖动转向　·　Esc 退出':i>=19&&i<=22?'WASD 慢行　·　拖动转向　·　Q 降 / E 升　·　Shift 加速　·　Esc 退出':'WASD 移动　 Q 降 / E 升　 Shift 加速　 拖动转向　 滚轮进退　 Esc 退出'
 fly.position.copy(point(from));fly.lookAt(point(to));
 groundHeight=grade();activePreset(i);updateFlight()
}
function setFlying(on){
 if(!model||on===(camera===fly))return;
 if(visit)endWalk();
 if(section){restoreCampus();frame(0)}
 halt();unpick();orbit.enabled=!on;
 document.body.classList.toggle('flying',on);
 toggle('fly',on);el('fly').textContent=on?'退出飞行':'自由飞行';
 if(on){
  beforeFlight=idx;camera=fly;frame(idx===0?2:idx)
 }else{
  camera=survey;idx=beforeFlight;activePreset(idx);
  const span=survey.top-survey.bottom;
  survey.right=span*innerWidth/innerHeight/2;survey.left=-survey.right;
  survey.updateProjectionMatrix();redraw()
 }
}
function updateFlight(moved=false,defer=false){
 const terrain=grade();
 if(fly.position.y-groundHeight<3)fly.position.y+=terrain-groundHeight;
 groundHeight=terrain;
 fly.position.y=T.MathUtils.clamp(fly.position.y,terrain+1.2,1200);
 if(moved&&!hasMoved){hasMoved=true;activePreset(-1)}
 el('altitude').textContent=fly.position.y.toFixed(1)+' m';
 if(defer)scheduleView();else redraw(moved)
}
function tick(now){
 raf=0;
 if(camera!==fly)return;
 const dt=T.MathUtils.clamp((now-last)/1000,0,.1);last=now;
 const pressed=(...keys)=>Number(keys.some(k=>held.has(k)||[...pad.values()].includes(k)));
 const delta=new T.Vector3(
  pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'),
  pressed('KeyE')-pressed('KeyQ'),
  pressed('KeyS','ArrowDown')-pressed('KeyW','ArrowUp')
 );
 const stick=mobile?.axis,analog=stick?.power>0;
 if(analog){delta.x=stick.x;delta.z=stick.z}
 if(stick?.y)delta.y=stick.y;
 if(visit){
   if(car.active){
     const gas=analog?-stick.z*stick.power:-delta.z;
     const steer=analog?-stick.x*Math.min(1,stick.power*1.65):-delta.x;
     car.step(dt,gas,steer,pressed('Space'),shifted()||analog&&mobile.boost(now)>.8);
     fly.rotation.y=car.motor.yaw+Math.PI;
     walkPosition(feet());redraw(true);
     if(!raf&&(car.moving||analog||movement.some(k=>held.has(k))))raf=requestAnimationFrame(tick);
     return
   }
   delta.y=0;
   if(pond.locked){
     redraw();
     if(!raf&&(pond.locked||player.settling()||analog||movement.some(k=>held.has(k))||pad.size))raf=requestAnimationFrame(tick);
     return
   }
   if(petting.active){
     if(player.m.air||player.m.riding||visit.guide)petting.stop();
     else{
        // Only the automatic last step to the cat can move the avatar.
        // Look and instant-camera input are handled independently.
        delta.set(0,0,0);
        petting.step(player,delta,dt,photo.active);
        moveVisitor(delta,dt);
        if(!raf&&(petting.active||player.settling()||analog||movement.some(k=>held.has(k))||pad.size))raf=requestAnimationFrame(tick);
        return
     }
   }
   if(player.m.riding){
     player.m.clearance=mountName==='peacock'?1.12:.08;
     const power=analog?stick.power:1;
     const speed=analog?power*(10+6*mobile.boost(now)):(shifted()?21:10);
     delta.normalize().applyAxisAngle(fly.up,fly.rotation.y).multiplyScalar(speed);
     delta.y=(stick?.y||pressed('Space')-pressed('KeyE'))*(shifted()?10:6.8);
     moveVisitor(delta,dt)
   }else if(delta.lengthSq()){
     laughter.release();
     if(visit.guide||visit.place!=='手动步行')manualTakeover();
     const inside=!!visit.core;
     // Reserve most of the stick travel for doors and stairs. Only touch has a run cap.
     const speed=analog
       ?T.MathUtils.lerp(player.motor.speed(inside,false),inside?5:10,mobile.boost(now))*Math.min(1,stick.power/.8)
       :player.motor.speed(inside,shifted());
     delta.normalize().applyAxisAngle(fly.up,fly.rotation.y).multiplyScalar(speed);
     moveVisitor(delta,dt)
   }else if(visit.guide)guided(dt);
   else if(player.settling())moveVisitor(delta,dt);
   if(visit&&!raf&&(analog||visit.guide||player.settling()||movement.some(k=>held.has(k))||pad.size))raf=requestAnimationFrame(tick)
   return
 }
 if(delta.lengthSq()){
  const speed=(idx>=19&&idx<=22?2.65:T.MathUtils.clamp(fly.position.y*.35,6,105))*(pressed('ShiftLeft','ShiftRight')?5:1);
  delta.normalize().applyAxisAngle(fly.up,fly.rotation.y);
  fly.position.addScaledVector(delta,dt*speed*(analog?stick.power:1));updateFlight(true)
 }
 if(analog||stick?.y||movement.some(k=>held.has(k))||pad.size)raf=requestAnimationFrame(tick)
}
function startMoving(){if(!graphics.paused&&!raf){last=performance.now();raf=requestAnimationFrame(tick)}}
el('fly').onclick=()=>setFlying(camera!==fly);
window.addEventListener('blur',halt);
window.addEventListener('focus',()=>{if(visit&&(visit.guide||player.settling()))startMoving()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)pond.reset();
 halt();cancelWaterFrame();quality.pause();
 if(!document.hidden){
    quality.resize();scheduleView(false);
    if(visit&&(visit.guide||player.settling())&&el('liveCard')?.hidden!==false)startMoving()
 }
});
window.addEventListener('keydown',e=>{
 if(festival.open||exam.sheet.open||!model||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]')||e.isComposing)return;
 if(car.active&&el('liveCard')?.hidden===false&&e.code!=='Escape')return;
 if(car.active&&e.code==='Escape'){e.preventDefault();if(el('liveCard')?.hidden===false)el('closeLive').click();else leaveCar();return}
 if(car.active&&['KeyC','KeyE','KeyQ'].includes(e.code))return;
 if(visit&&e.code==='KeyI'&&!e.repeat){e.preventDefault();photo.open();return}
 if((pond.locked||petting.active)&&(movement.includes(e.code)||['Space','KeyR','KeyF'].includes(e.code))){e.preventDefault();return}
 if(visit&&player.m.riding&&(e.code==='Space'||e.code==='KeyE')){
    e.preventDefault();held.add(e.code);startMoving();return
 }
 if(visit&&(e.code==='KeyE'||e.code==='KeyV')){laughter.key(e);return}
 if(visit&&['Space','KeyR'].includes(e.code)){
    e.preventDefault();
    if(!e.repeat){
       if(e.code==='Space')jump();
       if(e.code==='KeyR')restart();
    }
    return
 }
 if(visit&&e.code==='KeyC'){
    if(!e.repeat&&el('liveCard')?.hidden!==false)exam.interact();
    return
 }
 if(visit&&e.code==='KeyX'&&!e.repeat){perspective();return}
 if(e.code==='KeyN'&&!e.repeat){setNight(!night);return}
 if(e.code==='KeyP'&&!e.repeat){performancePanel();return}
 if(e.code==='Escape'){
  if(pond.active){pond.reset();redraw();return}
  if(petting.active){petting.stop();redraw();return}
  if(extras.open){extras.open=false;return}
  if(section){restoreCampus();frame(0)}else if(camera===fly)setFlying(false);else{unpick();redraw()}
 }else if(e.code==='KeyF'&&!e.repeat){e.preventDefault();if(visit)toggleBroom();else setFlying(camera!==fly)}
 else if(movement.includes(e.code)){
  e.preventDefault();
  if(camera!==fly){if(e.repeat)return;setFlying(true)}
  if(e.shiftKey&&!held.has('ShiftRight'))held.add('ShiftLeft');
  held.add(e.code);startMoving()
 }else if(e.code.startsWith('Shift'))held.add(e.code)
});
window.addEventListener('keyup',e=>{
 held.delete(e.code);
 if(!e.shiftKey){held.delete('ShiftLeft');held.delete('ShiftRight')}
});
canvas.addEventListener('pointerdown',e=>{
 if(mobile?.down(e))return;
 if(camera!==fly||drag||mouse.locked())return;
 canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,side:e.button!==0};
});
canvas.addEventListener('pointermove',e=>{
 if(mobile?.move(e))return;
 if(!drag||drag.id!==e.pointerId||camera!==fly)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<=4)return;
 down=null;drag.x=e.clientX;drag.y=e.clientY;
 if(drag.side&&!visit){
  const s=Math.max(10,fly.position.y)*1.6/innerHeight;
  fly.translateX(-dx*s);fly.position.y+=dy*s;updateFlight(true,true)
 }else rotateView(dx,dy)
});
function rotateView(dx,dy){
 if(car.active){car.rotate(dx*.004,dy*.004);return}
 if(camera!==fly)return;
 if(visit&&(visit.guide||visit.place!=='手动步行'))manualTakeover();
 noteTurn(Math.hypot(dx,dy)*.004);
 fly.rotation.y-=dx*.004;
 fly.rotation.x=T.MathUtils.clamp(fly.rotation.x-dy*.004,-Math.PI/2+.001,Math.PI/2-.001);
 if(visit){fly.rotation.x=limitPitch(fly.rotation.x);drawMap();scheduleView()}else updateFlight(true,true)
}
function limitPitch(angle){
 if(!visit)return walk.clamp(angle,-1.56,1.56);
 return player.first?walk.clamp(angle,-1.4,1.35):walk.clamp(angle,-1.01,.63)
}
canvas.tabIndex=0;
canvas.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId){drag=null;down=null}});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
 if(camera!==fly||e.ctrlKey)return;
 e.preventDefault();
 const lines=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
 if(car.active){car.zoom(lines);return}
 if(visit){player.zoomBy(walk.clamp(lines,-350,350));scheduleView();return}
 fly.translateZ(T.MathUtils.clamp(lines,-240,240)*T.MathUtils.clamp(fly.position.y*.0012,.022,.58));
 updateFlight(true,true)
},{passive:false});
for(const b of el('pad').children){
 b.addEventListener('pointerdown',e=>{
  e.preventDefault();b.setPointerCapture(e.pointerId);
  pad.set(e.pointerId,b.dataset.key);b.classList.add('pressed');startMoving()
 });
 b.addEventListener('lostpointercapture',e=>{pad.delete(e.pointerId);b.classList.remove('pressed')})
}
function westStart(j){
 const index=walk.cores.findIndex(c=>c.k===27&&c.desc==='端部');
 selectWalk(index,j);
 const [a,b]=landings[40+j];
 walkPosition([a[0],a[1],a[2]-eye]);fly.lookAt(point(b));
 dest.value='b28';destinationOptions();toLevel.value=String(j);destinationOptions(false);toPlace.value='reading';
 visit.bridgeDemo='west';visit.place='图书馆西廊 · '+(j?'露天上层':'有盖下层');walkHud();redraw()
}
const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
async function modelBytes(){
 if(!publicTour){
   const bin=bytes(el('asset').textContent);el('asset').remove();
   announce('正在展开模型…',38);
   return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 }
 return loadPublicMap(cover.dataset,announce)
}
async function start(){
 setNight(document.body.dataset.start==='night'||location.hash==='#night'||new URLSearchParams(location.search).get('night')==='1');
 const buf=await modelBytes();
 announce('正在构建场景…',88);await nextPaint();
 const {scene:s}=await new GLTFLoader().parseAsync(buf,'');
 model=s;announce('正在准备漫游…',96);await nextPaint();
 await graphics.wait();
 visibleSet=optimize(s,webgl,shades,forest,scene,await canopySimplifier());
 illuminate=nightScene({renderer:webgl,scene,daySky:sky,sun,hemi,mist,shades,floor});
 scene.add(s);webgl.shadowMap.needsUpdate=true;inLayout=true;size();
 function openPreset(){
 const key=location.hash.slice(1)||document.body.dataset.start;
 if(document.body.dataset.live==='2'&&(key==='drive'||key==='roadGT'||Object.hasOwn(driveStarts,key))){
    teleport(Object.hasOwn(driveStarts,key)?key:'roadGT');
    if(!inLayout&&key!=='roadGT'){
       document.querySelector('#mountChoices [data-mount=gt]')?.click();toggleBroom()
    }
    return
 }
 if(key==='pondFish'||key==='exam'||Object.hasOwn(catStops,key)||Object.hasOwn(houdeStops,key)||artsStops.some(([id])=>id===key)||['newyear','newyearSpring','christmas','lookout','badminton','archTop','palmStair','palmTop','plazaLink','westClass1','westClass2','westClass3','eastRoom1','eastRoom2','eastRoom3'].includes(key)){teleport(key);return}
 if(document.body.dataset.sport){
    if(['football','practiceBlue','practiceOrange'].includes(key)){teleport(key);return}
 }
 const windows=location.hash==='#dormWindows'||location.hash==='#studyWindows';
 if(windows){
    const dorm=location.hash==='#dormWindows';
    frame(19);
    fly.position.copy(point(dorm?[-117.4,77.8,7]:[-92,-155,13]));
    fly.lookAt(point(dorm?[-126,69,7.7]:[-118,-136,8]));
    activePreset(-1);groundHeight=grade();updateFlight();return
 }
 if(location.hash==='#fly'){
    endWalk();setFlying(true);
    fly.position.copy(point([-76,-211,42]));fly.lookAt(point([-94,-132,6]));
    activePreset(-1);groundHeight=grade();updateFlight();return
 }
 if(location.hash==='#night'||(!location.hash&&night&&document.body.dataset.start!=='frog')){
    setNight(true);frame(11);setFlying(true);
    const portrait=innerWidth<innerHeight*.85;
    fly.position.copy(point(portrait?[-86,-122,17.4]:[-74,-119,19.5]));
    fly.lookAt(point(portrait?[-98,-185,13.5]:[-101,-185,11.2]));
    activePreset(-1);groundHeight=grade();updateFlight();return
 }
 if(location.hash==='#frog'||(!location.hash&&document.body.dataset.start==='frog')){
    // The seasonal skin does not change the standard third-person spawn.
    teleport('plaza');player.reset();
    fly.rotation.set(.08,Math.PI-.42,0,'YXZ');
    if(!inLayout){redraw();framePlaza()}
    return
 }
 if(location.hash==='#steps'||document.body.dataset.start==='steps'){frame(8);setFlying(true)}
 if(location.hash==='#gate'||document.body.dataset.start==='gate'){frame(13);setFlying(true)}
 const landing=({'#statue':10,'#pond':12,'#gallery':14,'#clock':11,'#field':4,'#dorm':15,'#bridge':16,'#basketball':17,'#volley':18,'#hallway':19,'#door':20,'#classroom':21,'#southwalk':22,'#arcade':23,'#five':24,'#roofs':25,'#halls':26,'#first':27,'#second':28,'#libfront':29,'#gymfront':30,'#reading':31,'#stage':32,'#stand':33,'#waters':34,'#skyway':35,'#arcspur':36,'#watch':37,'#westwalk':38,'#northwindows':39,'#gymramp':42,'#wingtip':43,'#spines':44,'#honour':45,'#midsteps':46,'#honour2':47,'#east':48,'#gatehouse':49,'#market':50,'#checkout':51,'#shelves':52,'#bottles':53,'#carpark':54,'#garage':55,'#levels':56,'#office':57})[location.hash]??({dorm:15})[document.body.dataset.start];
 if(landing!==undefined){frame(landing);setFlying(true)}
 if(location.hash==='#walk'||document.body.dataset.start==='walk'){
   const key=location.hash;
   const place=key==='#admin'?69:key==='#dormstairs'?206:key==='#northstairs'?27:41;
   const i=walk.cores.findIndex(c=>c.k===place&&(place!==41||c.desc==='端部')&&(place!==69||c.desc==='双塔侧'));
   selectWalk(i);if(key==='#wash')autoWalk('wash')
 }
 if(document.body.dataset.start==='campus'||location.hash==='#campus')startCampus();
 if(document.body.dataset.start==='bedroom'||location.hash==='#bedroom')startCampus(true);
 const extra=({roof:219,museum:38,dining:35,hall2:3467367})[location.hash.slice(1)]||
    ({roof:219,theater:2191,dining:35})[document.body.dataset.start];
 if(extra)selectWalk(walk.cores.findIndex(c=>c.k===extra));
 if(document.body.dataset.start==='galleries'||location.hash==='#galleries'){
   selectWalk(walk.cores.findIndex(c=>c.k===62),2);
   walkPosition([-70.87,-106.39,7.82]);
   fly.lookAt(point([-77.12,-106.53,9.35]));
   dest.value='b63';destinationOptions();toLevel.value='2';destinationOptions(false);toPlace.value='';
   visit.place='沿连廊可到尚德楼③';walkHud();redraw()
 }
 const revision=location.hash==='#hallSouth'?'hallNorth':location.hash.slice(1)||document.body.dataset.start;
 if(revision==='lideCorner'){
    registerStart(revision,()=>{
       selectWalk(walk.cores.findIndex(c=>c.k===40),3);
       walkPosition([-106.34,-73.32,11.59]);
       fly.lookAt(point([-109.9,-69.39,12.6]));
       visit.place='教学楼3栋 · 四楼连廊转角';
       dest.value='b40';destinationOptions();toLevel.value='3';destinationOptions(false);
       walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='theaterRear'){
    registerStart(revision,()=>{
       startAt([18.1,25.54,.16],[25.7,10.4,6.55],'梦想剧场 · 一饭侧后门','b2191');
       if(!player.first)player.toggleView();
       toPlace.value='rearEntry';
    });
    teleport(revision);return
 }
 if(revision==='theater'||Object.hasOwn(theaterNames,revision)){
    registerStart(revision,()=>{
       const i=['balcony','upperSeats','rearUpper'].includes(revision)?1:0;
       selectWalk(walk.cores.findIndex(c=>c.theater),i);
       if(!player.first)player.toggleView();
       const gate=revision==='theater',key=gate?'gate':revision,c=visit.core;
       const pos=gate?[-7.7,-26.5,.25]:visit.g.targets[i+key];
       const aim=gate?[1,-26.4,3.32]:c.destinations[i][key][1];
       if(gate)contextFor(null);
       walkPosition([...pos]);fly.lookAt(point(aim));
       dest.value='b2191';destinationOptions();toLevel.value=String(i);destinationOptions(false);toPlace.value=key;
       visit.place='梦想剧场 · '+toPlace.selectedOptions[0].text;walkHud();redraw()
    });
    teleport(revision);return
 }
 if(['poolDeck','pool','colonnade','clinic'].includes(revision)){
    registerStart(revision,()=>{
       const i=revision==='poolDeck'?2:0;
       selectWalk(walk.cores.findIndex(c=>c.k===219),i);
       if(!player.first)player.toggleView();
       const c=visit.core,[p,q]=c.destinations[i][revision],z=c.z+c.step*i;
       walkPosition([...p,z]);fly.lookAt(point([...q,z+1.55]));
       dest.value='b219';destinationOptions();toLevel.value=String(i);destinationOptions(false);toPlace.value=revision;
       visit.place='笃行楼 · '+toPlace.selectedOptions[0].text;walkHud();redraw()
    });
    teleport(revision);return
 }
 const fieldViews=new Map([
    ['fieldStage',[[13,-204,.26],[-7,-203,3.35],'田径场 · 主席台']],
    ['judgeStand',[[6,-234,.2],[-4,-242,2.7],'田径场 · 裁判台']],
    ['jet5',[[22,-121,.2],[11.5,-115,4.02],'田径场 · 歼-5 展区']],
    ['flagDeck',[[44,-126,.26],[44,-108,7],'田径场 · 升旗台']]
 ]);
 if(fieldViews.has(revision)){
    registerStart(revision,()=>{
       startAt(...fieldViews.get(revision),starts.get('field').dest);
       if(!player.first)player.toggleView();
       redraw()
    });
    teleport(revision);return
 }
 if(['lectureNorth','lectureSouth','lectureBridge'].includes(revision)){
    registerStart(revision,()=>{
       const north=revision==='lectureNorth',bridge=revision==='lectureBridge';
       const y=north?-118.8:-203.6,x=north?-38.24:-39.13;
       selectWalk(walk.cores.findIndex(c=>c.k===(north?62:66)&&c.desc==='端部'),bridge?1:0);
       if(!player.first)player.toggleView();
       if(!bridge)contextFor(null);
       walkPosition(bridge?[-40.75,-191.7,4.07]:[x+11.85,y-2.55,1.76]);
       fly.lookAt(point(bridge?[-40.75,-214,4.85]:[x+1,y,2.16]));
       visit.place=bridge?'南阶梯教室 · 二层连廊':north?'北阶梯教室':'南阶梯教室';
       walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='northLanding'){
    registerStart(revision,()=>{
       selectWalk(walk.cores.findIndex(c=>c.landingOnly===5&&c.k===62),4);
       if(!player.first)player.toggleView();
       walkPosition([-77.12,-76.2,15.32]);fly.lookAt(point([-77.17,-84.75,16.57]));
       toLevel.value='4';destinationOptions(false);
       visit.place='北端连廊 · 五楼饮水平台';walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='northBays'||revision==='adminLandings'){
    endWalk();setFlying(true);activePreset(-1);
    const north=revision==='northBays';
    fly.position.copy(point(north?[-94,-98,29.6]:[-116.7,-221.46,9.4]));
    fly.lookAt(point(north?[-93,-68,14]:[-117,-216.35,9.03]));
    fly.fov=innerWidth<innerHeight?82:64;fly.updateProjectionMatrix();
    groundHeight=grade();updateFlight();return
 }
 if(revision==='shangdeRoof'){
    endWalk();setFlying(true);activePreset(-1);
    fly.position.copy(point([-91,-99,31]));
    fly.lookAt(point([-56,-68,16.7]));
    fly.fov=innerWidth<innerHeight?74:46;fly.updateProjectionMatrix();
    groundHeight=grade();updateFlight();return
 }
 // Redirect the previous six-storey model's bookmark to the actual top floor.
 if(revision==='shangdeFive'||revision==='shangdeSix'||revision==='diningStairs'){
    registerStart(revision,()=>{
       const shangde=revision!=='diningStairs';
       const index=walk.cores.findIndex(c=>c.k===(shangde?63:3467367));
       const floor=shangde?walk.cores[index].n-1:0;
       selectWalk(index,floor);
       if(!player.first)player.toggleView();
       const c=visit.core,z=c.z+floor*c.step;
       walkPosition(shangde?walk.pt(c.restBay,3.36,1.36,z):walk.pt(c,-1,1.36,z));
       fly.lookAt(point(shangde?walk.pt(c.restBay,-2,1.22,z+1.61):walk.pt(c,-1,-4.56,z+2.66)));
       visit.place=shangde?'尚德楼③ · 五楼西廊':'二饭堂 · 绿棚侧梯';
       walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='diningAerial'){
    endWalk();setFlying(true);activePreset(-1);
    fly.position.copy(point([-77.4862,85.7405,53]));
    fly.lookAt(point([-48.9953,150.471,6]));
    fly.fov=innerWidth<innerHeight?70:40;fly.updateProjectionMatrix();
    groundHeight=grade();updateFlight();return
 }
 if(revision==='teacherTwo'||revision==='diningForecourt'){
    registerStart(revision,()=>{
       if(revision==='teacherTwo'){
          const apt=outside.places.findIndex(p=>p.name==='教师公寓2');
          startAt([-72.8978,161.9586,.13],[-66.7936,164.1922,3.2],'教师公寓2 · 楼前','p'+apt);
       }else{
          startAt([-73.8475,145.6384,.13],[-61.5473,146.9447,3.4],'二饭堂 · 门前车道','b3467367');
       }
    });
    teleport(revision);return
 }
 if(revision==='diningGate'||revision==='diningGallery'||revision==='diningBalcony'){
    registerStart(revision,()=>{
       const gallery=revision!=='diningGate',balcony=revision==='diningBalcony';
       const stop=balcony?'balcony':gallery?'veranda':'gate';
       selectWalk(walk.cores.findIndex(c=>c.k===3467367),gallery?1:0);
       if(!player.first)player.toggleView();
       const c=visit.core;
       const [pos,aim]=gallery?c.destinations[1][stop].map((p,i)=>[...p,c.z+c.step+i*1.43]):c.frontView;
       if(!gallery)contextFor(null);
       walkPosition(pos);fly.lookAt(point(aim));
       toLevel.value=gallery?'1':'0';destinationOptions(false);toPlace.value=stop;
       visit.place=balcony?'二饭堂 · 二楼露天阳台':gallery?'二饭堂 · 二楼外廊':'二饭堂 · 正门';walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='stoneBook'){
    endWalk();setFlying(true);activePreset(-1);
    fly.position.copy(point([-91,-3.81,3.96]));
    fly.lookAt(point([-91,-2,.84]));groundHeight=grade();updateFlight();return
 }
 if(['tennisGate','tennis','tennisLane','librarySquare'].includes(revision)){
    const [pos,aim,label]={
       tennisGate:[N(10.32,69.4,2.96),N(19,69.4,5.07),'高三楼 · 网球场入口'],
       tennis:[N(38.6,94.28,3.02),N(23.8,67,8.18),'高三楼 · 网球场'],
       tennisLane:[N(9.28,84,4.045),N(35,76,6.12),'网球场 · 林荫道'],
       librarySquare:[N(5.6,83,4.045),N(.3,45,6.46),'图书馆 · 展翼雕塑']
    }[revision];
    registerStart(revision,()=>{
       startAt(pos,aim,label,outdoorStops.find(([,name])=>name==='高三楼网球场')[0]);
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='senior'||revision==='portico'){
    registerStart(revision,()=>{
       const yard=revision==='senior';
       startAt(yard?N(10.6,43.81,2.15):N(1.3,43.4,2.15),
          yard?N(31,35,6.65):N(-14,45.09,5.14),
          yard?'高三楼 · 藤廊':'图书馆 · 门前连廊',yard?'b29':'b28');
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 const roadViews = {
    plazaEast: [[-76.12,-157.49,.096], [-65.1,-156.06,.6], '胜券广场 · 环廊东口'],
    hallNorth: [[-125.38734, -172.71003, 0.09], [-125.61301, -186.75209, 3.4], "报告厅 · 北门"],
    hallSeats: [[-131.48136, -193.72589, 1.85], [-117.55338, -198.11252, 3.11], "报告厅 · 观众席"],
    hallStage: [[-117.07033, -197.84893, 1.021], [-136.59979, -197.99403, 3.336], "报告厅 · 主席台"],
    hallEast: [[-104.32292, -196.10717, 0.07], [-110.3474, -196.19893, 1.82], "报告厅 · 东门"],
    loveZHYZ: [[-94.96, -125.734, 0.066], [-89.461, -114.35, 2.212], "棕榈大道 · 爱心校名牌"],
    gardenFire: [[-65.578, -16.12, 0.05], [-74.12, 0.921, 1.853], "耕读园 · 东南消防车道"],
    sd1ID: [[-45.06003, -134.58746, 0.32], [-45.16523, -137.37066, 1.76], "尚德楼① · ID 机房"],
    sd1Youth: [[-51.21237, -133.27041, 0.32], [-51.39585, -137.84592, 1.71], "尚德楼① · 校团委办公室"],
    duxBooks: [[-54.891, 12.83, 0.26], [-52.21, 20.32, 1.981], "笃行楼 · 借阅区"],
    duxMaps: [[-55.892, 16.252, 0.26], [-50.41, 10.218, 1.875], "笃行楼 · 地图墙"],
    duxSouth: [[-77.945, -15.972, 0.05], [-57.53, -23.862, 4.327], "笃行楼 · 跨路雨廊"],
    duxNorth: [[-64.504, 33.438, 0.05], [-54.85, 44.816, 4.533], "一饭堂 · 外梯接廊"],
    museumBend: [[-92.82, -33.091, 0.17], [-81.075, -37.694, 5.045], "博物馆 · 红格栅转角"],
    gymCurve: [[-153.519695, 281.534735, 6.615], [-155.092045, 274.995024, 7.62], '体育馆 · 西坡转弯'],
    gardenWest: [[-131.67,-7.24,.05], [-133.47,6.75,1.72], '耕读园 · 西侧校道'],
    xianLane: [[-66.11,88.15,.05], [-67.81,100.55,1.82], '至贤楼 · 门前校道'],
    sportsLane: [[-12.55,-104.68,.05], [-12.2,-128.21,1.83], '艺体楼 · 西侧校道'],
    gymFloor: [[-143.480177, 313.943778, 6.615], [-149.585821, 339.625756, 10.37], '体育馆 · 球场朝北'],
    gymTrack: [[-92.093261, 292.707257, 6.615], [-130.032047, 284.422723, 11.8], '体育馆 · 南侧跑道'],
    gymShed: [[-171.902787, 333.964737, 6.615], [-141.906467, 348.006688, 12.6], '体育馆 · 北侧车棚'],
    gymTrees: [[-111.392563, 355.910275, 6.615], [-96.398323, 317.93901, 13.35], '体育馆 · 东侧林道']
 };
 if(Object.hasOwn(roadViews,revision)){
    registerStart(revision,()=>{
       if(revision==='sd1ID'||revision==='sd1Youth'){
          const [p,look,label]=roadViews[revision];
          selectWalk(walk.cores.findIndex(c=>c.k===64&&c.desc==='端部'));
          walkPosition(p);fly.lookAt(point(look));visit.place=label;walkHud();redraw()
       }else if(['gymFloor','duxBooks','duxMaps'].includes(revision)){
          const [p,look,label]=roadViews[revision];
          selectWalk(walk.cores.findIndex(c=>c.k===(revision==='gymFloor'?17:219)));
          walkPosition(p);fly.lookAt(point(look));visit.place=label;walkHud();redraw()
       }else{
          const targets={plazaEast:'p2',hallNorth:'p46',hallSeats:'p47',hallStage:'p48',hallEast:'p49',loveZHYZ:'b64',gardenFire:'b219',duxSouth:'b219',duxNorth:'b35',museumBend:'b38',gardenWest:'b209',xianLane:'b208',sportsLane:'b36'};
          startAt(...roadViews[revision],targets[revision] || 'b17')
       }
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='girlsCourt'||revision==='girlsLawn'){
    registerStart(revision,()=>{
       const court=revision==='girlsCourt';
       startAt(court?[-139.94,98.36,.087]:[-115.44,77.85,.102],
          court?[-156.6,102.41,6.67]:[-136.14,89.44,5.93],
          court?'至美楼 · 圆花池':'至美楼 · 草坪小径','b32');
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='girlsDorm'){
    endWalk();setFlying(true);activePreset(-1);
    fly.position.copy(point([-105,-2,91]));
    fly.lookAt(point([-156,84,7]));
    fly.fov=innerWidth<innerHeight?69:42;fly.updateProjectionMatrix();
    groundHeight=grade();updateFlight();return
 }
 if(revision==='girlsFour'||revision==='girlsLink'){
    registerStart(revision,()=>{
       const four=revision==='girlsFour';
       startAt(four?[-166,30,.05]:[-113.7,124,.05],
          four?[-162,42,11]:[-127,127,5.4],
          four?'女生四栋 · 南入口':'女生五、六栋 · 共用入口',four?'b207':'b32');
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='redWalk'){
    registerStart(revision,()=>{
       const garden=outside.places.findIndex(p=>p.name==='耕读园');
       startAt([-93,-47,.171],[-91,-21,3.52],'耕读园 · 红砖步道','p'+garden);
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='pondWalk'){
    registerStart(revision,()=>{
       startAt([-116.35,15.78,.63],[-107.6,9.95,.05],'耕读园 · 西池',starts.get('garden').dest);
       if(!player.first)player.toggleView()
    });
    teleport(revision);return
 }
 if(revision==='garden'){teleport('garden');return}
 if(revision==='dormDeck'){
    registerStart(revision,()=>{
       selectWalk(walk.cores.findIndex(c=>c.k===206&&c.deck),2);
       if(!player.first)player.toggleView();
       const c=visit.core;
       walkPosition(walk.pt(c,-4.16,-9.46,6.86));
       fly.lookAt(point(walk.pt(c,0,-2.45,10.4)));
       visit.place='至明楼 · 门楼阳台';walkHud();redraw()
    });
    teleport(revision);return
 }
 if(['quad','quadwash','quadstairs'].includes(revision)){
    registerStart(revision,()=>{
       selectWalk(walk.cores.findIndex(c=>c.k===206&&c.rounded));
       if(!player.first)player.toggleView();
       const wc=walk.washes[visit.core.wc];
       if(revision==='quad'){
          contextFor(null);
          walkPosition(walk.pt(wc,-5.15,14,.138));fly.lookAt(point(walk.pt(wc,1.26,4,6.47)));
          visit.place='至明楼 · 内院'
       }else if(revision==='quadwash'){
          walkPosition(walk.pt(wc,0,.38));fly.lookAt(point(walk.pt(wc,0,-4,1.6)));
          visit.place='至明楼 · 洗漱区'
       }else visit.place='至明楼 · 左后方内院回转梯';
       walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='terrace'){
    registerStart(revision,()=>{
       selectWalk(walk.cores.findIndex(c=>c.k===29&&c.desc==='体育馆侧'),4);
       if(!player.first)player.toggleView();
       walkPosition(visit.g.targets['4terrace']);fly.lookAt(point(walk.terraceLook));
       toLevel.value='4';destinationOptions(false);toPlace.value='terrace';
       visit.place='厚德楼② · 五楼观景露台';walkHud();redraw()
    });
    teleport(revision);return
 }
 if(['crossstairs','adminstairs','drinking','hallmirror'].includes(revision)){
    registerStart(revision,()=>{
       const admin=revision==='adminstairs',water=revision==='drinking',mirror=revision==='hallmirror';
       const index=walk.cores.findIndex(c=>admin?c.k===69&&c.desc==='双塔侧':c.k===41&&c.avenue);
       selectWalk(index);
       if(!player.first)player.toggleView();
       const c=visit.core,u=mirror?-1.548:0;
       walkPosition(walk.pt(c,u,water ? .16 : mirror ? -4.52 : admin ? 1.59 : 2.81));
       fly.lookAt(point(walk.pt(c,u,water?4.52:mirror?-6.303:-2.49,c.z+(water?1.27:mirror?1.12:1.43))));
       visit.place=water?'饮水平台':mirror?'一楼仪容镜':admin?'纵向折返梯':'横向楼梯';
       walkHud();redraw()
    });
    teleport(revision);return
 }
 if(revision==='peacock'){teleport('peacock');return}
 if(revision==='gardenair'){
    endWalk();setFlying(true);activePreset(-1);
    fly.position.copy(point([-65,-38,93]));fly.lookAt(point([-20,-31,0]));
    groundHeight=grade();updateFlight();return
 }
 if(['museumhall','pilotis'].includes(revision)){
    registerStart(revision,()=>{
       if(revision==='pilotis')startAt([-60.17,-75.5,.1],[-50,-64,3.12],'尚德楼③ · 架空层','b63');
       else{
          selectWalk(walk.cores.findIndex(c=>c.k===38));
          walkPosition([-50.58,-45.35,.26]);fly.lookAt(point([-42,-36.61,1.98]));
          visit.place='博物馆 · 首层展厅';walkHud();redraw()
       }
    });
    teleport(revision);return
 }
 if(revision==='northlink'||revision==='avenue'){
    const cross=revision==='northlink';
    const i=walk.cores.findIndex(c=>cross ? c.k===40 : c.k===41&&c.avenue);
    selectWalk(i,1);
    if(cross){
       const [x,y]=layout.walkways.find(g=>g.levels.includes(2)&&g.points.W&&g.points.E).points.W;
       walkPosition([x+2.84,y,4.07]);
       fly.lookAt(point([-93,y,5.51]));
       dest.value='b63';destinationOptions()
    }
    visit.place=cross?'教学区 · 二层横廊':'立德楼② · 敞开楼梯';
    walkHud();redraw()
 }
 const residence=({zhiming:206,zhixian:208,zhicheng:209})[revision];
 if(residence){
    const [a,b]=walk.entrances[residence];
    const c=walk.cores.find(t=>t.k===residence);
    startAt([a[0]+6.6,a[1],.1],[...b,2.04],c.name+'门前','b'+residence,residence)
 }
 if(revision?.startsWith('walk='))teleport(revision.slice(5));
 if(revision==='library'||revision==='gym'){
   selectWalk(walk.cores.findIndex(c=>c.k===(revision==='library'?28:17)))
 }
 if(revision==='west1'||revision==='west2')westStart(revision==='west2'?1:0);
 if(revision==='observatory')selectWalk(walk.cores.findIndex(c=>c.k===940));
 if(revision==='towers'||revision==='arclink'){
    const high=revision==='towers';
    selectWalk(walk.cores.findIndex(c=>c.k===(high?67:66)),high?3:1);
    walkPosition(high?[-76.05,-220.85,11.57]:[-75.94,-179.98,4.07]);
    fly.lookAt(point(high?[-94,-220.85,13.05]:[-79.4,-174.65,5.54]));
    dest.value=high?'b69':'b64';destinationOptions();toLevel.value=high?'3':'1';destinationOptions(false);toPlace.value='';
    visit.bridgeDemo=high?'towers':'arclink';
    visit.place=high?'四层 · 穿过双塔到格致楼①':'二层 · 走向胜券广场';walkHud();redraw()
 }
 if(revision==='ring'){
    selectWalk(walk.cores.findIndex(c=>c.k===65),1);
    walkPosition([-106.63,-132.2,4.07]);
    fly.lookAt(point([-106.63,-144,5.43]));
    dest.value='b64';destinationOptions();toPlace.value='';
    visit.ringPath=true;visit.place='立德楼① · 通往二层环廊';walkHud();redraw()
 }
 if(revision==='hallgate'){
    selectWalk(walk.cores.findIndex(c=>c.k===35));
    walkPosition([-55.08,56.53,.26]);fly.lookAt(point([-42,56.53,1.81]));
    visit.place='一饭堂 · 一楼正门';walkHud();redraw()
 }
 if(revision==='platform'){
    const i=walk.cores.findIndex(c=>c.k===206&&c.start);
    selectWalk(i,2);const c=walk.cores[i],z=c.z+2*c.step;
    walkPosition(walk.pt(c,-6.76,1.34,z));fly.lookAt(point(walk.pt(c,0,.1,z+1.57)));
    visit.place='至明楼 · 三楼平台';walkHud();redraw()
 }
 if(location.hash==='#section'||document.body.dataset.start==='section'){inLayout=false;redraw();openSection()}
 }
 openPreset();
 window.addEventListener('hashchange',()=>{
    if(!location.hash&&!document.body.dataset.start){el('reset').click();return}
    openPreset()
 });
 if(inLayout){inLayout=false;redraw();
    if(visit&&(location.hash==='#frog'||(!location.hash&&document.body.dataset.start==='frog')))framePlaza()
 }
 clearTimeout(slowTimer);el('cover').remove()
 if(document.body.dataset.live==='preview'||(document.body.dataset.live==='2'&&/^https?:$/.test(location.protocol))){
    drawLive=startLive(scene,()=>!!visit,()=>player,scheduleView,tab=>{
       // Keep the original mid-air pause for chat. Only the wardrobe
       // needs the mounted pose to keep animating during a costume change.
       halt();if(tab==='look'&&visit&&player.m.riding)startMoving()
    },canvas,laughter.setCharacter,setMount,car)
 }
 if(matchMedia('(pointer:coarse)').matches||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)){
    mobile=phoneControls({
       canvas,start:startMoving,jump,stop(){
          halt({keepPet:true});if(visit&&(petting.active||visit.guide||player.settling()))startMoving()
       },closeNav:()=>showNav(false),
       look(dx,dy){
          if(visit?.guide)manualTakeover();
          const scale=2.1/Math.max(310,Math.min(innerWidth,innerHeight));
          if(car.active){car.rotate(dx*scale,dy*scale);return}
          noteTurn(Math.hypot(dx,dy)*scale);
          fly.rotation.y-=dx*scale;
          fly.rotation.x=limitPitch(fly.rotation.x-dy*scale);
          if(visit)scheduleView();else updateFlight(true,true)
       },
       zoom(change){
          if(car.active){car.zoom(change/.0012);return}
          if(visit){player.zoomBy(change/.0012);scheduleView()}
          else{fly.translateZ(change*Math.max(5,fly.position.y));updateFlight(true,true)}
       }
    });
    exam.onTouch();
    if(visit){showNav(false);walkHud()}
 }
 if(drawLive){
    const count=el('unread'),badge=el('gtChat').querySelector('b');
    new MutationObserver(()=>{badge.textContent=count.textContent}).observe(count,{childList:true,characterData:true,subtree:true})
 }
 if(initialDrive)await toggleBroom();
 exam.update();
}
const slowTimer=setTimeout(()=>{
 if(cover.isConnected&&el('retry').textContent!=='继续下载')el('loadHelp').hidden=false
},12000);
start().catch(e=>{clearTimeout(slowTimer);el('loadHelp').hidden=true;console.error(e);failed('模型未能载入。请检查网络，或从浏览器菜单刷新页面。')});
