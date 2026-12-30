"""Youth League rooms from DJI 0003, 00:43–00:54 and 01:24–01:54.

Coordinates are local metres. The side passages and the glass at Y=5.48 are
built by the shell. Video provides arrangement and scale cues, not a survey.
"""
from math import atan2, cos, pi, sin, tan
from random import Random

INK = '25272a'
STEEL = 'a5aaa7'
OAK = '木竖c1ae86'
OAK_X = '木横c8b48e'
OAK_Y = '木长cbb891'
DARK = '木竖60362b'
DARK_X = '木横683b2d'
DARK_Y = '木长693b2e'


def _profile(m, name, rings, material, sides=24):
    """One lathed mesh through (height, x radius, y radius) rings."""
    vertices = [(rx*cos(2*pi*i/sides), ry*sin(2*pi*i/sides), z)
                for z, rx, ry in rings for i in range(sides)]
    faces = [tuple(reversed(range(sides)))]
    for j in range(len(rings)-1):
        for i in range(sides):
            a, b = j*sides+i, j*sides+(i+1)%sides
            faces.append((a, b, b+sides, a+sides))
    faces.append(tuple(range((len(rings)-1)*sides, len(rings)*sides)))
    item = m.mesh(name, vertices, faces, material)
    for poly in list(item.data.polygons)[1:-1]:
        poly.use_smooth = True
    return item


def _trophy(m, identifier, position, h, shape, metal, ribbons=None):
    with m.component(identifier, position):
        m.box('奖杯底座', 0,0,.037*h,.28*h,.245*h,.074*h,INK,.003)
        m.box('刻牌', .141*h,0,.038*h,.003,.156*h,.041*h,'98784c',.001)
        if shape == 'column':
            for x in (-.078,.078):
                m.rod('双立柱',(x*h,0,.073*h),(x*h,0,.44*h),.027*h,'银')
            m.box('立柱托台',0,0,.452*h,.27*h,.23*h,.06*h,INK,.002)
        profiles = {
            'long': ((.074,.105),(.14,.137),(.18,.082),(.44,.041),(.50,.066),(.59,.124),(.74,.177),(.93,.15),(.95,.157),(.957,.139),(.82,.127)),
            'bowl': ((.074,.105),(.16,.11),(.23,.067),(.52,.042),(.565,.09),(.62,.15),(.73,.224),(.89,.24),(.92,.223),(.89,.206),(.73,.15)),
            'lid': ((.074,.12),(.145,.122),(.22,.065),(.37,.062),(.45,.084),(.52,.123),(.67,.171),(.785,.172),(.805,.162),(.86,.115),(.91,.041),(.96,.026),(1,.013)),
            'flute': ((.074,.116),(.14,.11),(.205,.048),(.39,.03),(.55,.076),(.72,.127),(.9,.137),(.93,.156),(.96,.143),(.955,.124),(.84,.103)),
            'column': ((.48,.114),(.52,.082),(.59,.053),(.64,.079),(.73,.139),(.81,.168),(.91,.167),(.94,.178),(.955,.138),(.83,.124)),
        }
        _profile(m, '奖杯器身', [(h*z,h*r*.8,h*r) for z,r in profiles[shape]], metal)
        if shape != 'flute':
            high, low = ((.87,.68) if shape == 'column' else (.83,.54))
            m.wire('杯耳', [[(0,s*h*a,h*z) for a,z in
                [(.125,high),(.214,high+.038),(.245,high-.041),(.208,low+.065),(.08,low)]]
                for s in (-1,1)], .015*h, metal)
        if ribbons:
            for k, color in enumerate(ribbons):
                s = 2*k-1
                m.wire('装饰飘带', [[(.009,s*h*.208,h*.83),(.017,s*h*.247,h*.69),
                    (.021,s*h*.226,h*.53),(.035,s*h*.261,h*.39)]],.004,color,False)


def _award(m, kind, y, shelf, w, h, x=5.695, tilt=.10):
    center = shelf + h*.5*cos(tilt) + .006
    frame = '653d30' if kind == '奖状' else '4c342f'
    m.box('奖状框',x,y,center,.026,w,h,frame,.003,(0,-tilt,0))
    m.pic(kind,x+.014,y,center,w-.027,h-.026,(-tilt,0,pi/2))
    m.box('证书背撑',x-.033,y,shelf+.021,.063,w*.30,.035,frame,.001)


