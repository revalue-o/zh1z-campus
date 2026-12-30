"""Run in Blender 4.5 on an editable SD1 scene, without modifying the file.

blender -b sd1-youth-league-information.blend --python-exit-code 1 -P check_wiring.py

Checks the modelled connections, not electrical continuity inside equipment.
Coordinates are in metres relative to sd1-interior. A missing circuit or an
unclassified curve fails the check. Stored coils have no assigned endpoints.
The obstruction check covers the current pose of rigid furniture and doors,
not a simulated door swing or the swept volume of a walking person.
"""
from collections import Counter
from math import ceil
import re

import bpy
from mathutils.bvhtree import BVHTree

# Allow sub-millimetre fitting tolerances and shallow contacts between furniture.
CONTACT = .00075
FURNITURE = .005
WALL = '砖砌隔墙|北廊墙垛|北廊上墙|机房后墙|北廊窗下墙'
MAIN_PC = '机箱后插口|机箱后部接口板'

# Expected splines and physical terminals, independent of drawing direction
# and spline order. Free ends visible in DJI 0004 still need connectors.
ROUTES = {
    '应急灯短接线': (1, '应急灯电源盒', '应急灯插头'),
    '显示器线': (4, '显示器插头护套', '排插插头'),
    '显示器信号线': (4, '显示器插头护套', '主机信号插头'),
    '键盘接线': (4, '键盘底板', '主机信号插头'),
    '鼠标接线': (4, '鼠标', '主机信号插头'),
    '主机电源线': (3, '主机电源插头', '排插插头'),
    '信息部主机电源线': (2, '主机电源插头', '主机墙插头'),
    '打印机数据线': (1, '打印机接头', '主机信号插头'),
    '打印机电源线': (1, '打印机接头', '排插插头'),
    '插排出线': (2, '落地插排', '入墙插头'),
    '桌沿下垂信号线': (2, '显示器背部线插头|有线鼠标', '主机外设接口|主机视频接口'),
    '桌面盘放线缆': (3, '桌上黑色接线件', '笔记本侧面接头|桌面线端护套'),
    '主桌连续外设线': (4, '显示器背部线插头|有线鼠标|有线键盘机壳', MAIN_PC),
    '音箱线': (2, '音箱背部出线端', MAIN_PC),
    '路由器网线': (1, MAIN_PC, '路由器网口插头'),
    '路由器供电线': (1, '路由器电源插头', '路由器墙插适配器'),
    '后排键盘连续接线': (1, '有线键盘机壳', '背罩外设插头'),
    '后排显示器连续落线': (1, '显示器背部线插头', '插排黑色弯插头'),
    '后排墙插白线': (1, '背罩外设插头', '侧墙插头白壳'),
    '电源排线': (1, '落地白插排', '左墙电源排插头'),
    '天选交流线': (1, '天选墙插头', '交流线插头'),
    '天选直流线': (1, '直流线尾套', '天选弯头护套'),
    '云台悬垂短线': (1, '云台(快拆位|电机圆座|横向快拆板|俯仰臂)', '云台短线末端接头'),
    '画前白色垂线': (1, '电源适配器', '白色垂线末端插头'),
    '泛黄的空调保温管': (1, '墙洞套盖|墙洞黑圈', '空调外罩'),
    '伴行黑电线': (1, '空调外罩', '泛黄的空调保温管|墙洞套盖|墙洞黑圈'),
    '摄像头接线': (1, '黑色方形监控', WALL),
}
STORED = set('柜中线束 紫蓝内盘线 盘绕电源线 裸电源线'.split())
DECOR = set('''天选金色徽标 折椅弯管 圆孔护口 从桌下挂出的黑色肩带 侧扣短带 剪刀指圈 团徽金边 团徽麦穗 弧形后窗上框 扩音器挂绳
扫帚鬃丝 折线钢丝防护网 拉链边 挂包背带 提手 摄影包提带 杯耳 柜顶金色弯刃 椅背斜纹 灰白棉拖线绳
灰色棉拖线头 玻璃门拱饰 硬箱方形提手 竖向银把手 纸提袋提绳 腋杖双管
落地背包围边 蓝色握柄 装饰飘带 软包围边拉链 软包垂落的背带 黑色扁织提带'''.split())


def xyz(v):
    return tuple(round(x, 4) for x in v)


