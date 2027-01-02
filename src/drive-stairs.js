// V1.71 outdoor stair dimensions in the north campus frame (metres).
// Only these flights get a continuous tyre contact surface. The original
// tread meshes remain the source of ground contact and obstruction checks.
const angle=Math.atan2(.392,.92),c=Math.cos(angle),s=Math.sin(angle);
export const north=(u,v,y)=>[-94+c*u-s*v,182+s*u+c*v,y];
const flights=[
 // first riser, last riser, lower and upper landings, clear horizontal spans
 [12.94,17.17,.055,2.15,[[-9.23,-4.14],[-3.05,3.05],[4.14,9.23]]],
 [45.85,47.21,2.16,2.94,[[-21.7,9.42]]],
 [73.99,76.4,2.96,4.045,[[-12.52,-2.91],[1.51,9.27]]],
 [87.44,94.95,4.045,6.615,[[-12.83,-7.4],[-3.54,5.54]]]
];
export function flightAt(x,z,height){
 if(z> -158||z< -303||x> -56||x< -168)return null;
 const u=(x+94)*c-(z+182)*s,v=-(z+182)*c-(x+94)*s;
 for(const f of flights){
    if(v<f[0]-3.1||v>f[1]+3.1||height<f[2]-.36||height>f[3]+.36)continue;
    for(const [l,r] of f[4])if(u>=l&&u<=r)return f
 }
 return null
}
export function ramp(f,x,z){
 const v=-(z+182)*c-(x+94)*s;
 // Run the tyre envelope just above the stair noses. Round both joins
 // across a contact patch instead of snapping to a new pitch each tread.
 const start=f[0]-.31,finish=f[1]+.018;
 const ease=d=>d<-.18?0:d>.18?d:(d+.18)**2/.72;
 return f[2]+(f[3]-f[2])*(ease(v-start)-ease(v-finish))/(finish-start)
}
export const driveStarts={
 gtUp:['高三楼 · 三拱门上行',0,8.6,.055,1],
 gtDown:['高三楼 · 三拱门下行',0,25,2.18,-1],
 gtGymUp:['展翼双梯 · 上行',-9.8,67,2.96,1],
 gtGymDown:['体育馆平台 · 下行',-9.8,101,6.615,-1]
};
