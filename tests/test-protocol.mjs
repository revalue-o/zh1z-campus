// Integration tests for Node backend:
// 1) Appearance & legacy/modern outfit protocol
// 2) Chat moderation (NFKC, traditional Chinese, hot-reload, invalid UTF-8 survival, near/all scope, nickname dedup)
// 3) WebRTC Signaling + Mutual P2P Pose Suppression + Instant Automatic WS Fallback
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { createCampusServer } from '../server/src/index.mjs';
import { encode } from '../server/src/room.mjs';

function openClient(url, origin = 'http://localhost') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { Origin: origin } });
    const textQueue = [];
    const binQueue = [];
    let waiters = [];

    const flush = () => {
      const remaining = [];
      for (const w of waiters) {
        if (w.kind === 'json') {
          const idx = w.op ? textQueue.findIndex((m) => m[0] === w.op) : 0;
          if (idx >= 0 && textQueue.length > 0) {
            const [item] = textQueue.splice(idx, 1);
            clearTimeout(w.timer);
            w.resolve(item);
            continue;
          }
        } else if (w.kind === 'bin' && binQueue.length > 0) {
          const item = binQueue.shift();
          clearTimeout(w.timer);
          w.resolve(item);
          continue;
        }
        remaining.push(w);
      }
      waiters = remaining;
    };

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        binQueue.push(Buffer.from(data));
      } else {
        textQueue.push(JSON.parse(data.toString('utf8')));
      }
      flush();
    });

    ws.nextJson = (op = null, timeoutMs = 2500) =>
      new Promise((res, rej) => {
        const idx = op ? textQueue.findIndex((m) => m[0] === op) : 0;
        if (idx >= 0 && textQueue.length > 0) {
          return res(textQueue.splice(idx, 1)[0]);
        }
        const timer = setTimeout(() => rej(new Error(`Timeout waiting for JSON ${op || '*'}`)), timeoutMs);
        waiters.push({ kind: 'json', op, resolve: res, timer });
      });

    ws.nextBin = (timeoutMs = 1500) =>
      new Promise((res, rej) => {
        if (binQueue.length > 0) return res(binQueue.shift());
        const timer = setTimeout(() => rej(new Error('Timeout waiting for binary pose')), timeoutMs);
        waiters.push({ kind: 'bin', resolve: res, timer });
      });

    ws.drainBins = () => binQueue.splice(0);

    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function testAppearance() {
  const srv = createCampusServer({ host: '127.0.0.1', port: 0, origins: 'http://localhost', football: false });
  const { port } = await srv.start();
  const url = `ws://127.0.0.1:${port}/campus/live`;
  try {
    for (let color = 0; color < 8; color++) {
      for (const kit of [0, 8, 9]) {
        assert.deepEqual(srv.room.appearance('test', color, kit), ['test', color, kit]);
      }
    }
    for (const invalid of [[10], [-1], [8, 9], [true, 0], [4, 1], [2, false]]) {
      assert.throws(() => srv.room.appearance('test', ...invalid));
    }

    const oldClient = await openClient(url);
    const newClient = await openClient(url);
    try {
      oldClient.send(encode('join', 'older', 8));
      const selfOld = await oldClient.nextJson('self');
      assert.equal(selfOld[3], 'uniform-v1');
      await oldClient.nextJson('list');

      newClient.send(encode('join', 'newer', 6));
      const selfNew = await newClient.nextJson('self');
      assert.equal(selfNew[4], 'outfit-v2');
      assert.deepEqual(await oldClient.nextJson('list'), await newClient.nextJson('list'));

      for (const [sender, look, expectedColor, expectedKits] of [
        [newClient, ['newer', 6, 9], 6, { '1': 8, '2': 9 }],
        [oldClient, ['older', 9], 6, { '1': 9, '2': 9 }],
        [newClient, ['newer', 2, 9], 2, { '1': 9, '2': 9 }],
        [newClient, ['newer', 2, 0], 2, { '1': 9 }]
      ]) {
        await delay(180);
        sender.send(encode('look', ...look));
        const pktOld = await oldClient.nextJson('list');
        const pktNew = await newClient.nextJson('list');
        assert.deepEqual(pktOld, pktNew);
        assert.deepEqual(pktOld, ['list', [[1, 'older', 0], [2, 'newer', expectedColor]], srv.room.limit, expectedKits]);
      }
    } finally {
      oldClient.close();
      newClient.close();
    }
  } finally {
    await srv.close();
  }
  console.log('PASS appearance: 24 outfit combinations, validation, legacy & modern clients');
}

