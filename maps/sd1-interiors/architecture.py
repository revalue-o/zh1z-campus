"""First-floor shell. X increases west along the loggia, Y increases into the building."""
from math import atan2, cos, hypot, pi, sin, sqrt

from interior_geometry import HEIGHT as H

WALL = '墙'
TRIM = 'e7e7df'
TILE = 'cacbc0'
GROUT = 'b4b3a8'
FRAME = '2b2d2c'
FRONT = (
    ('storage', .41, 1.40, 0),
    ('information', 2.31, 3.25, 0),
    ('information-window', 3.906, 5.105, .90),
    ('duty-window', 5.62, 8.945, .90),
    ('youth', 9.49, 11.03, 0),
    ('youth-window', 11.709, 13.155, .90),
)


def grid(m, name, start, end, low, high, y, *, brick, color, gap=.003, depth=.004):
    a, b = brick
    cols, rows = round((end-start)/a), round((high-low)/b)
    cols, rows = max(1, cols), max(1, rows)
    a, b = (end-start)/cols, (high-low)/rows
    m.boxes(name, [(start+(i+.5)*a,y,low+(j+.5)*b,a-gap,depth,b-gap)
                   for j in range(rows) for i in range(cols)], color)


def panel(m, name, a, b, z, h):
    m.box(name,(a+b)/2,0,z+h/2,b-a,.226,h,WALL,0)
    m.box('外墙灰缝',(a+b)/2,-.114,z+h/2,b-a,.003,h,'77736c',0)
    grid(m,'北廊釉面砖',a,b,z,z+h,-.117,brick=(.101,.050),color='d4cfc2',gap=.0038)
    if z == 0:
        high = min(1.2, h)
        m.box('墙裙底板',(a+b)/2,.115,high/2,b-a,.004,high,GROUT,0)
        grid(m,'室内墙裙砖',a,b,0,high,.118,brick=(.192,.103),color=TILE,gap=.002)


def sidewall(m, x, a, b, *, low=0, high=H, tile=True, trunk=True):
    m.box('砖砌隔墙',x,(a+b)/2,(low+high)/2,.122,b-a,high-low,WALL,0)
    if tile and low == 0:
        for flip in (-1,1):
            with m.component(f'墙裙 {x:g}/{a:g}/{flip}', (x,0,0), flip*pi/2):
                m.box('墙裙灰缝',flip*(a+b)/2,-.062,.599,b-a,.003,1.198,GROUT,0)
                lo, hi = sorted((flip*a, flip*b))
                grid(m,'釉面墙裙砖',lo,hi,0,1.20,-.065,brick=(.193,.102),color=TILE,gap=.0018)
    if trunk and high == H:
        m.box('高位沿墙线槽',x,(a+b)/2,3.105,.154,b-a,.043,TRIM,.002)


def glass(m, n, a, b, y, z0, z1):
    m.mesh(n, [(a,y,z0),(b,y,z0),(b,y,z1),(a,y,z1)], [(0,1,2,3)], '玻璃')


def guard(m, a, b, y, low, top):
    # Crimped wire lattice has short flat turns at the crossing, visible in 0001 at 00:08–00:10.
    pitch, half = .204, .077
    paths = []
    height = top-low
    for sign in (1, -1):
        for i in range(-28, 45):
            # Sample the small horizontal return at each junction before clipping to the reveal.
            direction = sign * pitch / (2 * half)
            offset = pitch * i
            points = []
            for j in range(-2, round((b-a)/half)+3):
                x = j*half
                z = offset+direction*x
                points += [(x-.007,z),(x+.007,z)]
            for (x,z),(x1,z1) in zip(points,points[1:]):
                p, q = 0., 1.
                for value, step, hi in ((x,x1-x,b-a),(z,z1-z,height)):
                    if abs(step) < 1e-9:
                        if not 0 <= value <= hi:
                            p, q = 1., 0.
                        continue
                    s, t = sorted((-value/step, (hi-value)/step))
                    p, q = max(p,s), min(q,t)
                if q-p > .001:
                    segment = [(a+x+t*(x1-x),y+.0028*sign,low+z+t*(z1-z)) for t in (p,q)]
                    if paths and (sum((p-q)**2 for p,q in zip(paths[-1][-1],segment[0])) < 1e-12):
                        paths[-1].append(segment[1])
                    else:
                        paths.append(segment)
    m.wire('折线钢丝防护网',paths,.0032,'555955',False)


