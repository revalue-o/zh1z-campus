// The phone layout reuses the existing actions and native selects. Keyboard and
// mouse controls stay in viewer.js; axes are sampled by the same movement tick.
const byId=id=>document.getElementById(id);
const icon=path=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
export function bindStick(stick,axis,start,onPower){
 const knob=stick.querySelector('.stickKnob');
 stick.insertAdjacentHTML('afterbegin',`<div class="rim" aria-hidden="true">${icon('M8 14l4-4 4 4').repeat(4)}</div>`);
 let finger=null,cx,cy,radius;
 function center(){
    finger=null;axis.x=axis.z=axis.power=0;
    knob.style.transform='';stick.classList.remove('pushed');onPower?.(0)
 }
 function steer(e){
    if(e.pointerId!==finger)return;
    const dx=e.clientX-cx,dy=e.clientY-cy,length=Math.hypot(dx,dy);
    const amount=Math.min(1,length/radius),power=Math.max(0,(amount-.11)/.89);
    const x=dx/(length||1),z=dy/(length||1);
    axis.x=power?x:0;axis.z=power?z:0;axis.power=power;
    knob.style.transform='translate('+x*radius*amount+'px,'+z*radius*amount+'px)';
    onPower?.(power);
    if(power)start()
 }
 stick.onpointerdown=e=>{
    e.preventDefault();if(finger!==null)return;
    const r=stick.getBoundingClientRect();
    cx=r.left+r.width/2;cy=r.top+r.height/2;radius=r.width*.345;
    finger=e.pointerId;stick.setPointerCapture(finger);
    stick.classList.add('pushed');steer(e)
 };
 stick.onpointermove=steer;
 stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{if(e.pointerId===finger)center()};
 return center
}