async function testChatAndModeration() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-words-'));
  const wordsFile = path.join(tmpDir, 'words.txt');
  const srv = createCampusServer({
    host: '127.0.0.1',
    port: 0,
    origins: 'http://localhost',
    wordsPath: wordsFile,
    football: false
  });
  const { port } = await srv.start();
  const url = `ws://127.0.0.1:${port}/campus/live`;

  try {
    srv.room.words.reload();
    for (const blocked of ['示例禁词', '示。例_禁词', 'ＴＥＳＴ phrase']) {
      assert.equal(srv.room.words.isBlocked(blocked), true);
    }
    for (const clean of ['高一六班四人', '珠海一中', 'test']) {
      assert.equal(srv.room.words.isBlocked(clean), false);
    }
    fs.writeFileSync(wordsFile, '# test\n测试词\n', 'utf8');
    srv.room.words.reload();
    assert.equal(srv.room.words.isBlocked('测 试词'), true);

    // Invalid UTF-8 must retain last known good word list
    fs.writeFileSync(wordsFile, Buffer.from([0xff]));
    srv.room.words.reload();
    assert.equal(srv.room.words.isBlocked('测试词'), true);

    fs.unlinkSync(wordsFile);
    srv.room.words.reload();

    const a = await openClient(url);
    const b = await openClient(url);
    try {
      a.send(encode('join', 'tester0', 0));
      await a.nextJson('self');
      await a.nextJson('list');
      b.send(encode('join', 'tester1', 1));
      await b.nextJson('self');
      await a.nextJson('list');
      await b.nextJson('list');

      a.send(encode('move', 0, 0, 0, 0, 0));
      b.send(encode('move', 0, 0, 0, 0, 0));
      await delay(120);

      for (const [scope, sender, other] of [['near', a, b], ['all', b, a]]) {
        sender.send(encode('say', scope, '示_例。禁词'));
        const priv = await sender.nextJson('say');
        assert(priv[3].includes('未发送') && !priv[3].includes('示例'));
        await delay(2030);
        sender.send(encode('say', scope, '操场见！'));
        assert.deepEqual((await sender.nextJson('say')).slice(2), [scope, '操场见！']);
        assert.deepEqual((await other.nextJson('say')).slice(2), [scope, '操场见！']);
      }
    } finally {
      a.close();
      b.close();
    }

    await delay(80);

    // Nickname deduplication & dynamic moderation rename
    const c1 = await openClient(url);
    const c2 = await openClient(url);
    try {
      c1.send(encode('join', '校园路人', 3));
      await c1.nextJson('list');
      c2.send(encode('join', '示_例禁词', 6));
      for (const ws of [c1, c2]) {
        const rows = (await ws.nextJson('list'))[1];
        assert(/^zh1z_\d{4}$/.test(rows[1][1]) && rows[1][2] === 6);
      }
      await delay(180);
      c2.send(encode('look', 'TestPhrase', 5));
      for (const ws of [c1, c2]) {
        const rows = (await ws.nextJson('list'))[1];
        assert(/^zh1z_\d{4}$/.test(rows[1][1]) && rows[1][2] === 5);
      }
      fs.writeFileSync(wordsFile, '路人\n示例禁词\n', 'utf8');
      srv.room.refreshModeration();
      assert.equal(srv.room.words.isBlocked('校园路人'), true);
      for (const ws of [c1, c2]) {
        const rows = (await ws.nextJson('list'))[1];
        assert(/^zh1z_\d{4}$/.test(rows[0][1]) && rows[0][2] === 3);
        assert.notEqual(rows[0][1], rows[1][1]);
      }
      await delay(180);
      c1.send(encode('look', '校友', 2));
      assert.deepEqual((await c2.nextJson('list'))[1][0].slice(1), ['校友', 2]);
    } finally {
      c1.close();
      c2.close();
    }
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log('PASS chat & moderation: NFKC, traditional Chinese, hot-reload, near/all, nickname dedup');
}

