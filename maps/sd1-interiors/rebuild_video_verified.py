"""Build and render the SD1 first-floor reconstruction in Blender 4.5 LTS."""
import argparse
from math import pi
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from architecture import build_architecture, build_preview_shell
from information_room import build_information
from interior_geometry import Model
from youth_room import build_youth

ASSET = 'sd1-youth-league-information'
CENTER = (-45.31621622721579, -137.53245127707848, .32)
YAW = .023295074023740314
PIVOT = (4.064718088460748, 5.218225812260432, 0)
VIEWS = {
    '01-corridor-information': ((1.97,-2.54,1.56),(3.13,.106,1.477),16),
    '02-corridor-youth': ((10.97,-2.48,1.57),(9.15,.03,1.495),16),
    '03-information-entry': ((5.30,1.107,1.52),(2.25,1.98,1.218),16),
    '04-information-equipment': ((3.91,2.48,1.61),(2.12,2.133,1.097),20),
    '05-information-workstations': ((3.87,2.55,1.68),(3.77,5.06,1.246),16),
    '06-information-window': ((3.29,3.42,1.61),(4.14,.27,1.05),17),
    '07-youth-long-table': ((9.75,.72,1.58),(10.93,5.39,1.39),16),
    '08-youth-duty-stations': ((7.94,.49,1.88),(7.96,3.39,.70),15),
    '09-youth-connection': ((9.08,.852,1.57),(5.46,1.78,1.40),16),
    '10-youth-honors': ((8.28,3.33,1.68),(5.64,3.50,1.37),16),
    '11-information-main-desk': ((3.19,1.62,1.56),(3.13,3.24,.71),15),
    '12-information-window-rack': ((5.29,1.09,1.42),(4.34,.391,.748),16),
    '13-youth-under-desk': ((7.94,.72,.425),(8.03,2.25,.244),21),
    '14-youth-ports': ((8.25,1.36,1.19),(8.68,2.11,.917),40),
    '15-information-entry-open': ((2.93,-1.42,1.56),(3.04,2.50,1.33),21),
    '16-information-sign': ((3.465,-.78,1.739),(3.493,-.125,1.75),42),
    '17-youth-sign-east': ((10.66,-.53,2.276),(11.21,-.186,2.408),26),
    '18-youth-sign-west': ((11.78,-.535,2.30),(11.21,-.186,2.407),26),
    '19-info-left-outlet': ((1.996,4.834,.259),(1.837,4.814,.223),26),
    '20-info-computer-rear': ((2.866,3.527,.235),(2.866,3.322,.236),9),
    '21-info-computer-wall': ((2.235,3.420,.312),(1.843,3.650,.214),35),
    '22-info-right-outlet': ((4.804,4.311,.263),(5.198,4.577,.234),32),
    '23-info-main-reverse': ((2.55,4.21,1.52),(2.83,3.27,.73),16),
    '24-info-to-youth': ((3.58,1.12,1.55),(9.69,1.41,1.42),18),
    '25-info-floor-strip': ((3.97,4.137,.39),(4.11,4.92,.075),23),
    '26-youth-close': ((7.96,.82,1.65),(7.98,2.50,.59),21),
    '27-youth-laptop': ((10.36,1.57,1.55),(11.54,2.25,.796),31),
    '28-youth-partition': ((6.86,4.21,1.58),(7.22,7.60,1.38),17),
    '29-information-wall': ((2.76,3.469,1.746),(5.249,3.52,1.666),23),
    '30-information-photos': ((3.563,4.271,1.79),(5.236,4.204,1.77),23),
    '31-information-notices': ((4.017,2.462,1.659),(5.237,2.487,1.594),29),
    '32-information-signatures': ((3.56,3.05,1.67),(3.581,5.399,2.015),30),
    '33-information-window-art': ((3.68,1.15,1.635),(3.49,.13,1.637),34),
    '34-information-under-desk': ((3.07,2.03,.394),(3.00,3.51,.301),24),
    '35-information-left-run': ((4.026,5.022,.211),(3.807,5.362,.034),19),
    '36-youth-entry-open': ((10.49,-1.68,1.53),(10.56,3.339,1.25),20),
    '37-information-aisle': ((4.257,1.632,1.472),(4.094,4.08,.78),19),
    '38-info-chair-and-cables': ((3.476,4.228,.206),(2.586,3.412,.138),19),
    '39-youth-blade-profile': ((11.201,-.853,2.205),(11.217,-.169,2.385),23),
    '40-emergency-light': ((3.125,-1.324,2.042),(3.512,-.152,2.205),22),
    '41-signature-board': ((3.581,3.241,2.060),(3.581,5.398,2.060),31),
    '42-information-two-desks': ((3.634,3.965,1.518),(2.318,4.628,.649),19),
    '43-information-photo-desk': ((3.137,3.446,1.415),(2.350,4.269,.565),19),
    '44-information-router': ((2.746,3.973,.340),(2.034,3.872,.132),29),
    '45-information-adapter': ((2.776,4.383,.255),(2.304,5.010,.152),24),
    '46-information-air': ((2.532,3.850,1.478),(2.249,4.219,.802),26),
    '47-information-tianxuan': ((2.504,4.766,1.345),(2.285,5.111,.775),26),
    '48-information-seats': ((3.448,4.317,1.248),(2.508,3.753,.457),21),
    '49-information-stool': ((3.642,3.953,.595),(3.292,4.526,.236),24),
    '50-information-return': ((2.574,3.984,.350),(2.012,4.156,.136),20),
}


