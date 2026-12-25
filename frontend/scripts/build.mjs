// Decoupled static frontend build for EdgeOne International / EdgeOne Pages.
// - Compresses campus model under 25 MB (currently ~11.6 MB .bin)
// - Externalizes public libraries (three, three/addons/*, three-mesh-bvh) to domestic low-latency CDNs
// - Copies self-hosted ./vendor fallback assets into dist/vendor/
// - Generates EdgeOne cache & security headers (_headers & edgeone.json)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { restoreRawModelAsync, compressCampusModel } from './compress-model.mjs';
import { mapExport } from './map-export.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(FRONTEND_DIR, '..');
const SRC_DIR = path.join(FRONTEND_DIR, 'src');
const DIST_DIR = path.join(FRONTEND_DIR, 'dist');
const require = createRequire(import.meta.url);

const MAX_EDGEONE_FILE_BYTES = 25 * 1000 * 1000; // 25 MB strict ceiling (< 25 MiB EdgeOne Pages limit)

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const shortHash = (buf) => sha256(buf).slice(0, 16);
const readSrc = (rel) => fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');

function copyDirSubset(srcBase, relFiles, dstBase) {
  for (const rel of relFiles) {
    const src = path.join(srcBase, rel);
    const dst = path.join(dstBase, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

function findPkgDir(pkgName) {
  let dir = path.dirname(require.resolve(pkgName));
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`Cannot locate package root for ${pkgName}`);
    dir = parent;
  }
  return dir;
}

function stageVendorFallback(distDir, appJsText) {
  const threePkgDir = findPkgDir('three');
  const bvhPkgDir = findPkgDir('three-mesh-bvh');
  const jsmRoot = path.join(threePkgDir, 'examples/jsm');

  // Automatically trace every three/addons/* import in app bundle + transitive relative imports inside examples/jsm
  const addonQueue = [];
  const visitedJsm = new Set();
  const addonRe = /three\/addons\/([A-Za-z0-9_./-]+\.js)/g;
  let match;
  while ((match = addonRe.exec(appJsText)) !== null) {
    addonQueue.push(match[1]);
  }

  while (addonQueue.length > 0) {
    const relJsm = addonQueue.pop().replace(/\\/g, '/');
    if (visitedJsm.has(relJsm)) continue;
    visitedJsm.add(relJsm);
    const fullSrc = path.join(jsmRoot, relJsm);
    if (!fs.existsSync(fullSrc)) {
      throw new Error(`Missing Three.js addon in vendor staging: examples/jsm/${relJsm}`);
    }
    const content = fs.readFileSync(fullSrc, 'utf8');
    const relImportRe = /from\s+['"](\.[^'"]+\.js)['"]/g;
    let rm;
    while ((rm = relImportRe.exec(content)) !== null) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relJsm), rm[1]));
      if (!visitedJsm.has(resolved)) addonQueue.push(resolved);
    }
  }

  copyDirSubset(
    threePkgDir,
    [
      'build/three.module.min.js',
      'build/three.core.min.js',
      'LICENSE',
      ...[...visitedJsm].map((f) => `examples/jsm/${f}`)
    ],
    path.join(distDir, 'vendor/three')
  );

  copyDirSubset(
    bvhPkgDir,
    ['build/index.module.js', 'LICENSE'],
    path.join(distDir, 'vendor/three-mesh-bvh')
  );
}

