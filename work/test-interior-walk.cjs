// Run on the zone's exported building + additions. No substitute floor or wall boxes.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const {buildSync} = require('esbuild');
const contents = `
  export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
  export {Box3, Matrix4, Vector3} from 'three';
  export {surfaces} from './surfaces.js';
  export {createMotor} from './motor.js';
  export {default as config} from './player.json';
  export {default as spec} from './campus-spec.json';
`;
const {outputFiles} = buildSync({
  stdin: {contents, resolveDir: path.resolve(__dirname, '../src')},
  nodePaths: [path.join(__dirname, 'node_modules')], bundle: true, platform: 'node', write: false,
});
const mod = {exports: {}};
new Function('module', 'exports', outputFiles[0].text)(mod, mod.exports);
const api = mod.exports;

async function test(file) {
  const {GLTFLoader, Box3, Matrix4, Vector3, surfaces, createMotor, config, spec} = api;
  const data = fs.readFileSync(file);
  const {scene} = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  const building = scene.children.find(o => o.userData.name === '尚德楼 ①');
  assert.ok(building, 'Export the SD1 building from the submission, including its original floor');
  const frame = new Matrix4().fromArray(building.userData.sd1Frame);
  const inverse = frame.clone().invert();
  const worldPoint = ([u,v]) => new Vector3(u, 0, -v).applyMatrix4(frame);
  const solid = [];
  scene.updateMatrixWorld(true);
  for (const root of scene.children) {
    if (root.userData.collision === 'visual-only') continue;
    root.traverse(o => {
      if (!o.isMesh || o.material.name === 'OpenSash' || o.material.userData.collision === 'visual-only') return;
      o.geometry.computeBoundingBox();
      solid.push({o, box: new Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)});
    });
  }
  const world = surfaces({solid, plants: new Map()}, spec.killY);
  const motor = createMotor(world, config);
  const p = motor.position;
  function walk(a, b, speed, fps) {
    const start = worldPoint(a), end = worldPoint(b);
    Object.assign(p, start);
    motor.reset();
    const duration = start.distanceTo(end) / speed;
    const velocity = end.sub(start).divideScalar(duration);
    const local = new Vector3();
    let crossing;
    for (let t = 0; t < duration; t += 1 / fps) {
      motor.step(velocity, Math.min(duration - t, 1 / fps));
      local.copy(p).applyMatrix4(inverse);
      assert.ok(!motor.fallen && !motor.state.air && Math.abs(local.y) < .02, `Lost floor ${a} → ${b}`);
      if (crossing == null && Math.sign(-local.z) !== Math.sign(a[1])) crossing = local.x;
    }
    return {u:local.x, v:-local.z, crossing};
  }
  for (const [name, u] of [['信息部', 2.82], ['团委', 10.48]]) {
    let passes = 0;
    for (const speed of [motor.speed(true,false), motor.speed(true,true), motor.speed(false,false)]) {
      for (const fps of [15,30,60]) {
        for (const [start,end] of [[0,0],[-.1,-.1],[.1,.1],[-.2,-.2],[.2,.2],[-.3,.3],[.3,-.3]]) {
          const a = [u + start, -1.26], b = [u + end, 1.36];
          const entry = walk(a,b,speed,fps);
          // A nominal target can be inside a tabletop. Begin the return trip
          // where the motor actually stopped, including its slide along the door.
          const exit = walk([entry.u,entry.v],a,speed,fps);
          // Test the lateral position at the threshold. Sliding along the jamb
          // may shift the final position after the player has cleared the door.
          assert.ok(Math.abs(entry.crossing-u) < .25 && entry.v > 1 &&
                    Math.abs(exit.crossing-u) < .25 && exit.v < -.9,
            `${name} ${a} ↔ ${b} at ${speed} m/s, ${fps} fps: ${JSON.stringify({entry,exit})}`);
          passes += 2;
        }
      }
    }
    console.log(`${name}: ${passes} passes`);
  }
  const paths = [
    [[2.82,1.10],[10.48,1.10]], [[3.23,1.10],[3.23,2.56]], [[4.215,1.1],[4.215,4.42]],
    [[6.3,1.1],[6.3,4.9]], [[6.3,4.9],[6.96,4.9]], [[6.3,3.48],[8.08,3.48]], [[9.8,1.1],[9.8,4.98]],
  ];
  for (const [a,b] of paths) for (const [from,to] of [[a,b],[b,a]]) {
    for (const fps of [15,60]) for (const fast of [false,true]) {
      const {u,v} = walk(from,to,motor.speed(true,fast),fps);
      assert.ok(Math.hypot(u-to[0],v-to[1]) < .05, `Stuck at ${u},${v} on ${from} → ${to}`);
    }
  }
  for (const [name,x,y,limit] of [
    ['门边实墙',3.55,-1.26,0], ['团委固定扇',9.85,-1.26,0], ['窗玻璃',4.56,-1.26,0],
    ['信息部主桌',3.23,1.10,3.1], ['前排值班桌',7.9,1.10,2.1], ['长桌边座椅',10.48,1.1,2.47],
  ]) {
    const end = walk([x,y],[x,limit+1.2],motor.speed(true,true),15);
    assert.ok(end.v < limit && end.v > y + .35, `${name}: unexpected stop ${end.v}`);
  }
  console.log(`SD1: ${paths.length} two-way paths, 6 solid obstacles, player diameter ${2*config.radius} m`);
}
test(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
