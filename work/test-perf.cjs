// Unit and Playwright E2E checks for performance optimizations, adaptive quality caps,
// WebGL context recovery, map fetch retry, and offscreen minimap cache.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {setTimeout:pause}=require('node:timers/promises');
const esbuild=require('esbuild');
const {chromium}=require('playwright-core');

const root=path.resolve(__dirname,'..');
const origin='http://127.0.0.1:18784';

function loadCjs(rel){
 const file=path.join(root,rel);
 const code=esbuild.transformSync(fs.readFileSync(file,'utf8'),{format:'cjs',loader:'js'}).code;
 return Function('require','module','exports',code+';return module.exports')(require,{exports:{}},{});
}

async function testMapRetryUnit(){
 const {fetchWithRetry}=loadCjs('src/map-cache.js');
 const glb=new Uint8Array(16);
 const view=new DataView(glb.buffer);
 view.setUint32(0,0x46546c67,true);
 view.setUint32(4,2,true);
 view.setUint32(8,glb.byteLength,true);
 const streamOf=bytes=>new ReadableStream({start(c){c.enqueue(bytes);c.close()}});

 let calls=0;
 const notes=[];
 const okBuf=await fetchWithRetry('/campus.glb',glb.byteLength,msg=>notes.push(msg),{
  maxAttempts:3,
  baseDelayMs:1,
  sleep:async()=>{},
  fetchImpl:async()=>{
   calls++;
   if(calls===1)throw new TypeError('network down');
   if(calls===2)return {ok:false,status:503};
   return {ok:true,status:200,body:streamOf(glb)};
  }
 });
 assert.equal(calls,3);
 assert.equal(okBuf.byteLength,glb.byteLength);
 assert.ok(notes.some(n=>n.includes('2/3')),'Expected retry 2/3 notice');
 assert.ok(notes.some(n=>n.includes('3/3')),'Expected retry 3/3 notice');

 let calls404=0;
 await assert.rejects(()=>fetchWithRetry('/missing.glb',16,()=>{},{
  maxAttempts:3,
  baseDelayMs:1,
  sleep:async()=>{},
  fetchImpl:async()=>{calls404++;return {ok:false,status:404}}
 }),/Model HTTP 404/);
 assert.equal(calls404,1,'HTTP 404 must not retry');

 let callsInvalid=0;
 const badGlb=new Uint8Array(16);
 await assert.rejects(()=>fetchWithRetry('/bad.glb',badGlb.byteLength,()=>{},{
  maxAttempts:3,
  baseDelayMs:1,
  sleep:async()=>{},
  fetchImpl:async()=>{callsInvalid++;return {ok:true,status:200,body:streamOf(badGlb)}}
 }),/Invalid GLB/);
 assert.equal(callsInvalid,1,'Invalid GLB must not retry');

 console.log('PASS unit: map-cache fetchWithRetry');
}

