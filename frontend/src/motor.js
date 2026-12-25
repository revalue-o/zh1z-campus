// Gameplay only. Right-handed Y up, metres and seconds. No scene graph,
// campus ids, camera, navigation or DOM. Coordinates are plain {x,y,z}.
export function createMotor(world,config){
 const position={x:0,y:0,z:0},next={...position};
 const state={};
 const c=config;
 function reset(){
    Object.assign(state,{vy:0,air:false,riding:false,lift:0,landing:0,floor:position.y,dx:0,dz:0})
 }
 function jump(){
    if(state.air)return false;
    state.vy=c.jumpSpeed;state.air=true;state.landing=0;return true
 }
 function advance(p,m,dx,dz,dt){
    const n=Math.max(1,Math.ceil(Math.max(Math.hypot(dx,dz)/(c.radius*.4),dt*90,Math.abs(m.vy)*dt/.1)));
    const h=dt/n;
    for(let j=0;j<n;j++){
       next.x=p.x+dx/n;next.y=p.y;next.z=p.z+dz/n;
       if(dx||dz)world.slide(p,next,m.air,c);
       // Probe at least as high as the ankle used by slide. A tread that
       // just cleared the ankle must still be visible to the landing ray.
       const y=world.ground(next,m.air?c.airClearance:c.stepUp);
       if(!m.air&&y>=p.y-c.stepDown){
          next.y=y
       }else{
          m.air=true;
          const dy=m.vy*h-.5*c.gravity*h*h;
          m.vy-=c.gravity*h;
          next.y+=dy;
          if(dy>0){
             const ceiling=world.ceiling(next,p.y+c.height-c.ceilingProbeInset,dy+c.ceilingProbeInset+.10);
             if(next.y+c.height-.01>ceiling){
                next.y=Math.max(p.y,ceiling-c.height+.01);m.vy=0
             }
          }
          if(m.vy<=0&&next.y<=y+.002){
             next.y=y;m.air=false;m.vy=0;m.landing=c.landingTime
          }
       }
       p.x=next.x;p.y=next.y;p.z=next.z;m.floor=y;
       if(p.y<world.killY)break
    }
 }
 function ride(on){
    state.riding=on;state.air=true;state.landing=0;
    state.lift=on ? .35 : 0;state.dx=state.dz=state.vy=0
 }
 function fly(v,dt){
    const m=state,p=position;
    const mix=1-Math.exp(-dt*9);
    m.dx+=(v.x-m.dx)*mix;m.dz+=(v.z-m.dz)*mix;
    if(v.y)m.lift=0;
    m.vy+=((m.lift>0?4:v.y)-m.vy)*(1-Math.exp(-dt*13));
    m.lift=Math.max(0,m.lift-dt);
    for(const k of ['dx','dz','vy'])if(Math.abs(m[k])<.025)m[k]=0;
    if(!m.dx&&!m.dz&&!m.vy)return p;
    // Test the same walls as jumping, including thin rails at full speed.
    const n=Math.max(1,Math.ceil(dt*Math.hypot(m.dx,m.dz,m.vy)/.1)),h=dt/n;
    for(let j=0;j<n;j++){
       next.x=Math.max(-222,Math.min(222,p.x+m.dx*h));
       next.z=Math.max(-382,Math.min(342,p.z+m.dz*h));next.y=p.y;
       if(m.dx||m.dz)world.slide(p,next,true,c);
       const ground=world.ground(next,c.airClearance);
       m.floor=ground;
       const dy=m.vy*h;
       let top=100;
       if(dy>0)top=Math.min(top,world.ceiling(next,p.y+c.height-c.ceilingProbeInset,dy+c.ceilingProbeInset+.1)-c.height);
       const low=Math.max(ground+.08,world.killY+2);
       next.y=Math.max(low,Math.min(p.y+dy,Math.max(p.y,top)));
       if((dy>0&&next.y>=top)||(dy<0&&next.y<=low))m.vy=0;
       Object.assign(p,next)
    }
    return p
 }
 function step(velocity,dt){
    if(state.riding)return fly(velocity,dt);
    if(!state.air||velocity.x||velocity.z){
       state.dx=velocity.x;state.dz=velocity.z
    }
    state.landing=Math.max(0,state.landing-dt);
    advance(position,state,state.dx*dt,state.dz*dt,dt);
    return position
 }
 function speed(indoors,fast){
    return indoors?(fast?c.indoorRun:c.indoorWalk):(fast?c.runSpeed:c.walkSpeed)
 }
 reset();
 return {position,state,config:c,reset,ride,jump,step,speed,advance,get fallen(){return position.y<world.killY}}
}
