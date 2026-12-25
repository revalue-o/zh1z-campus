// Ultra-lightweight (<1 vCPU) Non-Blocking Async Event-Driven Campus Room:
// - Single-threaded non-blocking libuv event loop + zero runtime sync disk I/O
// - Idle hibernation (0.00% CPU when room is empty) & dynamic 10Hz <-> 30Hz physics gear-shifting
// - Integer-keyed 20m Spatial Hash Grid AOI + pre-allocated contiguous slab binary delta packing
// - WebRTC P2P DataChannel signaling (offer/answer/ice) + mutual P2P pose bypass + instant WS fallback
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import { Pitch, STEP } from './football.mjs';
import { WordFilter, stripControlChars } from './moderation.mjs';

const NICK_RE = /^[A-Za-z0-9_\u4e00-\u9fff]{1,14}$/;
const MAX_WRITE_BUFFER = 65536;
const AOI_RADIUS = 85 * 50; // 85m in 2cm units
const NEAR_CHAT_RADIUS = 1500; // 30m in 2cm units

const isStrictInt = (v) => typeof v === 'number' && Number.isInteger(v);

export function encode(...items) {
  return JSON.stringify(items);
}

export function packPoseRecord(buf, offset, uid, x, y, z, yaw, flags) {
  buf.writeUInt16LE(uid, offset);
  buf.writeInt16LE(x, offset + 2);
  buf.writeInt16LE(y, offset + 4);
  buf.writeInt16LE(z, offset + 6);
  buf.writeInt16LE(yaw, offset + 8);
  buf.writeUInt8(flags, offset + 10);
}

export class CampusRoom {
  constructor(options = {}) {
    this.limit = options.limit ?? 256;
    this.enableFootball = options.football !== false;
    this.pitch = this.enableFootball ? new Pitch(options.clock) : null;
    this.words = new WordFilter(options.wordsPath ?? 'local/words.txt');
    this.words.reload();
    this.denyPath = options.denyPath ?? 'local/deny.txt';
    this._denyMtimeMs = -1;
    this._denySet = new Set();
    this._denyChecking = false;
    this.iceServers = options.iceServers ?? null;

    this.players = new Map();   // ws -> Player
    this.byUid = new Map();     // uid -> ws
    this.bySession = new Map(); // sid -> ws (evicts half-open zombie sockets on mobile network switch)
    this.seen = new Map();      // ws -> Set<ws>
    this.lastPoseRef = new Map(); // ws -> pose tuple reference

    // Reusable scratch buffer for zero-array-allocation binary delta assembly
    this._scratchSlab = Buffer.allocUnsafe((this.limit + 4) * 11);

    this.peak = 0;
    this.fullAttempts = 0;
    this._loopTimer = null;
    this._running = false;
    this._hibernating = false;
    this._wakeStep = null;
  }

  emit(packet, recipients = null) {
    const targets = recipients === null ? this.players.keys() : recipients;
    const isBinary = Buffer.isBuffer(packet) || packet instanceof Uint8Array;
    const sendOpts = { binary: isBinary, compress: false };
    for (const ws of targets) {
      if (!ws || ws.readyState !== 1) continue;
      if (ws.bufferedAmount > MAX_WRITE_BUFFER) {
        try { ws.terminate(); } catch {}
        continue;
      }
      try {
        ws.send(packet, sendOpts);
      } catch {}
    }
  }

  appearance(name, color, kit = undefined, me = null) {
    if (!isStrictInt(color)) throw new Error('Invalid color');
    if (kit === undefined) {
      if (color >= 8) {
        kit = color;
        color = 0;
      } else {
        kit = 0;
      }
    }
    if (!isStrictInt(kit) || (kit !== 0 && kit !== 8 && kit !== 9)) {
      throw new Error('Invalid kit');
    }
    const [resolvedName, resolvedColor] = this.identity(name, color, me);
    return [resolvedName, resolvedColor, kit];
  }

