// Walk on the actual triangles, independently of the pedestrian routing grid.
// Coordinates here match Three.js (Y up). The small spatial cells contain
// references to the meshes, not copied triangles or invisible collider boxes.
import * as T from 'three';
import {MeshBVH,CENTER} from 'three-mesh-bvh';

export function surfaces({solid,plants},killY){
 const cells=new Map(),trees=new WeakMap(),step=8;
 let vegetation=true;
 const cell=v=>Math.floor(v/step),key=(i,j)=>i+4096*j;
 function index(geo,world,box,leaves=false,tree=false){
    const obj={geo,world,box,inv:world.clone().invert(),stamp:0,leaves,tree};
    for(let i=cell(box.min.x);i<=cell(box.max.x);i++)for(let j=cell(box.min.z);j<=cell(box.max.z);j++){
       const id=key(i,j);
       if(!cells.has(id))cells.set(id,[]);
       cells.get(id).push(obj)
    }
 }
 for(const {o,box,solidIndices} of solid){
    if(solidIndices===0)continue;
    let g=o.geometry;
    if(solidIndices!=null){
       const collider=new T.BufferGeometry();
       collider.setAttribute('position',g.attributes.position);
       collider.setIndex(new T.BufferAttribute(g.index.array.subarray(0,solidIndices),1));
       g=collider
    }
    index(g,o.matrixWorld,box)
 }
 for(const p of plants.values()){
    if(p.water)continue;
    // Plant crowns obstruct the camera but don't wall off paths. Keep all
    // furniture transforms even when distant instances are culled by the GPU.
    for(const o of p.near.instances){
       const leaves=!p.bed&&!/Bole|Trunk/.test(o.material.name);
       for(let i=0;i<p.items.length;i++){
          const matrix=p.items[i];
          index(o.geometry,matrix,o.geometry.boundingBox.clone().applyMatrix4(matrix),leaves,!p.bed)
       }
    }
 }
 function bvh(g){
    if(!trees.has(g))trees.set(g,new MeshBVH(g,{strategy:CENTER,indirect:true,maxLeafTris:12}));
    return trees.get(g)
 }
 let counter=0;
 const query=new T.Box3(),nearby=[];
 function find(lo,hi){
    counter++;nearby.length=0;
    query.set(lo,hi);
    for(let i=cell(lo.x);i<=cell(hi.x);i++)for(let j=cell(lo.z);j<=cell(hi.z);j++){
       const a=cells.get(key(i,j));if(!a)continue;
       for(const o of a){
          if(o.stamp===counter||(!vegetation&&o.tree))continue;
          o.stamp=counter;
          if(query.intersectsBox(o.box))nearby.push(o)
       }
    }
    return nearby
 }
 const ray=new T.Ray(),hitWorld=new T.Vector3(),tmp=new T.Vector3();
 const min=new T.Vector3(),max=new T.Vector3(),end=new T.Vector3();
 function distance(p,d,limit,camera=false){
    end.copy(p).addScaledVector(d,limit);
    min.copy(p).min(end);max.copy(p).max(end);
    for(const o of find(min,max)){
       if(o.leaves&&!camera)continue;
       ray.origin.copy(p).applyMatrix4(o.inv);
       ray.direction.copy(d).transformDirection(o.inv);
       const hit=bvh(o.geo).raycastFirst(ray,T.DoubleSide,0,limit*2);
       if(hit)limit=Math.min(limit,hitWorld.copy(hit.point).applyMatrix4(o.world).distanceTo(p))
    }
    return limit
 }
 const line=new T.Line3(),bounds=new T.Box3(),edge=new T.Vector3(),axis=new T.Vector3();
 const delta=new T.Vector3(),normal=new T.Vector3();
 // Slide along real walls. The feet have a short step allowance for treads.
 function slide(p,q,air,body){
    const {radius}=body;
    const ankle=p.y+(air?body.airClearance:body.stepUp-.005),head=p.y+body.height-body.headInset;
    min.set(q.x-radius,ankle,q.z-radius);max.set(q.x+radius,head,q.z+radius);
    for(const obj of find(min,max)){
       if(obj.leaves)continue;
       line.start.set(q.x,ankle,q.z).applyMatrix4(obj.inv);
       line.end.set(q.x,head,q.z).applyMatrix4(obj.inv);
       bounds.setFromPoints([line.start,line.end]).expandByScalar(radius*1.4);
       bvh(obj.geo).shapecast({
          intersectsBounds:box=>bounds.intersectsBox(box),
          intersectsTriangle:t=>{
             t.getNormal(normal).transformDirection(obj.world);
             if(Math.abs(normal.y)>.7)return false;
             if(t.closestPointToSegment(line,edge,axis)>radius*1.4)return false;
             edge.applyMatrix4(obj.world);
             if(edge.y<ankle-.002||edge.y>head+.002)return false;
             const dx=q.x-edge.x,dz=q.z-edge.z;
             const dist=Math.sqrt(dx*dx+dz*dz);
             if(dist>=radius)return false;
             // Descending beside a tread can put the ankle below its top
             // while already inside the radius. If this substep crosses
             // the riser, resolve on the original side, keeping tangential
             // movement. Using only the destination would let us through.
             const from=(p.x-edge.x)*normal.x+(p.z-edge.z)*normal.z;
             const to=dx*normal.x+dz*normal.z;
             if(from!==0&&from*to<=0&&
                (p.x-edge.x)*dx+(p.z-edge.z)*dz<=0){
                normal.y=0;
                normal.normalize().multiplyScalar(Math.sign(from))
             }else{
                if(dist<.000001)return false;
                normal.set(dx/dist,0,dz/dist)
             }
             const entering=-delta.subVectors(q,p).dot(normal);
             if(entering<=0)return false;
             const push=Math.min(entering,radius-dist);
             q.x+=normal.x*push;q.z+=normal.z*push;
             line.start.set(q.x,ankle,q.z).applyMatrix4(obj.inv);
             line.end.set(q.x,head,q.z).applyMatrix4(obj.inv);
             return false
          }
       })
    }
 }
 const down=new T.Vector3(0,-1,0),up=new T.Vector3(0,1,0);
 function ground(p,lift=.315){
    tmp.copy(p);tmp.y+=lift;
    return tmp.y-distance(tmp,down,70)
 }
 function ceiling(p,y,maxDistance){
    tmp.set(p.x,y,p.z);
    return y+distance(tmp,up,maxDistance)
 }
 return {slide,ground,ceiling,distance,killY,setTrees(enabled){vegetation=enabled}}
}
