import {sit} from './drive.js';
import {mountController} from './ride.js';
import * as T from 'three';
import player from './player.json';
import {addFace} from './niulai-face.js';
import {callTime,vowel} from './niulai-call.js';
import {coatTexture,combCoat,fuzz,grid,height,loft,profile,smooth} from './niulai-mesh.js';
import {petPose,fishPose} from './petting.js';
import {kickPose} from './kick-pose.js';
import {cutShirt,sleeveUV,trouserUV,uniformTexture} from './uniform.js';

const {abs,cos,max,PI,sin}=Math;
const {lerp}=T.MathUtils;
const waist=465;
const trunk=profile([
 [350,236,146,-138],[413,239,182,-177],[465,240,202,-192],
 [536,244,225,-210],[593,240,232,-210],[672,222,219,-185],[765,200,198,-153],
 [855,190,165,-148],[904,162,137,-135],[943,125,128,-111],[995,112,134,-99]
]);
const arm=profile([
 [539,0,9,9,386],[542,25,40,-22,386],
 [548,34,53,-35,385],[566,43,64,-44,378],[640,60,76,-59,340],
 [727,63,81,-67,285],[807,74,82,-74,223],[858,72,73,-63,189],
 [894,48,53,-47,156],[912,1,1,-1,127]
]);
const leg=profile([
 [16,60,61,-66,139],[57,68,68,-74,138],[132,76,80,-88,135],
 [212,87,101,-107,130],[290,103,124,-118,123],[360,119,148,-149,119],
 [418,120,173,-165,120],[465,120,181,-175,120]
]);
const toe=profile([
 [1,24,91,-14,28],[5,30,104,-26,32],[12,32,106,-26,32],
 [26,31,100,-20,31],[47,27,85,-12,28],[66,15,60,4,19],[72,1,36,34,12]
]);
const finger=profile([
 [-68,1,11,9,-5],[-64,10,19,-3,-4],[-56,14,19,-11,0],
 [-33,16,16,-16,5],[0,15,15,-15,0],[13,2,2,-2,-3]
]);

function joint(parent,x,y,z,Type=T.Group){
 const pivot=new Type();
 pivot.position.set(x/height,y/height,z/height);
 parent.add(pivot);
 return pivot
}

function bellyShade(y,angle){
 return (1-.37*smooth(750,940,y))*(.77+.23*smooth(340,556,y))*(1-.1*sin(angle)**2)
}

// Below the crotch the rings close around one leg. Above it they open into
// half the belly, meeting the other leg on the centre line and matching the
// bottom row of the torso. This avoids a seam between separate thigh caps.
function legShape(compact){
 const columns=compact?10:28,rows=compact?12:42;
 const geometry=grid(columns,rows,(u,v)=>{
    const y=v<2/3?lerp(16,360,v*1.5):lerp(360,waist,v*3-2);
    const ring=leg(y),pelvis=trunk(y);
    const arc=PI*u,angle=2*arc-PI/2,blend=1-(1-smooth(360,waist,y))**2;
    const x=lerp(ring.x+ring.width*sin(angle),pelvis.width*sin(arc),blend);
    const depth=lerp(ring.depth,pelvis.depth,blend);
    const z=lerp(ring.z,pelvis.z,blend)+depth*cos(lerp(angle,arc,blend));
    const shade=lerp((.84+.16*sin(angle))*(.76+.24*smooth(32,190,y)),bellyShade(y,arc),blend);
    return [x,y,z,shade,...trouserUV(max(0,u-.25),y/height)]
 });
 const {normal}=geometry.attributes;
 const direction=new T.Vector3();
 for(let row=0;row<=rows;row++){
    const start=row*(columns+1);
    for(const index of [start,start+columns]){
       direction.fromBufferAttribute(normal,index);
       if(row<rows*2/3)direction.z=0;
       else direction.x=0;
       direction.normalize();
       normal.setXYZ(index,direction.x,direction.y,direction.z)
    }
 }
 return geometry
}

