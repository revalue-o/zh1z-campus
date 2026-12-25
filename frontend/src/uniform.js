import * as T from 'three';

// One atlas per outfit, shared by the full and reduced meshes. Body angle runs
// from the centre back through the front (x=512) and around to the back.
const fabric=new Map();
const {sin,cos,PI,abs}=Math;
const white='#f4f6ff',ink='#18264c',blue='#517fcc',red='#df1037';
const color=hex=>new T.Color(hex);
const shirtY=y=>20+(.8-y)*1000;
const armY=t=>780-190*t;
const legY=y=>1000-y*540;
const legX=t=>8+1008*t;
function atlas(style){
 if(fabric.has(style))return fabric.get(style);
 const polo=style==='polo';
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
 const ctx=canvas.getContext('2d');
 const fill=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
 function line(c,width,...points){
    ctx.strokeStyle=c;ctx.lineWidth=width;ctx.beginPath();
    points.forEach(([x,y])=>ctx.lineTo(x,y));ctx.stroke()
 }
 const band=(c,y,h)=>fill(c,0,y,1024,h);
 band('#fff',0,1024);
 const base=polo?blue:white;
 band(base,5,552);
 if(polo){
    band(white,5,shirtY(.626)-5);
    band(ink,shirtY(.626),5);
    band('#6799e4',shirtY(.621),22);
    band(white,shirtY(.599),17);
    for(const s of [-1,1]){
       fill(blue,512+s*249-16,5,32,187);
       fill(ink,512+s*249-7,5,14,188)
    }
    fill('#becde2',494,42,36,116);
    fill(white,497,42,30,114);
    fill(ink,504,52,6,104);
    fill(blue,516,52,5,104);
    for(const y of [106,137]){
       ctx.fillStyle='white';ctx.beginPath();ctx.arc(512,y,4.1,0,2*PI);ctx.fill()
    }
 }else{
    // Navy over scarlet on the body, reversed on the sleeves.
    for(let x=0;x<1024;x++){
       const a=abs(x-512)/496;
       const y=shirtY(.593-.069*Math.min(1,a*2)+.084*Math.max(0,2*a-1));
       fill(ink,x,y,1,36);fill(red,x,y+35,1,36)
    }
    for(const s of [-1,1]){
       const x=512+s*169;
       line('#b7c6db',7,[x,394],[x+s*26,330]);
       line(white,4,[x,394],[x+s*26,330]);
       line('#ccd3e4',2,[512+s*114,66],[512+s*170,122],[512+s*216,245])
    }
    // Small chest embroidery on the wearer's left.
    ctx.fillStyle=red;ctx.beginPath();ctx.moveTo(574,173);
    ctx.quadraticCurveTo(605,168,611,153);ctx.quadraticCurveTo(614,175,581,180);ctx.fill();
    ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='bold 11px "Microsoft YaHei",sans-serif';
    ctx.fillText('珠海一中',594,194,48);
    fill('#a7b7cc',504,12,16,485);
    fill('#f9fbff',506,12,12,485);
    fill('#bbc5d5',511,12,2,485);
    for(let i=48;i<463;i+=4)fill('#9baac3',509,i,6,1.4);
    fill('#7386a3',507,71,10,18);fill('#e6eef8',509,73,6,13);
    band('#d5deeb',shirtY(.356),28);
    for(let i=0;i<1024;i+=4)fill('#e6edf7',i,shirtY(.356),1,21);
    band(red,shirtY(.335),7)
 }
 for(const s of [-1,1]){
    const x=512+s*258;
    const shade=ctx.createLinearGradient(x-101,0,x+101,0);
    shade.addColorStop(0,'#10284900');shade.addColorStop(.5,'#10284923');shade.addColorStop(1,'#10284900');
    fill(shade,x-101,24,202,466)
 }
 const hem=shirtY(.346);
 if(polo){band('#315b9b',hem,1.6);band('#7da5e4',hem+3,1.6)}
 // Sleeve u=0 is the outside of each arm. Keep the wrist and exposed skin white
 // in the texture so the original gradient and glove colour come through.
 ctx.save();ctx.scale(.31,1);
 const cuff=armY(polo?.425:.079);
 band(white,574,cuff-574);
 if(polo){
    fill(blue,0,575,124,cuff-575);fill(ink,102,575,23,cuff-575);
    band('#bbceea',cuff-7,2);band('#4671b3',cuff-3,3)
 }else{
    band(red,armY(.666),17);band(ink,armY(.666)+17,17);
    band('#c5d1e3',cuff-15,3);band(red,cuff-5,5)
 }
 // The legs use the animated mesh's original bind pose and bone weights.
 band(polo?blue:ink,797,181);
 // Both legs run front-to-back across the outer seam at one quarter turn.
 const seam=legX(.25);
 if(polo)fill(ink,seam-24,797,48,181);
 else{
    fill(white,seam-39,797,35,181);
    fill(red,seam+4,797,41,181)
 }
 band(polo?'#354f94':'#101b37',legY(.057),3);
 band(white,legY(.052),33);
 band('#d5dfec',legY(.015),2);
 band(polo?blue:ink,legY(.009),2);
 ctx.restore();
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 texture.anisotropy=4;
 texture.name='校服-'+style;
 fabric.set(style,texture);
 return texture
}