def _honors(m):
    # The cabinet starts immediately beyond the side opening and faces the workstations.
    m.layer('团委 · 荣誉柜与墙面')
    with m.component('youth-honors-cabinet'):
        y0, bay, front = 1.855, .851, 5.793
        middle = y0 + 2*bay
        m.box('荣誉柜背板',5.425,middle,1.125,.029,4*bay,2.218,OAK,.002)
        m.box('荣誉柜踢脚',5.598,middle,.041,.334,4*bay,.057,'9e805e',.002)
        shelves = (.081,.627,1.021,1.415,1.808,2.230)
        m.boxes('荣誉柜层板',[(5.599,middle,z,.39,4*bay,.023) for z in shelves],OAK_Y,.002)
        m.boxes('荣誉柜立板',[(5.599,y0+i*bay,1.154,.394,.021,2.140) for i in range(5)],OAK,.002)
        for i in range(4):
            cy = y0+(i+.5)*bay
            for s in (-1,1):
                for z,h in [(.355,.523),(2.018,.390)]:
                    m.box('荣誉柜橱门',front,cy+s*.210,z,.019,.416,h,OAK,.002)
                    hy = cy+s*.061
                    m.box('拉手嵌片',front+.011,hy,z+.016,.004,.032,.078,'807365',.001)
                    m.box('拉手握槽',front+.014,hy,z+.016,.003,.017,.054,'4d4139',.001)
        # Each visible bay has its own mix and open space. Textures are anonymized.
        arrangements = (
            ((('荣誉证书',-.285,.198,.275),('荣誉奖牌',-.013,.258,.221),('荣誉证书',.268,.193,.255)),
             (('奖状',-.26,.25,.245),('奖状',.135,.46,.307)),
             (('奖状',.030,.43,.292),)),
            ((('荣誉证书',-.23,.204,.229),('荣誉奖牌',.146,.296,.246)),
             (('奖状',-.203,.26,.213),('荣誉奖牌',.125,.296,.217)),
             (('荣誉证书',-.18,.226,.309),('荣誉奖牌',.146,.305,.239))),
            ((('荣誉证书',-.226,.190,.28),('荣誉奖牌',.127,.299,.269)),
             (('荣誉奖牌',-.155,.28,.214),('荣誉证书',.182,.204,.226)),
             (('荣誉证书',-.259,.173,.25),('荣誉奖牌',-.024,.23,.258))),
            ((('荣誉奖牌',.148,.33,.257),),
             (('荣誉证书',-.20,.176,.248),('荣誉奖牌',.097,.264,.224)),
             (('奖状',.04,.31,.203),)),
        )
        for i,bays in enumerate(arrangements):
            for j,pieces in enumerate(bays):
                for k,(kind,offset,w,h) in enumerate(pieces):
                    _award(m,kind,y0+(i+.5)*bay+offset,shelves[j+1]+.012,w,h,5.68+.014*(k%2))
    trophies = (
        (2.02,.367,'long','金'),(2.28,.449,'bowl','金'),(2.50,.438,'flute','银'),
        (2.716,.424,'long','金'),(2.940,.318,'bowl','金'),(3.171,.403,'lid','7c6546'),
        (3.369,.264,'flute','银'),(3.533,.341,'column','金'),(3.753,.396,'bowl','金'),
        (4.031,.559,'column','金'),(4.332,.526,'column','金'),(4.575,.309,'bowl','银'),
        (4.735,.273,'flute','金'),(4.893,.292,'long','银'),(5.079,.254,'bowl','金'),
    )
    for i,(y,h,shape,metal) in enumerate(trophies,1):
        ribbon = ('9b4c45','d9cbc2') if i in (1,3,4,9,10) else None
        _trophy(m,f'youth-honors-top-{i:02}',(5.624+(.024 if i%3==0 else 0),y,2.2415),h,shape,metal,ribbon)
    for i,(y,z,h,shape,metal) in enumerate([(2.164,1.4265,.194,'flute','银'),(2.618,1.4265,.231,'flute','银'),
        (3.388,.6385,.192,'flute','银'),(4.255,1.4265,.215,'long','银'),(4.62,1.4265,.230,'long','金'),
        (5.061,1.4265,.243,'lid','金'),(4.71,.6385,.227,'long','银')],1):
        _trophy(m,f'youth-honors-shelf-{i:02}',(5.746,y,z+.0001),h,shape,metal)
    with m.component('youth-whiteboard'):
        m.box('铝边白板',9.129,2.986,1.608,.035,1.225,.679,STEEL,.008)
        m.box('白板面',9.108,2.986,1.608,.012,1.184,.639,'edf0eb',.002)
        for y,z,c in [(2.49,1.84,'c95629'),(2.59,1.795,'9b3d56'),(3.13,1.672,'2d3a4a'),
                      (3.34,1.86,'e9ab46'),(2.69,1.49,'d28b30'),(3.46,1.55,'27323c')]:
            m.rod('白板磁粒',(9.104,y,z),(9.095,y,z),.012,c)
        m.box('板擦',9.093,2.84,1.391,.023,.113,.041,'283647',.006,(.07,0,0))
    with m.component('youth-policy-displays'):
        for i in range(4):
            y = 2.166+i*.727
            m.box('制度牌红木框',9.319,y,1.987,.042,.656,.873,'79342a',.006)
            m.box('制度牌内框',9.342,y,1.987,.008,.607,.822,'ae5546',.002)
            m.pic('制度',9.347,y,1.987,.578,.793,pi/2)
        # The fixture is a red flag with a gold star above a gold wreath.
        x,y,z = 9.347,3.259,2.681
        flag = [(-.137,.180),(-.025,.161),(.095,.175),(.139,.071),(.124,-.046),(.039,-.07),(-.089,-.049)]
        m.mesh('团徽旗面',[(x,y+a,z+b) for a,b in flag],[tuple(reversed(range(len(flag))))],'ab2925')
        m.wire('团徽金边',[[(x+.007,y+a,z+b) for a,b in flag+[flag[0]]]],.012,'金',False)
        star = [(x+.008,y-.045+(.071 if i%2==0 else .030)*sin(pi*i/5),z+.075+(.071 if i%2==0 else .030)*cos(pi*i/5)) for i in range(10)]
        m.mesh('团徽星',star,[tuple(reversed(range(10)))],'金')
        m.wire('团徽麦穗',[[(x+.01,y+.164*cos(t),z-.035+.143*sin(t)) for t in [3.05+i*.146 for i in range(24)]]],.018,'金')
        for i in range(15):
            t=3.1+i*.22
            m.rod('麦粒',(x+.015,y+.163*cos(t),z-.035+.14*sin(t)),
                  (x+.022,y+.181*cos(t+.095),z-.032+.158*sin(t+.095)),.010,'金',sides=8)
        m.box('团徽绶带',x+.013,y,z-.117,.015,.147,.037,'a12b25',.009)
        m.boxes('制度墙低插座',[(9.302,y,.345,.014,.075,.072) for y in (2.52,3.22,3.92,4.62)],'e3e2dc',.002)


def _printer(m, name='激光打印机'):
    m.box(name,0,0,.093,.427,.308,.186,'636f72',.024)
    m.box('浅灰上盖',0,-.019,.173,.365,.278,.081,'bbc1bf',.013)
    m.box('顶部接纸槽',0,.012,.214,.284,.169,.003,'4c5455',.001)
    m.box('背部设备标贴',0,-.166,.091,.128,.003,.047,'b0c8c6',.001)
    m.boxes('设备参数行',[(0,-.168,.104-.010*i,.103-i*.012,.001,.002) for i in range(3)],'697779')
    m.box('回纸导板',0,.123,.218,.291,.085,.018,'414a4c',.006,(.26,0,0))
    m.box('出纸口',0,.154,.113,.315,.023,.035,'333b3e',.004)
    m.box('纸盒面板',0,.158,.056,.323,.014,.070,'7c8789',.005)
    m.box('打印机出纸托盘',0,.222,.087,.294,.135,.012,'697371',.003)
    m.box('出纸挡片',0,.270,.133,.129,.100,.013,'485051',.003,(1.12,0,0))
    m.box('背部检修盖',0,-.159,.076,.325,.012,.115,'798d8d',.004)
    m.boxes('背盖散热百叶',[(i*.030,-.158,.154+j*.011,.022,.004,.003)
                  for i in range(-4,5) if i!=0 for j in range(3)],'4a5355',.001)
    m.box('开关',.214,.040,.128,.009,.026,.016,'303739',.003)
    m.box('通电指示',.17,.084,.213,.007,.008,.004,'6ca588',.001)


