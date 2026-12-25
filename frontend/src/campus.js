// Campus presentation data and the adapter to the existing architectural navigator.
import * as walk from './walk.js';
import * as outside from './outdoors.js';
import {rooms,mapSpec} from './campus-data.js';
const presets=[
['全校',[1,-.46,1.07],null],['俯视',[0,-.0015,1],null],
['南门',[.23,-1,.5],[-92,-216,9],172,103],
['教学区',[.52,-1,.84],[-90,-133,7],228,165],
['运动场',[1,-.36,1.14],[53,-193,4],240,169],
['生活区',[.76,-1,1.32],[-80,49,6],274,191],
['北区',[.36,-1,1.3],[-112,230,8],263,199],
['篮球场',[.78,-.2,1.65],[-90,125,5],255,167],
['转盘',[.62,-.78,.72],[-98,186,6],96,58],
['内院',[.43,-.96,.93],[-121,242,6],141,98],
['胜券广场',[.16,-.95,.65],[-94,-160,4.5],63,40],
['钟楼',[.72,.94,.35],[-106,-180,15],56,39],
['耕读园',[.12,-.88,1.07],[-105,8,2],68,40],
['格致楼',[.24,-1,.24],[-92,-227,9],83,37],
['厚德楼',[.71,.93,.66],[-103,209,8],100,59],
['宿舍门楼',[1,-.16,.75],[-122,51,7],58,38],
['池桥',[.48,-.96,1.24],[-106,10,1],49,32],
['篮球棚',[-1,.57,.85],[136,-267,6],97,62],
['排球场',[-.8,.42,1.45],[124,-222,1],112,91],
['北区外廊'],['教室门口'],['教室内景'],['南区外廊'],['照片机位'],['宿舍正面'],['三栋屋面'],['双饭堂'],['一饭外梯'],['二饭绿棚'],['图书馆'],['体育馆'],['阅览厅'],['舞台'],['看台'],['四水归堂'],['双塔连廊'],['环廊南接'],['天文台'],['图书馆西廊'],['教室外窗'],['西廊一层'],['西廊二层'],['体育馆西坡'],['厚德楼端头'],['四处楼梯'],['立德楼光荣榜'],['连廊梯口'],['立德楼②榜墙'],['东门天桥'],['东门入口'],['疯狂水世界'],['收银台'],['纵向货架'],['瓶装水'],['厚德楼底层'],['架空车位'],['车位与办公室'],['办公室内景']];
const N=(u,v,h)=>[-94+.92*u-.392*v,182+.392*u+.92*v,h];
const roomTitle=r=>r?.dorm?'寝室':r?.kind==='office'?'办公室':'教室';
function roomView(k,floor){
 const r=rooms.find(r=>r.block===k&&r.floor===floor);
 const [x,y,z]=r.centre,p=(u,v,h)=>walk.pt({x,y,a:r.a,reverseU:r.reverseU},u,v,z+h);
 return r.kind==='office'?[p(3.43,-4.28,1.88),p(-.56,.4,1.02)]:
        [p(3.46,-1.63,1.71),p(-2.71,.12,1.36)]
}
const landings=[
 [[320,-479,347],[-35,-11,10]], [[-5,-1,653],[-5,0,0]],
 [[-92,-281,6.5],[-92,-222,9]], [[-93,-205,19],[-94,-143,8]],
 [[46,-271,10],[46,-160,7]], [[-67,-10,31],[-78,78,8]],
 [N(0,-55,24),N(0,24,6)],
 [[-31,92,66],[-99,116,0]],
 [N(2.15,-13,2.1),N(2.15,18,6.8)],
 [N(3,24,4.1),N(3,84,8.85)],
 [[-92.65,-177.3,2.35],[-94,-159,4.56]],
 [[-61,-121,23],[-105,-179,16.52]],
 [[-112.45,-3.26,2.2],[-111,17,1.4]],
 [[-84,-271,2.39],[-92,-225,8.21]],
 [N(11,47,14.2),N(-2,18,9.2)],
 [[-94.9,50.5,2.04],[-114.4,51.21,4.41]],
 [[-99.5,.45,1.95],[-103.55,12.6,1.15]],
 [[116.3,-259.6,2.43],[149,-278,3.7]],
 [[112,-190,4.1],[123,-247,4]],
 [N(-47.15,19.86,11.77),N(-26,19.74,11.16)],
 [N(-40.49,20.96,11.75),N(-40.49,13,11.35)],
 roomView(27,3),
 [[-149.84,-69.37,5.66],[-113.9,-68.93,5.43]],
 [N(8.34,46.66,12.36),N(-4.06,19.93,10.48)],
 [[-78.8,47.62,9.03],[-124.36,51.2,8.74]],
 [[-97,-53,32],[-38,-13,10]], [[-82,-1,101],[-37,95,2]],
 [[-63.4,32.9,17.6],[-48.4,51.2,5.6]], [[-66,108,20],[-44,130,5.5]],
 [N(5.3,44.7,5.12),N(-14.6,54.3,6.83)], [N(6.82,45.68,4.52),N(-.4,112,10.9)],
 [N(-18.3,61.98,7.98),N(-34.4,60.32,7.73)], [N(10.4,148.43,8.37),N(-5.69,141.86,11.04)],
 [N(44.96,139.4,12.87),N(-6.58,139.4,10.44)],
 [[-35.15,-168.61,3.39],[-29,-160,.53]], [[-89,-161,23.3],[-93,-211.2,7.76]],
 [[-86.74,-168.48,12.43],[-77.34,-180.18,3.88]], [[-108.86,-181.86,25.46],[-105.08,-177.42,25.13]],
 [N(-83,42,18),N(-55,39,6.6)], [N(17.46,91.6,15.52),N(33.1,63.4,11.7)],
 [N(-59.74,19.48,4.03),N(-58.22,48,4.35)], [N(-59.74,19.48,7.88),N(-58.22,48,7.88)],
 [N(-41,79,35),N(-22,101,3.6)],[N(-79,52,20),N(-60,28,10)],
 [[-93,-172,51],[-92,-105,7]],[[-123.5,-118.7,2.55],[-115,-116.6,1.94]],
 [[-79.65,-114.43,9.42],[-75.09,-117.99,9.19]],
 [[-125.35,-80.2,3.74],[-115.14,-81.85,3.23]],
 [N(91,-11.07,9.56),N(49.8,.02,8.13)],[N(69.38,-2.95,3.61),N(50.3,-1.67,2.56)],
 [N(44.08,-5.29,1.96),N(41.4,3.14,1.74)],[N(41.24,4.78,1.61),N(37.51,5.87,1.17)],
 [N(41.39,4.76,1.60),N(41.42,12.6,1.05)],[N(41.16,7.06,1.5),N(40.15,7.75,1.28)],
 [N(-19.25,-.44,4.32),N(-34.5,5.03,3.50)],[N(-37.5,2.57,1.53),N(-42.68,10.63,1.08)],
 [N(-17.85,-16.14,5.68),N(-36.96,5.0,5.66)],roomView(41,1)
];
// Ground height in the north study area. Interpolate over each flight to avoid
// a vertical jolt on every riser. Keep the rest of the scene freely flyable.
function heightAt(position){
 const t=(-position.z-11.96)/11.8;
 if(Math.abs(t)<.5&&Math.abs(position.x+102.46+1.33*t)<1.23)return .347+.806*(1-4*t*t);
 const x=position.x+94,y=-position.z-182;
 const u=.92*x+.392*y,p=.92*y-.392*x;
 if(u< -13.9&&p>86)for(const [axis,half,,rows] of walk.gym_runs){
   const [s,t]=axis==='u'?[u,p]:[p,u];
   for(let i=1;i<rows.length;i++){
     const [a,y,z]=rows[i-1],[b,Y,Z]=rows[i],k=(s-a)/(b-a);
     if(k>=0&&k<=1&&Math.abs(t-y-(Y-y)*k)<half)return z+(Z-z)*k
   }
 }
 if(p<12.94||p>170)return 0;
 if(p<17.5)return Math.abs(u)<11?(p-12.94)/4.56*2.15:0;
 if(u>-22&&u<35&&p>21.42&&p<47.5){
    const floor=outside.walkable(position.x,-position.z,2.54);
    if(floor!==null)return floor
 }
 if(p<47.5)return Math.abs(u)<54?2.15+Math.max(0,p-45.4)*.78/2.1:0;
 if(p<72.5)return Math.abs(u+1)<=53?2.93:0;
 if(p<110)return u>-14&&u<52?2.93+(Math.abs(u-1)<10?Math.max(0,p-101.5)*3.6/8.5:0):0;
 return u>-14&&u<52?6.53:0
}
const isVenue=c=>c?.facility==='library'||c?.facility==='gym'||c?.facility==='observatory';
const towerStops=['window','east','south','west'];
const venueText={window:'北窗 · 胜券广场',east:'东窗 · 四水归堂',south:'南窗 · 格致楼双塔',west:'西窗 · 校园西侧',reading:'阅览区',desk:'服务台',shelves:'书架区',court:'排球场',stage:'舞台前',stand:'看台上层',passage:'架空通道',wc:'卫生间',gate:'入口'};
const spotList=(c,i)=>c.destinations?.[i]||c.spots||{};
function lookAtStop(c,i,kind){
 const target=spotList(c,i)[kind]?.[1];
 if(target)return [...target,c.z+i*c.step+({window:-6.9,east:-14,south:-8,west:-8,stage:4.73,stand:-.28,passage:1.51,wc:1.72,court:2.46,reading:1.26,dine:1.17}[kind]??1.58)];
 if(kind==='gate')return c.k===940?[-105.28,-180,1.89]:c.k===17?N(5,139,9.15):c.k===28?N(-22,55.24,4.49):[-46.4,56.53,1.86];
 if(c.k===17)return i?N(12,139,9.3):N(43,132.35,12.6);
 return walk.pt(c,-1,-4.36,c.z+i*c.step+1.92)
}
const shortTrips=new Map([
 ['东门',['去超市门口','疯狂水世界']],['疯狂水世界',['进店看水','瓶装水货架']],
 ['瓶装水货架',['去收银台','超市收银台']],['超市收银台',['走到东门','东门']],
 ['厚德楼停车区',['走进停车区','架空车位']],['架空车位',['返回车位外','厚德楼停车区']]
]);
function shopNext(w){return shortTrips.get(w.place.replace(/^已到达/,''))}

