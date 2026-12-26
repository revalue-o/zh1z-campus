// World coordinates are Z up in rooms.json and Y up in the GLB.
import * as T from 'three';
import {rooms} from './campus-data.js';
import {plan} from './campus-data.js';

// Two bytes per 25 cm cell, room switch and falloff. Sampling a room by floor keeps opposite sides
// of a partition, slabs and neighbouring windows independent of each other.
function makeRooms(){
 const w=768,h=2048,data=new Uint8Array(w*h*6*2);
 for(const r of rooms){
    const [x,y]=r.centre,c=Math.cos(r.a),s=Math.sin(r.a);
    const key=[r.block,r.floor,Math.round(x*10),Math.round(y*10)].join('/');
    if(plan.state[key]==null)throw Error('Night plan out of date: '+key);
    const half=r.width/2,depth=r.depth/2+.135,level=r.floor-1;
    const radius=Math.ceil(4*Math.hypot(half,depth));
    const study=r.kind==='classroom'&&[65,41,40,63].includes(r.block);
    const code=1+(plan.state[key]||(study?2:0)),m=r.width*.5-1.01;
    const shadeBoxes=r.blocks?.map(([l,b,t,h])=>[l-m,b+r.depth*.5,t-m,h+r.depth*.5]);
    const X=Math.floor((x+200)*4),Y=Math.floor((y+244)*4);
    for(let j=Math.max(0,Y-radius);j<=Math.min(h-1,Y+radius);j++)
      for(let i=Math.max(0,X-radius);i<=Math.min(w-1,X+radius);i++){
         const dx=(i+.5)*.25-200-x,dy=(j+.5)*.25-244-y;
         const u=(r.reverseU?-1:1)*(c*dx+s*dy),v=-s*dx+c*dy;
         if(Math.abs(u)>=half||Math.abs(v)>=depth)continue;
         const n=2*((level*h+j)*w+i);
         data[n]=code;
         // Contact under desks and bunks, with a soft edge at the wall.
         let cover=1;
         if(r.dorm)cover=(Math.abs(u)>.81&&Math.abs(v+r.depth*.5-3.54)<2.17) ? .5 : 1;
         else for(const [l,b,t,a] of shadeBoxes){
            const e=Math.max(l-u,u-t,b-v,v-a,0);
            if(e<.32)cover=Math.min(cover,.5+1.56*e)
         }
         const edge=Math.min(1,half-Math.abs(u),depth-Math.abs(v));
         data[n+1]=Math.round((.19+.81*edge)*cover*255)
      }
 }
 const tex=new T.DataArrayTexture(data,w,h,6);
 tex.format=T.RGFormat;tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
 return tex
}

