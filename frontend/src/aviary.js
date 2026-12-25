import * as T from 'three';

// The five UV-mapped faces are also the collision boundary. Filter the
// diamond wires over each pixel so the net fades instead of flickering.
export function wireMaterial(m){
 m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;
 m.customProgramCacheKey=()=> 'aviary-net';
 m.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 penUV;\n'+s.vertexShader.replace('#include <uv_vertex>',
       '#include <uv_vertex>\npenUV=uv;');
    s.fragmentShader='varying vec2 penUV;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
      vec2 p=penUV/vec2(.168,.208);
      vec2 grid=vec2(p.x+p.y,p.x-p.y);
      vec2 d=abs(fract(grid+.5)-.5);
      vec2 pixel=max(fwidth(grid),vec2(.001));
      vec2 wire=(1.-smoothstep(vec2(0.),max(vec2(.036),pixel*.83),d))*min(vec2(1.),.042/pixel);
      diffuseColor.a *= .78*max(wire.x,wire.y);
      #include <alphatest_fragment>
    `)
 }
}

// The pen origin is on the sand at the centre of its front edge. Local
// X points right, -Z points inward. Walkers and the mascot share no state.
export function aviary(scene,model,shades){
 const net=model.children.find(o=>Number.isFinite(o.userData.aviary_rad));
 if(!net)return null;
 const pen=new T.Group(),egg=new T.Group();
 pen.name='孔雀园';egg.name='奶蛋';
 pen.position.copy(net.position);pen.rotation.y=net.userData.aviary_rad;
 pen.add(egg);scene.add(pen);
 const height=1.26;
 function radius(y){
    const t=2*y/height-1;
    return .477*Math.sqrt(Math.max(0,1-t*t))*(1-.22*t)
 }
 const profile=Array.from({length:37},(_,i)=>{
    const y=height*(1-Math.cos(Math.PI*i/36))*.5;
    return new T.Vector2(radius(y),y)
 });
 const body=new T.Mesh(new T.LatheGeometry(profile,48),new T.MeshStandardMaterial({
    color:0xffcc19,roughness:.43,emissive:0x452000,emissiveIntensity:.24
 }));
 egg.add(body);
 const sphere=new T.SphereGeometry(1,20,12);
 const paint=colour=>new T.MeshStandardMaterial({color:colour,roughness:.45});
 const iris=paint(0x9b9927),pupil=paint(0x151408),glint=new T.MeshBasicMaterial({color:0xfff9e1});
 const eyes=[];
 for(const side of [-1,1]){
    const pivot=new T.Group(),y=.907,x=side*.165;
    pivot.position.set(x,y,Math.sqrt(radius(y)**2-x*x));
    pivot.rotation.set(-.385,side*.443,0,'YXZ');
    eyes.push(pivot);egg.add(pivot);
    for(const [mat,u,v,w,r,h,d] of [[iris,0,0,0,.069,.081,.024],
         [pupil,-side*.002,0,.017,.039,.046,.017],[glint,-.012,.018,.033,.009,.01,.004]]){
       const eye=new T.Mesh(sphere,mat);eye.scale.set(r,h,d);eye.position.set(u,v,w);pivot.add(eye)
    }
 }
 const smile=Array.from({length:13},(_,i)=>{
    const t=i/6-1,x=t*.133,y=.785+.034*t*t;
    return new T.Vector3(x,y,Math.sqrt(radius(y)**2-x*x)+.004)
 });
 egg.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(smile),24,.009,7,false),paint(0x693d14)));
 // Receive local spill from the pen lamps when the rest of campus goes dark.
 egg.traverse(o=>{
    if(o.material?.isMeshStandardMaterial)shades.push([o,o.material,o.material])
 });
 const shade=new T.Mesh(new T.PlaneGeometry(1.45,1.21),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{opacity:{value:.4}},
    vertexShader:'varying vec2 p; void main(){ p=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:'varying vec2 p; uniform float opacity; void main(){gl_FragColor=vec4(.06,.03,.012,opacity*pow(max(0.,1.-dot(p,p)),2.));}'
 }));
 shade.rotation.x=-Math.PI/2;pen.add(shade);
 // Each take-off has its own flight time. Uniform gravity puts both ends
 // exactly on the sand. The short rests include impact and anticipation.
 const hops=[[-1.79,1.24,.69,.32],[.06,1.03,.75,.22],[1.98,1.52,.58,.42],
    [1.17,2.91,.7,.24],[-.91,3.27,.62,.21],[-.28,1.9,.69,.49]];
 const period=hops.reduce((total,[,,flight,rest])=>total+flight+rest,0);
 const view=new T.Sphere(pen.localToWorld(new T.Vector3(0,1.27,-2.13)),3.02);
 return (camera,frustum,section)=>{
    pen.visible=!section&&frustum.intersectsSphere(view);
    if(!pen.visible)return false;
    const time=Date.now()/1000;
    let t=time%period,i=0;
    while(i<hops.length-1&&t>=hops[i][2]+hops[i][3]){
       t-=hops[i][2]+hops[i][3];i++
    }
    const [x,z,flight,rest]=hops[i],[X,Z]=hops[(i+1)%hops.length];
    const f=Math.max(0,(t-rest)/flight),y=8.1*flight*flight*f*(1-f);
    const press=t<rest ? .135*Math.sin(Math.PI*Math.min(1,t/.145))+.09*Math.sin(Math.PI*Math.max(0,1-(rest-t)/.12)) : 0;
    const stretch=1-press+.065*Math.sin(2*Math.PI*f);
    egg.position.set(x+(X-x)*f,y,-z-(Z-z)*f);
    egg.scale.set(1/Math.sqrt(stretch),stretch,1/Math.sqrt(stretch));
    egg.rotation.set(.065*Math.sin(f*Math.PI*2),-.135*egg.position.x+.21*(X-x)*Math.sin(f*Math.PI),-.063*(X-x)*Math.sin(Math.PI*f),'YXZ');
    const blink=Math.min(1,.08+Math.abs(time%3.53-1.4)*13);
    for(const eye of eyes)eye.scale.y=blink;
    shade.position.set(egg.position.x,.007,egg.position.z);
    shade.scale.setScalar(1+.32*y);shade.material.uniforms.opacity=.44/(1+1.9*y);
    return view.center.distanceToSquared(camera.position)<42*42
 }
}
