import * as T from 'three';
import {createAvatar} from './characters.js';
import {getGT,loadGT,driverScale,underbody} from './drive.js';
import {flightAt,ramp} from './drive-stairs.js';

// Reuse a few detailed cabins. All remaining cars share one draw and no avatar.
// Neither transforms nor network updates depend on the chosen level of detail.
export function traffic(scene,refresh,badge,applyLook){
 const dummy=new T.Object3D(),pool=[],pending=new Set();
 let low,used=0,cap=3;
 function request(kind){
    if(pending.has(kind))return;
    pending.add(kind);
    loadGT(kind).then(()=>refresh()).catch(()=>{}).finally(()=>pending.delete(kind))
 }
 function start(){
    used=0;
    cap=document.body.classList.contains('touchMode')?1:3;
    for(const slot of pool)slot.root.visible=false;
    if(low){low.visible=false;low.count=0}
 }
 function finish(){
    if(low?.count){low.visible=true;low.instanceMatrix.needsUpdate=true}
 }
 function makeSlot(){
    const root=new T.Group(),model=getGT('full').clone(),driver=createAvatar(true),label=badge();
    root.name='欧陆 GT · 附近';root.rotation.order='YXZ';
    const wheel=model.getObjectByName('SteeringWheel'),straight=wheel.quaternion.clone();
    const base=model.getObjectByName('DriverHip').position.clone();
    base.z+=.065;base.y-=.292*1.34*driverScale;
    const pose={wheel,base,steer:0,inverse:new T.Quaternion()};
    driver.root.scale.setScalar(driverScale);driver.root.position.copy(base);
    label.sprite.position.y=1.84;
    root.add(model,driver.root,label.sprite,underbody());scene.add(root);
    return {root,driver,label,pose,straight,tyres:['FL','FR','RL','RR'].map(s=>model.getObjectByName('Wheel_'+s))}
 }
 function add(p,lens,now,dt,night,muted,photo){
    const target=p.target;
    if(!p.carPosition||now-p.carTime>450||p.carPosition.distanceToSquared(target)>16){
       p.carPosition=target.clone();p.carYaw=p.yaw;p.spin=0;p.detailedCar=false
    }
    const pos=p.carPosition,angle=Math.atan2(Math.sin(p.yaw-p.carYaw),Math.cos(p.yaw-p.carYaw));
    const mix=1-Math.exp(-dt*19);
    const roll=((target.x-pos.x)*Math.sin(p.carYaw)+(target.z-pos.z)*Math.cos(p.carYaw))*mix;
    p.carTime=now;p.carYaw+=angle*mix;p.spin=(p.spin+roll/.377)%(Math.PI*2);
    pos.lerp(target,mix);
    if(pos.distanceToSquared(target)>.0001||Math.abs(angle)>.01)refresh();
    const dist=pos.distanceTo(lens.position);
    // A coincident spawn must not put another dashboard inside our camera.
    if(dist<1.65)return;
    const f=flightAt(pos.x,pos.z,pos.y),s=Math.sin(p.carYaw),c=Math.cos(p.carYaw);
    const pitch=f?-Math.atan((ramp(f,pos.x+s*1.52,pos.z+c*1.52)-ramp(f,pos.x-s*1.331,pos.z-c*1.331))/2.851):0;
    const detail=used<cap&&dist<(p.detailedCar?35:28);
    if(detail&&!getGT('full'))request('full');
    p.detailedCar=detail;
    if(!detail||!getGT('full')){
       if(!low){
          const mesh=getGT('low')?.getObjectByName('Continental_GT_Low');
          if(!mesh){request('low');return}
          low=new T.InstancedMesh(mesh.geometry,mesh.material,80);
          low.name='欧陆 GT · 远景';low.frustumCulled=false;low.count=0;
          low.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(low)
       }
       dummy.position.copy(pos);dummy.rotation.set(pitch,p.carYaw,0,'YXZ');dummy.updateMatrix();
       low.setMatrixAt(low.count++,dummy.matrix);return
    }
    const o=pool[used]??=makeSlot();used++;
    const {root,driver,label,pose,straight,tyres}=o;
    root.visible=true;root.position.copy(pos);root.rotation.set(pitch,p.carYaw,0,'YXZ');
    if(o.character!==p.character||o.color!==p.color||o.kit!==p.kit){
       applyLook(driver,p.character,p.color,p.kit);
       o.character=p.character;o.color=p.color;o.kit=p.kit
    }
    if(o.dark!==night){driver.light(night);o.dark=night}
    pose.steer=T.MathUtils.clamp(angle*2.5*Math.sign(roll),-.58,.58);
    pose.wheel.quaternion.copy(straight);pose.wheel.rotateZ(-pose.steer*1.25);
    for(let i=0;i<4;i++)tyres[i].rotation.set(p.spin,i<2?pose.steer:0,0,'YXZ');
    const saying=p.laughSince&&!muted;
    driver.pose(0,0,0,false,0,0,0,saying?(now-p.laughSince)/1000:-1,null,null,{drive:pose});
    if(saying)refresh();
    const emoji=saying?(p.character==='niulai'?'📣':'😂'):now<p.until?p.emoji:'';
    const tag=p.name+'/'+p.color+emoji;
    if(tag!==o.tag){label.draw(p.name,p.color,emoji);o.tag=tag}
    label.sprite.visible=!photo?.hideIds;
    label.sprite.scale.set(1.5,.235,1).multiplyScalar(Math.max(1,dist/5.5))
 }
 return {start,add,finish}
}
