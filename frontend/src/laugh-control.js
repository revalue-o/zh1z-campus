import {prepareLaugh,laughLoop} from './laugh-audio.js';

// Only a local user gesture may start the audio. A release also invalidates
// any unfinished decode/resume, including a very quick first tap on iOS.
export function laughControl(canStart,changed){
 const button=document.getElementById('laugh');
 let source,serial=0,keyboard=false,buttonKey=false,pointer=null;
 const held=()=>keyboard||buttonKey||pointer!==null;
 async function play(ticket){
    try{
       const audio=await prepareLaugh();
       if(ticket!==serial||!held())return;
       source=laughLoop(audio);
       source.connect(audio.context.destination);source.start()
    }catch(e){
       if(ticket===serial)console.warn('笑声未能播放',e.message)
    }
 }
 function update(){
    const on=held();
    if((button.getAttribute('aria-pressed')==='true')===on)return;
    button.setAttribute('aria-pressed',String(on));
    serial++;
    if(on)play(serial);
    else if(source){source.stop();source.disconnect();source=null}
    changed(on)
 }
 function release(){
    keyboard=buttonKey=false;pointer=null;update()
 }
 function key(e){
    if(e.code!=='KeyE'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||
       e.target.closest?.('input,textarea,select,[contenteditable]')||!canStart())return;
    e.preventDefault();
    if(!e.repeat){keyboard=true;update()}
 }
 window.addEventListener('keyup',e=>{if(e.code==='KeyE'){keyboard=false;update()}},true);
 button.onpointerdown=e=>{
    if(e.button!==0||pointer!==null||!canStart())return;
    e.preventDefault();button.setPointerCapture(e.pointerId);
    pointer=e.pointerId;update()
 };
 const up=e=>{if(pointer===e.pointerId){pointer=null;update()}};
 window.addEventListener('pointerup',up,true);
 window.addEventListener('pointercancel',up,true);
 button.addEventListener('lostpointercapture',up);
 button.oncontextmenu=e=>e.preventDefault();
 button.onkeydown=e=>{
    if((e.code==='Space'||e.code==='Enter')&&canStart()){
       e.preventDefault();e.stopPropagation();
       if(!e.repeat){buttonKey=true;update()}
    }
 };
 button.onkeyup=e=>{if(['Space','Enter'].includes(e.code)){buttonKey=false;update()}};
 button.onblur=()=>{buttonKey=false;update()};
 window.addEventListener('pagehide',release);
 window.addEventListener('blur',release);
 document.addEventListener('visibilitychange',release);
 return {key,release,held}
}