class Part:
    def __init__(self, obj, root, deps):
        self.obj = obj
        self.name = re.sub(r'[.][0-9]{3,}$', '', obj.name)
        owner = obj
        while owner.parent != root:
            owner = owner.parent
        self.owner = owner.name
        self.kind = owner.get('kind')
        self.label = f'{self.owner}/{obj.name}' if owner != obj else obj.name
        evaluated = obj.evaluated_get(deps)
        self.pose = root.matrix_world.inverted() @ evaluated.matrix_world
        mesh = evaluated.to_mesh()
        try:
            self.vertices = [self.pose @ v.co for v in mesh.vertices]
            self.faces = [tuple(p.vertices) for p in mesh.polygons]
        finally:
            evaluated.to_mesh_clear()
        if not self.faces:
            raise ValueError(f'Empty geometry: {self.label}')
        self.box = [(min(axis), max(axis)) for axis in zip(*self.vertices)]
        self.tree = BVHTree.FromPolygons(self.vertices, self.faces)

    def overlap(self, other):
        return min(min(b, d) - max(a, c) for (a, b), (c, d) in zip(self.box, other.box))

    def signed(self, point):
        near, normal, _, distance = self.tree.find_nearest(point)
        in_box = all(lo <= v <= hi for v, (lo, hi) in zip(point, self.box))
        return -distance if in_box and (point - near).dot(normal) < 0 else distance

    def attached(self, host):
        if self.overlap(host) < -CONTACT:
            return False
        if self.tree.overlap(host.tree) or any(host.signed(v) <= CONTACT for v in self.vertices):
            return True
        # A flush socket overhangs its raceway at both edges. The faces meet
        # even when none of the bevel vertices are on the supporting surface.
        for face in self.faces:
            center = self.vertices[face[0]].copy()
            for i in face[1:]:
                center += self.vertices[i]
            if host.signed(center/len(face)) <= CONTACT:
                return True
        return False

    def cable_penetration(self, other, faces, tolerance):
        # A rounded cable grazing the lip of a bevel may cross a triangle
        # without burying the sheath. Test actual depth along the contact
        # faces. Long segments can enter and exit a board between vertices.
        for index in faces:
            face = self.faces[index]
            for i, j in zip(face, face[1:]+face[:1]):
                a, b = self.vertices[i], self.vertices[j]
                steps = max(1, ceil((b-a).length / tolerance))
                for k in range(steps):
                    point = a.lerp(b, k/steps)
                    if other.signed(point) < -tolerance:
                        return xyz(point)
        return None

    def collision(self, other, tolerance):
        if self.overlap(other) <= tolerance:
            return None
        pairs = self.tree.overlap(other.tree)
        if pairs:
            if self.obj.type == 'CURVE':
                return self.cable_penetration(other, {a for a, _ in pairs}, tolerance)
            # Report a point of contact instead of the corner of a large panel.
            for part, target, face in ((self, other, pairs[0][0]), (other, self, pairs[0][1])):
                indices = part.faces[face]
                for i, j in zip(indices, indices[1:]+indices[:1]):
                    a, b = part.vertices[i], part.vertices[j]
                    point, _, _, _ = target.tree.ray_cast(a, b-a, (b-a).length)
                    if point is not None:
                        return xyz(point)
            return xyz(self.vertices[self.faces[pairs[0][0]][0]])
        # A completely enclosed part has no surface intersections.
        for a, b in ((self, other), (other, self)):
            if all(c <= lo and hi <= d for (lo, hi), (c, d) in zip(a.box, b.box)):
                if b.signed(a.vertices[0]) < -tolerance:
                    return xyz(a.vertices[0])
        return None


def endpoints(wire):
    for i, spline in enumerate(wire.obj.data.splines):
        points = spline.bezier_points if spline.type == 'BEZIER' else spline.points
        if spline.use_cyclic_u or len(points) < 2 or spline.type not in {'BEZIER', 'POLY'}:
            raise ValueError(f'Unsupported cable spline: {wire.label} #{i+1}')
        yield i+1, tuple(wire.pose @ p.co.to_3d() for p in (points[0], points[-1]))


