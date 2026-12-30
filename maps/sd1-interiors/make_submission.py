"""Convert the detailed SD1 scene into the static objects accepted by maps/zone.py.

The kit supplies its floor, corridor and ClearPane material. Printed artwork
uses flat-color faces with the original UV mapping for optional refinishing.
"""
import argparse
from array import array
from collections import Counter, defaultdict
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
import tempfile
import zipfile

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sign_mesh import Sign

KEEP = '01 编辑'
ADD = '03 新增'
DROP = '04 申请删除'
OBSOLETE = {345, 347, 348, 349, 350, 351, 352, 353, 354}
PREVIEW_LAYERS = ('90 ', '91 ', '92 ', '09 │ 机位')
OLD_FLOOR_OVERLAYS = ('室内四百方砖', '拼砖勾缝', '四百方砖', '水泥灰缝', '绿边砖带')
MAX_VERTICES = 80_000


def edit_building(building, origin):
    """Cut the two east bays at 1F and narrow only the last retained window surrounds."""
    mesh = building.data
    local = origin.inverted() @ building.matrix_world
    to_mesh = local.inverted()
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        pos = {v: local @ v.co for v in bm.verts}
        delete, adjust, eligible = [], {}, set()
        for face in bm.faces:
            points = [pos[v] for v in face.verts]
            (left, right), (front, back), (low, high) = [
                (min(values), max(values)) for values in zip(*points)
            ]
            if low < -.001 or high > 3.506 or right < .13 or left > 15.88:
                continue
            if front < -.25 or back > 10.75:
                continue
            if mesh.materials[face.material_index].name == 'FloorTile':
                continue
            eligible.add(face)
            # Preserve the end stair wall and narrow only its cladding at the south seam.
            if right < .21 and front > 10.45:
                adjust.update((v, .139) for v in face.verts if pos[v].x > .13)
                continue
            if right < 12.20:
                delete.append(face)
                continue
            start, end, join = ((11.662, 15.876, 13.31) if front > 10
                                else (11.907, 14.401, 13.33))
            for v in face.verts:
                if pos[v].x < end:
                    adjust[v] = join + max(0, pos[v].x - start) * (end - join) / (end - start)
        if not delete:
            raise ValueError('原楼裁切范围未命中任何面，请检查分区与定位矩阵')
        # A shared vertex may also be used on an unmodified face. Split the moved
        # corners in that case so the original floor, upper levels, and west bay stay exact.
        moved_faces = [face for face in bm.faces if face in eligible and face not in delete
                       and any(v in adjust for v in face.verts)]
        bmesh.ops.delete(bm, geom=delete, context='FACES')
        split = {}
        for face in moved_faces:
            corners = list(face.verts)
            for v in corners:
                if v in adjust and v not in split:
                    p = pos[v].copy()
                    p.x = adjust[v]
                    split[v] = bm.verts.new(to_mesh @ p)
            new_face = bm.faces.new([split.get(v, v) for v in corners])
            new_face.material_index = face.material_index
            new_face.smooth = face.smooth
            for new_loop, old_loop in zip(new_face.loops, face.loops, strict=True):
                for layer in bm.loops.layers.uv.values():
                    new_loop[layer].uv = old_loop[layer].uv
        if moved_faces:
            bmesh.ops.delete(bm, geom=list(moved_faces), context='FACES')
        porcelain = mesh.materials.find('Porcelain')
        for y0, y1 in ((-.111, .112), (10.322, 10.522)):
            coords = ((.09, y0), (.118, y0), (.118, y1), (.09, y1))
            v = [bm.verts.new(to_mesh @ Vector((x, y, z))) for z in (0, 3.505) for x, y in coords]
            for loop in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
                         (2, 3, 7, 6), (3, 0, 4, 7)):
                face = bm.faces.new([v[i] for i in loop])
                face.material_index = porcelain
                points = [local @ uv_loop.vert.co for uv_loop in face.loops]
                normal = (points[1] - points[0]).cross(points[2] - points[0]).normalized()
                for uv_loop in face.loops:
                    p = local @ uv_loop.vert.co
                    for layer in bm.loops.layers.uv.values():
                        uv_loop[layer].uv = ((p.y, p.z) if abs(normal.x) > .5 else
                                             (p.x, p.y) if abs(normal.z) > .5 else (p.x, p.z))
        bm.normal_update()
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.update()
    return len(delete), len(moved_faces)


def source_collection(scene):
    for collection in scene.collection.children:
        if collection.name in ('尚德楼①｜团委与信息部', '尚德楼① · 团委与信息部'):
            return collection
    raise ValueError('详细场景缺少尚德楼①团委与信息部集合')


def source_origin(scene):
    for name in ('sd1-interior', '定位 · 北廊东端'):
        root = scene.objects.get(name)
        if root is not None:
            return root.matrix_world.copy()
    rows = scene.get('sd1_origin_matrix')
    if rows is not None:
        return Matrix(rows)
    raise ValueError('详细场景缺少 sd1-interior 定位对象或 sd1_origin_matrix')


