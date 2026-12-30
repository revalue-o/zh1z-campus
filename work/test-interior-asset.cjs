const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Box3, Matrix4, Quaternion, Vector3 } = require('three');

const file = process.argv[2] ?? path.join(__dirname, '../local/sd1-public/sd1-youth-league-information.glb');
const data = fs.readFileSync(file);
assert.equal(data.toString('ascii', 0, 4), 'glTF');
assert.equal(data.readUInt32LE(4), 2);
assert.equal(data.readUInt32LE(8), data.length);
const jsonEnd = 20 + data.readUInt32LE(12);
assert.equal(data.toString('ascii', 16, 20), 'JSON');
assert.equal(data.toString('ascii', jsonEnd + 4, jsonEnd + 8), 'BIN\0');
assert.equal(jsonEnd + 8 + data.readUInt32LE(jsonEnd), data.length);
const gltf = JSON.parse(data.toString('utf8', 20, jsonEnd));
assert.equal(gltf.asset.version, '2.0');
assert.equal(gltf.buffers.length, 1);
assert.equal(gltf.buffers[0].uri, undefined);
assert.ok(gltf.images.length >= 12 && gltf.images.every(image => image.bufferView !== undefined && !image.uri));
assert.equal(gltf.cameras, undefined, 'Preview cameras must remain in Blender');
assert.equal(gltf.extensions?.KHR_lights_punctual, undefined, 'Preview lights must remain in Blender');

const textures = path.join(__dirname, '../maps/sd1-interiors/textures');
function binary(view) {
  const start = jsonEnd + 8 + (view.byteOffset ?? 0);
  return data.subarray(start, start + view.byteLength);
}
for (const file of fs.readdirSync(textures)) {
  if (!file.endsWith('.png') || file === 'wood-grain.png') continue;
  const name = path.basename(file, '.png');
  const material = gltf.materials.find(m => m.name === `sd1_@${name}`);
  assert.ok(material, `Missing artwork ${name}`);
  const texture = gltf.textures[material.pbrMetallicRoughness.baseColorTexture.index];
  const image = gltf.images[texture.source];
  assert.equal(image.name, name);
  assert.ok(binary(gltf.bufferViews[image.bufferView]).equals(fs.readFileSync(path.join(textures, file))),
    `Stale or recompressed artwork ${name}`);
}

function transform(node) {
  if (node.matrix) return new Matrix4().fromArray(node.matrix);
  return new Matrix4().compose(
    new Vector3().fromArray(node.translation ?? [0, 0, 0]),
    new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
    new Vector3().fromArray(node.scale ?? [1, 1, 1]),
  );
}
const [rootIndex, ...others] = gltf.scenes[gltf.scene].nodes;
const root = gltf.nodes[rootIndex];
assert.equal(others.length, 0);
assert.equal(root.name, 'sd1-interior');
assert.equal(root.extras.block, 64);
assert.equal(root.extras.floor, 1);
const components = new Map();
const records = new Map();
function visit(index, parentTransform) {
  assert.ok(!records.has(index), `Repeated scene node ${index}`);
  const node = gltf.nodes[index];
  const matrix = new Matrix4().multiplyMatrices(parentTransform, transform(node));
  const record = { node, matrix, children: [] };
  records.set(index, record);
  if (node.extras?.component) {
    const { component } = node.extras;
    assert.ok(!components.has(component), `Duplicate component ${component}`);
    components.set(component, record);
  }
  record.children = (node.children ?? []).map(child => visit(child, matrix));
  return record;
}
for (const child of root.children) visit(child, new Matrix4());
assert.equal(records.size + 1, gltf.nodes.length, 'All nodes must be reachable through the asset root');

function close(value, target, tolerance, info) {
  assert.ok(Math.abs(value - target) <= tolerance, `${info}: measured ${value}, expected ${target} ± ${tolerance}`);
}
function comparePoint(actual, expected, label) {
  for (const axis of ['x', 'y', 'z']) close(actual[axis], expected[axis], 0.001, `${label} ${axis}`);
}
const anchor = new Vector3(4.064718088460748, 0, -5.218225812260432);
const toCampus = transform(root);
comparePoint(anchor.clone().applyMatrix4(toCampus), new Vector3(-45.31621622721579, .32, 137.53245127707848), 'campus anchor');
assert.ok(new Vector3(1, 0, 0).transformDirection(toCampus).x < -.999, 'Local X points along the building toward the west');
assert.ok(new Vector3(0, 0, -1).transformDirection(toCampus).z > .999, 'Local Y points into the building');