def window(m, a, b, y, low, top, count, net=False):
    mid, w, z = (a+b)/2, b-a, (top+low)/2
    profile = .041
    m.boxes('黑色窗框',[(a+i*w/count,y,z,profile,.078,top-low) for i in range(count+1)] +
            [(mid,y,k,w+.03,.083,.047) for k in (low,top,top-.57)], FRAME,.002)
    for i in range(count):
        for start, end in ((low,top-.57),(top-.57,top)):
            glass(m,'窗玻璃',a+i*w/count+.0205,a+(i+1)*w/count-.0205,y,start+.0235,end-.0235)
    m.box('窗内下槛',mid,y+.07,low-.018,w+.044,.111,.028,'a3a095',.001)
    if net:
        # The outer reveal runs from the tiled corridor face to the black rail.
        n = round(w/.051)
        m.boxes('窗台收口砖',[(a+(i+.5)*w/n,-.077,h,w/n-.0025,.078,.005)
                          for i in range(n) for h in (low+.0025,top-.0025)],'bcb7a9')
        rows = round((top-low)/.05)
        m.boxes('窗侧收口砖',[(x,-.078,low+(i+.5)*(top-low)/rows,.004,.079,(top-low)/rows-.003)
                         for i in range(rows) for x in (a+.002,b-.002)],'c8c3b8')
        m.boxes('钢丝网压框',[(x,y+.045,z,.014,.012,top-low) for x in (a+.010,b-.010)] +
                [(mid,y+.045,h,w,.012,.014) for h in (low+.012,top-.012)],FRAME,.001)
        guard(m,a+.015,b-.015,y+.045,low+.017,top-.017)
        m.box('上方窗帘轨',mid,y+.181,top+.141,w+.184,.036,.027,'c7c8c3',.002)
        for x in (a+.064,b-.064):
            m.box('轨道架',x,y+.144,top+.141,.041,.095,.018,TRIM)


def leaf(m, w, *, handle, kind):
    b = .042
    low, high = .018, 2.105
    window_bottom, window_top, ww = 1.247, 1.866, .181
    wc = handle*(w/2-.236)
    m.boxes('门扇',[(0,0,(low+window_bottom)/2,w,b,window_bottom-low),
                    (0,0,(window_top+high)/2,w,b,high-window_top),
                    ((-w/2+wc-ww/2)/2,0,(window_bottom+window_top)/2,w/2+wc-ww/2,b,window_top-window_bottom),
                    ((w/2+wc+ww/2)/2,0,(window_bottom+window_top)/2,w/2-wc-ww/2,b,window_top-window_bottom)],
            'dddcd3',.002)
    for z in (window_bottom,window_top):
        m.box('观察窗压条',wc,0,z,ww+.021,.050,.015,'cccbbf')
    for x in (wc-ww/2,wc+ww/2):
        m.box('观察窗侧框',x,0,(window_bottom+window_top)/2,.015,.050,window_top-window_bottom,'cccbbf')
    glass(m,'观察窗玻璃',wc-ww/2+.0075,wc+ww/2-.0075,0,window_bottom+.0075,window_top-.0075)
    x = handle*(w/2-.067)
    m.rod('锁座',(x,-.025,1.044),(x,.025,1.044),.037,'银',sides=24)
    for s in (-1,1):
        m.rod('门锁连接', (x,s*.022,1.044),(x,s*.050,1.044),.014,'银')
        if kind == 'storage':
            m.rod('门把手',(x,s*.05,1.044),(x+.111,s*.057,1.049),.011,'银')
            m.rod('上锁芯',(x,s*.021,1.144),(x,s*.031,1.144),.022,'银')
        else:
            for i, (r1,r2) in enumerate(((.012,.027),(.027,.032),(.032,.028),(.028,.017))):
                m.rod('门把手',(x,s*(.048+i*.011),1.044),(x,s*(.059+i*.011),1.044),r1,'银',r2,24)
            m.rod('锁芯',(x,s*.092,1.044),(x,s*.094,1.044),.014,'6a6b67',sides=20)
            m.box('钥匙孔',x,s*.095,1.044,.003,.002,.017,'242526',.0006)
    if kind == 'information':
        m.box('门闩底座',x,-.026,.950,.120,.011,.033,'8a8982',.002)
        m.rod('门闩插销',(x-.057,-.039,.951),(x+.065,-.039,.951),.008,'银')
        m.box('插销扣',x+.013,-.039,.921,.019,.013,.045,'88847a',.003)
        # The rectangular patch is torn adhesive visible on the closed leaf in 0001.
        for y,scale,color in ((-.0215,1,'c3bfb2'),(-.022,.88,'b4b1a6')):
            edge=[(-.094,-.124),(-.078,-.013),(-.098,.095),(-.076,.146),(-.033,.129),(.076,.132),
                  (.088,.092),(.071,.074),(.09,-.052),(.054,-.115),(.091,-.128),(.066,-.141),(-.047,-.13)]
            m.mesh('旧贴纸残痕',[(-.111+u*scale,y,1.5+v*scale) for u,v in edge],
                   [tuple(reversed(range(len(edge))))],color)
        m.box('门背红色挂牌',x-.047,.027,.773,.146,.012,.226,'89382e',.003)
    for z in (.205,1.785):
        u = -handle*(w/2-.004)
        m.rod('门轴',(u,.022,z),(u,.022,z+.128),.009,'a6a599')
        m.box('合页',u+handle*.022,.023,z+.064,.044,.004,.120,'cecdc3',.001)