async function testWebRtcSignalingAndWsFallback() {
  const srv = createCampusServer({ host: '127.0.0.1', port: 0, origins: 'http://localhost', football: false });
  const { port } = await srv.start();
  const url = `ws://127.0.0.1:${port}/campus/live`;

  const rtcA = await openClient(url);
  const rtcB = await openClient(url);
  const wsOnlyC = await openClient(url);

  try {
    // A & B advertise rtc-v1; C is a WS-only fallback peer
    rtcA.send(encode('join', 'peerA', 1, 0, 'rtc-v1'));
    const selfA = await rtcA.nextJson('self');
    assert(selfA.includes('rtc-v1'), 'Server must acknowledge rtc-v1');
    await rtcA.nextJson('list');

    rtcB.send(encode('join', 'peerB', 2, 8, 'rtc-v1'));
    await rtcB.nextJson('self');
    await rtcA.nextJson('list');
    await rtcB.nextJson('list');

    wsOnlyC.send(encode('join', 'legacyC', 3));
    await wsOnlyC.nextJson('self');
    const listAtA = await rtcA.nextJson('list');
    await rtcB.nextJson('list');
    const listAtC = await wsOnlyC.nextJson('list');

    // RTC clients receive RTC peer list [1, 2]; legacy client receives standard 4-element list
    assert.deepEqual(listAtA[4], [1, 2]);
    assert.equal(listAtC.length, 4);

    // 1. Verify WebRTC signaling relay (offer / answer / ice) between A (uid=1) and B (uid=2)
    rtcA.send(encode('rtc', 2, 'offer', { type: 'offer', sdp: 'v=0\r\nmock-offer' }));
    const offerAtB = await rtcB.nextJson('rtc');
    assert.deepEqual(offerAtB, ['rtc', 1, 'offer', { type: 'offer', sdp: 'v=0\r\nmock-offer' }]);

    rtcB.send(encode('rtc', 1, 'answer', { type: 'answer', sdp: 'v=0\r\nmock-answer' }));
    const answerAtA = await rtcA.nextJson('rtc');
    assert.deepEqual(answerAtA, ['rtc', 2, 'answer', { type: 'answer', sdp: 'v=0\r\nmock-answer' }]);

    rtcA.send(encode('rtc', 2, 'ice', { candidate: 'candidate:1 1 UDP 2122252543 192.168.1.2 51234 typ host' }));
    const iceAtB = await rtcB.nextJson('rtc');
    assert.equal(iceAtB[0], 'rtc');
    assert.equal(iceAtB[1], 1);
    assert.equal(iceAtB[2], 'ice');

    // 2. Before P2P DataChannel connects, all 3 receive WS binary pose updates
    rtcA.send(encode('pose', 100, 0, 100, 0, 0));
    rtcB.send(encode('pose', 120, 0, 100, 0, 0));
    wsOnlyC.send(encode('pose', 140, 0, 100, 0, 0));
    await delay(160);
    assert(rtcA.drainBins().length > 0, 'A should receive initial WS poses before P2P opens');
    assert(rtcB.drainBins().length > 0, 'B should receive initial WS poses before P2P opens');
    assert(wsOnlyC.drainBins().length > 0, 'C should receive initial WS poses');

    // 3. A & B mutually confirm P2P DataChannel open -> server suppresses redundant WS relay between A & B,
    //    while STILL relaying B's movement to WS-only C!
    rtcA.send(encode('rtcPeers', [2]));
    rtcB.send(encode('rtcPeers', [1]));
    await delay(60);
    rtcA.drainBins();
    rtcB.drainBins();
    wsOnlyC.drainBins();

    rtcB.send(encode('pose', 200, 0, 100, 50, 2));
    await delay(160);

    const binsAtA = rtcA.drainBins();
    const binsAtC = wsOnlyC.drainBins();
    assert.equal(binsAtA.length, 0, 'Server must suppress WS movement relay between mutual WebRTC P2P peers');
    assert(binsAtC.length > 0, 'Server must continue relaying B movement to WS-only fallback peer C');
    assert.equal(binsAtC[0].readUInt16LE(0), 2);
    assert.equal(binsAtC[0].readInt16LE(2), 200);

    // 4. Simulate P2P DataChannel drop on A (rtcPeers -> []) -> Server must IMMEDIATELY fall back to WS relay!
    rtcA.send(encode('rtcPeers', []));
    const fallbackBin = await rtcA.nextBin(800);
    assert.equal(fallbackBin.readUInt16LE(0), 2);
    assert.equal(fallbackBin.readInt16LE(2), 200, 'Immediate WS fallback must push B latest pose to A');
  } finally {
    rtcA.close();
    rtcB.close();
    wsOnlyC.close();
    await srv.close();
  }
  console.log('PASS WebRTC + WS fallback: signaling relay, mutual P2P suppression, hybrid peer routing, instant WS fallback');
}

