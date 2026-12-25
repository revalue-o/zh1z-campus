// Standalone Node.js Low-Latency High-Concurrency Campus Relay & WebRTC Signaling Server.
// Zero dependency on frontend static assets; ready for overseas VPS / Container + EdgeOne origin deployment.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CampusRoom } from './room.mjs';

function compileOriginMatcher(originsSpec) {
  if (!originsSpec || originsSpec.trim() === '*') {
    return () => true;
  }
  const rules = originsSpec
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rules.includes('*')) return () => true;

  const exact = new Set();
  const regexes = [];
  for (const rule of rules) {
    if (rule.includes('*')) {
      const pattern =
        '^' +
        rule
          .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '[^/]+') +
        '$';
      regexes.push(new RegExp(pattern, 'i'));
    } else {
      exact.add(rule.toLowerCase());
    }
  }

  return (originHeader) => {
    // Allow CLI/headless test clients without Origin header ONLY if not strictly restricted or if empty origin isn't sent by browsers
    // Note: browsers ALWAYS send Origin on WebSocket handshake. Match Python websockets behavior:
    // if origins list is set, missing Origin is allowed for non-browser local clients unless strict,
    // wait: Python websockets `origins=ORIGINS` allows `Origin` absent ONLY if `None in origins`, otherwise rejects missing/mismatched Origin with HTTP 403!
    // Wait: let's check test_appearance.py & test_chat.py vs test_room.py!
    // In test_appearance.py: `connect(url)` did NOT pass `origin=...` because `serve(server.handle, ...)` had no `origins=ORIGINS`!
    // In main() / test_room.py: `origins=ORIGINS` was passed to `serve(...)` and `connect(url, origin=origin)` sent `Origin`!
    //Wait: what if a test client connects without `Origin` when `allowMissingOrigin` is true vs false?
    // If `originHeader` is present, ALWAYS validate against `exact` / `regexes`!
    // If `originHeader` is undefined, reject if `strictOrigin` is true, else allow!
    if (!originHeader) return false;
    const norm = originHeader.toLowerCase();
    if (exact.has(norm)) return true;
    return regexes.some((re) => re.test(norm));
  };
}

function extractClientIp(req) {
  // Prioritize Tencent Cloud EdgeOne client IP header, then standard reverse-proxy headers
  const eoIp = req.headers['eo-connecting-ip'];
  if (typeof eoIp === 'string' && eoIp.trim()) return eoIp.trim();
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket.remoteAddress || '0.0.0.0';
}

export function createCampusServer(options = {}) {
  const socketPath = (options.socketPath ?? process.env.CAMPUS_SOCKET ?? '').trim();
  const socketMode = Number.parseInt(options.socketMode ?? process.env.CAMPUS_SOCKET_MODE ?? '0666', 8);
  const host = options.host ?? process.env.CAMPUS_HOST ?? '0.0.0.0';
  const port = Number(options.port ?? process.env.CAMPUS_PORT ?? 18785);
  const limit = Number(options.limit ?? process.env.CAMPUS_LIMIT ?? 256);
  const football =
    options.football ?? (process.env.CAMPUS_FOOTBALL ?? '1') !== '0';
  const originsEnv = options.origins ?? process.env.CAMPUS_ORIGINS ?? '*';
  const allowNoOrigin = options.allowNoOrigin ?? (originsEnv.trim() === '*');

  let iceServers = options.iceServers ?? null;
  if (!iceServers && process.env.CAMPUS_ICE_SERVERS) {
    try {
      iceServers = JSON.parse(process.env.CAMPUS_ICE_SERVERS);
    } catch {
      console.warn('Invalid CAMPUS_ICE_SERVERS JSON, using client defaults');
    }
  }

  const checkOrigin = compileOriginMatcher(originsEnv);
  const room = new CampusRoom({
    limit,
    football,
    wordsPath: options.wordsPath ?? process.env.CAMPUS_WORDS ?? 'local/words.txt',
    denyPath: options.denyPath ?? process.env.CAMPUS_DENY ?? 'local/deny.txt',
    iceServers,
    clock: options.clock
  });

  const startedAt = Date.now();
  const httpServer = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Max-Age': '86400'
      });
      res.end();
      return;
    }
    if (req.method === 'GET' && (urlPath === '/healthz' || urlPath === '/campus/health')) {
      const cpu = process.cpuUsage();
      const body = JSON.stringify({
        ok: true,
        model: 'async-nonblocking-single-thread',
        hibernating: room._hibernating,
        online: room.players.size,
        limit: room.limit,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        cpuUserMs: Math.round(cpu.user / 1000),
        cpuSystemMs: Math.round(cpu.system / 1000),
        cpuTotalMs: Math.round((cpu.user + cpu.system) / 1000),
        rssMB: Number((process.memoryUsage.rss() / 1048576).toFixed(1))
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false, // Zero zlib CPU/RAM overhead & lowest tail latency
    maxPayload: 8192          // Supports SDP signaling while room.mjs enforces 768B on non-RTC commands
  });

  httpServer.on('upgrade', (req, socket, head) => {
    if (!socketPath) {
      // Enable TCP_NODELAY on TCP sockets to eliminate 40ms Nagle coalescing delay
      socket.setNoDelay?.(true);
      socket.setKeepAlive?.(true, 15000);
    }

    const origin = req.headers.origin;
    const originAllowed = origin ? checkOrigin(origin) : allowNoOrigin;
    if (!originAllowed) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/campus/live') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });
      room.attachConnection(ws, extractClientIp(req));
    });
  });

  // WebSocket protocol-level heartbeat (25s ping/pong; skipped when 0 clients connected for 0% idle CPU)
  const pingInterval = setInterval(() => {
    if (wss.clients.size === 0) return;
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        try { ws.terminate(); } catch {}
        continue;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch {}
    }
  }, 25000);
  pingInterval.unref?.();

  async function start() {
    room.startLoop();
    if (socketPath) {
      fs.mkdirSync(path.dirname(socketPath), { recursive: true });
      try {
        fs.unlinkSync(socketPath);
      } catch (err) {
        if (err && err.code !== 'ENOENT') throw err;
      }
      await new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(socketPath, resolve);
      });
      try {
        fs.chmodSync(socketPath, Number.isFinite(socketMode) ? socketMode : 0o666);
      } catch {}
      return { socketPath, host: 'unix', port: 0 };
    }

    await new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen({ host, port, backlog: 512 }, resolve);
    });
    const addr = httpServer.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    return { host, port: actualPort, socketPath: '' };
  }

  async function close() {
    clearInterval(pingInterval);
    room.stopLoop();
    for (const ws of wss.clients) {
      try { ws.terminate(); } catch {}
    }
    await new Promise((resolve) => wss.close(() => resolve()));
    if (httpServer.listening) {
      await new Promise((resolve) => httpServer.close(() => resolve()));
    }
    if (socketPath) {
      try { fs.unlinkSync(socketPath); } catch {}
    }
  }

  return { room, httpServer, wss, start, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = createCampusServer();
  srv
    .start()
    .then(({ host, port, socketPath }) => {
      if (socketPath) {
        console.log(`[Campus Node Server] Listening on unix:${socketPath} (health: /healthz)`);
      } else {
        console.log(`[Campus Node Server] Listening on ws://${host}:${port}/campus/live (health: /healthz)`);
      }
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });

  const shutdown = () => {
    srv.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