export function isUniformTexture(map){
 return !!map&&[...fabric.values()].includes(map)
}

// Follow the existing pear profile, including the forward offset of the belly.
// Body, edging, folded collar and lapels are drawn in one extra draw call.
const patterns=new Map();
function cut(style,compact,section){
 const key=style+compact;
 if(patterns.has(key))return patterns.get(key).clone();
 const polo=style==='polo',verts=[],rgb=[],uv=[],faces=[];
 const columns=compact?28:88;
 const rings=Array.from({length:121},(_,i)=>section(.29+i*.0045));
 function point(a,y,depth){
    const k=Math.max(0,Math.min(119.999,(y-.29)/.0045)),j=Math.floor(k);
    const [x,z,d]=rings[j].map((w,i)=>T.MathUtils.lerp(w,rings[j+1][i],k-j));
    return [(x+depth)*sin(a),y,z+(d+depth)*cos(a)]
 }
 function strip(n,rows,sample){
    for(let j=0;j<rows.length;j++)for(let i=0;i<=n;i++){
       const [a,y,d,c,paint]=sample(i/n,rows[j]);
       const k=verts.length/3;
       verts.push(...point(a,y,d));
       rgb.push(c.r,c.g,c.b);
       uv.push(...(paint?[.5+a/PI*496/1024,1-shirtY(y)/1024]:[.5,.008]));
       if(i<n&&j+1<rows.length)faces.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1)
    }
 }
 const hem=polo?.326:.328,top=polo?.746:.766;
 const steps=compact?15:36;
 const rows=[[-.002,-.007],[0,.013],[.004,.017],[.022,.017],[.029,.021]];
 for(let i=1;i<=steps;i++)rows.push([.029+(top-hem-.029)*i/steps,.014]);
 rows.push([top-hem+.002,.001]);
 strip(columns,rows,(u,[h,d])=>{
    const a=PI*(2*u-1),y=hem+h;
    const fold=(.0026*cos(14*a+.45)+.0017*cos(23*a))*Math.max(0,1-h/.17);
    const shading=(.975+fold*13)*(h<.004?.85:1)*(1-.14*T.MathUtils.smoothstep(y,.69,top));
    return [a,y+sin(4*a)*.002,d+fold,new T.Color(shading,shading,shading),true]
 });
 // Collar turns up behind the neck. The front folds down into two points.
 const linen=color(white),shade=color('#b1bfd6'),trim=color(polo?blue:red),dark=color(ink);
 const bands=polo?[[0,shade],[.08,linen],[.69,linen],[.7,trim],[.77,trim],[.78,linen],[1,linen]]:
    [[0,shade],[.1,linen],[.8,linen],[.82,trim],[.91,trim],[.93,linen],[1,linen]];
 strip(columns,bands,(u,[v,c])=>{
    const a=(u-.5)*(2*PI-(polo?.298:.064));
    const y=top-.033+v*(polo?.056:.05)-.011*Math.max(0,-cos(a))**8;
    return [a+PI,y,.019+.005*sin(PI*v),c]
 });
 if(polo)for(const sign of [-1,1]){
    const edges=[[0,shade],[.04,linen],[.095,linen],[.10,dark],[.137,dark],[.14,linen],[.195,linen],[.20,trim],[.26,trim],[.27,linen],[1,linen]];
    strip(compact?12:32,edges,(u,[v,c])=>{
       const k=sign>0?u:1-u;
       const a=.065+k*1.61;
       const low=.688+.035*k-.031*Math.max(0,1-abs(k-.23)/.23);
       const high=.752+.011*Math.min(1,k*2);
       return [sign*(a+.15*(1-v)*(1-k)),T.MathUtils.lerp(low,high,v),.034-.007*v+.006*sin(PI*v),c]
    })
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.setIndex(faces);geo.computeVertexNormals();
 patterns.set(key,geo);
 return geo.clone()
}