def door(m, kind, a, b):
    w, mid = b-a, (a+b)/2
    m.boxes('门框',[(x,.065,1.36,.049,.096,2.72) for x in (a+.025,b-.025)] +
            [(mid,.065,z,w-.069,.096,.053) for z in (2.139,2.697)],'d8d8ce',.003)
    m.boxes('门洞侧砖',[(x,-.051,(i+.5)*2.72/54,.005,.135,2.72/54-.003)
                    for i in range(54) for x in (a+.0025,b-.0025)],'cbc7bb')
    cols = round(w/.05)
    m.boxes('门洞顶砖',[(a+(i+.5)*w/cols,-.051,2.717,w/cols-.003,.135,.006)
                    for i in range(cols)],'cbc7bb')
    spans = [(a+.0495,a+.5955),(a+.6445,b-.0495)] if kind == 'youth' else [(a+.0495,b-.0495)]
    for left, right in spans:
        glass(m,'门上亮窗',left,right,.065,2.1655,2.6705)
    if kind == 'storage':
        with m.component('architecture.storage.leaf',(mid,.069,0),kind='door_leaf'):
            leaf(m,w-.105,handle=-1,kind=kind)
    elif kind == 'information':
        width = w-.105
        with m.component('architecture.information.leaf',(a+.061,.102+width/2,0),pi/2,kind='door_leaf'):
            leaf(m,width,handle=1,kind=kind)
    else:
        fixed = .62
        m.box('双格上亮中梃',a+fixed,.065,2.420,.049,.082,.51,'d8d8ce')
        m.box('固定扇上方挡板',a+fixed,.065,1.061,.027,.096,2.117,'d8d8ce')
        with m.component('architecture.youth.fixed-leaf',(a+.025+fixed/2,.065,0)):
            m.box('团委固定扇',0,0,1.06,fixed-.063,.051,2.08,'d9d8d0',.005)
            m.pic('粉纸',.080,-.0265,1.743,.312,.201)
        width = w-fixed-.071
        with m.component('architecture.youth.leaf',(b-.063,.103+width/2,0),-pi/2,kind='door_leaf'):
            leaf(m,width,handle=-1,kind=kind)


