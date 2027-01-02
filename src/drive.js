import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {driveMotor} from './drive-motor.js';
const $=id=>document.getElementById(id),V=T.Vector3,{clamp,lerp}=T.MathUtils;
const {PI,sin,cos,abs}=Math;
export const carIcon='<svg viewBox="0 0 28 24" width="25" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h22M2 8l3 2 3-6h12l3 6 3-2M5 10l-2 3v6h22v-6l-2-3M6 14l4 1m8 0 4-1M6 19v3m16-3v3"/></svg>';
const axis=new V(0,0,1),grip=new V(),rest=new V();
export const driverScale=.792;
// Pose the actual dressed character. Convert each rim point to shoulder coordinates.
export function sit(body,limbs,head,drive,voice){
 body.rotation.set(.07,drive.steer*.07,0);
 body.position.y=.315;body.scale.setScalar(1);
 if(head)head.rotation.set(-.05,drive.steer*.59,0);
 for(const {s,leg,knee,ankle,arm,wrist} of limbs){
   leg.position.y=.292;leg.rotation.set(-1.39,0,s*.11);
   knee.rotation.x=.99;ankle.rotation.x=.35;
   if(voice&&!head)continue;
   const wheel=drive.wheel;
   grip.set(s*.175,.014,-.014).applyQuaternion(wheel.quaternion).add(wheel.position);
   grip.sub(drive.base).divideScalar(driverScale*1.34);
   grip.y-=.315;grip.applyQuaternion(drive.inverse.copy(body.quaternion).invert());
   grip.y+=.315;grip.sub(arm.position);
   rest.copy(wrist.position);
   arm.scale.setScalar(clamp(grip.length()/rest.length(),.76,1.27));
   arm.quaternion.setFromUnitVectors(rest.normalize(),grip.normalize());
   wrist.rotation.set(-.22,0,-s*.33)
 }
}
function paintLight(){
 // A small static reflection strip for metallic paint, no extra scene renders.
 const c=document.createElement('canvas');c.width=256;c.height=128;
 const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,0,128);
 for(const [p,color] of [[0,'#9dc5ec'],[.38,'#f7fbfe'],[.49,'#fafdfd'],[.51,'#3e544a'],[.62,'#63736d'],[1,'#888d91']])g.addColorStop(p,color);
 ctx.fillStyle=g;ctx.fillRect(0,0,256,128);
 for(let i=0;i<12;i++){ctx.fillStyle=i%3?'#243526':'#607367';ctx.fillRect(i*23,51+4*(i%2),14,15)}
 const env=new T.CanvasTexture(c);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;
 return env
}
export function underbody(){
 const m=new T.Mesh(new T.PlaneGeometry(3.6,7.6),new T.ShaderMaterial({
   vertexShader:'varying vec2 q; void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 q;void main(){vec2 a=abs(q-.5)*2.;float v=pow(a.x,4.)+pow(a.y,4.);gl_FragColor=vec4(.015,.019,.022,.62*exp(-5.*v));}',
   transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
 }));
 m.rotation.x=-PI/2;m.position.y=.035;
 return m
}
// All cars share geometry, textures and base paint. Each driver has a separate steering transform.
const models={},requests={},retry={},files=typeof campusGT==='undefined'?{}:campusGT;
export const getGT=key=>models[key];
export function loadGT(key){
 if(requests[key])return requests[key];
 if(performance.now()<(retry[key]||0))return Promise.reject(Error('Retry later'));
 return requests[key]=new GLTFLoader().loadAsync(files[key]).then(({scene})=>{
    if(key==='full'){
       const env=paintLight();
       scene.traverse(o=>{
          if(!o.isMesh)return;
          const m=o.material;
          if(m.transparent){m.depthWrite=false;m.forceSinglePass=true}
          if(m.metalness>.18||m.name==='Pearl'){m.envMap=env;m.envMapIntensity=.85}
       })
    }
    return models[key]=scene
 }).catch(e=>{delete requests[key];retry[key]=performance.now()+5000;throw e})
}
export function driving(scene,refresh,wake){
 const motor=driveMotor(),body=document.body,vehicle=new T.Group();
 vehicle.visible=false;vehicle.name='欧陆 GT';scene.add(vehicle);
 const base=new V(),eye=new V(),inverse=new T.Quaternion(),direction=new V(),origin=new V(),target=new V();
 const turn=new T.Quaternion(),pose={base,inverse,wheel:null,steer:0};
 let asset,loading,wheels,steering,straight,glass,active=false,actor=null,last=0;
 let cabin=false,orbit=0,pitch=0,distance=6.7,zoom=0,arm=0,returnAt=0;
 let distant,loadingLow=false,retryLow=0;
 let notifyTimer,obstacleUntil=0,brake=false,throttle=0;
 const materials=new Map();
 const hud=document.createElement('div');hud.id='gtHud';
 hud.innerHTML='<div id="gtCluster"><span id="gtGear">P</span><strong id="gtSpeed">0</strong><span class="units">km/h</span><i></i></div>'+
 '<div id="gtTools"><button id="gtLook">'+carIcon+'座驾</button><button id="gtChat">聊天<b></b></button><button id="gtView">车外 <kbd>X</kbd></button><button id="gtReset">复位 <kbd>R</kbd></button><button id="gtExit">下车 <kbd>F</kbd></button></div>'+
 '<div id="gtKeys"><span><kbd>W</kbd> 前进</span><span><kbd>S</kbd> 倒车</span><span><kbd>A</kbd><kbd>D</kbd> 转向</span><span><kbd>空格</kbd> 刹车</span><span><kbd>Shift</kbd> 加速</span><span>拖动环顾</span></div>'+
 '<div id="gtPedals"><button id="gtBrake">刹车</button><button id="gtGas">油门</button></div>';
 body.append(hud);
 $('gtTools').insertAdjacentHTML('afterbegin','<label id="gtRoutes">路线 ▾<select id="gtRoute" aria-label="试驾路线"><option value="">切换试驾路线</option><option value="roadGT">东环路</option></select></label>');
 const note=document.createElement('div');note.id='gtNotice';note.hidden=true;body.append(note);
 function tell(text,ms=2300){
   clearTimeout(notifyTimer);note.textContent=text;note.hidden=false;
   notifyTimer=setTimeout(()=>note.hidden=true,ms)
 }
 for(const [key,fn] of [['gtBrake',b=>brake=b],['gtGas',b=>throttle=+b]]){
   const el=$(key);let finger=null;
   el.onpointerdown=e=>{if(finger!=null)return;e.preventDefault();finger=e.pointerId;el.setPointerCapture(finger);fn(true);wake()};
   el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{if(finger===e.pointerId){finger=null;fn(false)}}
 }
 function prepare(){
   if(!loading)loading=(async()=>{
      const start=performance.now();
      const root=(await loadGT('full')).clone(),node=n=>root.getObjectByName(n);
      const front=node('FrontGlass');front.material=front.material.clone();
      root.traverse(o=>{
         if(!o.isMesh)return;
         const m=o.material;
         if(!materials.has(m))materials.set(m,{emission:m.emissive.clone(),light:m.envMapIntensity})
      });
      asset=root;vehicle.add(asset,underbody());
      wheels=['FL','FR','RL','RR'].map(k=>node('Wheel_'+k));
      steering=pose.wheel=node('SteeringWheel');straight=steering.quaternion.clone();
      glass=node('FrontGlass').material;
      base.copy(node('DriverHip').position);
      base.z+=.065;base.y-=.292*1.34*driverScale;
      eye.copy(node('DriverEye').position);
      vehicle.userData.loadMs=performance.now()-start
   })().catch(e=>{console.warn(e);loading=null;tell('车模加载失败，请按 F 重试');return false});
   return loading
 }
 // The static, opaque model has no cabin or occupant. Keep both models on
 // one chassis; only load the far mesh when the actual camera is far away.
 function updateDetail(lens,hide){
   vehicle.visible=!hide;
   const range=lens.position.distanceTo(vehicle.position);
   if(range>35&&!distant&&!loadingLow&&performance.now()>retryLow){
      loadingLow=true;
      loadGT('low').then(scene=>{
         distant=scene.clone();distant.visible=false;vehicle.add(distant);refresh()
      }).catch(e=>{retryLow=performance.now()+30000;console.warn('远景低模暂不可用',e)})
        .finally(()=>loadingLow=false)
   }
   const far=!!distant&&range>(distant.visible?28:35);
   if(distant)distant.visible=far;
   asset.visible=!far;
   actor.root.visible=!far&&!hide
 }
 let dark=null;
 function lighting(night){
   if(dark===night)return;
   dark=night;
   for(const [m,b] of materials){
     m.envMapIntensity=b.light*(night?.27:1);
     m.emissive.copy(b.emission);
     if(night){
       const intensity=({Daylight:2.8,Optic:1.25,Ruby:.92,Tail:.88,Teal:1.3,Display:.36})[m.name]??.085;
       m.emissive.add(m.color.clone().multiplyScalar(intensity))
     }
   }
 }
 function resetView(){
    orbit=pitch=zoom=arm=0;distance=6.7;returnAt=0;
    $('gtView').innerHTML=(cabin?'车外':'车内')+' <kbd>X</kbd>';
    $('gtView').title=cabin?'切换到第三人称':'切换到车内';
 }
 function enter(p,yaw){
   if(!asset||!motor.spawn(p,yaw))return false;
   actor=p;active=vehicle.visible=true;cabin=false;last=obstacleUntil=0;
   resetView();body.classList.add('driving');note.hidden=true;
   p.motor.ride(true);p.m.lift=0;p.m.floor=p.motor.position.y;
   return true
 }
 function stop(){brake=false;throttle=0;if(active)motor.park()}
 function leave(){
   if(!active)return;
   stop();active=vehicle.visible=false;body.classList.remove('driving');
   actor.root.scale.setScalar(1);actor.root.rotation.set(0,motor.yaw,0);
   actor.camera.near=.045;actor.camera.fov=58;actor.camera.updateProjectionMatrix();
   actor.motor.ride(false);actor.m.air=false;actor.m.vy=0;
   const p=actor.motor.position,y=actor.world.ground(p,.2);
   if(Math.abs(p.y-y)<.55)p.y=actor.m.floor=y;
   actor=null;note.hidden=true
 }
 function step(dt,gas,input,braking,boost){
   motor.step(dt,throttle||gas,input,braking||brake,boost);
   if(motor.blocked&&performance.now()>obstacleUntil){
     tell('前方受阻，反向驶离或按 R 复位',1600);obstacleUntil=performance.now()+2500
   }
 }
 function view(focus,night){
   const now=performance.now(),dt=clamp((now-last)/1000,0,.1);last=now;
   const {root,camera,motor:feetMotor,world}=actor,aspect=focus.aspect;
   const {speed,steer,yaw}=motor;
   lighting(night);
   vehicle.position.copy(feetMotor.position);
   vehicle.rotation.set(motor.pitch,yaw,motor.roll,'YXZ');
   pose.steer=steer;
   steering.quaternion.copy(straight).multiply(turn.setFromAxisAngle(axis,-steer*1.25));
   for(let i=0;i<4;i++)wheels[i].rotation.set(motor.spin,i<2?steer:0,0,'YXZ');
   root.visible=true;root.scale.setScalar(driverScale);
   root.quaternion.copy(vehicle.quaternion);root.position.copy(base).applyQuaternion(vehicle.quaternion).add(vehicle.position);
   actor.shadow.visible=false;
   const time=actor.laughSince==null?-1:(now-actor.laughSince)/1000;
   actor.driverPose(night,time,pose);
   if(abs(speed)>.4&&now>returnAt){
      orbit*=Math.exp(-dt*3.2);pitch*=Math.exp(-dt*3.2)
   }
   camera.near=.024;
   if(camera.view?.enabled)camera.clearViewOffset();
   camera.aspect=aspect;
   // Put the camera just behind the shoulders, between both headrests.
   if(cabin){
      const narrow=clamp((1.45-aspect)*.86,0,1);
      camera.position.set(-.017+.112*narrow,eye.y-.061,-.566+.018*narrow).applyQuaternion(vehicle.quaternion).add(vehicle.position);
      camera.rotation.set(-.106+pitch,.066+orbit+PI,0,'YXZ');
      camera.quaternion.premultiply(vehicle.quaternion);
      camera.fov=clamp(63+36*narrow+zoom,45,108)
   }else{
      const alpha=yaw+orbit,elev=clamp(.32-pitch+.55*Math.max(0,motor.pitch),.06,1.21);
      origin.copy(vehicle.position);origin.y+=.99;
      direction.set(-sin(alpha)*cos(elev),sin(elev),-cos(alpha)*cos(elev));
      const wanted=distance*(aspect<1?1.32:1);
      const reach=Math.min(wanted,world.distance(origin,direction,wanted+.26,true)-.26);
      const span=Math.max(1.55,reach);
      arm=!arm||span<arm?span:lerp(arm,span,1-Math.exp(-dt*7));
      camera.position.copy(origin).addScaledVector(direction,arm);
      if(arm<3.28)camera.position.y+=3.28-arm;
      target.copy(origin);target.y-=.15;camera.lookAt(target);
      camera.fov=57+Math.min(6,abs(speed)*.36)
   }
   glass.opacity=cabin?.067:.21;
   for(const wheel of wheels)wheel.visible=!cabin;
   camera.updateProjectionMatrix();
   const kph=Math.round(abs(speed)*3.6),gear=abs(speed)<.07?'P':speed>0?'D':'R';
   if($('gtSpeed').textContent!==String(kph)){
     $('gtSpeed').textContent=kph;
     $('gtCluster').style.setProperty('--speed',Math.min(100,kph/69*100)+'%')
   }
   if($('gtGear').textContent!==gear)$('gtGear').textContent=gear;
   return camera
 }
 return {prepare,enter,leave,step,view,stop,tell,motor,vehicle,updateDetail,
   get active(){return active},get cabin(){return cabin},get ready(){return !!asset},
   get moving(){return !!(motor.speed||motor.steer||throttle||brake)},
   toggle(){cabin=!cabin;resetView();refresh()},
   rotate(dx,dy){orbit-=dx;pitch=clamp(pitch-dy,-.85,.51);if(cabin)orbit=clamp(orbit,-1.55,1.55);returnAt=performance.now()+1250;refresh()},
   zoom(d){if(cabin)zoom=clamp(zoom+d*.038,-19,18);else{distance=clamp(distance*Math.exp(d*.001),4.5,52);arm=0}refresh()}
 }
}
