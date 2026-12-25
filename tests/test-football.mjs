// Deterministic Node.js football rules unit tests (exact parity with original Python suite).
import assert from 'node:assert/strict';
import { Pitch, BASE, CX, CZ } from '../server/src/football.mjs';

function makePlayer(x = 46, z = 201.5) {
  return {
    name: '球员',
    pose: [Math.round(x * 50), 15, Math.round(z * 50), 0, 0],
    kicked: -1.0,
    football: true
  };
}

function runSteps(field, count) {
  for (let i = 0; i < count; i++) field.step();
}

// 1. Goals north & south
{
  const field = new Pitch();
  const ball = field.balls[0];
  const me = makePlayer();
  for (const direction of [0, 1]) {
    assert.equal(field.kick(me, [0, direction * 3142, 100, 0], direction + 1), true);
    runSteps(field, 90);
    assert.deepEqual(field.events.at(-1), [0, direction, '球员']);
    assert.equal(field.kick(me, [0, 0, 100, 0], 4), false);
    runSteps(field, 90);
    assert.deepEqual([ball.x, ball.y, ball.z], [CX, BASE, CZ]);
  }
  assert.deepEqual(field.scores, [1, 1]);
}

// 2. Practice balls don't increment match score
{
  const field = new Pitch();
  const b = field.balls[1];
  b.x = 46;
  b.z = 149;
  b.vz = -15;
  runSteps(field, 10);
  assert.deepEqual(field.events, [[1, 0, '']]);
  assert.deepEqual(field.scores, [0, 0]);
  runSteps(field, 80);
  assert.deepEqual([b.x, b.z], b.home);
}

// 3. Bounds & 35s idle reset
{
  const field = new Pitch();
  const ball = field.balls[0];
  const me = makePlayer();
  field.kick(me, [0, 1571, 100, 0], 1);
  runSteps(field, 60);
  assert(ball.wait > 0);
  runSteps(field, 40);
  assert.equal(ball.x, 46);
  ball.x = 43;
  runSteps(field, 1080);
  assert.equal(ball.x, 46);
}

// 4. Kick validation & bounce
{
  const field = new Pitch();
  const ball = field.balls[0];
  const me = makePlayer();
  assert.equal(field.kick(makePlayer(9, 200), [0, 0, 90, 0], 1), false);
  for (const bad of [
    [-1, 0, 2, 1],
    [3, 0, 0, 0],
    [0, 3143, 100, 0],
    [0, 0, 101, 0],
    [true, 0, 20, 50],
    [0, 0, 1.5, 0],
    [0, 0, 100, 101]
  ]) {
    assert.equal(field.kick(me, bad, 3), false);
  }
  assert.equal(field.kick(me, [0, 0, 100, 75], 4), true);
  assert.equal(field.kick(me, [0, 0, 100, 75], 4.25), false);
  assert.equal(field.kick(makePlayer(), [0, 0, 100, 75], 4), false);
  runSteps(field, 12);
  assert(ball.y > 2);
  let falling = false;
  let bounced = false;
  for (let i = 0; i < 60; i++) {
    field.step();
    if (ball.vy < 0) falling = true;
    if (falling && ball.vy > 0) bounced = true;
  }
  assert(bounced);
}

// 5. Woodwork (posts & crossbar reflection)
{
  const field = new Pitch();
  const b = field.balls[0];
  b.x = 42.34;
  b.z = 148.4;
  b.vz = -28;
  runSteps(field, 2);
  assert(b.vz > 0);

  b.x = 46;
  b.z = 251.7;
  b.y = 2.70;
  b.vz = 28;
  runSteps(field, 2);
  assert(b.vz < 0);
  assert.equal(field.events.length, 0);
}

// 6. Stride-only dribble
{
  const field = new Pitch();
  const ball = field.balls[0];
  const p = makePlayer(46, 200.55);
  field.push(p, makePlayer(6, 210).pose, 0.1);
  assert.equal(ball.vz, 0);
  field.push(p, makePlayer(46, 201).pose, 0.1);
  assert(ball.vz < -4);
  runSteps(field, 9);
  assert(ball.z < 199);
}

// 7. Defender sweep block
{
  const field = new Pitch();
  const ball = field.balls[0];
  ball.vz = -27;
  field.step([makePlayer(46, 199)]);
  assert(ball.vz > 0);

  ball.y = 2.2;
  ball.free = 0;
  ball.vz = -27;
  field.step([makePlayer(46, 199)]);
  assert(ball.vz < 0);
}

// 8. 100m AOI interest management
{
  const field = new Pitch();
  const me = makePlayer();
  const audience = new Map([
    [1, me],
    [2, makePlayer(-90, 100)],
    [3, { ...makePlayer(), football: false }]
  ]);
  const frames = [];
  const send = (data, targets) => frames.push([data, new Set(targets)]);
  field.publish(audience, send, (...a) => JSON.stringify(a));
  assert.equal(frames[0][0].length, 48);
  assert.deepEqual(frames[0][1], new Set([1]));
  field.publish(audience, send, (...a) => JSON.stringify(a));
  assert.equal(frames.length, 1);
  audience.set(2, makePlayer());
  field.publish(audience, send, (...a) => JSON.stringify(a));
  assert.deepEqual(frames.at(-1)[1], new Set([2]));
}

// 9. Hourly rollover & boundary goal
{
  let now = 16 * 3600 - 0.05;
  const field = new Pitch(() => now);
  field.scores = [44, 31];
  field.balls[0].x = 37;
  field.balls[1].z = 220;
  const me = makePlayer();
  const audience = new Map([
    [1, me],
    [2, makePlayer()],
    [3, makePlayer(-90, 100)]
  ]);
  const packets = [];
  const tick = () => {
    field.step();
    field.publish(audience, (data, users) => packets.push([data, new Set(users)]), (...a) => JSON.stringify(a));
  };
  tick();
  assert.deepEqual(
    [packets[0][0].readUInt16LE(0), packets[0][0].readUInt16LE(2), packets[0][0].readUInt16LE(4)],
    [0, 44, 31]
  );
  now += 0.05;
  tick();
  assert.deepEqual(
    [packets[1][0].readUInt16LE(0), packets[1][0].readUInt16LE(2), packets[1][0].readUInt16LE(4)],
    [0, 0, 0]
  );
  assert.deepEqual(packets[1][1], new Set([1, 2]));
  assert(packets[1][0].subarray(6).equals(packets[0][0].subarray(6)));
  tick();
  assert.equal(packets.length, 2);

  let now2 = 3599.98;
  const field2 = new Pitch(() => now2);
  field2.scores = [3, 4];
  const [main, practice, other] = field2.balls;
  main.z = 147.30;
  main.vz = -12;
  main.last = '球员';
  practice.vx = 5;
  other.stop(1);
  now2 = 3600;
  field2.step();
  assert.deepEqual(field2.scores, [1, 0]);
  assert.deepEqual(field2.events, [[0, 0, '球员']]);
  assert(practice.x > practice.home[0]);
  assert(other.wait > 0 && other.wait < 1);
  for (const t of [3600.1, 3599, 3601, 7199.99]) {
    now2 = t;
    field2.step();
    assert.deepEqual(field2.scores, [1, 0]);
  }
  now2 = 3 * 3600 + 0.1;
  field2.step();
  assert.deepEqual(field2.scores, [0, 0]);
}

console.log('PASS football: goals, practice, bounds, woodwork, dribble, block, AOI, hourly rollover');
