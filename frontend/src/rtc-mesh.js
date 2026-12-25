// WebRTC P2P Unreliable UDP DataChannel Mesh with Automatic Per-Peer WebSocket Fallback.
// - Domestic players exchange high-frequency poses (~28Hz, 13-byte binary) directly P2P over UDP,
//   bypassing overseas server RTT and TCP head-of-line blocking.
// - Any peer behind strict/symmetric NAT or during ICE handshake seamlessly falls back to Node WS binary relay.

const HEARTBEAT_MAGIC = 0xffff;
const HEARTBEAT_INTERVAL_MS = 1000;
const STALE_TIMEOUT_MS = 3200;
const ICE_RETRY_BASE_MS = 20000;
const AOI_CONNECT_DIST_SQ = 125 * 125; // Pre-connect slightly outside 85m draw distance

function isSeqNewer(seq, lastSeq) {
  if (lastSeq < 0) return true;
  const diff = (seq - lastSeq) & 0xffff;
  return diff > 0 && diff < 32768;
}

export function createRtcMesh({ enabled, iceServers, maxPeers = 16, sendSignal, onPeerPose, onStateChange }) {
  const supported =
    enabled &&
    typeof RTCPeerConnection === 'function' &&
    typeof DataView === 'function';

  let myUid = 0;
  let activeIceServers = iceServers;
  let txSeq = 0;
  let lastReportedKey = '';
  let reportTimer = null;

  // peerUid -> { pc, dc, initiator, lastRx, lastSeq, connected, cooldownUntil, failures, iceQueue }
  const peers = new Map();

  function getDirectUids() {
    const now = performance.now();
    const list = [];
    for (const [uid, entry] of peers.entries()) {
      if (entry.dc?.readyState === 'open' && now - entry.lastRx < STALE_TIMEOUT_MS) {
        list.push(uid);
      }
    }
    list.sort((a, b) => a - b);
    return list;
  }

  function scheduleReport() {
    if (reportTimer) return;
    reportTimer = setTimeout(() => {
      reportTimer = null;
      if (!myUid) return;
      const direct = getDirectUids();
      const key = direct.join(',');
      if (key !== lastReportedKey) {
        lastReportedKey = key;
        sendSignal('rtcPeers', direct);
        onStateChange?.();
      }
    }, 60);
  }

  function closePeer(peerUid, markFailure = false) {
    const entry = peers.get(peerUid);
    if (!entry) return;
    const prevFailures = entry.failures || 0;
    try { entry.dc?.close(); } catch {}
    try { entry.pc?.close(); } catch {}
    if (markFailure) {
      const failures = Math.min(4, prevFailures + 1);
      peers.set(peerUid, {
        pc: null,
        dc: null,
        lastRx: 0,
        lastSeq: -1,
        connected: false,
        failures,
        cooldownUntil: performance.now() + ICE_RETRY_BASE_MS * failures,
        iceQueue: []
      });
    } else {
      peers.delete(peerUid);
    }
    scheduleReport();
  }

  function ensurePeer(peerUid, forceCreate = false) {
    if (!supported || !myUid || peerUid === myUid) return null;
    const existing = peers.get(peerUid);
    const now = performance.now();
    if (existing?.pc) return existing;
    if (existing && !forceCreate && now < existing.cooldownUntil) return null;

    const initiator = myUid < peerUid;
    let pc;
    try {
      pc = new RTCPeerConnection({
        iceServers: activeIceServers,
        iceCandidatePoolSize: 1
      });
    } catch {
      return null;
    }

    // Pre-negotiated unreliable unordered UDP DataChannel (0-RTT channel setup once DTLS finishes)
    let dc;
    try {
      dc = pc.createDataChannel('pose', {
        ordered: false,
        maxRetransmits: 0,
        negotiated: true,
        id: 0
      });
      dc.binaryType = 'arraybuffer';
    } catch {
      try { pc.close(); } catch {}
      return null;
    }

    const entry = {
      pc,
      dc,
      initiator,
      createdAt: now,
      lastRx: 0,
      lastSeq: -1,
      connected: false,
      failures: existing?.failures || 0,
      cooldownUntil: 0,
      remoteDescSet: false,
      iceQueue: []
    };
    peers.set(peerUid, entry);

    pc.onicecandidate = (e) => {
      if (e.candidate && peers.get(peerUid) === entry) {
        sendSignal('rtc', peerUid, 'ice', e.candidate.toJSON ? e.candidate.toJSON() : e.candidate);
      }
    };

    pc.onconnectionstatechange = () => {
      if (peers.get(peerUid) !== entry) return;
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') {
        closePeer(peerUid, st === 'failed');
      } else if (st === 'disconnected') {
        scheduleReport();
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (peers.get(peerUid) !== entry) return;
      const st = pc.iceConnectionState;
      if (st === 'failed') {
        closePeer(peerUid, true);
      }
    };

    dc.onopen = () => {
      if (peers.get(peerUid) !== entry) return;
      entry.connected = true;
      entry.failures = 0;
      entry.lastRx = performance.now();
      sendHeartbeat(entry);
      scheduleReport();
    };

    dc.onclose = () => {
      if (peers.get(peerUid) !== entry) return;
      entry.connected = false;
      scheduleReport();
    };

    dc.onerror = () => {
      if (peers.get(peerUid) !== entry) return;
      scheduleReport();
    };

    dc.onmessage = (e) => {
      if (peers.get(peerUid) !== entry || !(e.data instanceof ArrayBuffer)) return;
      entry.lastRx = performance.now();
      if (!entry.connected) {
        entry.connected = true;
        scheduleReport();
      }
      if (e.data.byteLength === 2) {
        // Keepalive frame
        return;
      }
      if (e.data.byteLength !== 13) return;
      const view = new DataView(e.data);
      const pktUid = view.getUint16(0, true);
      // Strict anti-spoof check: peer can only report its own authoritative UID
      if (pktUid !== peerUid) return;
      const seq = view.getUint16(11, true);
      if (!isSeqNewer(seq, entry.lastSeq)) return;
      entry.lastSeq = seq;

      const x = view.getInt16(2, true) / 50;
      const y = view.getInt16(4, true) / 50;
      const z = view.getInt16(6, true) / 50;
      const yaw = view.getInt16(8, true) / 1000;
      const flags = view.getUint8(10);
      onPeerPose(peerUid, x, y, z, yaw, flags);
    };

    if (initiator) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (peers.get(peerUid) === entry && pc.localDescription) {
            sendSignal('rtc', peerUid, 'offer', {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp
            });
          }
        })
        .catch(() => closePeer(peerUid, true));
    }

    return entry;
  }

  async function handleSignal(fromUid, signalType, payload) {
    if (!supported || !myUid || fromUid === myUid || !payload) return;
    try {
      if (signalType === 'offer') {
        // Replace stale connection if remote peer restarted or offered cleanly
        const current = peers.get(fromUid);
        if (current?.pc && current.pc.signalingState !== 'stable') {
          if (myUid < fromUid) return; // Deterministic tie-break
        }
        if (current?.pc) closePeer(fromUid, false);

        const entry = ensurePeer(fromUid, true);
        if (!entry?.pc) return;
        await entry.pc.setRemoteDescription(payload);
        entry.remoteDescSet = true;
        for (const cand of entry.iceQueue.splice(0)) {
          await entry.pc.addIceCandidate(cand).catch(() => {});
        }
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        if (peers.get(fromUid) === entry && entry.pc.localDescription) {
          sendSignal('rtc', fromUid, 'answer', {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp
          });
        }
      } else if (signalType === 'answer') {
        const entry = peers.get(fromUid);
        if (!entry?.pc || entry.pc.signalingState !== 'have-local-offer') return;
        await entry.pc.setRemoteDescription(payload);
        entry.remoteDescSet = true;
        for (const cand of entry.iceQueue.splice(0)) {
          await entry.pc.addIceCandidate(cand).catch(() => {});
        }
      } else if (signalType === 'ice') {
        const entry = peers.get(fromUid);
        if (!entry?.pc) return;
        if (entry.remoteDescSet) {
          await entry.pc.addIceCandidate(payload).catch(() => {});
        } else {
          if (entry.iceQueue.length < 24) entry.iceQueue.push(payload);
        }
      }
    } catch {
      closePeer(fromUid, true);
    }
  }

  function sendHeartbeat(entry) {
    if (entry.dc?.readyState === 'open' && entry.dc.bufferedAmount < 1024) {
      const hb = new Uint16Array([HEARTBEAT_MAGIC]);
      try { entry.dc.send(hb.buffer); } catch {}
    }
  }

  function broadcastPose(poseTuple) {
    if (!supported || !myUid) return 0;
    const now = performance.now();
    txSeq = (txSeq + 1) & 0xffff;
    let buf = null;
    let sent = 0;

    for (const [peerUid, entry] of peers.entries()) {
      const dc = entry.dc;
      if (!dc || dc.readyState !== 'open') {
        // Time out stuck handshakes (> 10s) so fallback state stays clean
        if (entry.pc && now - entry.createdAt > 10000) {
          closePeer(peerUid, true);
        }
        continue;
      }
      if (now - entry.lastRx >= STALE_TIMEOUT_MS) {
        // Peer DataChannel went silent -> immediately notify WS fallback!
        scheduleReport();
      }
      if (dc.bufferedAmount > 4096) continue;
      if (!buf) {
        buf = new ArrayBuffer(13);
        const v = new DataView(buf);
        v.setUint16(0, myUid, true);
        v.setInt16(2, poseTuple[0], true);
        v.setInt16(4, poseTuple[1], true);
        v.setInt16(6, poseTuple[2], true);
        v.setInt16(8, poseTuple[3], true);
        v.setUint8(10, poseTuple[4]);
        v.setUint16(11, txSeq, true);
      }
      try {
        dc.send(buf);
        sent++;
      } catch {}
    }
    return sent;
  }

  function reconcile(herePos, peopleMap, rtcCapableSet) {
    if (!supported || !myUid) return;
    // Prune departed peers
    for (const peerUid of [...peers.keys()]) {
      if (!peopleMap.has(peerUid) || !rtcCapableSet.has(peerUid)) {
        closePeer(peerUid, false);
      }
    }

    // Rank RTC-capable peers by distance (prioritizing nearby players within 125m)
    const candidates = [];
    for (const [uid, p] of peopleMap.entries()) {
      if (uid === myUid || !rtcCapableSet.has(uid)) continue;
      let distSq = 0;
      if (herePos && p.target) {
        distSq = p.target.distanceToSquared(herePos);
        if (distSq > AOI_CONNECT_DIST_SQ && peopleMap.size > maxPeers) continue;
      }
      candidates.push([uid, distSq]);
    }
    candidates.sort((a, b) => a[1] - b[1]);
    const wanted = new Set(candidates.slice(0, maxPeers).map((c) => c[0]));

    for (const [peerUid, entry] of [...peers.entries()]) {
      if (entry.pc && !wanted.has(peerUid)) {
        closePeer(peerUid, false);
      }
    }

    for (const peerUid of wanted) {
      if (myUid < peerUid) {
        ensurePeer(peerUid, false);
      }
    }
  }

  // Periodic keepalive & stale-link detector
  const heartbeatTimer = supported
    ? setInterval(() => {
        if (!myUid) return;
        const now = performance.now();
        let dirty = false;
        for (const entry of peers.values()) {
          if (entry.dc?.readyState === 'open') {
            sendHeartbeat(entry);
            if (now - entry.lastRx >= STALE_TIMEOUT_MS) dirty = true;
          }
        }
        if (dirty) scheduleReport();
      }, HEARTBEAT_INTERVAL_MS)
    : null;

  function startSession(uid, serverIceServers) {
    reset();
    myUid = uid;
    if (Array.isArray(serverIceServers) && serverIceServers.length > 0) {
      activeIceServers = serverIceServers;
    }
  }

  function isDirect(peerUid) {
    const entry = peers.get(peerUid);
    if (!entry || entry.dc?.readyState !== 'open') return false;
    return performance.now() - entry.lastRx < STALE_TIMEOUT_MS;
  }

  function reset() {
    if (reportTimer) {
      clearTimeout(reportTimer);
      reportTimer = null;
    }
    for (const entry of peers.values()) {
      try { entry.dc?.close(); } catch {}
      try { entry.pc?.close(); } catch {}
    }
    peers.clear();
    myUid = 0;
    lastReportedKey = '';
  }

  function destroy() {
    reset();
    if (heartbeatTimer) clearInterval(heartbeatTimer);
  }

  return {
    supported,
    startSession,
    handleSignal,
    broadcastPose,
    reconcile,
    isDirect,
    directCount: () => getDirectUids().length,
    reset,
    destroy
  };
}
