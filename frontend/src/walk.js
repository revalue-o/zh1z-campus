// Coordinates in metres, Z up. Graph edges follow the two stair centre lines.
import {layout} from './campus-data.js';
import {galleryExit,joinPaths} from './links.js';
import {rooms} from './campus-data.js';
export const {gym_runs,cores,washes,aisles,lanes,entrances}=layout;
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function pt(c,u,v,z=c.z){
 // Reflected wings keep their existing local furniture and stair coordinates.
 if(c.reverseU)u=-u;
 const a=c.a,C=Math.cos(a),S=Math.sin(a);
 return [c.x+C*u-S*v,c.y+S*u+C*v,z]
}
export function local(c,x,y){
 const C=Math.cos(c.a),S=Math.sin(c.a),dx=x-c.x,dy=y-c.y;
 return [(c.reverseU?-1:1)*(dx*C+dy*S),dy*C-dx*S]
}
// Enter along the landing, climb the inner flight against the back
// wall, turn at half height, then return on the gallery side.
export function stairLine(c){
 const {lip:L,run:d,turn}=c;
 if(c.rounded){
    const arc=Array.from({length:11},(_,i)=>[Math.cos(i*Math.PI/10),-L-d-.09-Math.sin(i*Math.PI/10),.5]);
    return [[1,1.34,0],[1,-L,0],...arc,[-1,-L,1],[-1,1.34,1]]
 }
 if(!c.transverse)return [[-1,1.34,0],[-1,-L,0],[-1,-L-d,.5],[-1,-turn,.5],[1,-turn,.5],[1,-L-d,.5],[1,-L,1],[1,1.34,1]];
 const {front,rear,end,landing}=c.transverse;
 return [[landing,1.34,0],[landing,rear,0],[-end,rear,0],[end,rear,.5],
    [-landing,rear,.5],[-landing,front,.5],[end,front,.5],[-end,front,1],
    [landing,front,1],[landing,1.34,1]]
}
export const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],(a[2]||0)-(b[2]||0));
export function nearest(p,a,b){
 const d=b.map((v,i)=>v-a[i]);
 return lerp(a,b,clamp(d.reduce((t,v,i)=>t+v*(p[i]-a[i]),0)/Math.max(.00001,d.reduce((t,v)=>t+v*v,0)),0,1))
}
const pc=(r)=>({x:r.entry[0],y:r.entry[1],a:r.a,reverseU:r.reverseU});
// Each wing has one or more gallery axes. Join them at the measured model corners.
export function linksToRoom(c,r){
 if(c.dorm){
    const j=rooms.filter(b=>b.block===c.k&&b.floor===r.floor).indexOf(r);
    if(c.deckBeds&&r.floor===3)return c.deckBeds[j]
    return (c.directBeds&&[1,3].includes(r.floor)?c.directBeds:c.beds)[j]
 }
 const lane=pt(pc(r),0,1.34),corners=[...(c.approach||[])];
 if(c.k===69&&Math.abs(c.a-r.a)>.05){
   const hinge=cores.find(t=>t.k===69&&t.wash.length>2).wash[0];
   corners.push(hinge)
 }
 if(c.k===29){
   const cs=cores.filter(t=>t.k===29),from=cs.indexOf(c)*2,to=Math.round((r.a-cs[0].a)*2/Math.PI);
   if(from!==to){
     corners.push(c.wash[0]);
     if(Math.abs(to-from)===2)corners.push(cs[1-from/2].wash[0])
   }
 }
 return [...corners,lane,r.entry,...r.inside]
}
// 厚德楼②五楼露台，使用北区建筑的局部坐标。
const north={x:-94,y:182,a:Math.atan2(.392,.92)};
const terracePoint=(u,v)=>pt(north,u,v,17.911);
export const terraceLook=pt(north,43.85,56.83,19.45);
function onTerrace(x,y){
 const [u,v]=local(north,x,y);
 return u>34.49&&v>47.5&&Math.hypot(Math.max(0,u-47.7),Math.max(0,v-59.92))<5.23
}
export const bathStops={shower:'淋浴间',toilet:'卫生间'};
export function bathLook(c,key,z){
 return pt(washes[c.wc],key==='shower'?4.32:-4.32,-4.58,z+1.35)
}
export function graph(c){
 const links=[],targets={},nodes=[],bays=[];
 function follow(p,q){
    links.push([p,q]);nodes.push(q);return q
 }
 for(let i=0;i<c.n;i++){
    const shaft=i<c.start?cores[c.lower]:c;
    const z=c.z+i*c.step,h=c.step;
    const root=c.broad?[...c.roots[i],z]:pt(shaft,0,1.34,z);
    nodes.push(root);targets[i]=root;
    if(i){
      let arrival=targets[i+'top'];
      if(i===c.start){
        arrival=follow(arrival,pt(cores[c.lower],0,1.34,z));
        for(const [x,y] of c.transfer)arrival=follow(arrival,[x,y,z])
      }
      follow(arrival,root)
    }
    if(i+1<c.n){
      let p=root;
      if(c.broad){for(const q of c.flights[i])p=follow(p,q)}else for(const [x,y,H] of stairLine(shaft)){
        p=follow(p,pt(shaft,x,y,z+H*h))
      }
      targets[(i+1)+'top']=p
    }
    let p=root;
    if(c.facility){
       if(c.entry&&!i)targets['0gate']=[...c.entry,z];
       if(floorGrid(c,i))for(const [k,[p]] of Object.entries(c.destinations?.[i]||c.spots))targets[i+k]=[...p,c.theater?theaterHeight(c,i,...p):z]
    }else{
       for(const [x,y] of shaft.wash)p=follow(p,[x,y,z]);
       targets[i+'wash']=p;
       const w=washes[c.wc];
       if(w?.courtWash)for(const key of Object.keys(bathStops)){
          const u=key==='shower'?4.32:-4.32;
          const corner=follow(p,pt(w,u,-.76,z));
          targets[i+key]=follow(corner,pt(w,u,-1.89,z))
       }
    }
    if(c.k===29&&i===4){
      const rear=cores.find(t=>t.k===29&&t.desc==='体育馆侧');
      let corner=root;
      if(c!==rear){
        corner=follow(corner,[...c.wash[0],z]);
        corner=follow(corner,[...rear.wash[0],z])
      }
      const lane=follow(corner,terracePoint(42.8,49.64));
      targets['4terrace']=follow(lane,terracePoint(42.8,50.85))
    }
    bays[i]=rooms.filter(r=>r.block===c.k&&r.floor===i+1);
    for(const [j,bay] of bays[i].entries()){
      if(c.k===219){targets[i+'bay'+j]=bay.centre;continue}
      let node=root;
      const line=linksToRoom(shaft,bay);
      for(const [jPoint,[x,y]] of line.entries()){
         node=follow(node,[x,y,z]);
         // Both dorm wings share a graph. Stop on the gallery outside the
         // first door of each wing, without entering anyone's room.
         if(c.k===32&&jPoint===line.length-4){
            targets[i+(bay.centre[1]<105?'southWing':'northWing')]??=node
         }
      }
      targets[i+'bay'+j]=node;
      if(dist(node,[...(shaft.sleep||shaft.room).at(-1).slice(0,2),z])<.1)targets[i+'room']=node
    }
 }
 return {links,nodes,targets,bays,core:c}
}
// Project the current position onto the route, even when resuming midway up a flight.
// Each raster comes from the same walls, stair opening, posts and furniture used
// in the Blender export. Resolve the local path from any position in a free aisle.
const layers=new WeakMap();
function floorGrid(c,i){
 if(!c.zones||i<0||i>=c.n)return null;
 const layer=c.facility==='roof'&&c.zones.length===1&&i!==c.n-1
    ? (i===0?c.lobby:null)
    : c.zones[c.zones.length>1?i:0];
 if(!layer)return null;
 if(layers.has(layer))return layers.get(layer);
 const {x,y,s,w,h,runs}=layer,mask=layer.mask||new Uint8Array(w*h);
 let end=0;
 for(let j=0;j<runs.length;j++){
   const n=end+runs[j];if(j%2)mask.fill(1,end,n);end=n
 }
 const key=(X,Y)=>{
   const a=Math.round((X-x)/s),b=Math.round((Y-y)/s);
   return a>=0&&a<w&&b>=0&&b<h?a+w*b:-1
 };
 const world=(i,z)=>[x+i%w*s,y+Math.floor(i/w)*s,z];
 function path(A,B){
    const a=key(...A),b=key(...B);
    if(!mask[a]||!mask[b])return [];
    const clear=(p,q)=>{
       // Visit both cells at each grid boundary. Coarse samples can miss a
       // table corner on a diagonal, causing the reverse walk to get stuck.
       let u=(p[0]-x)/s+.5,v=(p[1]-y)/s+.5;
       let i=Math.floor(u),j=Math.floor(v);
       const dx=(q[0]-p[0])/s,dy=(q[1]-p[1])/s;
       const X=Math.floor(u+dx),Y=Math.floor(v+dy);
       const sx=Math.sign(dx),sy=Math.sign(dy);
       const tx=dx?Math.abs(1/dx):Infinity,ty=dy?Math.abs(1/dy):Infinity;
       let a=dx?(i+(dx>0?1:0)-u)/dx:Infinity;
       let b=dy?(j+(dy>0?1:0)-v)/dy:Infinity;
       while(i!==X||j!==Y){
          if(j===Y||(i!==X&&a<b)){i+=sx;a+=tx}else{j+=sy;b+=ty}
          if(!mask[j*w+i])return false
       }
       return true
    };
    if(clear(A,B))return [A,B];
    const prev=new Int32Array(mask.length),queue=new Int32Array(mask.length);
    prev.fill(-1);queue[0]=a;prev[a]=a;
    const steps=[-1,1,w,-w,1+w,w-1,1-w,-1-w];
    for(let i=0,n=1;i<n&&prev[b]<0;i++){
       const j=queue[i];
       for(const d of steps){
         const k=j+d;
         if(!mask[k]||prev[k]>=0)continue;
         if(Math.abs(d)>1&&Math.abs(d)!==w&&(!mask[j+Math.sign(d)*w]||!mask[k-Math.sign(d)*w]))continue;
         prev[k]=j;queue[n++]=k
       }
    }
    if(prev[b]<0)return [];
    const reverse=[B];
    for(let i=prev[b];i!==a;i=prev[i])reverse.push(world(i,A[2]));
    reverse.push(A);
    const result=[A];
    for(let i=reverse.length-1;i;){
       let j=0;while(j<i-1&&!clear(reverse[i],reverse[j]))j++;
       result.push(reverse[j]);i=j
    }
    return result
 }
 const grid={path,inside:(X,Y)=>!!mask[key(X,Y)]};
 layers.set(layer,grid);return grid
}
// Both the upper promenade and rooms beneath it occupy the same XY footprint.
const gymXY=(c,x,y)=>{const [u,v]=local(c,x,y);return [1-u,112-v]};
const gymPt=(c,x,y,z)=>pt(c,1-x,112-y,z);
function stageHeight(c,x,y){
 const [u,v]=gymXY(c,x,y);
 return c.z+(u<-3.75||Math.abs(v-130.7)<1.16||Math.abs(v-148.1)<1.16?1.095*clamp((-1.83-u)/1.926,0,1):0)
}
function gymHeight(c,x,y,prev){
 const [u,v]=gymXY(c,x,y),near=h=>Math.abs(h-prev)<.245;
 if(u>=27.87&&u<=42.53&&c.aisleY.some(q=>Math.abs(q-v)<.712)){
    const z=c.z+c.step*clamp((u-28)/14.4,0,1);
    if(near(z))return z
 }
 if(near(c.z+c.step)&&floorGrid(c,1).inside(x,y))return c.z+c.step;
 if(!floorGrid(c,0).inside(x,y))return null;
 const h=stageHeight(c,x,y);return near(h)?h:null
}
function gymPlan(c,from,goal){
 const [u,v]=gymXY(c,...from);
 const end=goal[2]>c.z+c.step/2?1:0;
 const start=from[2]>c.z+c.step/2?1:0;
 const flat=(i,p,q)=>{
    const a=floorGrid(c,i).path([...p.slice(0,2),c.z+i*c.step],[...q.slice(0,2),c.z+i*c.step]);
    if(i||!a.length)return a;
    // Follow the two low sets of stage steps when manually starting on stage.
    const line=[p];
    for(let j=1;j<a.length;j++){
       const n=Math.ceil(dist(a[j-1],a[j])/.065);
       for(let k=1;k<=n;k++){
          const t=lerp(a[j-1],a[j],k/n);
          t[2]=stageHeight(c,...t);
          if(k===n||Math.abs(t[2]-line.at(-1)[2])>.003)line.push(t)
       }
    }
    return line
 };
 const mid=u>=28&&u<=42.4&&Math.abs(from[2]-c.z-(u-28)*c.step/14.4)<.12;
 if(!mid&&start===end)return flat(end,from,goal);
 const Y=mid?c.aisleY.reduce((a,b)=>Math.abs(a-v)<Math.abs(b-v)?a:b):132.35;
 const feet=gymPt(c,28,Y,c.z),head=gymPt(c,42.4,Y,c.z+c.step);
 const enter=end?feet:head,exit=end?head:feet;
 const lead=mid?[from]:flat(start,from,enter),tail=flat(end,exit,goal);
 return !lead.length||!tail.length?[]:joinPaths(lead,tail)
}
// The stage and the two banks of seats change elevation within one storey.
// Keep wayfinding and the walk surface on the same step profile.
function theaterHeight(c,i,x,y){
 const h=c.z+c.step*i;
 if(i>1||x<11.65)return h;
 const a=c.theater,[start,depth,rise,count]=a.tiers[i];
 if(i===0&&y<a.stageEdge+a.stageRun)
    return h+a.stageRise*clamp((a.stageEdge+a.stageRun-y)/a.stageRun,0,1);
 return h+rise*clamp((y-start)/depth+.5,0,count)
}
function theaterPath(c,i,points){
 if(!c.theater||i>1||points.length<2)return points;
 const {tiers,stageEdge,stageRun}=c.theater;
 const [first,depth,,count]=tiers[i];
 const edges=[first-depth/2,first+depth*(count-.5)];
 if(i===0)edges.unshift(stageEdge,stageEdge+stageRun);
 const path=[points[0]];
 for(let j=1;j<points.length;j++){
    const a=points[j-1],b=points[j],dy=b[1]-a[1];
    // Insert the breaks of the two linear gradients in travel order.
    const ts=dy?edges.map(y=>(y-a[1])/dy).filter(t=>t>0&&t<1).sort((a,b)=>a-b):[];
    for(const t of [...ts,1]){
       const [x,y]=lerp(a,b,t);
       path.push([x,y,theaterHeight(c,i,x,y)])
    }
 }
 return path
}
export function plan(g,from,target){
 const c=g.core,goal=g.targets[target];
 if(!goal)return [];
 const wash=washes[c.wc];
 if(wash?.courtWash){
    // Resolve the aisle before projecting onto the graph. This keeps paths out
    // of the sink islands and prevents snapping to rooms on the floor below.
    const [u,v]=local(wash,...from),x=Math.abs(u),side=Math.sign(u)||1;
    const i=clamp(Math.round((from[2]-c.z)/c.step),0,c.n-1),z=c.z+i*c.step;
    if(Math.abs(z-from[2])<.25&&v<-.12&&v> -8.65&&x<(v< -5.41?3.5:6.1)){
       const start=[from],via=(a,b)=>start.push(pt(wash,a,b,z));
       if(v< -1.23){
          const aisle=(x>2.56&&v> -5.39?4.32:1.18)*side;
          const cross=v< -5.4?Math.min(v,-5.92):v;
          if(cross!==v)via(u,cross);
          via(aisle,cross);
          if(Math.abs(aisle)>4&&target===i+(side>0?'shower':'toilet'))return joinPaths(start,[goal]);
          via(aisle,-.76)
       }
       return joinPaths(start,stairPath(g,g.targets[i+'wash'],target))
    }
 }
   // 从树池背后返回时沿最近的一侧绕过环椅，再接回走廊。
   if(c.k===29&&Math.abs(from[2]-17.911)<.12&&onTerrace(...from)){
      const [u,v]=local(north,...from);
      if(v<51&&u<=43)return stairPath(g,from,target);
      const start=[from],entry=g.targets['4terrace'];
      if(v>54.5){
         const side=u<43.85?40.5:47.2;
         if(v>58.8)start.push(terracePoint(side,v));
         start.push(terracePoint(side,53.5))
      }
      // 空旷区域离四楼教室的导航线可能更近，固定从五楼入口接回楼内路线。
      return joinPaths(start,stairPath(g,entry,target))
   }
 if(c.facility==='gym')return gymPlan(c,from,goal);
 if(c.facility==='library'||c.facility==='observatory'){
    const cross=galleryExit(c,from);
    if(cross&&!floorGrid(c,cross.i).inside(...from)){
       const tail=plan(g,cross.line.at(-1),target);
       return tail.length?joinPaths(cross.line,tail):[]
    }
 }
 if(!c.facility){
    const bridge=galleryExit(c,from);
    if(!bridge)return stairPath(g,from,target);
    const tail=stairPath(g,bridge.line.at(-1),target);
    return tail.length?joinPaths(bridge.line,tail):[]
 }
 const i=Math.round((from[2]-c.z)/c.step),j=Math.round((goal[2]-c.z)/c.step);
 const src=floorGrid(c,i),dst=floorGrid(c,j);
 const atFloor=(grid,i,p)=>grid&&grid.inside(...p)&&
    (c.theater?Math.abs(p[2]-theaterHeight(c,i,...p))<.31:Math.abs(p[2]-g.targets[i][2])<.075);
 const onFloor=atFloor(src,i,from),toFloor=atFloor(dst,j,goal);
 if(onFloor&&toFloor&&i===j)return theaterPath(c,i,src.path(from,goal));
 const start=onFloor?theaterPath(c,i,src.path(from,g.targets[i])):[from];
 const end=toFloor?theaterPath(c,j,dst.path(g.targets[j],goal)):[goal];
 if(!start.length||!end.length)return [];
 const middle=stairPath(g,start.at(-1),toFloor?String(j):target);
 if(!middle.length)return [];
 return [...start,...middle.slice(1),...end.slice(1)].filter((p,i,a)=>!i||dist(p,a[i-1])>.001)
}
function broadHeight(c,x,y,prev){
 const z=c.z,m=z+c.step,t=m+c.step,mid=(m+t)/2;
 let h=null;
 if(x>=-51.75&&x<=-47.02&&y>=44.23&&y<=51.7)h=z+c.step*clamp((y-44.35)/7.2,0,1);
 if(x>=-56.36&&x<=-51.59){
    const f=clamp((-x-52.3)/3.96,0,1);
    if(y>=53.93&&y<=55.99)h=m+f*c.step/2;
    if(y>=57.15&&y<=59.22)h=t-f*c.step/2
 }
 if(x>=-58.54&&x<=-56.26&&y>=53.9&&y<=59.21)h=mid;
 if(h!==null&&Math.abs(h-prev)<.25)return h;
 return null
}
// Floor-local grids are shared between identical bays. The same clearance
// mask is used by the keyboard controller and the return route to the door.
const roomLayers=new Map();
function roomGrid(r){
 const id=[r.kind,r.width,r.depth].join('/');
 if(roomLayers.has(id))return roomLayers.get(id);
 const s=.06,x=-1.02,y=-Math.ceil(r.depth/s)*s,w=Math.ceil(r.width/s)+2,h=2-Math.round(y/s);
 const mask=new Uint8Array(w*h);
 for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){
    const u=x+s*i,v=y+s*j;
    const door=Math.abs(u)<.27&&v>-1.71;
    if(!door&&(v>=-.47||v<=-r.depth+.4||u<=-.55||u>=r.width-1.42||(u<=-.24&&v>=-1.55)))continue;
    if(!r.blocks.some(([l,b,t,d])=>u>l-.22&&u<t+.22&&v>b-.22&&v<d+.22))mask[j*w+i]=1
 }
 const grid=floorGrid({n:1,zones:[{x,y,s,w,h,mask,runs:[]}]},0);
 roomLayers.set(id,grid);return grid
}
function throughRoom(r,from,to){
 const c=pc(r),at=p=>[...local(c,...p),r.entry[2]];
 return roomGrid(r).path(at(from),at(to)).map(p=>pt(c,...p))
}
function stairPath(g,from,target){
 const goal=g.targets[target];if(!goal)return [];
 const next=new Map(),q=[goal];next.set(goal,null);
 for(const p of q)for(const [a,b] of g.links){
   const t=a===p?b:b===p?a:null;
   if(t&&!next.has(t)){q.push(t);next.set(t,p)}
 }
 // If the user has moved away from the route inside a room, return through its door.
 const bay=g.bays.flat().find(b=>{
    const [u,v]=local(pc(b),from[0],from[1]);
    return Math.abs(from[2]-b.entry[2])<.15&&v<-.41&&v>-b.depth&&(b.dorm?Math.abs(u)<b.width/2: u>-1&&u<b.width-1.01)
 });
 if(bay&&dist(goal,bay.centre)<.05)return bay.dorm?[from,goal]:throughRoom(bay,from,goal);
 const startPos=bay?pt(pc(bay),0,1.3,from[2]):from;
 let best=Infinity,path=[];
 for(const [a,b] of g.links){
   const hit=nearest(startPos,a,b);
   for(const start of [a,b]){
     const route=[startPos,hit];
     for(let n=start;n;n=next.get(n))route.push(n);
     let score=dist(hit,startPos)*300;
     for(let i=2;i<route.length;i++)score+=dist(route[i-1],route[i]);
     if(score<best){best=score;path=route}
   }
 }
 const points=bay&&!bay.dorm?throughRoom(bay,from,bay.entry):bay?[from,pt(pc(bay),0,-1.61,from[2])]:[from];
 if(!points.length)return [];
 if(bay)points.push(startPos);
 for(const p of path.slice(1)){
    if(dist(p,points.at(-1))<.006)continue;
    if(points.length>1){
      let a=points.at(-2),b=points.at(-1);
      if(dist(a,b)+dist(b,p)-dist(a,p)<.0001)points.pop();
      else if(Math.abs(a[2]-p[2])<.02&&Math.abs(b[2]-p[2])<.02&&Math.abs((a[0]-b[0])*(p[1]-b[1])-(p[0]-b[0])*(a[1]-b[1]))<.0002)points.pop()
    }
    points.push(p)
 }
 return points
}
export function makeSurface(c){
 const k=c.k,cs=cores.filter(u=>u.k===k),w=washes[c.wc];
 const halls=aisles.filter(r=>r[0]===k).map(([,x,y,a,width,walk])=>({x,y,a,width,walk}));
 const bays=rooms.filter(r=>r.block===k).map(r=>({...r,...pc(r)}));
 const joins=[],tracks=lanes[k]||[];
 const upper=cs.find(s=>s.start);
 for(const [j,chain] of tracks.entries()){
    // Ground, second-floor gallery and third-floor podium span both wings.
    const floors=upper?.deck&&j>=tracks.length-2?[0,1]:upper&&j>=tracks.length-2?(j===tracks.length-1?[0,1,2]:[0,1,2,3,4]):null;
    for(let i=1;i<chain.length;i++)joins.push([[...chain[i-1],c.z],[...chain[i],c.z],.87,floors])
 }
 for(const s of cs){
    if(s.court)continue;
    const p=[pt(s,0,1.34),...s.wash.slice(0,-1).map(([x,y])=>[x,y,s.z])];
    for(let i=1;i<p.length;i++)joins.push([p[i-1],p[i]])
 }
 return function surface(x,y,prev){
    let z=c.z+clamp(Math.round((prev-c.z)/c.step),0,c.n-1)*c.step;
    const level=Math.abs(z-prev)<.25;
    if(c.facility){
        if(c.facility==='gym')return gymHeight(c,x,y,prev);
        if(c.broad){
            const h=broadHeight(c,x,y,prev);
            if(h!==null)return h
        }
        const floor=Math.round((z-c.z)/c.step);
        if(c.theater&&floorGrid(c,floor)?.inside(x,y)){
           const h=theaterHeight(c,floor,x,y);
           if(Math.abs(h-prev)<.31)return h
        }
        if(level&&floorGrid(c,floor)?.inside(x,y))return z;
        if(c.broad)return null;
        const [u,v]=local(c,x,y);
        if(c.facility!=='observatory'&&level&&Math.abs(u)<1.625&&v>-.4&&v<2.34)return z
    }
    for(const t of cs){
       if(t.start&&prev<t.z+t.start*t.step-.1)continue;
       const [u,v]=local(t,x,y);
       if(t.transverse&&Math.abs(u)<1.735){
          const {front,rear,end,reach}=t.transverse;
          if(v>=-t.lip&&v<reach)return level?z:null;
          if(v>=-t.lip||v< -6.22)continue;
          if(u<=-end)return level?z:null;
          const center=(front+rear)/2;
          if(u<end&&Math.abs(v-center)<.29)return null;
          const ratio=clamp((u+end)/(2*end),0,1);
          const line=c.z+c.step*(v<center?ratio/2:1-ratio/2);
          const h=line+c.step*clamp(Math.round((prev-line)/c.step),0,c.n-2);
          return Math.abs(prev-h)<.25?h:null
       }
       if(t.rounded&&v< -t.lip-t.run){
          const d=Math.hypot(u,v+t.lip+t.run);
          if(d<.46||d>1.62)continue;
          const half=c.z+c.step*(clamp(Math.round((prev-c.z)/c.step-.5),0,c.n-2)+.5);
          return Math.abs(prev-half)<.25?half:null
       }
       if(Math.abs(u)>1.665||v>1.62||v< -(t.back-.45))continue;
       if(v>=-t.lip)return level?z:null;
       if(Math.abs(u)<.267&&v>-t.lip-t.run-.26)return null;
       const ratio=clamp((-v-t.lip)/t.run,0,1);
       const line=c.z+c.step*((t.rounded?u>0:u<0)?ratio/2:1-ratio/2);
       const base=clamp(Math.round((prev-line)/c.step),t.start||0,c.n-2);
       const h=line+c.step*base;
       return Math.abs(prev-h)<.25?h:null
    }
    if(!level||c.facility)return null;
    const floor=Math.round((z-c.z)/c.step);
    if(k===29&&floor===4&&onTerrace(x,y))return 17.911;
    if(upper&&floor===2){
        const [dx,dy]=local(upper,x,y);
        if(upper.deck){
           // Local +u runs from the front parapet towards the courtyard.
           // The open-air flights occupy the left rear of the gatehouse deck.
           if(dx>-5.34&&dx<2.41&&dy>-12.64&&dy<1.78&&
              (dx< -2.51||dy< -6.92||dy>.58))return z
        }else if(Math.abs(dx+3.52)<5.48&&dy>.77&&dy<8.04)return z
    }
    for(const o of halls){
       const [u,v]=local(o,x,y);
       if(Math.abs(u)<o.width/2+.16&&v>.73&&v<o.walk-.71)return z
    }
    const [u,v]=local(w,x,y),side=Math.abs(u);
    if(w.courtWash&&v<.7&&side<6.11){
       if(v>-.4)return side<.91?z:null;
       if(v> -1.24)return side<5.68?z:null;
       if(v> -5.66)return (side>.72&&side<1.65)||(side>2.89&&side<5.78&&v> -5.11)?z:null;
       return side<2.64&&v> -8.25?z:null
    }
    if(v<1.42&&((side<1&&v>-1.51)||(side>1.83&&side<3.04&&v>-1.48)||
       (side>1.73&&side<2.12&&v>-5.74)||(side>1.73&&side<3.16&&v<-2.21&&v>-5.74)))return z;
    for(const r of bays){
       if(Math.abs(z-r.entry[2])>.12)continue;
       const [du,dv]=local(r,x,y);
       if(Math.abs(du)<.279&&dv> -1.71&&dv<1.32)return z;
       if(r.dorm){
          if(dv<-.42&&dv> -r.depth+.46&&(Math.abs(du)<.51||(dv< -6.07&&Math.abs(du)<r.width/2-.44)))return z;
          continue
       }
       if(dv<0&&dv> -r.depth&&du>-.65&&du<r.width-1.37&&roomGrid(r).inside(du,dv))return z
    }
    const q=[x,y,c.z];
    for(const [a,b,r=.52,floors] of joins)if((!floors||floors.includes(floor))&&dist(nearest(q,a,b),q)<r)return z;
    return null
 }
}
