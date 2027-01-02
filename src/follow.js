import * as T from 'three';
const clamp=T.MathUtils.clamp;
// Camera and visual pose only. The host supplies the actor and terrain adapter.
export function thirdPerson(scene,{world,actor,motor}){
 const camera=new T.PerspectiveCamera(58,1,.045,4500);
 const root=actor.root;
 const shadow=new T.Mesh(new T.PlaneGeometry(1.15,.94),new T.ShaderMaterial({
    vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 tex;uniform float alpha;void main(){float r=length(tex-.5);gl_FragColor=vec4(.056,.032,.016,alpha*(1.-smoothstep(.05,.49,r)));}',
    uniforms:{alpha:{value:.48}},transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
 }));
 shadow.rotation.x=-Math.PI/2;
 shadow.name='足下阴影';
 root.visible=shadow.visible=false;
 scene.add(root,shadow);
 const p=new T.Vector3(),last=p.clone(),origin=p.clone(),boom=p.clone(),ray=p.clone(),side=p.clone();
 const m=motor.state;
 const probes=[[0,0],[-1,-1],[1,-1],[-1,1],[1,1]];
 let bank=0;
 let manualFirst=false,deck=false,deckThird=false,first=false,eyeFov=76;
 let indoorMix=0,easing=false,closeView=false,shoulder=0;
 let state=null,zoom=3.58,phase=0,yaw=0,pace=0,smoothY=0,arm=0,time=0,lit=null;
 function reset(){
    state=null;deck=false;deckThird=false;easing=false;
    motor.reset();
    root.visible=shadow.visible=false;phase=pace=arm=0
 }
 function view(visit,focus,night,laughSince=null,onPitch=false,kick=null,mount="broom",level="low",pet=null){
    const now=performance.now(),dt=clamp((now-time)/1000,.001,.125);time=now;
    const laughing=laughSince!==null;
    p.copy(motor.position);
    const spawn=state!==visit||p.distanceTo(last)>5;
    if(spawn){
       state=visit;last.copy(p);smoothY=p.y;
       yaw=focus.rotation.y+Math.PI;arm=0;pace=0
    }
    if(lit!==night){lit=night;actor.light(night)}
    const vx=p.x-last.x,vz=p.z-last.z,length=Math.hypot(vx,vz);
    // There can be extra redraws between motor ticks, e.g. for other players.
    const speed=m.riding?m.flightSpeed:length/dt;
    const moving=length>.00001;
    if(pet)yaw=pet.yaw;
    else if(kick&&!laughing)yaw=focus.rotation.y+Math.PI;
    else if(moving)yaw=Math.atan2(vx,vz);
    else if(visit.guide)yaw=focus.rotation.y+Math.PI;
    const diff=yaw-root.rotation.y;
    root.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*(spawn?1:1-Math.exp(-dt*19));
    bank=m.riding?T.MathUtils.lerp(bank,-clamp(Math.sin(diff)*.58,-.38,.38),1-Math.exp(-dt*6)):0;
    phase+=Math.min(length*5.85,dt*19);
    pace=T.MathUtils.lerp(pace,moving?1:0,1-Math.exp(-dt*22));
    if(!moving&&pace<.03)pace=0;
    smoothY=T.MathUtils.lerp(smoothY,p.y,m.air?1:1-Math.exp(-30*dt));
    const surface=m.air?m.floor:world.ground(p,.23);
    const floor=Math.abs(surface-p.y)<.245||m.air?surface:p.y;
    root.position.copy(p);
    root.position.y=(!m.air&&!moving&&!visit.guide)?floor:smoothY;
    shadow.position.set(p.x,floor+.028,p.z);
    shadow.visible=p.y-floor<4;
    shadow.material.uniforms.alpha.value=.55/(1+Math.max(0,p.y-floor));
    const ride=m.riding?{mount,level,night,speed:clamp(speed/21,0,1),time:now/1000,bank,pitch:-m.vy*.029}:null;
    actor.pose(phase,laughing?0:pace,clamp((speed-3)/4,0,1),m.air,m.vy,m.landing/motor.config.landingTime,0,
       laughing?(now-laughSince)/1000:-1,kick,ride,pet);
    last.copy(p);
    // The tower landing is surrounded by tall windows above a narrow sill.
    // Use the route's actual top-floor height, with hysteresis at the last step.
    const c=visit.core;
    const onDeck=!ride&&c?.facility==='observatory' &&
       (m.air?m.floor:p.y)>=c.z+(c.n-1)*c.step-(deck ? .52 : .16);
    if(deck!==onDeck&&!manualFirst)eyeFov=76;
    if(!onDeck)deckThird=false;
    deck=onDeck;
    // The observation deck has its own override. A round trip through both
    // modes at the windows must not change the preference on lower floors.
    const eyes=deck ? !deckThird : manualFirst;
    const changed=first!==eyes;
    first=eyes;
    const aspect=focus.aspect,bearing=focus.rotation.y;
    const inside=!!c;
    const targetMix=inside?1:0;
    indoorMix=spawn?targetMix:T.MathUtils.lerp(indoorMix,targetMix,1-Math.exp(-dt*10));
    if(Math.abs(indoorMix-targetMix)<.002)indoorMix=targetMix;
    // Keep the user's chosen pitch even when a rail or desk clips the boom.
    // Never force a top-down angle to get a clear view of the avatar's feet.
    // Briefly frame the hand and the head together. Retain the user's
    // first-person setting, look controls, zoom and wall probes.
    const patView=first&&pet?.fish?pet.reach:0;
    const pitch=clamp(focus.rotation.x-(first?patView*.20:ride?.32:.235-.06*indoorMix),-1.4,first?1.35:.52);
    camera.rotation.set(pitch,bearing,0,'YXZ');
    boom.set(0,0,1).applyQuaternion(camera.quaternion);
    const base=root.position;
    const headroom=world.ceiling(base,base.y+1.06,.75)-base.y-.08;
    const eyeY=clamp(headroom,1,1.56);
    origin.copy(base);
    origin.y+=Math.min(eyeY,.905+.25*indoorMix);
    const bird=ride?.mount==='peacock';
    const desired=first?patView*(bird?4.8:aspect<.9?3.32:2.65):zoom*(bird?2.11:ride?1.39:1)*(aspect<.9?(bird?1.31:1.16):1)*(1-.29*indoorMix);
    let span=desired;
    if(desired>0){
       // A ray at the centre and one at each corner of the near plane. Stop
       // short of the first obstruction, including low ceilings and stair rails.
       const radius=clamp(aspect*.046,.06,.155);
       for(const [x,y] of probes){
          side.set(x*radius,y*.052,0).applyQuaternion(camera.quaternion);
          ray.copy(origin).add(side);
          span=world.distance(ray,boom,span,true)
       }
       if(deck){
          // Glass openings may be wider than all five rays together. Bound
          // the boom by the window stops even when there is no solid pane.
          const {window:north,south,east,west}=c.spots;
          const xStop=boom.x>0?east[0][0]+.30:west[0][0]-.30;
          const zStop=boom.z>0?-south[0][1]+.30:-north[0][1]-.30;
          if(Math.abs(boom.x)>.001)span=Math.min(span,(xStop-origin.x)/boom.x);
          if(Math.abs(boom.z)>.001)span=Math.min(span,(zStop-origin.z)/boom.z)
       }
       if(span<desired)span=Math.max(0,span-.13)
    }
    // Retract before drawing through a wall. Ease back after clearing it,
    // even if the last action was a single drag while standing still.
    if(first||spawn||span<arm)arm=span;
    else arm=T.MathUtils.lerp(arm,span,1-Math.exp(-dt*9));
    if(Math.abs(span-arm)<.006)arm=span;
    const near=1-T.MathUtils.smoothstep(arm,.55,1.42);
    // Raise the pivot toward eye height as the boom collapses. Recheck the
    // shifted path: the new pivot may sit above a handrail or below a beam.
    let reach=arm*(1-near);
    if(near>0){
       origin.y=T.MathUtils.lerp(origin.y,base.y+eyeY,near);
       if(reach>0)reach=Math.max(0,world.distance(origin,boom,reach+.13,true)-.13)
    }
    camera.position.copy(origin).addScaledVector(boom,reach);
    // Shift sideways on the grass. A shifted projection keeps the aim parallel
    // to movement and avoids adding a yaw offset to shots.
    const field=!ride&&onPitch&&!inside&&!first&&Math.abs(p.x-46)<40&&Math.abs(p.z-200)<60;
    const desiredSide=field?Math.min(1.92,reach*.53,reach*aspect*.43):0;
    shoulder=spawn||changed?desiredSide:T.MathUtils.lerp(shoulder,desiredSide,1-Math.exp(-dt*12));
    if(Math.abs(shoulder-desiredSide)<.005)shoulder=desiredSide;
    let shift=0;
    if(shoulder>0&&reach>1){
       side.set(1,0,0).applyQuaternion(camera.quaternion);
       shift=Math.max(0,world.distance(camera.position,side,shoulder+.14,true)-.14);
       camera.position.addScaledVector(side,shift)
    }
    if(spawn)closeView=reach<1;
    if(reach<.8)closeView=true;
    else if(reach>1.04)closeView=false;
    // When a wall pushes the camera into the train, hide the mount and
    // rider as in first person. Do not let a feather fill the screen.
    root.visible=!closeView&&!(bird&&reach<2.8);
    shadow.visible=shadow.visible&&root.visible;
    const targetFov=first?eyeFov:58+(ride?ride.speed*10:0)+near*18+indoorMix*6*(1-near);
    const fovRate=ride&&!first&&!near?18:13;
    const fov=spawn||changed?targetFov:T.MathUtils.lerp(camera.fov,targetFov,1-Math.exp(-dt*fovRate));
    const finalFov=Math.abs(targetFov-fov)<.05?targetFov:fov;
    if(camera.fov!==finalFov||camera.aspect!==aspect){
       camera.aspect=aspect;camera.fov=finalFov;camera.updateProjectionMatrix()
    }
    if(shift){
       camera.setViewOffset(aspect,1,-shift/((reach+2.2)*2*Math.tan(camera.fov*Math.PI/360)),0,aspect,1)
    }else if(camera.view?.enabled)camera.clearViewOffset();
    easing=arm!==span||camera.fov!==targetFov||indoorMix!==targetMix||shoulder!==desiredSide;
    return camera
 }
 return {world,shadow,motor,reset,get character(){return actor.character},jump:motor.jump,view,m,root,camera,setAppearance:actor.setAppearance,
    driverPose(night,t,drive){
       if(lit!==night){lit=night;actor.light(night)}
       actor.pose(0,0,0,false,0,0,0,t,null,null,{drive})
    },
    get first(){return first},
    get cameraMoving(){return easing},
    toggleView(){
       if(deck)deckThird=!deckThird;
       else manualFirst=!manualFirst;
       eyeFov=76
    },
    zoomBy(lines){
       if(first)eyeFov=clamp(eyeFov*Math.exp(lines*.0008),38,90);
       else zoom=clamp(zoom*Math.exp(lines*.0012),1.48,6.8)
    },
    settling:()=>m.air||m.landing>0||pace>.03
 }
}
