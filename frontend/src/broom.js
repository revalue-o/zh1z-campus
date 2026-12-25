import * as T from 'three';

// Coordinates are in frog heights, +Z toward the handle. Sweep coloured
// sections into one mesh so a remote broom costs one extra draw call.
export function makeBroom(compact){
 const xyz=[],rgb=[],indices=[];
 function sweep(rows,sides=10){
    let start=xyz.length/3;
    for(let i=0;i<rows.length;i++){
       const [z,y,r,color,x=0,wide=1]=rows[i],c=new T.Color(color);
       for(let j=0;j<sides;j++){
          const a=j*2*Math.PI/sides,k=start+i*sides+j,l=start+i*sides+(j+1)%sides;
          xyz.push(x+Math.cos(a)*r*wide,y+Math.sin(a)*r,z);
          rgb.push(c.r,c.g,c.b);
          if(i)indices.push(k-sides,l-sides,k,k,l-sides,l)
       }
    }
 }
 const wood=0x884320,honey=0xc57737,gold=0xffc04d,light=0xffe492,ink=0x3e211d,jade=0x167777;
 sweep([[-.87,.27,.01,ink],[-.6,.245,.04,wood],[-.23,.24,.031,honey],[.11,.245,.028,wood],
    [.18,.283,.026,honey],[.235,.377,.029,wood],[.27,.399,.027,gold],
    [.35,.392,.029,ink],[.45,.38,.031,wood],[.63,.406,.027,wood],[.86,.412,.023,honey],
    [.94,.43,.031,gold],[.99,.47,.032,light],[1,.5,.003,gold]]);
 // Bound willow bundle with staggered tips, a raised spine and two brass collars.
 sweep([[-1.37,.355,.008,honey],[-1.07,.31,.088,wood,0,1.35],[-.88,.274,.124,honey,0,1.34],
    [-.67,.25,.079,wood],[-.55,.244,.036,ink]]);
 const n=compact?13:27;
 for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,b=Math.sin(a),x=Math.cos(a),t=(i*19%23)/23;
    const c=[0x8b401d,0xcd7530,0xa35022,0xee9a45,0x71371f][i%5],r=compact?.038:.023;
    sweep([[-1.24-t*.28,.38+.12*b+t*.08,.002,c,.19*x],
       [-1.09,.32+.107*b,r*.79,c,.17*x],[-.86,.269+.113*b,r,c,.151*x],
       [-.68,.25+.076*b,r*.78,wood,.076*x],[-.59,.246+.046*b,.005,ink,.047*x]],compact?4:6)
 }
 function ring(z,y,r,w,c){
    sweep([[z-w,y,r*.78,ink],[z-w*.8,y,r,c],[z+w*.78,y,r,c],[z+w,y,r*.78,ink]],14)
 }
 ring(-.627,.248,.089,.065,jade);
 ring(-.685,.25,.103,.017,gold);ring(-.568,.246,.076,.017,light);
 ring(-.47,.241,.048,.018,gold);
 ring(.25,.39,.034,.012,gold);ring(.393,.388,.035,.012,light);
 ring(.49,.388,.045,.025,gold);ring(.81,.412,.036,.022,gold);
 sweep([[.5,.389,.033,ink],[.61,.402,.034,jade],[.79,.412,.033,ink]]);
 sweep([[.88,.429,.006,jade],[.922,.475,.043,0x48ffdf],[.953,.516,.002,0xc9ffed]],6);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setIndex(indices);g.computeVertexNormals();
 const broom=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.68,emissive:0x321806}));
 broom.name='金穗扫帚';
 if(!compact){
    const points=new Float32Array(3*32),trail=new T.BufferGeometry();
    const attr=new T.BufferAttribute(points,3);
    trail.setAttribute('position',attr);
    const glow=new T.PointsMaterial({size:.047,color:0xffe5a0,transparent:true,depthWrite:false});
    glow.onBeforeCompile=shader=>{
       shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec2 uv=abs(2.*gl_PointCoord-1.);
          float crossRadius=pow(uv.x,.6)+pow(uv.y,.6);
          diffuseColor.a*=1.-smoothstep(.54,1.17,crossRadius);
          #include <opaque_fragment>`)
    };
    const sparks=new T.Points(trail,glow);
    sparks.frustumCulled=false;broom.add(sparks);
    broom.animate=(time,speed)=>{
       sparks.visible=speed>.14;
       if(!sparks.visible)return;
       sparks.material.opacity=.5+.48*speed;
       for(let i=0;i<points.length/3;i++){
          const u=(time*1.7+i*.618)%1,a=i*19+u*2,r=.06+.16*u;
          attr.setXYZ(i,r*Math.sin(a),.38+Math.cos(a)*r+u*.1,-1.16-u*(.45+speed*1.22))
       }
       attr.needsUpdate=true
    }
 }
 return broom
}