def campus_transform():
    return Matrix.Translation(CENTER) @ Matrix.Rotation(pi+YAW,4,'Z') @ Matrix.Translation(-Vector(PIVOT))


def camera(m, name, position, target, lens):
    data = bpy.data.cameras.new(name)
    data.lens, data.clip_start, data.clip_end = lens, .035, 100
    obj = m.obj(name, data)
    obj.location = position
    obj.rotation_euler = (Vector(target)-Vector(position)).to_track_quat('-Z', 'Y').to_euler()
    return obj


def light(m, name, position, target, size, length, watts, color):
    data = bpy.data.lights.new(name,'AREA')
    data.shape, data.size, data.size_y = 'RECTANGLE', size, length
    data.energy, data.color = watts,color
    obj = m.obj(name,data)
    if name != '荧光灯光源':
        obj.visible_glossy = False
    obj.location=position
    obj.rotation_euler=(Vector(target)-Vector(position)).to_track_quat('-Z','Y').to_euler()


def preview_lighting(m, scene):
    m.layer('91 预览｜日光和实拍灯位')
    for x in (3.51,7.27,11.25):
        for y in (1.36,3.87,6.78,9.16):
            light(m,'荧光灯光源',(x,y,3.384),(x,y,.1),2.46,.27,
                  52 if x < 5 else 30,(.89,.95,1.0))
        light(m,'廊下间接日光',(x,-.54,2.03),(x,3.3,.97),2.21,1.72,36,(.91,.96,1.0))
        light(m,'后窗散射日光',(x,10.68,2.15),(x,6.41,1.08),2.92,1.62,111,(1.0,.96,.88))
    light(m,'庭院漫射',(6.2,-6.1,5.3),(6.2,0,1.17),10,4.0,530,(.94,.975,1))
    world=scene.world=bpy.data.worlds.new('庭院环境')
    world.use_nodes=True
    shader=world.node_tree.nodes.get('Background')
    shader.inputs[0].default_value=(.68,.75,.86,1)
    shader.inputs[1].default_value=.36


