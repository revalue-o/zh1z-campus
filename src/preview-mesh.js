// Runtime batching for the static campus. Keep the source GLB and picking roots intact.
import * as T from 'three';
import {lightType} from './night.js';
import {aviary,wireMaterial} from './aviary.js';
import {hallMirrors} from './hall-mirror.js';
import {campusWater} from './water.js';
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
const keepNames=/疯狂水世界|架空停车|^东门|创美/;
function keepIndependent(a,water){
 const d=a.userData,layer=d.layer||'',ln=parseInt(layer,10)||0;
 if(d.aviary_rad!=null||d.hall_mirror!=null)return true;
 if(ln>=1&&ln<=6)return true;
 if(d.osm||d.levels||d.classroom_bays||d.sleep_bays||d.dining||d.dining_sets||d.stairs)return true;
 if(keepNames.test(d.name||a.name||''))return true;
 let hasWater=false;
 a.traverse(o=>{if(water.has(o))hasWater=true});
 return hasWater
}
const isVisEntry=p=>p.isMesh?visualOnly(p.material):!!p.visualOnly;
const meshOf=p=>p.isMesh?p:p.mesh;
function weld(parts,size,images,bakeWorld=false){
 // Keep one render batch. Put the decorative sections last so physics can
 // share a prefix of the same index buffer without rebuilding triangles.
 if(parts.some(isVisEntry)){
   parts=parts.slice().sort((a,b)=>Number(isVisEntry(a))-Number(isVisEntry(b)))
 }
 let count=0,total=0;
 for(const entry of parts){const o=meshOf(entry);count+=o.geometry.attributes.position.count;total+=o.geometry.index.count}
 const geo=new T.BufferGeometry();
 const index=count>65534?new Uint32Array(total):new Uint16Array(total);
 function attr(key,n,Type=Float32Array,normalized=false){
   const a=new Type(count*n);geo.setAttribute(key,new T.BufferAttribute(a,n,normalized));return a
 }
 const pos=attr('position',3),normal=attr('normal',3),tint=attr('whiteTint',3,Uint8Array,true);
 const coat=attr('coating',4);
 const base=size?attr('uv',2):attr('color',3);
 const tmpPos=bakeWorld?new T.Vector3():null;
 const tmpNorm=bakeWorld?new T.Vector3():null;
 const normalMat=bakeWorld?new T.Matrix3():null;
 let off=0,k=0;
 for(const entry of parts){
   const o=meshOf(entry),g=o.geometry,m=o.material,N=g.attributes.position.count;
   const pArr=g.attributes.position.array,nArr=g.attributes.normal.array;
   const mat=bakeWorld&&entry.matrix?entry.matrix:null;
   const flip=mat?mat.determinant()<0:false;
   if(mat){
      normalMat.getNormalMatrix(mat);
      for(let i=0;i<N;i++){
         const p=i*3,q=(off+i)*3;
         tmpPos.set(pArr[p],pArr[p+1],pArr[p+2]).applyMatrix4(mat);
         pos[q]=tmpPos.x;pos[q+1]=tmpPos.y;pos[q+2]=tmpPos.z;
         tmpNorm.set(nArr[p],nArr[p+1],nArr[p+2]).applyMatrix3(normalMat);
         if(tmpNorm.lengthSq()>0)tmpNorm.normalize();
         normal[q]=tmpNorm.x;normal[q+1]=tmpNorm.y;normal[q+2]=tmpNorm.z
      }
   }else{
      pos.set(pArr,off*3);normal.set(nArr,off*3)
   }
   const id=size?images.get(m.map.image):0;
   if(size)base.set(g.attributes.uv.array,off*2);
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
   if(isVisEntry(entry))geo.userData.solidIndices??=k;
   const indices=g.index.array;
   if(flip){
      for(let j=0;j<indices.length;j+=3){
         index[k++]=indices[j]+off;index[k++]=indices[j+2]+off;index[k++]=indices[j+1]+off
      }
   }else{
      for(let j=0;j<indices.length;j++)index[k++]=indices[j]+off
   }
   off+=N
 }
 geo.setIndex(new T.BufferAttribute(index,1));geo.computeBoundingBox();geo.computeBoundingSphere();
 return geo
}
// Sample real average color from a material's texture (in linear space) multiplied by base color.
let sampleCanvas,sampleCtx;
function sampleMaterialColor(m){
 const base=m?.color?m.color.clone():new T.Color(0x4d7a47);
 const img=m?.map?.image;
 if(!img)return base;
 try{
    if(!sampleCanvas){
       sampleCanvas=document.createElement('canvas');
       sampleCanvas.width=sampleCanvas.height=16;
       sampleCtx=sampleCanvas.getContext('2d',{willReadFrequently:true})
    }
    sampleCtx.clearRect(0,0,16,16);
    sampleCtx.drawImage(img,0,0,16,16);
    const data=sampleCtx.getImageData(0,0,16,16).data;
    let r=0,g=0,b=0,w=0;
    for(let i=0;i<data.length;i+=4){
       const a=data[i+3]/255;
       r+=data[i]*a;g+=data[i+1]*a;b+=data[i+2]*a;w+=a
    }
    if(w>0){
       const tex=new T.Color().setRGB(r/(w*255),g/(w*255),b/(w*255),T.SRGBColorSpace);
       return base.multiply(tex)
    }
 }catch{}
 return base
}
// Extract connected component bounding boxes for non-card crown lobes.
function crownLobes(geo){
 const pos=geo.attributes.position,idx=geo.index.array,n=pos.count;
 const canonical=new Map(),links=new Int32Array(n);
 for(let i=0;i<n;i++){
    const key=pos.getX(i)+','+pos.getY(i)+','+pos.getZ(i);
    if(!canonical.has(key))canonical.set(key,i);
    links[i]=canonical.get(key)
 }
 const parent=new Int32Array(n).fill(-1);
 const find=x=>{let r=x;while(parent[r]>=0)r=parent[r];while(x!==r){const p=parent[x];parent[x]=r;x=p}return r};
 const unite=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[a]=b};
 for(let i=0;i<idx.length;i+=3){
    const a=links[idx[i]],b=links[idx[i+1]],c=links[idx[i+2]];
    unite(a,b);unite(b,c)
 }
 const boxes=new Map();
 for(let i=0;i<idx.length;i++){
    const vi=idx[i],root=find(links[vi]);
    let box=boxes.get(root);
    if(!box){box=new T.Box3();boxes.set(root,box)}
    box.expandByPoint(new T.Vector3(pos.getX(vi),pos.getY(vi),pos.getZ(vi)))
 }
 return [...boxes.values()].map(box=>({
    center:box.getCenter(new T.Vector3()),
    size:box.getSize(new T.Vector3())
 })).filter(l=>l.size.x>.05&&l.size.y>.05&&l.size.z>.05)
}
// Multi-lobe low-poly proxy preserving real sampled bark/foliage colors and crown silhouette.
function treeProxyGeometry(parts){
 const trunkBox=new T.Box3(),crownBox=new T.Box3();
 const trunkRgb=[0,0,0];
 let trunkWeight=0;
 const pieces=[];
 for(const part of parts){
    const g=part.geometry,m=part.material;
    if(!g.boundingBox)g.computeBoundingBox();
    const isTrunk=/Trunk|Bole/.test(m.name);
    if(isTrunk){
       trunkBox.union(g.boundingBox);
       const tris=g.index?g.index.count/3:g.attributes.position.count/3;
       const c=sampleMaterialColor(m);
       trunkRgb[0]+=c.r*tris;trunkRgb[1]+=c.g*tris;trunkRgb[2]+=c.b*tris;
       trunkWeight+=tris;
       continue
    }
    const baseGeo=distantLeaves(g);
    if(!baseGeo)continue;
    const col=sampleMaterialColor(m);
    const tint=new T.Color(grayscale(m.name));
    const lobes=crownLobes(baseGeo);
    for(const lobe of lobes){
       const eg=new T.SphereGeometry(1,5,3);
       eg.scale(Math.max(.25,lobe.size.x*.49),Math.max(.25,lobe.size.y*.49),Math.max(.25,lobe.size.z*.49));
       eg.translate(lobe.center.x,lobe.center.y,lobe.center.z);
       crownBox.expandByPoint(new T.Vector3(lobe.center.x-lobe.size.x*.49,lobe.center.y-lobe.size.y*.49,lobe.center.z-lobe.size.z*.49));
       crownBox.expandByPoint(new T.Vector3(lobe.center.x+lobe.size.x*.49,lobe.center.y+lobe.size.y*.49,lobe.center.z+lobe.size.z*.49));
       pieces.push({geo:eg,color:col,tint,foliage:true})
    }
 }
 if(pieces.length===0){
    const fallbackBox=new T.Box3();
    for(const part of parts)if(!/Trunk|Bole/.test(part.material.name))fallbackBox.union(part.geometry.boundingBox);
    if(fallbackBox.isEmpty())fallbackBox.set(new T.Vector3(-2,2,-2),new T.Vector3(2,6,2));
    const c=fallbackBox.getCenter(new T.Vector3()),sz=fallbackBox.getSize(new T.Vector3());
    const eg=new T.SphereGeometry(1,6,4);
    eg.scale(Math.max(.5,sz.x*.47),Math.max(.5,sz.y*.47),Math.max(.5,sz.z*.47));
    eg.translate(c.x,c.y,c.z);
    crownBox.copy(fallbackBox);
    pieces.push({geo:eg,color:new T.Color().setRGB(.22,.36,.16,T.SRGBColorSpace),tint:new T.Color(grayscale('Foliage')),foliage:true})
 }
 const crownCenter=crownBox.getCenter(new T.Vector3());
 const crownMinY=crownBox.min.y,crownH=Math.max(.5,crownBox.max.y-crownMinY);
 const trunkColor=trunkWeight?new T.Color(trunkRgb[0]/trunkWeight,trunkRgb[1]/trunkWeight,trunkRgb[2]/trunkWeight):new T.Color().setRGB(.28,.21,.15,T.SRGBColorSpace);
 if(trunkBox.isEmpty())trunkBox.set(new T.Vector3(-.25,0,-.25),new T.Vector3(.25,crownCenter.y,.25));
 const trunkSize=trunkBox.getSize(new T.Vector3()),trunkCenter=trunkBox.getCenter(new T.Vector3());
 const trunkH=Math.max(.6,crownCenter.y-trunkBox.min.y);
 const trunkR=Math.min(.45,Math.max(.18,Math.min(trunkSize.x,trunkSize.z)*.12));
 const trunkGeo=new T.CylinderGeometry(trunkR*.55,trunkR,trunkH,5,1,false);
 trunkGeo.translate(trunkCenter.x,trunkBox.min.y+trunkH*.5,trunkCenter.z);
 pieces.unshift({geo:trunkGeo,color:trunkColor,tint:new T.Color(grayscale('Trunk')),foliage:false});
 let count=0,total=0;
 for(const p of pieces){count+=p.geo.attributes.position.count;total+=p.geo.index.count}
 const geo=new T.BufferGeometry();
 const pos=new Float32Array(count*3),norm=new Float32Array(count*3),col=new Float32Array(count*3);
 const tint=new Uint8Array(count*3),coat=new Float32Array(count*4);
 const idx=count>65534?new Uint32Array(total):new Uint16Array(total);
 let off=0,k=0;
 for(const {geo:g,color:c,tint:t,foliage} of pieces){
    const N=g.attributes.position.count,pArr=g.attributes.position.array;
    pos.set(pArr,off*3);
    norm.set(g.attributes.normal.array,off*3);
    for(let i=0;i<N;i++){
       const p=(off+i)*3,u=(off+i)*4;
       const ao=foliage?(.78+.28*T.MathUtils.clamp((pArr[i*3+1]-crownMinY)/crownH,0,1)):1;
       col[p]=Math.min(1,c.r*ao);col[p+1]=Math.min(1,c.g*ao);col[p+2]=Math.min(1,c.b*ao);
       tint[p]=Math.round(t.r*255);tint[p+1]=Math.round(t.g*255);tint[p+2]=Math.round(t.b*255);
       coat[u]=0;coat[u+1]=.88;coat[u+2]=0;coat[u+3]=0
    }
    const indices=g.index.array;
    for(let j=0;j<indices.length;j++)idx[k++]=indices[j]+off;
    off+=N;g.dispose()
 }
 geo.setAttribute('position',new T.BufferAttribute(pos,3));
 geo.setAttribute('normal',new T.BufferAttribute(norm,3));
 geo.setAttribute('color',new T.BufferAttribute(col,3));
 geo.setAttribute('whiteTint',new T.BufferAttribute(tint,3,true));
 geo.setAttribute('coating',new T.BufferAttribute(coat,4));
 geo.setIndex(new T.BufferAttribute(idx,1));
 geo.computeBoundingBox();geo.computeBoundingSphere();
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
 if(out.length===0)return null;
 if(out.length===idx.length)return geo;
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
function prepare(s,renderer,shades,forest,water){
 const groups=[],wingGroups=new Map(),spatialGroups=new Map(),movedParents=new Set();
 const sets=new Map(),singles=[],plants=new Map();
 const whiteColor=new T.Color(0xffffff),tmpBox=new T.Box3(),tmpCenter=new T.Vector3();
 s.updateMatrixWorld(true);
 s.traverse(water.register);
 const maxLayers=renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS);
 for(const a of [...s.children]){
    const fit=a.userData.fitout!=null,stock=a.userData.water_unit!=null,meal=a.userData.meal_unit!=null,bed=fit||stock||meal||a.userData.dorm_unit!=null;
    if(bed||Number.isInteger(a.userData.species)){
       const id=fit?'fit-'+a.userData.wing+'-'+a.userData.fitout:stock?'water-'+a.userData.water_unit:meal?'meal-'+a.userData.meal_unit:bed?'bed-'+a.userData.dorm_unit:a.userData.species;
       if(!plants.has(id)){
          const parts=[];a.traverse(o=>{if(o.isMesh)parts.push(o)});
          plants.set(id,{id,parts,items:[],bed,meal,water:stock,fit,wing:a.userData.wing})
       }
       plants.get(id).items.push(a.matrixWorld.clone());s.remove(a);continue
    }
    const chunks=new Map();
    if(a.isMesh){singles.push(a);continue}
    const independent=keepIndependent(a,water);
    for(const o of [...a.children]){
       const m=o.material,g=o.geometry,img=m?.map?.image;
       if(water.has(o)||!o.isMesh||!g?.index||!g?.attributes?.uv||g.attributes.position.isInterleavedBufferAttribute||
          m.transparent||m.emissive?.getHex()||m.side!==T.DoubleSide||
          img&&(img.width!==img.height||!m.color.equals(whiteColor)||m.map.flipY)||
          !o.matrix.equals(identity)){
         o.traverse(v=>{if(v.isMesh)singles.push(v)});continue
       }
       const size=img?.width||0;
       if(size){
         if(!sets.has(size))sets.set(size,new Map());
         const list=sets.get(size);
         if(!list.has(img))list.set(img,list.size)
       }
       if(independent){
         if(!chunks.has(size))chunks.set(size,[]);
         chunks.get(size).push(o)
       }else if(a.userData.wing){
         const wing=a.userData.wing;
         if(!wingGroups.has(wing))wingGroups.set(wing,{wing,layer:a.userData.layer||'',bySize:new Map()});
         const wg=wingGroups.get(wing);
         if(!wg.bySize.has(size))wg.bySize.set(size,[]);
         wg.bySize.get(size).push({mesh:o,matrix:o.matrixWorld.clone(),visualOnly:visualOnly(a)||visualOnly(m),parent:a});
         movedParents.add(a)
       }else{
         if(!g.boundingBox)g.computeBoundingBox();
         tmpBox.copy(g.boundingBox).applyMatrix4(o.matrixWorld).getCenter(tmpCenter);
         const isGround07=(a.userData.layer||'').startsWith('07')&&!keepNames.test(a.userData.name||a.name||'');
         const gx=Math.floor(tmpCenter.x/120),gz=Math.floor(tmpCenter.z/120);
         const key=(isGround07?'07':'chunk')+':'+gx+':'+gz+':'+size;
         if(!spatialGroups.has(key))spatialGroups.set(key,{isGround07,gx,gz,size,entries:[]});
         spatialGroups.get(key).entries.push({mesh:o,matrix:o.matrixWorld.clone(),visualOnly:visualOnly(a)||visualOnly(m),parent:a});
         movedParents.add(a)
       }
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
 for(const {wing,layer,bySize} of wingGroups.values()){
   const holder=new T.Group();
   holder.name=wing;holder.userData={wing,name:wing,layer};
   for(const [size,entries] of bySize){
      const mat=lit(maps.get(size)),white=lit(null,true);
      const batch=new T.Mesh(weld(entries,size,sets.get(size),true),mat);
      batch.name=wing+' · 合并'+(size?' · 贴面 '+size:' · 构件');
      batch.castShadow=batch.receiveShadow=true;
      for(const e of entries)e.parent.remove(e.mesh);
      holder.add(batch);shades.push([batch,mat,white])
   }
   s.add(holder)
 }
 for(const {isGround07,gx,gz,size,entries} of spatialGroups.values()){
   const mat=lit(maps.get(size)),white=lit(null,true);
   const batch=new T.Mesh(weld(entries,size,sets.get(size),true),mat);
   batch.name=(isGround07?'地面分块 ':'场景碎件分块 ')+gx+','+gz+(size?' · 贴面 '+size:'');
   batch.userData={layer:isGround07?'07 · 校园与道路':''};
   batch.castShadow=batch.receiveShadow=true;
   for(const e of entries)e.parent.remove(e.mesh);
   s.add(batch);shades.push([batch,mat,white])
 }
 for(const p of movedParents){
   if(p.children.length===0&&p.userData.aviary_rad==null&&p.userData.hall_mirror==null)s.remove(p)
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
    water.finish(o,m);
    shades.push([o,m,w])
 };
 for(const o of singles)finish(o);
 water.refreshMarks();
 for(const plant of plants.values()){
   const box=new T.Box3();
   plant.near={instances:[],active:[]};
   plant.far={instances:[],active:[]};
   plant.proxy={instances:[],active:[]};
   plant.distant=plant.id<5;
   if(plant.bed){
      // Repeat each furniture module in one draw per wing so floor sections can isolate it.
      const geo=weld(plant.parts,0,null);
      box.union(geo.boundingBox);
      const m=lit(null),o=new T.InstancedMesh(geo,m,plant.items.length);
      o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.frustumCulled=false;
      o.userData={name:plant.wing,layer:plant.fit?'16 · 教室和办公室':plant.water?'15 · 疯狂水世界':plant.meal?'14 · 饭堂长桌':'13 · 寝室床柜'};
      o.castShadow=o.receiveShadow=true;o.renderOrder=1;
      s.add(o);plant.near.instances.push(o);shades.push([o,m,lit(null,true)])
   }else{
      for(const part of plant.parts){
         part.geometry.computeBoundingBox();box.union(part.geometry.boundingBox);
         const o=new T.InstancedMesh(part.geometry,part.material,plant.items.length);
         o.renderOrder=260;o.instanceMatrix.setUsage(T.DynamicDrawUsage);
         o.frustumCulled=false;o.userData.layer='08 · 植被';
         finish(o);forest.push(o);s.add(o);plant.near.instances.push(o);
         if(plant.distant){
            const slimGeo=distantLeaves(part.geometry);
            if(slimGeo){
               const slim=new T.InstancedMesh(slimGeo,o.material,plant.items.length);
               slim.instanceMatrix.setUsage(T.DynamicDrawUsage);slim.frustumCulled=false;
               slim.count=0;slim.renderOrder=261;slim.receiveShadow=true;slim.castShadow=false;
               slim.userData.layer=o.userData.layer;
               forest.push(slim);s.add(slim);plant.far.instances.push(slim);
               shades.push([slim,o.material,shades.at(-1)[2]])
            }
         }
      }
      if(plant.distant){
         const pMat=lit(null),proxyMesh=new T.InstancedMesh(treeProxyGeometry(plant.parts),pMat,plant.items.length);
         proxyMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);proxyMesh.frustumCulled=false;
         proxyMesh.count=0;proxyMesh.renderOrder=262;proxyMesh.receiveShadow=true;proxyMesh.castShadow=false;
         proxyMesh.userData.layer='08 · 植被';
         forest.push(proxyMesh);s.add(proxyMesh);plant.proxy.instances.push(proxyMesh);
         shades.push([proxyMesh,pMat,lit(null,true)])
      }
   }
   plant.bounds=plant.items.map(m=>box.clone().applyMatrix4(m));
   plant.scale=plant.items.map(m=>m.getMaxScaleOnAxis());
   plant.lod=new Uint8Array(plant.items.length);
   plant.drawNear=[];plant.drawFar=[];plant.drawProxy=[];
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
 const coarse=matchMedia('(pointer:coarse)').matches;
 const water=campusWater(R,scene,coarse);
 const {plants,solid}=prepare(s,R,shades,forest,water);
 const hop=aviary(scene,s,shades);
 const mirrors=hallMirrors(s,scene,R,solid);
 const depth=opaqueDepth(s,scene);
 const frustum=new T.Frustum(),proj=new T.Matrix4();
 const reflectedFrustum=new T.Frustum(),reflectionProj=new T.Matrix4();
 function reflectInstances(camera,range,render){
    reflectedFrustum.setFromProjectionMatrix(reflectionProj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const changed=[];
    try{
       for(const p of plants.values()){
          if(p.bed||!p.near.instances[0]?.visible)continue;
          const indices=[];
          for(let i=0;i<p.items.length;i++){
             const box=p.bounds[i];
             if(range.intersectsBox(box)&&reflectedFrustum.intersectsBox(box))indices.push(i)
          }
          changed.push(p);
          fill(p.near,p.distant?[]:indices,p.items);
          if(p.distant){fill(p.far,indices,p.items);fill(p.proxy,[],p.items)}
       }
       render();
    }finally{
       for(const p of changed){
          fill(p.near,p.drawNear,p.items);
          if(p.distant){fill(p.far,p.drawFar,p.items);fill(p.proxy,p.drawProxy,p.items)}
       }
    }
 }
 // A shadow pass also uploads all instance buffers. Three caches that upload
 // under the next frame id. Advance past it before replacing the visible set
 // so a single teleport cannot briefly draw the previous camera's furniture.
 let afterShadow=false;
 function before(camera,section,moving,avatar,waterState){
    if(afterShadow)R.info.render.frame++;
    afterShadow=R.shadowMap.enabled&&R.shadowMap.needsUpdate;
    depth.visible=!section&&!waterState?.lowQuality&&R.domElement.width*R.domElement.height>1700000;
    const shadow=R.shadowMap.needsUpdate;
    frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {o,box,bounds,base} of solid){
       if(!base&&!o.material.transparent)o.renderOrder=camera.isPerspectiveCamera?Math.min(240,Math.floor(bounds.distanceToPoint(camera.position)/4)):0;
       // Layer 1 is not visible to the camera. Keep roots for picking, toggles and sections.
       o.layers.set(shadow||frustum.intersectsBox(box)?0:1)
    }
    // Section views still need the complete set of beds on the selected floor.
    const pixelScale=R.domElement.height*.5*camera.projectionMatrix.elements[5];
    const tight=moving||!!waterState?.lowQuality;
    for(const p of plants.values()){
       if(section&&!shadow&&!p.bed)continue;
       const near=[],far=[],proxy=[];
       const furnLimit=waterState?.lowQuality?42:(p.water||p.fit?55:62);
       for(let i=0;i<p.items.length;i++){
          const box=p.bounds[i];
          const dist=camera.isPerspectiveCamera?box.distanceToPoint(camera.position):0;
          if(p.bed&&!section&&!shadow&&camera.isPerspectiveCamera&&dist>furnLimit)continue;
          if(!shadow&&!section&&!frustum.intersectsBox(box))continue;
          let tier=0;
          if(p.distant&&!shadow){
             const prev=p.lod[i];
             const pixels=p.scale[i]*pixelScale/(camera.isPerspectiveCamera?Math.max(1,dist):1);
             if(camera.isPerspectiveCamera&&(dist>(tight?(prev===2?165:185):(prev===2?245:265))||pixels<(tight?(prev===2?3.8:3.0):(prev===2?2.5:2.0)))){
                tier=2
             }else if(!camera.isPerspectiveCamera?pixels>(prev===0?9:11):(dist<(tight?(prev===0?48:40):(prev===0?72:62))&&pixels>(tight?(prev===0?12:15):(prev===0?9.5:11.5)))){
                tier=0
             }else tier=1
          }
          p.lod[i]=tier;
          if(tier===0)near.push(i);
          else if(tier===1)far.push(i);
          else proxy.push(i)
       }
       p.drawNear=near;p.drawFar=far;p.drawProxy=proxy;
       fill(p.near,near,p.items);
       if(p.distant){fill(p.far,far,p.items);fill(p.proxy,proxy,p.items)}
    }
    const hopping=hop?.(camera,frustum,section);
    mirrors?.(camera,frustum,section,avatar);
    water.before(camera,frustum,waterState,solid,reflectInstances);
    return hopping
 }
 before.geometry={solid,plants};
 before.water=water;
 return before
}
