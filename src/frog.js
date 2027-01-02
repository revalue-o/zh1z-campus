// Profile and colours drawn from the supplied three-quarter front photograph.
// Rest pose looks down +Z. Normalised dimensions are in multiples of body height.
import * as T from 'three';
import {sit} from './drive.js';
import {mountController} from './ride.js';
import {makeLaugh} from './laugh-pose.js';
import {petPose,fishPose} from './petting.js';
import {kickPose} from './kick-pose.js';
import {tailor} from './uniform.js';
import profileConfig from './player.json';
const {sin,cos,PI}=Math, V=T.Vector3, C=T.Color;
const smooth=(lo,hi,t)=>T.MathUtils.smoothstep(t,lo,hi);
export const height=profileConfig.height;
export function createFrog(compact=false){
 const root=new T.Group();root.name='奶蛙';root.scale.setScalar(height);
 let serial=0;
 const add=(p,node,name,x=0,y=0,z=0)=>{
    node.name=name||'Shape'+(++serial);node.position.set(x,y,z);p.add(node);return node
 };
 const mat=(name,color,roughness=.71,vertexColors=false)=>new T.MeshStandardMaterial({name,color,roughness,vertexColors});
 const gold=mat('Lemon',0xffc930),skin=mat('Gradient',0xffffff,.68,true);
 const hand=mat('Glove',0x605442),footMat=mat('Toe',0xffba21);
 const lip=mat('Lip',0xf5a820),mouth=mat('Smile',0x46220b),rim=mat('Emerald',0x26a745,.34);
 const green=mat('Iris',0x49ce60,.24),pupil=mat('Pupil',0x040908,.22),shine=mat('Highlight',0xfffdf4,.16);
 shine.emissive.set(0xbbd6c5);
 const sphere=compact?new T.SphereGeometry(1,8,6):new T.SphereGeometry(1,32,22);
 function oval(p,m,x,y,z,w,h,d,name){
    const o=add(p,new T.Mesh(sphere,m),name,x,y,z);
    o.scale.set(w,h,d);return o
 }
 const body=add(root,new T.Group(),'Body',0,.315,0);
 const torso=add(body,new T.Group(),'Pear',0,-.315,0);
 // Smooth closed cross sections without a seam along the spine.
 function surface(parent,name,rows,cols,sample,skinned=false){
    // A split UV seam on each leg lets the two sides of the trouser stripe
    // carry different colours. Keep the same positions, weights and shading.
    const verts=[],colors=[],faces=[],stride=skinned?cols+1:cols;
    for(let i=0;i<=rows;i++)for(let j=0;j<stride;j++){
       const [x,y,z,c]=sample(i/rows,2*PI*(j%cols)/cols);
       verts.push(x,y,z);colors.push(c.r,c.g,c.b);
       if(i===rows||j===cols)continue;
       const a=i*stride+j,b=i*stride+(j+1)%stride;
       faces.push(a,b,a+stride,b,b+stride,a+stride)
    }
    const g=new T.BufferGeometry();
    g.userData.rowStride=stride;
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(faces);g.computeVertexNormals();
    if(skinned){
       const normal=g.attributes.normal,v=new V(),w=new V();
       for(let i=0;i<=rows;i++){
          const a=i*stride,b=a+cols;
          v.fromBufferAttribute(normal,a).add(w.fromBufferAttribute(normal,b)).normalize();
          normal.setXYZ(a,v.x,v.y,v.z);normal.setXYZ(b,v.x,v.y,v.z)
       }
    }
    return add(parent,skinned?new T.SkinnedMesh(g,skin):new T.Mesh(g,skin),name)
 }
 const profile=[
    [.227,.001,.001,-.005],[.231,.073,.085,.008],[.246,.122,.142,.012],
    [.279,.169,.181,.017],[.344,.212,.219,.020],[.419,.232,.231,.030],
    [.493,.227,.228,.028],[.573,.205,.207,.022],[.647,.182,.172,.008],
    [.703,.151,.139,.001],[.765,.115,.109,.012],[.811,.103,.099,.028],
    [.855,.102,.101,.046],[.891,.108,.108,.060],[.924,.105,.100,.065],
    [.957,.09,.084,.066],[.981,.065,.061,.066],[.995,.037,.035,.066],[1,.0001,.0001,.066]
 ];
 const curve=new T.CatmullRomCurve3(profile.map(([y,x,d])=>new V(x,y,d)),false,'catmullrom',.5);
 const offsets=new T.CatmullRomCurve3(profile.map(([y,,,z])=>new V(z,y,0)),false,'catmullrom',.5);
 const low=new C(0xef9a0f),sunny=new C(0xffcf26),lemon=new C(0xffe239),cream=new C(0xffe8c9);
 function atHeight(y){
    let lo=0,hi=1;
    for(let i=0;i<24;i++){
       const t=(lo+hi)*.5;
       if(curve.getPoint(t).y<y)lo=t;else hi=t
    }
    return (lo+hi)*.5
 }
 const lower=atHeight(.36997),upper=atHeight(.69203);
 // Densify the two ends of the cream patch where its angular extent
 // changes fastest. This also avoids jagged tips on the exported mesh.
 const lat=Array.from({length:145},(_,i)=>i<=32?lower*i/32:i>=100?
    upper+(1-upper)*(i-100)/44:atHeight(.531-.162*Math.cos((i-32)*PI/68)));
 surface(torso,'Silhouette',compact?32:144,compact?20:160,(fraction,a)=>{
    const t=lat[Math.round(fraction*144)];
    const {x:w,y,z:d}=curve.getPoint(t);
    // Allocate a pair of rings of longitude to the edge of the bib,
    // rather than quantising the cream boundary on a regular latitude grid.
    const h=(y-.531)/.161;
    const angle=Math.acos(1-Math.max(.0001,1-h*h)*.594/(1+.27*Math.max(-1,h)));
    const k=Math.min(a,2*PI-a)*80/PI;
    const arc=k<=31?angle*k/31:k===32?angle+.003:angle+.003+(PI-angle-.003)*(k-32)/48;
    const front=cos(arc),side=(a<=PI?1:-1)*sin(arc);
    const c=low.clone().lerp(sunny,smooth(.22,.69,y)).lerp(lemon,smooth(.74,1,y));
    if(k<31.5&&Math.abs(h)<1.00001)c.copy(cream);
    const under=smooth(.79,.86,y)*(1-smooth(.87,.92,y))*Math.max(0,front);
    c.multiplyScalar(1-.16*under-.095*side*side*(1-smooth(.51,.69,y)));
    return [w*side,y,offsets.getPoint(t).x+d*front,c]
 });
 const eyes=[],limbs=[];
 function tube(p,name,points,r,m){
    const spine=new T.CatmullRomCurve3(points.map(v=>new V(...v)));
    return add(p,new T.Mesh(new T.TubeGeometry(spine,compact?8:28,r,compact?4:9,false),m),name)
 }
 const smile=[];
 for(let j=-8;j<=8;j++){
    const u=j/8,x=.046*u,y=.876+.0026*u*u;
    const t=atHeight(y),p=curve.getPoint(t);
    smile.push([x,y,offsets.getPoint(t).x+p.z*Math.sqrt(1-(x/p.x)**2)+.001])
 }
 tube(torso,'BottomLip',smile.map(([x,y,z])=>[x,y-.003,z-.002]),.0041,lip);
 tube(torso,'Mouth',smile,.0022,mouth);
 for(const s of [-1,1]){
    const suffix=s>0?'L':'R';
    const eye=add(torso,new T.Group(),'Eye'+suffix,s*.064,.926,.139);
    eye.rotation.y=s*.555;eyes.push(eye);
    oval(eye,rim,0,0,0,.029,.0296,.022);
    oval(eye,green,0,.0004,.004,.027,.0275,.021);
    oval(eye,pupil,-s*.003,-.0004,.021,.0163,.0169,.008);
    if(!compact){
    oval(eye,shine,-.006,.006,.028,.0014,.0014,.0015);
    oval(eye,shine,.003,-.006,.0285,.0011,.0011,.0007);
    }
    const arm=add(torso,new T.Group(),'Shoulder'+suffix,s*.137,.644,-.009);
    // Sculpted continuous forearm: wrist, elbow and soft shoulder.
    const armLine=new T.CatmullRomCurve3([
      [.059,.305,.163],[.062,.285,.156],[.078,.237,.131],
      [.099,.166,.083],[.102,.119,.033],[.074,.060,.002],
      [.026,.003,-.006],[-.009,-.029,-.003],[-.04,-.046,.001]
    ].map(([x,y,z])=>new V(x,-y,z)),false,'catmullrom',.5);
    const radii=[.024,.035,.05,.056,.061,.066,.064,.045,.001];
    const width=new T.CatmullRomCurve3(radii.map((v,i)=>new V(v,i,0)),false,'catmullrom',.42);
    surface(arm,'Arm'+suffix,compact?12:56,compact?10:44,(t,a)=>{
       const center=armLine.getPoint(t);center.x*=s;
       const tangent=armLine.getTangent(t);tangent.x*=s;
       const radial=new V().crossVectors(tangent,new V(0,0,1)).normalize();
       const b=new V().crossVectors(radial,tangent).normalize();
       const r=width.getPoint(t).x;
       center.addScaledVector(radial,sin(a)*r).addScaledVector(b,cos(a)*r);
       const c=hand.color.clone().lerp(gold.color,smooth(.018,.195,t)).lerp(sunny,smooth(.3,.9,t));
       return [...center.toArray(),c]
    });
    const wrist=add(arm,new T.Group(),'Hand'+suffix,.059*s,-.299,.163);
    wrist.rotation.z=-s*.32;
    oval(wrist,hand,0,-.012,0,.033,.038,.029);
    if(!compact)for(let j=-1;j<=1;j++){
       const finger=oval(wrist,hand,j*.014,-.037,.005,.010,.018-(j===0?0:.003),.014);
       finger.rotation.x=-.4
    }
    const thumb=oval(wrist,hand,-s*.025,-.017,.018,.013,.023,.015);thumb.rotation.z=s*-.43;
    // One flexible skin per leg, from a flat, turned-out sole to the hip.
    // Sections are [height, lateral centre, depth centre, width radius, depth radius].
    const rings=[
       [0,.151,.016,.001,.001],[.001,.151,.016,.025,.037],
       [.004,.151,.016,.036,.056],[.012,.151,.016,.039,.061],
       [.020,.151,.014,.038,.056],[.031,.150,.005,.036,.046],
       [.044,.148,-.007,.034,.038],[.060,.146,-.009,.034,.037],
       [.093,.141,-.010,.041,.043],[.131,.135,-.002,.046,.047],
       [.165,.128,.006,.050,.051],[.198,.123,.005,.055,.057],
       [.236,.117,-.003,.065,.066],[.272,.107,-.013,.077,.077],
       [.303,.10,-.014,.080,.080],[.329,.097,-.012,.066,.063],
       [.354,.096,-.009,.001,.001]
    ];
    const centreLine=new T.CatmullRomCurve3(rings.map(([y,x,z])=>new V(x,y,z)),false,'catmullrom',.43);
    const radius=new T.CatmullRomCurve3(rings.map(([y,,,w,d])=>new V(w,d,y)),false,'catmullrom',.43);
    const joints=[],weights=[];
    const mesh=surface(root,'Leg'+suffix,compact?14:68,compact?10:52,(t,a)=>{
       const p=centreLine.getPoint(t),r=radius.getPoint(t),y=p.y;
       const turn=s*.24*(1-smooth(.03,.145,y)),u=r.x*sin(a),v=r.y*cos(a);
       const c=footMat.color.clone().lerp(sunny,.38*smooth(.025,.205,y));
       c.multiplyScalar(.75+.25*smooth(.002,.022,y)-.19*smooth(.205,.29,y));
       const hip=smooth(.113,.217,y),foot=1-smooth(.025,.085,y);
       joints.push(0,1,2,0);weights.push(hip,1-hip-foot,foot,0);
       return [p.x*s+u*cos(turn)+v*sin(turn),Math.max(0,y),p.z+v*cos(turn)-u*sin(turn),c]
    },true);
    mesh.geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
    mesh.geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    const leg=add(mesh,new T.Bone(),'Hip'+suffix,s*.106,.292,-.014);
    const knee=add(leg,new T.Bone(),'Knee'+suffix,s*.022,-.127,.020);
    const ankle=add(knee,new T.Bone(),'Ankle'+suffix,s*.020,-.121,-.013);
    root.updateMatrixWorld(true);
    mesh.bind(new T.Skeleton([leg,knee,ankle]));
    mesh.frustumCulled=false;
    limbs.push({s,leg,knee,ankle,arm,wrist})
 }
 let laugh;
 const mount=mountController(root,compact);
 root.rotation.order='YXZ';
 let wasPetting=false;
 function pose(phase,walk,run,air,velocity,squash,blink=0,laughTime=-1,kick=null,ride=null,pet=null){
    if(wasPetting)for(const {s,arm,wrist} of limbs){
       arm.scale.setScalar(1);arm.rotation.y=0;wrist.rotation.y=0;wrist.rotation.z=-s*.32
    }
    wasPetting=!!(pet?.bend||pet?.reach||pet?.drive);
    const cycle=sin(phase),lift=Math.abs(cycle);
    const hop=air?1:0;
    const bob=walk*(.006+.018*lift)+hop*.023-squash*.04;
    body.position.y=.315+bob;
    body.rotation.set(walk*(.043+run*.13)+hop*.08,.08*cycle*walk,-.045*cycle*walk);
    body.scale.set(1+squash*.042,1-squash*.087+hop*.018,1+squash*.042);
    for(const o of eyes)o.scale.y=1-.93*blink;
    for(const {s,leg,knee,ankle,arm,wrist} of limbs){
       const beat=cycle*s,stride=beat*walk;
       leg.scale.y=1;
       const passing=Math.max(0,s*cos(phase))*walk;
       const swing=(.47+.28*run)*stride;
       const flex=air?.78+.16*s:passing*(.47+.52*run)+squash*.45;
       leg.rotation.x=air?-.34+.29*s:-swing-.44*flex;
       leg.rotation.z=s*(air?.30:.018);
       knee.rotation.x=flex;
       ankle.rotation.x=air?.20:swing-.56*flex+.24*passing;
       // Match the rest-pose sole to the ground at stance, and flex the knee
       // during the return stroke. The jump translation belongs to the motor.
       const a=leg.rotation.x,b=a+flex;
       const extension=.127*cos(a)+.020*sin(a)+.121*cos(b)-.013*sin(b);
       leg.position.y=.044+extension+.049*passing+(air?.025:0);
       arm.rotation.x=-.012+stride*(.43+run*.26)+hop*(.12-velocity*.041);
       arm.rotation.z=s*(.07+Math.abs(stride)*.12+hop*(.94+.23*Math.max(0,velocity/profileConfig.jumpSpeed)));
       wrist.rotation.x=beat*.17*walk
    }
    if(laughTime>=0&&!laugh)laugh=makeLaugh(root,compact);
    if(!ride)laugh?.(laughTime);
    if(kick&&laughTime<0&&!ride)kickPose(body,limbs,kick);
    if(pet?.fish&&!ride)fishPose(limbs,pet);
    if(pet&&pet.bend)petPose(body,limbs,null,pet)
    const bird=mount(ride);
    root.rotation.x=ride?.pitch||0;root.rotation.z=ride?.bank||0;
    if(pet?.drive)sit(body,limbs,null,pet.drive,laughTime>=0);
    if(!ride)return;
    const speed=ride.speed,hover=.015*sin(ride.time*3.1);
    body.position.y=.328+hover;body.rotation.set(bird?.13+.17*speed:.17+.25*speed,0,0);
    body.scale.setScalar(1);
    for(const {s,leg,knee,ankle,arm,wrist} of limbs){
       leg.position.y=.302+hover;
       leg.rotation.x=bird?-1.08+.14*speed:-.85+.31*speed;leg.rotation.z=s*(bird?.87:.42);
       knee.rotation.x=bird?1.27+.12*speed:1.39+.18*speed;ankle.rotation.x=bird?-.29:.21;
       arm.rotation.z=-s*(bird?.46:.54);arm.rotation.x=bird?-.42+.08*speed:-.41-.18*speed;
       wrist.rotation.x=.44
    }
    laugh?.(laughTime,true);
    if(pet?.fish)fishPose(limbs,pet)
 }
 pose(0,0,0,false,0,0);
 // Character is lit by the same sky as the campus, with a soft fill in shadow.
 const materials=[gold,skin,hand,footMat,lip,mouth,rim,green,pupil];
 for(const m of materials){
    m.onBeforeCompile=s=>{
       s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          float rimLight=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
          outgoingLight+=diffuseColor.rgb*rimLight*.24;
          #include <opaque_fragment>
       `);
    }
 }
 skin.onBeforeCompile=(base=>s=>{
    base(s);
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;')
 })(skin.onBeforeCompile);
 function light(night){
   for(const m of materials){
     m.emissive.copy(m.color).multiplyScalar(night?.315:.18);
     if(m===skin)m.emissive.setRGB(...(night?[.285,.265,.245]:[.16,.13,.11]))
   }
 }
 light(false);
 // Preserve the cream bib and glove tips while recolouring the yellow gradient.
 const originals=new WeakMap(),surfaces=[];
 root.traverse(o=>{if(o.material===skin)surfaces.push(o)});
 let dress;
 function tint(hex,outfit){
    const dye=new C(hex),c=new C();
    for(const o of surfaces){
       const a=o.geometry.attributes.color;
       if(!originals.has(a))originals.set(a,a.array.slice());
       const src=originals.get(a);
       a.array.set(src);
       if(hex!==0xffcf26)for(let i=0;i<a.count;i++){
          const [r,g,b]=[src[i*3],src[i*3+1],src[i*3+2]];
          if(b>.32||r<.18)continue;
          c.copy(dye).multiplyScalar(.58+.65*g).lerp(cream,Math.max(0,g-.63)*.49);
          const k=smooth(.18,.85,r);
          a.setXYZ(i,r+(c.r-r)*k,g+(c.g-g)*k,b+(c.b-b)*k)
       }
       a.needsUpdate=true
    }
    if(outfit&&!dress)dress=tailor(torso,root,skin,compact,y=>{
       const t=atHeight(y),p=curve.getPoint(t);
       return [p.x,offsets.getPoint(t).x,p.z]
    });
    dress?.(outfit)
 }
 const crown=compact?null:add(torso,new T.Group(),'Crown',0,.979,.062);
 return {root,pose,light,tint,crown}
}