def _paper_stack(m, x, y, z, layers, rng, width=.252, depth=.188, step=.008):
    for i in range(layers):
        m.box('叠放纸张',x+rng.uniform(-.024,.024),y+rng.uniform(-.016,.016),z+(i+.5)*step,
              width+rng.uniform(-.013,.011),depth+rng.uniform(-.012,.013),step,
              rng.choice(('c6c8c4','d6d6d0','e2e0d8','a8adb2','dddad1')),.002,rng.uniform(-.15,.15))


# Desk-local coordinates. In the approach shot the apron is on -Y, the users on +Y.
EDGE = -.3445
HOLE_X, HOLE_Y = .968, -.206
SCREEN_Y = -.160


def _duty_top(m):
    # Trace radial spokes from each bore to its half of the worktop. Matching
    # the rays at the centre seam avoids inside faces and inverted triangles.
    verts, faces, ids = [], [], {}
    def vertex(x,y,z):
        p = (round(x, 7),round(y, 7),z)
        if p not in ids:
            ids[p] = len(verts)
            verts.append(p)
        return ids[p]
    for side in (-1,1):
        left, right = sorted((0,side*1.1335))
        border = [(left,EDGE),(right,EDGE),(right,-EDGE),(left,-EDGE)]
        rings=[]
        hx=side*HOLE_X
        for j,((ax,ay),(bx,by)) in enumerate(zip(border,border[1:]+border[:1])):
            start=atan2(ay-HOLE_Y,ax-hx)
            span=(atan2(by-HOLE_Y,bx-hx)-start)%(2*pi)
            steps=max(4,round(span*6))
            for k in range(steps):
                t=start+span*k/steps
                if j%2:
                    x,y=ax,HOLE_Y+(ax-hx)*tan(t)
                else:
                    x,y=hx+(ay-HOLE_Y)/tan(t),ay
                u,v=hx+.032*cos(t),HOLE_Y+.032*sin(t)
                rings.append((vertex(x,y,.730),vertex(x,y,.760),vertex(u,v,.760),vertex(u,v,.730)))
        for a,b in zip(rings,rings[1:]+rings[:1]):
            for j in range(4):
                if j==0 and verts[a[0]][0]==verts[b[0]][0]==0:
                    continue
                k=(j+1)%4
                faces.append((a[j],b[j],b[k],a[k]))
    m.mesh('值班桌台面',verts,faces,OAK_X,.0016)


def _lead(m,name,points,r=.0031,color=INK):
    # Round just the corners of the measured route. Unconstrained automatic
    # Bezier handles bow under the floor and cut through the worktop edge.
    points=[(x,y,r+.00015 if z<=.009 else .760+r+.00012 if z==.764 else z)
            for x,y,z in points]
    for _ in range(3):
        path=[points[0]]
        for a,b in zip(points,points[1:]):
            path.extend(tuple(x+(y-x)*t for x,y in zip(a,b)) for t in (.25,.75))
        points=path+[points[-1]]
    m.wire(name,[points],r,color,False)


def _edge_drop(x,dx):
    return [(x,EDGE+.022,.764),(x,EDGE-.010,.7655),(x,EDGE-.013,.742),
            (x+dx*.26,EDGE-.017,.52),(x+dx,EDGE-.036,.132),
            (x+dx,EDGE-.046,.027),(x+dx+.025,EDGE-.053,.009)]


def _bore_drop(dx,dy):
    x,y=HOLE_X+dx,HOLE_Y+dy
    return [(x,y,.774),(x,y,.755),(x,y,.713),(x,y,.65)]


def _duty_monitor(m,width):
    # Elliptical foot, stepped rear shell, low strip of sockets and D-sub plug
    # visible at 00:52.25. This frame is in the same axes as the desk.
    _profile(m,'显示器底座',[(0,.113,.087),(.004,.119,.092),(.014,.118,.091),
             (.020,.107,.082),(.026,.049,.044)],'22252a',36)
    m.box('显示器立柱',0,-.008,.115,.066,.046,.195,'282b2f',.009)
    m.rod('俯仰转轴',(-.047,-.003,.203),(.047,-.003,.203),.020,'22262b')
    h=width*.565+.009
    m.box('显示器边框',0,.041,.143+h/2,width,.028,h,'191e23',.007)
    m.box('显示器屏面',0,.056,.148+h/2,width-.023,.004,h-.027,'20262b',.002)
    m.box('显示器后盖',0,.007,.160+h/2,width-.021,.047,h-.036,'272c33',.013)
    m.box('背部接口条',0,.012,.166,width-.084,.032,.046,'1c2026',.003)
    m.box('背部白色铭牌',.080,-.005,.165,.056,.003,.017,'a9aba7',.0005)
    m.box('显示器指示灯',-width/2+.025,.055,.151,.006,.002,.003,'6d9484',0)
    m.boxes('背壳上方散热格栅',[(.008*i,-.017,.143+h-.036,.004,.002,.014)
                          for i in range(-int(width*50),int(width*50)+1)],'161920')
    for dx,col in ((-.115,'1e2225'),(.129,'364883')):
        m.box('显示器线插头',dx,-.018,.167,.024,.033,.022,col,.003)
        m.rod('显示器插头护套',(dx,-.034,.167),(dx,-.045,.167),.006,INK,.004)


def _folding_chair(m):
    m.box('椅座',0,0,.441,.405,.391,.041,'282728',.018)
    m.box('靠背',0,.205,.800,.406,.043,.111,'252527',.019,(-.14,0,0))
    for s in (-1,1):
        x=.200*s
        m.wire('折椅弯管',[[(x,-.192,.014),(x,-.163,.098),(x,.13,.581),
              (x,.196,.760),(x,.197,.829),(x*.87,.207,.853),(x*.64,.207,.855)]],.013,INK)
        m.rod('折椅斜撑',(x*.92,.204,.013),(x*.92,-.124,.427),.013,INK)
        m.rod('铰接销',(x*.87,-.013,.276),(x*1.10,-.013,.276),.011,'484944')
        m.rod('折椅底脚横管',(-.20,.196*s,.013),(.20,.196*s,.013),.013,INK)


