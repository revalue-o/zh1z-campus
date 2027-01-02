export const colors=[
 ['柠檬黄',0xffcf26],['蜜橘',0xff813b],['樱花粉',0xff7da8],['香芋紫',0xac8bff],
 ['晴空蓝',0x54baff],['薄荷青',0x28d7b0],['青苹果',0x9bdd43],['奶白',0xfff4db],
];
export const kits=new Map([[0,['不穿','']],[8,['蓝精灵','polo']],[9,['红蓝校服','track']]]);
export const reactions=['👋','❤️','😂','👍'];
export const hex=i=>'#'+colors[i][1].toString(16).padStart(6,'0');
export function panel(){
 const box=document.createElement('div');
 box.id='campusLive';
 const pinLabel='<b><svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="m14 3 7 7-3 1-4 5v4L4 10h4l5-4zM9 15l-6 6"/></svg>置顶</b>';
 box.innerHTML=`<style>
 #campusLive{display:none;position:fixed;z-index:5;top:104px;left:22px;font:13px/1.5 "Microsoft YaHei UI","PingFang SC",sans-serif;color:#173e42}
 .walking #campusLive{display:block}
 #campusLive [hidden]{display:none!important}
 #campusLive button{font:inherit;padding:6px 10px;min-height:32px;touch-action:manipulation;border-radius:9px}
 #campusLive :is(button,input,select):focus-visible{outline:2px solid #17ae97}
 #campusLive button:hover{background:#dff3ee;color:#00645a}
 #campusLive :disabled{opacity:.52;cursor:default}
 #campusLive .bar{display:flex;align-items:center;background:#102f39eb;color:white;padding:3px;border-radius:14px;box-shadow:0 3px 12px #002a3833;width:max-content}
 #campusLive .bar button,#campusLive .row{display:flex;align-items:center;gap:7px}
 #campusLive .bar button:hover{background:#285361;color:white}
 #campusLive i{display:inline-block;width:13px;height:13px;flex:none;border-radius:50%;box-shadow:inset 0 0 0 1px #163d4433}
 #campusLive .bar i{box-shadow:0 0 0 2px #ffffff3b}
 #liveName{max-width:106px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #campusLive .bar{max-width:calc(100vw - 22px)}
 #campusLive #lookBtn{min-width:0;padding-right:5px}
 #campusLive #lookBtn i{flex-shrink:0}
 #campusLive #renameBtn{color:#a9f6e8;font-size:12px;font-weight:bold;padding:4px 7px;margin-right:3px;background:#285361}
 #campusLive #renameBtn:hover{background:#387582;color:white}
 #campusLive #nick:focus{border-color:#008471;outline:2px solid #23ad961f}
 #campusLive #nickHelp[data-error]{color:#aa3818}
 #liveCount{font-size:12px;color:#90f2dd;border-left:1px solid #ffffff42;padding-left:8px}
 #campusLive .bar :is(#chatBtn,#nearbyLaughs){border-left:1px solid #ffffff28;border-radius:0;white-space:nowrap}
 #campusLive .bar #nearbyLaughs{border-radius:0 10px 10px 0;font-size:12px}
 @media(min-width:971px) and (max-width:1140px){#campusLive .bar{max-width:calc(50vw - 130px)}}
 #campusLive #unread{color:#ffdf76}
 #liveCard{position:absolute;top:calc(100% + 8px);width:min(318px,calc(100vw - 22px));max-height:calc(100dvh - 169px);padding:14px;background:#fcfffe;box-shadow:0 8px 28px #06272f40;border:1px solid #cce2dc;border-radius:17px;overflow:auto;overscroll-behavior:contain}
 #campusLive .row{justify-content:space-between}
 #campusLive .tabs{border-bottom:1px solid #dce9e7;margin-bottom:12px;padding-bottom:8px}
 #campusLive .tabs button[aria-selected=true],#campusLive .primary{background:#006c60;color:white}
 #campusLive input,#campusLive select{font:inherit;color:#15343e;background:#f1f7f6;padding:8px;border:1px solid #ccdfdc;border-radius:8px;margin:0;min-width:0}
 #campusLive input{flex:1;user-select:text}
 #campusLive label{font-weight:600;display:block;margin:12px 0 7px}
 #campusLive .hint{font-size:12px;color:#527077;margin:7px 0}
 #campusLive :is(#characterChoices,#mountChoices){display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px}
 #campusLive :is(#characterChoices,#mountChoices) button{display:flex;align-items:center;justify-content:center;gap:4px;padding:7px 2px;border:1px solid #dae8e6;white-space:nowrap}
 #campusLive :is(#characterChoices,#mountChoices) span{font-size:18px;line-height:1}
 #campusLive :is(#characterChoices,#mountChoices) [aria-pressed=true]:after{content:"✓";color:#00745f}
 #campusLive #dyes{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
 body:not(.christmas) #campusLive .winterOption{display:none}
 #campusLive #winterHat{width:auto;vertical-align:middle;accent-color:#a7293e}
 #campusLive #kits{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
 #campusLive :is(#dyes,#kits) button{display:grid;justify-items:center;gap:4px;border:1px solid #dae8e6;font-size:12px;padding:7px 2px}
 #campusLive #dyes i{width:25px;height:25px}
 #campusLive :is(#characterChoices,#mountChoices,#dyes,#kits) [aria-pressed=true]{background:#e0f5ef;border-color:#008471;color:#00574f;font-weight:bold}
 #campusLive #dyes [aria-pressed=true] i:after{content:"✓";font-size:17px;color:#143944}
 #campusLive #kits button{display:flex;align-items:center;justify-content:center;gap:3px;min-height:38px;white-space:nowrap}
 #campusLive #kits i{width:19px;height:19px}
 #campusLive #kits [data-kit] i{border-radius:0;box-shadow:none;clip-path:polygon(0 20%,33% 3%,40% 14%,60% 14%,67% 3%,100% 20%,89% 51%,77% 46%,77% 98%,23% 98%,23% 46%,11% 51%);background:linear-gradient(#adc3e6 0 9%,#dce6f5 9% 37%,#162f59 37% 42%,#7095d9 42% 49%,white 49% 57%,#517fcc 57%)}
 #campusLive #kits [data-kit=track] i{background:linear-gradient(90deg,transparent 47%,#b1bfd4 47% 53%,transparent 53%),linear-gradient(#df1037 0 10%,#dce6f5 10% 44%,#18264c 44% 56%,#df1037 56% 68%,#dce6f5 68% 90%,#df1037 90%)}
 #campusLive #kits [aria-pressed=true]:after{content:"✓";color:#00745f}
 #campusLive .bottom{margin-top:14px;border-top:1px solid #dce9e7;padding-top:10px}
 #campusLive #emotes button{font-size:20px;background:#eef6f4;flex:1;padding:4px}
 #liveCard.chatOpen{display:flex;flex-direction:column;width:min(412px,calc(100vw - 44px))}
 #liveCard.chatOpen .tabs{flex:none;margin-bottom:9px}
 #campusLive #chat{display:flex;flex-direction:column;min-height:0;gap:8px}
 #chat>*{flex:none}
 #campusLive #chat .hint{margin:0}
 #chatNote:empty{display:none}
 #chatPin{background:#fff3ce;color:#69450e;padding:0 10px;border-radius:9px;line-height:1.45}
 #chatPin .notice{display:flex;align-items:center;gap:9px;padding:7px 0}
 #chatPin .notice+.notice{border-top:1px solid #e8c47880}
 #chatPin b{display:flex;align-items:center;gap:3px;flex:none;font-size:12px;color:#86540a}
 #campusLive #messages{flex:1 1 auto;overflow:auto;min-height:48px;height:min(43vh,440px);overflow-wrap:anywhere;overscroll-behavior:contain;user-select:text}
 #messages:empty:before{content:"还没有聊天消息";display:grid;place-items:center;height:100%;font-size:12px;color:#637c7b}
 #messages p{margin:4px 0;padding:6px 9px;background:#edf6f4;border-radius:9px}
 #messages b{color:#006c60;font-size:12px}
 #campusLive #roster button{padding:3px 8px;color:#007063;font-size:12px}
 #liveToast{margin-top:7px;position:absolute;width:max-content;max-width:min(300px,85vw);background:#102f39ed;color:white;border-radius:10px;overflow-wrap:anywhere;padding:6px 10px;pointer-events:none}
 @media(max-width:970px){#campusLive{left:10px;top:145px}#liveCard{max-height:calc(100dvh - 204px)}}
 @media(max-width:630px){#campusLive{top:130px}#liveCard{max-height:calc(100dvh - 186px)}#campusLive input{font-size:16px}}
 @media(max-height:600px){#campusLive{top:78px;left:10px}#liveCard{max-height:calc(100dvh - 133px)}}
 @media(min-width:971px) and (min-height:601px){body:not(.touchMode) #liveCard.chatOpen{max-height:calc(100dvh - 200px)}}
 @media(max-width:970px){body:has(#tourBox:not([hidden])) #campusLive{display:none}}
 </style>
 <div class="bar"><button id="lookBtn" title="切换角色和修改外观"><i></i><b id="liveName"></b><span id="liveCount">连接中</span><span>⌄</span></button><button id="renameBtn" aria-label="改名">改名</button>
 <button id="chatBtn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 18H4V5h16v13h-8l-5 4zM8 10h8M8 14h5"/></svg>聊天<b id="unread"></b></button>
 <button type="button" id="nearbyLaughs" role="switch" aria-checked="true">附近音效</button></div>
 <div id="liveToast" hidden></div>
 <section id="liveCard" hidden>
 <div class="row tabs"><button data-tab="look">我的角色</button><button data-tab="chat">聊天</button><button data-tab="people">在线</button><button id="closeLive" aria-label="关闭联机面板">✕</button></div>
 <div id="look">
 <form id="rename"><label for="nick">昵称</label><div class="row"><input id="nick" maxlength="14" autocomplete="off" aria-describedby="nickHelp" enterkeyhint="done" required><button class="primary">保存昵称</button></div></form>
 <div class="hint" id="nickHelp" role="status">可用中文、字母、数字和下划线，最多 14 个字</div>
 <div id="wardrobe">
 <label id="characterLabel">角色</label><div id="characterChoices" role="group" aria-labelledby="characterLabel"></div>
 <label id="mountLabel">座驾</label><div id="mountChoices" role="group" aria-labelledby="mountLabel">
 <button type="button" data-mount="peacock"><span aria-hidden="true">🦚</span>孔雀</button>
 <button type="button" data-mount="broom"><span aria-hidden="true">🧹</span>扫帚</button>
 <button type="button" data-mount="gt"><span aria-hidden="true">🚗</span>欧陆 GT</button></div>
 <label id="dyeLabel">颜色</label><div id="dyes" role="group" aria-labelledby="dyeLabel"></div>
 <label class="winterOption"><input id="winterHat" type="checkbox" checked> 圣诞帽（仅自己可见）</label>
 <label id="kitLabel">校服</label><div id="kits" role="group" aria-labelledby="kitLabel"></div>
 </div>
 <div class="row bottom"><span id="roomState"></span><button id="mode" class="primary">切到单机</button></div></div>
 <div id="chat" hidden>
 <aside id="chatPin" aria-label="置顶公告">
   <div class="notice">${pinLabel}<span>本地试玩房间 · 再开一个标签页就能测试联机。</span></div>
   <div class="notice">${pinLabel}<span>地面按 E、骑乘按 V 触发角色动作。可在「我的角色」里选择欧陆 GT，按 F 上下车。</span></div>
 </aside>
 <div id="messages" role="log" aria-label="聊天记录" tabindex="0"></div>
 <div class="row" id="emotes"></div>
 <form id="sendChat"><div class="row"><select id="scope" aria-label="聊天范围"><option value="near">附近</option><option value="all">全服</option></select><input id="words" placeholder="说点什么…" maxlength="80" autocomplete="off" aria-label="聊天内容" required><button class="primary">发送</button></div></form>
 <p class="hint">附近范围 30 米 · 消息公开，请勿发送个人信息</p><div class="hint" id="chatNote"></div></div>
 <div id="people" hidden><div id="roster"></div><div class="hint">屏蔽后将隐藏对方的消息和表情，并静音对方的角色音效。</div></div>
 </section>`;
 document.body.append(box);
 return box
}
