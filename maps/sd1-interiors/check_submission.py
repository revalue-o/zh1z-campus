"""Audit saved SD1 additions against the evaluated editable scene, read-only.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P check_submission.py -- --source detailed.blend --submission sd1-submission.blend
"""
import argparse
from collections import Counter, defaultdict
from pathlib import Path
import re
from struct import Struct
import sys

import bpy
import numpy as np
from mathutils import Vector


def open_scene(path):
    bpy.ops.wm.open_mainfile(filepath=str(path.resolve()), load_ui=False, use_scripts=False)
    bpy.context.view_layer.update()
    return bpy.context.scene


def surfaces(objects):
    graph = bpy.context.evaluated_depsgraph_get()
    xyz = Struct('3f')
    for obj in objects:
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=graph)
        try:
            world = evaluated.matrix_world
            points = [xyz.pack(*(world @ v.co)) for v in mesh.vertices]
            layers = {}
            for layer in mesh.uv_layers:
                data = np.empty(len(mesh.loops) * 2, np.float32)
                layer.data.foreach_get('uv', data)
                layers[layer.name] = data.reshape(-1, 2)
            for face in mesh.polygons:
                mat = mesh.materials[face.material_index]
                corners = b''.join(points[i] for i in face.vertices)
                loops = slice(face.loop_start, face.loop_start + face.loop_total)
                if mat.name.startswith('sd1_@'):
                    yield obj, mat, np.frombuffer(corners, np.float32).reshape(4, 3), layers['图面'][loops]
                else:
                    # Batching fills unused UV layers with zeroes on untextured faces.
                    uv = tuple((name, buf) for name, data in layers.items()
                               if (buf := data[loops].tobytes()).strip(b'\0'))
                    yield obj, mat, corners, (face.use_smooth, uv)
        finally:
            evaluated.to_mesh_clear()


def additions(path):
    objects = open_scene(path).collection.children['03 新增'].all_objects
    faces, signs, colors = defaultdict(list), defaultdict(list), {}
    for obj, mat, points, attrs in surfaces(objects):
        label = mat.name
        if label not in colors:
            colors[label] = tuple(mat.diffuse_color)
            alpha = colors[label][3]
            if mat.use_nodes or not (0 < alpha < 1 if label == 'ClearPane' else alpha == 1):
                raise ValueError(f'{obj.name} 非法分区材质 {label} {colors[label]}')
        if label.startswith('sd1_@'):
            match = re.fullmatch(r'(sd1_@.+)_\d{2}', label)
            if not match:
                raise ValueError(f'{obj.name} 未知图面色标 {label}')
            signs[match[1]].append((points, attrs, colors[label][:3]))
        else:
            smooth, uv = attrs
            faces[label, points, smooth].append(uv)
    return faces, {label: tuple(map(np.array, zip(*rows))) for label, rows in signs.items()}, colors


def check_art(name, quad, bounds, rows, image):
    points, uv, rgb = rows
    low, high = bounds[[0, 2]]
    # Project UV corners back onto this particular source plane. One material
    # may serve many tilted or repeated prints, including both sides of the blade.
    rel = (uv.astype(float) - low) / (high - low)
    expected = quad[0] + rel @ (quad[[1, 3]] - quad[0])
    hit = (np.abs(points - expected).max(axis=(1, 2)) < .00005)
    tiles, paint = uv[hit], rgb[hit]
    if not len(tiles) or len(np.unique(paint, axis=0)) < 2:
        raise ValueError(f'{name} 图面缺失、移位或单色')
    a, b, c, d = tiles.transpose(1, 0, 2)
    if not (np.all(low <= a) and np.all(a < c) and np.all(c <= high) and
            np.array_equal(b, np.column_stack((c[:, 0], a[:, 1]))) and
            np.array_equal(d, np.column_stack((a[:, 0], c[:, 1])))):
        raise ValueError(f'{name} 色块 UV 越界或绕序错误')
    # Rectangle corner contributions cancel exactly on all internal edges,
    # including T-junctions. The remaining field must equal one complete quad.
    corners = Counter()
    for p, q, r, s in tiles:
        corners.update((tuple(p), tuple(r)))
        corners.subtract((tuple(q), tuple(s)))
    if corners != Counter({tuple(p): (-1)**i for i, p in enumerate(bounds)}):
        raise ValueError(f'{name} UV 有遗漏或重叠')
    # Check spatial colour agreement with the packed image independently of
    # the converter's palette and raster resolution, including cropped photos.
    size = np.array(image.shape[1::-1])
    samples = np.array([image[y:t, x:r].mean(axis=(0, 1))
                        for (x, y), (r, t) in np.rint(tiles[:, [0, 2]] * size).astype(int)])
    paint = np.where(paint <= .0031308, 12.92*paint, 1.055*paint**(1/2.4)-.055)
    weight = np.prod(c - a, axis=1)
    src, dst = (v - np.average(v, axis=0, weights=weight) for v in (samples, paint))
    # After contrast normalization the pattern should be closer to the source
    # than a uniform field is (weighted correlation greater than one half).
    src, dst = (v * np.sqrt(weight[:, None]) for v in (src, dst))
    score = np.sum(src * dst) / (np.linalg.norm(src) * np.linalg.norm(dst))
    if not score > .5:
        raise ValueError(f'{name} 色块与原图不符，相关性 {score:.3f}')
    return tuple(v[~hit] for v in rows), weight.sum(dtype=float), score