// Soft, local spill is summed once in a low-resolution volume. Each shaded
// fragment needs one trilinear lookup instead of iterating over the lamps.
function makeLightField(renderer){
 const limit=renderer.getContext().getParameter(renderer.getContext().MAX_3D_TEXTURE_SIZE);
 const w=Math.min(288,limit),h=Math.min(480,limit),d=32;
 const dx=416/w,dy=696/h;
 const data=new Uint8Array(w*h*d*4),points=[],diameters=[],colours=[];
 const palette=[[1,.52,.18],[1,.79,.49],[.32,.66,1]];
 function pool(x,y,z,r,rz,p,ch){
    x+=208;y+=320;
    for(let k=Math.max(0,Math.floor(z-rz));k<Math.min(d,z+rz);k++){
       const a=1-((k+.5-z)/rz)**2;
       for(let j=Math.max(0,Math.floor((y-r)/dy));j<Math.min(h,(y+r)/dy);j++){
          const b=a-(((j+.5)*dy-y)/r)**2;
          if(b<=0)continue;
          for(let i=Math.max(0,Math.floor((x-r)/dx));i<Math.min(w,(x+r)/dx);i++){
             const t=b-(((i+.5)*dx-x)/r)**2;
             if(t<=0)continue;
             const n=4*((k*h+j)*w+i)+ch;
             data[n]=Math.min(255,data[n]+Math.round(p*160*t*t))
          }
       }
    }
 }
 function glow(x,y,z,r,col){
    points.push(x,z,-y);diameters.push(r);colours.push(...palette[col])
 }
 for(const [x,y,z,tag] of plan.lamps){
    const [r,drop,p,c,size]=[
      [3.65,2,.275,0,.73],[3.05,1.67,.195,0,.58],[4.38,2.15,.31,1,.9],
      [4.6,2.13,.415,1,1.12],[10.4,7.5,.46,1,2.2],[6.6,3.88,.75,0,3.1]
    ][tag];
    const dz=Math.min(drop,z-.19);
    pool(x,y,z-dz,r,dz+1.05,p,c);
    pool(x,y,z-.24,r*.56,1.6,p*.78,c);
    glow(x,y,z-.065,size,c)
 }
 for(const [x,y,z,r,h,p,c,size] of plan.accent){
    pool(x,y,z,r,h,p,c);
    if(size)glow(x,y,z,size,c)
 }
 for(const [x,y] of plan.markers){
    pool(x,y,.12,5.5,2.4,.213,0);
    pool(x,y,.09,2.8,1.9,.32,1);
    glow(x,y,.065,1.65,0)
 }
 // Ground-level wayfinding along the north path, under the arcade and by the water.
 for(const [x,y] of [[-97,-177],[-92,-178],[-84,-174],[-94,-148],[-102,-153],[-88,-154]]){
    pool(x,y,.27,5.5,4,.12,0)
 }
 const tex=new T.Data3DTexture(data,w,h,d);
 tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 // One depth-tested draw for all the halos. No screen-wide blur or post-process pass.
 const geom=new T.BufferGeometry();
 geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
 geom.setAttribute('scaleLamp',new T.Float32BufferAttribute(diameters,1));
 geom.setAttribute('tintLamp',new T.Float32BufferAttribute(colours,3));
 const uniforms={heightPx:{value:1}};
 const lamps=new T.Points(geom,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
     uniform float heightPx;
     attribute float scaleLamp;
     attribute vec3 tintLamp;
     varying vec3 tint;
     void main(){
        vec4 mv=viewMatrix*vec4(position,1.);
        mv.z+=min(.32,scaleLamp*.095);
        gl_Position=projectionMatrix*mv;
        float diam=scaleLamp*heightPx*projectionMatrix[1][1]*.5/max(.05,gl_Position.w);
        gl_PointSize=clamp(diam,2.,165.);
        tint=tintLamp*smoothstep(.55,4.,diam)*(.47+.24*step(1.5,scaleLamp));
     }`,
    fragmentShader:`
     varying vec3 tint;
     void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(tint, .67*exp(-r*r*98.)+.33*exp(-r*r*5.5));
     }`
 }));
 lamps.renderOrder=23000;lamps.frustumCulled=false;
 lamps.onBeforeRender=()=>{uniforms.heightPx.value=renderer.domElement.height};
 const bulbs=new T.InstancedMesh(new T.CircleGeometry(.115,12),new T.MeshBasicMaterial({color:0xffe5a6}),plan.markers.length);
 const matrix=new T.Matrix4().makeRotationX(-Math.PI/2);
 plan.markers.forEach(([x,y],i)=>bulbs.setMatrixAt(i,matrix.setPosition(x,.058,-y)));
 lamps.add(bulbs);
 return {tex,lamps}
}

// Code 1 = fixture, 2 = switched teaching strip, 3 = clear pane, 4 = clock,
// 5 = metal lettering, 6 = opaque glazed facade, 7 = pond, 8 = shop sign.
const ids={Lamp:1,RoomStrip:2,ClearPane:3,Clock:4,BrassFace:5,Gold:5,
 Window:6,Glass:6,Recess:6,Reveal:6,Frost:6,Pond:7,StoreRed:8};
export const lightType=name=>ids[name]||0;
const lighting=`
if(nightOn){
  vec3 n=inverseTransformDirection(normal,viewMatrix);
  n=vec3(n.x,-n.z,n.y);
  vec3 p=campusWorld;
  float role=floor(vRole+.5);
  bool pane=role==3.;
  bool strip=role==2.;
  bool fixture=role==1.;
  // Shift into the space the face looks toward. Window panes sit on the boundary.
  vec3 q=p+(pane||strip||fixture?vec3(0.):n*.47);
  vec3 f=texture(lightGrid,clamp((p+vec3(208.,320.,0.))/vec3(416.,696.,32.),0.,1.)).rgb*1.59;
  vec3 spill=(f.r*vec3(1.,.465,.157)+f.g*vec3(1.,.792,.57)+f.b*vec3(.25,.60,1.));
  spill*=1.-smoothstep(31.,36.,p.z);
  float room=0.,falloff=1.,heightInRoom=0.;
  if(q.x>-200.&&q.x< -8.&&q.y> -244.&&q.y<268.){
     bool north=q.y>157.;
     float stepH=north?3.85:(q.y< -26.?3.75:(q.x> -40.&&q.y<98.?3.34:3.27));
     float z=(q.z-(north?2.47:.32))/stepH;
     if(z>=0.&&z<6.&&fract(z)<.944){
        vec3 uvw=vec3((q.xy+vec2(200.,244.))/vec2(192.,512.),floor(z));
        room=floor(texelFetch(roomGrid,ivec3(uvw*vec3(768.,2048.,1.)),0).r*255.+.5);
        falloff=texture(roomGrid,uvw).g;
        heightInRoom=fract(z)*stepH-(q.z-p.z);
     }
  }
  bool occupied=room>=2.;
  vec3 shade=room==2.?vec3(1.,.47,.17):room==3.?vec3(1.,.714,.411):vec3(.78,.875,1.);
  if(room>0.){
     spill*=.12;
     if(occupied){
        float interior=room==2.?.75:.87;
        float wall=1.-abs(n.z);
        float floorLight=mix(.91,falloff,1.-smoothstep(0.,.46,heightInRoom));
        float bounce=mix(floorLight,1.,smoothstep(.36,1.52,heightInRoom));
        float perimeter=mix(.28+.72*falloff,1.,max(wall,step(.35,heightInRoom)));
        float wallLight=.53+.46*smoothstep(0.,2.4,heightInRoom);
        float ceiling=step(2.8,heightInRoom)*(1.-wall);
        float intensity=mix(.82*bounce*perimeter,wallLight,wall);
        intensity*=mix(1.,.40+.60*smoothstep(.04,.34,falloff),ceiling);
        intensity*=smoothstep(.06,.29,falloff);
        spill+=shade*interior*intensity;
     }
  }
  outgoingLight+=diffuseColor.rgb*spill;
  if(fixture||strip){
      if(occupied)outgoingLight=shade*1.57;
      else if(room==0.&&fixture)outgoingLight=vec3(1.65,1.09,.59);
      else outgoingLight=vec3(.051,.071,.115);
  }else if(pane){
      float distanceFade=smoothstep(4.,32.,length(vViewPosition));
      if(occupied){
         outgoingLight=shade*(.52+.56*distanceFade);
         diffuseColor.a=.19+.23*distanceFade;
      }else{
         outgoingLight=vec3(.018,.047,.090)+spill*.21;
         diffuseColor.a=.19;
      }
  }else if(role==4.&&p.z>11.)outgoingLight+=vec3(1.,.81,.49);
  else if(role==5.)outgoingLight+=vec3(.87,.442,.079);
  else if(role==6.){
     // Textured, non-enterable buildings have only a few lit bays.
     vec3 bay=floor(vec3(p.xy*.126,p.z/3.74));
     vec3 bh=fract(bay*vec3(.1031,.1030,.0973));
     bh+=dot(bh,bh.yzx+33.33);
     float row=fract((bh.x+bh.y)*bh.z);
     if(room==0.&&row>.8)outgoingLight+=diffuseColor.rgb*vec3(.48,.22,.089);
  }else if(role==7.){
     float wave=.5+.5*sin(28.*p.y+2.1*sin(4.*p.x+sin(p.y*3.))+2.*sin(7.*p.y+p.x));
     float edge=.5+.5*sin(11.*p.x+4.19*sin(19.*p.y)+.8*sin(57.*p.y));
     outgoingLight+=vec3(.007,.022,.038)*wave+spill*(.12+.43*wave*edge);
     outgoingLight+=vec3(.17,.29,.48)*pow(wave*edge,5.)*exp(-.45*abs(p.x+107.));
  }else if(role==8.)outgoingLight+=diffuseColor.rgb*.86;
}
`;

function connect(m,uniforms,batched){
 const old=m.onBeforeCompile,cacheKey=m.customProgramCacheKey,cache=cacheKey.call(m);
 m.customProgramCacheKey=()=>(cacheKey===T.Material.prototype.customProgramCacheKey?cache:cacheKey.call(m))+
    '-moon-'+(batched?'batch':'single');
 m.onBeforeCompile=(s,renderer)=>{
    old.call(m,s,renderer);
    Object.assign(s.uniforms,uniforms,{singleRole:{value:lightType(m.name)}});
    const vary='varying vec3 campusWorld; varying float vRole;\n';
    s.vertexShader=vary+'uniform float singleRole;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 schoolVertex=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        schoolVertex=instanceMatrix*schoolVertex;
      #endif
      vec3 fixedPoint=(modelMatrix*schoolVertex).xyz;
      campusWorld=vec3(fixedPoint.x,-fixedPoint.z,fixedPoint.y);
      vRole=${batched?'coating.w':'singleRole'};
    `);
    const code=s.uniforms.waterTime?lighting.replace('role==7.','role==7.&&!waterTop'):lighting;
    s.fragmentShader=vary+'uniform bool nightOn; uniform highp sampler3D lightGrid; uniform highp sampler2DArray roomGrid;\n'+s.fragmentShader.replace('#include <opaque_fragment>',code+'\n#include <opaque_fragment>');
 };
 m.needsUpdate=true
}