function bindLeg(geometry){
 const {position}=geometry.attributes,indices=[],weights=[];
 for(let i=0;i<position.count;i++){
    const y=position.getY(i);
    const centre=1-smooth(0,.09,abs(position.getX(i)));
    const waistWeight=max(smooth(.235,.34,y),centre*smooth(.17,.266,y));
    const hip=smooth(.107,.222,y)*(1-waistWeight),ankle=1-smooth(.035,.093,y);
    indices.push(0,1,2,3);
    weights.push(hip,1-hip-ankle-waistWeight,ankle,waistWeight)
 }
 geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
}

export function createNiulai(compact=false){
 const root=new T.Group();
 root.name='牛来';
 root.scale.setScalar(player.height);
 const body=joint(root,0,.315*height,0,T.Bone),torso=joint(body,0,-.315*height,0);
 const head=joint(torso,0,943,0);
 const sphere=new T.SphereGeometry(1,compact?8:20,compact?6:14);
 const coat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});
 coat.userData.dyeWeight=1;
 const fibres=compact?null:coat.clone();
 if(!compact)coat.map=coatTexture();
 const detail=new T.MeshStandardMaterial({vertexColors:true,roughness:.67});
 const cloth=new T.MeshStandardMaterial({vertexColors:true,roughness:.86});
 const hand=new T.MeshStandardMaterial({color:0xf1ad8b,roughness:.76});
 const sole=new T.MeshStandardMaterial({color:0x784630,roughness:.91});
 // Tint ambient fill by the actual surface colour, including the atlas and eyes.
 const materials=[coat,detail,cloth,hand,sole];
 if(fibres)materials.push(fibres);
 for(const material of materials){
    material.onBeforeCompile=shader=>{
       shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;')
    }
 }
 function light(night){
    for(const material of materials)material.emissive.setScalar(night?.36:.14)
 }
 function oval(parent,material,x,y,z,w,h,d){
    const mesh=new T.Mesh(sphere,material);
    mesh.position.set(x/height,y/height,z/height);
    mesh.scale.set(w/height,h/height,d/height);
    parent.add(mesh);
    return mesh
 }
 function addFur(parent,geometry,length,repeats){
    const mesh=new T.Mesh(geometry,coat);
    if(!compact){
       combCoat(geometry,repeats);
       mesh.add(new T.Mesh(fuzz(geometry,.023,length),fibres))
    }
    parent.add(mesh);
    return mesh
 }

 const expression=addFace(joint(head,0,-943,0),compact,detail,addFur);
 const belly=addFur(torso,loft(trunk,waist,995,compact?16:56,compact?12:38,(x,y,z,a)=>
    [x,y,z,bellyShade(y,a),...trouserUV(.62,.22)]),17,9);

 function makeArm(side){
    const shoulder=joint(torso,side*155,845,-9);
    const sleeveParts=new Map();
    const columns=compact?9:30;
    const armShape=loft(arm,539,912,columns,compact?10:32,(x,y,z,a)=>
       [x-155,y-845,z,.85+.15*sin(a)]);
    const sleeveBase=joint(shoulder,0,0,0);
    sleeveBase.scale.x=side;
    const armMesh=addFur(sleeveBase,armShape,12,3);
    const wrist=joint(shoulder,side*225,-284,12);
    wrist.scale.x=side;
    oval(wrist,hand,12,-32,1,43,58,44);
    oval(wrist,hand,-21,-52,31,16,39,19).rotation.z=-.16;
    for(const digit of [-1,0,1]){
       const geometry=loft(finger,-68,13,compact?5:12,compact?4:14);
       const part=new T.Mesh(geometry,hand);
       part.position.set((21-8*digit)/height,(-56+8*abs(digit))/height,digit*25/height);
       wrist.add(part)
    }
    function dress(style){
       for(const piece of sleeveParts.values())piece.visible=false;
       // The fitted long sleeve replaces the fur-covered arm.
       armMesh.visible=style!=='track';
       for(const fibres of armMesh.children)fibres.visible=!style;
       if(!style)return;
       if(!sleeveParts.has(style)){
          const cuff=style==='polo'?.425:.079;
          const bottom=548+350*cuff;
          const sleeve=loft(arm,bottom,912,columns,compact?9:28,(x,y,z,a)=>{
             const t=lerp(cuff,1,(y-bottom)/(912-bottom));
             const edge=10+3*(1-smooth(bottom,bottom+9,y));
             const outer=Math.acos(sin(a))/PI;
             return [x-155+edge*sin(a),y-845,z+edge*cos(a),.94,...sleeveUV(outer,t)]
          });
          const piece=new T.Mesh(sleeve,cloth);
          sleeveBase.add(piece);sleeveParts.set(style,piece)
       }
       sleeveParts.get(style).visible=true
    }
    return {arm:shoulder,wrist,dress}
 }

 function makeLeg(side){
    const shape=legShape(compact);
    bindLeg(shape);
    const mesh=new T.SkinnedMesh(shape,coat);
    mesh.name='Leg';
    const mirror=joint(root,0,0,0);
    mirror.scale.x=side;mirror.add(mesh);
    const hip=joint(mesh,113,.292*height,-11,T.Bone);
    const knee=joint(hip,15,-.127*height,18,T.Bone);
    const ankle=joint(knee,10,-.121*height,-12,T.Bone);
    const foot=joint(ankle,0,-.044*height,0);
    oval(foot,sole,0,10,-10,63,10,64).name='Leg sole';
    for(const sign of [-1,1]){
       const hoof=loft(toe,1,72,compact?7:22,compact?6:22,(x,y,z)=>{
          const shade=.68+.32*smooth(0,31,x);
          const color=new T.Color(y<12?0x784630:0xffd6b7).multiplyScalar(shade);
          return [x,y,z,color]
       });
       const half=new T.Mesh(hoof,detail);
       half.scale.x=sign;half.name='Leg hoof';foot.add(half)
    }
    root.updateMatrixWorld(true);
    mesh.bind(new T.Skeleton([hip,knee,ankle,body]));
    mesh.frustumCulled=false;
    let tufts;
    if(!compact){
       combCoat(shape,4);
       const strands=fuzz(shape,.019,15);
       bindLeg(strands);
       tufts=new T.SkinnedMesh(strands,fibres);
       tufts.bind(mesh.skeleton,mesh.bindMatrix);
       tufts.frustumCulled=false;mirror.add(tufts)
    }
    return {leg:hip,knee,ankle,mesh,tufts}
 }
 const limbs=[-1,1].map(s=>({s,...makeArm(s),...makeLeg(s)}));
 const shirts=new Map();
 function tint(hex,style){
    coat.color.setHex(hex===0xff813b?0xf47a14:hex);
    if(fibres){
       fibres.color.copy(coat.color);
       coat.color.multiplyScalar(1.25)
    }
    for(const mesh of shirts.values())mesh.visible=false;
    belly.material=style?cloth:coat;
    for(const strands of belly.children)strands.visible=!style;
    for(const limb of limbs){
       limb.mesh.material=style?cloth:coat;
       if(limb.tufts)limb.tufts.visible=!style;
       limb.dress(style)
    }
    if(!style)return;
    if(!cloth.map)cloth.needsUpdate=true;
    cloth.map=uniformTexture(style);
    if(!shirts.has(style)){
       const pattern=cutShirt(style,compact,y=>{
          const ring=trunk(160+1020*y);
          return [ring.width/height,ring.z/height,ring.depth/height]
       },'niulai');
       const shirt=new T.Mesh(pattern,cloth);
       shirt.position.y=160/height;shirt.scale.y=1020/height;
       shirt.name='Uniform-'+style;
       torso.add(shirt);shirts.set(style,shirt)
    }
    shirts.get(style).visible=true
 }

 const mount=mountController(root,compact,-.053);
 let wasPetting=false;
 function pose(phase,walk,run,air,velocity,squash,blink=0,voiceTime=-1,kick=null,ride=null,pet=null){
    if(wasPetting)for(const {s,arm,wrist} of limbs){
       arm.scale.setScalar(1);arm.rotation.y=0;wrist.rotation.y=0;wrist.rotation.z=-s*.32
    }
    wasPetting=!!(pet?.bend||pet?.reach||pet?.drive);
    root.rotation.set(ride?.pitch||0,0,ride?.bank||0);
    const bird=mount(ride);
    const calling=voiceTime>=0,t=calling?callTime(voiceTime):0;
    const reach=smooth(0,.26,t)*(1-smooth(4.02,4.43,t));
    const open=vowel(t)*(.95+.05*sin(21*t));
    if(ride){
       const {speed,time}=ride,bob=.015*sin(time*3.1),lean=.19+.26*speed;
       body.position.y=.336+bob;
       body.rotation.set(lean,0,0);
       body.scale.setScalar(1);
       head.rotation.set(-lean*.78-.07*reach-.14*open,0,.035*reach*sin(2*t));
       expression(blink,open,reach);
       // One hand stays on the mount as the other comes up to call out.
       for(const {s,leg,knee,ankle,arm,wrist} of limbs){
          leg.scale.y=1;
          leg.position.y=.309+bob;
          leg.rotation.set(bird?-1.02+.13*speed:-.92+.24*speed,0,s*(bird?.84:.39));
          knee.rotation.x=1.52+.19*speed;
          ankle.rotation.set(.12+.18*speed,s*.13,0);
          const lift=s>0?reach:0;
          arm.rotation.set(lerp(-.87-.34*speed-s*.048,-1.84-.13*open,lift),0,-s*(.94-.34*lift));
          wrist.rotation.set(.27-.91*lift,0,s*(.43-.83*lift))
       }
       if(pet?.fish)fishPose(limbs,pet);
       return
    }
    const cycle=sin(phase),stride=cycle*walk,hop=Number(air);
    body.position.y=.315+.019*abs(stride)+.02*hop-.043*squash-.008*(reach-open);
    body.rotation.set(walk*(.04+.14*run)-.065*open,.085*stride,-.047*stride);
    body.scale.set(1+.035*squash,1-.08*squash,1+.035*squash);
    head.rotation.set(-walk*(.03+.10*run)-.07*reach-.14*open,-.062*stride,.02*stride+.035*reach*sin(2*t));
    expression(blink,open,reach);
    for(const {s,leg,knee,ankle,arm,wrist} of limbs){
       const passing=max(0,s*cos(phase))*walk;
       const swing=s*stride*(.5+.24*run),flex=air?.76+.21*s:passing*(.53+.45*run)+squash*.5+.07*(reach-open);
       const angle=air?-.39+.26*s:-swing-.48*flex;
       leg.scale.y=1;
       leg.rotation.set(angle,0,0);
       knee.rotation.x=flex;
       ankle.rotation.set(-angle-flex+.20*passing,.085,0);
       const extension=.127*cos(angle)+.121*cos(angle+flex)+(18*sin(angle)-12*sin(angle+flex))/height;
       leg.position.y=.044+extension+.055*passing+.03*hop;
       arm.rotation.set(s*stride*(.56+.21*run)+hop*(.1-velocity*.052)-1.84*reach-.13*open,
          0,s*(-.21+.16*abs(stride)+hop*1.32-.39*reach));
       wrist.rotation.x=.19*s*stride-.64*reach;
       wrist.rotation.z=-s*(.12+.28*reach)
    }
    if(pet?.drive)sit(body,limbs,head,pet.drive,calling);
    if(kick&&!calling)kickPose(body,limbs,kick);
    if(pet?.fish&&!ride)fishPose(limbs,pet);
    if(pet&&pet.bend)petPose(body,limbs,head,pet)
 }
 tint(0xff813b,'');light(false);pose(0,0,0,false,0,0);
 const crown=compact?null:joint(head,0,373,-18);
 if(crown)crown.scale.setScalar(1.13);
 return {root,pose,light,tint,crown}
}
