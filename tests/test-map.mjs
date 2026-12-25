// Motor, broom physics (10-120Hz), 31 map anchors, and <25MB EdgeOne static artifact verification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { load, bundle } from '../frontend/scripts/map-export.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'frontend/dist');

// 1. Map-free motor isolation & jump/wall physics
const { api, inputs } = bundle("export * from './motor.js'");
assert.deepEqual(
  inputs.filter((k) => !k.startsWith('<')).map((k) => path.basename(k)),
  ['motor.js', 'broom.js'].filter((n) => inputs.some((i) => i.endsWith(n)))
);

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/src/player.json'), 'utf8'));
const simulator = (base, wall) => ({
  killY: base - 5,
  ground: () => base,
  ceiling: () => Infinity,
  slide(p, q, air, c) {
    q.x = Math.min(q.x, wall - c.radius);
  }
});

for (const [base, wall] of [[0, 5], [21, 2]]) {
  const motor = api.createMotor(simulator(base, wall), config);
  const p = motor.position;
  p.y = base;
  assert.equal(motor.jump(), true);
  assert.equal(motor.jump(), false);
  let peak = 0;
  for (let j = 0; j < 120; j++) {
    motor.step({ x: motor.speed(false, false), z: 0 }, 1 / 60);
    peak = Math.max(peak, p.y - base);
  }
  assert(Math.abs(peak - config.jumpSpeed ** 2 / (2 * config.gravity)) < 0.002);
  assert.equal(p.y, base);
  assert.equal(motor.state.air, false);
  assert.equal(p.x, wall - config.radius);
  p.y = base - 10;
  assert(motor.fallen);
}

// 2. Broom hover, ceiling, wall, acceleration & dismount across 10-120 Hz
for (const hz of [10, 30, 60, 120]) {
  let ceiling = 200;
  let wall = 150;
  const motor = api.createMotor(
    {
      slide: (a, b) => { b.x = Math.min(wall, b.x); },
      ceiling: () => ceiling,
      ground: () => 0,
      killY: -6
    },
    config
  );
  const p = motor.position;
  const m = motor.state;
  const hold = (time, x = 0, y = 0, z = 0) => {
    for (let i = 0; i < time * hz; i++) motor.step({ x, y, z }, 1 / hz);
  };
  motor.ride(true);
  hold(2);
  assert(m.air && m.riding && !motor.jump());
  const h = p.y;
  assert(h > 1 && h < 2);
  hold(2);
  assert.equal(p.y, h);
  ceiling = 3;
  hold(1, 0, 10);
  assert(Math.abs(p.y + config.height - 3) < 0.001);
  wall = 3;
  hold(1, 21, 0, 0);
  assert.equal(p.x, 3);
  ceiling = 200;
  hold(14, 0, 10);
  assert.equal(p.y, 100);
  hold(1, 0, 0, -21);
  assert(p.z < -18);
  hold(13, 0, -10);
  assert(Math.abs(p.y - 0.08) < 0.001 && m.riding);
  hold(2, 0, 7);
  motor.ride(false);
  hold(2);
  assert(!m.riding && !m.air && p.y === 0);
  assert(motor.jump());
  hold(1);
  assert.equal(p.y, 0);
  motor.ride(true);
  motor.reset();
  assert(!m.riding && !m.air);
}

// 3. Map anchors & coordinate round-trips
const { resolveStarts, mapSpec, points, layout, rooms, starts, toWorld, toMap } = load();
const positions = (ps) => resolveStarts(mapSpec, ps, layout.cores, rooms, layout.entrances);
const reversed = positions([...points].reverse());
const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'output/campus.map.json'), 'utf8'));

assert.equal(published.mapId, mapSpec.id);
assert.deepEqual(published.quick, mapSpec.quick);
assert.equal(Object.keys(published.anchors).length, starts.size);

for (const [id, s] of starts) {
  const swapped = reversed.get(id);
  assert.deepEqual(s.position, swapped.position);
  assert.deepEqual(s.look, swapped.look);
  assert.deepEqual(toMap(toWorld(s.position)), s.position);
  const { x, y, z } = toWorld(s.position);
  const a = published.anchors[id].position;
  assert(Math.hypot(x - a[0], y - a[1], z - a[2]) < 0.00001);
  if (s.dest?.startsWith('p')) {
    assert.equal(points[+s.dest.slice(1)].name, [...points].reverse()[+swapped.dest.slice(1)].name);
  }
}

const places = structuredClone(points);
const gate = places.find((t) => t.name === '南门');
gate.p[0] += 5;
assert.equal(positions(places).get('gate').position[0], starts.get('gate').position[0] + 5);
assert.throws(() => positions(places.filter((p) => p !== gate)), /Missing map anchor/);

// 4. Verify EdgeOne static dist artifacts (< 25 MB, valid compressed Meshopt GLB, externalized Three.js)
assert(fs.existsSync(path.join(DIST, 'index.html')), 'Missing frontend/dist/index.html');
const distFiles = fs.readdirSync(DIST);
const modelBin = distFiles.find((f) => /^campus-[a-f0-9]{16}\.bin$/.test(f));
const appBundle = distFiles.find((f) => /^tour-[a-f0-9]{16}\.js$/.test(f));
assert(modelBin, 'Missing compressed campus-*.bin in dist');
assert(appBundle, 'Missing tour-*.js in dist');

const modelPacked = fs.readFileSync(path.join(DIST, modelBin));
assert(
  modelPacked.length < 25 * 1000 * 1000,
  `Model package (${modelPacked.length} B) must be < 25 MB`
);
const unpackedGlb = zlib.gunzipSync(modelPacked);
assert.equal(unpackedGlb.toString('ascii', 0, 4), 'glTF');
assert.equal(unpackedGlb.readUInt32LE(8), unpackedGlb.length);
const glbMeta = JSON.parse(unpackedGlb.subarray(20, 20 + unpackedGlb.readUInt32LE(12)).toString('utf8'));
assert(glbMeta.extensionsUsed?.includes('EXT_meshopt_compression'));

const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
assert(indexHtml.includes('registry.npmmirror.com'), 'Expected domestic npmmirror CDN in index.html');
assert(indexHtml.includes('cdn.jsdmirror.com'), 'Expected domestic jsdmirror CDN in index.html');

console.log(
  `PASS map & EdgeOne dist: motor, broom (10-120Hz), ${starts.size} anchors, model ${(modelPacked.length / 1048576).toFixed(2)} MiB (<25MB)`
);