def information_signage(m):
    # 0001 00:00 and 0002 00:51.8 locate these relative to the 10 × 5 cm tiles.
    with m.component('architecture.information.signs',kind='signage'):
        m.box('信息部亚克力门牌',3.493,-.125,1.768,.309,.012,.218,'bcc2c3',.002)
        m.pic('信息部门牌',3.493,-.1315,1.768,.308,.217)
        m.box('黄门铃盒',3.541,-.132,1.455,.090,.026,.09,'d7c698',.004)
        for z in (1.444,1.474):
            m.rod('门铃压环',(3.541,-.144,z),(3.541,-.148,z),.010,'a69472',sides=18)
            m.rod('门铃按钮',(3.541,-.148,z),(3.541,-.151,z),.008,'e4d4a5',sides=18)
        m.box('疏散灯罩',3.617,-.145,.366,.343,.052,.154,'656962',.007)
        m.pic('安全出口',3.617,-.172,.366,.329,.14)
        m.box('应急照明竖线管',3.833,-.130,1.751,.027,.022,2.974,'dbd6ca',.004)
        m.box('疏散灯接线盒',3.796,-.14,.238,.098,.042,.086,'d8d8cd',.005)
        m.box('疏散灯接线槽',3.768,-.131,.288,.021,.023,.027,TRIM,.001)
        for x in (3.767,3.824):
            m.rod('盒盖螺钉',(x,-.16,.238),(x,-.162,.238),.003,'515858')
        m.box('应急灯电源盒',3.592,-.151,2.459,.290,.064,.157,'d8dad5',.006)
        m.box('灯具指示面板',3.648,-.184,2.466,.105,.003,.046,'9b9f9c',.002)
        for i,c in enumerate(('535953','204434','626663','bf383b')):
            x=3.617+i*.022
            m.rod('灯具状态灯',(x,-.185,2.46),(x,-.189,2.46),.005,c)
        m.boxes('灯具标贴',[(3.582,-.184,2.420,.213,.002,.007),
                         (3.525,-.184,2.481,.058,.002,.036)],'994141')
        for s in (-1,1):
            x = 3.592+s*.083
            m.rod('灯头转轴',(x,-.149,2.531),(x,-.156,2.60),.012,'bcbeb6')
            m.rod('应急灯反光碗',(x,-.146,2.608),(x+s*.015,-.201,2.584),.039,'银',.059,32)
            m.rod('灯头银边',(x+s*.015,-.201,2.584),(x+s*.017,-.208,2.581),.059,'dfe0da',sides=32)
            m.rod('应急灯镜片',(x+s*.017,-.208,2.581),(x+s*.018,-.210,2.580),.051,'9eacb0',sides=32)
        m.box('应急灯插座',3.779,-.137,2.444,.081,.036,.088,'d2cfc1',.005)
        m.box('应急灯插头',3.774,-.168,2.427,.028,.029,.034,'d7d5c9',.006,(0,.2,0))
        m.wire('应急灯短接线',[[(3.724,-.162,2.39),(3.720,-.168,2.342),
                (3.739,-.177,2.316),(3.779,-.174,2.361),(3.774,-.175,2.416)]],.0034,'d0cbbf')


def youth_signage(m):
    # The V-shaped blade projects into the loggia. A reader on either side
    # sees upright type with the badge above it (0008 00:08–00:10).
    with m.component('architecture.youth.blade',(11.212,-.12,2.401),kind='signage'):
        half, depth, height = .059,.108,.433
        section = [(-half,0),(0,-depth),(half,0)]
        m.mesh('三棱柱门牌',[(u,v,z) for z in (-height/2,height/2) for u,v in section],
               [(2,1,0),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],'35374f')
        w = hypot(half,depth)
        for s in (-1,1):
            with m.component(f'architecture.youth.blade.face-{s}',(s*half/2,-depth/2,0),s*atan2(depth,half)):
                m.pic('一中校徽',0,-.0007,.172,w-.004,.081)
                m.pic('团委门牌',0,-.0007,-.041,w-.004,.345)
                m.box('门牌竖封边',s*(w/2-.001),-.0002,0,.003,.003,height,'b9b9ba',.0005)
        m.rod('门牌中棱',(0,-depth,-height/2),(0,-depth,height/2),.0018,'c4c4c5')
    with m.component('architecture.youth.wall-signs',kind='signage'):
        m.box('团委墙边蓝牌',11.374,-.123,1.617,.542,.008,.075,'35536a',.001)
        m.pic('蓝色校训牌',11.374,-.128,1.617,.540,.073)
        m.box('门边长条标牌',11.372,-.121,1.249,.430,.004,.034,'743634',.001)
        m.pic('校训',11.372,-.1236,1.249,.428,.033)
        m.box('门侧开关',11.292,-.132,1.535,.073,.026,.081,'797361',.002)
        m.box('开关翘板',11.292,-.146,1.536,.052,.006,.061,'615d4f',.002,(.065,0,0))
        m.box('团委门上雨檐',10.26,-.345,2.811,1.757,.458,.160,'d1cabc',.004)
        m.box('雨檐底面',10.26,-.346,2.729,1.744,.454,.006,'ecece3',.001)


