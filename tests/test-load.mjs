// 256-client concurrency, invalid Origin rejection, capacity 4013 rejection,
// spatial AOI partitioning, p95 latency, and ISOLATED SERVER <1 vCPU utilization benchmark!
// Spawns server/src/index.mjs in an independent child process so /healthz reports pure server CPU core usage.
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = path.resolve(__dirname, '../server/src/index.mjs');
const ORIGIN = 'http://127.0.0.1:18776';
const PORT = 18775;
const LIMIT = 256;
const GROUP_SIZE = LIMIT / 8;

async function queryHealth() {
  const res = await fetch(`http://127.0.0.1:${PORT}/healthz`);
  if (!res.ok) throw new Error(`Health HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const serverProc = spawn(
    process.execPath,
    ['--max-old-space-size=192', SERVER_ENTRY],
    {
      env: {
        ...process.env,
        CAMPUS_HOST: '127.0.0.1',
        CAMPUS_PORT: String(PORT),
        CAMPUS_LIMIT: String(LIMIT),
        CAMPUS_ORIGINS: ORIGIN,
        CAMPUS_FOOTBALL: '0'
      },
      stdio: ['ignore', 'pipe', 'inherit']
    }
  );

  serverProc.stdout.on('data', (chunk) => process.stdout.write(chunk));

  try {
    // Wait for server readiness & verify idle hibernation state
    let bootHealth = null;
    for (let i = 0; i < 40; i++) {
      try {
        bootHealth = await queryHealth();
        if (bootHealth.ok) break;
      } catch {}
      await delay(50);
    }
    assert(bootHealth?.ok, 'Standalone Node server failed to boot');
    assert.equal(bootHealth.hibernating, true, 'Empty server must hibernate at 0% CPU');

    const url = `ws://127.0.0.1:${PORT}/campus/live`;

    // 1. Reject invalid Origin with HTTP 403
    await new Promise((resolve, reject) => {
      const bad = new WebSocket(url, { headers: { Origin: 'https://invalid.example' } });
      bad.once('open', () => reject(new Error('Bad origin was accepted')));
      bad.once('unexpected-response', (_req, res) => {
        assert.equal(res.statusCode, 403);
        res.resume();
        resolve();
      });
      bad.once('error', () => resolve());
    });

    const connections = [];
    const counts = new Array(LIMIT).fill(0);
    const poses = Array.from({ length: LIMIT }, () => new Map());
    const flags = Array.from({ length: LIMIT }, () => new Map());
    const stamps = new Map();
    const latency = [];
    const chat = Array.from({ length: LIMIT }, () => []);
    let names = [];

    try {
      // 2. Connect 256 clients + verify 257th rejected with 4013
      for (let i = 0; i <= LIMIT; i++) {
        const ws = new WebSocket(url, { headers: { Origin: ORIGIN } });
        await new Promise((res, rej) => {
          ws.once('open', res);
          ws.once('error', rej);
        });
        ws.send(JSON.stringify(['join', 'zh1z_0001', i % 8]));

        if (i === LIMIT) {
          const code = await new Promise((res) => ws.once('close', (c) => res(c)));
          assert.equal(code, 4013, '257th connection must close with 4013 full');
          break;
        }

        const idx = i;
        ws.on('message', (data, isBinary) => {
          if (isBinary) {
            const buf = Buffer.from(data);
            assert.equal(buf.length % 11, 0);
            counts[idx] += buf.length;
            if (idx === 0 || idx === 1 || idx === LIMIT - 1) {
              for (let off = 0; off < buf.length; off += 11) {
                const uid = buf.readUInt16LE(off);
                const x = buf.readInt16LE(off + 2);
                const y = buf.readInt16LE(off + 4);
                const z = buf.readInt16LE(off + 6);
                const air = buf.readUInt8(off + 10);
                assert.notEqual(uid, idx + 1);
                flags[idx].set(uid, air);
                if (x === -32768) {
                  poses[idx].delete(uid);
                } else {
                  poses[idx].set(uid, [x, y, z]);
                  if (idx === 1 && uid === 1 && stamps.has(x)) {
                    latency.push(performance.now() - stamps.get(x));
                  }
                }
              }
            }
          } else {
            const msg = JSON.parse(data.toString('utf8'));
            if (msg[0] === 'say') chat[idx].push(msg.at(-1));
            if (idx === 0 && msg[0] === 'list') {
              assert.equal(msg[2], LIMIT);
              names = msg[1].map((r) => r[1]);
            }
          }
        });
        connections.push(ws);
      }

      await delay(150);

      // 3. Phase 0: 256 players packed in 1 plaza (extreme O(N^2) worst case);
      //    Phase 1: 8 spatial groups 110m apart (typical campus distribution)
      let lastX = 0;
      for (let phase = 0; phase < 2; phase++) {
        const healthBefore = await queryHealth();
        const start = performance.now();
        stamps.clear();
        latency.length = 0;
        counts.fill(0);

        for (let step = 0; step < 120; step++) {
          const x = step * 9;
          lastX = x;
          stamps.set(x, performance.now());
          for (let i = 0; i < connections.length; i++) {
            const z =
              phase === 0
                ? i * 15
                : (Math.floor(i / GROUP_SIZE) % 4 - 2) * 5500 + (i % GROUP_SIZE) * 23;
            const dx = phase && i >= LIMIT / 2 ? 5500 : 0;
            connections[i].send(JSON.stringify(['move', x + dx, 0, z, 40, step % 2]));
          }
          if (step === 4 && phase === 0) {
            connections[0].send('["say","near","nearby"]');
            connections[0].send('["say","all","limited"]');
          }
          if (step === 36 && phase === 1) {
            connections[0].send('["say","all","everyone"]');
          }
          const targetTime = start + (step + 1) * 100;
          const waitMs = Math.max(0, targetTime - performance.now());
          if (waitMs > 0) await delay(waitMs);
        }

        await delay(180);
        const elapsedMs = performance.now() - start;
        const healthAfter = await queryHealth();
        const serverCpuDeltaMs = healthAfter.cpuTotalMs - healthBefore.cpuTotalMs;
        const cpuCores = serverCpuDeltaMs / elapsedMs;

        const sortedLat = [...latency].sort((a, b) => a - b);
        const p95 = sortedLat[Math.floor(0.95 * sortedLat.length)] || 0;
        const mbps = (counts.reduce((s, n) => s + n, 0) * 8) / 1e3 / elapsedMs;

        console.log(
          `[Load Phase ${phase}] groups=${phase ? 8 : 1} payload=${mbps.toFixed(3)} Mbps ` +
          `samples=${latency.length} p95=${p95.toFixed(1)} ms ` +
          `server_cpu=${cpuCores.toFixed(3)} cores (${(cpuCores * 100).toFixed(1)}% of 1 core) rss=${healthAfter.rssMB} MB`
        );

        assert(cpuCores < 0.55, `Server CPU ${cpuCores.toFixed(3)} cores exceeded <1 core budget!`);
        assert(latency.length >= 92 && p95 < 200, `Expected >=92 samples & p95 < 200ms, got (${latency.length}, ${p95})`);
        const expected = (phase ? GROUP_SIZE : LIMIT) - 1;
        for (const probe of [0, 1, LIMIT - 1]) {
          assert.equal(poses[probe].size, expected);
        }
        assert(Math.min(...counts) > expected * 11 * 90);
      }

      // 4. Lone returning client receives stationary neighbors immediately; stationary room does zero rebroadcast
      connections[LIMIT - 1].send(JSON.stringify(['move', lastX, 0, -11000, 0, 0]));
      await delay(350);
      assert(poses[LIMIT - 1].has(1) && poses[0].has(LIMIT) && !poses[LIMIT - 1].has(LIMIT - 1));
      const checkpoint = counts.reduce((s, n) => s + n, 0);
      await delay(400);
      assert.equal(counts.reduce((s, n) => s + n, 0), checkpoint);

      // 5. Pose flags: laugh (2) & broom riding (9) vs legacy client (air bit & 1)
      connections[1].send('["pose",1071,0,-10977,40,0]');
      connections[0].send('["pose",1071,0,-11000,40,2]');
      await delay(350);
      assert.equal(flags[1].get(1), 2);
      assert.equal(flags[LIMIT - 1].get(1), 0);

      connections[0].send('["pose",1071,70,-11000,40,9]');
      await delay(350);
      assert.equal(flags[1].get(1), 9);
      assert.equal(flags[LIMIT - 1].get(1), 1);

      connections[0].send('["pose",1071,0,-11000,40,0]');
      await delay(350);
      assert.equal(flags[1].get(1), 0);
      assert.equal(flags[LIMIT - 1].get(1), 0);

      assert.equal(new Set(names).size, LIMIT);
      assert.deepEqual(chat[1], ['nearby', 'everyone']);
      assert.deepEqual(chat[LIMIT - 1], ['everyone']);

      // 6. Slot reuse after disconnect
      await new Promise((res) => {
        connections[LIMIT - 1].once('close', res);
        connections[LIMIT - 1].close();
      });
      await delay(50);

      const replacement = new WebSocket(url, { headers: { Origin: ORIGIN } });
      await new Promise((res, rej) => {
        replacement.once('open', res);
        replacement.once('error', rej);
      });
      const repMsgs = [];
      replacement.on('message', (d, bin) => {
        if (!bin) repMsgs.push(JSON.parse(d.toString('utf8')));
      });
      replacement.send('["join","replacement",2]');
      await delay(120);
      assert.equal(repMsgs[0][0], 'self');
      const listMsg = repMsgs.find((m) => m[0] === 'list');
      assert(listMsg && listMsg[1].length === LIMIT && listMsg[2] === LIMIT);
      replacement.close();
    } finally {
      await Promise.all(
        connections.map(
          (c) =>
            new Promise((res) => {
              if (c.readyState === WebSocket.CLOSED) return res();
              c.once('close', res);
              c.close();
            })
        )
      );
    }

    // Verify server returns to 0% CPU hibernation once all players disconnect
    await delay(250);
    const endHealth = await queryHealth();
    assert.equal(endHealth.online, 0);
    assert.equal(endHealth.hibernating, true, 'Server must return to 0% CPU hibernation when room empties');
    console.log(
      `PASS 256-client load & <1 vCPU check | idle hibernation verified, peak RSS ${endHealth.rssMB} MB`
    );
  } finally {
    serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