function buildInlineBootstrap({ appFile, modelFile, unpackedBytes, packedBytes, crc, wsOrigin }) {
  // Compact inline bootstrap:
  // 1) Starts fetching / reading IndexedDB-miss model stream in parallel immediately (saving 1 RTT waterfall)
  // 2) Races verified Mainland China low-latency public CDNs (Alibaba npmmirror ~170ms, Qiniu staticfile, BootCDN, jsdmirror)
  //    with sessionStorage caching & automatic EdgeOne ./vendor fallback
  // 3) Injects <script type="importmap"> and launches the ES module app bundle
  return `<script>
(function(){
  var cfg = window.__CAMPUS_CONFIG__ || {};
  var q = new URLSearchParams(location.search);
  var modelUrl = "/${modelFile}";
  try {
    // Only pre-initiate network stream if IndexedDB doesn't already hold this immutable URL.
    var dbReq = indexedDB.open("zhyz-map", 1);
    dbReq.onupgradeneeded = function(){ dbReq.result.createObjectStore("models"); };
    dbReq.onsuccess = function(){
      var db = dbReq.result;
      try {
        var tx = db.transaction("models", "readonly");
        var getReq = tx.objectStore("models").get(modelUrl);
        tx.oncomplete = function(){
          db.close();
          if (!getReq.result && !window.__CAMPUS_PREFETCH__) {
            window.__CAMPUS_PREFETCH__ = { url: modelUrl, promise: fetch(modelUrl, { credentials: "omit", mode: "cors" }) };
          }
        };
      } catch (_) { db.close(); }
    };
  } catch (_) {}

  var LOCAL_MAP = {
    "three": "/vendor/three/build/three.module.min.js",
    "three/addons/": "/vendor/three/examples/jsm/",
    "three-mesh-bvh": "/vendor/three-mesh-bvh/build/index.module.js"
  };

  var THREE_CDNS = [
    "https://registry.npmmirror.com/three/0.174.0/files/build/three.module.min.js",
    "https://cdn.staticfile.net/three.js/0.174.0/three.module.min.js",
    "https://cdn.bootcdn.net/ajax/libs/three.js/0.174.0/three.module.min.js",
    "https://cdn.jsdmirror.com/npm/three@0.174.0/build/three.module.min.js"
  ];
  var ADDONS_CDNS = [
    ["https://registry.npmmirror.com/three/0.174.0/files/examples/jsm/", "loaders/GLTFLoader.js"],
    ["https://cdn.jsdmirror.com/npm/three@0.174.0/examples/jsm/", "loaders/GLTFLoader.js"]
  ];
  var BVH_CDNS = [
    "https://cdn.jsdmirror.com/npm/three-mesh-bvh@0.9.1/build/index.module.js"
  ];

  function boot(imports, allowFallbackReload) {
    var im = document.createElement("script");
    im.type = "importmap";
    im.textContent = JSON.stringify({ imports: imports });
    document.head.appendChild(im);

    var app = document.createElement("script");
    app.type = "module";
    app.src = "/${appFile}";
    app.onerror = function() {
      if (allowFallbackReload && q.get("cdn") !== "local") {
        try { sessionStorage.removeItem("zhyz.cdn.v1"); } catch (_) {}
        var u = new URL(location.href);
        u.searchParams.set("cdn", "local");
        location.replace(u.toString());
      }
    };
    document.head.appendChild(app);
  }

  var mode = q.get("cdn") || cfg.cdn || "auto";
  if (mode === "local" || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    boot(LOCAL_MAP, false);
    return;
  }

  try {
    var cached = JSON.parse(sessionStorage.getItem("zhyz.cdn.v1") || "null");
    if (cached && cached["three"] && cached["three/addons/"] && cached["three-mesh-bvh"]) {
      boot(cached, true);
      return;
    }
  } catch (_) {}

  function raceUrl(candidates, fallback, timeoutMs) {
    return new Promise(function(resolve) {
      var settled = false;
      var pending = candidates.length;
      if (!pending) return resolve(fallback);
      var timer = setTimeout(function() {
        if (!settled) { settled = true; resolve(fallback); }
      }, timeoutMs);
      candidates.forEach(function(item) {
        var probeUrl = Array.isArray(item) ? item[0] + item[1] : item;
        var value = Array.isArray(item) ? item[0] : item;
        var ctrl = typeof AbortController === "function" ? new AbortController() : null;
        fetch(probeUrl, { method: "HEAD", mode: "cors", credentials: "omit", signal: ctrl ? ctrl.signal : undefined })
          .then(function(r) {
            if (!settled && r.ok) {
              settled = true;
              clearTimeout(timer);
              resolve(value);
            } else if (--pending === 0 && !settled) {
              settled = true;
              clearTimeout(timer);
              resolve(fallback);
            }
          })
          .catch(function() {
            if (--pending === 0 && !settled) {
              settled = true;
              clearTimeout(timer);
              resolve(fallback);
            }
          });
      });
    });
  }

  Promise.all([
    raceUrl(THREE_CDNS, LOCAL_MAP["three"], 1600),
    raceUrl(ADDONS_CDNS, LOCAL_MAP["three/addons/"], 1600),
    raceUrl(BVH_CDNS, LOCAL_MAP["three-mesh-bvh"], 1600)
  ]).then(function(res) {
    var chosen = {
      "three": res[0],
      "three/addons/": res[1],
      "three-mesh-bvh": res[2]
    };
    try { sessionStorage.setItem("zhyz.cdn.v1", JSON.stringify(chosen)); } catch (_) {}
    boot(chosen, true);
  });
})();
</script>`;
}