def _station(m,row,side,x,y,width):
    name=f'youth-duty-{row}-'+('left' if side<0 else 'right')
    with m.component(name,(7.98+x,y,0),kind='workstation'):
        with m.component(name+'.monitor',(0,SCREEN_Y,.760),kind='monitor'):
            _duty_monitor(m,width)
        with m.component(name+'.keyboard',(0,.167,.760),pi,kind='keyboard'):
            m.keyboard()
        with m.component(name+'.chair',(0,.663,0),kind='chair'):
            if row=='front' and side>0:
                _folding_chair(m)
            elif row=='front':
                m.chair(0,0,0,'39383a',True)
            else:
                m.chair(0,0,0,'c59f4f')
                m.boxes('椅脚防滑套',[(u,v,.011,.037,.046,.022) for u in (-.141,.141)
                                      for v in (-.168,.168)],'737b7b',.003)


def _duty_host(m,x):
    m.box('主机镀锌背壳',x,.010,.226,.157,.366,.332,'777e7d',.005)
    m.box('主机前盖',x,.196,.226,.155,.014,.331,'27282a',.004)
    m.box('主机后接口面板',x,-.175,.215,.135,.005,.277,'969c9b',.003)
    m.boxes('主机扩展槽',[(x,-.179,.095+j*.016,.100,.004,.009) for j in range(3)],'474e4d',.001)
    m.boxes('机箱风扇孔',[(x-.035+.008*i,-.179,.304+.008*j,.004,.004,.004)
                      for i in range(-3,4) for j in range(-3,4) if i*i+j*j<=10],'3b4041')
    m.box('主机电源插头',x+.034,-.190,.297,.023,.026,.019,INK,.003)


def _power_strip(m,count):
    # Both power strips lie on the tiles, with their supply leaving the right
    # end and passing around the approach-side corner of the desk.
    m.box('落地插排',.548,-.266,.021,.337,.075,.042,'b8b8ad',.006)
    plugs=[]
    for i in range(count):
        x=.418+i*.059
        m.box('排插插头',x,-.266,.054,.036,.042,.025,INK,.003)
        plugs.append([(x+.015,-.366,.007),(x,-.338,.022),(x,-.322,.068),
                      (x,-.282,.087),(x,-.266,.078),(x,-.266,.065)])
    m.box('排插开关',.693,-.266,.043,.020,.038,.005,'843532',.001)
    m.box('墙脚电源面板',1.162,.068,.19,.022,.084,.084,'e4e3dc',.003)
    m.box('入墙插头',1.134,.068,.19,.034,.040,.035,'bbbcb2',.006)
    _lead(m,'插排出线',[(.715,-.266,.021),(.81,-.281,.011),(.95,-.42,.006),
          (1.109,-.432,.006),(1.139,-.355,.006),(1.136,-.23,.006),
          (1.122,-.042,.032),(1.112,.066,.123),(1.112,.068,.19),(1.119,.068,.19)],.004,'858783')
    return plugs


def _duty_wiring(m,row,stations):
    # 01:28.5 reveals a rear double bay but only the left chassis can be
    # resolved. Hidden rear video/USB ends are routed to this one chassis.
    front=row=='front'
    hosts=(-.125,.125) if front else (-.125,)
    for x in hosts:
        _duty_host(m,x)
    plugs=_power_strip(m,5 if front else 3)
    for i,x in enumerate(hosts):
        _lead(m,'主机电源线',[(x+.034,-.201,.297),(x+.034,-.241,.283),
              (x+.018,-.292,.120),(x+.038,-.365,.020),(.23,-.395-i*.012,.007),
              (.37+i*.036,-.398-i*.012,.008),(.49+i*.062,-.397,.009)]+plugs[2+i],.0035,'414446')
    def socket(host,offset,z):
        u=host+offset
        m.box('主机信号插头',u,-.190,z,.017,.026,.013,'242832',.002)
        return [(u,-.246,z-.022),(u,-.201,z)]

    for i,(x,_) in enumerate(stations):
        host=hosts[i] if front else hosts[0]
        feed=[(x-.115,SCREEN_Y-.044,.927),(x-.115,-.226,.868)]
        video=[(x+.129,SCREEN_Y-.044,.927),(x+.129,-.226,.856)]
        keys=[(x,.101,.771),(x,.070,.764)]
        mouse=[(x-.277,.121,.781),(x-.277,.080,.764)]
        if i==0:
            feed += [(x-.120,-.286,.764)]+_edge_drop(x-.121,.137)
            video += [(x+.125,-.285,.764)]+_edge_drop(x+.128,-.04)
            video += [(-.35,-.461,.007),(-.117,-.431,.007),(host,-.341,.048)]
            keys += [(x+.173,.034,.764),(x+.191,-.082,.764),
                     (x+.180,-.24,.764)]+_edge_drop(x+.182,.099)
            mouse += [(x-.242,-.017,.764),(x-.241,-.228,.764)]+_edge_drop(x-.237,.139)
            for n,path in enumerate((keys,mouse)):
                path.extend([(-.311,-.439+n*.018,.007),(host-.048,-.381,.007),
                             (host-.043,-.285,.108)])
        else:
            feed += [(x+.013,-.262,.804),(.89,-.247,.768)]+_bore_drop(-.012,0)
            feed += [(.982,-.217,.192),(.919,-.186,.020),(.743,-.142,.010),
                     (.777,-.207,.011),(.87,-.354,.009)]
            video += [(.91,-.211,.789)]+_bore_drop(.008,-.010)
            video += [(.891,-.224,.309),(.716,-.215,.121),(.445,-.211,.044),(host+.135,-.230,.103)]
            keys += [(x+.217,.05,.764),(.911,.011,.764),(.975,-.119,.764)]+_bore_drop(.010,.012)
            keys += [(.973,-.163,.232),(.819,-.133,.112),(.407,-.221,.057),(host+.164,-.237,.136)]
            mouse += [(x-.239,-.049,.764),(x-.235,-.228,.764)]+_edge_drop(x-.215,-.092)
            mouse += [(.193,-.433,.007),(host,-.354,.007),(host,-.301,.132)]
        feed += [(.103,-.431,.009),(.371,-.433,.007)] if not i else [(.703,-.426,.009),(.493,-.416,.007)]
        _lead(m,'显示器线',feed+plugs[i],.0034)
        _lead(m,'显示器信号线',video+socket(host,-.026+i*.053,.156),.0033)
        _lead(m,'键盘接线',keys+socket(host,-.044+i*.078,.221),.0021)
        _lead(m,'鼠标接线',mouse+socket(host,-.044+i*.078,.198),.0018)
    if front:
        _lead(m,'打印机电源线',[(.181,-.153,.809),(.183,-.189,.788),(.187,-.241,.764)]
              +_edge_drop(.181,.011)+[(.349,-.446,.007),(.608,-.441,.007),(.676,-.416,.007)]
              +plugs[4],.0034)
        _lead(m,'打印机数据线',[(-.196,-.153,.831),(-.205,-.187,.794),(-.219,-.25,.764)]
              +_edge_drop(-.222,-.025)+[(-.281,-.449,.008),(-.154,-.398,.007),(-.126,-.307,.037)]
              +socket(hosts[0],-.030,.253),.0025)