export function phoneControls({canvas,start,jump,look,zoom,closeNav,stop}){
 const body=document.body;
 const axis={x:0,z:0,y:0,power:0};
 const hud=document.createElement('div');
 hud.id='touchHud';
 hud.innerHTML=`
 <div id="touchBar">
  <button id="touchOnline" aria-label="在线玩家"><i></i></button>
  <button id="touchChat">${icon('M5 4h14a2 2 0 012 2v10a2 2 0 01-2 2h-7l-5 4v-4H5a2 2 0 01-2-2V6a2 2 0 012-2ZM8 9h8M8 13h5')}聊天</button>
  <label id="touchWarp">${icon('M13 2 4 14h7l-1 8 10-12h-8z')}快速传送</label>
  <button id="touchNav">${icon('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16')}导航</button>
  <button id="touchMore" aria-controls="touchMenu" aria-expanded="false">${icon('M4 6h16M4 12h16M4 18h16')}更多</button>
  <button id="touchReturn">返回漫游</button>
  <button id="touchLand">退出飞行</button>
 </div>
 <aside id="touchMenu" hidden>
   <div class="touchTitle"><strong>漫游设置</strong><button id="touchClose" aria-label="关闭设置">×</button></div>
   <label id="touchChoices">选择楼梯</label>
   <div id="touchOptions">
    <button data-go="lookBtn" id="touchAvatar">${icon('M16 8a4 4 0 11-8 0 4 4 0 018 0ZM4 21a8 7 0 0116 0')}角色与外观</button>
    <button data-go="restart">${icon('M4 11a8 8 0 118 9M4 5v6h6')}回到起点</button>
    <button data-go="walkReset">${icon('M3 11l9-8 9 8M5 10v11h14V10M10 21v-7h4v7')}返回入口</button>
    <button data-go="toFly">${icon('M3 10L21 3l-7 18-3-8zM11 13L21 3')}自由飞行</button>
    <button data-go="meter">${icon('M3 18a10 10 0 1118 0M12 15l4-6M10 18h4')}性能</button>
   </div>
   <div id="touchPlace"></div>
   <div id="touchInfo">轻推慢走，推到底并保持约 2 秒逐渐加到全速，回拉减速。滑动空白区域转向，双指缩放视角。</div>
 </aside>
 <div id="touchLocation" hidden></div>
 <div id="touchStick" class="controlStick" role="group" aria-label="移动摇杆">
   <div id="touchKnob" class="stickKnob"></div><span>加速中</span>
 </div>
 <button id="touchJump" aria-label="跳跃">${icon('M12 18V4m-7 7 7-7 7 7M6 21h12')}跳跃</button>
 <div id="touchAltitude"><button aria-label="上升">↑ 上升</button><button aria-label="下降">↓ 下降</button></div>
 <span id="touchAttribution">© OpenStreetMap contributors · ODbL</span>
`;
 body.append(hud);
 body.classList.add('touchMode');
 const $=byId,menu=$('touchMenu');
 const live=$('campusLive');
 hud.append($('laugh'),$('broom'));
 if(live){
    $('touchOnline').append($('liveCount'));
    $('touchChat').append($('unread'))
 }else for(const id of ['touchOnline','touchChat','touchAvatar'])$(id).hidden=true;
 $('touchWarp').append($('warp'));
 $('touchChoices').append($('stairPick'));
 $('touchMore').before($('newYear'),$('instantOpen'));
 $('newYear').addEventListener('click',()=>close());
 $('qualitySetting').hidden=false;
 $('touchOptions').before($('qualitySetting'),$('waterSetting'));
 $('touchOptions').prepend($('perspective'),$('walkNight'),$('walkFloor'));
 if(live)$('touchAvatar').after($('nearbyLaughs'));
 $('touchPlace').append($('walkPanel'));
 menu.append($('credit'));
 $('tourNote').textContent='选好目的地后开始导航，推动摇杆可接管移动';
 let lift=null,pinching=false;
 const points=new Map();
 const stick=$('touchStick'),hint=stick.querySelector('span');
 let edgeSince=null;
 // Reset on the input event, even if the thumb returns to the rim between frames.
 const center=bindStick(stick,axis,start,power=>{
    if(power>=.9)edgeSince??=performance.now();
    else{
       edgeSince=null;
       stick.classList.remove('running')
    }
 });
 function ease(t){
    t=Math.max(0,Math.min(1,t));
    return t*t*(3-2*t)
 }
 function boost(now){
    if(edgeSince===null)return 0;
    // Brief taps stay at normal speed. Ease back down as the thumb leaves the rim.
    const amount=ease((now-edgeSince-180)/1620)*ease((axis.power-.9)/.1);
    const label=amount>=.999?'全速':'加速中';
    if(hint.textContent!==label)hint.textContent=label;
    stick.classList.toggle('running',amount>0);
    return amount
 }
 function reset(){
    center();lift=null;axis.y=0;points.clear();pinching=false
 }
 $('touchJump').onpointerdown=e=>{e.preventDefault();jump()};
 $('touchJump').onclick=e=>{if(!e.detail)jump()};
 Array.from($('touchAltitude').children).forEach((b,i)=>{
    b.onpointerdown=e=>{
       e.preventDefault();if(lift!==null)return;
       lift=e.pointerId;b.setPointerCapture(lift);axis.y=i?-1:1;start()
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{if(lift===e.pointerId){lift=null;axis.y=0}}
 });
 // Track canvas touches separately from the stick, jump and menu pointers.
 const distance=()=>{
    const [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)
 };
 function down(e){
    if(e.pointerType!=='touch'||!body.classList.contains('flying'))return false;
    e.preventDefault();
    if(points.size<2){
       canvas.setPointerCapture(e.pointerId);
       points.set(e.pointerId,{x:e.clientX,y:e.clientY});
       pinching=points.size===2
    }
    return true
 }
 function move(e){
    const p=points.get(e.pointerId);if(!p)return false;
    const span=pinching?distance():0;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(pinching){
       const next=distance();
       if(next>12&&span>12)zoom(Math.log(span/next))
    }else if(dx||dy)look(dx,dy);
    return true
 }
 function release(e){if(points.delete(e.pointerId))pinching=false}
 for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,release);
 function more(on){
    menu.hidden=!on;$('touchMore').setAttribute('aria-expanded',String(on));
    if(on){
       menu.querySelector('[data-go=walkReset]').lastChild.textContent=$('walkReset').textContent;
       menu.scrollTop=0;reset()
    }
 }
 function close(keepMeter=false){
    more(false);closeNav();
    if(!keepMeter&&!$('perfPanel').hidden)$('hideMeter').click();
    if(live&&!$('liveCard').hidden)$('closeLive').click()
 }
 function shortcut(id,run){
    $(id).onclick=()=>{close();run()}
 }
 $('touchClose').onclick=()=>more(false);
 $('touchMore').onclick=()=>{const on=menu.hidden;close();more(on)};
 $('touchNav').onclick=()=>{const on=$('tourBox').hidden;close();if(on)$('openNav').click()};
 $('touchOnline').onclick=()=>{close();live.querySelector('[data-tab=people]').click()};
 shortcut('touchChat',()=>$('chatBtn').click());
 $('warp').addEventListener('pointerdown',()=>close());
 shortcut('touchReturn',()=>$('whole').click());
 shortcut('touchLand',()=>$('fly').click());
 for(const b of menu.querySelectorAll('[data-go]')){
    b.onclick=()=>{close();$(b.dataset.go).click()}
 }
 menu.addEventListener('change',()=>more(false));
 menu.addEventListener('click',e=>{
    if(e.target.closest('#walkPanel button,#walkFloor,#walkNight'))more(false)
 });
 document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('#touchMenu,#touchBar,#tourBox,#campusLive,#perfPanel'))close(true)
 });
 document.addEventListener('contextmenu',e=>{
    if(!e.target.closest('input,textarea,#messages,a,#instantImage'))e.preventDefault()
 });
 let locationTimer,lastLocation;
 function announce(text){
    if(!text||text===lastLocation)return;
    lastLocation=text;
    $('touchLocation').textContent=text;$('touchLocation').hidden=false;
    clearTimeout(locationTimer);
    locationTimer=setTimeout(()=>$('touchLocation').hidden=true,2200)
 }
 const portrait=matchMedia('(orientation: portrait)');
 const orient=()=>{reset();stop()};
 if(portrait.addEventListener)portrait.addEventListener('change',orient);
 else portrait.addListener(orient);
 if(live&&window.visualViewport){
    const fitKeyboard=()=>{
       const viewport=window.visualViewport;
       const keyboard=Math.max(0,innerHeight-viewport.height);
       const log=$('messages'),atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<12;
       live.style.setProperty('--keyboard-height',keyboard+'px');
       live.classList.toggle('keyboard',keyboard>90||viewport.height<250);
       live.classList.toggle('compact',viewport.height<205);
       live.classList.toggle('tiny',viewport.height<158);
       live.style.setProperty('--visible-top',viewport.offsetTop+4+'px');
       live.style.setProperty('--visible-height',Math.max(94,viewport.height-8)+'px');
       if(atEnd&&log.clientHeight)log.scrollTop=log.scrollHeight;
       if(live.contains(document.activeElement)&&document.activeElement.tagName==='INPUT'){
          document.activeElement.scrollIntoView({block:'nearest'})
       }
    };
    window.visualViewport.addEventListener('resize',fitKeyboard);
    window.visualViewport.addEventListener('scroll',fitKeyboard)
 }
 window.addEventListener('pagehide',reset);
 return {axis,boost,reset,center,down,move,announce,close}
}
