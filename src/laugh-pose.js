// Adapted from the shop scene in work/film/cast.js. Cache the folded sleeves
// and face per actor; only bones and transforms change during the laugh.
import * as T from 'three';
const {sin,cos,PI,max,min,sqrt}=Math;
const bendKeys=[[0,.24],[.48,.02],[.98,.86],[1.48,.12],[2.08,1.13],[2.54,1.04],[3,.31],[3.52,-.36],[3.98,-.36],[4.49,1.06],[4.87,1.1],[5.5,.52],[6.47,.63],[7.3,.99],[7.6,.24],[7.75,.24]];
function bendAt(t){
 let i=1;
 while(i<bendKeys.length-1&&bendKeys[i][0]<t)i++;
 const [a,v]=bendKeys[i-1],[b,w]=bendKeys[i];
 return v+(w-v)*T.MathUtils.smoothstep(t,a,b)
}
export function makeLaugh(root,compact){
 const node=k=>root.getObjectByName(k),torso=node('Pear'),body=node('Body');
 const grin=new T.Group();grin.name='Laugh';torso.add(grin);
 const parts=[],V=T.Vector3;
 const cols=compact?20:160;
 const skin=node('Silhouette').geometry.attributes.position;
 function depth(x,y){
    let i=cols;
    while(i+cols<skin.count&&skin.getY(i)<y)i+=cols;
    const f=(y-skin.getY(i-cols))/(skin.getY(i)-skin.getY(i-cols));
    const at=j=>T.MathUtils.lerp(skin.getZ(j-cols),skin.getZ(j),f);
    const front=at(i),r=(front-at(i+cols/2))*.5;
    return front-r+sqrt(max(0,r*r-x*x))
 }
 const dark=new T.MeshBasicMaterial({color:0x401928,side:T.DoubleSide});
 // Wrap the smile, tooth line and tongue onto the curved face.
 for(let layer=0;layer<3;layer++){
    const n=compact?12:32,g=new T.PlaneGeometry(1,1,n,4),p=g.attributes.position;
    for(let j=0;j<=4;j++)for(let i=0;i<=n;i++){
       const u=i/n*2-1,k=[1,.87,.72][layer],x=.068*u*k;
       const top=.883+.007*u*u,bottom=top-.076*sqrt(max(0,1-u*u*k*k))*(1-.18*u*u);
       const cap=(1-u*u)**.45;
       const a=layer===2?bottom+.021*cap:top,b=layer===1?top-.014*cap:bottom;
       const y=T.MathUtils.lerp(a,b,j/4);
       p.setXYZ(j*(n+1)+i,x,y,depth(x,y)+.002+layer*.001)
    }
    const mat=layer?new T.MeshBasicMaterial({color:layer===1?0xfff8dc:0xf37783,side:T.DoubleSide}):dark;
    grin.add(new T.Mesh(g,mat))
 }
 for(const s of [-1,1]){
    const key=s>0?'L':'R',eye=node('Eye'+key),arm=node('Arm'+key),wrist=node('Hand'+key);
    const lid=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([
       new V(-.027,-.002,.011),new V(0,.01,.016),new V(.027,-.003,.011)
    ]),10,.0045,5),dark);
    lid.position.copy(eye.position);lid.rotation.copy(eye.rotation);grin.add(lid);
    const shoulder=arm.parent,hand=new V(s*.066,.45,.265),elbow=new V(s*.265,.536,.14);
    const path=new T.CatmullRomCurve3([hand,hand.clone().lerp(elbow,.34),elbow,elbow.clone().lerp(new V(s*.147,.615,0),.57),new V(s*.139,.621,0),new V(s*.089,.633,0)],false,'catmullrom',.46);
    const g=arm.geometry,p=g.attributes.position,normal=g.attributes.normal;
    const rest=p.array.slice(),restN=normal.array.slice(),rows=compact?12:56,around=compact?10:44;
    const a=new V(),t=new V(),b=new V(),v=new V(0,0,1);
    for(let i=0;i<=rows;i++){
       const u=i/rows;path.getPoint(u,a).sub(shoulder.position);path.getTangent(u,t);
       b.crossVectors(t,v).normalize();v.crossVectors(b,t).normalize();
       const r=(.026+.031*sin(min(1,u/.44)*PI/2)+.009*T.MathUtils.smoothstep(u,.46,.83))*(1-.993*T.MathUtils.smoothstep(u,.8,1));
       for(let j=0;j<around;j++){
          const theta=j*2*PI/around,cs=r*cos(theta),sn=r*sin(theta);
          p.setXYZ(i*around+j,a.x+sn*b.x+cs*v.x,a.y+sn*b.y+cs*v.y,a.z+sn*b.z+cs*v.z)
       }
    }
    g.computeVertexNormals();
    parts.push({s,eye,lid,shoulder,wrist,p,normal,rest,restN,fold:p.array.slice(),foldN:normal.array.slice(),
       hand:hand.sub(shoulder.position),start:wrist.position.clone(),rot:wrist.rotation.clone(),
       leg:node('Hip'+key),knee:node('Knee'+key),ankle:node('Ankle'+key)})
 }
 let active=false;
 function toggle(on){
    active=grin.visible=on;
    node('BottomLip').visible=node('Mouth').visible=!on;
    for(const q of parts){
       q.p.array.set(on?q.fold:q.rest);q.normal.array.set(on?q.foldN:q.restN);
       q.p.needsUpdate=q.normal.needsUpdate=true;
       q.eye.visible=true;
       q.wrist.position.copy(on?q.hand:q.start);
       // The current walk or riding pose already supplied the wrist pitch.
       if(!on)q.wrist.rotation.set(q.wrist.rotation.x,q.rot.y,q.rot.z)
    }
 }
 return function laugh(seconds,riding=false){
    const on=seconds>=0;
    if(on!==active)toggle(on);
    if(!on)return;
    const t=seconds%7.75;
    const shake=sin(34*t)*.49+sin(28*t)*.45;
    const breath=t>3.25&&t<4.05;
    const bend=bendAt(t),lean=bend+.083*shake,flex=.72*max(0,lean);
    if(riding){
       // Keep hips and legs on the saddle and leave room for the bird's neck.
       body.rotation.x=body.rotation.x*.65+.19*lean+.036*shake;
       body.rotation.y=.07*sin(t*3.1);
       body.rotation.z=.095*sin(t*3.4)+.04*shake;
       body.position.y+=.009*shake
    }else{
       body.rotation.set(lean*.55,.14*sin(t*3.1)-max(0,lean)*.15,.127*sin(t*3.4)+.027*shake+.29*max(0,lean));
       body.position.y=.315-.075*max(0,bend)+.015*shake
    }
    body.scale.set(1+.037*(1+shake),1-.035*flex,1+.018*flex);
    for(const {s,leg,knee,ankle,eye,lid,shoulder,wrist} of parts){
       eye.visible=breath;lid.visible=!breath;
       shoulder.rotation.set(-.046*shake-(breath ? .14 : 0),0,s*.055*sin(3*t));
       wrist.rotation.set(-.2,0,-s*1.44);
       if(riding)continue;
       leg.rotation.x-=flex*.55;leg.rotation.z+=s*.12*flex;
       knee.rotation.x+=flex;ankle.rotation.x-=.45*flex;leg.position.y-=flex*flex*.044
    }
 }
}