async function testBrowserE2E(){
 const py=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
 const proc=spawn(py,['-B','online/preview.py'],{cwd:root,stdio:'ignore'});
 let browser;
 try{
  let ready=false;
  for(let i=0;i<80;i++){
   if(proc.exitCode!==null)throw Error('Preview server exited');
   try{if((await fetch(origin+'/',{method:'HEAD'})).ok){ready=true;break}}catch{}
   await pause(100);
  }
  assert.ok(ready,'Preview server did not start');
  browser=await chromium.launch({
   channel:process.env.BROWSER_CHANNEL||'chrome',
   args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']
  });

  // Desktop E2E
  const desktopCtx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const page=await desktopCtx.newPage();
  page.setDefaultTimeout(60000);
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))external.push(r.url())});

  const t0=Date.now();
  const mark=msg=>console.log(`[e2e +${((Date.now()-t0)/1000).toFixed(1)}s] ${msg}`);
  await page.goto(origin+'/#frog',{timeout:90000});
  await page.waitForSelector('#cover',{state:'detached',timeout:90000});
  await pause(400);
  mark('desktop loaded');

  // Test section slicing still works after cross-object spatial batching
  await page.evaluate(()=>document.getElementById('walkFloor').click());
  await page.waitForSelector('body.section #slice');
  await page.evaluate(()=>document.getElementById('back').click());
  await page.waitForFunction(()=>!document.body.classList.contains('section'));
  mark('section slicing ok');

  // Test quality presets and persistence
  await page.evaluate(()=>document.getElementById('meter').click());
  await page.waitForSelector('#perfPanel:not([hidden])');
  for(const q of ['low','medium','high','auto']){
   await page.selectOption('#qualityMode',q);
   assert.equal(await page.evaluate(()=>localStorage.getItem('zhyz.quality.v1')),q);
  }

  // Test pixel cap at 1920x1080 and 3840x2160 (4K regression check for Codex P2 #1)
  await page.selectOption('#qualityMode','low');
  await page.setViewportSize({width:1920,height:1080});
  await pause(150);
  const px1080=await page.evaluate(()=>{const c=document.querySelector('#stage canvas');return c.width*c.height});
  assert.ok(px1080<=1250000,'Low quality exceeded pixel cap at 1920x1080: '+px1080);

  await page.setViewportSize({width:3840,height:2160});
  await pause(150);
  const px4k=await page.evaluate(()=>{const c=document.querySelector('#stage canvas');return c.width*c.height});
  assert.ok(px4k<=1250000,'Low quality exceeded pixel cap at 3840x2160: '+px4k);
  await page.setViewportSize({width:1280,height:720});
  mark(`quality caps ok (low@1080p px=${px1080}, low@4K px=${px4k})`);

  await page.reload({timeout:90000});
  await page.waitForSelector('#cover',{state:'detached',timeout:90000});
  assert.equal(await page.inputValue('#qualityMode'),'low');
  mark('quality persistence ok');

  // Test WebGL context lost / restored recovery overlay
  const prevented=await page.evaluate(()=>{
   const c=document.querySelector('#stage canvas');
   const ev=new Event('webglcontextlost',{cancelable:true});
   c.dispatchEvent(ev);
   return ev.defaultPrevented;
  });
  assert.equal(prevented,true,'webglcontextlost must call preventDefault()');
  assert.equal(await page.isVisible('#contextLost'),true);
  await page.evaluate(()=>document.querySelector('#stage canvas').dispatchEvent(new Event('webglcontextrestored')));
  assert.equal(await page.isHidden('#contextLost'),true);
  mark('webglcontextlost recovery ok');

  // Test offscreen-cached minimap rendering
  await page.evaluate(()=>document.getElementById('openNav').click());
  await page.waitForSelector('#tourBox:not([hidden])');
  const painted=await page.evaluate(()=>{
   const m=document.getElementById('tourMap');
   const d=m.getContext('2d').getImageData(0,0,m.width,m.height).data;
   let nonZero=0;
   for(let i=3;i<d.length;i+=40)if(d[i]>0)nonZero++;
   return nonZero;
  });
  assert.ok(painted>50,'Expected #tourMap to contain painted pixels, got '+painted);
  mark('minimap cache ok ('+painted+' samples)');

  // Test #reloadLow overrides ?quality=high query param (regression check for Codex P2 #2)
  await page.goto(origin+'/?quality=high#frog',{timeout:90000});
  await page.waitForSelector('#cover',{state:'detached',timeout:90000});
  assert.equal(await page.inputValue('#qualityMode'),'high');
  await page.evaluate(()=>{
   const c=document.querySelector('#stage canvas');
   c.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  });
  await page.waitForSelector('#contextLost:not([hidden])');
  await Promise.all([
   page.waitForURL(u=>u.searchParams.get('quality')==='low',{timeout:60000}),
   page.click('#reloadLow')
  ]);
  await page.waitForSelector('#cover',{state:'detached',timeout:90000});
  assert.equal(await page.inputValue('#qualityMode'),'low');
  mark('reloadLow query override ok');

  await desktopCtx.close();

  // Mobile E2E: verify quality selector moved into touch menu
  const mobileCtx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const mpage=await mobileCtx.newPage();
  mpage.setDefaultTimeout(60000);
  mpage.on('pageerror',e=>errors.push('mobile:'+e.message));
  mpage.on('console',m=>{if(m.type()==='error')errors.push('mobile:'+m.text())});
  mpage.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))external.push('mobile:'+r.url())});
  await mpage.goto(origin+'/#frog',{timeout:90000});
  await mpage.waitForSelector('#cover',{state:'detached',timeout:90000});
  const inTouchMenu=await mpage.evaluate(()=>!!document.querySelector('#touchMenu #qualitySetting'));
  assert.equal(inTouchMenu,true,'Expected #qualitySetting inside #touchMenu on mobile');
  await mpage.evaluate(()=>document.getElementById('touchMore').click());
  await mpage.waitForSelector('#touchMenu:not([hidden])');
  await mpage.selectOption('#qualityMode','low');
  assert.equal(await mpage.evaluate(()=>localStorage.getItem('zhyz.quality.v1')),'low');
  await mobileCtx.close();
  mark('mobile touchMenu quality selector ok');

  assert.deepEqual(errors,[],'Console/page errors: '+JSON.stringify(errors));
  assert.deepEqual(external,[],'External requests: '+JSON.stringify(external));
  console.log('PASS e2e: desktop & mobile performance controls, pixel caps, recovery & minimap cache');
 }finally{
  await browser?.close();
  proc.kill();
 }
}

async function main(){
 await testMapRetryUnit();
 await testBrowserE2E();
}

main().catch(e=>{console.error(e);process.exitCode=1});
