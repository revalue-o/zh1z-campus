// Run after start.py --build. Uses only a new loopback room.
const {chromium,devices}=require('playwright-core');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const {once}=require('node:events');
const {createServer}=require('node:net');
const base='http://127.0.0.1:18784/';
async function testCameraStick(phone){
   const stick=phone.locator('#instantStick'),frame=phone.locator('#instantFrame');
   async function checkControls(){
     const bar=await phone.locator('#miniBottom').boundingBox();
     const shutter=await phone.locator('#miniShoot').boundingBox();
     assert(Math.abs(shutter.x+shutter.width/2-phone.viewportSize().width/2)<1,'centered shutter');
     const joystick=await stick.boundingBox();
     assert(joystick.y+joystick.height<=bar.y);
     const zones=await phone.locator('#zones').boundingBox(),display=await phone.locator('#miniDisplay').boundingBox();
     assert(zones.x>=0&&zones.x+zones.width<=shutter.x);
     assert(display.x>=shutter.x+shutter.width&&display.x+display.width<=phone.viewportSize().width);
     const menu=await phone.locator('#miniRight').boundingBox();
     if(menu){
       assert(menu.x>=joystick.x+joystick.width&&menu.y+menu.height<=bar.y);
     }
     const up=await phone.locator('#miniUp').boundingBox(),down=await phone.locator('#miniDown').boundingBox();
     const view=await frame.boundingBox();
     assert(up.x>=phone.viewportSize().width/2&&up.x===down.x);
     assert(up.y+up.height<down.y&&down.y+down.height<=bar.y);
     assert(up.x>=view.x+view.width||up.y>=view.y+view.height+19.9)
   }
   await checkControls();
   assert(await phone.isHidden('#miniRight'));
   await phone.tap('#miniDisplay');
   await phone.tap('#miniSelf');
   assert.equal(await phone.isChecked('#miniSelf'),false);
   await phone.tap('#miniSelf');
   await phone.tap('#zoneNear');
   assert(await phone.isHidden('#miniRight'));
   await phone.tap('#miniDisplay');
   const ids=phone.locator('#miniIds');
   assert.equal(await ids.isChecked(),true);
   await ids.tap();
   assert.equal(await ids.isChecked(),false);
   await phone.tap('#miniOthers');
   assert(await ids.isHidden());
   await checkControls();
   await phone.tap('#miniOthers');
   assert(await ids.isVisible());
   assert.equal(await ids.isChecked(),false);
   await phone.tap('#miniOthers');
   await phone.tap('#miniDisplay');
   const box=await stick.boundingBox(),view=await frame.boundingBox();
   assert(box.x+box.width<view.x);
   const session=await phone.context().newCDPSession(phone);
   const touch=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
   const thumb={id:1,x:box.x+box.width/2,y:box.y+box.height/2};
   const right={...thumb,x:thumb.x+box.width*.2};
   const look={id:2,x:view.x+view.width/2,y:view.y+view.height/2};
   const up=await phone.locator('#miniUp').boundingBox();
   const lift={id:3,x:up.x+up.width/2,y:up.y+up.height/2};
   const before=await frame.screenshot();
   await touch('touchStart',thumb);
   await touch('touchMove',right);
   await phone.waitForSelector('#instantStick.pushed');
   await touch('touchStart',right,lift);
   await pause(160);
   await touch('touchStart',right,lift,look);
   await touch('touchMove',right,lift,{...look,x:look.x+32});
   await touch('touchEnd');
   assert(!await stick.evaluate(s=>s.classList.contains('pushed')));
   assert(!before.equals(await frame.screenshot()));
   await touch('touchStart',thumb);
   await touch('touchMove',right);
   await touch('touchStart',right,lift);
   await phone.setViewportSize({width:390,height:844});
   await phone.waitForSelector('#instantStick:not(.pushed)');
   await touch('touchCancel');
   await session.detach();
   const portrait=await stick.boundingBox(),photo=await frame.boundingBox();
   assert(portrait.y>=photo.y+photo.height);
   await checkControls();
   await phone.tap('#miniDown');
   await phone.tap('#miniDisplay');
   await phone.tap('#miniOthers');
   await checkControls();
   assert(await ids.isVisible());
   await phone.tap('#miniOthers');
   await checkControls();
   assert(await stick.isVisible());
   await phone.setViewportSize({width:844,height:390});
   await phone.waitForSelector('#instant:not(.stacked)');
   // Wait for the rotated frame to reach the compositor before the next tap.
   assert.deepEqual((await frame.boundingBox()).width,view.width);
   await frame.screenshot();
   assert.equal(await phone.getAttribute('#zoneNear','aria-pressed'),'true');
   assert.equal(await phone.isChecked('#miniOthers'),false)
}
async function testPhonePreview(phone){
   const unexpected=[];
   const onDownload=()=>unexpected.push('download'),onPopup=()=>unexpected.push('popup');
   const onNavigate=frame=>unexpected.push(frame.url());
   phone.on('download',onDownload);
   phone.on('popup',onPopup);
   phone.on('framenavigated',onNavigate);
   const camera=await phone.waitForSelector('#instant[open]');
   const hint=phone.locator('#instantPreview form span');
   let photo;
   for(const button of ['#miniShoot','#instantView','#miniShoot']){
     await phone.tap(button);
     if(!photo){
       await phone.waitForSelector('#printCard.active');
       assert(await phone.locator('#printCard').evaluate(card=>
         card.getAnimations().some(a=>a.animationName==='eject')))
     }
     await phone.waitForSelector('#instantPreview[open]');
     assert.equal(await phone.locator('#instantPreview').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
     assert(await phone.isHidden('#printStage'));
     if(button==='#miniShoot'){
       assert(await hint.isHidden());
       assert(await phone.locator('#previewPaper').evaluate(paper=>
         paper.getAnimations({subtree:true}).some(a=>a.animationName==='developTone')))
     }else assert(await hint.isVisible());
     await hint.waitFor();
     const src=await phone.locator('#instantImage').evaluate(async img=>{
       await img.decode();
       const allowed=img.dispatchEvent(new Event('contextmenu',{bubbles:true,cancelable:true}));
       return allowed&&img.src
     });
     assert.match(src,/^blob:/);
     assert.equal(src===photo,button==='#instantView');
     photo=src;
     assert.equal(await phone.getAttribute('#instantSave','href'),null);
     await phone.tap('#instantPreview form button');
     assert(await phone.isHidden('#instantPreview'));
     assert(await phone.isHidden('#instantSave'));
     assert(await phone.isHidden('#downloadHint'));
     assert(await phone.isVisible('#instantView'));
     assert(await camera.evaluate(node=>node.isConnected&&node.open));
     assert.equal(await phone.getAttribute('#zoneNear','aria-pressed'),'true');
     await phone.emulateMedia({reducedMotion:'reduce'})
   }
   await phone.emulateMedia({reducedMotion:'no-preference'});
   phone.off('download',onDownload);
   phone.off('popup',onPopup);
   phone.off('framenavigated',onNavigate);
   assert.deepEqual(unexpected,[])
}
async function testApplePreview(browser){
   const phone=await browser.newPage({...devices['iPhone 13'],deviceScaleFactor:1});
   await phone.goto(base);
   await phone.waitForSelector('#cover',{state:'detached',timeout:90000});
   await phone.tap('#touchBar #instantOpen');
   await phone.tap('#zoneNear');
   await testPhonePreview(phone);
   await phone.tap('#miniBack');
   assert.equal(await phone.getAttribute('#instantImage','src'),null);
   assert(await phone.isVisible('#touchMore'));
   await phone.close()
}
async function testInstant(desktop,phone){
   await desktop.emulateMedia({reducedMotion:'reduce'});
   await desktop.click('#chatBtn');
   await desktop.locator('#words').pressSequentially('i 120j');
   assert(await desktop.isHidden('#instant'));
   await desktop.fill('#words','');
   await desktop.click('#closeLive');
   await desktop.keyboard.press('i');
   await desktop.waitForSelector('#instant[open]');
   assert(await desktop.isHidden('#instantStick'));
   assert(await desktop.isHidden('#instantAltitude'));
   const frame=desktop.locator('#instantFrame');
   for(const key of ['e','q']){
     const before=await frame.screenshot();
     await desktop.keyboard.down(key);
     await pause(180);
     await desktop.keyboard.up(key);
     assert(!before.equals(await frame.screenshot()),key)
   }
   await desktop.keyboard.press('Escape');
   await desktop.waitForSelector('#instant',{state:'hidden'});
   await desktop.keyboard.press('i');
   await desktop.waitForSelector('#instant[open]');
   for(const key of ['2','b','h','j','f'])await desktop.keyboard.press(key);
   assert(await desktop.isVisible('#miniShoot'));
   assert(await desktop.isEnabled('#miniShoot'));
   assert.equal(await desktop.getAttribute('#zoneFar','aria-pressed'),'true');
   assert.equal(await desktop.isChecked('#miniOthers'),true);
   assert.equal(await desktop.locator('body.riding').count(),0);
   await desktop.click('#zoneNear');
   await desktop.keyboard.press('1');
   assert.equal(await desktop.getAttribute('#zoneNear','aria-pressed'),'true');
   await desktop.click('#miniDisplay');
   await desktop.keyboard.press('Escape');
   await desktop.waitForSelector('#miniRight',{state:'hidden'});
   assert(await desktop.isVisible('#instant'));
   await desktop.click('#miniDisplay');
   const names=desktop.getByRole('switch',{name:'显示昵称'});
   assert(await names.isChecked());
   await names.press('Space');
   assert(!await names.isChecked());
   assert(await desktop.isEnabled('#miniShoot'));
   await desktop.click('#miniOthers');
   assert.equal(await desktop.isChecked('#miniOthers'),false);
   const download=desktop.waitForEvent('download');
   await desktop.click('#zoneFar');
   await desktop.keyboard.press('Space');
   assert(await desktop.isDisabled('#miniShoot'));
   assert.equal(await desktop.textContent('#instantStatus'),'');
   assert(await desktop.isHidden('#instantSave'));
   const file=await download;
   assert.equal(await desktop.innerText('#downloadHint'),'没有自动下载？');
   assert.equal((await desktop.innerText('#instantSave')).trim(),'手动下载');
   assert.match(file.suggestedFilename(),/^Campus-instant-\d{8}-\d{6}\.png$/);
   assert.equal(await file.failure(),null);
   // Decode the actual export, verify its border and compare against the
   // developed image at several heights to catch blank or upside-down shots.
   const valid=await desktop.evaluate(async()=>{
     const image=await createImageBitmap(await (await fetch(document.querySelector('#instantSave').href)).blob());
     const canvas=document.createElement('canvas');
     canvas.width=image.width;canvas.height=image.height;
     const ctx=canvas.getContext('2d'),print=document.querySelector('#printPhoto');
     ctx.drawImage(image,0,0);
     const mm=image.width/54;
     if(image.height!==86*mm||print.width!==46*mm||print.height!==62*mm)return false;
     if(ctx.getImageData(2*mm,2*mm,1,1).data[0]<230)return false;
     const data=ctx.getImageData(4*mm,6*mm,print.width,print.height).data;
     const source=print.getContext('2d').getImageData(0,0,print.width,print.height).data;
     const reds=[];
     for(let y=mm;y<print.height;y+=mm){
       const i=4*(y*print.width+print.width/2);
       if(data[i]!==source[i])return false;
       reds.push(data[i])
     }
     return Math.max(...reds)-Math.min(...reds)>20
   });
   assert(valid);
   const manual=desktop.waitForEvent('download');
   await desktop.click('#instantSave');
   const retry=await manual;
   assert.equal(retry.suggestedFilename(),file.suggestedFilename());
   assert.equal(await retry.failure(),null);
   await desktop.click('#printCard');
   assert(await desktop.isHidden('#printStage'));
   assert(await desktop.isHidden('#instantDownload'));
   await desktop.keyboard.down('w');
   await desktop.keyboard.press('i');
   // The OS can repeat a held movement key after returning to the walk.
   await desktop.evaluate(()=>{
     window.repeatedMove=false;
     window.addEventListener('keydown',e=>{if(e.code==='KeyW')window.repeatedMove=true},{once:true})
   });
   await desktop.keyboard.down('w');
   await desktop.keyboard.up('w');
   assert.equal(await desktop.evaluate(()=>window.repeatedMove),false);
   assert(await desktop.isVisible('#instantOpen'));
   await desktop.emulateMedia({reducedMotion:'no-preference'});
   assert(await phone.isHidden('#touchMenu'));
   await phone.tap('#touchBar #instantOpen');
   await testCameraStick(phone);
   await testPhonePreview(phone);
   assert.equal(await phone.isChecked('#miniOthers'),false);
   const unexpected=[];
   phone.on('download',file=>unexpected.push(file.suggestedFilename()));
   await phone.tap('#miniShoot');
   await phone.tap('#miniBack');
   assert(await phone.isVisible('#touchMore'));
   assert(await phone.isVisible('#touchStick'));
   await phone.tap('#touchBar #instantOpen');
   assert(await phone.isVisible('#instantStick'));
   assert(await phone.isEnabled('#miniShoot'));
   assert(await phone.isHidden('#printStage'));
   await phone.tap('#miniBack');
   return unexpected
}
function seenAppearance(socket,name,character,kit,mount){
 return socket.waitForEvent('framereceived',{timeout:8000,predicate:({payload})=>{
   if(typeof payload!=='string')return false;
   const [op,rows,,outfits,characters,mounts]=JSON.parse(payload);
   if(op!=='list')return false;
   const player=rows.find(row=>row[1]===name);
   return player&&(characters?.[player[0]]??'frog')===character&&
      (kit===undefined||(outfits?.[player[0]]??0)===kit)&&
      (mount===undefined||(mounts?.[player[0]]??"broom")===mount)
 }})
}
async function main(){
 for(const port of [18784,18785]){
   const probe=createServer().listen(port,'127.0.0.1');
   await once(probe,'listening');
   probe.close();
 }
 const py=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python';
 const service=spawn(py,['-B','online/preview.py'],{stdio:'inherit'});
 let b;
 try{
   for(let i=0;i<50;i++){
     if(service.exitCode!==null)throw Error('Local server exited');
     try{if((await fetch(base,{method:'HEAD'})).ok)break}catch{}
     await pause(100)
   }
   b=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',
     args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
   const errors=[],pages=[],sockets=new Map();
   for(const mobile of [false,true]){
     const p=await b.newPage({isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:844,height:390}:{width:1280,height:720}});
     pages.push(p);
     await p.addInitScript(mobile=>{
       const key='zhyz.look.v2';
       if(!mobile&&!localStorage.getItem(key)){
         localStorage.setItem(key,JSON.stringify({name:'旧角色',character:'duck',color:5,kit:8}))
       }
       // Observe actual Web Audio playback, including short taps and nearby players.
       window.voices=[];
       const start=AudioBufferSourceNode.prototype.start;
       AudioBufferSourceNode.prototype.start=function(...args){
         window.voices.push(this);
         this.addEventListener('ended',()=>{this.finished=true});
         return start.apply(this,args)
       }
     },mobile);
     p.on('pageerror',e=>errors.push(e.message));
     p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))errors.push(r.url())});
     p.on('websocket',s=>{
       if(s.url()!=='ws://127.0.0.1:18785/campus/live')errors.push(s.url());
       else sockets.set(p,s)
     });
     await p.goto(base+(mobile?'campus/':''),{timeout:60000});
     await p.waitForSelector('#cover',{state:'detached',timeout:90000});
     await p.waitForFunction(()=>parseInt(document.getElementById('liveCount').textContent)>0);
     assert.equal(await p.inputValue('#qualityMode'),'auto');
     if(mobile){
       await p.tap('#touchMore');
       await p.selectOption('#touchMenu #qualityMode','fast');
       assert.equal(await p.getAttribute('#fastMotion','aria-pressed'),'true');
       await p.tap('#broom')
     }else{
       await p.keyboard.press('p');
       await p.click('#lowQuality');
       assert.equal(await p.inputValue('#qualityMode'),'low');
       await p.click('#autoQuality');
       await p.click('#hideMeter');
       await p.keyboard.press('f')
     }
     await p.waitForSelector('body.riding',{state:'attached'});
     assert(await p.isVisible('#laugh'));
     assert.equal(await p.textContent('#laugh kbd'),'V');
     if(mobile)assert(await p.isVisible('#touchAltitude button:first-child'));
     await p.waitForFunction(()=>document.querySelector('#walkState').textContent.includes('孔雀'));
     assert.equal(await p.getAttribute('#broom','data-mount'),'peacock');
     await p.waitForFunction(()=>document.getElementById('rideKeys').dataset.status==='');
     await p.locator('#broom').click();
     await p.waitForFunction(()=>!document.body.classList.contains('riding'));
     assert(await p.isVisible('#laugh'));
     assert.equal(await p.locator('#tipCampus,#downloadAssets,#sendIdea').count(),0);
     assert.deepEqual(await p.locator('#warp option').evaluateAll(os=>os.map(o=>o.value).filter(Boolean)),
       ['roadGT','gate','plaza','atrium','lookout','football','garden','dining','dorm']);
     console.log(mobile?'mobile':'desktop',await p.textContent('#liveCount'))
   }
   const [desktop,phone]=pages;
   for(const p of pages)await p.waitForFunction(()=>parseInt(document.getElementById('liveCount').textContent)===2);
   assert(await phone.isVisible('#touchBar #warp'));
   const cancelledDownloads=await testInstant(desktop,phone);
   for(const p of pages){
     for(const [key,label] of [['walk=gateStone','题字石'],['walk=readWest','阅览区'],['walk=archEastPass','东侧台阶'],['senior','藤廊'],['portico','图书馆'],['dormDeck','门楼阳台'],['theater','梦想剧场'],['clinic','校医室'],['diningGate','二饭堂（二饭） · 正门'],['diningGallery','二楼外廊'],['quad',' · 内院'],['quadstairs','回转梯'],['quadwash','洗漱区']]){
       await p.evaluate(key=>location.hash=key,key);
       await p.waitForFunction(label=>document.getElementById('walkState').textContent.includes(label),label);
     }
     await p.selectOption('#warp','plaza');
   }
   const desktopName=await desktop.textContent('#liveName'),phoneName=await phone.textContent('#liveName');
   // Unlock audio on the receiving device with a real gesture.
   await phone.tap('#touchMore');await phone.tap('#touchClose');
   await desktop.locator('#lookBtn').click();
   assert.equal(desktopName,'旧角色');
   assert.deepEqual(await desktop.locator('#characterChoices button').evaluateAll(bs=>bs.map(b=>b.dataset.character)),['frog','niulai']);
   assert.equal(await desktop.textContent('#dyes [aria-pressed=true]'),'薄荷青');
   assert.equal(await desktop.getAttribute('#kits button[value="8"]','aria-pressed'),'true');
   for(const mount of ['broom','gt','peacock']){
     const choice=desktop.locator('#mountChoices [data-mount='+mount+']');
     await Promise.all([seenAppearance(sockets.get(phone),desktopName,'frog',8,mount),choice.click()]);
     assert.equal(await choice.getAttribute('aria-pressed'),'true')
   }
   const niulai=desktop.getByRole('button',{name:'牛来',exact:true});
   const trackUniform=desktop.locator('#kits button[value="9"]');
   assert.equal(await desktop.getByRole('button',{name:'奶蛙',exact:true}).getAttribute('aria-pressed'),'true');
   await Promise.all([seenAppearance(sockets.get(phone),desktopName,'niulai',8,'broom'),niulai.click()]);
   assert.equal(await niulai.getAttribute('aria-pressed'),'true');
   await Promise.all([
     seenAppearance(sockets.get(phone),desktopName,'niulai',9),
     trackUniform.click()
   ]);
   assert.equal(await desktop.textContent('#dyes [aria-pressed=true]'),'蜜橘');
   await desktop.locator('#closeLive').click();
   assert.equal((await desktop.innerText('#laugh')).replace(/\s/g,''),'按住E喊妈妈');
   await desktop.keyboard.press('f');
   await desktop.waitForSelector('body.riding',{state:'attached'});
   assert(await desktop.isVisible('#laugh'));
   assert.equal(await desktop.textContent('#laugh kbd'),'V');
   await desktop.keyboard.press('f');
   await desktop.waitForFunction(()=>!document.body.classList.contains('riding'));
   await pause(950);
   await desktop.click('#laugh');
   for(const p of pages)await p.waitForFunction(()=>window.voices.some(s=>s.buffer.duration>2),null,{timeout:6000});
   assert.equal(await desktop.evaluate(()=>window.voices[0].loop),false);
   await desktop.waitForFunction(()=>window.voices[0].finished&&document.getElementById('laugh').ariaPressed==='false',null,{timeout:8000});
   assert.equal(await desktop.evaluate(()=>window.voices.length),1);
   await desktop.keyboard.down('e');await pause(500);
   assert(await desktop.evaluate(()=>window.voices.at(-1).loop&&!window.voices.at(-1).finished));
   await desktop.keyboard.up('e');
   assert.equal(await desktop.getAttribute('#laugh','aria-pressed'),'false');
   await phone.tap('#touchMore');
   await phone.tap('#touchAvatar');
   await Promise.all([
     seenAppearance(sockets.get(desktop),phoneName,'niulai'),
     phone.getByRole('button',{name:'牛来',exact:true}).tap()
   ]);
   await phone.tap('#closeLive');
   assert.equal((await phone.innerText('#laugh')).trim(),'喊妈妈');
   await phone.tap('#laugh');
   await phone.waitForFunction(()=>window.voices.some(s=>!s.finished&&!s.loop&&s.buffer.duration>2));
   await phone.tap('#touchMore');
   await phone.tap('#touchAvatar');
   await Promise.all([
     seenAppearance(sockets.get(desktop),phoneName,'frog'),
     phone.getByRole('button',{name:'奶蛙',exact:true}).tap()
   ]);
   await phone.tap('#closeLive');
   assert.equal((await phone.innerText('#laugh')).trim(),'按住笑');
   assert.equal(await phone.getAttribute('#laugh','aria-pressed'),'false');
   await phone.keyboard.down('e');await pause(350);
   assert(await phone.evaluate(()=>window.voices.at(-1).buffer.duration<2&&window.voices.at(-1).loop));
   await phone.keyboard.up('e');
   await phone.tap('#touchChat');
   await desktop.click('#chatBtn');
   await desktop.selectOption('#scope','all');
   await desktop.fill('#words','本地联机测试');
   await desktop.press('#words','Enter');
   await phone.locator('#messages').getByText('本地联机测试',{exact:false}).first().waitFor({timeout:8000});
   await desktop.reload({timeout:60000});
   await desktop.waitForSelector('#cover',{state:'detached',timeout:90000});
   await desktop.locator('#lookBtn').click();
   assert.equal(await niulai.getAttribute('aria-pressed'),'true');
   assert.equal(await trackUniform.getAttribute('aria-pressed'),'true');
   assert.deepEqual(errors,[]);
   assert.deepEqual(cancelledDownloads,[]);
   await testApplePreview(b);
   console.log('PASS iPhone inline preview, reopen and reshoot without download or navigation');
   console.log('PASS instant camera, PNG, cancelled mobile shot');
   console.log('PASS desktop + mobile, character migration, switching, tap / hold audio, nearby sound, saved appearance, chat, no external requests')
 }finally{
   await b?.close();
   service.kill()
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