function bounds(record) {
  const result = new Box3();
  if (record.node.mesh !== undefined) {
    for (const primitive of gltf.meshes[record.node.mesh].primitives) {
      const positions = gltf.accessors[primitive.attributes.POSITION];
      assert.ok(positions.count >= 3);
      result.union(new Box3(new Vector3(...positions.min), new Vector3(...positions.max)).applyMatrix4(record.matrix));
    }
  }
  for (const child of record.children) result.union(bounds(child));
  return result;
}
function* descendants(record) {
  for (const child of record.children) {
    yield child;
    yield* descendants(child);
  }
}
function part(record, prefix) {
  const found = [...descendants(record)].find(child => child.node.name.startsWith(prefix));
  assert.ok(found && found.node.mesh !== undefined, `${record.node.name} lacks ${prefix}`);
  return bounds(found);
}
function component(id) {
  assert.ok(components.has(id), `Missing component ${id}`);
  return components.get(id);
}
function artwork(record, name) {
  const prints = [...descendants(record)].filter(child => child.node.name.split('.')[0] === name);
  return prints.map(print => {
    const [primitive] = gltf.meshes[print.node.mesh].primitives;
    assert.equal(gltf.materials[primitive.material].name, `sd1_@${name}`);
    const uv = gltf.accessors[primitive.attributes.TEXCOORD_0];
    assert.equal(uv.componentType, 5126);
    assert.equal(uv.type, 'VEC2');
    assert.equal(uv.count, 4);
    const view = gltf.bufferViews[uv.bufferView];
    const bytes = binary(view);
    const corners = [0, 1, 2, 3].map(i => {
      const start = (uv.byteOffset ?? 0) + i * (view.byteStride ?? 8);
      return [bytes.readFloatLE(start), bytes.readFloatLE(start + 4)];
    });
    const [[left, bottom], , [right, top]] = corners;
    assert.ok(left < right && top < bottom, `Flipped print ${print.node.name}`);
    assert.deepEqual(corners, [[left, bottom], [right, bottom], [right, top], [left, top]]);
    return { box: bounds(print), left, bottom, right, top };
  });
}
function idsByKind(kind) {
  return [...components].filter(([, record]) => record.node.extras.kind === kind).map(([id]) => id).sort();
}
function centre(box) { return box.getCenter(new Vector3()); }
function horizontal(vector) { vector.y = 0; return vector.normalize(); }
function separation(a, b) {
  return Math.max(...['x', 'y', 'z'].map(axis => Math.max(a.min[axis] - b.max[axis], b.min[axis] - a.max[axis])));
}
function supported(object, surface, label) {
  close(object.min.y, surface.max.y, .004, `${label} lower surface contact`);
  for (const axis of ['x', 'z']) {
    assert.ok(object.min[axis] >= surface.min[axis] - .002 && object.max[axis] <= surface.max[axis] + .002,
      `${label} extends beyond the supporting surface on ${axis}`);
  }
}