export async function buildFrontend() {
  // 1. Restore & validate authoritative map manifest against raw GLB
  const rawModel = await restoreRawModelAsync();
  const expectedManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'assets/campus.map.json'), 'utf8')
  );
  const actualManifest = mapExport(rawModel);
  assert.deepEqual(
    actualManifest,
    expectedManifest,
    '地图与 assets/campus.map.json 清单不一致，请核对地图数据'
  );

  // 2. Compress campus model to < 25 MB Meshopt package (.bin)
  const compressed = await compressCampusModel({ maxBytes: MAX_EDGEONE_FILE_BYTES });
  const packedBuf = fs.readFileSync(compressed.packedPath);

  // 3. Bundle decoupled frontend app with three & three-mesh-bvh externalized for domestic CDN loading
  const siteJson = JSON.parse(readSrc('site.json'));
  const ways = siteJson.ways;
  const bend = JSON.parse(readSrc('ground.json')).theaterBend;
  if (bend) ways[19].points.splice(-8, 4, ...bend);
  const plan = {
    walls: Object.values(ways)
      .filter((v) => v.tags.building)
      .map((v) => v.points),
    roads: [18, 19, 20, 23, 190, 193, 216, 226, 231, 70].map((k) => ways[k].points)
  };

  const bundleResult = esbuild.buildSync({
    entryPoints: [path.join(SRC_DIR, 'viewer.js')],
    bundle: true,
    format: 'esm',
    target: ['es2022'],
    minify: true,
    write: false,
    charset: 'utf8',
    legalComments: 'inline',
    external: ['three', 'three/addons/*', 'three-mesh-bvh'],
    define: {
      campusPlan: JSON.stringify(plan),
      border: JSON.stringify(JSON.parse(readSrc('site.json')).ways['34'].points)
    }
  });

  const appCode = Buffer.from(bundleResult.outputFiles[0].text, 'utf8');
  const modelHash = shortHash(Buffer.from(compressed.meta.compressedSha256, 'hex'));
  const modelFile = `campus-${modelHash}.bin`;
  const appFile = `tour-${shortHash(appCode)}.js`;

  // Clean and recreate dist/
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  // 4. Write hashed static artifacts + runtime config + EdgeOne fallback vendor assets
  fs.writeFileSync(path.join(DIST_DIR, modelFile), packedBuf);
  fs.writeFileSync(path.join(DIST_DIR, appFile), appCode);
  fs.copyFileSync(path.join(FRONTEND_DIR, 'public/config.js'), path.join(DIST_DIR, 'config.js'));
  stageVendorFallback(DIST_DIR, bundleResult.outputFiles[0].text);

  const envWsUrl = (process.env.CAMPUS_WS_URL || '').trim();
  let wsOriginPreconnect = '';
  if (envWsUrl) {
    try {
      const parsed = new URL(envWsUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:'));
      wsOriginPreconnect = `<link rel="preconnect" href="${parsed.origin}" crossorigin><link rel="dns-prefetch" href="${parsed.origin}">`;
    } catch {}
  }

  const preconnectTags = [
    '<link rel="preconnect" href="https://registry.npmmirror.com" crossorigin>',
    '<link rel="preconnect" href="https://cdn.jsdmirror.com" crossorigin>',
    '<link rel="dns-prefetch" href="https://cdn.staticfile.net">',
    '<link rel="dns-prefetch" href="https://cdn.bootcdn.net">',
    wsOriginPreconnect,
    '<script src="/config.js"></script>'
  ].join('');

  const bootstrapScript = buildInlineBootstrap({
    appFile,
    modelFile,
    unpackedBytes: compressed.unpackedBytes,
    packedBytes: packedBuf.length,
    crc: compressed.meta.gzipCrc32,
    wsOrigin: wsOriginPreconnect
  });

  const wsAttr = envWsUrl ? ` data-ws-url="${envWsUrl.replace(/"/g, '&quot;')}"` : '';

  const html = readSrc('template.html')
    .replace('initial-scale=1"', 'initial-scale=1,viewport-fit=cover"')
    .replace('<style>', () => `${preconnectTags}<style>`)
    .replace('</style>', () => `${readSrc('mobile.css')}\n${readSrc('football.css')}\n</style>`)
    .replace('<script id="asset" type="application/octet-stream">__DATA__</script>', '')
    .replace('<body>', `<body data-start="frog" data-live="2" data-sport="local"${wsAttr}>`)
    .replace('id="whole">全校步行', 'id="whole">奶娃漫游')
    .replace('V3.2.0 本地试玩', 'V3.3.0 边缘联机版')
    .replace(
      '<div id="cover">',
      `<div id="cover" data-model="/${modelFile}" data-bytes="${compressed.unpackedBytes}" data-packed-bytes="${packedBuf.length}" data-crc="${compressed.meta.gzipCrc32}">`
    )
    .replace('<script>__BUNDLE__</script>', () => bootstrapScript);

  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), html);
  // Support /campus/ subpath entry on static edge hosts without custom rewrite rules
  fs.mkdirSync(path.join(DIST_DIR, 'campus'), { recursive: true });
  fs.writeFileSync(path.join(DIST_DIR, 'campus/index.html'), html);

  // 5. Emit EdgeOne Pages / EdgeOne International headers & config
  const headersContent = [
    '/campus-*.bin',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  Content-Type: application/octet-stream',
    '  Access-Control-Allow-Origin: *',
    '/tour-*.js',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  Content-Type: application/javascript; charset=utf-8',
    '/vendor/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '  Access-Control-Allow-Origin: *',
    '/config.js',
    '  Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=300',
    '/index.html',
    '  Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=600',
    '/campus/index.html',
    '  Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=600',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(DIST_DIR, '_headers'), headersContent);

  const edgeOneJson = {
    name: 'zh1z-campus-edge',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    headers: [
      {
        source: '/campus-*.bin',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
          { key: 'Content-Type', value: 'application/octet-stream' }
        ]
      },
      {
        source: '/tour-*.js',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
      },
      {
        source: '/vendor/(.*)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
      },
      {
        source: '/config.js',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=0, s-maxage=30, stale-while-revalidate=300' }]
      }
    ],
    rewrites: [
      { source: '/campus', destination: '/index.html' },
      { source: '/campus/', destination: '/index.html' }
    ]
  };
  fs.writeFileSync(
    path.join(FRONTEND_DIR, 'edgeone.json'),
    JSON.stringify(edgeOneJson, null, 2) + '\n'
  );

  // 6. Enforce < 25 MB per-file constraint across the entire dist/ directory
  const checkFiles = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) checkFiles(full);
      else {
        const size = fs.statSync(full).size;
        if (size >= MAX_EDGEONE_FILE_BYTES) {
          throw new Error(
            `构建产物 ${path.relative(DIST_DIR, full)} (${(size / 1e6).toFixed(2)} MB) 超过 EdgeOne 25 MB 限制`
          );
        }
      }
    }
  };
  checkFiles(DIST_DIR);

  console.log(
    `[Frontend Build] EdgeOne dist ready: ${modelFile} (${(packedBuf.length / 1048576).toFixed(2)} MiB / ${(packedBuf.length / 1e6).toFixed(2)} MB), ` +
    `${appFile} (${(appCode.length / 1024).toFixed(1)} KiB, Three.js externalized to domestic CDN)`
  );

  return { distDir: DIST_DIR, modelFile, appFile, modelBytes: packedBuf.length, appBytes: appCode.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildFrontend().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
