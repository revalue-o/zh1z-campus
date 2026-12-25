// Web presentation only. Never rename a GLB node or use a caption as a route key.
const aliases={
 '立德楼①':'教学楼1栋','立德楼②':'教学楼2栋','立德楼③':'教学楼3栋',
 '尚德楼③':'教学楼4栋','尚德楼②':'实验楼3栋','尚德楼①':'实验楼2栋',
 '格致楼③':'实验楼1栋','格致楼②':'行政楼','格致楼①':'行政楼',
 '厚德楼①':'高三楼','厚德楼②':'高三楼对面',
 '至诚楼':'男生一栋宿舍','至明楼':'男生二栋宿舍','至贤楼':'男生三栋宿舍',
 '至善楼':'女生四栋宿舍','至美楼':'女生五栋、六栋宿舍',
 '鸿德楼':'教师公寓一','雁德楼':'教师公寓二',
 '笃行楼':'新楼','一饭堂':'一饭','二饭堂':'二饭',
 '格致楼':'行政楼','厚德楼':'高三楼','立德楼':'教学楼','尚德楼':'实验楼',
 '田径场':'运动场','学生综合活动中心':'艺体楼'
};
const match=new RegExp(Object.keys(aliases).sort((a,b)=>b.length-a.length).join('|'),'g');
export function campusName(text){
 return text.replace('艺体楼 · 学生综合活动中心','艺体楼')
    .replace('一饭外梯','一饭堂外梯').replace('二饭绿棚','二饭堂绿棚')
    .replace(/楼\s+([①②③])/g,'楼$1')
    .replace(match,(key,index,s)=>s[index+key.length]==='（'?key:key+'（'+aliases[key]+'）')
}
export const girlsSouth='至美楼（女生五栋宿舍）',girlsNorth='至美楼（女生六栋宿舍）';
export const girlsWing=y=>y<105?girlsSouth:girlsNorth;
export function mapLabels(labels){
 return labels.flatMap(l=>l.name==='至美楼'?[
    {...l,name:girlsNorth,x:-139,y:130},
    {...l,name:girlsSouth,x:-153,y:83}
 ]:[{...l,name:campusName(l.name)}])
}
