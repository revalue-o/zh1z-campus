// Walkways share exact landing and junction coordinates with galleries.py.
// A level may have more than one branch at the same building.
import {layout} from './campus-data.js';
const {cores,walkways}=layout;
const byWing=new Map();
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function leg(a,b,p){
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
 return [a[0]+dx*t,a[1]+dy*t,a[2]+(b[2]-a[2])*t]
}
for(const spec of walkways){
 for(const level of spec.levels){
   const i=level-1,door=new Map(),links=[],neighbors=new Map(),ways=new Map();
   for(const [key,index] of Object.entries(spec.doors))door.set(cores[index].k,{core:cores[index],key});
   const first=door.values().next().value.core;
   const z=first.z+first.step*i,nodes={};
   for(const [key,p] of Object.entries(spec.points)){nodes[key]=p.length===3?p:[...p,z];neighbors.set(key,[])}
   for(const row of spec.chains)for(let j=1;j<row.length;j++){
      const a=row[j-1],b=row[j];links.push([a,b,spec.radii?.[a]??spec.radius]);
      neighbors.get(a).push(b);neighbors.get(b).push(a)
   }
   const net={grade:!!spec.grade,door,links,nodes,ways,z,i,name:spec.name};
   for(const [k,{key}] of door){
      // The plaza loop now provides a second route between the teaching wings.
      // Accumulate distance in metres so a finely sampled arc is not penalised.
      const queue=new Set([key]),paths=new Map([[key,{length:0,line:[nodes[key]]}]]);
      while(queue.size){
        let p;
        for(const id of queue)if(p===undefined||paths.get(id).length<paths.get(p).length)p=id;
        queue.delete(p);
        const path=paths.get(p);
        for(const q of neighbors.get(p)){
           const length=path.length+len(nodes[p],nodes[q]);
           if(length>=(paths.get(q)?.length??Infinity))continue;
           paths.set(q,{length,line:[nodes[q],...path.line]});queue.add(q)
        }
      }
      ways.set(k,paths);
      if(!byWing.has(k))byWing.set(k,[]);
      byWing.get(k).push(net)
   }
 }
}
function reach(net,p,k){
 let best=null;
 for(const [a,b,r] of net.links){
    const x=net.nodes[a],y=net.nodes[b],hit=leg(x,y,p),offset=len(hit,p);
    if(offset>r||Math.abs(p[2]-hit[2])>.095)continue;
    const routes=net.ways.get(k);
    for(const id of [a,b]){
       const q=routes.get(id),length=offset+len(net.nodes[id],hit)+q.length;
       if(!best||length<best.length)best={length,line:[p,hit,...q.line]}
    }
 }
 return best
}
// Per-substep collision queries only need the floor height. Resolve the nearest
// staircase once after movement, avoiding route and array allocation at each step.
export function deckHeight(c,x,y,h){
 const list=byWing.get(c?.k);
 if(!list)return null;
 for(const net of list){
   if(!net.grade&&Math.abs(h-net.z)>.075)continue;
   for(const edge of net.links){
      const a=net.nodes[edge[0]],b=net.nodes[edge[1]];
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
      const u=x-a[0]-dx*t,v=y-a[1]-dy*t;
      const z=a[2]+(b[2]-a[2])*t;
      if(u*u+v*v<=edge[2]*edge[2]&&Math.abs(h-z)<.095)return z
   }
 }
 return null
}
export function onGallery(c,p){
 if(!c||!byWing.has(c.k))return null;
 let best=null;
 for(const net of byWing.get(c.k)){
    if(!net.grade&&Math.abs(net.z-p[2])>.075)continue;
    for(const [k,d] of net.door){
       const path=reach(net,p,k);if(!path)continue;
       const score=path.length-(k===c.k ? .5 : 0);
       if(!best||score<best.score)best={core:d.core,net,score}
    }
 }
 return best
}
export function galleryExit(c,p){
 if(!c||!byWing.has(c.k))return null;
 for(const net of byWing.get(c.k)){
    if((!net.grade&&Math.abs(net.z-p[2])>.075)||net.door.get(c.k).core!==c)continue;
    const path=reach(net,p,c.k);
    if(path&&path.length>1.45)return {i:net.i,line:path.line}
 }
 return null
}
export function overpass(c,dest,from,floor){
 if(!c||!dest||c.k===dest.k||!byWing.has(c.k))return null;
 const here=(from[2]-c.z)/c.step;
 // Use the active level whenever there is a deck. Allow a graded link to cross between two different ground levels.

 let best=null;
 for(const net of byWing.get(c.k)){
    const end=net.door.get(dest.k);if(!end)continue;
    if(here<.09&&floor===0&&!net.grade)continue;
    const start=net.door.get(c.k);
    const part=reach(net,from,dest.k);
    // Both library links have the same building IDs. Prefer the current
    // bridge, then the specified staircase and the closest available floor.
    const mismatch=(c!==start.core?1:0)+(dest!==end.core?1:0);
    const score=Math.abs(net.i-here)+Math.abs(net.i-floor)+.03*Math.abs(net.i-here)
         +.16*mismatch-(part?.line.length>1?1.4:0);
    if(best&&best.score<=score)continue;
    best={score,source:start.core,dest:end.core,i:net.i,mid:!!part,
          line:part?.line||net.ways.get(dest.k).get(start.key).line}
 }
 return best
}
export function joinPaths(...groups){
 const list=[];
 for(const g of groups)for(const p of g){
    const prev=list.at(-1);
    if(!prev||len(prev,p)>.001||Math.abs(prev[2]-p[2])>.001)list.push(p)
 }
 return list
}