def glass_stripes(m, a, b, y):
    for name, z, color in (('红色腰线',1.302,'923c42'),('蓝色腰线',1.249,'325984')):
        m.box(name,(a+b)/2,y-.003,z,b-a,.003,.013,color,0)


def glass_partition(m, a, b, label):
    # The movable glass leaf is given its own hinge and mesh. A closed leaf remains transparent.
    y, bottom, transom = 5.48, .021, 2.264
    jambs = (a+.080,a+1.014,a+2.449,b-.083)
    with m.component('architecture.partition.'+label,kind='partition'):
        m.boxes('玻璃隔断立梃',[(x,y,H/2,.042,.073,H) for x in jambs],FRAME,.002)
        m.boxes('玻璃隔断横梁',[((a+b)/2,y,z,b-a-.13,.075,.051) for z in (transom,H-.039)],FRAME,.002)
        for j,(x,x1) in enumerate(zip(jambs,jambs[1:])):
            glass(m,'玻璃上亮',x+.023,x1-.023,y,transom+.028,H-.060)
            if j:
                m.box('隔断底边',(x+x1)/2,y,.028,x1-x-.041,.075,.048,FRAME,.002)
                glass(m,'固定玻璃',x+.023,x1-.023,y,.052,transom-.029)
                glass_stripes(m,x+.023,x1-.023,y)
        x0,x1 = jambs[:2]
        width = x1-x0-.064
        with m.component('architecture.partition.'+label+'.door',(x0+.025,y,0),kind='door_leaf'):
            m.boxes('黑框玻璃门',[(x,0,1.132,.032,.044,2.209) for x in (.020,width-.015)] +
                    [(width/2,0,z,width,.042,.044) for z in (bottom+.022,transom-.060)],FRAME,.002)
            glass(m,'门片玻璃',.038,width-.034,0,bottom+.043,transom-.083)
            glass_stripes(m,.038,width-.034,0)
            for s in (-1,1):
                m.rod('玻璃门竖拉手',(width-.111,s*.065,.871),(width-.111,s*.065,1.496),.015,'银')
                for z in (.920,1.444):
                    m.rod('拉手连接',(width-.111,0,z),(width-.111,s*.065,z),.010,'银')
            m.pic('玻璃门',width*.44,-.005,1.59,.285,.394)
        if label == 'long-table':
            for x,z,k in ((a+1.47,1.55,'文稿'),(a+1.78,1.77,'文稿'),(a+2.14,1.41,'粉纸'),(a+2.08,1.83,'文稿')):
                m.pic(k,x,y-.004,z,.229,.269)
        else:
            m.pic('粉纸',a+1.68,y-.004,1.58,.311,.217)