def source_entries(collection):
    for entry in collection.objects:
        yield collection.name, entry
    for child in collection.children:
        if not child.name.startswith(PREVIEW_LAYERS) and not any(
                word in child.name for word in ('预览', 'partition-preview')):
            yield from source_entries(child)


def first_component(entry, layer, root, world_to_local):
    parent = entry.parent
    while parent is not None and parent != root:
        if 'component' in parent:
            return parent['component']
        parent = parent.parent
    if layer[:2] in {'01', '02', '03', '04'} and '建筑' in layer:
        return entry.name.split('.')[0]
    x = (world_to_local @ entry.matrix_world.translation).x
    room = '信息部' if x < 5.32 else '值班区' if x < 9.22 else '长桌间'
    return room


def material_key(material):
    label = material.name.removeprefix('sd1_').removeprefix('sd1 · ')
    if label == '玻璃' or material.diffuse_color[3] < .85:
        return 'glass', label
    if label.startswith('@'):
        return 'decal', label[1:]
    return 'solid', label


def is_visual(entry, component):
    fixed = ('折线钢丝防护网', '门牌', '上亮', '插座', '走线槽', '线束', '拉手', '灯管', '灯管端座',
             '红色腰线', '蓝色腰线', '纸张', '照明', '通知', '端座', '门铃', '挂钩', '墙裙砖', '外墙小砖', '灰缝')
    return (entry.type == 'CURVE' or entry.name.startswith(fixed) or
            any(value in component for value in ('contents', 'floor-power', 'outlet', 'policy-displays')))


class MeshBatch:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.smooth = []
        self.materials = []
        self.uv = {}
        self.loop_count = 0

    def add_sign(self, mesh, transform, face, artwork):
        # Model.pic creates an oriented quad. Interpolate in its plane so the
        # same code covers tilted certificates and individual photo atlas cells.
        a, b, c, d = (mesh.vertices[i].co for i in face.vertices)
        uv = mesh.uv_layers['图面'].data
        u0, v0 = uv[face.loop_start].uv
        u1, v1 = uv[face.loop_start + 2].uv
        if (a + c - b - d).length > 1e-5 or u0 >= u1 or v0 >= v1:
            raise ValueError(f'{mesh.name} 图面不是标准矩形')
        coords = self.uv.setdefault('图面', array('f'))
        lookup = {}
        for left, low, right, high, material in artwork.raster((u0, v0, u1, v1)):
            indices = []
            for u, v in ((left, low), (right, low), (right, high), (left, high)):
                if (u, v) not in lookup:
                    lookup[u, v] = len(self.vertices)
                    self.vertices.append(tuple(transform @ (a + (b-a)*u + (d-a)*v)))
                indices.append(lookup[u, v])
                coords.extend((u0 + (u1-u0)*u, v0 + (v1-v0)*v))
            self.faces.append(indices)
            self.smooth.append(False)
            self.materials.append(material)
            self.loop_count += 4

    def add(self, mesh, transform, polygons):
        lookup = {}
        reverse = transform.to_3x3().determinant() < 0
        for name in mesh.uv_layers.keys():
            if name not in self.uv:
                self.uv[name] = array('f', [0.0]) * (2 * self.loop_count)
        uv_layers = {name: mesh.uv_layers.get(name) for name in self.uv}
        for polygon, material in polygons:
            loops = list(polygon.loop_indices)
            if reverse:
                loops.reverse()
            face = []
            for index in loops:
                source = mesh.loops[index].vertex_index
                if source not in lookup:
                    lookup[source] = len(self.vertices)
                    self.vertices.append(tuple(transform @ mesh.vertices[source].co))
                face.append(lookup[source])
                for name, values in self.uv.items():
                    layer = uv_layers[name]
                    values.extend(layer.data[index].uv if layer else (0., 0.))
            self.faces.append(face)
            self.smooth.append(polygon.use_smooth)
            self.materials.append(material)
            self.loop_count += len(loops)

    def link(self, name, collection, palette, visual):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        slot = {label: i for i, label in enumerate(dict.fromkeys(self.materials))}
        for label in slot:
            mesh.materials.append(palette[label])
        mesh.polygons.foreach_set('material_index', [slot[label] for label in self.materials])
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        for name_uv, values in self.uv.items():
            mesh.uv_layers.new(name=name_uv, do_init=False).data.foreach_set('uv', values)
        if mesh.validate(verbose=False, clean_customdata=False):
            raise ValueError(f'度量模型网格 {name} 存在无效数据')
        mesh.update()
        entry = bpy.data.objects.new(name, mesh)
        collection.objects.link(entry)
        if visual:
            entry['collision'] = 'visual-only'


