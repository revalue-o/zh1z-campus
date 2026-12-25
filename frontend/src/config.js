// Runtime configuration for decoupled EdgeOne frontend <-> Overseas Node backend.
const DEFAULT_ICE_SERVERS = [
  { urls: ['stun:stun.miwifi.com:3478', 'stun:stun.qq.com:3478'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

export function resolveRuntimeConfig() {
  const globalCfg = (typeof window !== 'undefined' && window.__CAMPUS_CONFIG__) || {};
  const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const bodyData = (typeof document !== 'undefined' && document.body?.dataset) || {};

  let wsUrl =
    params.get('ws') ||
    globalCfg.wsUrl ||
    bodyData.wsUrl ||
    '';

  if (!wsUrl && typeof location !== 'undefined') {
    const isSecure = location.protocol === 'https:';
    const proto = isSecure ? 'wss://' : 'ws://';
    const isLocalStatic =
      (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
      location.port === '18784';
    wsUrl = isLocalStatic
      ? `${proto}${location.hostname}:18785/campus/live`
      : `${proto}${location.host}/campus/live`;
  }

  const rtcParam = params.get('rtc');
  const rtcEnabled =
    rtcParam === '0' || rtcParam === 'false'
      ? false
      : globalCfg.rtcEnabled !== false && bodyData.rtc !== '0';

  const iceServers =
    Array.isArray(globalCfg.iceServers) && globalCfg.iceServers.length > 0
      ? globalCfg.iceServers
      : DEFAULT_ICE_SERVERS;

  return {
    wsUrl,
    rtcEnabled,
    iceServers,
    maxRtcPeers: Number(globalCfg.maxRtcPeers) > 0 ? Number(globalCfg.maxRtcPeers) : 16
  };
}