def rear(m, a, b, x, width):
    z0 = .902
    y = 10.423
    l, r = x-width/2, x+width/2
    m.box('后窗下墙',(a+b)/2,y,z0/2,b-a,.196,z0,WALL,0)
    for u,v in ((a,l),(r,b)):
        m.box('后窗侧墙',(u+v)/2,y,(H+z0)/2,v-u,.196,H-z0,WALL,0)
    pts = [(l+width*i/24,2.504+.231*sin(pi*i/24)) for i in range(25)]
    verts = [(x,y+s*.098,z) for s in (-1,1) for x,z in pts] + [(x,y+s*.098,H) for s in (-1,1) for x,z in pts]
    faces = [(i,i+1,51+i,50+i) for i in range(24)] + [(25+i,75+i,76+i,26+i) for i in range(24)]
    faces += [(i,25+i,26+i,i+1) for i in range(24)] + [(50+i,51+i,76+i,75+i) for i in range(24)]
    faces += [(0,50,75,25),(24,49,99,74)]
    m.mesh('弧拱后墙',verts,faces,WALL)
    m.wire('弧形后窗上框',[[(x,y,z) for x,z in pts]],.022,FRAME,False)
    m.boxes('后窗竖框',[(x,y,(z+z0)/2,.041,.067,z-z0) for x,z in pts[::6]],FRAME,.002)
    m.boxes('后窗横框',[(x,y,z,width,.070,.041) for z in (z0,2.05)],FRAME,.002)
    glass_verts = [(l,y,z0),(r,y,z0)]+[(x,y,z) for x,z in reversed(pts)]
    m.mesh('后窗玻璃',glass_verts,[tuple(range(len(glass_verts)))],'玻璃')
    rod_z = 2.830
    m.rod('后窗帘轨',(l-.156,y-.15,rod_z),(r+.155,y-.15,rod_z),.011,'a7a7a0')
    for direction in (-1,1):
        w = .456 if direction < 0 else .514
        verts = [(x+direction*(width/2+.065-i*w/48),y-.13-.031*cos(i*pi/4),z)
                 for z in (.812,2.819) for i in range(49)]
        o = m.mesh('浅绿窗帘',verts,[(i,i+1,i+50,i+49) for i in range(48)],'a2ae85')
        for face in o.data.polygons:
            face.use_smooth=True
    return x


def build_architecture(m):
    m.layer('01 建筑｜地面和隔墙')
    m.box('拼砖勾缝',6.72,5.23,-.006,13.22,10.34,.008,'8e9587',0)
    shades = ('瓷','bdc3ba','c2c8be','b9c0b6','c2c7bd')
    for k,c in enumerate(shades):
        m.boxes('室内四百方砖',[(.31+i*.4,.31+j*(10.34/26),-.0015,.397,10.34/26-.003,.003)
                            for i in range(33) for j in range(26) if (i*43+j*37+i*j*3)%len(shades)==k],c)
    # Side openings provide the three-room sightline along the façade.
    for x, end in ((5.32,1.74),(9.22,1.87)):
        sidewall(m,x,.113,.273,trunk=False)
        sidewall(m,x,.273,end,low=2.625,tile=False)
        sidewall(m,x,end,5.48)
    sidewall(m,1.73,.113,5.49)
    sidewall(m,13.31,.113,10.326)
    sidewall(m,5.32,5.48,6.25)
    sidewall(m,5.32,6.25,7.26,low=2.32,tile=False)
    sidewall(m,5.32,7.26,10.326)
    sidewall(m,9.22,5.48,10.326)
    m.box('机房后墙',2.713,5.48,H/2,5.205,.14,H,WALL,0)
    m.box('机房后墙墙裙灰缝',3.525,5.407,.601,3.590,.005,1.202,GROUT,0)
    grid(m,'机房远端墙裙砖',1.793,5.256,0,1.20,5.403,brick=(.195,.101),color=TILE,gap=.0018)
    m.box('储藏间后墙',.922,2.432,H/2,1.613,.107,H,WALL,0)
    for x in (1.811,5.239):
        m.box('机房插座线槽',x,3.57,.234,.035,3.60,.065,TRIM,.003)
    m.box('机房插座线槽',3.519,5.385,.234,3.42,.035,.065,TRIM,.003)
    for x in (2.06,2.55,3.03,3.90,4.72,4.91):
        with m.component(f'architecture.outlet.{x:g}',(x,5.360,.234)):
            m.box('明装插座',0,0,0,.081,.046,.077,'e5e4dc',.004)
            m.boxes('插座孔',[(u,-.024,z,.004,.002,.011) for u,z in ((-.010,.012),(.01,.012),(-.012,-.012),(.012,-.012),(0,-.025))],'464842')
    m.layer('02 建筑｜北廊门窗')
    last=.111
    for name,a,b,sill in FRONT:
        panel(m,'北廊墙垛',last,a,0,H)
        panel(m,'北廊上墙',a,b,2.72,H-2.72)
        span = (b-a)/2
        with m.component('architecture.front.'+name,((a+b)/2,0,0),kind='window' if sill else 'doorway'):
            if sill:
                panel(m,'北廊窗下墙',-span,span,0,sill)
                window(m,-span,span,0,sill,2.72,6 if name=='duty-window' else 2,True)
            else:
                door(m,name,-span,span)
        last=b
    panel(m,'北廊西侧墙垛',last,13.33,0,H)
    information_signage(m)
    youth_signage(m)
    for i in range(3):
        z = 3.161+i*.038
        m.rod('北廊顶沿墙管',(.115,-.136,z),(13.325,-.136,z),.014,'d7d4c7')
    m.boxes('北廊线管卡扣',[(.415+i*1.47,-.137,3.199,.024,.039,.116)
                           for i in range(9)],'ada99a',.003)
    m.layer('03 建筑｜玻璃隔断和后窗')
    glass_partition(m,5.32,9.22,'duty')
    glass_partition(m,9.22,13.31,'long-table')
    rear(m,.111,5.32,2.713,3.24)
    rear(m,5.32,9.22,7.27,3.065)
    rear(m,9.22,13.33,11.265,3.065)
    m.layer('04 建筑｜梁与荧光灯')
    for y in (2.67,7.92):
        m.box('横梁',6.72,y,3.376,13.22,.226,.258,WALL,.004)
    for x in (3.51,7.27,11.25):
        for y in (1.36,3.87,6.78,9.16):
            for offset in (-.68,.68):
                u=x+offset
                m.box('荧光灯灯架',u,y,3.465,1.198,.138,.065,'e5e7e1',.007)
                for v in (-.030,.030):
                    m.rod('双管日光灯',(u-.550,y+v,3.423),(u+.550,y+v,3.423),.014,'灯',sides=10)
                m.boxes('灯管端座',[(u+k*.563,y,3.429,.038,.103,.044) for k in (-1,1)],'d2d5ce')


