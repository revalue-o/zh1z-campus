// A single clock drives the power bar, shot strength and body wind-up.
const unit=x=>Math.min(1,Math.max(0,x));
const ease=x=>{const t=unit(x);return t*t*(3-2*t)};
export const kickPower=ms=>unit((ms-90)/870);

export function kickMotion(){
 let held=false,at=0,from=null,strength=null;
 function sample(now){
    const t=now-at;
    if(held){
       const power=kickPower(t),blend=ease(t/185);
       const load=.075*blend+.925*ease(power);
       return {load:load+(from?.load||0)*(1-blend),swing:(from?.swing||0)*(1-blend),brace:blend+(from?.brace||0)*(1-blend)}
    }
    if(!from)return null;
    const shot=strength!==null,impact=105+strength*68;
    const recover=shot?impact+175:200;
    if(t>=recover){from=null;return null}
    const down=1-ease(t/(shot?impact:recover));
    const swing=shot?ease(t/impact)*(1-ease((t-impact)/175)):0;
    return {load:from.load*down,swing:from.swing*down+swing*(.55+.45*strength),
       brace:Math.max(from.brace*down,swing)}
 }
 function begin(now){
    if(held)return;
    from=sample(now);at=now;held=true
 }
 function release(now,power=null){
    if(!held&&power===null)return;
    from=sample(now)||{load:0,swing:0,brace:0};at=now;held=false;strength=power
 }
 return {sample,begin,release}
}

// Rest pose faces +Z. The planted leg is L, while R traces a high arc behind
// the body. Keep all deformation below the root so collision and aim stay put.
export function kickPose(body,limbs,{load:q,swing:k,brace:w}){
 const shift=q*q;
 const mix=(a,b)=>a+(b-a)*w;
 body.position.y=mix(body.position.y,.315)+.026*shift-.025*k;
 body.rotation.x=body.rotation.x*(1-w)+1.815*q-.36*k;
 body.rotation.y=body.rotation.y*(1-w)+.14*q-.12*k;
 body.rotation.z=body.rotation.z*(1-w)-.08*q+.09*k;
 // Fold diagonally past the ball, keeping the face visible from behind.
 body.rotateOnWorldAxis(body.up,.65*q);
 for(const {s,leg,knee,ankle,arm,wrist} of limbs){
    const right=s<0;
    arm.rotation.z=mix(arm.rotation.z,s*.07)+s*(1.24*q+.88*k);
    arm.rotation.x=arm.rotation.x*(1-w)-.36*q+s*.65*k;
    wrist.rotation.x*=1-w;
    if(right){
       // Extend the leg only near the top of the backswing; don't stretch
       // the foot as it passes under the hips.
       const lift=ease((q-.46)/.54);
       leg.position.y=mix(leg.position.y,.292)+.093*lift+.028*k;
       leg.rotation.x=leg.rotation.x*(1-w)+2.91*q-1.42*k;
       leg.rotation.z=leg.rotation.z*(1-w)-.15*q-.14*k;
       knee.rotation.x=knee.rotation.x*(1-w)+.69*Math.sin(Math.PI*q)+.18*q+.12*k;
       ankle.rotation.x=ankle.rotation.x*(1-w)-.39*q+.40*k;
       leg.scale.y=1+.90*lift+.75*ease((k-.72)/.28)
    }else{
       const flex=.45*Math.sin(Math.PI*q)+.33*k;
       leg.rotation.x=leg.rotation.x*(1-w)-.5*flex;
       leg.rotation.z=mix(leg.rotation.z,.018+.08*q);
       leg.position.y=mix(leg.position.y,.044+.248*Math.cos(.5*flex)-.033*Math.sin(.5*flex));
       knee.rotation.x=knee.rotation.x*(1-w)+flex;
       ankle.rotation.x=ankle.rotation.x*(1-w)-.5*flex
    }
 }
}