def source_objects(root):
    local = root.matrix_world.inverted()
    for obj in root.children_recursive:
        if obj.type not in {'MESH', 'CURVE'} or obj.hide_render:
            continue
        layer, = obj.users_collection
        if layer.name.startswith(('90 ', '91 ', '92 ')):
            continue
        # Only the 01 layer's floor bedding and tiles are supplied by the kit.
        if layer.name.startswith('01 '):
            pose = local @ obj.matrix_world
            if max((pose @ Vector(p)).z for p in obj.bound_box) <= 1e-6:
                continue
        yield obj


def same_uv(a, b):
    # Re-evaluating a bevel changes the last few bits of interpolated wood UVs.
    return a == b or (len(a) == len(b) and all(
        k == j and np.allclose(np.frombuffer(u, np.float32), np.frombuffer(v, np.float32),
                               rtol=0, atol=1e-5) for (k, u), (j, v) in zip(a, b)))


def check(source, submission):
    faces, signs, colors = additions(submission)
    root = open_scene(source).objects['sd1-interior']
    totals, artwork, areas = Counter(), Counter(), Counter()
    blocks = {label: len(rows[0]) for label, rows in signs.items()}
    scores = defaultdict(list)
    images = {}
    for obj, mat, points, attrs in surfaces(source_objects(root)):
        label = mat.name
        if label.startswith('sd1_@'):
            if label not in signs:
                raise ValueError(f'{obj.name} 缺失图面 {label}')
            if label not in images:
                image, = (n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
                w, h = image.size
                pixels = np.empty(w*h*4, np.float32)
                image.pixels.foreach_get(pixels)
                images[label] = pixels.reshape(h, w, 4)[:, :, :3]
            signs[label], area, score = check_art(obj.name, points, attrs, signs[label], images[label])
            scores[label].append(score)
            artwork[label] += 1
            areas[label] += area
            continue
        if label == 'sd1_玻璃':
            label = 'ClearPane'
        elif not totals[label] and colors.get(label) != tuple(mat.diffuse_color):
            raise ValueError(f'{obj.name} 材质丢失或变色 {label}')
        smooth, uv = attrs
        candidates = faces[label, points, smooth]
        for index, candidate in enumerate(candidates):
            if same_uv(uv, candidate):
                candidates.pop(index)
                break
        else:
            raise ValueError(f'{obj.name} 面、UV 或平滑状态不符 {label} {np.frombuffer(points, np.float32)[:3]}')
        totals[label] += 1
    for (label, points, _), remaining in faces.items():
        if remaining:
            raise ValueError(f'分区多出 {label} 面 {np.frombuffer(points, np.float32)[:3]}')
    for label, (points, _, _) in sorted(signs.items()):
        if len(points):
            raise ValueError(f'{label} 多出 {len(points)} 个色块，首个位置 {points[0, 0]}')
        print(f'{label} ×{artwork[label]} UV={areas[label]:.6f} 色块={blocks[label]} '
              f'最低图案相关性={min(scores[label]):.3f}')
    if not totals['ClearPane'] or artwork['sd1_@一中校徽'] != 2:
        raise ValueError('缺失玻璃或双面校徽')
    print(f'SD1 分区逐面一致 {sum(totals.values())} 面、{len(totals)} 种材质，'
          f'含 ClearPane {totals["ClearPane"]} 面，另核对图面 {sum(artwork.values())} 张、'
          f'{sum(blocks.values())} 个色块')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--submission', required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    check(args.source, args.submission)