def _duty_desks(m):
    m.layer('团委 · 双排工位')
    front,back=2.273,4.100
    for row,y,stations in [('front',front,((-.658,.541),(.649,.469))),
                           ('rear',back,((-.516,.463),(.701,.425)))]:
        with m.component('youth-duty-desk-'+row,(7.98,y,0),kind='desk'):
            _duty_top(m)
            for side in (-1,1):
                m.box('值班桌落地侧板',side*1.0835,.004,.365,.039,.653,.730,OAK,.002)
            m.box('值班桌前挡板',0,EDGE+.039,.539,2.128,.027,.382,OAK_X,.002)
            for x in (-.25,0,.25):
                m.box('双格主机舱立板',x,.021,.365,.021,.438,.730,OAK,.002)
            m.boxes('双格主机舱底板',[(x,.021,.044,.229,.438,.032) for x in (-.125,.125)],OAK_X,.002)
        for i,(x,width) in enumerate(stations):
            _station(m,row,2*i-1,x,y,width)
        with m.component('youth-duty-wiring-'+row,(7.98,y,0)):
            _duty_wiring(m,row,stations)
    with m.component('youth-duty-printer',(7.970,front+.033,.760),kind='printer'):
        _printer(m)
        for x,z in ((.191,.049),(-.186,.071)):
            m.box('打印机背部插座',x,-.154,z,.024,.012,.025,'303337',.002)
            m.rod('打印机接头',(x,-.159,z),(x,-.188,z),.009,INK,.006)
    m.layer('团委 · 工位活动物')
    with m.component('youth-duty-contents',kind='overlay'):
        # This is a mostly flat ream wrapper with visible pale-green torn paper.
        m.box('绿色纸包',7.972,front-.271,.7805,.316,.204,.041,'99cc77',.005,.080)
        m.box('绿色纸包印刷面',7.975,front-.266,.802,.270,.16,.004,'448641',.002,.080)
        m.box('纸包露出的纸边',7.85,front-.273,.798,.068,.148,.011,'e0ded0',.004,-.14)
        m.box('纸包浅色印刷区',8.01,front-.30,.805,.132,.042,.002,'d8e5c8',.001,.080)
        m.pic('小心',7.978,front+EDGE+.0252,.528,.321,.166)
        m.box('纸牌上缘胶带',7.978,front+EDGE+.0245,.608,.346,.003,.023,'e1dfd2',.001)
        m.box('黑色压杆订书机',6.999,front-.159,.773,.070,.303,.026,INK,.006)
        m.rod('订书机后轴',(6.976,front-.034,.789),(7.022,front-.034,.789),.018,'656768')
        m.rod('订书机压簧',(6.999,front-.122,.782),(6.999,front-.122,.868),.009,'银')
        m.box('订书机压杆',6.999,front-.118,.866,.048,.226,.031,'242628',.009,(-.735,0,0))
        _paper_stack(m,7.005,back-.068,.760,22,Random(231),width=.214,depth=.215,step=.010)
        _paper_stack(m,6.998,back+.200,.760,3,Random(52),width=.203)
        m.stool(8.01,2.961,'bb6f87')


def _storage_bin(m,x,y,w,d,h,color):
    m.box('周转箱底',x,y,.025,w-.039,d-.041,.027,color,.004)
    for s in (-1,1):
        m.box('周转箱长边',x+s*(w/2-.009),y,h*.5,.018,d,h,color,.006,(0,s*.064,0))
        m.box('周转箱短边',x,y+s*(d/2-.009),h*.5,w-.027,.018,h,color,.007,(-s*.064,0,0))
    m.box('周转箱提手',x-w/2-.013,y,h*.75,.037,.136,.047,INK,.009)


def _open_carton(m,x,y,z,w,d,h):
    m.box('纸箱底板',x,y,z+.010,w,d,.020,'9e7849',.002)
    for s in (-1,1):
        m.box('纸箱长面',x+s*(w/2-.006),y,z+h/2,.012,d,h,'aa8353',.001)
        m.box('纸箱短面',x,y+s*(d/2-.006),z+h/2,w-.024,.012,h,'b79060',.001)
        m.box('纸箱外翻长盖',x,y+s*(d/2+.071),z+h+.010,w-.015,.154,.008,'c29a68',.001,(s*.30,0,0))
        m.box('纸箱外翻短盖',x+s*(w/2+.037),y,z+h+.020,.102,d-.01,.008,'b38c59',.001,(0,-s*.52,0))


