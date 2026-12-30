"""Restore the detailed SD1 finishes on a separate copy after a reviewed zone.py merge."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from interior_geometry import Model


def prints(mesh):
    # Within a print, adjacent colour runs share corner vertices. Separate
    # pictures never share vertex indices, even for overlapping atlas crops.
    parent = list(range(len(mesh.vertices)))

    def root(i):
        while i != parent[i]:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for edge in mesh.edges:
        a, b = edge.vertices
        parent[root(b)] = root(a)
    by_panel = defaultdict(list)
    for i in range(len(parent)):
        by_panel[root(i)].append(i)
    points = np.empty((len(parent), 3), np.float32)
    mesh.vertices.foreach_get('co', points.ravel())
    indices = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get('vertex_index', indices)
    values = np.empty((len(indices), 2), np.float32)
    mesh.uv_layers['图面'].data.foreach_get('uv', values.ravel())
    uv = np.empty((len(parent), 2), np.float32)
    uv[indices] = values
    if not np.array_equal(uv[indices], values):
        raise ValueError(f'{mesh.name} 图面 UV 存在接缝')
    names = [m.name.rsplit('_', 1)[0].removeprefix('sd1_') for m in mesh.materials]
    labels = {}
    for face in mesh.polygons:
        key = root(face.vertices[0])
        label = names[face.material_index]
        if labels.setdefault(key, label) != label:
            raise ValueError(f'{mesh.name} 不同图面共用顶点')
    for key, ids in by_panel.items():
        tile = uv[ids].astype(float)
        low, high = tile.min(axis=0), tile.max(axis=0)
        if not np.all(high > low):
            raise ValueError(f'{mesh.name} 空图面')
        st = (tile - low) / (high - low)
        # Recover original corners in UV order. Reject any non-planar change
        # instead of replacing a bent sheet with a flat rectangle.
        corners = [np.argmax(x*st[:, 0] + y*st[:, 1]) for x,y in [(-1,-1), (1,-1), (1,1), (-1,1)]]
        expect = np.array([[0,0], [1,0], [1,1], [0,1]])
        xyz = points[ids].astype(float)
        quad = xyz[corners]
        projected = quad[0] + np.einsum('ij,jk->ik', st, quad[[1,3]] - quad[0])
        if not np.array_equal(st[corners], expect) or not np.allclose(projected, xyz, rtol=0, atol=.00005):
            raise ValueError(f'{mesh.name} 不能无损恢复为平面')
        yield labels[key], quad, tile[corners]


def restore_prints(obj, model):
    panels = list(prints(obj.data))
    mesh = bpy.data.meshes.new(obj.name)
    mesh.from_pydata([tuple(p) for _, xyz, _ in panels for p in xyz], [],
                     [tuple(range(i*4, i*4+4)) for i in range(len(panels))])
    slots = {}
    for face, (name, _, _) in zip(mesh.polygons, panels, strict=True):
        if name not in slots:
            slots[name] = len(mesh.materials)
            mesh.materials.append(model.mat(name))
        face.material_index = slots[name]
    uv = mesh.uv_layers.new(name='图面', do_init=False)
    uv.data.foreach_set('uv', np.vstack([x[2] for x in panels]).astype(np.float32).ravel())
    mesh.update()
    obj.data = mesh
    return len(panels)


def restore(source, output):
    report = json.loads(source.with_suffix('.merge.json').read_text(encoding='utf8'))
    if report['zone'] != 'sd1' or report['result'] != sha256(source.read_bytes()).hexdigest():
        raise ValueError('需要与 SD1 合并报告相符的候选文件')
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    model = Model(None, None)
    faces = panels = 0
    for name, change in report['changes'].items():
        if change['action'] != 'add':
            continue
        obj = bpy.context.scene.objects[name]
        mats = obj.data.materials
        if all(m.name.startswith('sd1_@') for m in mats):
            faces += len(obj.data.polygons)
            panels += restore_prints(obj, model)
            continue
        # Leave the campus ClearPane material and the building's slots alone.
        for i, mat in enumerate(mats):
            key = mat.name.removeprefix('sd1_')
            if key.startswith('木') or key in ('金', '银', '瓷', '灯'):
                mats[i] = model.mat(key)
    if not panels or '@签名墙' not in model.materials:
        raise ValueError('候选文件缺少信息部图面')
    bpy.context.preferences.filepaths.save_version = 0
    # Stage next to the output to keep the master's relative paths correct.
    with NamedTemporaryFile(dir=output.parent, suffix='.blend', delete=False) as staging:
        copy = Path(staging.name)
    try:
        status = bpy.ops.wm.save_as_mainfile(filepath=str(copy), compress=True, relative_remap=True)
        if 'FINISHED' not in status:
            raise RuntimeError('保存贴图版副本失败')
        os.link(copy, output)
    finally:
        copy.unlink(missing_ok=True)
    print(f'{faces} 个色块还原为 {panels} 张独立贴图平面，另存 {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.output.suffix != '.blend' or args.output.exists() or args.output.is_symlink():
        parser.error('请指定尚不存在的 .blend 输出文件')
    restore(args.source.resolve(), args.output.absolute())