export function tailor(torso,root,skin,compact,section){
 const garments=new Map(),limbs=[];
 for(const sign of [-1,1])for(const kind of ['Arm','Leg']){
    const mesh=root.getObjectByName(kind+(sign>0?'L':'R'));
    const {position}=mesh.geometry.attributes;
    const arm=kind==='Arm',n=mesh.geometry.userData.rowStride;
    const rows=position.count/n-1;
    const uv=new T.BufferAttribute(new Float32Array(position.count*2),2);
    for(let i=0;i<position.count;i++){
       const t=Math.floor(i/n)/rows;
       if(arm){
          const side=Math.acos(T.MathUtils.clamp(sign*sin(i%n*2*PI/n),-1,1))/PI;
          uv.setXY(i,.002+side*.305,1-armY(t)/1024)
       }else{
          const turn=i%n/(n-1);
          uv.setXY(i,.31*legX(sign>0?turn:1-turn)/1024,1-legY(position.getY(i))/1024)
       }
    }
    mesh.geometry.setAttribute('uv',uv);
    limbs.push({arm,n,rows,mesh})
 }
 const g=root.getObjectByName('Silhouette').geometry;
 const bodyUV=new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2);
 for(let i=0;i<bodyUV.count;i++)bodyUV.setXY(i,.5,.008);
 g.setAttribute('uv',bodyUV);
 return style=>{
    for(const mesh of garments.values())mesh.visible=false;
    const texture=style?atlas(style):null;
    if(!!skin.map!==!!texture)skin.needsUpdate=true;
    skin.map=texture;
    if(!style)return;
    if(!garments.has(style)){
       const piece=new T.Mesh(cut(style,compact,section),skin);
       piece.name='Uniform-'+style;torso.add(piece);garments.set(style,piece)
    }
    garments.get(style).visible=true;
    const pants=color(style==='polo'?blue:ink);
    const {position,color:bodyColor}=g.attributes;
    for(let i=0;i<position.count;i++)if(position.getY(i)<.46)bodyColor.setXYZ(i,pants.r,pants.g,pants.b);
    for(const {arm,n,rows,mesh} of limbs){
       const attr=mesh.geometry.attributes.color;
       for(let i=0;i<attr.count;i++){
          const t=Math.floor(i/n)/rows;
          if(arm&&t<(style==='polo'?.425:.079))continue;
          const k=arm?1:.96-.25*T.MathUtils.smoothstep(t,.58,.97);
          attr.setXYZ(i,k,k,k)
       }
    }
 }
}
