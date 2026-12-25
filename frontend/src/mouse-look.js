// A single Alt tap toggles mouse look. Wait for release so Alt+Tab and
// browser shortcuts don't steal the pointer on the way out.
export function mouseLook(canvas,available,turn){
 const hint=document.getElementById('mouseHint');
 const locked=()=>document.pointerLockElement===canvas;
 let armed=false,pending=false,timer;
 const eligible=()=>available()&&!document.hidden&&!document.querySelector(
    'dialog[open],input:focus,textarea:focus,select:focus,[contenteditable]:focus,#liveCard:not([hidden])'
 );
 function release(){
    armed=pending=false;
    hint.hidden=true;
    if(locked())document.exitPointerLock()
 }
 function denied(){
    if(!pending)return;
    pending=false;
    hint.textContent=canvas.requestPointerLock?'未锁定鼠标，点击重试或继续拖动环视':'浏览器不支持锁定鼠标，请拖动环视';
    hint.hidden=false;
    clearTimeout(timer);timer=setTimeout(()=>hint.hidden=true,4800)
 }
 function request(){
    if(pending||!eligible())return;
    hint.hidden=true;canvas.focus({preventScroll:true});pending=true;
    if(!canvas.requestPointerLock)return denied();
    try{canvas.requestPointerLock()?.catch(denied)}catch{denied()}
 }
 hint.onclick=request;
 document.addEventListener('pointerlockerror',denied);
 document.addEventListener('pointerlockchange',()=>{
    if(locked()&&(!pending||!eligible())){release();return}
    pending=false;hint.hidden=true;
    document.body.classList.toggle('mouseLook',locked())
 });
 canvas.addEventListener('mousemove',e=>{
    if(locked()&&(e.movementX||e.movementY))turn(e.movementX,e.movementY)
 });
 window.addEventListener('pointerdown',()=>{armed=false},true);
 window.addEventListener('keydown',e=>{
    if(e.key!=='Alt'){
       if(!e.repeat)armed=false;
       if(e.key==='Escape'&&(pending||locked()||document.body.classList.contains('mouseLook'))){
          e.preventDefault();e.stopImmediatePropagation();release()
       }else if(e.key==='Tab'&&locked())release();
       return
    }
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||!eligible())return;
    e.preventDefault();
    if(!e.repeat)armed=true
 },true);
 window.addEventListener('keyup',e=>{
    if(e.key!=='Alt'||!armed)return;
    e.preventDefault();armed=false;
    if(locked()||pending)release();else request()
 },true);
 return {locked,release}
}