def _long_table(m):
    m.layer('团委 · 长桌与陈列')
    with m.component('youth-long-table',kind='desk'):
        x,y,w,d=11.421,2.863,1.303,3.640
        m.box('长桌实木桌面',x,y,.719,w,d,.082,'木长c5a25b',.006)
        for ty in (y-d/2+.084,y-.018,y+d/2-.084):
            for tx in (x-w/2+.066,x+w/2-.066):
                m.box('黑色方管桌脚',tx,ty,.346,.056,.065,.664,'232527',.003)
                m.box('桌脚防滑盖',tx,ty,.008,.058,.067,.016,'1d1f21',.002)
            m.box('钢脚下横档',x,ty,.050,w-.109,.046,.041,'232527',.002)
            m.box('钢脚上横档',x,ty,.6535,w-.109,.046,.049,'232527',.002)
        for tx in (x-w/2+.081,x+w/2-.081):
            m.box('纵向钢梁',tx,y,.655,.048,d-.125,.053,'232527',.002)
    with m.component('youth-long-table-chairs',kind='seating'):
        for x,y,ang,c in [(10.512,2.472,pi/2,'d2cfc7'),(10.512,3.291,pi/2,'d8d5cc'),
                         (10.512,4.175,pi/2,'cba14e'),(12.381,2.03,-pi/2,'333337')]:
            m.chair(x,y,ang,c,c=='333337')
        m.stool(10.530,4.698,'2b79b1')
    with m.component('youth-long-table-storage'):
        for y in (1.567, 3.802):
            m.box('桌下黑箱',11.42,y,.209,.916,.780,.418,'2b2b2b',.030)
            m.box('黑箱上盖',11.42,y,.44,.930,.797,.044,'323131',.013)
            m.box('嵌入式箱把',10.957,y,.294,.028,.176,.062,'171819',.003)
        _storage_bin(m,11.048,2.256,.455,.503,.269,'a4a596')
        _storage_bin(m,11.762,2.481,.397,.532,.401,'47863e')
    m.layer('团委 · 长桌桌面活动物')
    with m.component('youth-long-table-contents',kind='overlay'):
        x,y,z=11.073,1.635,.760
        horn = [(0,.093,.093),(.008,.098,.098),(.016,.095,.095),(.041,.078,.078),
                (.105,.048,.048),(.125,.042,.042),(.145,.043,.043)]
        item=_profile(m,'白色扩音喇叭',horn,'e2e0d7')
        item.location=(x,y,z)
        m.rod('蓝色扩音器机身',(x,y,z+.137),(x,y,z+.264),.054,'27558f',.050,22)
        m.rod('蓝色扩音器顶盖',(x,y,z+.263),(x,y,z+.271),.051,'37669c',.043,22)
        m.wire('蓝色握柄',[[(x+.034,y,z+.227),(x+.124,y,z+.226),(x+.139,y,z+.173),(x+.089,y,z+.155)]],.014,'2e5e9d')
        _lead(m,'扩音器挂绳',[(x+.137,y,z+.193),(x+.175,y-.029,z+.081),(x+.179,y-.080,z+.0042),
                           (x+.155,y-.093,z+.0042),(x+.130,y-.067,z+.0042),
                           (x+.121,y-.010,z+.092),(x+.137,y,z+.193)],.004)
        x,y=10.972,1.177
        for s in (-1,1):
            m.wire('剪刀指圈',[[(x+s*.014+.011*cos(pi*j/8),y+.017*sin(pi*j/8),.765) for j in range(17)]],.0034,INK)
            m.rod('剪刀刃',(x+s*.008,y+.012,.766),(x-s*.014,y+.086,.765),.0028,'银',.0012,sides=7)
        m.rod('剪刀轴',(x,y+.017,.760),(x,y+.017,.770),.004,'929491')
        _open_carton(m,11.294,4.152,.76,.457,.348,.153)
        for x,y,rot in [(11.399,3.527,-.22),(11.642,3.587,-.09),(11.653,2.968,.19),(11.107,3.082,-.39)]:
            m.box('散放纸张',x,y,.763,.18,.251,.005,'e0e2de',.002,rot)
        m.box('蓝色文件袋',11.419,3.452,.784,.289,.332,.017,'4e93b0',.003,-.22)
        m.box('蓝文件袋扣标',11.403,3.390,.795,.071,.046,.003,'c7d9dd',.001,-.22)
        m.box('深蓝文件夹',11.36,3.396,.771,.282,.335,.009,'344c68',.002,-.28)
        m.box('油印彩页',11.198,3.011,.768,.167,.242,.004,'425d61',.001,.31)
        with m.component('youth-long-table-laptop',(11.790,2.03,.760),pi/2):
            m.box('笔记本下壳',0,0,.012,.332,.241,.024,'a1a4a5',.007)
            m.box('笔记本键区',0,.017,.025,.289,.111,.003,'45494a',.001)
            m.boxes('笔记本键帽',[(i*.019,j*.017+.019,.027,.017,.014,.002)
                   for i in range(-7,8) for j in range(-3,3)],'25272b',.0006)
            m.box('触控板',0,-.077,.0245,.100,.060,.001,'858989',.0004)
            m.box('笔记本铰链',0,.106,.026,.287,.028,.030,'737777',.005)
            m.box('展开笔记本屏盖',0,.139,.145,.333,.012,.247,'b3b5b3',.006,(-.26,0,0))
            m.box('展开笔记本屏面',0,.131,.147,.304,.006,.220,'303638',.005,(-.26,0,0))
        # Coiled leads beside the laptop at 00:43 and 01:45. The free ends
        # rest on the table, and the near lead enters the side of the laptop.
        x,y=11.51,2.331
        m.box('桌上黑色接线件',x,y,.780,.128,.086,.040,INK,.007)
        for i in range(3):
            start=(x+.062,y+.026*(i-1),.783)
            route=[start,(x+.128,start[1],.767)]
            for j in range(41):
                t=j*pi/10
                route.append((x+.125*cos(t),y+.098*sin(t),.764+.00034*j+i*.0136))
            if i==0:
                m.box('笔记本侧面接头',11.790,2.207,.773,.018,.028,.013,INK,.002)
                route.extend([(11.695,2.363,.764),(11.791,2.316,.764),(11.790,2.218,.773)])
            else:
                u,v=11.677+i*.027,2.455+i*.045
                m.box('桌面线端护套',u,v,.766,.019,.032,.012,INK,.003)
                m.box('桌面线端金属片',u,v+.020,.766,.012,.010,.005,'银',.001)
                route.extend([(u,y+.017,.77),(u,v-.045,.764),(u,v-.014,.766)])
            _lead(m,'桌面盘放线缆',route,.0032)
        for s in (-1,1):
            # The straps pass under the first turn and fold back over the bundle.
            v=y+s*.097
            m.box('绕线带扣',x,v,.812,.024,.018,.006,'575d61',.002)
            m.boxes('绕线带',[(x,v+j*.008,.7845,.022,.002,.049) for j in (-1,1)],'32383a',.0007)
        m.rod('蓝色桌面印章',(11.672,3.985,.760),(11.672,3.985,.925),.027,'305a8c',.02)
        m.rod('蓝色印章握端',(11.672,3.985,.925),(11.672,3.985,.943),.023,'396a9b',.017)
        with m.component('youth-long-table-front-carton',(11.702,.911,0),-.028):
            m.box('桌端立放纸箱',0,0,.338,.584,.231,.676,'a47d49',.013)
            m.box('箱盖压板',0,0,.688,.581,.233,.024,'bd955c',.004)
            m.box('箱侧标签',.098,-.119,.335,.083,.004,.106,'c2c2b6',.001)
            m.boxes('纸箱印刷边框',[(0,-.119,z,.290,.004,.005) for z in (.231,.475)],'73543b')
            m.box('纸箱压痕',0,-.117,.627,.553,.006,.051,'ba9365',.005)
            m.box('纸箱胶带',-.047,-.119,.400,.079,.006,.381,'be985e',.004)


