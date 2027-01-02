const fs=require('fs'),path=require('path'),z=require('zlib');
const esbuild=require('../work/node_modules/esbuild');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const html=read('template.html')
  .replace('initial-scale=1"', 'initial-scale=1,viewport-fit=cover"')
  .replace('</style>',()=>read('mobile.css')+'\n'+read('drive.css')+'\n'+read('instant.css')+'\n</style>')
  .replace('<!-- instant -->',()=>read('instant.html'));
const ways=JSON.parse(read('site.json')).ways;
const bend=JSON.parse(read('ground.json')).theaterBend;
if(bend)ways[19].points.splice(-8,4,...bend);
const plan={walls:Object.values(ways).filter(v=>v.tags.building).map(v=>v.points),roads:[18,19,20,23,190,193,216,226,231,70].map(k=>ways[k].points)};
// Embed only the optional local voice clip. No requests to a third-party host.
const voiceFile=path.join(__dirname,'../local_assets/niulai/mama.mp3');
const voice=fs.existsSync(voiceFile)?fs.readFileSync(voiceFile,'base64'):'';
const crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hash=b=>sha(b).slice(0,16);
const birdFiles={},animalData=new Map();
for(const level of ['mid','low']){
 const raw=fs.readFileSync(path.join(__dirname,'../assets/peacock/peacock_'+level+'.glb'));
 const name='campus-'+hash(raw)+'.glb';
 birdFiles[level]='/'+name;animalData.set(name,raw)
}
const gtFiles={};
for(const [key,file] of [['full','continental_gt'],['low','continental_gt_low']]){
 const raw=fs.readFileSync(path.join(__dirname,'../assets/continental_gt/'+file+'.glb'));
 const name='campus-'+hash(raw)+'.glb';
 gtFiles[key]='/'+name;animalData.set(name,raw)
}
const tabby=fs.readFileSync(path.join(__dirname,'../assets/tabby/tabby.glb'));
const tabbyFile='campus-'+hash(tabby)+'.glb';
const cats={routes:JSON.parse(read('../assets/tabby/cat_routes.json')),url:'/'+tabbyFile};
animalData.set(tabbyFile,tabby);
const spec=JSON.parse(read('campus-spec.json'));
const model=fs.readFileSync(path.join(__dirname,'../output',spec.geometry));
const winterFiles=require('./snow.cjs')(model);
const js=esbuild.buildSync({
 entryPoints:[path.join(__dirname,'viewer.js')],nodePaths:[path.join(__dirname,'../work/node_modules')],
 bundle:true,minify:true,write:false,charset:'utf8',legalComments:'inline',loader:{'.webp':'dataurl','.wav':'binary'},
 define:{campusGT:JSON.stringify(gtFiles),winterFiles:JSON.stringify(winterFiles),campusCats:JSON.stringify(cats),campusBirdFiles:JSON.stringify(birdFiles),niulaiVoice:JSON.stringify(voice),campusPlan:JSON.stringify(plan),border:JSON.stringify(JSON.parse(read('site.json')).ways['34'].points)}
}).outputFiles[0].text;
const expected=require('../assets/campus.map.json');
const data=require('./map-export.cjs').mapExport(model);
require('node:assert/strict').deepEqual(data,expected,
  '地图与清单不一致，请核对地图数据。确认改动后参考 README 更新清单。');
const packed=fs.readFileSync(path.join(__dirname,'../output/campus.glb.gz'));
if(sha(packed)!==require('../assets/map.lock.json').sha256)throw Error('请用 start.py 重新准备地图');
const dir=path.join(__dirname,'../output/site');
fs.mkdirSync(dir,{recursive:true});
const license=read('../work/node_modules/three/LICENSE')+'\n'+read('../work/node_modules/three-mesh-bvh/LICENSE')+'\n'+read('../work/node_modules/meshoptimizer/LICENSE.md');
const script=Buffer.from(js+'\n/* '+license+' */\n');
const sceneFile='campus-'+hash(model)+'.glb',appFile='tour-'+hash(script)+'.js';
const page=html.replace('<script id="asset" type="application/octet-stream">__DATA__</script>','')
     .replace('</style>',()=>read('football.css')+'\n'+read('quality.css')+'\n'+read('exam.css')+'\n</style>')
     .replace('<body>','<body data-start="frog" data-live="2" data-sport="local">')
     .replace('id="whole">全校步行','id="whole">奶娃漫游')
     .replace('<div id="cover">','<div id="cover" data-model="/'+sceneFile+'" data-bytes="'+model.length+'" data-crc="'+packed.readUInt32LE(packed.length-8)+'">')
     .replace('<script>__BUNDLE__</script>','<script defer src="/'+appFile+'"></script>');
for(const [name,raw] of animalData)fs.writeFileSync(path.join(dir,name+'.gz'),z.gzipSync(raw));
fs.writeFileSync(path.join(dir,sceneFile+'.gz'),packed);
fs.writeFileSync(path.join(dir,appFile+'.gz'),z.gzipSync(script));
fs.writeFileSync(path.join(dir,'index.html'),page);
console.log('Local build',sceneFile,appFile);
