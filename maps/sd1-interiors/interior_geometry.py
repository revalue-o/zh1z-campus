"""Geometry helpers. Component coordinates use metres and Blender's Z-up axes."""
from contextlib import contextmanager
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Euler, Vector

HEIGHT = 3.505
FLOOR = 0.0
DESKTOP = .760
TEXTURES = Path(__file__).with_name('textures')


def srgb(value):
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
                 for c in (int(value[i:i + 2], 16) / 255 for i in (0, 2, 4))) + (1,)


class Model:
    def __init__(self, root, collection):
        self.root = root
        self.parent = root
        self.collection = collection
        self.group = collection
        self.materials = {}

    def layer(self, name):
        self.group = bpy.data.collections.new(name)
        self.collection.children.link(self.group)
        return self.group

    def obj(self, name, data=None):
        part = bpy.data.objects.new(name, data)
        self.group.objects.link(part)
        part.parent = self.parent
        return part

    @contextmanager
    def component(self, name, location=(0, 0, 0), yaw=0, *, kind=None):
        component = self.obj(name)
        component.location = location
        component.rotation_euler.z = yaw
        component['component'] = component.name
        if kind:
            component['kind'] = kind
        parent, self.parent = self.parent, component
        try:
            yield component
        finally:
            self.parent = parent

    def mat(self, key):
        if key in self.materials:
            return self.materials[key]
        swatches = {'墙': 'edf0ed', '瓷': 'bec6bd', '玻璃': 'e4edf4', '金': 'dda94a',
                    '银': 'b9c0c6', '灯': 'fafaff', '软木': 'a77948'}
        wood = key.startswith('木')
        image = key.startswith('@')
        color = srgb('ffffff' if image else key[2:] if wood else swatches.get(key, key))
        material = bpy.data.materials.new('sd1_' + key)
        self.materials[key] = material
        material.use_nodes = True
        material.diffuse_color = color
        tree = material.node_tree
        shader = tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = color
        shader.inputs['Roughness'].default_value = .4 if wood else .53
        if image or wood:
            node = tree.nodes.new('ShaderNodeTexImage')
            filename = key[1:] if image else 'wood-grain'
            node.image = bpy.data.images.load(str(TEXTURES / (filename + '.png')), check_existing=True)
            node.image.pack()
            if wood:
                # The same measured wood swatch appears in Blender and the GLB.
                node.image = self.tinted_wood(node.image, key, color)
            tree.links.new(node.outputs['Color'], shader.inputs['Base Color'])
        elif key in ('金', '银'):
            shader.inputs['Metallic'].default_value = .72
            shader.inputs['Roughness'].default_value = .26
        elif key == '玻璃':
            shader.inputs['Alpha'].default_value = .13
            shader.inputs['Roughness'].default_value = .12
            shader.inputs['Metallic'].default_value = .07
            material.diffuse_color = (*color[:3], .13)
            material.surface_render_method = 'DITHERED'
        elif key == '灯':
            shader.inputs['Emission Color'].default_value = (1, .98, .91, 1)
            shader.inputs['Emission Strength'].default_value = 3.5
        elif key == '瓷':
            shader.inputs['Roughness'].default_value = .29
        return material

    @staticmethod
    def tinted_wood(source, key, color):
        from array import array
        rgba = array('f', [0]) * (source.size[0] * source.size[1] * 4)
        source.pixels.foreach_get(rgba)
        # Light maple laminates have much subtler grain than the dark walnut desks.
        contrast = .25 if key in {'木横e8e5d6', '木竖e7e1cb', '木长e8e1d7'} else 1.0
        for index in range(0, len(rgba), 4):
            v = 1 + contrast * (.93 * rgba[index] - .54)
            for k in range(3):
                rgba[index + k] = min(1, color[k] * v)
        image = bpy.data.images.new('sd1_' + key, width=source.size[0], height=source.size[1], alpha=False)
        image.pixels.foreach_set(rgba)
        image.pack()
        return image

    def mesh(self, name, verts, faces, c, bev=0):
        data = bpy.data.meshes.new(name)
        data.from_pydata(verts, [], faces)
        data.materials.append(self.mat(c))
        data.update()
        obj = self.obj(name, data)
        if c.startswith('木'):
            uv = data.uv_layers.new(name='纹理')
            for face in data.polygons:
                axis = max(range(3), key=lambda i: abs(face.normal[i]))
                direction = {'横': 0, '长': 1, '竖': 2}[c[1]]
                u, v = [i for i in range(3) if i != axis]
                if v == direction:
                    u, v = v, u
                for index in face.loop_indices:
                    p = data.vertices[data.loops[index].vertex_index].co
                    uv.data[index].uv = (p[u] / .88 + .5, p[v] / .36 + .5)
        if bev:
            modifier = obj.modifiers.new('圆角', 'BEVEL')
            modifier.width = bev
            modifier.segments = 2
            modifier.limit_method = 'ANGLE'
            modifier.harden_normals = True
        return obj

    @staticmethod
    def pose(obj, x, y, z, r=0):
        obj.location = x, y, z
        obj.rotation_euler = (0, 0, r) if isinstance(r, (float, int)) else r
        return obj

    def boxes(self, name, rows, c, bv=0):
        verts, faces = [], []
        for x, y, z, w, d, h in rows:
            if min(w, d, h) <= 0:
                raise ValueError(f'{name} has a non-positive dimension')
            start = len(verts)
            verts.extend((x + a*w/2, y + b*d/2, z + t*h/2)
                         for t in (-1, 1) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1)))
            faces.extend(tuple(start + i for i in face)
                         for face in ((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)))
        return self.mesh(name, verts, faces, c, bv)

    def box(self, n, x, y, z, w, d, h, c, bv=.002, r=0):
        return self.pose(self.boxes(n, [(0, 0, 0, w, d, h)], c, bv), x, y, z, r)

    def pic(self, c, x, y, z, w, h, r=0, index=None):
        obj = self.mesh(c, [(-w/2,0,-h/2),(w/2,0,-h/2),(w/2,0,h/2),(-w/2,0,h/2)],
                        [(0,1,2,3)], '@' + c)
        uv = obj.data.uv_layers.new(name='图面')
        if index is not None and (c != '照片墙' or not 0 <= index < 79):
            raise ValueError(f'No such photo tile: {c} #{index}')
        for i, (u, v) in enumerate(((0,0),(1,0),(1,1),(0,1))):
            if index is not None:
                u, v = (index % 8 + .012 + .976*u) / 8, (9 - index//8 + .015 + .97*v) / 10
            uv.data[i].uv = u, v
        return self.pose(obj, x, y, z, r)

    def rod(self, n, p, q, t, c, top=None, sides=12):
        a, b = Vector(p), Vector(q)
        delta = b - a
        length = delta.length
        if length < 1e-6:
            raise ValueError(f'{n} endpoints coincide')
        verts = [(radius*cos(i*2*pi/sides), radius*sin(i*2*pi/sides), z)
                 for radius,z in ((t,-length/2),(t if top is None else top,length/2)) for i in range(sides)]
        faces = [tuple(reversed(range(sides))),tuple(range(sides,2*sides))]
        faces += [(i,(i+1)%sides,(i+1)%sides+sides,i+sides) for i in range(sides)]
        obj = self.mesh(n, verts, faces, c)
        for face in list(obj.data.polygons)[2:]:
            face.use_smooth = True
        return self.pose(obj, *((a+b)/2), delta.to_track_quat('Z','Y').to_euler())

    def wire(self, n, paths, t, c, curve=True):
        data = bpy.data.curves.new(n, 'CURVE')
        data.dimensions = '3D'
        data.bevel_depth = t
        data.bevel_resolution = 1
        data.resolution_u = 6
        data.materials.append(self.mat(c))
        for points in paths:
            spline = data.splines.new('BEZIER' if curve else 'POLY')
            if curve:
                spline.bezier_points.add(len(points)-1)
                for point, co in zip(spline.bezier_points, points):
                    point.co = co
                    point.handle_left_type = point.handle_right_type = 'AUTO'
            else:
                spline.points.add(len(points)-1)
                for point, co in zip(spline.points, points):
                    point.co = (*co, 1)
        return self.obj(n, data)

    def desk(self, x, y, w, d, c='木横c19367', steel=False):
        self.box('桌板', x,y,.736,w,d,.048,c,.005)
        for u in (x-w/2+.045, x+w/2-.045):
            if steel:
                self.boxes('方管腿', [(u,v,.359,.039,.039,.718)
                                      for v in (y-d/2+.045,y+d/2-.045)], '26272b', .002)
                self.box('横撑',u,y,.075,.038,d-.052,.028,'26272b')
            else:
                self.box('侧板',u,y,.356,.033,d-.05,.712,c,.003)
        self.box('桌后横档',x,y+d/2-.052,.535,w-.091,.023,.34 if not steel else .045,
                 '26272b' if steel else c)

    def monitor(self, x=0, y=0, rev=-1, live=False, *, width=.50):
        # All screen fronts face local -Y before rotation. The recess and indicator
        # are physical features and also allow a direction check on the exported mesh.
        if live:
            raise ValueError('The reference state uses powered-off monitors')
        self.box('显示器底座',x,y,.012,.238,.174,.024,'22252a',.008)
        self.box('显示器立柱',x,y+.022,.136,.054,.046,.233,'282b2f',.005)
        self.box('显示器后盖',x,y+.019*rev,.297,width-.038,.051,.263,'25282d',.012)
        self.box('显示器边框',x,y+.042*rev,.298,width,.027,.30,'1a1d21',.008)
        self.box('显示器屏面',x,y+.059*rev,.306,width-.028,.008,.264,'21262c',.003)
        self.box('显示器指示灯',x+width/2-.035,y+.057*rev,.158,.008,.004,.003,'597d7b',0)
        self.boxes('显示器背面散热孔', [(x+(i-8)*.014,y-.008*rev,.365,.009,.003,.003)
                                           for i in range(17)], '15191b')

    def keyboard(self, x=0, y=0, s=1):
        self.box('键盘底板',x,y,.011,.407,.137,.022,'22262a',.008)
        rows = [(x-.186+.019*i,y-.048+j*.019,.025,.016,.015,.008)
                for i in range(20) for j in range(6) if not (j == 0 and 6 <= i <= 11)]
        rows.append((x-.024,y-.048,.025,.108,.015,.008))
        self.boxes('键帽',rows,'363a3e',.001)
        self.box('鼠标',x+s*.277,y-.004,.021,.062,.103,.042,'24282b',.018)
        self.rod('鼠标滚轮',(x+s*.277-.004,y+.013,.039),(x+s*.277+.004,y+.013,.039),.006,'4a4d50')

    def chair(self, x, y, angle=0, c='dedcd0', office=False):
        # For this standalone helper the backrest is on +Y and faces -Y.
        def part(n, u, v, z, w, d, h, material, bevel=.008):
            return self.box(n,x+u*cos(angle)-v*sin(angle),y+v*cos(angle)+u*sin(angle),
                            z,w,d,h,material,bevel,angle)
        if office:
            part('座垫',0,0,.458,.438,.422,.077,c,.033)
            part('网布椅背边框',0,.219,.804,.448,.059,.473,'232629',.027)
            part('网布椅背',0,.185,.810,.379,.016,.385,c,.022)
            for side in (-1,1):
                part('扶手',side*.242,.005,.652,.069,.263,.045,'25282b',.016)
                part('扶手支承',side*.234,.068,.546,.036,.045,.176,'2f3438')
            self.rod('升降杆',(x,y,.102),(x,y,.421),.041,'33383c')
            for i in range(5):
                a=angle+pi*2*i/5
                dx,dy=.263*cos(a),.263*sin(a)
                self.rod('星形脚',(x,y,.128),(x+dx,y+dy,.069),.022,'282d30')
                self.rod('脚轮',(x+dx-.017*sin(a),y+dy+.017*cos(a),.029),
                         (x+dx+.017*sin(a),y+dy-.017*cos(a),.029),.029,'25282b')
        else:
            part('椅座',0,0,.43,.382,.348,.036,c,.011)
            part('靠背',0,.163,.754,.364,.033,.206,c,.014)
            for side in (-1,1):
                part('椅背管',side*.143,.175,.619,.025,.025,.338,'a0a5a2')
                part('金属椅脚',side*.141,0,.030,.035,.378,.038,'8e9795')
                part('椅柱',side*.141,0,.222,.030,.037,.391,'929997')
            part('椅间横撑',0,.119,.255,.282,.023,.023,'929997')

    def _moulded_stool(self, x, y, c):
        # One tapered skin, including the four flared feet. Each row gives
        # height, outer half-width, half-opening and whether to bridge the
        # opening up to the next row (foot rail or apron below the seat).
        profile = [
            (0, .174, .106, False), (.005, .174, .106, False),
            (.009, .169, .106, False), (.056, .165, .102, False),
            (.065, .164, .100, False), (.071, .164, .095, False),
            (.075, .163, .088, False), (.076, .163, .080, True),
            (.119, .159, .081, False), (.121, .159, .091, False),
            (.127, .158, .098, False), (.136, .157, .101, False),
            (.147, .156, .102, False), (.344, .140, .087, False),
            (.356, .139, .085, False), (.365, .138, .079, False),
            (.371, .137, .070, False), (.373, .137, .059, True),
            (.392, .135, .059, True), (.402, .132, .059, True),
            (.422, .121, .059, True), (.428, .116, .059, True),
            (.430, .110, .059, True),
        ]
        verts, faces = [], []
        # Seven vertices per side: two at the opening, five on the corner.
        for k, (z, w, gap, bridge) in enumerate(profile):
            radius = .020 if z < .401 else .020 - .008 * (z - .401) / .029
            side = [(-gap, -w), (gap, -w)] + [
                (w-radius+radius*sin(i*pi/8), -w+radius-radius*cos(i*pi/8)) for i in range(5)]
            for j in range(4):
                verts.extend((u, v, z) for u, v in side)
                side = [(-v, u) for u, v in side]
            if k+1 < len(profile):
                for i in range(28):
                    if i % 7 or bridge:
                        a, b = k*28+i, k*28+(i+1)%28
                        faces.append((a, b, b+28, a+28))

        # Join the checkerboard to the rounded perimeter. Leave the centre
        # open and roll its inner edge down with the rest of the shell.
        rim = len(verts)-28
        grid = {}
        for i in range(-8, 9):
            for j in range(-8, 9):
                if i or j:
                    grid[i, j] = len(verts)
                    scale = .0075 / (i*i+j*j)**.5 if max(abs(i), abs(j)) == 1 else .012
                    verts.append((i*scale, j*scale, .430))
        for j in range(4):
            row = [grid[((i,-8), (8,i), (-i,8), (-8,-i))[j]] for i in range(-8,9)]
            border = [rim+(7*j+i)%28 for i in range(-1,7)]
            for start, end, a, b in ((0,3,0,1),(3,13,1,2),(13,16,2,3)):
                faces.append((border[a], border[b], *reversed(row[start:end+1])))
            for a, b in zip(border[3:], border[4:]):
                faces.append((a, b, row[-1]))
        checks = []
        for i in range(-8,8):
            for j in range(-8,8):
                if i in (-1,0) and j in (-1,0):
                    continue
                if (i+j) % 2:
                    checks.append(len(faces))
                faces.append((grid[i,j],grid[i+1,j],grid[i+1,j+1],grid[i,j+1]))
        body = self.mesh('胶凳一体注塑座面及脚踏', verts, faces, c)
        body.location = (x,y,0)
        body.data.materials.append(self.mat(''.join(f'{int(c[i:i+2],16)+9:02x}' for i in (0,2,4))))
        for i in checks:
            body.data.polygons[i].material_index = 1
        for face in body.data.polygons:
            face.use_smooth = True
        shell = body.modifiers.new('注塑壁厚', 'SOLIDIFY')
        shell.thickness = .004
        shell.use_rim = True
        bevel = body.modifiers.new('开窗圆边', 'BEVEL')
        bevel.width = .0013
        bevel.segments = 2
        bevel.limit_method = 'ANGLE'
        bevel.angle_limit = .95
        bevel.harden_normals = True

    def stool(self, x, y, c='297ec5'):
        if c in ('247cbb', '2b79b1', '257bb7', '297ec5'):
            return self._moulded_stool(x, y, c)
        self.box('胶凳座面',x,y,.407,.331,.322,.045,c,.017)
        for i in (-1,1):
            for j in (-1,1):
                self.rod('胶凳斜腿',(x+.153*i,y+.148*j,.023),(x+.119*i,y+.115*j,.397),.028,c,.037,5)
            self.box('胶凳横撑',x+.146*i,y,.104,.035,.274,.038,c,.007)
            self.box('胶凳横撑',x,y+.140*i,.104,.271,.034,.038,c,.007)
        self.boxes('胶凳凹点',[(x+.034*i,y+.034*j,.430,.013,.013,.002)
                                 for i in range(-3,4) for j in range(-3,4)],'124d80',.001)

    def bag(self, x, y, z, w=.335):
        self.box('摄影包',x,y,z+.115,w,.227,.23,'282b2d',.048)
        self.box('摄影包前袋',x,y-.111,z+.098,w-.056,.046,.136,'36393b',.019)
        self.wire('提手',[[(x-.071,y,z+.226),(x-.052,y,z+.275),(x+.052,y,z+.275),(x+.071,y,z+.226)]],.009,'252729')
        self.wire('拉链边',[[(x-w*.41,y-.136,z+.095),(x-w*.37,y-.136,z+.151),
                               (x+w*.37,y-.136,z+.151),(x+w*.41,y-.136,z+.095)]],.0025,'535456')

    def camera(self, x, y, z):
        self.box('相机机身',x,y,z+.047,.142,.080,.094,'1e2023',.012)
        self.box('相机握柄',x+.054,y-.013,z+.048,.039,.086,.088,'292c2e',.013)
        self.box('热靴',x-.01,y+.003,z+.097,.045,.042,.013,'23262a',.004)
        for offset, depth, radius, color in ((0,.046,.036,'303438'),(.046,.04,.040,'232527'),
                                             (.086,.012,.041,'3c4041'),(.098,.002,.031,'354857')):
            self.rod('镜头',(x,y-.037-offset,z+.047),(x,y-.037-offset-depth,z+.047),radius,color,sides=20)