def _pulls(m, y, x, z, material='ada08e'):
    m.box('柜门拉手',x,y,z,.022,.019,.107,material,.005)
    for dz in (-.033,.033):
        m.box('拉手座',x+.012,y,z+dz,.022,.019,.023,material,.003)


def _lockers(m):
    with m.component('youth-long-steel-lockers',kind='cabinet'):
        x, y0, bay=13.012,.930,.434
        m.box('铁柜背板',13.219,y0+2*bay,.966,.017,4*bay,1.89,'a6a9a7',.004)
        m.boxes('铁柜立板',[(x,y0+i*bay,.967,.418,.018,1.892) for i in range(5)],'a8aba9',.004)
        m.boxes('铁柜水平隔板',[(x,y0+2*bay,z,.422,4*bay,.025) for z in (.040,.938,1.907)],'a4a7a7',.003)
        for i in range(4):
            y=y0+(i+.5)*bay
            for z,h in [(.480,.876),(1.417,.922)]:
                m.box('铁柜门',12.793,y,z,.031,.424,h,'b9beba',.006)
                m.box('铁柜登记牌槽',12.776,y-.098,z+.30,.006,.091,.034,'a6adab',.003)
                _pulls(m,y+.146,12.766,z+.068,'858e8b')
                m.boxes('斜排通风孔',[(12.775,y+.1+j*.025,z-.33-k*.019,.003,.011,.004)
                       for j in range(3) for k in range(j+1)],'737c7b',.0006)
        # Gold relief stored on top of the lockers, distinct from the wall-mounted league badge.
        x,y,z=12.977,1.876,2.101
        m.wire('柜顶金色弯刃',[[(x,y+.177*cos(t),z+.171*sin(t))
                  for t in [1.33+i*.100 for i in range(34)]]],.027,'金')
        m.box('柜顶锤身',x,y-.046,z-.025,.036,.063,.230,'金',.004,(.77,0,0))
        m.box('柜顶锤头',x,y-.087,z+.073,.037,.149,.053,'金',.003,(.77,0,0))
        m.box('顶饰托块',x,y,z-.179,.117,.186,.027,'9e7943',.004)


def _archive_case(m, identifier, x, y0, bays, depth=.50):
    bay, tall=.434,2.150
    with m.component(identifier,kind='cabinet'):
        front=x-depth/2
        cy=y0+bays*bay/2
        m.box('档案柜背板',x+depth/2-.014,cy,1.070,.024,bays*bay,tall-.029,DARK,.003)
        m.boxes('档案柜侧板',[(x,y0+i*bay,1.067,depth,.025,tall-.035)
                   for i in range(bays+1)],DARK,.004)
        for z in (.062,.512,.904,1.252,1.600,1.961,2.114):
            m.box('档案柜层板',x,cy,z,depth,bays*bay,.024,DARK_Y,.003)
        m.box('档案柜冠板',x-.018,cy,2.145,depth+.049,bays*bay+.037,.054,DARK_Y,.007)
        for i in range(bays):
            y=y0+(i+.5)*bay
            m.box('档案柜下木门',front-.008,y,.271,.028,bay-.012,.405,DARK,.004)
            for s in (-1,1):
                m.box('档案柜上门立档',front-.010,y+s*(bay/2-.028),1.311,.038,.050,1.603,DARK,.004)
            for z in (.525,2.035):
                m.box('档案柜上门横档',front-.009,y,z,.044,bay-.012,.079,DARK_Y,.004)
            m.box('档案柜透明门芯',front-.032,y,1.268,.006,bay-.094,1.430,'玻璃',0)
            arch=[(front-.034,y+.5*(bay-.099)*cos(pi*q/16),1.895+.099*sin(pi*q/16)) for q in range(17)]
            m.wire('玻璃门拱饰',[arch],.017,DARK_Y)
            _pulls(m,y+.132,front-.042,.309,'77634d')
            _pulls(m,y+.131,front-.042,1.183,'5e4a3c')
            for j,shelf in enumerate((.523,.916,1.264,1.611)):
                for k in range(2 if i%4<2 else 3):
                    w=.143 if i%4<2 else .093
                    color=('947544','bea780','9b8c71')[(i+j+k)%3] if i%4<2 else ('315180','2d5a87','2c4b75')[(i+j+k)%3]
                    m.box('档案与文件盒',x-.014,y+(k-(.5 if i%4<2 else 1))*(w+.014),shelf+.120-(j%2)*.022,
                          .301,w,.238-(j%2)*.044,color,.005)


def _cabinet_wall(m):
    m.layer('团委 · 橱柜与入口器材')
    _lockers(m)
    _archive_case(m,'youth-long-archive-case',12.985,2.694,4)
    with m.component('youth-long-archive-top',kind='overlay'):
        for i in range(4):
            m.box('档案柜顶牛皮纸袋',12.963,4.282-i*.034,2.184+i*.024,.312,.295,.024,'b49456',.006,i*.096)
        m.box('档案柜顶扁箱',13.010,3.70,2.223,.292,.483,.102,'ac8d62',.007,-.04)
    with m.component('youth-long-entry-shelf',kind='cabinet'):
        x,y=12.514,.382
        for dx in (-.524,.524):
            for dy in (-.207,.207):
                m.box('入口架立柱',x+dx,y+dy,.938,.037,.039,1.850,'292d2f',.003)
        for z in (.113,.491,.906,1.369,1.808):
            m.box('入口架层板',x,y,z,1.05,.404,.029,'313435',.004)
        for dx,z,w,h in [(-.272,.125,.315,.212),(.196,.507,.34,.179),(-.17,.924,.247,.182),
                         (.195,1.383,.376,.220),(-.25,1.823,.279,.237),(.215,1.824,.226,.261)]:
            m.box('架上纸箱',x+dx,y,z+h/2,w,.279,h,'a08260',.006)
        for i,c in enumerate(('d8dbcc','a5b9c4','dedcce')):
            m.box('架上白色堆放物',x+.23+i*.063,y,.927+i*.019,.191,.214,.075,c,.006,(.06*i,0,0))
    with m.component('youth-long-entry-folding-stands',kind='overlay'):
        for i in range(2):
            x,y=12.343+.274*i,.845+.064*i
            for side in (-1,1):
                m.rod('折叠支架交叉腿',(x+side*.10,y-.07,.012),(x-side*.087,y+.055,.651),.011,INK)
                m.rod('折叠支架立杆',(x+side*.10,y+.061,.039),(x+side*.038,y,.852),.012,INK)
            m.box('折叠支架上板',x,y,.979,.258,.024,.213,INK,.009,(-.13,0,0))