const stations = [
  ...['front-left', 'front-right', 'rear-left', 'rear-right'].map(id => {
    const stem = `youth-duty-${id}`;
    return [stem, `youth-duty-desk-${id.split('-')[0]}`, '值班桌台面', true];
  }),
  ['info.main', 'info.main.desk', '棕木台面与过线开孔', false],
  ['info.back', 'info.back.white-monitor-desk', '带圆孔的白色桌面', false],
];
assert.deepEqual(idsByKind('monitor'), stations.map(([id]) => `${id}.monitor`).sort());
assert.deepEqual(idsByKind('keyboard'), stations.map(([id]) => `${id}.keyboard`).sort());
const screenBounds = new Map();
for (const [stem, desk, desktop, youth] of stations) {
  const screen = component(`${stem}.monitor`);
  const keyboard = component(`${stem}.keyboard`);
  const surface = part(component(desk), desktop);
  const panel = part(screen, youth ? '显示器屏面' : '关机显示面');
  const outer = part(screen, youth ? '显示器边框' : '显示器外壳');
  const keys = part(keyboard, youth ? '键盘底板' : '有线键盘机壳');
  const front = horizontal(centre(panel).sub(centre(outer)));
  const towardKeyboard = horizontal(centre(keys).sub(centre(panel)));
  assert.ok(front.dot(towardKeyboard) > .985, `${stem}: screen front must face the keyboard`);
  assert.ok(front.z * (youth ? -1 : 1) > .985, `${stem}: screen faces the wrong side of the room`);
  supported(part(screen, '显示器底座'), surface, `${stem} monitor`);
  supported(keys, surface, `${stem} keyboard`);
  assert.ok(separation(bounds(screen), keys) > .025, `${stem}: keyboard enters the monitor`);
  screenBounds.set(stem, bounds(screen));
  if (youth) {
    const chair = component(`${stem}.chair`);
    const office = stem === 'youth-duty-front-left';
    const seat = part(chair, office ? '座垫' : '椅座');
    const back = part(chair, office ? '网布椅背边框' : '靠背');
    assert.ok(front.dot(horizontal(centre(seat).sub(centre(keys)))) > .98, `${stem}: chair on wrong side of desk`);
    assert.ok(front.dot(horizontal(centre(back).sub(centre(seat)))) > .98, `${stem}: seat faces away from keys`);
    assert.ok(separation(seat, bounds(component(desk))) > .05, `${stem}: seat intersects the desk`);
  }
}
const printer = component('youth-duty-printer');
const printerParts = printer.children.filter(child => !child.node.name.endsWith('线')).map(bounds);
const printerBody = printerParts.reduce((box, other) => box.union(other), new Box3());
supported(printerBody, part(component('youth-duty-desk-front'), '值班桌台面'), 'youth front printer');
for (const side of ['left', 'right']) {
  assert.ok(separation(screenBounds.get(`youth-duty-front-${side}`), printerBody) > .12,
    `Printer crowds the ${side} monitor`);
}
assert.deepEqual(idsByKind('stored-monitor'), ['info.storage.parked-display']);
const parked = component('info.storage.parked-display');
assert.ok(horizontal(centre(part(parked, '关机显示面')).sub(centre(part(parked, '显示器外壳')))).x < -.985,
  'Spare screen in the tall rack should present its back to the room');
