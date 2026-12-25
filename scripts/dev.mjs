// Local decoupled development launcher (Pure Node.js, replaces start.py & online/preview.py).
// - Builds static EdgeOne frontend into frontend/dist
// - Serves frontend/dist on http://127.0.0.1:18784 (simulating EdgeOne Pages static edge host)
// - Starts standalone Node backend on ws://127.0.0.1:18785/campus/live
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildFrontend } from '../frontend/scripts/build.mjs';
import { createCampusServer } from '../server/src/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'frontend/dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

function checkPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host });
    sock.once('connect', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(true);
    });
  });
}

export function createStaticEdgePreviewServer(distDir = DIST, port = 18784, host = '127.0.0.1') {
  const server = http.createServer((req, res) => {
    const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
    let relPath = rawPath;
    if (relPath === '/' || relPath === '/campus' || relPath === '/campus/') {
      relPath = '/index.html';
    }
    const safePath = path.normalize(path.join(distDir, relPath));
    if (!safePath.startsWith(distDir) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    const isImmutable = /^\/(campus-[a-f0-9]+\.bin|tour-[a-f0-9]+\.js|vendor\/)/.test(relPath);
    const stat = fs.statSync(safePath);

    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache'
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(safePath).pipe(res);
  });

  return {
    server,
    start: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve({ host, port }));
      }),
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) return resolve();
        server.close(() => resolve());
      })
  };
}

function openBrowser(url) {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) {
    throw new Error('请升级到 Node.js 22 或更高版本。');
  }

  if (args.has('--check')) {
    const { runAllChecks } = await import('./check.mjs');
    await runAllChecks();
    return;
  }

  await buildFrontend();
  if (args.has('--build')) return;

  const onlyServe = args.has('--serve-only');
  for (const port of [18784, 18785]) {
    if (!(await checkPortFree(port))) {
      throw new Error(`本机端口 ${port} 已占用。如已启动本项目，直接刷新浏览器页面即可。`);
    }
  }

  const staticSrv = createStaticEdgePreviewServer(DIST, 18784, '127.0.0.1');
  const liveSrv = createCampusServer({
    host: '127.0.0.1',
    port: 18785,
    football: true,
    origins: 'http://127.0.0.1:18784 http://localhost:18784'
  });

  await Promise.all([staticSrv.start(), liveSrv.start()]);
  const url = 'http://127.0.0.1:18784/';
  console.log(`[Static Edge Preview] ${url}`);
  console.log(`[Node Live Backend]   ws://127.0.0.1:18785/campus/live`);
  console.log('按 Ctrl+C 结束本地试玩。');

  if (!args.has('--no-open') && !onlyServe) {
    openBrowser(url);
  }

  const shutdown = async () => {
    await Promise.allSettled([staticSrv.close(), liveSrv.close()]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`启动失败：${err.message || err}`);
    process.exit(1);
  });
}
