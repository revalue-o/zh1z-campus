"""Check continuous SD1 walking routes on the static Blender 4.5 submission.

blender -b sd1-submission.blend --python-exit-code 1 -P check_passage.py

Assumes approval of pending deletions and the submitted poses of doors and
furniture. Each orthogonal leg sweeps a 44 cm square footprint. This tests
clearance along the specified paths, not accessibility of every seat.
"""
from itertools import pairwise
from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rebuild_video_verified import campus_transform

HALF_WIDTH = .22
LOW, HIGH = .02, 1.85

# Branches start on the cross aisle or another checked leg. The path to the
# main desk skirts the tripod bin. The duty-room path follows the cabinets.
ROUTES = {
    '信息部入口': [(2.82, -.60), (2.82, 1.10)],
    '团委入口': [(10.48, -.60), (10.48, 1.10)],
    '两处室内开口': [(2.82, 1.10), (10.48, 1.10)],
    '信息部后排': [(4.215, 1.10), (4.215, 4.42)],
    '信息部主桌前': [(3.23, 1.10), (3.23, 2.56)],
    '值班区后排桌旁': [(6.30, 1.10), (6.30, 4.90), (6.96, 4.90)],
    '值班区两排之间': [(6.30, 3.48), (8.08, 3.48)],
    '长桌旁': [(9.80, 1.10), (9.80, 4.98)],
}


def solid_triangles(scene):
    """Read baked kit triangles, including glass and the retained mother shell."""
    layers = scene.collection.children
    removed = set(layers['04 申请删除'].all_objects)
    local = campus_transform().inverted()
    for key in ('01 编辑', '03 新增'):
        for obj in layers[key].all_objects:
            if obj in removed or obj.get('collision') == 'visual-only' or obj.type != 'MESH':
                continue
            mesh = obj.data
            transform = np.array(local @ obj.matrix_world)
            vertices = np.empty((len(mesh.vertices), 3), np.float32)
            mesh.vertices.foreach_get('co', vertices.ravel())
            vertices = np.einsum('ij,kj->ki', transform[:3, :3], vertices) + transform[:3, 3]
            indices = np.empty((len(mesh.loop_triangles), 3), np.int32)
            mesh.loop_triangles.foreach_get('vertices', indices.ravel())
            triangles = vertices[indices]
            lo, hi = triangles.min(axis=1), triangles.max(axis=1)
            mask = (lo[:, 2] <= HIGH) & (hi[:, 2] >= LOW)
            if mask.any():
                yield obj.name, triangles[mask], lo[mask], hi[mask]


def intersects(triangles, center, extent):
    """Triangle/box separating axes after the three box axes passed broad phase."""
    points = triangles - center
    edges = np.roll(points, -1, axis=1) - points
    normals = np.cross(edges[:, 0], edges[:, 1])[:, None, :]
    cross_axes = np.cross(edges[:, :, None], np.eye(3)).reshape(-1, 9, 3)
    axes = np.concatenate((normals, cross_axes), axis=1)
    projection = np.einsum('ijk,ilk->ijl', points, axes)
    radius = np.einsum('ijk,k->ij', np.abs(axes), extent)
    separated = (projection.min(axis=1) > radius) | (projection.max(axis=1) < -radius)
    return (~separated.any(axis=1)).any()


def obstacles(solids, start, end, half_width=HALF_WIDTH):
    if start[0] != end[0] and start[1] != end[1]:
        raise ValueError('Passage legs must be axis aligned')
    low = np.append(np.minimum(start, end) - half_width, LOW)
    high = np.append(np.maximum(start, end) + half_width, HIGH)
    for name, triangles, lo, hi in solids:
        mask = (lo <= high).all(axis=1) & (hi >= low).all(axis=1)
        if mask.any() and intersects(triangles[mask], (low + high) / 2, (high - low) / 2):
            yield name


def main():
    solids = list(solid_triangles(bpy.context.scene))
    # Positive controls prevent an empty or misregistered submission from passing.
    if not any(name == '尚德楼 ①' for name, *_ in solids):
        raise ValueError('缺少尚德楼①原楼实体')
    for part, point in [('information.leaf', (2.37, .42)), ('youth.fixed-leaf', (9.85, .065)),
                        ('砖砌隔墙', (5.32, 2.45)), ('info.main.desk', (3.23, 3.12)),
                        ('youth-duty-desk-front', (7.70, 2.15)), ('youth-long-table', (11.2, 2.10))]:
        if not any(part in name for name in obstacles(solids, point, point, .10)):
            raise ValueError(f'未在 {point} 检出预期实体 {part}，请检查分区稿及定位')
    failures = []
    for label, path in ROUTES.items():
        for start, end in pairwise(path):
            hits = list(obstacles(solids, start, end))
            if hits:
                failures.append(f'{label} {start} → {end} 与 {", ".join(hits)} 相交')
            else:
                print(f'PASS {label} {start} → {end}')
    if failures:
        raise ValueError('\n'.join(failures))
    print(f'SD1: {len(ROUTES)} paths clear, footprint {2 * HALF_WIDTH:g} m square, z={LOW:g}–{HIGH:g} m')


if __name__ == '__main__':
    main()
