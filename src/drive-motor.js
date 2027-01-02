// Metres, +Z forward. Rear axle bicycle model with a separate reverse gear.
import * as T from 'three';
import {flightAt,ramp} from './drive-stairs.js';
const {sin,cos,abs,tan,ceil,max,min}=Math,clamp=T.MathUtils.clamp;
export const wheelbase=2.851, radius=.377;
const body={radius:.97,stepUp:.206,height:1.41,headInset:.07};
const approach=(n,to,step)=>n+clamp(to-n,-step,step);
export function driveMotor(){
 const sample=new T.Vector3(),from=sample.clone(),to=sample.clone(),level=new Float64Array(4);
 let yaw=0,steer=0,speed=0,spin=0,blocked=false,pitch=0,roll=0;
 let player=null,p,world;
 const stairBody={...body};
 function check(x,z,h,angle,initial=false){
   const s=sin(angle),c=cos(angle),flight=flightAt(x,z,h);
   const expected=flight?ramp(flight,x,z):h;
   if(flight&&abs(expected-h)>(initial?.27:.55))return false;
   let k=0;
   for(const u of [.831,-.831])for(const v of [1.52,-1.331]){
     sample.set(x+u*c+v*s,h,z-u*s+v*c);
     const ref=flight?ramp(flight,sample.x,sample.z):h;
     sample.y=ref;
     const y=world.ground(sample,.215);
     if(y<ref-(flight?.235:.34)||y>ref+.205||y<world.killY+1)return false;
     level[k++]=flight?ref:y
   }
   if(max(...level)-min(...level)>(flight?1.62:.42))return false;
   const rise=(level[0]+level[2]-level[1]-level[3])*.5/wheelbase;
   const tilt=(level[0]+level[1]-level[2]-level[3])*.5/1.662;
   if(flight&&abs(tilt)>.32)return false;
   let y=.25*(level[0]+level[1]+level[2]+level[3]);
   if(flight){
     // Protect the floorpan at the crest and the bumpers on approach.
     y-=rise*.0945;
     for(const v of [-2.32,0,2.32]){
       y=max(y,ramp(flight,x+s*v,z+c*v)-rise*v-(v?.15:.09))
     }
     if(!initial&&abs(y-h)>.295)return false
   }
   // Three overlapping body probes follow both translation and turning.
   const a=sin(yaw),b=cos(yaw);
   for(const offset of [-1.46,0,1.46]){
     const localY=flight?y+rise*offset:y;
     to.set(x+offset*s,localY,z+offset*c);
     if(world.ceiling(to,localY+.24,1.27)<localY+(offset===0?1.41:.93))return false;
     if(initial)from.copy(to);
     else from.set(p.x+offset*a,flight?localY:p.y,p.z+offset*b);
     const tx=to.x,tz=to.z;
     if(initial){
       for(let i=0;i<8;i++){
         const d=i*Math.PI/4;
         sample.set(sin(d),0,cos(d));
         from.y=localY+.65;
         if(world.distance(from,sample,.945)<.94)return false
       }
     }else{
       // Each capsule spans more than two treads. Raise its lower edge
       // only as far as the next stair nose within that footprint.
       if(flight){
         const ahead=ramp(flight,to.x-.392*body.radius,to.z-.92*body.radius);
         stairBody.stepUp=clamp(ahead-localY+.115,body.stepUp,.73)
       }
       world.slide(from,to,false,flight?stairBody:body);
       if((to.x-tx)**2+(to.z-tz)**2>1e-8)return false
     }
   }
   p.x=x;p.y=y;p.z=z;yaw=angle;
   pitch=-Math.atan(rise);
   roll=Math.atan(tilt);
   return true
 }
 function park(){speed=steer=0;blocked=false;if(player)player.m.flightSpeed=0}
 function spawn(actor,heading){
   player=actor;world=actor.world;p=actor.motor.position;
   park();spin=0;
   if(!check(p.x,p.z,p.y,heading,true))return false;
   player.m.floor=p.y;return true
 }
 function step(dt,throttle,turn,brake,fast){
   blocked=false;
   const desired=turn*.61/(1+.011*speed*speed);
   steer=approach(steer,desired,dt*(turn?1.9:2.85));
   const previous=speed;
   if(brake)speed=approach(speed,0,dt*15);
   else if(!throttle)speed=approach(speed,0,dt*(2.2+.013*speed*speed));
   else{
     const target=(throttle<0?5:fast?19:12)*throttle;
     speed=approach(speed,target,dt*(speed*throttle<0?10:throttle<0?3.4:5.3))
   }
   const distance=(previous+speed)*.5*dt;
   const count=max(1,ceil(abs(distance)/.30)),ds=distance/count;
   for(let i=0;ds&&i<count;i++){
     const da=ds*tan(steer)/wheelbase;
     const x=p.x+ds*sin(yaw+da/2)+1.331*(sin(yaw+da)-sin(yaw));
     const z=p.z+ds*cos(yaw+da/2)+1.331*(cos(yaw+da)-cos(yaw));
     if(x< -221||x>221||z< -380||z>340||!check(x,z,p.y,yaw+da)){
       speed=0;blocked=true;break
     }
     spin=(spin+ds/radius)%(Math.PI*2)
   }
   player.m.flightSpeed=abs(speed);player.m.floor=p.y;
 }
 return {step,spawn,park,get speed(){return speed},get yaw(){return yaw},get steer(){return steer},
    get pitch(){return pitch},get roll(){return roll},get spin(){return spin},get blocked(){return blocked}}
}