def contacts(wire, point, targets):
    # Inspect the actual bevel ring as well as its centre. Merely being within
    # a radius of the port does not close a gap along the cable axis.
    radius = wire.obj.data.bevel_depth * wire.pose.to_scale().x
    ring = [v for v in wire.vertices if abs((v-point).length - radius) < .00005]
    if len(ring) < 3:
        raise ValueError(f'No evaluated terminal ring: {wire.label} {xyz(point)}')
    for target in targets:
        distance = target.signed(point)
        if distance <= CONTACT or (distance <= radius + CONTACT and
                                   any(target.signed(v) <= CONTACT for v in ring)):
            yield target


def check_wires(wires, parts, errors):
    circuits = Counter()
    connected = Counter()
    for wire in wires:
        if wire.name in STORED:
            continue
        circuit = wire.name
        # The two rooms use the same power-cord name but different supplies.
        if circuit == '主机电源线' and wire.kind == 'pc-tower':
            circuit = '信息部主机电源线'
        if circuit not in ROUTES:
            errors.append(f'UNCLASSIFIED {wire.label}')
            continue
        _, *patterns = ROUTES[circuit]
        groups = [[p for p in parts if re.fullmatch(pattern, p.name)] for pattern in patterns]
        for i, pair in endpoints(wire):
            circuits[circuit] += 1
            ends = [[list(contacts(wire, pt, group)) for group in groups] for pt in pair]
            order = max(((0, 1), (1, 0)), key=lambda order: sum(bool(ends[k][j]) for k, j in enumerate(order)))
            for k, j in enumerate(order):
                pt = pair[k]
                if ends[k][j]:
                    connected.update(ends[k][j])
                    continue
                label = f'{wire.label} #{i} {xyz(pt)}'
                near = min(groups[j], key=lambda p: abs(p.signed(pt)), default=None)
                detail = f'{near.label} {near.signed(pt)*1000:.1f} mm' if near else f'missing {patterns[j]}'
                errors.append(f'DISCONNECTED {label} -> {detail}')
    for name, (count, _, _) in ROUTES.items():
        if circuits[name] != count:
            code = 'MISSING' if circuits[name] < count else 'EXTRA'
            errors.append(f'{code} {name} ({circuits[name]}/{count} splines)')
    for p in parts:
        individual = p.name in ('显示器背部线插头', '音箱背部出线端', '有线键盘机壳', '显示器插头护套',
                                '打印机接头', '主机信号插头', '主机电源插头', '排插插头', '桌面线端护套',
                                '笔记本侧面接头', '入墙插头', '落地插排', '应急灯电源盒', '应急灯插头', '主机视频接口',
                                '主机墙插头', '左墙电源排插头', '侧墙插头白壳', '插排黑色弯插头')
        station = p.kind == 'workstation' and p.name in ('键盘底板', '鼠标')
        mouse = p.name == '有线鼠标'
        if (individual or station or mouse) and connected[p] != 1:
            errors.append(f'PORT {p.label} has {connected[p]} attached leads, expected 1')
    return sum(circuits.values())


def check_mounts(parts, errors):
    # Count the unused outlets as well. Removing the whole fitting would
    # otherwise bypass a test that only iterates over surviving attachments.
    for name, expected in [('明装插座', 6), ('白色明装电源插座', 15), ('机房插座线槽', 3)]:
        actual = sum(p.name == name for p in parts)
        if actual != expected:
            errors.append(f'ASSEMBLY {name} ({actual}/{expected})')
    for mount, host in [
        ('应急灯插头', '应急灯插座'), ('应急灯插座', '应急照明竖线管'),
        ('应急照明竖线管', '北廊顶沿墙管'), ('疏散灯接线盒', '应急照明竖线管'),
        ('疏散灯接线槽', '疏散灯接线盒'), ('疏散灯罩', '疏散灯接线槽'),
        ('左墙电源排插头|主机墙插头|侧墙插头白壳|路由器墙插适配器|天选墙插头', '白色明装电源插座'),
        ('左墙电源排插头|主机墙插头', '插头尾套'), ('明装插座|白色明装电源插座', '机房插座线槽'),
        ('摄像头白色墙脚|墙洞套盖', WALL), ('墙脚电源面板', WALL+'|釉面墙裙砖'),
        ('显示器插头护套', '显示器线插头'), ('显示器线插头', '背部接口条|显示器后盖'),
        ('天选直流插头', '天选散热底壳'), ('天选弯头护套', '天选直流插头'),
        ('交流线插头|直流线尾套', '天选落地适配器'),
        ('机箱后插口', '机箱后部接口板'), ('机箱后部接口板', '主机外壳'),
        ('主机外设接口|主机视频接口', '合盖笔记本'),
        ('笔记本侧面接头', '笔记本下壳'), ('路由器网口插头|路由器电源插头', '立式路由器外壳'),
        ('主机后接口面板', '主机镀锌背壳'), ('打印机背部插座', '激光打印机|背部检修盖'),
        ('主机信号插头|主机电源插头', '主机后接口面板'), ('入墙插头', '墙脚电源面板'),
        ('排插插头', '落地插排'), ('插排黑色弯插头', '落地白插排'), ('打印机接头', '打印机背部插座'),
        ('音箱背部出线端', '有线立式音箱'), ('显示器背部线插头|背罩外设插头', '背面接口凹位|屏幕背罩'),
    ]:
        hosts = [p for p in parts if re.fullmatch(host, p.name)]
        for p in parts:
            if not re.fullmatch(mount, p.name):
                continue
            if not any(p.attached(h) for h in hosts):
                errors.append(f'UNMOUNTED {p.label} -> {host}')