export {presets,N,roomTitle,landings,heightAt,isVenue,towerStops,venueText,spotList,lookAtStop,shopNext};
function requireIndex(values,test,name){
 const index=values.findIndex(test);
 if(index<0)throw Error('Missing map anchor: '+name);
 return index
}
export function resolveStarts(spec,points,cores,bays,entrances){
 const starts=new Map();
 function put(id,desc){
   if(starts.has(id))throw Error('Duplicate start '+id);
   starts.set(id,desc)
 }
 const findPlace=name=>requireIndex(points,p=>p.name===name,name);
 const findCore=k=>requireIndex(cores,c=>c.k===k,k);
 for(const {id,label,look,north,target} of spec.outdoor){
    if(target.building!=null)findCore(target.building);
    const dest=target.place?'p'+findPlace(target.place):'b'+target.building;
    put(id,{kind:'outside',label,position:points[findPlace(label)].p,look:north?N(...north):look,dest})
 }
 const d=spec.dorm,entry=entrances[d.building];
 put(d.id,{kind:'outside',gate:true,label:d.label,short:d.short,dest:'b'+d.building,
    position:[entry[0][0]+d.offset[0],entry[0][1]+d.offset[1],d.offset[2]],look:[...entry[1],5.01]});
 for(const [id,k] of Object.entries(spec.stairs)){
    const core=findCore(k),c=cores[core];
    if(c.frontView){
       const [position,look]=c.frontView;
       put(id,{kind:'outside',label:c.name+' · 正门',position,look,dest:'b'+k});
       continue
    }
    put(id,{kind:'stair',core,label:c.name,position:walk.pt(c,-1,1.59),look:walk.pt(c,-1,-4.1,c.z+2.18)})
 }
 for(const {id,building,level,label} of spec.rooms){
    const core=findCore(building);
    const room=bays.find(r=>r.block===building&&r.floor===level);
    if(!room||!room.aim)throw Error('Missing starting room '+id);
    const [x,y,z]=room.centre,office=room.kind==='office';
    // Office centres now hold back-to-back cabinets. Start in the left aisle.
    const u=office?-.25*room.width+.074:1.13;
    put(id,{kind:'room',label,core,level,position:walk.pt({x,y,z,a:room.a,reverseU:room.reverseU},u,0),look:room.aim})
 }
 for(const id of [...spec.quick,spec.defaultSpawn])if(!starts.has(id))throw Error('Unknown start '+id);
 return starts
}
export const starts=resolveStarts(mapSpec,outside.places,walk.cores,rooms,walk.entrances);