def build_preview_shell(m):
    m.layer('90 预览环境｜与母版共用的廊檐楼板')
    m.box('一层顶板',6.719,3.83,3.58,13.478,13.5,.15,'e7e7e0',0)
    m.box('外廊地坪',6.719,-1.40,-.060,13.478,2.804,.116,'b2b7b0',0)
    m.boxes('外廊地砖',[(.31+i*.4,-2.572+j*.399,-.002,.397,.395,.004)
                          for i in range(33) for j in range(7)],'c7cac3')
    for y in (-2.686,-.174):
        m.box('沿墙深绿砖',6.72,y,.001,13.22,.105,.004,'536f61',0)
    m.box('东侧楼梯隔墙',.049,5.15,1.752,.12,10.512,3.504,WALL,0)
    m.box('拱廊栏板',6.72,-2.833,.312,13.4,.159,.624,'ded9cb',.002)
    m.box('栏板压顶',6.72,-2.833,.646,13.4,.264,.062,'d0cbbd',.003)
    span = 4.065
    for i in range(4):
        x=.266+i*span
        m.box('贴砖廊柱',x,-2.833,1.75,.34,.357,3.50,'e1dcd0',.002)
        m.box('柱脚压顶',x,-2.833,.674,.432,.442,.057,'dad5c7',.002)
        for sign in (-1,1):
            with m.component(f'廊柱贴面 {i}/{sign}',(x,-2.833,0),sign*pi/2):
                grid(m,'柱面小砖',-.175,.175,0,3.46,-.174,brick=(.080,.050),color='d7d3c8',gap=.002)
        if i == 3:
            continue
        a,b=x+.169,x+span-.169
        pts=[(a+(b-a)*j/24,2.755+.60*sqrt(max(0,1-(j/12-1)**2))) for j in range(25)]
        verts=[(x,-2.833+s*.093,z) for zmax in (False,True) for s in (-1,1) for x,z in
               ((x,3.506 if zmax else z) for x,z in pts)]
        faces=[(j,j+1,j+51,j+50) for j in range(24)]+[(25+j,75+j,76+j,26+j) for j in range(24)]
        faces += [(j,j+25,j+26,j+1) for j in range(24)]
        m.mesh('浅弧拱肩',verts,faces,'dddbd0')