async function testMobileNetworkSwitchReconnect() {
  const srv = createCampusServer({ host: '127.0.0.1', port: 0, origins: 'http://localhost', football: false });
  const { port } = await srv.start();
  const url = `ws://127.0.0.1:${port}/campus/live`;

  const observer = await openClient(url);
  const wifiSocket = await openClient(url);
  let cellularSocket = null;

  try {
    observer.send(encode('join', 'observer', 1));
    await observer.nextJson('self');
    await observer.nextJson('list');

    const sid = 'sid:a1b2c3d4e5f60718293a4b5c6d7e8f90';
    wifiSocket.send(encode('join', '手机同学', 4, 8, 'rtc-v1', sid));
    const selfWifi = await wifiSocket.nextJson('self');
    const wifiUid = selfWifi[1];
    await observer.nextJson('list');
    await wifiSocket.nextJson('list');

    // Simulate mobile Wi-Fi -> 5G handover: wifiSocket is NOT closed yet (half-open TCP zombie on server!),
    // while phone opens cellularSocket with the exact same per-tab sid & nickname!
    let wifiClosedCode = 0;
    const wifiClosedPromise = new Promise((res) => wifiSocket.once('close', (code) => { wifiClosedCode = code; res(code); }));

    cellularSocket = await openClient(url);
    cellularSocket.send(encode('join', '手机同学', 4, 8, 'rtc-v1', sid));

    const selfCell = await cellularSocket.nextJson('self');
    const cellUid = selfCell[1];
    const listAtObserver = await observer.nextJson('list');
    const listAtCell = await cellularSocket.nextJson('list');
    await wifiClosedPromise;

    assert.equal(wifiClosedCode, 4000, 'Stale half-open Wi-Fi socket must be evicted with 4000');
    assert.notEqual(cellUid, wifiUid, 'Reconnected mobile client must rotate UID so peers drop stale avatar/RTC');
    assert.equal(listAtObserver[1].length, 2, 'Room must NOT have a duplicate ghost user (still 2 players total)');
    assert.equal(listAtCell[1].length, 2);
    const mobileRow = listAtObserver[1].find((r) => r[0] === cellUid);
    assert.deepEqual(mobileRow, [cellUid, '手机同学', 4], 'Original nickname must be preserved without rename');

    // Also verify fast handover ping -> pong probe
    cellularSocket.send(encode('ping'));
    const pong = await cellularSocket.nextJson('pong');
    assert.deepEqual(pong, ['pong']);
  } finally {
    observer.close();
    wifiSocket.close();
    cellularSocket?.close();
    await srv.close();
  }
  console.log('PASS mobile network switch: instant zombie eviction, 0 duplicate users, nickname preserved, UID rotated');
}

await testAppearance();
await testChatAndModeration();
await testWebRtcSignalingAndWsFallback();
await testMobileNetworkSwitchReconnect();
