"""Pale laminated school chairs beside the router, DJI 0004 at 00:53–54."""
from math import cos, pi, sin


FRAME = '908b85'
TRIM = '8b939c'


def _board(m, name, width, depth, *, seat):
    # Plan outline is counterclockwise. Two shallow scallops break up the
    # front edge of the seat. Both laminates wrap into a rounded grey lip.
    x, y, r = width / 2, depth / 2, .037 if seat else .026
    rings = []
    for inset, height in ((.004, -.022), (.001, -.020), (0, -.017), (0, -.005),
                          (.001, -.002), (.004, 0), (.009, 0)):
        loop = []
        for side, end, angle in ((1,-1,-pi/2), (1,1,0), (-1,1,pi/2), (-1,-1,pi)):
            for j in range(7):
                a = angle + j*pi/12
                u = side*(x-r) + (r-inset)*cos(a)
                v = end*(y-r) + (r-inset)*sin(a)
                loop.append((u,v,height))
        if seat:
            for j in range(1,24):
                t = j/24
                loop.append(((2*t-1)*(x-r),-y+inset+.014*sin(2*pi*t)**2,height))
        rings.append(loop)
    n = len(rings[0])
    faces = [tuple(reversed(range(n)))]
    for k in range(len(rings)-1):
        for i in range(n):
            a, b = k*n+i, k*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple(range((len(rings)-1)*n,len(rings)*n)))
    panel = m.mesh(name,[p for ring in rings for p in ring],faces,'木长e8e1d7')
    panel.data.materials.append(m.mat(TRIM))
    for face in list(panel.data.polygons)[1:-1]:
        face.material_index = 1
        face.use_smooth = True
    # The chair veneer is much finer than the cabinet grain.
    for uv in panel.data.uv_layers['纹理'].data:
        uv.uv.y *= 3.5
    return panel


def _support(m, x):
    # Rectangular steel loop with a radiused opening under the height marker.
    profile = [(-.078,.041), (-.078,.403), (.078,.403), (.078,.041),
               (.035,.041), (.035,.202), (.033,.210), (.027,.216), (.019,.218),
               (-.019,.218), (-.027,.216), (-.033,.210), (-.035,.202), (-.035,.041)]
    n = len(profile)
    verts = [(x+dx,y,z) for dx in (-.015,.015) for y,z in profile]
    faces = [tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces.extend((i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n))
    m.mesh('镂空升降椅脚',verts,faces,FRAME,.004)
    m.box('横向落地钢管',x,0,.024,.037,.319,.035,FRAME,.010)
    m.boxes('防滑脚套',[(x,s*.180,.022,.044,.044,.044) for s in (-1,1)],'60656a',.008)
    m.box('座板底托',x,0,.414,.039,.275,.024,FRAME,.005)
    side = 1 if x > 0 else -1
    outer = x+side*.015
    for y in (-.0565,.0565):
        m.box('调节滑轨',outer+side*.001,y,.312,.003,.032,.172,'827d77',.001)
        for i in range(6):
            z = .240+i*.028
            m.rod('调高孔衬',(outer+side*.0025,y,z),(outer+side*.0035,y,z),.0072,'595550',sides=12)
            m.rod('调节孔栓' if i==3 else '调节孔内壁',(outer+side*.0035,y,z),
                  (outer+side*(.006 if i==3 else .004),y,z),.0053,'bbb8b1' if i==3 else '33312e',sides=10)
    m.box('黄色高度标贴',outer+side*.0006,0,.324,.0014,.020,.046,'c9c34d',.0006)
    m.box('标贴竖槽',outer+side*.0014,0,.324,.0005,.008,.029,'858238',.0002)
    m.box('椅背弯管托臂',x,.128,.385,.025,.100,.028,FRAME,.005)
    m.box('椅背支柱',x,.1895,.566,.026,.023,.392,FRAME,.005)
    m.box('背板固定座',x,.171,.727,.023,.015,.052,'767774',.002)


def build_pale_chair(m):
    seat = _board(m,'椅座浅木层板',.382,.348,seat=True)
    seat.location.z = .448
    back = _board(m,'靠背浅木层板',.376,.174,seat=False)
    back.location = (0,.143,.742)
    back.rotation_euler.x = pi/2-.046
    for x in (-.139,.139):
        _support(m,x)
        for y in (-.091,.083):
            m.rod('座板暗色沉头钉',(x,y,.448),(x,y,.4487),.0072,'383635',sides=16)
        m.rod('背板沉头钉',(x,.143,.742),(x,.142,.742),.006,'4b4843',sides=12)
    m.box('椅脚间连接梁',0,.038,.378,.248,.022,.026,FRAME,.003)
