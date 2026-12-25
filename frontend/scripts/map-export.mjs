// Headless map manifest exporter and validator (ESM).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { restoreRawModel } from './compress-model.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SRC_DIR = path.resolve(__dirname, '../src');
const OUT_DIR = path.join(ROOT, 'output');

export function bundle(contents) {
  const result = esbuild.buildSync({
    stdin: { contents, resolveDir: SRC_DIR },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    metafile: true
  });
  const mod = { exports: {} };
  new Function('module', 'exports', result.outputFiles[0].text)(mod, mod.exports);
  return { api: mod.exports, inputs: Object.keys(result.metafile.inputs) };
}

export const load = () =>
  bundle(
    "export * from './campus.js'; export * from './campus-data.js'; export {places as points} from './outdoors.js';"
  ).api;

const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sourceHash = (name) =>
  hash(fs.readFileSync(path.join(SRC_DIR, name), 'utf8').replace(/\r\n/g, '\n'));

export function mapExport(model) {
  const { mapSpec, starts, toWorld, field, rooms, layout, plan } = load();
  const xyz = (p) => {
    const { x, y, z } = toWorld(p);
    if (![x, y, z].every(Number.isFinite)) throw new Error('Invalid map anchor');
    return [x, y, z].map((q) => Number(q.toFixed(5)));
  };

  const geometry = mapSpec.geometry;
  if (model.toString('ascii', 0, 4) !== 'glTF' || model.readUInt32LE(8) !== model.length) {
    throw new Error('Invalid GLB');
  }
  if (field.runs.reduce((s, v, i) => (i % 2 ? s : s + v), 0) !== field.w * field.h) {
    throw new Error('Bad ground grid');
  }
  if (
    rooms.some(
      (r) =>
        plan.state[[r.block, r.floor, ...r.centre.slice(0, 2).map((n) => Math.round(10 * n))].join('/')] == null
    )
  ) {
    throw new Error('Regenerate night.json');
  }

  const meta = JSON.parse(model.subarray(20, 20 + model.readUInt32LE(12)).toString());
  const count = (k) => meta.nodes.reduce((s, n) => s + (n.extras?.[k] || 0), 0);
  if (
    count('classroom_bays') + count('sleep_bays') !== rooms.length ||
    count('stairs') !== layout.cores.length
  ) {
    throw new Error('Campus geometry and routes are from different builds');
  }

  const sources = [
    'campus-spec.json',
    'site.json',
    'ground.json',
    'rooms.json',
    'night.json',
    'labels.json',
    'scenes.json',
    'routes.json'
  ];
  const digest = hash(model);
  const revision = hash(
    [digest, ...sources.map((s) => sourceHash(s)), sourceHash('campus.js')].join('|')
  );
  const anchors = Object.fromEntries(
    [...starts].map(([id, s]) => [
      id,
      { name: s.short || s.label, position: xyz(s.position), lookAt: xyz(s.look) }
    ])
  );
  const data = {
    schema: mapSpec.version,
    mapId: mapSpec.id,
    revision,
    geometry,
    sha256: digest,
    units: 'm',
    up: '+Y',
    killY: mapSpec.killY,
    defaultSpawn: mapSpec.defaultSpawn,
    quick: mapSpec.quick,
    anchors
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'campus.map.json'), JSON.stringify(data, null, 2) + '\n');
  fs.copyFileSync(path.join(SRC_DIR, 'player.json'), path.join(OUT_DIR, 'player.json'));
  console.log('Map', data.mapId, revision.slice(0, 12), starts.size, 'anchors');
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raw = restoreRawModel();
  mapExport(raw);
}
