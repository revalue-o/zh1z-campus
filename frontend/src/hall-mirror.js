import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';

// The frame and backing are static map geometry. Reuse a single render
// target for the closest visible ground-floor panel.
export function hallMirrors(model,scene,renderer,solid){
 const panels=[];
 for(const o of model.children){
    const {hall_mirror:a,mirror_width:width,mirror_height:height}=o.userData;
    if(!Number.isFinite(a)||!(width>0&&height>0))continue;
    const rot=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),a);
    const center=o.getWorldPosition(new T.Vector3());
    const normal=new T.Vector3(0,0,-1).applyQuaternion(rot);
    panels.push({center,normal,a,width,height,bounds:new T.Sphere(center,Math.hypot(width,height)/2)})
 }
 if(!panels.length)return null;
 const delta=new T.Vector3(),hidden=[];
 let mirror,reflect;
 return (camera,frustum,section,avatar)=>{
    if(mirror)mirror.visible=false;
    if(section||!camera.isPerspectiveCamera)return;
    let best=null,distance=7.5**2;
    for(const p of panels){
       delta.subVectors(camera.position,p.center);
       const d=delta.lengthSq();
       if(d>=distance||Math.abs(delta.y)>2.35||delta.dot(p.normal)<.09||!frustum.intersectsSphere(p.bounds))continue;
       best=p;distance=d
    }
    if(!best)return;
    if(!mirror){
       const size=matchMedia('(pointer:coarse)').matches?320:512;
       mirror=new Reflector(new T.PlaneGeometry(1,1),{
          textureWidth:size,textureHeight:size,multisample:0,color:0xbac3c6,clipBias:.002
       });
       mirror.name='一楼仪容镜';
       mirror.getRenderTarget().texture.type=T.UnsignedByteType;
       // Static batches behind the player's camera still belong in the mirror.
       mirror.camera.layers.enable(1);
       reflect=mirror.onBeforeRender.bind(mirror);
       mirror.onBeforeRender=()=>{};
       scene.add(mirror)
    }
    mirror.position.copy(best.center);
    mirror.scale.set(best.width,best.height,1);
    mirror.rotation.y=best.a+Math.PI;
    mirror.updateMatrixWorld();
    // Render before the main pass. Do not invalidate the main shadow map
    // or hide the local character in the reflection in first person.
    const show=avatar?.visible,shadow=renderer.shadowMap.needsUpdate;
    if(avatar)avatar.visible=true;
    renderer.shadowMap.needsUpdate=false;
    for(const {o,box} of solid){
       if(o.visible&&box.distanceToPoint(best.center)>32){hidden.push(o);o.visible=false}
    }
    try{
       reflect(renderer,scene,camera)
    }finally{
       for(const o of hidden)o.visible=true;
       hidden.length=0;
       renderer.shadowMap.needsUpdate=shadow;
       if(avatar)avatar.visible=show
    }
 }
}