  identity(name, color, me = null) {
    if (!isStrictInt(color) || color < 0 || color >= 8) {
      throw new Error('Invalid color slot');
    }
    if (typeof name !== 'string' || !NICK_RE.test(name)) {
      throw new Error('Invalid nickname');
    }

    const used = new Set();
    for (const p of this.players.values()) {
      if (p !== me) used.add(p.name.toLowerCase());
    }

    if (!used.has(name.toLowerCase()) && !this.words.isBlocked(name)) {
      return [name, color];
    }

    for (let attempt = 0; attempt < 48; attempt++) {
      const candidate =
        attempt < 32
          ? `zh1z_${String(crypto.randomInt(0, 10000)).padStart(4, '0')}`
          : crypto.randomBytes(5).toString('hex');
      if (!used.has(candidate.toLowerCase()) && !this.words.isBlocked(candidate)) {
        return [candidate, color];
      }
    }
    throw new Error('No available nickname');
  }

  broadcastRoster() {
    if (this.players.size > this.peak) this.peak = this.players.size;
    const rows = [];
    const outfits = {};
    let hasOutfits = false;
    const rtcUids = [];

    for (const p of this.players.values()) {
      rows.push([p.uid, p.name, p.color]);
      if (p.kit) {
        outfits[p.uid] = p.kit;
        hasOutfits = true;
      }
      if (p.rtcCapable) rtcUids.push(p.uid);
    }

    let legacyPacket = null;
    let rtcPacket = null;
    for (const [ws, p] of this.players.entries()) {
      if (p.rtcCapable) {
        rtcPacket ??= encode('list', rows, this.limit, hasOutfits ? outfits : {}, rtcUids);
        this.emit(rtcPacket, [ws]);
      } else {
        legacyPacket ??= hasOutfits
          ? encode('list', rows, this.limit, outfits)
          : encode('list', rows, this.limit);
        this.emit(legacyPacket, [ws]);
      }
    }
  }

  _applyModerationSweep() {
    let changed = false;
    for (const [ws, p] of [...this.players.entries()]) {
      if (this.words.isBlocked(p.name)) {
        try {
          const [newName, newColor] = this.identity(p.name, p.color, p);
          p.name = newName;
          p.color = newColor;
          changed = true;
        } catch {
          try { ws.close(1008); } catch {}
        }
      }
    }
    if (changed) this.broadcastRoster();
  }

  // Retained for deterministic synchronous unit tests
  refreshModeration() {
    if (!this.words.reload()) return;
    this._applyModerationSweep();
  }

  // Non-blocking async hot-reload for production <1 vCPU event loop
  async refreshModerationAsync() {
    const updated = await this.words.reloadAsync();
    if (updated) this._applyModerationSweep();
  }