def _cleaning_corner(m):
    m.layer('团委 · 窗边设备')
    with m.component('youth-window-waste-bin',kind='equipment'):
        x,y=8.802,.438
        m.box('黑色脚踏桶',x,y,.226,.330,.359,.429,'383b37',.025)
        m.box('黄色桶盖',x,y,.453,.358,.382,.054,'d1b12d',.016)
        m.box('脚踏',x,y+.173,.061,.141,.085,.031,'aa8d29',.009)
        m.box('撕损桶身标识',x,y+.180,.252,.113,.004,.152,'93988f',.001)
    with m.component('youth-window-cleaning-tools',kind='overlay'):
        # Thin profiles stay next to the Y=0 window and leave the connecting opening clear.
        m.rod('扫帚杆',(5.621,.450,.091),(5.511,.238,1.653),.011,'b65a53')
        m.box('红色扫帚头',5.626,.460,.071,.263,.085,.108,'a73438',.013,-.13)
        m.rod('扫帚头卷边',(5.501,.470,.027),(5.746,.442,.028),.009,'8f292d')
        m.rod('棉拖杆',(5.890,.399,.065),(5.759,.202,1.635),.012,'a4a9a7')
        m.rod('灰尘推杆',(6.099,.375,.049),(5.935,.204,1.502),.012,'8e9b91')
        rng=Random(186)
        m.wire('灰色棉拖线头', [[(5.890,.398,.060),(5.89+rng.uniform(-.138,.138),.398+rng.uniform(-.087,.073),.021),
                                (5.89+rng.uniform(-.158,.158),.398+rng.uniform(-.116,.130),.014)]
                              for _ in range(28)],.0034,'9c9d8e')
        m.box('灰尘推底面',6.094,.368,.023,.240,.106,.035,'787c72',.013,.14)
        m.rod('靠窗旗杆',(5.98,.32,.025),(5.716,.182,1.716),.009,'896553')
        m.mesh('红色垂布',[(5.739,.207,1.569),(5.856,.212,1.24),(5.997,.327,.45),
                  (5.90,.362,.403),(5.812,.319,1.03)],[(0,1,2,3,4)],'aa312e')
        m.box('废纸桶旁红色盒',8.502,.363,.089,.223,.245,.148,'963730',.008,.02)
        m.box('红盒提边',8.492,.372,.174,.212,.232,.028,'b34c3b',.004,.02)
    with m.component('youth-window-drain',(.038,0,0)):
        m.rod('窗侧管道',(9.045,.182,.0),(9.045,.182,3.505),.039,'e0ded2',sides=18)
        for z in (.381,1.642,2.752):
            m.rod('管箍',(9.045,.182,z),(9.045,.182,z+.022),.043,'cecec1')
        m.rod('管道检修盖',(9.025,.204,1.185),(8.964,.263,1.185),.052,'d8d9cc',sides=24)
        m.rod('检修盖环',(8.964,.263,1.185),(8.950,.273,1.185),.049,'e5e2d7',sides=24)


def _rear(m):
    m.layer('团委 · 玻璃后方家具')
    with m.component('youth-behind-glass-left-counter',kind='desk'):
        # Side-on desk visible immediately through the first partition; cupboard on right.
        m.desk(6.705,8.144,.728,1.751,DARK_Y)
        m.box('深木桌侧开放舱',6.404,8.236,.367,.064,.989,.684,DARK,.005)
        m.chair(7.41,8.472,-pi/2,'66676a',True)
        m.stool(7.363,6.557,'257bb7')
    with m.component('youth-behind-glass-left-contents',kind='overlay'):
        with m.component('youth-behind-glass-copy-machine',(6.706,7.748,.760),-pi/2):
            _printer(m,'后间浅色设备')
        _paper_stack(m,6.654,7.71,.9735,8,Random(12),width=.28,depth=.22,step=.005)
        _paper_stack(m,6.784,8.371,.760,5,Random(313))
    _archive_case(m,'youth-behind-glass-left-dark-case',8.911,7.47,3,.455)
    with m.component('youth-behind-glass-left-pale-case',kind='cabinet'):
        m.box('浅色高柜',8.903,6.951,.995,.488,.783,1.990,'b5b6a6',.008)
        for y in (6.758,7.144):
            m.box('浅色柜门',8.650,y,1.006,.020,.379,1.940,'c5c6b8',.004)
            _pulls(m,y+(.121 if y<6.9 else -.121),8.619,1.078)
    with m.component('youth-behind-glass-right-counter',kind='cabinet'):
        # Run of pale low cabinet fronts under the curtained window in 00:44–00:46.
        centers=(10.087,10.513,10.939,11.365,11.791,12.217)
        m.box('后窗台下柜体',11.152,9.956,.383,2.571,.566,.737,OAK,.005)
        m.box('后窗柜工作面',11.152,9.942,.768,2.594,.617,.041,OAK_X,.005)
        for i,x in enumerate(centers):
            m.box('后窗柜门',x,9.658,.396,.414,.026,.696,OAK,.003)
            m.box('后窗柜门拉手',x+(.131 if i%2==0 else -.131),9.638,.559,.021,.025,.080,'716552',.004)
        m.box('后玻璃右侧工作台',12.853,8.673,.747,.596,2.421,.041,'木长b0a28b',.004)
        for y in (7.529,8.689,9.810):
            m.box('后玻璃右侧桌横隔',12.853,y,.379,.573,.039,.727,'68665b',.002)
        m.box('后玻璃右侧桌后板',13.106,8.681,.391,.032,2.356,.728,'777461',.003)
        m.stool(11.426,9.321,'b66783')
    with m.component('youth-behind-glass-right-contents',kind='overlay'):
        with m.component('youth-behind-glass-right-monitor',(12.866,9.313,.768),-pi/2):
            m.monitor(width=.37)
        _paper_stack(m,12.799,8.993,.768,5,Random(61))
        _paper_stack(m,11.509,9.967,.788,3,Random(17))
        m.box('后窗边浅塑料箱',12.027,9.928,.867,.238,.245,.156,'aebaa8',.012)


def build_youth(model):
    """Build the two connected front rooms and the furnishings visible through glass."""
    _honors(model)
    _duty_desks(model)
    _long_table(model)
    _cabinet_wall(model)
    _cleaning_corner(model)
    _rear(model)
