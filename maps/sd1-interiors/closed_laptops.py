"""The two closed notebooks specified for the left-hand workstations, in metres."""
from math import cos, pi, sin, tau


def _shell(m, name, w, d, radius, bottom, top, colour):
    # Plan radii are much larger than edge radii on both computers.
    outline=[]
    for i,(a,b) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for k in range(9):
            angle=(i+k/8)*pi/2
            outline.append((a*(w/2-radius)+radius*cos(angle),b*(d/2-radius)+radius*sin(angle)))
    n=len(outline)
    verts=[(x,y,z) for z in (bottom,top) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    m.mesh(name,verts,faces,colour,min(.00085,(top-bottom)*.4))


def macbook_air(m):
    for x in (-.128,.128):
        for y in (-.089,.089):
            m.rod('Air防滑脚',(x,y,0),(x,y,.0014),.008,'181a20',sides=16)
    _shell(m,'Air午夜色底壳',.3041,.215,.011,.0014,.0082,'343f51')
    _shell(m,'Air合盖缝',.303,.214,.011,.0082,.0089,'10131a')
    _shell(m,'Air午夜色上盖',.3041,.215,.011,.0089,.0113,'394557')
    m.box('前缘开盖凹位',0,-.10735,.007,.054,.0006,.0021,'141b28',.0002)
    m.boxes('左侧充电与扩展端口',[(-.152,y,.005,.0005,w,.0032) for y,w in ((.085,.014),(.064,.009),(.051,.009))],'141822',.0002)
    m.rod('右侧耳机孔',(.1519,.079,.005),(.1523,.079,.005),.0018,'10131a')
    # Closed lid: the leaf points towards the opening lip.
    fruit=[(0,10),(6,12),(11,12),(15,10),(18,7),(15,4),(13,0),(13,-4),
           (15,-8),(19,-10),(17,-14),(14,-19),(10,-22),(7,-22),(2,-20),
           (-2,-20),(-7,-22),(-11,-21),(-15,-17),(-18,-11),(-20,-4),
           (-20,2),(-18,7),(-14,11),(-10,12),(-6,12)]
    leaf=[(0,13),(1,17),(4,21),(9,23),(9,20),(7,16),(4,14)]
    for points in (fruit,leaf):
        m.mesh('深色镜面果标',[(-x*.00096,-y*.00096,.01142) for x,y in reversed(points)],
               [tuple(range(len(points)))],'101319')


def tianxuan(m):
    for y in (-.099,.099):
        m.box('天选防滑脚',0,y,.001,.304,.014,.002,'191b1e',.0008)
    _shell(m,'天选散热底壳',.354,.251,.007,.002,.018,'282c32')
    _shell(m,'天选合盖缝',.352,.249,.006,.018,.019,'111315')
    _shell(m,'天选钛灰上盖',.353,.237,.006,.019,.024,'85888a')
    m.boxes('后出风格栅',[(.004*i,.1255,.010,.002,.001,.011) for i in range(-42,43)],'121416')
    m.boxes('侧出风格栅',[(s*.177,y*.004,.010,.001,.002,.010)
                          for s in (-1,1) for y in range(6,19)],'121416')
    m.boxes('天选尾部斜纹',[(.009*i,.111,.0241,.0009,.004,.0002) for i in range(-13,14)],'404349')
    for s in (-1,1):
        m.box('外露转轴',s*.144,.121,.020,.042,.009,.007,'383b40',.001)
        for y in (-.108,.106):
            m.rod('天选盖角螺钉',(s*.166,y,.024),(s*.166,y,.0245),.0027,'525659')
            m.box('螺钉一字槽',s*.166,y,.0246,.003,.0006,.0002,'bfc1bf',0,.7)
    # Fine gold TX monogram near the opening edge, as on the supplied grey lid.
    ring=[(.012*cos(i*tau/40),-.090+.012*sin(i*tau/40),.0245) for i in range(41)]
    strokes=[[(-9,-2),(-5,-8),(0,3),(5,-8),(9,-2)], [(-7,0),(-2,0),(-2,8)],
             [(7,0),(2,0),(2,8)]]
    m.wire('天选金色徽标',[ring]+[[(x*.001,-.090+y*.001,.0245) for x,y in stroke]
                                for stroke in strokes],.00053,'ead3a0',False)
    m.rod('天选直流插头',(-.176,.088,.010),(-.194,.088,.010),.005,'202327')
    m.rod('天选弯头护套',(-.192,.088,.010),(-.192,.108,.010),.004,'202327')