  async refreshDenyListAsync() {
    if (this._denyChecking) return;
    this._denyChecking = true;
    try {
      const st = await fsp.stat(this.denyPath);
      if (st.mtimeMs !== this._denyMtimeMs) {
        const text = await fsp.readFile(this.denyPath, 'utf8');
        this._denySet = new Set(text.split(/\s+/).filter(Boolean));
        this._denyMtimeMs = st.mtimeMs;
      }
      if (this._denySet.size > 0) {
        for (const [ws, p] of [...this.players.entries()]) {
          if (this._denySet.has(p.addr) || this._denySet.has(p.name)) {
            try { ws.close(4003, 'blocked'); } catch {}
          }
        }
      }
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        this._denySet.clear();
        this._denyMtimeMs = -1;
      }
    } finally {
      this._denyChecking = false;
    }
  }

  movePlayer(p, args, now) {
    if (!Array.isArray(args) || args.length !== 5 || !args.every(isStrictInt)) {
      throw new Error('Invalid move payload');
    }
    const [x, y, z, yaw, flags] = args;
    const allowed = p.football ? [0, 1, 2, 4, 5] : [0, 1, 2];
    if (p.poseFlags) allowed.push(9);
    if (
      Math.max(Math.abs(x), Math.abs(z)) > 30000 ||
      y < -5000 || y > 10000 ||
      Math.abs(yaw) > 3142 ||
      !allowed.includes(flags)
    ) {
      throw new Error('Move out of bounds');
    }

    if (p.pose) {
      const dt = Math.min(1, now - p.moved);
      const cost = Math.hypot(x - p.pose[0], y - p.pose[1], z - p.pose[2]) / 50;
      const budget = Math.min(5, p.credit + 24 * dt);
      if (cost > budget) {
        if (now - p.warped < 1) return;
        p.warped = now;
        p.credit = 5;
      } else {
        p.credit = budget - cost;
      }
    }

    p.pose = [x, y, z, yaw, flags];
    p.moved = now;
    packPoseRecord(p.packet, 0, p.uid, x, y, z, yaw, flags);
    packPoseRecord(p.legacyPacket, 0, p.uid, x, y, z, yaw, flags & 1);
  }

  syncPositions() {
    const cells = new Map();
    const changed = new Set();

    for (const [ws, p] of this.players.entries()) {
      if (!p.pose) continue;
      if (this.lastPoseRef.get(ws) !== p.pose) {
        changed.add(ws);
        this.lastPoseRef.set(ws, p.pose);
      }
      // Integer spatial hash key (zero string allocation per player per tick)
      const cx = Math.floor(p.pose[0] / 1000) + 512;
      const cy = Math.floor(p.pose[1] / 1000) + 512;
      const cz = Math.floor(p.pose[2] / 1000) + 512;
      const cellKey = cx * 1048576 + cy * 1024 + cz;
      let list = cells.get(cellKey);
      if (!list) {
        list = [];
        cells.set(cellKey, list);
      }
      list.push(ws);
    }

    if (this.seen.size > this.players.size) {
      for (const ws of this.seen.keys()) {
        if (!this.players.has(ws)) this.seen.delete(ws);
      }
    }
    if (this.lastPoseRef.size > this.players.size) {
      for (const ws of this.lastPoseRef.keys()) {
        if (!this.players.has(ws)) this.lastPoseRef.delete(ws);
      }
    }

    const groups = [];
    for (const members of cells.values()) {
      const c0 = this.players.get(members[0]).pose;
      let extent = 0;
      for (let i = 1; i < members.length; i++) {
        const ci = this.players.get(members[i]).pose;
        const d = Math.hypot(ci[0] - c0[0], ci[1] - c0[1], ci[2] - c0[2]);
        if (d > extent) extent = d;
      }
      groups.push({ center: c0, extent, members });
    }

    const slab = this._scratchSlab;

    for (let gi = 0; gi < groups.length; gi++) {
      const { center, extent, members } = groups[gi];
      const common = [];
      const boundary = [];

      for (let gj = 0; gj < groups.length; gj++) {
        const other = groups[gj];
        const d = Math.hypot(
          center[0] - other.center[0],
          center[1] - other.center[1],
          center[2] - other.center[2]
        );
        if (d + extent + other.extent <= AOI_RADIUS) {
          for (let k = 0; k < other.members.length; k++) common.push(other.members[k]);
        } else if (d - extent - other.extent <= AOI_RADIUS) {
          for (let k = 0; k < other.members.length; k++) boundary.push(other.members[k]);
        }
      }

      for (let mi = 0; mi < members.length; mi++) {
        const ws = members[mi];
        if (ws.readyState !== 1) continue;
        const receiver = this.players.get(ws);
        const xyz = receiver.pose;
        const visible = new Set();
        for (let k = 0; k < common.length; k++) {
          const m = common[k];
          if (m !== ws) visible.add(m);
        }
        for (let k = 0; k < boundary.length; k++) {
          const cand = boundary[k];
          if (cand === ws) continue;
          const op = this.players.get(cand).pose;
          if (Math.hypot(xyz[0] - op[0], xyz[1] - op[1], xyz[2] - op[2]) <= AOI_RADIUS) {
            visible.add(cand);
          }
        }

        const previous = this.seen.get(ws);
        let writeOff = 0;
        const useModernFlags = receiver.poseFlags;
        const hasDirect = receiver.rtcDirect.size > 0;
        const hasFallbackDirty = receiver.rtcFallbackDirty.size > 0;

        for (const peerWs of visible) {
          const peer = this.players.get(peerWs);
          const newlyVisible = !previous || !previous.has(peerWs);
          const fallbackTriggered = hasFallbackDirty && receiver.rtcFallbackDirty.delete(peer.uid);
          const poseChanged = changed.has(peerWs);

          if (!newlyVisible && !fallbackTriggered && !poseChanged) continue;

          if (
            !newlyVisible &&
            !fallbackTriggered &&
            hasDirect &&
            receiver.rtcDirect.has(peer.uid) &&
            peer.rtcDirect.has(receiver.uid)
          ) {
            continue;
          }

          const pkt = useModernFlags ? peer.packet : peer.legacyPacket;
          pkt.copy(slab, writeOff);
          writeOff += 11;
        }

        if (previous) {
          for (const oldWs of previous) {
            if (!visible.has(oldWs) && this.players.has(oldWs)) {
              packPoseRecord(slab, writeOff, this.players.get(oldWs).uid, -32768, -32768, -32768, 0, 0);
              writeOff += 11;
            }
          }
        }

        if (writeOff > 0) {
          // Single contiguous C++ memcpy into exact outbound frame buffer
          const out = Buffer.from(slab.subarray(0, writeOff));
          this.emit(out, [ws]);
        }
        this.seen.set(ws, visible);
      }
    }
  }

  readMessage(raw, isBinary) {
    if (isBinary) throw new Error('Expected JSON text control frame');
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (text.length > 8192) throw new Error('Frame too large');
    const data = JSON.parse(text);
    if (!Array.isArray(data) || data.length === 0 || typeof data[0] !== 'string') {
      throw new Error('Malformed command');
    }
    const op = data[0];
    if (op !== 'rtc' && text.length > 768) {
      throw new Error('Command exceeds 768B limit');
    }
    return [op, data.slice(1)];
  }

  _removePlayer(ws, broadcast = true) {
    const p = this.players.get(ws);
    if (!p) return null;
    this.players.delete(ws);
    if (this.byUid.get(p.uid) === ws) this.byUid.delete(p.uid);
    if (p.sid && this.bySession.get(p.sid) === ws) this.bySession.delete(p.sid);
    this.seen.delete(ws);
    this.lastPoseRef.delete(ws);
    for (const other of this.players.values()) {
      other.rtcDirect.delete(p.uid);
      other.rtcFallbackDirty.delete(p.uid);
    }
    for (const vis of this.seen.values()) {
      vis.delete(ws);
    }
    if (this.pitch) {
      this.pitch.watchers.delete(ws);
      if (this.players.size === 0) this.pitch.reset();
    }
    if (broadcast) this.broadcastRoster();
    return p;
  }

  attachConnection(ws, addr) {
    let joined = false;
    let player = null;
    let tokens = 36;
    let stamp = performance.now() / 1000;
    let rtcTokens = 32;
    let rtcStamp = stamp;

    const joinTimer = setTimeout(() => {
      if (!joined) {
        try { ws.close(1008); } catch {}
      }
    }, 6000);

    const cleanup = () => {
      clearTimeout(joinTimer);
      if (player) {
        player = null;
        this._removePlayer(ws, true);
      }
    };

    ws.on('message', (raw, isBinary) => {
      try {
        const [op, args] = this.readMessage(raw, isBinary);
        const now = performance.now() / 1000;

        if (!joined) {
          if (op !== 'join' || args.length < 2 || args.length > 6) {
            throw new Error('Expected join');
          }

          let rtcCapable = false;
          let sid = '';
          const lookArgs = [...args];
          while (lookArgs.length > 2 && typeof lookArgs[lookArgs.length - 1] === 'string') {
            const tail = lookArgs[lookArgs.length - 1];
            if (tail === 'rtc-v1') {
              rtcCapable = true;
              lookArgs.pop();
            } else if (/^sid:[0-9a-f]{24,64}$/.test(tail)) {
              sid = tail.slice(4);
              lookArgs.pop();
            } else {
              break;
            }
          }
          if (lookArgs.length !== 2 && lookArgs.length !== 3) {
            throw new Error('Invalid join arguments');
          }

          // Mobile Wi-Fi <-> 5G seamless session takeover:
          // Evict half-open zombie socket BEFORE checking room capacity or nickname uniqueness,
          // and rotate UID so peers immediately clear stale character mesh & dead ICE transport!
          let evictedUid = 0;
          if (sid) {
            const staleWs = this.bySession.get(sid);
            if (staleWs && staleWs !== ws && this.players.has(staleWs)) {
              const evicted = this._removePlayer(staleWs, false);
              evictedUid = evicted ? evicted.uid : 0;
              try {
                staleWs.close(4000, 'replaced');
              } catch {}
              // Force immediate destruction if underlying TCP half-open socket cannot flush FIN
              setTimeout(() => {
                try { staleWs.terminate(); } catch {}
              }, 500).unref?.();
            }
          }

          if (this.players.size >= this.limit) {
            this.fullAttempts++;
            clearTimeout(joinTimer);
            ws.close(4013, 'full');
            return;
          }

          const [name, color, kit] = this.appearance(lookArgs[0], lookArgs[1], lookArgs[2]);
          let uid = 0;
          // Prefer a fresh UID different from evictedUid so remote clients immediately tear down
          // the stale avatar & dead WebRTC PeerConnection from the old network interface
          for (let i = 1; i <= this.limit; i++) {
            if (i !== evictedUid && !this.byUid.has(i)) {
              uid = i;
              break;
            }
          }
          if (!uid && evictedUid && !this.byUid.has(evictedUid)) {
            uid = evictedUid;
          }
          if (!uid) {
            this.fullAttempts++;
            ws.close(4013, 'full');
            return;
          }

          joined = true;
          clearTimeout(joinTimer);
          stamp = rtcStamp = now;

          player = {
            uid,
            sid,
            name,
            color,
            kit,
            addr,
            pose: null,
            packet: Buffer.allocUnsafe(11),
            legacyPacket: Buffer.allocUnsafe(11),
            moved: -10,
            warped: -10,
            edited: -10,
            chatted: -10,
            reacted: -10,
            credit: 5,
            received: now,
            poseFlags: false,
            football: false,
            kicked: -1,
            rtcCapable,
            rtcDirect: new Set(),
            rtcFallbackDirty: new Set()
          };

          this.players.set(ws, player);
          this.byUid.set(uid, ws);
          if (sid) this.bySession.set(sid, ws);

          // Wake hibernating event loop on first player join
          if (this._running && this._hibernating && this._wakeStep) {
            this._hibernating = false;
            this._wakeStep();
          }

          const features = [];
          if (this.pitch) features.push('football-v1');
          features.push('broom-v1');
          if (rtcCapable) {
            features.push('rtc-v1');
            if (this.iceServers) features.push({ iceServers: this.iceServers });
          }

          this.emit(
            encode('self', uid, 'pose-v2', 'uniform-v1', 'outfit-v2', ...features),
            [ws]
          );
          this.broadcastRoster();
          return;
        }

        player.received = now;

        if (op === 'rtc' || op === 'rtcPeers') {
          rtcTokens = Math.min(48, rtcTokens + 24 * (now - rtcStamp)) - 1;
          rtcStamp = now;
          if (rtcTokens < 0) return;

          if (op === 'rtc') {
            if (!player.rtcCapable || args.length !== 3) throw new Error('Invalid rtc frame');
            const [targetUid, signalType, payload] = args;
            if (
              !isStrictInt(targetUid) ||
              targetUid === player.uid ||
              !['offer', 'answer', 'ice'].includes(signalType) ||
              typeof payload !== 'object' ||
              payload === null
            ) {
              throw new Error('Malformed rtc signal');
            }
            const targetWs = this.byUid.get(targetUid);
            const targetPlayer = targetWs ? this.players.get(targetWs) : null;
            if (targetWs && targetPlayer?.rtcCapable) {
              this.emit(encode('rtc', player.uid, signalType, payload), [targetWs]);
            }
            return;
          }

          if (op === 'rtcPeers') {
            if (!player.rtcCapable || !Array.isArray(args[0]) || args[0].length > 64) {
              throw new Error('Invalid rtcPeers');
            }
            const nextSet = new Set();
            for (const id of args[0]) {
              if (isStrictInt(id) && id !== player.uid && this.byUid.has(id)) {
                nextSet.add(id);
              }
            }
            for (const oldId of player.rtcDirect) {
              if (!nextSet.has(oldId)) {
                player.rtcFallbackDirty.add(oldId);
                const otherWs = this.byUid.get(oldId);
                const otherPlayer = otherWs ? this.players.get(otherWs) : null;
                if (otherPlayer) otherPlayer.rtcFallbackDirty.add(player.uid);
              }
            }
            player.rtcDirect = nextSet;
            return;
          }
        }

        tokens = Math.min(36, tokens + 18 * (now - stamp)) - 1;
        stamp = now;
        if (tokens < 0) {
          ws.close(1008);
          return;
        }

        if (op === 'move' || op === 'pose') {
          player.poseFlags = op === 'pose';
          const oldPose = player.pose;
          const prevMoved = player.moved;
          this.movePlayer(player, args, now);
          if (this.pitch && player.football && player.moved !== prevMoved) {
            this.pitch.push(player, oldPose, now - prevMoved);
          }
        } else if (this.pitch && op === 'football' && args.length === 0) {
          player.football = true;
        } else if (this.pitch && player.football && op === 'kick') {
          if (this.pitch.kick(player, args, now)) {
            const watchers = [];
            for (const w of this.pitch.watchers) {
              if (w !== ws) watchers.push(w);
            }
            this.emit(encode('strike', player.uid, args[2]), watchers);
          } else {
            this.emit(encode('miss'), [ws]);
            if (this.pitch.nearby(player)) {
              this.emit(this.pitch.snapshot(), [ws]);
            }
          }
        } else if (op === 'look' && (args.length === 2 || args.length === 3)) {
          if (now - player.edited < 0.15) {
            this.emit(encode('slow'), [ws]);
            this.broadcastRoster();
            return;
          }
          const [newName, newColor, newKit] = this.appearance(args[0], args[1], args[2], player);
          player.name = newName;
          player.color = newColor;
          player.kit = newKit;
          player.edited = now;
          this.broadcastRoster();
        } else if (
          op === 'say' &&
          args.length === 2 &&
          (args[0] === 'all' || args[0] === 'near') &&
          typeof args[1] === 'string'
        ) {
          if (now - player.chatted < 2) {
            this.emit(encode('slow'), [ws]);
            return;
          }
          player.chatted = now;
          const msg = stripControlChars(args[1]);
          if (msg && this.words.isBlocked(msg)) {
            this.emit(encode('say', player.uid, args[0], '【仅自己可见】消息含屏蔽词，未发送。'), [ws]);
          } else if (msg) {
            const recipients = [];
            for (const [c, q] of this.players.entries()) {
              if (
                c === ws ||
                args[0] === 'all' ||
                (player.pose &&
                  q.pose &&
                  Math.hypot(
                    player.pose[0] - q.pose[0],
                    player.pose[1] - q.pose[1],
                    player.pose[2] - q.pose[2]
                  ) <= NEAR_CHAT_RADIUS)
              ) {
                recipients.push(c);
              }
            }
            this.emit(encode('say', player.uid, args[0], msg), recipients);
          }
        } else if (op === 'emote' && args.length === 1 && isStrictInt(args[0]) && args[0] >= 0 && args[0] < 4) {
          if (now - player.reacted >= 1.5) {
            player.reacted = now;
            this.emit(encode('emote', player.uid, args[0]));
          }
        } else if (op === 'ping') {
          this.emit(encode('pong'), [ws]);
        } else {
          throw new Error(`Unknown command: ${op}`);
        }
      } catch {
        try { ws.close(1008); } catch {}
      }
    });

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  }

  startLoop() {
    if (this._running) return;
    this._running = true;
    let deadline = performance.now() / 1000;
    let tick = 0;
    let substep = 0;
    let reportAt = deadline + 60;

    const stepLoop = () => {
      if (!this._running) return;

      // Hibernation mode: 0.000% CPU usage when room is empty (preserves 100% burst credits on <1 vCPU VPS)
      if (this.players.size === 0 && (!this.pitch || !this.pitch.isActive())) {
        this._hibernating = true;
        this._loopTimer = null;
        return;
      }

      // Dynamic gear-shift: 30Hz (33.3ms) ONLY when someone is on/near the football pitch or balls are moving;
      // otherwise 10Hz (100ms) directly!
      let pitchNeeds30Hz = false;
      if (this.pitch) {
        if (this.pitch.isActive()) {
          pitchNeeds30Hz = true;
        } else {
          for (const p of this.players.values()) {
            if (p.football && Pitch.nearby(p)) {
              pitchNeeds30Hz = true;
              break;
            }
          }
        }
      }

      const stepSec = pitchNeeds30Hz ? STEP : 0.1;
      const nowPre = performance.now() / 1000;
      deadline = Math.max(deadline + stepSec, nowPre);

      if (pitchNeeds30Hz) {
        const bodies = [];
        for (const w of this.pitch.watchers) {
          const p = this.players.get(w);
          if (p) bodies.push(p);
        }
        this.pitch.step(bodies);
        substep = (substep + 1) % 3;
        if (substep !== 0) {
          const delayMs = Math.max(0, (deadline - performance.now() / 1000) * 1000);
          this._loopTimer = setTimeout(stepLoop, delayMs);
          return;
        }
        this.pitch.publish(this.players, (pkt, rec) => this.emit(pkt, rec), encode);
      } else {
        substep = 0;
      }

      tick++;
      const now = performance.now() / 1000;

      if (now >= reportAt) {
        let rtcLinks = 0;
        for (const p of this.players.values()) rtcLinks += p.rtcDirect.size;
        console.log(
          `room online=${this.players.size} limit=${this.limit} peak=${this.peak} full_attempts=${this.fullAttempts} rtc_pairs=${Math.floor(rtcLinks / 2)}`
        );
        this.peak = this.players.size;
        this.fullAttempts = 0;
        reportAt = now + 60;
      }

      if (tick % 10 === 0) {
        for (const [ws, p] of this.players.entries()) {
          if (p.pose && (p.pose[4] & 6) !== 0 && now - p.moved > 5) {
            const flags = p.pose[4] & 1;
            p.pose = [p.pose[0], p.pose[1], p.pose[2], p.pose[3], flags];
            packPoseRecord(p.packet, 0, p.uid, p.pose[0], p.pose[1], p.pose[2], p.pose[3], flags);
            packPoseRecord(p.legacyPacket, 0, p.uid, p.pose[0], p.pose[1], p.pose[2], p.pose[3], flags);
          }
          if (now - p.received >= 35 && ws.readyState === 1) {
            try { ws.close(1008); } catch {}
          }
        }
      }

      if (tick % 30 === 0) {
        // Non-blocking async moderation & deny-list polling (zero sync fs calls!)
        this.refreshModerationAsync().catch(() => {});
        this.refreshDenyListAsync().catch(() => {});
      }

      let needsSync = false;
      if (this.seen.size !== this.players.size) {
        needsSync = true;
      } else {
        for (const [ws, p] of this.players.entries()) {
          if (p.pose !== this.lastPoseRef.get(ws) || p.rtcFallbackDirty.size > 0) {
            needsSync = true;
            break;
          }
        }
      }
      if (needsSync) {
        this.syncPositions();
      }

      const delayMs = Math.max(0, (deadline - performance.now() / 1000) * 1000);
      this._loopTimer = setTimeout(stepLoop, delayMs);
    };

    this._wakeStep = () => {
      deadline = performance.now() / 1000;
      if (!this._loopTimer) {
        this._loopTimer = setTimeout(stepLoop, 0);
      }
    };

    this._hibernating = true;
  }

  stopLoop() {
    this._running = false;
    this._hibernating = false;
    if (this._loopTimer) {
      clearTimeout(this._loopTimer);
      this._loopTimer = null;
    }
  }
}
