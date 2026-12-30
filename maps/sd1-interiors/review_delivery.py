"""Render a saved GLB, SD1 kit or editable BLEND with the same cameras and lighting."""
import argparse
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rebuild_video_verified import (Model, VIEWS, camera, campus_transform, configure_scene,
                                    preview_lighting, render_views)


def review(args):
    source = args.source.resolve()
    if source.suffix == '.glb':
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(source), import_shading='NORMALS')
    elif source.suffix == '.blend':
        bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    else:
        raise ValueError('Expected .blend or .glb')
    scene = bpy.context.scene
    configure_scene(scene, args)
    door = None
    if source.suffix == '.blend' and 'sd1-interior' in scene.objects:
        cameras = {name: scene.objects[name] for name in VIEWS}
        door = scene.objects['architecture.information.leaf']
    else:
        if source.suffix == '.blend':
            # Simulate approval of the requested removals. SD1's kit contains
            # only viewport colours. Cycles ignores viewport alpha without a shader.
            drop = scene.collection.children.get('04 申请删除')
            if drop:
                drop.hide_render = True
            elif not any(o.name.startswith('sd1_') for o in scene.objects):
                raise ValueError('需要 SD1 原分区、交稿分区或已合入的候选文件')
            pane = bpy.data.materials['ClearPane']
            rgba = tuple(pane.diffuse_color)
            pane.use_nodes = True
            bsdf = pane.node_tree.nodes['Principled BSDF']
            bsdf.inputs['Base Color'].default_value = rgba
            bsdf.inputs['Alpha'].default_value = rgba[3]
            bsdf.inputs['Roughness'].default_value = .12
            print('Pending removals:', len(drop.objects) if drop else 0, 'ClearPane:', rgba, flush=True)
        root = bpy.data.objects.new('Review cameras and lighting', None)
        scene.collection.objects.link(root)
        root.matrix_world = campus_transform()
        model = Model(root, scene.collection)
        preview_lighting(model, scene)
        cameras = {name: camera(model, name, *view) for name, view in VIEWS.items()}
    # All changes here are transient. Do not save the imported or submitted model.
    render_views(scene, cameras, args.output, args.views, door)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--views', nargs='+', choices=[*VIEWS, 'all'], default=['all'])
    parser.add_argument('--width', type=int, default=1440)
    parser.add_argument('--samples', type=int, default=32)
    parser.add_argument('--metal', action='store_true')
    review(parser.parse_args(sys.argv[sys.argv.index('--')+1:]))
