// GPU-synced benchmark across standard Zhuhai No.1 High School views.
// Usage: node work/bench.cjs [--frames N] [--json] [--shots]
const {chromium}=require('playwright-core');
const esbuild=require('esbuild');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:pause}=require('node:timers/promises');

const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const origin='http://127.0.0.1:18784';
const args=process.argv.slice(2);
const jsonOut=args.includes('--json');
const saveShots=args.includes('--shots');
const framesIdx=args.indexOf('--frames');
const frames=framesIdx>=0?Math.max(1,parseInt(args[framesIdx+1],10)||15):15;

const VIEWS=[
 {name:'plaza-day',url:'/#frog'},
 {name:'plaza-night',url:'/#night'},
 {name:'pond-day',url:'/#pondWalk'},
 {name:'tennis-day',url:'/#tennisGate'}
];

const hooks=`
document.body.removeAttribute('data-live');
window.__campusBench={
  measure(n=15){
    const gl=webgl.getContext(),px=new Uint8Array(4),ms=[];
    for(let i=0;i<3;i++)redraw(true);
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
    for(let i=0;i<n;i++){
      const t0=performance.now();
      redraw(true);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
      ms.push(performance.now()-t0);
    }
    ms.sort((a,b)=>a-b);
    const info=webgl.info.render;
    return {
      ms:+ms[n>>1].toFixed(2),
      p90:+ms[Math.floor((n-1)*.9)].toFixed(2),
      calls:info.calls,
      triangles:info.triangles,
      pixels:[webgl.domElement.width,webgl.domElement.height],
      glError:gl.getError()
    };
  }
};
`;

async function buildBenchBundle(){
 const ways=JSON.parse(read('src/site.json')).ways;
 const bend=JSON.parse(read('src/ground.json')).theaterBend;
 if(bend)ways[19].points.splice(-8,4,...bend);
 const plan={
  walls:Object.values(ways).filter(v=>v.tags.building).map(v=>v.points),
  roads:[18,19,20,23,190,193,216,226,231,70].map(k=>ways[k].points)
 };
 const result=await esbuild.build({
  entryPoints:[path.join(root,'src/viewer.js')],
  nodePaths:[path.join(__dirname,'node_modules')],
  bundle:true,minify:true,write:false,charset:'utf8',
  define:{niulaiVoice:'""',campusPlan:JSON.stringify(plan),border:JSON.stringify(ways['34'].points)},
  plugins:[{name:'bench-inject',setup(build){
   build.onLoad({filter:/[\\/]viewer\.js$/},a=>{
    const source=fs.readFileSync(a.path,'utf8');
    const contents=source.replace('start().catch',hooks+'\nstart().catch');
    assert.ok(contents.includes('window.__campusBench'));
    return {contents,loader:'js'};
   });
  }}]
 });
 return result.outputFiles[0].text;
}

async function isUp(){
 try{const r=await fetch(origin+'/',{method:'HEAD'});return r.ok}catch{return false}
}

async function ensureServer(){
 if(await isUp())return null;
 const py=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
 const proc=spawn(py,['-B','online/preview.py'],{cwd:root,stdio:'ignore'});
 for(let i=0;i<80;i++){
  if(proc.exitCode!==null)throw Error('Local preview server exited unexpectedly');
  if(await isUp())return proc;
  await pause(100);
 }
 proc.kill();
 throw Error('Timed out waiting for local preview server');
}

async function main(){
 const script=await buildBenchBundle();
 const server=await ensureServer();
 const browser=await chromium.launch({
  channel:process.env.BROWSER_CHANNEL||'chrome',
  args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']
 });
 const shotDir=path.join(root,'output/bench');
 if(saveShots)fs.mkdirSync(shotDir,{recursive:true});
 const errors=[],external=[],results=[];
 try{
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{
   if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))external.push(r.url());
  });
  await page.route(/\/tour-[a-f0-9]{16}\.js$/,route=>route.fulfill({contentType:'application/javascript',body:script}));
  for(const view of VIEWS){
   await page.goto(origin+view.url,{timeout:90000});
   await page.waitForSelector('#cover',{state:'detached',timeout:90000});
   await pause(300);
   const metrics=await page.evaluate(n=>window.__campusBench.measure(n),frames);
   assert.equal(metrics.glError,0,'Non-zero WebGL error in '+view.name);
   if(saveShots){
    await page.screenshot({path:path.join(shotDir,view.name+'.png'),animations:'disabled'});
   }
   results.push({view:view.name,...metrics});
  }
  await context.close();
  assert.deepEqual(errors,[],'Console/page errors: '+JSON.stringify(errors));
  assert.deepEqual(external,[],'External requests: '+JSON.stringify(external));
  if(jsonOut){
   console.log(JSON.stringify({frames,results},null,2));
  }else{
   console.log('View            | ms (med) | p90 (ms) | Calls | Triangles | Pixels    | GL');
   console.log('----------------|----------|----------|-------|-----------|-----------|---');
   for(const r of results){
    console.log(
     `${r.view.padEnd(15)} | ${String(r.ms).padStart(8)} | ${String(r.p90).padStart(8)} | ${String(r.calls).padStart(5)} | ${String(r.triangles).padStart(9)} | ${(r.pixels[0]+'x'+r.pixels[1]).padEnd(9)} | ${r.glError}`
    );
   }
  }
 }finally{
  await browser.close();
  server?.kill();
 }
}

main().catch(e=>{console.error(e);process.exitCode=1});
