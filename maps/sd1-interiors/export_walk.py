"""Export the rebuilt SD1 shell and additions for a local campus walk test."""
from pathlib import Path
import sys
import bpy
from math import pi
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rebuild_video_verified import campus_transform

output = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
scene = bpy.context.scene
building = scene.objects['尚德楼 ①']
added = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('sd1_')]
if not added or not any(o.get('collision') == 'visual-only' for o in added):
    raise ValueError('需要交稿分区或合并后的校园副本，含 SD1 碰撞标记')
bpy.ops.object.select_all(action='DESELECT')
for obj in [building, *added]:
    obj.hide_select = False
    obj.select_set(True)
# Store the room frame in glTF Y-up, column-major coordinates, on this export only.
axis = Matrix.Rotation(-pi / 2, 4, 'X')
frame = axis @ campus_transform() @ axis.inverted()
building['sd1Frame'] = [v for column in frame.col for v in column]
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
                          export_apply=True, export_extras=True, export_yup=True,
                          export_cameras=False, export_lights=False)
