// EdgeOne Pages 运行时配置文件（部署后可直接修改而无需重新打包前端）
// - wsUrl: 留空时在本地 18784 端口自动连接 ws://127.0.0.1:18785/campus/live，
//          线上默认同域回源 wss://<当前域名>/campus/live；
//          前后端异域独立部署时填写海外 Node 后端地址，例如 "wss://live.example.com/campus/live"
// - cdn:   "auto"（默认国内公共 CDN 多源竞速 + 边缘 ./vendor 兜底） | "local"（强制走同源边缘 ./vendor）
// - rtcEnabled: true（默认开启玩家间 WebRTC P2P UDP 直连 + 自动回退 WS 中继）
window.__CAMPUS_CONFIG__ = Object.assign(
  {
    wsUrl: "",
    cdn: "auto",
    rtcEnabled: true,
    maxRtcPeers: 16,
    iceServers: [
      { urls: ["stun:stun.miwifi.com:3478", "stun:stun.qq.com:3478"] },
      { urls: "stun:stun.cloudflare.com:3478" }
    ]
  },
  window.__CAMPUS_CONFIG__ || {}
);
