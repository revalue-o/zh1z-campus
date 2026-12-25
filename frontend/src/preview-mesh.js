// Runtime batching for the static campus. Keep the source GLB and picking roots intact.
import * as T from 'three';
import {lightType} from './night.js';
import {aviary,wireMaterial} from './aviary.js';
import {hallMirrors} from './hall-mirror.js';
const grayscale=id=>/Window|Glass|Reveal|Recess|Metal|Frame|ClockMark|Scroll|Bronze/.test(id)?0x879397:
 /Garden|Turf|Hedge|Pond|Grass|Play|Leaf|Foliage|Trunk|Bole/.test(id)?0xb8c5bc:
 /Track|Asphalt|Court|Brick|Limestone|GreyTile/.test(id)?0xb2b1ac:0xeae8df;
const metal=m=>['Bronze','Gold','Metal','Silver','Frame','Dome','Rail'].includes(m.name)?.12:m.metalness;
export function bytes(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const raw=atob(s),arr=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);
 return arr
}
// Same-size glTF textures share a mipmapped texture array. No resizing, no atlas seams.
function arrays(sets){
 const result=new Map();
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 for(const [size,images] of sets){
    canvas.width=canvas.height=size;
    const data=new Uint8Array(size*size*4*images.size);
    for(const [image,id] of images){
       ctx.clearRect(0,0,size,size);ctx.drawImage(image,0,0);
       data.set(ctx.getImageData(0,0,size,size).data,id*size*size*4)
    }
    const tex=new T.DataArrayTexture(data,size,size,images.size);
    tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
    tex.generateMipmaps=true;tex.needsUpdate=true;
    result.set(size,tex)
 }
 return result
}
function lit(texture,white=false){
 const m=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:!texture&&!white,roughness:white?.9:.78});
 m.customProgramCacheKey=()=>white?'chalk7':texture?'tiles7':'paint7';
 m.onBeforeCompile=s=>{
   if(white){
     s.vertexShader='attribute vec4 coating; attribute vec3 whiteTint; varying vec3 clay;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nclay=whiteTint;');
     s.fragmentShader='varying vec3 clay;\n'+s.fragmentShader.replace('#include <color_fragment>','diffuseColor.rgb=clay;');
     return
   }
   const head='varying vec3 props;'+(texture?'varying vec2 texUV;':'')+'\n';
   s.vertexShader='attribute vec4 coating;'+head+s.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\nprops=coating.xyz;'+(texture?'texUV=uv;':''));
   s.fragmentShader=head+s.fragmentShader.replace('#include <roughnessmap_fragment>','float roughnessFactor=props.y;')
                                  .replace('#include <metalnessmap_fragment>','float metalnessFactor=props.z;');
   if(texture){
      s.uniforms.tiles={value:texture};
      s.fragmentShader='uniform highp sampler2DArray tiles;\n'+s.fragmentShader.replace('#include <map_fragment>','diffuseColor*=texture(tiles,vec3(texUV,props.x));')
   }
 };
 return m
}
const visualOnly=m=>m?.userData.collision==='visual-only'||m?.name==='OpenSash';
function weld(parts,size,images){
 // Keep one render batch. Put the decorative sections last so physics can
 // share a prefix of the same index buffer without rebuilding triangles.
 if(parts.some(o=>visualOnly(o.material))){
   parts=parts.slice().sort((a,b)=>Number(visualOnly(a.material))-Number(visualOnly(b.material)))
 }
 let count=0,total=0;
 for(const o of parts){count+=o.geometry.attributes.position.count;total+=o.geometry.index.count}
 const geo=new T.BufferGeometry();
 const index=count>65534?new Uint32Array(total):new Uint16Array(total);
 function attr(key,n,Type=Float32Array,normalized=false){
   const a=new Type(count*n);geo.setAttribute(key,new T.BufferAttribute(a,n,normalized));return a
 }
 const pos=attr('position',3),normal=attr('normal',3),tint=attr('whiteTint',3,Uint8Array,true);
 const coat=attr('coating',4);
 const base=size?attr('uv',2):attr('color',3);
 let off=0,k=0;
 for(const o of parts){
   const g=o.geometry,m=o.material,N=g.attributes.position.count;
   const pa=g.attributes.position,na=g.attributes.normal;
   if(!pa.isInterleavedBufferAttribute&&pa.array instanceof Float32Array)pos.set(pa.array,off*3);
   else for(let i=0,dst=off*3;i<N;i++,dst+=3){pos[dst]=pa.getX(i);pos[dst+1]=pa.getY(i);pos[dst+2]=pa.getZ(i)}
   if(!na.isInterleavedBufferAttribute&&na.array instanceof Float32Array)normal.set(na.array,off*3);
   else for(let i=0,dst=off*3;i<N;i++,dst+=3){normal[dst]=na.getX(i);normal[dst+1]=na.getY(i);normal[dst+2]=na.getZ(i)}
   const id=size?images.get(m.map.image):0;
   if(size){
      const ua=g.attributes.uv;
      if(!ua.isInterleavedBufferAttribute&&ua.array instanceof Float32Array)base.set(ua.array,off*2);
      else for(let i=0,dst=off*2;i<N;i++,dst+=2){base[dst]=ua.getX(i);base[dst+1]=ua.getY(i)}
   }
   const role=lightType(m.name);
   const {r,g:green,b}=m.color,t=new T.Color(grayscale(m.name)),M=metal(m);
   for(let p=3*off,end=3*(off+N);p<end;p+=3){
      tint[p]=Math.round(t.r*255);tint[p+1]=Math.round(t.g*255);tint[p+2]=Math.round(t.b*255);
      const u=p/3*4;coat[u]=id;coat[u+1]=m.roughness;coat[u+2]=M;coat[u+3]=role;
      if(!size){
         const gain=m.name==='RoomStrip'?2.65:1;
         base[p]=r*gain;base[p+1]=green*gain;base[p+2]=b*gain
      }
   }
   if(visualOnly(m))geo.userData.solidIndices??=k;
   const indices=g.index.array;
   for(let j=0;j<indices.length;j++)index[k++]=indices[j]+off;
   off+=N
 }
 geo.setIndex(new T.BufferAttribute(index,1));geo.computeBoundingBox();geo.computeBoundingSphere();
 return geo
}
// Foliage contains small, isolated two-triangle leaf cards on a closed crown.
// Keep the crown, branches and palms. Identify cards by topology, not face order.
function distantLeaves(geo){
 const pos=geo.attributes.position,idx=geo.index.array;
 const canonical=new Map(),links=new Int32Array(pos.count),refs=new Uint32Array(pos.count);
 for(let i=0;i<pos.count;i++){
   const key=pos.getX(i)+','+pos.getY(i)+','+pos.getZ(i);
   if(!canonical.has(key))canonical.set(key,i);
   links[i]=canonical.get(key)
 }
 const sum=new Uint32Array(pos.count);
 for(let i=0;i<idx.length;i++){const p=links[idx[i]];refs[p]++;sum[p]+=Math.floor(i/3)}
 const out=[];
 for(let i=0;i<idx.length;i+=3){
    const a=links[idx[i]],b=links[idx[i+1]],c=links[idx[i+2]];
    const x=refs[a]===2?a:b,y=refs[c]===2?c:b;
    let card=false;
    if(refs[a]+refs[b]+refs[c]===5&&refs[x]===2&&refs[y]===2&&x!==y&&sum[x]===sum[y]){
       const j=(sum[x]-i/3)*3,t=links[idx[j]],u=links[idx[j+1]],v=links[idx[j+2]];
       card=refs[t]+refs[u]+refs[v]===5
    }
    if(!card)out.push(idx[i],idx[i+1],idx[i+2])
 }
 if(out.length===0||out.length===idx.length)return geo;
 const simple=new T.BufferGeometry();
 for(const [k,a] of Object.entries(geo.attributes))simple.setAttribute(k,a);
 simple.setIndex(out);simple.boundingBox=geo.boundingBox;simple.boundingSphere=geo.boundingSphere;
 return simple
}
function fill(batch,indices,items){
 const {instances,active}=batch;
 for(const o of instances){
    let changed=false;
    for(let n=0;n<indices.length;n++){
       const i=indices[n];if(active[n]===i)continue;
       changed=true;o.setMatrixAt(n,items[i])
    }
    o.count=indices.length;o.layers.set(o.count?0:1);
    if(changed)o.instanceMatrix.needsUpdate=true
 }
 for(let n=0;n<indices.length;n++)active[n]=indices[n]
}
function prepare(s,renderer,shades,forest){
 const groups=[],sets=new Map(),singles=[],plants=new Map();
 s.updateMatrixWorld(true);
 const maxLayers=renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS);
 for(const a of [...s.children]){
    const fit=a.userData.fitout!=null,water=a.userData.water_unit!=null,meal=a.userData.meal_unit!=null,bed=fit||water||meal||a.userData.dorm_unit!=null;
    if(bed||Number.isInteger(a.userData.species)){
       const id=fit?'fit-'+a.userData.wing+'-'+a.userData.fitout:water?'water-'+a.userData.water_unit:meal?'meal-'+a.userData.meal_unit:bed?'bed-'+a.userData.dorm_unit:a.userData.species;
       if(!plants.has(id)){
          const parts=[];a.traverse(o=>{if(o.isMesh)parts.push(o)});
          plants.set(id,{id,parts,items:[],bed,meal,water,fit,wing:a.userData.wing})
       }
       plants.get(id).items.push(a.matrixWorld.clone());s.remove(a);continue
    }
    const chunks=new Map();
    if(a.isMesh){singles.push(a);continue}
    for(const o of [...a.children]){
       const m=o.material,g=o.geometry,img=m?.map?.image;
       if(!o.isMesh||!g?.index||!g?.attributes?.uv||g.attributes.position.isInterleavedBufferAttribute||
          m.transparent||m.emissive?.getHex()||m.side!==T.DoubleSide||
          img&&(img.width!==img.height||!m.color.equals(new T.Color(0xffffff))||m.map.flipY)||
          !o.matrix.equals(identity)){
         o.traverse(v=>{if(v.isMesh)singles.push(v)});continue
       }
       const size=img?.width||0;
       if(size){
         if(!sets.has(size))sets.set(size,new Map());
         const list=sets.get(size);
         if(!list.has(img))list.set(img,list.size)
       }
       if(!chunks.has(size))chunks.set(size,[]);
       chunks.get(size).push(o)
    }
    for(const [size,parts] of chunks)groups.push({a,size,parts})
 }
 for(const list of sets.values())if(list.size>maxLayers)throw Error('Texture array too large');
 const maps=arrays(sets);
 for(const {a,size,parts} of groups){
   const mat=lit(maps.get(size)),white=lit(null,true);
   const batch=new T.Mesh(weld(parts,size,sets.get(size)),mat);
   batch.name=a.name+(size?' · 贴面 '+size:' · 构件');
   batch.castShadow=batch.receiveShadow=true;
   a.remove(...parts);a.add(batch);shades.push([batch,mat,white])
 }
 const white=new Map();
 const finish=o=>{
    o.castShadow=o.receiveShadow=true;
    const m=o.material=o.material.clone(),id=m.name;
    if(m.map)m.map.anisotropy=4;
    m.metalness=metal(m);m.normalMap=null;
    const gray=grayscale(id);
    let w=white.get(gray);
    if(!w){w=new T.MeshStandardMaterial({color:gray,roughness:.9,side:T.DoubleSide});white.set(gray,w)}
    if(id==='FenceWire'){
       w=w.clone();o.castShadow=false;
       wireMaterial(m);wireMaterial(w)
    }else if(id==='ClearPane'){
       w=w.clone();o.castShadow=false;
       for(const a of [m,w]){a.transparent=true;a.opacity=.14;a.depthWrite=false}
    }else if(!o.isInstancedMesh)w=w.clone();
    shades.push([o,m,w])
 };
 for(const o of singles)finish(o);
 for(const plant of plants.values()){
   const box=new T.Box3();
   plant.near={instances:[],active:[]};
   plant.far={instances:[],active:[]};plant.distant=plant.id<5;
   if(plant.bed){
      // Repeat each furniture module in one draw per wing so floor sections can isolate it.
      const geo=weld(plant.parts,0,null);
      box.union(geo.boundingBox);
      const m=lit(null),o=new T.InstancedMesh(geo,m,plant.items.length);
      o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.frustumCulled=false;
      o.userData={name:plant.wing,layer:plant.fit?'16 · 教室和办公室':plant.water?'15 · 疯狂水世界':plant.meal?'14 · 饭堂长桌':'13 · 寝室床柜'};
      o.castShadow=o.receiveShadow=true;o.renderOrder=1;
      s.add(o);plant.near.instances.push(o);shades.push([o,m,lit(null,true)])
   }else for(const part of plant.parts){
      part.geometry.computeBoundingBox();box.union(part.geometry.boundingBox);
      const o=new T.InstancedMesh(part.geometry,part.material,plant.items.length);
      o.renderOrder=260;o.instanceMatrix.setUsage(T.DynamicDrawUsage);
      o.frustumCulled=false;o.userData.layer='08 · 植被';
      finish(o);forest.push(o);s.add(o);plant.near.instances.push(o);
      if(plant.distant){
         const slim=new T.InstancedMesh(distantLeaves(part.geometry),o.material,plant.items.length);
         slim.instanceMatrix.setUsage(T.DynamicDrawUsage);slim.frustumCulled=false;
         slim.count=0;slim.renderOrder=261;slim.receiveShadow=true;slim.castShadow=false;
         slim.userData.layer=o.userData.layer;
         forest.push(slim);s.add(slim);plant.far.instances.push(slim);
         shades.push([slim,o.material,shades.at(-1)[2]])
      }
   }
   plant.bounds=plant.items.map(m=>box.clone().applyMatrix4(m));
   plant.scale=plant.items.map(m=>m.getMaxScaleOnAxis());
   plant.detail=plant.items.map(()=>true);
 }
 s.updateMatrixWorld(true);
 const solid=[],buildingBoxes=new Map();
 s.traverse(o=>{
   o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;
   if(!o.isMesh||o.isInstancedMesh)return;
   if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
   // Ground and sky should be occluded before they incur their full shading cost.
   const tag=o.userData.layer||o.parent.userData.layer||'';
   if(tag.startsWith('07'))o.renderOrder=410;
   const box=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
   const root=o.parent===s?o:o.parent;
   if(!buildingBoxes.has(root))buildingBoxes.set(root,new T.Box3());
   buildingBoxes.get(root).union(box);
   // Blender stores object-level collision flags on the glTF node, which
   // becomes the parent group for meshes with multiple materials.
   const solidIndices=visualOnly(root)||visualOnly(o.material)?0:o.geometry.userData.solidIndices;
   solid.push({o,box,solidIndices,bounds:buildingBoxes.get(root),base:o.renderOrder})
 });
 return {plants,solid}
}
// An exact depth prepass for major opaque walls, slabs and roofs. Retain the
// original local coordinates so that depth rounds exactly as in the colour pass.
function opaqueDepth(s,scene){
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
 const layer=new T.Group();
 layer.renderOrder=-10;scene.add(layer);
 const a=new T.Vector3(),b=a.clone(),c=a.clone();
 for(const root of s.children){
   if(root.isInstancedMesh)continue;
   const vertices=[];
   root.traverse(o=>{
     if(!o.isMesh||!o.geometry.index||o.material.transparent||!o.matrixWorld.equals(root.matrixWorld))return;
     const pos=o.geometry.attributes.position,idx=o.geometry.index.array;
     for(let i=0;i<idx.length;i+=3){
       a.fromBufferAttribute(pos,idx[i]);b.fromBufferAttribute(pos,idx[i+1]);c.fromBufferAttribute(pos,idx[i+2]);
       if(b.sub(a).cross(c.sub(a)).lengthSq()<5)continue;
       for(let j=i;j<i+3;j++)vertices.push(pos.getX(idx[j]),pos.getY(idx[j]),pos.getZ(idx[j]))
     }
   });
   if(vertices.length<90)continue;
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
   const z=new T.Mesh(g,mat);z.matrixAutoUpdate=z.matrixWorldAutoUpdate=false;
   z.matrixWorld.copy(root.matrixWorld);layer.add(z)
 }
 return layer
}
const identity=new T.Matrix4();
export function optimize(s,R,shades,forest,scene){
 const {plants,solid}=prepare(s,R,shades,forest);
 const hop=aviary(scene,s,shades);
 const mirrors=hallMirrors(s,scene,R,solid);
 const depth=opaqueDepth(s,scene);
 const frustum=new T.Frustum(),proj=new T.Matrix4();
 // A shadow pass also uploads all instance buffers. Three caches that upload
 // under the next frame id. Advance past it before replacing the visible set
 // so a single teleport cannot briefly draw the previous camera's furniture.
 let afterShadow=false;
 function before(camera,section,moving=false,avatar=null){
    if(afterShadow)R.info.render.frame++;
    afterShadow=R.shadowMap.enabled&&R.shadowMap.needsUpdate;
    depth.visible=!section&&R.domElement.width*R.domElement.height>1700000;
    const shadow=R.shadowMap.needsUpdate;
    frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {o,box,bounds,base} of solid){
       if(!base&&!o.material.transparent)o.renderOrder=camera.isPerspectiveCamera?Math.min(240,Math.floor(bounds.distanceToPoint(camera.position)/4)):0;
       // Layer 1 is not visible to the camera. Keep roots for picking, toggles and sections.
       o.layers.set(shadow||frustum.intersectsBox(box)?0:1)
    }
    // Section views still need the complete set of beds on the selected floor.
    const pixelScale=R.domElement.height*.5*camera.projectionMatrix.elements[5];
    for(const p of plants.values()){
       if(section&&!shadow&&!p.bed)continue;
       const near=[],far=[];
       for(let i=0;i<p.items.length;i++){
          const box=p.bounds[i];
          if((p.water||p.fit)&&!section&&!shadow&&camera.isPerspectiveCamera&&box.distanceToPoint(camera.position)>55)continue;
          if(!shadow&&!section&&!frustum.intersectsBox(box))continue;
          let detailed=true;
          if(moving&&p.distant&&!shadow){
             const pixels=p.scale[i]*pixelScale/(camera.isPerspectiveCamera?Math.max(1,box.distanceToPoint(camera.position)):1);
             detailed=pixels>(p.detail[i]?10:12);
          }
          p.detail[i]=detailed;
          (detailed?near:far).push(i)
       }
       fill(p.near,near,p.items);
       if(p.distant)fill(p.far,far,p.items)
    }
    const hopping=hop?.(camera,frustum,section);
    mirrors?.(camera,frustum,section,avatar);
    return hopping
 }
 before.geometry={solid,plants};
 return before
}