def read_detailed(source):
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    origin = source_origin(scene)
    world_to_local = origin.inverted()
    root = scene.objects.get('sd1-interior') or scene.objects.get('定位 · 北廊东端')
    graph = bpy.context.evaluated_depsgraph_get()
    materials = {}
    groups = defaultdict(list)
    artwork = {}
    counts = Counter()
    seen = set()
    for layer, entry in source_entries(source_collection(scene)):
        if entry.name in seen:
            continue
        seen.add(entry.name)
        if entry.type not in {'MESH', 'CURVE'} or entry.hide_render:
            continue
        if entry.name.startswith(OLD_FLOOR_OVERLAYS):
            counts['沿用母版地面对象'] += 1
            continue
        component = first_component(entry, layer, root, world_to_local)
        if any(word in component for word in ('partition-preview', '预览')):
            counts['预览件'] += 1
            continue
        evaluated = entry.evaluated_get(graph)
        mesh = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=graph)
        try:
            if not mesh.polygons:
                continue
            candidates = defaultdict(list)
            for polygon in mesh.polygons:
                if not mesh.materials or mesh.materials[polygon.material_index] is None:
                    raise ValueError(f'{entry.name} 缺少材质')
                material = mesh.materials[polygon.material_index]
                mode, label = material_key(material)
                if mode == 'decal':
                    if label not in artwork:
                        artwork[label] = Sign(material, label)
                        materials.update(artwork[label].swatches)
                    group = groups[layer, component + '·图面', True]
                    if not group or len(group[-1].vertices) >= MAX_VERTICES:
                        group.append(MeshBatch())
                    group[-1].add_sign(mesh, evaluated.matrix_world, polygon, artwork[label])
                    counts['彩色图面'] += 1
                    continue
                if mode == 'glass':
                    label = 'ClearPane'
                    counts['玻璃面'] += 1
                else:
                    materials[label] = tuple(material.diffuse_color)
                candidates[mode].append((polygon, label))
            for mode, faces in candidates.items():
                suffix = '·玻璃' if mode == 'glass' else ''
                group = groups[layer, component + suffix, is_visual(entry, component)]
                if not group or len(group[-1].vertices) + len(mesh.vertices) > MAX_VERTICES:
                    group.append(MeshBatch())
                group[-1].add(mesh, evaluated.matrix_world, faces)
        finally:
            evaluated.to_mesh_clear()
    if not groups:
        raise ValueError('详细场景没有可转入分区的网格')
    return origin, materials, groups, counts


def open_kit(kit, temp):
    with zipfile.ZipFile(kit) as archive:
        blend = archive.read('sd1.blend')
        meta = json.loads(archive.read('sd1.json'))
    if meta['zone'] != 'sd1' or sha256(blend).hexdigest() != meta['kit']:
        raise ValueError('分区包内的 sd1.blend 与清单不匹配')
    path = temp / 'sd1.blend'
    path.write_bytes(blend)
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    return bpy.context.scene


def make(source, kit, output):
    origin, colors, groups, counts = read_detailed(source)
    with tempfile.TemporaryDirectory(prefix='sd1-submission-', dir=output.parent) as directory:
        temp = Path(directory)
        scene = open_kit(kit, temp)
        keep, add, drop = (scene.collection.children[key] for key in (KEEP, ADD, DROP))
        building = keep.objects['尚德楼 ①']
        original_names = set(scene.objects.keys())
        changes = edit_building(building, origin)
        moved = set()
        for entry in list(keep.objects):
            if entry.name.startswith('尚德楼 ① 1F · '):
                number = int(entry.name.rsplit(' ', 1)[1])
                if number in OBSOLETE:
                    drop.objects.link(entry)
                    keep.objects.unlink(entry)
                    moved.add(number)
        if moved != OBSOLETE or not original_names <= set(scene.objects.keys()):
            raise ValueError('一层旧家具清单不匹配，停止写入')
        # preview-mesh.js treats ClearPane as transparent in both day and clay views.
        palette = {'ClearPane': bpy.data.materials['ClearPane']}
        for label, color in colors.items():
            material = bpy.data.materials.new('sd1_' + label)
            material.diffuse_color = color
            palette[label] = material
        for index, ((layer, component, visual), batches) in enumerate(groups.items(), 1):
            for batch, geometry in enumerate(batches, 1):
                short = component.removeprefix('architecture.')[:43]
                name = f'sd1_{index:03d}-{batch:02d}_{short}'
                geometry.link(name, add, palette, visual)
        bpy.context.preferences.filepaths.save_version = 0
        staged = temp / 'submission.blend'
        bpy.ops.wm.save_as_mainfile(filepath=str(staged), compress=True)
        # A hard link publishes the complete file atomically and cannot replace an existing file.
        os.link(staged, output)
    print(f'SD1 分区稿 {output}。旧墙裁去 {changes[0]} 面，收口 {changes[1]} 面，'
          f'申请删除 {len(moved)} 件，新增 {len(add.objects)} 件。转换统计 {dict(counts)}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('source', 'kit', 'output'):
        parser.add_argument('--' + key, type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    source, kit = (path.expanduser().resolve() for path in (args.source, args.kit))
    requested = args.output.expanduser()
    output = requested.parent.resolve() / requested.name
    if output in {source, kit} or output.exists() or output.is_symlink():
        parser.error('输出路径必须是尚不存在的文件')
    if output.suffix != '.blend' or not output.parent.is_dir():
        parser.error('输出文件扩展名必须为 .blend，其父目录必须存在')
    make(source, kit, output)


if __name__ == '__main__':
    main()