// The distant skyline lives entirely in the sky shader, beyond the campus.
const skyFragment=`
varying vec3 dir;
float rnd(vec2 v){
   vec3 p=fract(vec3(v.xyx)*vec3(.1031,.103,.0973));
   p+=dot(p,p.yzx+33.33);
   return fract((p.x+p.y)*p.z);
}
float smoothNoise(vec2 v){
   vec2 p=floor(v),k=fract(v);k=k*k*(3.-2.*k);
   return mix(mix(rnd(p),rnd(p+vec2(1,0)),k.x),mix(rnd(p+vec2(0,1)),rnd(p+1.),k.x),k.y);
}
void main(){
   vec3 ray=normalize(dir);
   float h=max(ray.y,0.);
   float a=atan(ray.x,-ray.z);
   vec3 sky=mix(vec3(.0019,.005,.021),vec3(.026,.078,.177),exp(-5.4*h));
   sky+=vec3(.088,.041,.022)*exp(-23.*h);
   vec2 uv=vec2(a,h);
   vec2 clouds=ray.xz/(.08+h);
   float haze=smoothNoise(clouds*1.13)*.52+smoothNoise(clouds*2.6)*.31+smoothNoise(clouds*7.2)*.17;
   sky+=smoothstep(.41,.82,haze)*vec3(.038,.049,.066)*exp(-2.7*h);
   float moon=length(ray-normalize(vec3(-.058,.245,1.)));
   sky+=vec3(.24,.44,.83)*(.19*exp(-6.*moon)+.45*exp(-26.*moon));
   vec2 st=uv*vec2(135.,144.);
   float star=rnd(floor(st));
   float light=smoothstep(.97,1.,star)*exp(-49.*dot(fract(st)-.5,fract(st)-.5));
   sky+=vec3(.72,.83,1.)*light*smoothstep(.055,.35,h)*(1.-haze*.92);
   sky=mix(sky,vec3(1.,.942,.769)*(.93+.064*smoothNoise(uv*214.)),1.-smoothstep(.020,.0219,moon));
   if(ray.y<.148){
     float x=a*39.;
     float h0=.032+.038*smoothNoise(vec2(x*.17,11.))+.011*smoothNoise(vec2(x,11.));
     sky=mix(sky,vec3(.036,.058,.105),1.-smoothstep(h0,h0+.0014,ray.y));
     for(int i=0;i<2;i++){
       float j=float(i);
       float u=x*(1.21-.44*j)+30.*j;
       float id=floor(u),b=rnd(vec2(id,18.+j));
       float height=.012+.115*pow(b,2.4)*(.35+.65*smoothNoise(vec2(4.*a,77.)))*(1.-j*.31);
       if(ray.y<height&&fract(u)<.8){
          sky=mix(vec3(.027,.043,.084),vec3(.012,.023,.048),j);
          vec2 windowUV=vec2(u*7.,ray.y*354.);
          float w=rnd(floor(windowUV)+50.*j);
          if(w>.79&&fract(windowUV.x)<.48&&fract(windowUV.y)<.47)
             sky+=mix(vec3(.28,.144,.061),vec3(.065,.127,.21),step(.93,w))*.43;
       }
     }
     sky=mix(sky,vec3(.021,.035,.064),1.-smoothstep(-.008,.023,ray.y));
   }
   gl_FragColor=vec4(sky,1.);
   #include <colorspace_fragment>
}`;

