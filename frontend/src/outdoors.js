// Campus grid and routing. Heights are measured in 5 cm units between walkable cells.
import {field} from './campus-data.js';
import {onGallery,overpass,joinPaths,deckHeight} from './links.js';
export {onGallery};
import {pt,cores,clamp,makeSurface,graph,plan,dist,entrances} from './walk.js';
const {x:X,y:Y,w:W,h:H,step:S}=field;
const grid=new Uint16Array(W*H);
let index=0;
for(let j=0;j<field.runs.length;j+=2){
 const n=field.runs[j];grid.fill(field.runs[j+1],index,index+n);index+=n
}
const key=(x,y)=>Math.round((x-X)/S)+W*Math.round((y-Y)/S);
const world=i=>[X+(i%W)*S,Y+Math.floor(i/W)*S,(grid[i]&255)/20];
export const places=field.places.map(([name,x,y])=>({name,p:world(key(x,y))}));
export const gates=entrances;
const buildings=new Map();
const graphs=new Map();
for(const c of cores){
 if(buildings.has(c.k))continue;
 const all=cores.filter(q=>q.k===c.k);
 buildings.set(c.k,{cores:all,surface:makeSurface(c)})
}
export const building=c=>buildings.get(c.k);
export function routeGraph(c){
 if(!graphs.has(c))graphs.set(c,graph(c));
 return graphs.get(c)
}
export function indoorAt(p,current=null){
 const bridge=onGallery(current,p);
 if(bridge)return bridge.core;
 let best=null,cost=Infinity;
 for(const b of buildings.values()){
   const c=b.cores[0];
   if(Math.abs(c.z-p[2])>.41&&c.k!==current?.k)continue;
   const h=b.surface(p[0],p[1],c.k===current?.k?p[2]:c.z);
   if(h===null||Math.abs(h-p[2])>.43)continue;
   for(const t of b.cores){
     if(t.start&&p[2]<t.z+t.step*t.start-.1)continue;
     const r=Math.hypot(p[0]-t.x,p[1]-t.y)-(t===current?1.35:0);
     if(r<cost){best=t;cost=r}
   }
 }
 return best
}
export function walkable(x,y,last){
 const cell=grid[key(x,y)];if(!cell)return null;
 const h=(cell&255)/20;
 if(Math.abs(last-h)>.41)return null;
 // Interpolate the foot height between stair samples, never the collision mask.
 const u=(x-X)/S,v=(y-Y)/S,i=Math.floor(u),j=Math.floor(v);
 const dx=u-i,dy=v-j,base=j*W+i;
 let sum=0,weight=0;
 for(let t=0;t<4;t++){
   const p=grid[base+(t&1)+(t>>1)*W];
   if(!p||Math.abs((p&255)-(cell&255))>8)continue;
   const w=(t&1?dx:1-dx)*(t&2?dy:1-dy);
   sum+=w*(p&255);weight+=w
 }
 return weight>0?sum/(20*weight):h
}
export function moveHeight(c,x,y,h){
 const inside=c?building(c).surface(x,y,h):null;
 if(inside!==null)return inside;
 const z=deckHeight(c,x,y,h);
 if(z!==null)return z;
 // Do not jump from upper floors onto terrain or climb through podium walls.
 if(c&&h>c.z+.235)return null;
 return walkable(x,y,h)
}
function findCell(p){
 const base=key(p[0],p[1]);
 for(let d=0;d<=4;d++)for(let x=-d;x<=d;x++)for(let y=-d;y<=d;y++){
   const i=base+x+W*y;
   if(grid[i]&&Math.abs((grid[i]&255)/20-p[2])<.42)return i
 }
 return -1
}
const penalty=[0,1,1.44,2.24];
let scores,back,ids,weights,count;
function push(i,cost){
 let n=count++;
 while(n>0){
   const p=(n-1)>>1;
   if(weights[p]<=cost)break;
   ids[n]=ids[p];weights[n]=weights[p];n=p
 }
 ids[n]=i;weights[n]=cost
}
function pop(){
 const r=ids[0],i=ids[--count],score=weights[count];
 let n=0;
 for(;;){
    let l=n*2+1;if(l>=count)break;
    if(l+1<count&&weights[l+1]<weights[l])l++;
    if(weights[l]>=score)break;
    weights[n]=weights[l];ids[n]=ids[l];n=l
 }
 ids[n]=i;weights[n]=score;return r
}
const offsets=[1,-1,W,-W,W+1,W-1,-W+1,-W-1];
function run(start,end){
 if(!scores){
    scores=new Float32Array(grid.length);back=new Int32Array(grid.length);
    ids=new Int32Array(grid.length);weights=new Float32Array(grid.length)
 }
 scores.fill(Infinity);back.fill(-1);count=0;
 const x=end%W,y=(end/W)|0;
 scores[start]=0;push(start,0);
 while(count){
    const i=pop();if(scores[i]<0)continue;
    if(i===end){
       const result=[end];let j=end;
       while(j!==start){j=back[j];result.push(j)}
       return result.reverse()
    }
    const base=scores[i];scores[i]=-1;
    for(let k=0;k<8;k++){
       const d=offsets[k],j=i+d,val=grid[j];
       if(!val||scores[j]<0)continue;
       if(k>=4&&(!grid[i+(d>0?W:-W)]||!grid[j-(d>0?W:-W)]))continue;
       if(Math.abs((val&255)-(grid[i]&255))>8)continue;
       const trial=base+penalty[val>>8]*(k<4?1:1.414214);
       if(trial+.0002>=scores[j])continue;
       scores[j]=trial;back[j]=i;
       const u=Math.abs(j%W-x),v=Math.abs(((j/W)|0)-y);
       push(j,trial+Math.max(u,v)+.4142*Math.min(u,v))
    }
 }
 return null
}
function direct(i,j){
 const x=i%W,y=(i/W)|0,u=j%W-x,v=((j/W)|0)-y;
 const n=Math.ceil(Math.hypot(u,v)*2.7);
 const z0=grid[i]&255,dz=(grid[j]&255)-z0;
 let edge=0;
 for(let s=1;s<n;s++){
    const t=s/n,q=grid[Math.round(y+t*v)*W+Math.round(x+t*u)];
    if(!q||Math.abs((q&255)-z0-t*dz)>2.8)return false;
    if(q>>8===3&&++edge>9)return false
 }
 return true
}
export function path(A,B){
 const a=findCell(A),b=findCell(B);
 if(a<0||b<0)return null;
 const raw=run(a,b);if(!raw)return null;
 const list=[A],end=raw.length-1;
 if(dist(A,world(a))>.04)list.push(world(a));
 for(let i=0;i<end;){
   let j=Math.min(i+58,end);
   while(j>i+1&&!direct(raw[i],raw[j]))j--;
   list.push(world(raw[j]));i=j
 }
 if(dist(list.at(-1),B)>.008)list.push(B);
 return list
}
function portal(c){
 if(!c||![206,208,209].includes(c.k))return [];
 const [a,b]=entrances[c.k];return [b,a].map(([x,y])=>[x,y,(grid[key(x,y)]&255)/20])
}
export function travel(from,c,goal,stop='0'){
 const dest=goal?.k?goal:null;
 if(c&&c.k===dest?.k)return {points:plan(routeGraph(c),from,stop),entry:0,leave:0};
 const route=overpass(c,dest,from,parseInt(stop,10));
 if(route){
   const {source,dest:end,i,line,mid}=route;
   const level=String(i);
   let a=[from];
   if(!mid){
     if(c!==source){
        const rise=plan(routeGraph(c),from,level);
        a=joinPaths(rise,plan(routeGraph(source),rise.at(-1),level))
     }else a=plan(routeGraph(source),from,level)
   }
   const cross=joinPaths(a,line),b=plan(routeGraph(end),line.at(-1),stop);
   if(b.length)return {points:joinPaths(cross,b),entry:cross.length-1,leave:a.length-1,
      gallery:true,source,arrival:end}
 }
 // The court wing's side openings lead to service spaces. Use its actual main gate.
 // The first dining hall has separate ground approaches for the hall
 // and the open stair, both on the west pavement.
 const useDoor=c?.entry&&(c.k!==35||(Math.abs(from[2]-c.z)<.1&&from[1]>49));
 const leave=useDoor?plan(routeGraph(c),from,'0gate'):c?plan(routeGraph(c),from,'0'):[from];
 const origin=dest?.entry&&(dest.k!==35||(parseInt(stop,10)===0&&String(stop)!=='0'))?'0gate':'0';
 const arrive=dest?plan(routeGraph(dest),routeGraph(dest).targets[origin],stop):[goal.p];
 if(!arrive.length||!leave.length)return null;
 // Keep the west approach on the sloping path instead of taking the
 // shorter route over the forecourt and the main stairs.
 const ramp=places.find(s=>s.name==='体育馆西坡道');
 if(!c&&dest?.k===17&&ramp&&dist(ramp.p,from)<.45){
    const rampLine=[[-43,93.02,.685],[-38.17,95.69,1.41],[-29,97.78,2.96],[-24.2,97.78,2.96],
        [-24.2,101.12,2.96],[-24.2,109.42,4.74],[-24.2,111.22,4.74],[-22.4,111.22,4.74],
        [-14,111.08,6.54],[-10,111.08,6.54],[1,111.08,6.615]];
    const points=[from,...rampLine.map(([u,v,h])=>[-94+.92*u-.392*v,182+.392*u+.92*v,h])];
    return {points:joinPaths(points,arrive),leave:0,entry:points.length}
 }
 const chain=[leave.at(-1),...portal(c),...portal(dest).reverse(),arrive[0]];
 const points=[...leave],exit=points.length-1;
 for(let i=1;i<chain.length;i++){
   const legs=path(chain[i-1],chain[i]);
   if(!legs)return null;
   points.push(...legs.slice(1))
 }
 const entry=points.length-1;points.push(...arrive.slice(1));
 return {points,leave:exit,entry}
}