const towers = [
  ...[1, 2].map(number => `info.main.tower-${number}`),
  ...[1, 2, 3, 4, 5].map(number => `info.storage.rack-tower-${number}`),
];
assert.deepEqual(idsByKind('pc-tower'), towers);
const rackParts = towers.slice(2).map(id => {
  const b = bounds(component(id));
  close(b.min.y, .935, .003, `${id} rack height`);
  return b;
});
for (let i = 1; i < rackParts.length; ++i) {
  assert.ok(rackParts[i - 1].min.z >= rackParts[i].max.z - .002, `Cases overlap at rack slots ${i} and ${i + 1}`);
}
assert.ok(separation(part(component(towers[0]), '主机外壳'), part(component(towers[1]), '主机外壳')) > .01, 'Main desk towers overlap');
for (const [row, count] of [['front', 2], ['rear', 1]]) {
  const machines = component(`youth-duty-wiring-${row}`).children.filter(part => part.node.name.startsWith('主机前盖'));
  assert.equal(machines.length, count, `Incorrect PC count in ${row} row`);
}
for (const [id, direction] of [['info.main.pale-chair-1', -1], ['info.main.pale-chair-2', -1], ['info.side.yellow-chair', 1]]) {
  const chair = component(id);
  const seat = centre(part(chair, '椅座'));
  const back = centre(part(chair, '靠背'));
  assert.ok((seat.z - back.z) * direction > .15, `Reversed chair ${id}`);
  assert.ok(seat.z < bounds(component('info.main.desk')).min.z && seat.x < 4, `Chair outside workstation ${id}`);
}
// The two pale desks run parallel. Both openings face the seats toward the corridor.
const nearDesk = component('info.side.photo-desk');
const farDesk = component('info.back.paper-desk');
const nearTop = part(nearDesk, '白色工位桌面');
const farTop = part(farDesk, '白色工位桌面');
comparePoint(nearTop.getSize(new Vector3()), farTop.getSize(new Vector3()), 'Matching white desks');
close(centre(nearTop).x, centre(farTop).x, .01, 'White desks aligned on left wall');
for (const [desk, top] of [[nearDesk, nearTop], [farDesk, farTop]]) {
  const tray = part(desk, '左支撑内伸托板');
  const rim = part(desk, '内托板圆弧挡边');
  assert.ok(tray.max.x < centre(top).x && tray.max.y < .14 && rim.max.y > tray.max.y + .10);
  close(tray.max.x, rim.min.x, .001, 'Left tray returns to the raised lip');
  assert.ok(centre(part(desk, '工位后横撑')).z < centre(top).z - .15, 'White desk faces away from seat');
  assert.ok(![...descendants(desk)].some(p => /抽屉|柜门/.test(p.node.name)));
}
const stool = part(component('info.back.blue-stool-1'), '胶凳一体注塑');
assert.ok(stool.min.z > farTop.max.z && stool.max.z < nearTop.min.z, 'Blue stool must fit between desks');
const air = component('info.side.macbook-air');
const tx = component('info.back.tianxuan-3');
supported(bounds(air), nearTop, 'MacBook Air');
supported(bounds(tx), farTop, 'Tianxuan 3');
close(bounds(air).max.y - nearTop.max.y, .0113, .001, 'Closed 13-inch Air');
close(bounds(tx).max.y - farTop.max.y, .024, .002, 'Closed Tianxuan 3');
assert.ok(![...descendants(tx)].some(p => /鼠标|视频接口|外设接口/.test(p.node.name)));
for (const id of ['info.main.router', 'info.back.tianxuan-adapter']) close(bounds(component(id)).min.y, 0, .001, `${id} floor contact`);
for (const id of [1, 2]) {
  const chair = component(`info.main.pale-chair-${id}`);
  const seat = part(chair, '椅座浅木层板');
  close(seat.max.y, .448, .002, 'Seat height');
  assert.ok(![...descendants(chair)].some(p => /背包|外套/.test(p.node.name)));
  assert.equal([...descendants(chair)].filter(p => p.node.name.startsWith('座板暗色沉头钉')).length, 4);
}
const trophyIds = [...components.keys()].filter(id => /^youth-honors-top-\d\d$/.test(id));
assert.equal(trophyIds.length, 15);
for (const id of trophyIds) close(part(component(id), '奖杯底座').min.y, 2.2415, .003, `${id} supported by cabinet top`);
const facade = ['storage', 'information', 'information-window', 'duty-window', 'youth', 'youth-window'];
const abscissas = facade.map(id => component(`architecture.front.${id}`).matrix.elements[12]);
assert.ok(abscissas.every((x, i) => i === 0 || x > abscissas[i - 1]), 'Corridor openings are out of physical order');
const pane = gltf.materials.find(m => m.name === 'sd1_玻璃');
assert.equal(pane.alphaMode, 'BLEND');
close(pane.pbrMetallicRoughness.baseColorFactor[3], .13, .001, 'Window transparency');
for (const id of facade.filter(name => name.endsWith('-window'))) {
  for (const item of ['窗玻璃', '折线钢丝防护网', '黑色窗框']) part(component(`architecture.front.${id}`), item);
}
for (const name of ['红色腰线', '蓝色腰线']) assert.equal(gltf.nodes.filter(n => n.name.startsWith(name)).length, 6);
assert.equal(artwork(component('architecture.information.signs'), '信息部门牌').length, 1);
part(component('architecture.youth.blade'), '三棱柱门牌');
for (const side of [-1, 1]) {
  const face = component(`architecture.youth.blade.face-${side}`);
  const normal = new Vector3(0, 0, 1).transformDirection(face.matrix);
  assert.ok(normal.z > .45 && side * normal.x > .8, 'Blade should be readable from both ends of the corridor');
  const [crest] = artwork(face, '一中校徽');
  const [plate] = artwork(face, '团委门牌');
  assert.ok(crest.box.min.y >= plate.box.max.y - .001, 'Crest must sit above office name');
}
const [board] = artwork(component('info.wall.signatures'), '签名墙');
assert.deepEqual([board.left, board.top, board.right, board.bottom], [0, 0, 1, 1], 'Signature panel must not be cropped');
const size = board.box.getSize(new Vector3());
close(size.x / size.y, 2, .0001, 'Rectified signature panel aspect');
const tiles = new Set();
for (const [id, count] of [['photo-wall', 67], ['notice-board', 12]]) {
  const prints = artwork(component(`info.wall.${id}`), '照片墙');
  assert.equal(prints.length, count);
  for (const { left, right, top, bottom } of prints) {
    const col = Math.floor(left * 8), row = Math.floor(top * 10);
    assert.equal(Math.floor(right * 8), col);
    assert.equal(Math.floor(bottom * 10), row);
    const tile = row * 8 + col;
    assert.ok(!tiles.has(tile) && tile < 79, `Duplicate or blank photo ${tile}`);
    tiles.add(tile);
  }
}
console.log('SD1 GLB verified: campus alignment, artwork, 79 photo tiles, 6 working screens, 1 stored screen, 10 PC towers, 15 cabinet-top trophies.');