def configure_scene(scene, args):
    scene.render.engine='CYCLES'
    scene.cycles.samples=args.samples
    scene.cycles.use_denoising=True
    scene.cycles.adaptive_threshold=.035 if args.width >= 1200 else .07
    scene.cycles.max_bounces=9
    scene.cycles.diffuse_bounces=5
    scene.cycles.glossy_bounces=4
    scene.cycles.transparent_max_bounces=12
    if args.metal:
        prefs=bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type='METAL'
        prefs.refresh_devices()
        devices=[device for device in prefs.devices if device.type=='METAL']
        if not devices:
            raise RuntimeError('Cycles could not find a Metal device')
        for device in prefs.devices:
            device.use=device.type=='METAL'
        scene.cycles.device='GPU'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=.22
    scene.render.resolution_x=args.width
    scene.render.resolution_y=round(args.width*9/16)
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.quality=92


def build(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    scene=bpy.context.scene
    scene.name='尚德楼①｜信息部与团委'
    scene.unit_settings.system='METRIC'
    collection=bpy.data.collections.new('尚德楼①｜团委与信息部')
    scene.collection.children.link(collection)
    root=bpy.data.objects.new('sd1-interior',None)
    collection.objects.link(root)
    root.matrix_world=campus_transform()
    root.empty_display_size=.2
    root['block']=64
    root['floor']=1
    root['state']='0004 information / 0003 youth league'
    m=Model(root,collection)
    build_architecture(m)
    build_information(m)
    build_youth(m)
    build_preview_shell(m)
    preview_lighting(m,scene)
    m.layer('92 预览｜视频对照机位')
    cameras={name:camera(m,name,*view) for name,view in VIEWS.items()}
    scene.camera=cameras['03-information-entry']
    configure_scene(scene,args)
    bpy.context.view_layer.update()
    # Workbench's Material mode shows white rectangles instead of the packed prints.
    scene.display.shading.color_type='TEXTURE'
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.region_3d.view_perspective='CAMERA'
                space.region_3d.view_camera_zoom=5
                space.shading.color_type='TEXTURE'
                space.shading.show_cavity=True
                space.overlay.show_overlays=False
                space.clip_start=.025
    bpy.ops.file.pack_all()
    args.output.mkdir(parents=True,exist_ok=True)
    if not args.render_only:
        bpy.ops.wm.save_as_mainfile(filepath=str(args.output/(ASSET+'.blend')),compress=True)
        bpy.ops.export_scene.gltf(filepath=str(args.output/(ASSET+'.glb')),export_format='GLB',
                                  export_apply=True,export_lights=False,export_cameras=False,
                                  export_extras=True,export_yup=True,export_image_format='AUTO')
    if args.views:
        render_views(scene, cameras, args.output/'previews', args.views, bpy.data.objects['architecture.information.leaf'])


def render_views(scene, cameras, directory, views, door=None):
    directory.mkdir(parents=True, exist_ok=True)
    exposure = scene.view_settings.exposure
    for name in VIEWS if views == ['all'] else views:
        scene.camera = cameras[name]
        scene.render.filepath = str(directory/(name+'.jpg'))
        # Expose dark connector close-ups separately from the ambient walkthrough.
        if name[:2] in {'19', '20', '21', '22', '35', '44', '45'}:
            scene.view_settings.exposure = exposure + 1.25
        close_door = door is not None and name == '01-corridor-information'
        if close_door:
            position, yaw = door.location.copy(), door.rotation_euler.z
            door.location = (position.x + position.y - .102, .102, 0)
            door.rotation_euler.z = 0
        try:
            bpy.ops.render.render(write_still=True)
        finally:
            if close_door:
                door.location, door.rotation_euler.z = position, yaw
            scene.view_settings.exposure = exposure


def cli():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--views',nargs='+',choices=[*VIEWS,'all'])
    parser.add_argument('--width',type=int,default=1360)
    parser.add_argument('--samples',type=int,default=32)
    parser.add_argument('--metal',action='store_true')
    parser.add_argument('--render-only',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.render_only and not args.views:
        parser.error('--render-only requires --views')
    if args.views and 'all' in args.views and len(args.views)>1:
        parser.error('select all or individual views')
    build(args)


if __name__=='__main__':
    cli()