def check_solids(wires, solids, errors):
    panels = [p for p in solids if p.kind == 'desk' or p.name in ('显示器底座', '显示器支座', '显示器立柱')]
    for owner in ('info.main.desk', 'info.back.paper-desk', 'info.back.white-monitor-desk',
                  'info.side.photo-desk', 'youth-duty-desk-front', 'youth-duty-desk-rear', 'youth-long-table'):
        if not any(p.owner == owner and re.search('台面|桌面|桌板', p.name) for p in panels):
            errors.append(f'MISSING worktop {owner}')
    seating = [p for p in solids if p.owner.startswith(('info.main.pale-chair-', 'info.back.blue-stool-'))]
    for w in wires:
        if w.box[2][0] < -CONTACT:
            errors.append(f'BELOW FLOOR {w.label} {xyz(min(w.vertices, key=lambda v:v.z))}')
        for p in panels + seating:
            hit = w.collision(p, CONTACT)
            if hit:
                errors.append(f'PENETRATION {w.label} x {p.label} near {hit}')
    # Test independent rigid assemblies including open door leaves. Clothing,
    # stored shelf contents and details of a single assembly can touch by design.
    rigid = [p for p in solids if p.kind in {'desk', 'chair', 'stool', 'door_leaf', 'cabinet', 'shelf',
             'container', 'case', 'seating', 'printer', 'router', 'laptop', 'power-brick'} or re.fullmatch(WALL, p.name) or
             p.owner.startswith(('youth-long-table-storage', 'youth-long-entry-folding-stands')) or
             re.search('胶凳|椅座|星形脚|脚轮|椅脚|扶手|座垫|椅柱|靠背|折椅|鼠标$|绿色纸包|叠放纸张', p.name)]
    rigid.sort(key=lambda p: p.box[0][0])
    for i, a in enumerate(rigid):
        for b in rigid[i+1:]:
            if b.box[0][0] > a.box[0][1] - FURNITURE:
                break
            if a.owner == b.owner or (re.fullmatch(WALL, a.name) and re.fullmatch(WALL, b.name)):
                continue
            hit = a.collision(b, FURNITURE)
            if hit:
                errors.append(f'OBSTRUCTION {a.label} x {b.label} near {hit}')


def main():
    bpy.context.view_layer.update()
    root = bpy.context.scene.objects['sd1-interior']
    deps = bpy.context.evaluated_depsgraph_get()
    parts = [Part(o, root, deps) for o in root.children_recursive if o.type in {'MESH', 'CURVE'}]
    solids = [p for p in parts if p.obj.type == 'MESH']
    wires = [p for p in parts if p.obj.type == 'CURVE' and p.name not in DECOR]
    errors = []
    count = check_wires(wires, parts, errors)
    check_mounts(solids, errors)
    check_solids(wires, solids, errors)
    for message in errors:
        print(message)
    print(f'SD1: {len(solids)} meshes, {count} routed splines, '
          f'{sum(p.name in STORED for p in wires)} stored cable objects, {len(errors)} failures', flush=True)
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