export function nightScene({renderer,scene,daySky,sun,hemi,mist,shades,floor}){
 const uniforms={nightOn:{value:false},roomGrid:{value:null},lightGrid:{value:null}};
 let lamps,ready=false;
 const nightSky=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:daySky.material.vertexShader,fragmentShader:skyFragment});
 const daylight=daySky.material;
 const saved={hemi:hemi.color.clone(),ground:hemi.groundColor.clone(),power:hemi.intensity,
   sun:sun.color.clone(),direct:sun.intensity,mist:mist.color.clone(),density:mist.density,
   background:renderer.getClearColor(new T.Color()),floor:floor.material.color.clone()};
 function init(){
   const field=makeLightField(renderer);
   lamps=field.lamps;scene.add(lamps);
   uniforms.roomGrid.value=makeRooms();uniforms.lightGrid.value=field.tex;
   const seen=new Set();
   for(const [obj,colour,white] of shades)for(const mat of [colour,white]){
      if(seen.has(mat))continue;
      seen.add(mat);
      connect(mat,uniforms,!!obj.geometry.attributes.coating)
   }
   ready=true
 }
 return (on,section)=>{
    if(on&&!ready)init();
    if(lamps)lamps.visible=on&&!section;
    if(uniforms.nightOn.value===on)return;
    uniforms.nightOn.value=on;
    daySky.material=on?nightSky:daylight;
    renderer.setClearColor(on?0x192941:saved.background);
    hemi.color.set(on?0x8cb6ff:saved.hemi);hemi.groundColor.set(on?0x8092dc:saved.ground);
    hemi.intensity=on?.303:saved.power;
    sun.color.set(on?0x9abaff:saved.sun);sun.intensity=on?.263:saved.direct;
    floor.material.color.set(on?0x435775:saved.floor);
    mist.color.set(on?0x26395a:saved.mist);mist.density=on?.00345:saved.density;
 }
}
