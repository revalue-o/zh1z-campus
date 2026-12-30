"""Information room contents from the unoccupied sequence in DJI … 0004.

Coordinates use the room's established local metre grid. Fronts of components
and desk accessories are -Y before their component yaw is applied.
"""

from math import cos, pi, sin, tau
from random import Random

from closed_laptops import macbook_air, tianxuan
from pale_chair import build_pale_chair


STEEL = '35393c'
BLACK = '212429'
INK = '181b20'
GREY = 'b5b8ac'
CREAM = 'dfd9bf'
WHITE = 'efeee7'
SILVER = 'aeb1b5'
FLOOR = 0
DESK = .760


def _shelf(m, w, d, levels):
    top = levels[-1] + .028
    m.boxes('角钢立柱', [(x, y, top / 2, .032, .032, top)
                        for x in (-w/2+.016, w/2-.016)
                        for y in (-d/2+.016, d/2-.016)], STEEL, .002)
    for z in levels:
        m.box('钢层板', 0, 0, z-.017, w-.019, d-.017, .034, BLACK, .002)
        m.box('折边', 0, -d/2+.008, z-.019, w-.063, .024, .039, '42494b', .002)
        m.box('折边高光', 0, -d/2-.005, z-.014, w-.074, .002, .005, '9ca7aa', .001)
        m.boxes('侧向承梁', [(x, 0, z-.027, .024, d-.06, .038)
                             for x in (-w/2+.019, w/2-.019)], STEEL, .002)


def _carton(m, x, y, z, w, d, h, c='a78455', open_top=False):
    if not open_top:
        m.box('瓦楞箱', x,y,z+h/2,w,d,h,c,.008)
        m.box('封箱胶带', x+.025,y,z+h+.001,.048,d-.006,.002,'ba9a67',.001)
        return
    m.box('纸箱底', x,y,z+.005,w,d,.010,c,.002)
    m.boxes('开口瓦楞纸箱', [(x,y+s*(d-.009)/2,z+h/2,w,.009,h) for s in (-1,1)]
            + [(x+s*(w-.009)/2,y,z+h/2,.009,d-.017,h) for s in (-1,1)], c, .003)
    m.box('前折页', x+.002,y-d/2-.031,z+h-.034,w-.008,.104,.008,'b19365',.004,(-.81,0,0))
    m.box('后折页', x,y+d/2-.034,z+h+.042,w-.014,.111,.008,c,.003,(-.85,0,0))
    m.box('侧折页', x-w/2-.029,y+.006,z+h-.022,.075,d-.015,.008,c,.003,(0,-.62,0))


def _tower(m, w, d, h, style):
    m.box('主机外壳', 0,0,h/2,w,d,h,'25282c',.005)
    m.box('主机前面板', 0,-d/2-.004,h/2,w-.008,.013,h-.013,
          '30363b' if style in (0,2) else '252728',.004)
    if style in (0,2,4):
        m.box('光驱槽', 0,-d/2-.012,h-.066,w-.040,.003,.027,
              '472928' if style==4 else '1d2226',.002)
        m.box('光驱按钮', w*.27,-d/2-.014,h-.069,.013,.002,.003,SILVER,0)
    if style in (1,3,4):
        m.boxes('通风网格', [(0,-d/2-.012,.072+j*.012,w-.024,.002,.004)
                             for j in range(24)], '1a1e21', .0004)
    elif style in (0,2):
        m.boxes('前置接口', [(w*.28,-d/2-.013,.10+j*.021,.009,.002,.008)
                             for j in range(5)], '727a7b', .0006)
        m.box('蓝色硬件贴', w*.27,-d/2-.013,.027,.015,.002,.015,'427aa0',.001)
    if style == 2:
        m.box('机身纸签', -.033,-d/2-.013,h-.114,.037,.002,.021,WHITE,.001)
        m.boxes('纸签字迹', [(-.046+i*.011,-d/2-.015,h-.114,.005,.001,.012)
                            for i in range(3)], '444347', .0003)


def _screen(m, w, h, *, trim=False, connected=True):
    z = h/2+.082
    m.box('显示器底座', 0,.010,.007,.242,.158,.014,BLACK,.008)
    m.box('显示器支座', 0,.033,.081,.045,.039,.145,STEEL,.005)
    with m.component('显示器俯仰轴', (0,0,z)) as panel:
        panel.rotation_euler.x = -.070
        m.box('显示器外壳',0,0,0,w,.035,h,BLACK,.008)
        m.box('关机显示面',0,-.019,.006,w-.024,.004,h-.032,'171c21',.003)
        m.box('屏幕背罩',0,.024,-.036,w*.83,.020,h*.58,'25292b',.007)
        m.boxes('背罩上方散热栅',[(w*(i/27-.5)*.74,.019,h*.325,.008,.003,.014)
                                  for i in range(28)],INK,.001)
        m.box('背面接口凹位',-.019,.035,-h*.356,.108,.004,.021,'191e22',.002)
        if trim and connected:
            m.box('显示器背部线插头',-.068,.043,-h*.356,.012,.016,.012,BLACK,.002)
            m.boxes('背罩外设插头',[(x,.042,-h*.356,.012,.016,.012) for x in (-.031,.031)],BLACK,.002)
        if connected:
            m.box('显示器背部线插头',-.054,.043,-h*.356,.012,.016,.012,BLACK,.002)
        m.box('屏幕电源指示灯',w*.423,-.019,-h*.464,.005,.002,.003,'979eaa',.001)
        if trim:
            m.box('银色下沿',0,-.019,-h/2+.010,w-.005,.004,.017,'a1a6aa',.002)
            m.boxes('银色侧框',[(u*(w/2-.003),-.018,.007,.004,.004,h-.029)
                                  for u in (-1,1)],'a1a6aa',.001)
    return (-.054,.049*cos(.070)-h*.356*sin(.070),z-.049*sin(.070)-h*.356*cos(.070))


def _keyboard(m, x, y, z=0, w=.425):
    m.box('有线键盘机壳',x,y,z+.008,w,.127,.016,BLACK,.005)
    pitch=w/22
    keys=[]
    for j in range(6):
        for i in range(22):
            if (j==0 and 4<=i<=9) or (j<2 and i in (14,15,16)) or i in (13,17):
                continue
            keys.append((x+(i-10.5)*pitch,y+(j-2.5)*.018,z+.018,pitch*.86,.015,.005))
    keys.append((x-4*pitch,y-.045,z+.018,pitch*5.8,.015,.005))
    m.boxes('键帽与数字区',keys,'383b3f',.001)
    return (x-w*.25,y+.064,z+.009)


def _mouse(m, x, y, z=0, r=0):
    with m.component('鼠标轴',(x,y,z),r):
        m.box('有线鼠标',0,0,.015,.055,.097,.030,'2b3034',.014)
        m.box('鼠标滚轮',0,.023,.030,.009,.012,.005,'494d51',.002)
        m.box('左右键分缝',0,.036,.028,.001,.020,.002,INK,.0004)
    return (x-.046*sin(r),y+.046*cos(r),z+.013)


def _camera_with_controls(m):
    m.camera(0,0,0)
    m.box('相机背部液晶屏',-.019,.041,.047,.077,.003,.051,'242f35',.003)
    m.rod('机背拨轮',(.045,.040,.049),(.045,.044,.049),.009,'414447',sides=12)
    m.boxes('机背功能键',[(.046,.042,z,.009,.003,.006) for z in (.030,.067)],'464b4f',.002)


def _lead(m,name,paths,radius,color):
    # Keep Bezier handles inside each span. Blender's unbounded AUTO tangents
    # dip below floor level and bow sideways inside the narrow bores.
    wire=m.wire(name,paths,radius,color)
    for spline in wire.data.splines:
        points=spline.bezier_points
        for i,p in enumerate(points):
            a,b=p.handle_left.copy(),p.handle_right.copy()
            p.handle_left_type=p.handle_right_type='FREE'
            for handle,other in ((a,points[max(0,i-1)]),(b,points[min(i+1,len(points)-1)])):
                for axis in range(3):
                    lo,hi=sorted((p.co[axis],other.co[axis]))
                    handle[axis]=max(lo,min(hi,handle[axis]))
            p.handle_left,p.handle_right=a,b
    return wire


def _grommet(m,x,y):
    # A four-sided wood cutout is covered by a flush fitting with a round bore.
    z0,z1=DESK-.044,DESK+.002
    vertices=[(x+.015*cos(i*tau/24),y+.015*sin(i*tau/24),z)
              for z in (z0,z1) for i in range(24)]
    vertices.extend((x+.031*cos(i*tau/24)/max(abs(cos(i*tau/24)),abs(sin(i*tau/24))),
                     y+.031*sin(i*tau/24)/max(abs(cos(i*tau/24)),abs(sin(i*tau/24))),z1)
                    for i in range(24))
    faces=[(i,(i+1)%24,(i+1)%24+24,i+24) for i in range(24)]
    faces.extend((24+i,24+(i+1)%24,48+(i+1)%24,48+i) for i in range(24))
    m.mesh('方边圆孔台面线套',vertices,[f[::-1] for f in faces],'b6a582')


def _tall_rack(m):
    # 00:24, 00:52 and 01:20. Five distinct fronts plus the unused reversed
    # monitor. The brown bag sits in front of the unused monitor's right edge.
    x,y = 2.067, 2.027
    with m.component('info.storage.tall-rack', (x,y,FLOOR), pi/2, kind='shelf'):
        _shelf(m,1.686,.488,[.542,.935,1.455,1.878])
        _carton(m,-.683,.052,1.455,.169,.240,.242)
        _carton(m,-.234,.015,1.455,.284,.330,.279,open_top=True)
        m.box('纸箱纵向黄封签',-.211,-.151,1.559,.041,.002,.204,'b6a33d',.001)
        m.boxes('封签黑色印迹',[(-.212,-.153,1.482+j*.017,.020-(j%3)*.003,.001,.007)
                                    for j in range(8)],'52452a',.0004)
        _carton(m,.081,.042,1.455,.286,.321,.238,'a08058',True)
        m.box('蓝色旧纸箱底',.518,.024,1.485,.376,.341,.060,'2c678b',.004)
        _carton(m,.523,.024,1.515,.381,.343,.186,'ae9063',True)
        m.box('饰贴黑纸袋',-.475,-.061,1.584,.155,.197,.258,'26282f',.014,(.11,-.09,0))
        for i,c in enumerate(['d3d0c4','e6bf4b','95b6cb']):
            m.rod('袋面贴纸',(-.472,-.159,1.518+i*.066),(-.472,-.162,1.518+i*.066),.020,c,sides=11)
        _carton(m,-.31,.012,1.878,.283,.176,.082)
        m.box('架顶小配件盒',-.398,-.018,1.982,.089,.092,.043,'5b8750',.006)
        m.box('架顶软镜头包',.111,-.013,1.913,.23,.122,.073,'232527',.022,-.14)
        for j in range(3):
            xx = .43+j*.079
            m.box('散热器组',xx,.030,1.917,.053,.109,.079,SILVER,.003)
            m.box('散热器风扇',xx,-.025,1.925,.049,.012,.059,BLACK,.004)
        for j,(u,w,d,h,c) in enumerate([
            (-.65,.282,.302,.148,BLACK),(-.324,.246,.262,.175,'1b1d21'),
            (.051,.178,.259,.167,'455055'),(.343,.317,.31,.152,'242729'),
            (.662,.21,.275,.162,'17191d'),
        ]):
            with m.component('摄影包布套',(u,-.026,.542),-.06+.035*j):
                m.box('下层摄影软包',0,0,h/2,w,d,h,c,min(.052,h*.25))
                m.box('前袋软衬',0,-d*.455,h*.43,w*.77,d*.105,h*.55,c,.018)
                m.wire('软包围边拉链',[[(-w*.40,-d*.45,h*.47),(-w*.35,-d*.496,h*.72),
                       (w*.34,-d*.497,h*.73),(w*.40,-d*.45,h*.50)]],.0027,'454b4b')
                m.box('拉链头',w*.29,-d*.504,h*.685,.015,.007,.021,'697272',.002,-.18)
                m.wire('摄影包提带',[[(-w*.24,-.015,h-.004),(-w*.16,-.026,h+.027+j*.002),
                         (w*.16,-.026,h+.027+j*.002),(w*.24,-.015,h-.004)]],.008,c)
                if j in (1,2,3):
                    m.wire('侧扣短带',[[ (w*.31,-d*.44,h*.64),(w*.30,-d*.51,h*.45),(w*.28,-d*.50,h*.26)]],.007,'363b3c')
                    m.box('短带调节件',w*.30,-d*.51,h*.54,.024,.008,.022,'626b6a',.003)
        px,py = -.455,-.096
        hull=[]
        for w,d,z in ((.190,.132,.935),(.220,.155,1.196),(.210,.145,1.196),(.178,.120,.946)):
            hull.extend((px+u*w/2,py+v*d/2,z) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)))
        m.mesh('开口的粉棕色纸提袋',hull,[(k+i,k+(i+1)%4,k+(i+1)%4+4,k+i+4)
                for k in (0,4,8) for i in range(4)]+[(12,13,14,15)],'b08b78',.001)
        for side in (-1,1):
            m.wire('黑色扁织提带',[[(px+.056*cos(j*pi/16),py+side*(.077+.005*sin(j*pi/16)),1.178-.153*sin(j*pi/16))
                                  for j in range(17)]],.004,INK)
        with m.component('info.storage.shelf-camera',(-.694,-.054,.935),pi,kind='camera'):
            _camera_with_controls(m)
    for i,(u,w,d,h) in enumerate([(-.216,.153,.381,.405),(-.045,.177,.379,.445),
                                  (.129,.158,.384,.428),(.312,.178,.382,.445),(.524,.198,.416,.454)]):
        with m.component(f'info.storage.rack-tower-{i+1}',(x+.009,y+u,FLOOR+.935),pi/2,kind='pc-tower'):
            _tower(m,w,d,h,i)
    with m.component('info.storage.parked-display',(x-.111,y-.547,FLOOR+.935),-pi/2,kind='stored-monitor'):
        _screen(m,.470,.268,connected=False)


def _file_cabinet(m):
    # Two real open bays are directly above two metal drawers and two doors.
    with m.component('info.storage.open-file-cabinet',(2.027,.800,FLOOR),pi/2,kind='cabinet'):
        w,d,h = .752,.448,1.87
        m.box('柜背',0,d/2-.009,h/2,w,.015,h,GREY,.002)
        m.boxes('钢柜侧板',[(s*(w-.019)/2,0,h/2,.020,d,h) for s in (-1,1)],GREY,.003)
        for z in (.025,.788,.988,1.408,1.857):
            m.box('灰色钢层板',0,-.001,z,w-.018,d-.012,.026,GREY,.003)
        for z,cw,ch in ((.410,.352,.733),(.896,.348,.166)):
            for s in (-1,1):
                u=s*.181
                m.box('柜门' if z<.5 else '文件抽屉',u,-.226,z,cw,.023,ch,'c0c3b7',.003)
                m.box('嵌拉手',u,-.240,z+.027,.105,.004,.025,'8a9891',.006)
                m.box('拉手凹槽',u,-.243,z+.025,.066,.002,.008,'647572',.002)
                m.rod('锁孔',(u,-.240,z+.052),(u,-.243,z+.052),.005,INK,sides=10)
        m.box('黄色购物袋',-.267,-.065,1.126,.152,.188,.241,'b5ba30',.017,.08)
        m.box('灰色配件盒',-.095,-.111,1.047,.163,.210,.087,'807f7b',.006)
        m.box('配件盒盒盖',-.094,-.118,1.096,.169,.215,.018,'a8adac',.006,.03)
        m.box('白色收纳篮',.102,-.107,1.054,.179,.215,.099,'e0e0d6',.012)
        m.boxes('白篮编织横纹',[(.102,-.216,1.016+j*.012,.157,.003,.005) for j in range(7)],'b9c3bf',.001)
        m.box('白篮提握孔',.102,-.219,1.075,.056,.002,.012,INK,.004)
        m.box('透明塑料盒',.268,-.074,1.057,.135,.264,.113,'808d8d',.009)
        m.box('压在收纳盒上的白纸盒',.125,-.074,1.155,.211,.139,.036,WHITE,.004,(.30,.09,.12))
        m.wire('柜中线束',[[(.102+.070*cos(i*.36),-.045+.035*sin(i*.58),1.091+.030*sin(i*.36)) for i in range(31)]],.005,INK)
        m.box('红软袋',-.233,.014,1.480,.229,.251,.133,'a52537',.046,.10)
        m.box('上层白纸盒',-.182,-.102,1.461,.280,.137,.079,'e7e5da',.004,.06)
        m.box('印章盒',.058,-.12,1.448,.121,.077,.053,WHITE,.006)
        m.box('平放的器材包',.226,-.014,1.460,.220,.188,.078,BLACK,.024)


def _portrait(m):
    m.box('落地照片黑框',0,0,.359,.511,.028,.716,INK,.004)
    m.box('卡纸',0,-.015,.359,.465,.002,.668,'e4e0d6',.001)
    m.box('黑白建筑摄影',0,-.017,.359,.369,.002,.548,'a3abad',.001)
    def silhouette(points,c,y):
        m.mesh('建筑摄影影调',[ (x,y,z) for x,z in points ],[tuple(range(len(points)))],c)
    silhouette([(-.183,.085),(-.183,.631),(.183,.631),(.183,.490),(-.102,.330),(-.106,.085)],'2d3338',-.019)
    for j,(x,h) in enumerate(((-.053,.284),(-.026,.305),(.000,.322),(.028,.305))):
        silhouette([(x,.085),(x+.030,.085),(x+.030,h),(x+.017,h),(x+.016,h+.011),(x,h+.011)],'69757b',-.0195-j*.0001)
    rng=Random(27)
    for j,c in enumerate(['566061','424a4a','252d30']):
        silhouette([(-.183,.085),(.183,.085)]+[(x,.118+abs(x)*.58+rng.uniform(-.010,.010)-.013*j)
                           for x in (.183-i*.366/50 for i in range(51))],c,-.0205-j*.0002)


def _window_storage(m):
    # Looking at the north wall from inside, the open rack and its leaning
    # print are on the window side. The glazing cabinet ends at the door jamb.
    with m.component('info.storage.window-rack',(4.457,.318,FLOOR),pi,kind='shelf'):
        _shelf(m,1.017,.385,[.104,.393,.708,1.062])
        _carton(m,-.309,.015,.708,.327,.302,.199,'a58356',True)
        _carton(m,-.272,.037,.393,.317,.247,.165)
        for x,y,z,w,d,h in [(-.29,.019,.104,.301,.253,.162),(.204,.02,.393,.302,.305,.147),(.280,-.008,.104,.238,.289,.153)]:
            m.box('器材收纳包',x,y,z+h/2,w,d,h,INK,.029)
        for i,(x,y,z) in enumerate([(-.08,-.098,.708),(.041,.013,.72),(.193,-.090,.71),(.33,-.04,.71)]):
            m.box('电源适配器',x,y,z+.029,.091,.114,.058,'252a2d',.006,.4-i*.23)
        rng=Random(35)
        for i in range(15):
            x,y,z=rng.uniform(-.40,.37),rng.uniform(-.106,.056),rng.uniform(.785,.94)
            a,b=rng.uniform(.044,.116),rng.uniform(.033,.099)
            path=[(x+a*cos(j*.26),y+.042*sin(j*.53+i),z+b*sin(j*.26)) for j in range(28)]
            m.wire('盘绕电源线',[path],.0037,WHITE if i in (6,12) else INK)
        m.box('裸电源盒',-.343,.012,1.120,.134,.110,.116,'777e7f',.008,.10)
        m.box('裸电源插座',-.342,-.045,1.113,.048,.005,.029,INK,.003,.10)
        for j in range(4):
            m.wire('裸电源线',[ [(-.352+.016*j+.039*cos(t*.26),.041+.057*sin(t*.26),1.17+.021*sin(t*.68)) for t in range(27)] ],.0023,'a9724f' if j%2 else 'b5a777')
        m.box('绿色小配件盒',-.214,-.014,1.093,.072,.068,.062,'69a862',.004)
        m.box('半透明零件袋',.107,-.009,1.072,.208,.126,.020,'a2acac',.010,.15)
    with m.component('info.storage.leaning-print',(4.354,.577,.003),pi,kind='frame'):
        # Translate the ascending edge toward the shelf without penetrating it.
        # A local subassembly rotates around its floor contact.
        with m.component('info.storage.black-frame') as frame:
            frame.rotation_euler.x=-.070
            _portrait(m)
        _lead(m,'画前白色垂线',[[(-.156,.184,.747),(-.155,.115,.735),(-.154,.055,.727),(-.151,.023,.719),(-.151,.016,.680),
                                 (-.150,.004,.478),(-.143,-.016,.224),(-.139,-.028,.022)]],.0025,WHITE)
        m.box('白色垂线末端插头',-.139,-.029,.016,.013,.009,.018,WHITE,.002)
    with m.component('info.storage.dry-cabinet',(3.619,.340,FLOOR),pi,kind='cabinet'):
        w,d,h=.641,.427,1.075
        c='454742'
        for x in (-.271,.271):
            for y in (-.168,.168):
                m.rod('防潮柜脚',(x,y,0),(x,y,.043),.023,INK,sides=10)
        m.boxes('防潮柜箱体',[(0,d/2-.010,.553,w,.019,h-.045),(0,0,h-.013,w,d,.027),(0,0,.052,w,d,.025)]
                  + [(x,0,.552,.022,d,1.017) for x in (-w/2+.011,w/2-.011)],c,.004)
        for k,z in enumerate((.307,.813)):
            m.boxes('玻璃门金属边',[(x,-.211,z,.058,.028,.485) for x in (-.291,.291)]
                      + [(0,-.211,z+s*.216,.537,.028,.053) for s in (-1,1)],c,.004)
            m.box('防潮柜门玻璃',0,-.208,z,.531,.006,.390,'玻璃',0)
            for u in (-.142,.011,.189):
                for s in (-1,1):
                    m.box('玻璃后器材盒',u,.023,z+s*.108,.102,.156,.095,'2b3239',.005)
            for s in (-1,1):
                m.box('内部层板',0,0,z+s*.163,w-.045,d-.042,.010,'525951',.001)
            m.wire('竖向银把手',[[(-.290,-.228,z-.04),(-.291,-.253,z-.026),(-.289,-.254,z+.071),(-.288,-.230,z+.092)]],.006,SILVER)
            m.rod('圆湿度计',(.228,-.223,z+.132),(.228,-.231,z+.132),.035,SILVER,sides=24)
            m.rod('仪表面',(.228,-.232,z+.132),(.228,-.234,z+.132),.028,'7b9b85',sides=24)
            m.rod('湿度指针',(.228,-.236,z+.132),(.239,-.236,z+.145),.0015,WHITE)
            for u,v,r,col in ([(-.159,.125,.041,'724197'),(.146,.084,.036,'477fc0'),(.119,.213,.024,'ac8053')]
                                if k else [(-.148,.111,.036,'459fd4'),(.124,.091,.033,'d7a45e')]):
                m.rod('贴纸白边',(u,-.214,z+v),(u,-.216,z+v),r+.003,WHITE,sides=15)
                m.rod('彩色柜贴',(u,-.216,z+v),(u,-.218,z+v),r,col,sides=15)
            for v,r,col in [(-.044,.053,WHITE),(-.045,.047,'c6b336'),(-.049,.034,'e3d349')]:
                m.mesh('三角警示贴',[(r*cos(pi/2+t*tau/3),-.220-r*.03,z+v+r*sin(pi/2+t*tau/3)) for t in range(3)],[(0,1,2)],col)
            m.box('警示贴感叹号',0,-.224,z-.044,.006,.001,.023,INK,.001)
            m.box('警示贴感叹号底点',0,-.224,z-.061,.006,.001,.006,INK,.001)
            for u,v,w0,h0,dye in [(-.177,-.152,.082,.054,'c3c0ab'),(.175,-.138,.069,.092,'72b665' if k else '4a88b0')]:
                m.box('矩形柜门贴纸',u,-.215,z+v,w0,.002,h0,WHITE,.002,(0,.12,0))
                m.box('矩形贴纸色条',u,-.217,z+v+.010,w0-.008,.001,h0*.57,dye,.001,(0,.12,0))
        # Route badge observed in 01:36. Digits use straight stroke forms.
        for x in (-.173,-.148):
            for z in (.926,.936,.947):
                m.box('33路盾牌数字',x,-.220,z,.017,.002,.003,'eee56d',.001)
            m.box('33路盾牌数字',x+.007,-.220,.936,.003,.002,.023,'eee56d',.001)
        m.box('顶部透明展示盒底座',-.118,.019,1.090,.263,.247,.029,BLACK,.005)
        for u in (-.245,.009):
            m.box('顶部展示盒侧玻璃',u,.019,1.152,.004,.245,.123,'玻璃',0)
        m.box('顶部展示盒前玻璃',-.118,-.105,1.152,.263,.004,.123,'玻璃',0)
        m.box('顶部展示盒罩顶',-.118,.019,1.216,.263,.248,.004,'玻璃',0)
        m.camera(-.117,.038,1.106)
    with m.component('info.storage.door-carton',(3.200,.632,FLOOR),pi,kind='container'):
        _carton(m,0,0,0,.181,.214,.265,'ab8a62')


def _cleaning_corner(m):
    # 00:12 and 01:36 show two gray brooms, a red broom, a green-handled
    # string mop, and two silver crutches set against the window jamb.
    with m.component('info.cleaning.window-tools',(5.103,.272,FLOOR),kind='cleaning-tools'):
        rng=Random(23)
        azimuth = 1.28
        for x,y,z1,c,bristle,w,lean in [(.035,.315,1.42,'ab302e','a72530',.272,.024),
                                      (.020,.238,1.45,'515659','727471',.237,.009),
                                      (.024,.172,1.46,'616465','82827f',.218,-.011)]:
            m.rod('扫帚杆',(x,y,.141),(x+lean,y-.179,z1),.010,c,sides=10)
            m.box('扫帚头',x,y,.105,w,.062,.038,c,.010,azimuth)
            paths=[]
            for i in range(54):
                du=w*(i/53-.5)
                u,v=x+cos(azimuth)*du,y+sin(azimuth)*du
                paths.append([(u,v,.099),(u+rng.uniform(-.025,.025),v+rng.uniform(-.012,.012),rng.uniform(.003,.013))])
            m.wire('扫帚鬃丝',paths,.0018,bristle,False)
        mx,my = .047,.078
        m.rod('绿色棉拖杆',(mx,my,.076),(mx+.012,my-.108,1.54),.011,'4f8b31',sides=10)
        m.rod('拖布橙色套箍',(mx,my,.044),(mx,my,.088),.030,'bd7739',top=.018,sides=12)
        m.wire('灰白棉拖线绳',[[(mx,my,.048),(mx+.052*cos(a),my+.049*sin(a),.023),(mx+.090*cos(a+.08),my+.080*sin(a+.08),.008),(mx+.070*cos(a+.28),my+.057*sin(a+.28),.004)] for a in (i*tau/41 for i in range(41))],.0022,'b7b4a8')
        for x,y,pad in [(-.073,.257,'a9aaa7'),(-.043,.333,'b4b5b1')]:
            m.rod('拐杖脚垫',(x,y,0),(x,y,.031),.016,'747978',top=.013,sides=10)
            m.rod('铝杖底杆',(x,y,.026),(x+.004,y-.041,.439),.008,SILVER,sides=10)
            for s in (-1,1):
                m.wire('腋杖双管',[[(x+.006,y-.04,.420),(x+.039*s,y-.08,.601),(x+.061*s,y-.168,1.32)]],.009,'c0c2bf',False)
            m.rod('腋杖手柄',(x-.044,y-.086,.745),(x+.043,y-.086,.745),.013,pad,sides=12)
            m.box('腋下胶托',x,y-.171,1.324,.151,.035,.032,pad,.012,-.15)
        verts=[(x,y+.018*sin(x*94+z*2),z+.019*sin(x*44)) for z in (.11,1.68) for x,y in [(-.006,-.096),(.027,-.079),(.070,-.103),(.094,-.079),(.119,-.100)]]
        m.mesh('墙边垂放的红色布幅',verts,[(i,i+1,i+6,i+5) for i in range(4)],'af2c32')


def _equipment_bins(m):
    with m.component('info.storage.tripod-bin',(2.441,2.180,FLOOR),pi/2,kind='container'):
        w,d,h=.622,.426,.319
        for name,z,a,b in [('箱底',0,w-.067,d-.061),('箱沿',h,w,d)]:
            if name=='箱底':
                m.box(name,0,0,.008,a,b,.016,'2798be',.012)
                continue
            m.boxes(name,[(0,s*b/2,z,a,.021,.021) for s in (-1,1)]+[(s*a/2,0,z,.021,b,.021) for s in (-1,1)],'46b9d5',.005)
        verts=[(sx*(w-g)/2,sy*(d-g)/2,z) for z,g in [(0.009,.067),(h,0),(h,.019),(.022,.081)] for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))]
        m.mesh('蓝箱内外侧壁',verts,[(k+i,k+(i+1)%4,k+(i+1)%4+4,k+i+4) for k in (0,4,8) for i in range(4)],'2ba9cd',.002)
        for j in range(3):
            y=-.114+j*.108
            a=(-.293+j*.029,y,.336+j*.025)
            for s in (-1,0,1):
                p=(a[0],a[1]+s*.019,a[2])
                q=(.178-j*.041,y+s*.022,.102+j*.034)
                m.rod('折合三脚架脚管',p,q,.012,INK,sides=10)
                for t in (.235,.515,.785):
                    bump=tuple(p[k]+t*(q[k]-p[k]) for k in range(3));end=tuple(p[k]+(t+.06)*(q[k]-p[k]) for k in range(3))
                    m.rod('脚管锁扣',bump,end,.018,'41464a',sides=10)
            m.rod('三脚架头',a,(a[0]-.040,y,.365+j*.025),.035,BLACK,sides=12)
        m.box('挂在桶边的黑软包',.067,-.201,.118,.381,.116,.144,INK,.044,.054)
        m.wire('挂包背带',[[(-.103,-.244,.175),(-.115,-.232,.277),(-.117,-.207,.333),(-.119,-.180,.283)],[(.238,-.231,.144),(.206,-.242,.242),(.110,-.218,.325),(.091,-.180,.298)]],.010,INK)
    with m.component('info.storage.purple-crate',(2.531,2.691,FLOOR),pi/2,kind='container'):
        w,d,h=.354,.375,.277
        m.box('紫篮底',0,0,.011,w,d,.022,'3d377f',.004)
        m.boxes('紫篮交错网格',[(0,s*d/2,.021+i*.036,w,.013,.011) for s in (-1,1) for i in range(8)]
                 + [(s*w/2,0,.021+i*.036,.013,d,.011) for s in (-1,1) for i in range(8)]
                 + [(x*.035,s*d/2,.135,.010,.013,.253) for s in (-1,1) for x in range(-5,6)]
                 + [(s*w/2,y*.046,.135,.013,.010,.253) for s in (-1,1) for y in range(-4,5)],'39368c',.001)
        m.wire('紫蓝内盘线',[[(.11*cos(t*.33+i),.128*sin(t*.33+i),.136+.018*sin(t*.40+i)+i*.007) for t in range(37)] for i in range(9)],.007,'202327')


def _school_chair(m, c):
    m.chair(0,0,0,c)
    for x in (-.141,.141):
        for y in (-.161,.161):
            m.box('钢脚下胶垫',x,y,.008,.039,.051,.016,'7d8684',.004)


def _main_desk(m):
    # 00:28 shows the working face. The reverse view at 00:55 shows the
    # unused pale chairs, cable entries and the backs of the two computers.
    first,second=(-.165,.193),(.679,.193)
    with m.component('info.main.desk',(3.09,3.175,FLOOR),kind='desk'):
        w,d=1.77,.598
        # The tabletop spans leave a true clearance
        # for the leads all the way through the worktop.
        spans=[(-w/2,first[0]-.028),(first[0]+.028,second[0]-.028),(second[0]+.028,w/2)]
        slab=[((a+b)/2,0,DESK-.022,b-a,d,.044) for a,b in spans]
        for u,v in (first,second):
            for a,b in ((-d/2,v-.028),(v+.028,d/2)):
                slab.append((u,(a+b)/2,DESK-.022,.056,b-a,.044))
        m.boxes('棕木台面与过线开孔',slab,'木横a67858')
        for u,v in (first,second):
            _grommet(m,u,v)
        for x in (-.807,.807):
            m.box('白钢方管桌腿',x,.012,.371,.049,.062,.694,'b8beb0',.003)
            m.box('白钢脚落地横管',x,0,.020,.061,.560,.04,'b6bbae',.005)
            m.box('白钢侧向托臂',x,0,.687,.050,.478,.061,'b8beb0',.004)
            m.boxes('桌脚端塑胶帽',[(x,v,.019,.060,.015,.035) for v in (-.279,.279)],'909995',.003)
        m.boxes('桌边梁',[(0,v,.687,1.61,.034,.062) for v in (-.258,.267)],'aab4a6',.003)
        m.box('开放主机格底',-.227,-.006,.035,.427,.491,.036,'c4c6bb',.003)
        m.boxes('开放格侧框',[(x,-.006,.295,.039,.493,.534) for x in (-.451,-.003)],'c5c9bc',.003)
        m.box('开放格上抽屉面',-.226,-.267,.542,.410,.037,.103,'c0c6b8',.003)
        m.box('凹槽拉手',-.227,-.289,.540,.143,.006,.031,'8f9b90',.005)
        m.box('凹槽拉手深处',-.227,-.293,.540,.109,.005,.015,'687772',.004)
        m.box('后侧低挡板',.374,.262,.469,.717,.024,.274,'b0b9aa',.003)
        m.box('后侧抽屉底',.462,.105,.642,.585,.283,.026,'b0baad',.003)
        m.box('后侧浅抽屉门',.458,.249,.671,.548,.022,.055,'bdc4b7',.003)
        m.box('后侧抽屉细拉手',.460,.261,.668,.132,.007,.009,'89978e',.002)
        for x,y in [(w/2-.02,d/2-.019),(w/2-.02,-d/2+.019)]:
            m.rod('木板银螺帽',(x,y,.761),(x,y,.762),.006,SILVER,sides=10)
    for i,x in enumerate((2.760,2.967)):
        with m.component(f'info.main.tower-{i+1}',(x,3.135,.053),kind='pc-tower'):
            _tower(m,.173,.394,.429 if i==0 else .436,2 if i==0 else 0)
            m.box('机箱后部接口板',.018,.198,.342,.054,.004,.099,'535a5f',.003)
            m.boxes('机箱后插口',[(.018,.201,.308+j*.022,.034,.004,.010) for j in range(4)],INK,.002)
            m.box('主机镀锌背壳',0,.197,.084,.145,.002,.105,'535657',.001)
            m.box('主机后接口面板',-.035,.200,.075,.041,.005,.033,'393d40',.002)
            m.box('主机电源插头',-.035,.215,.075,.025,.027,.018,INK,.003)
            m.boxes('电源风扇冲孔',[(.005+.012*u,.198,.051+.011*v,.007,.002,.005)
                         for u in range(5) for v in range(7)],INK,.001)
            _lead(m,'主机电源线',[[(-.035,.226,.075),(-.035,.249,.073),(-.048,.293,.025),
                      (-.095,.330+.014*i,-.044),(-.155,.354+.014*i,-.049),
                      (2.222-x,.367+.014*i,-.049),(2.013-x,.383+.029*i,-.049),
                      (1.929-x,.426+.089*i,-.044),(1.899-x,.473+.092*i,.021),
                      (1.888-x,.484+.092*i,.147),(1.877-x,.484+.092*i,.174)]],.0038,INK)
    with m.component('info.main.monitor',(2.749,3.233,DESK),kind='monitor'):
        monitor_port=_screen(m,.570,.338)
    with m.component('info.main.keyboard',(2.749,3.005,DESK),kind='keyboard'):
        keyboard_port=_keyboard(m,0,0,w=.424)
    with m.component('info.main.audio-mouse-cables',(3.09,3.175,DESK),kind='desk-equipment'):
        for i,x in enumerate((-.661,-.029)):
            m.box('小音箱底座',x,-.082,.007,.076,.092,.014,BLACK,.007)
            with m.component('音箱外壳倾角',(x,-.083,.094)) as speaker:
                speaker.rotation_euler.x=-.12
                m.box('有线立式音箱',0,0,0,.052,.060,.161,BLACK,.009)
                m.box('音箱朝操作者侧的前网',0,-.031,0,.040,.006,.131,'333940',.004)
                m.box('音箱背部出线端',0,.036,-.049,.009,.019,.012,BLACK,.003)
            _lead(m,'音箱线',[[ (x,-.051,.040),(x+.040,.016,.006),(-.515+i*.411,.142,.007),
                                (-.431+i*.288,.170,.006),(-.245+i*.106,.182,.007),
                                (first[0]-.005+i*.008,first[1]-.004,.008),
                                (first[0]-.005+i*.008,first[1]-.004,-.056),
                                (-.196+i*.018,.205,-.229),(-.110,.193,-.374+i*.018),(-.105,.161,-.399+i*.022)]],.0025,INK)
        left=_mouse(m,.098,-.132,0,.14)
        right=_mouse(m,.685,-.062,0,-.23)
        # Keep the leads unbroken through each hole and anchored at their rear connectors.
        mon=(monitor_port[0]-.341,monitor_port[1]+.058,monitor_port[2])
        key=(keyboard_port[0]-.341,keyboard_port[1]-.170,keyboard_port[2])
        _lead(m,'主桌连续外设线',[
            [mon,(-.398,.139,.101),(-.350,.156,.036),(-.340,.167,.015),(-.218,.173,.008),
                (-.168,.197,.007),(-.168,.197,-.056),(-.249,.217,-.191),(-.310,.202,-.317),(-.312,.161,-.355)],
            [left,(.063,-.032,.008),(-.037,.067,.007),(-.159,.201,.007),
                (-.159,.201,-.056),(-.165,.222,-.151),(-.117,.197,-.272),(-.105,.161,-.355)],
            [right,(.669,.071,.007),(.679,.193,.006),(.679,.193,-.056),
                (.755,.201,-.079),(.771,.205,-.101),(.770,.225,-.172),(.751,.229,-.259),
                (.567,.217,-.325),(.125,.224,-.445),(.031,.264,-.460),(-.039,.263,-.444),(-.096,.198,-.361),(-.105,.161,-.333)],
            [key,(-.491,-.040,.009),(-.487,.128,.006),(-.470,.158,.006),(-.426,.170,.006),(-.264,.169,.007),(-.169,.188,.006),
                (-.169,.188,-.055),(-.183,.221,-.139),(-.286,.194,-.231),(-.312,.161,-.377)],
        ],.0028,INK)
        m.box('梁下肩带搭扣',.608,-.246,-.110,.048,.064,.017,'333633',.003)
        m.wire('从桌下挂出的黑色肩带',[[ (.602,-.216,-.107),(.656,-.240,-.164),(.615,-.261,-.352),
                      (.518,-.280,-.606),(.474,-.331,-.735),(.534,-.359,-.740),(.647,-.334,-.680),
                      (.690,-.310,-.573),(.636,-.249,-.277),(.617,-.217,-.107)]],.006,'292a29')
        m.box('肩带上的厚肩垫',.554,-.344,-.716,.163,.046,.023,'28292a',.007,(.04,-.36,.35))
        m.rod('黑色签字笔',(.386,-.068,.006),(.505,-.041,.006),.004,INK,sides=10)
        m.rod('签字笔银夹',(.410,-.065,.010),(.443,-.058,.010),.002,SILVER,sides=8)
        m.box('两支便携小配件',.137,-.037,.009,.037,.013,.018,SILVER,.002,.17)
    for i,x in enumerate((2.351,2.765)):
        with m.component(f'info.main.pale-chair-{i+1}',(x,3.759,FLOOR),pi,kind='chair'):
            build_pale_chair(m)
    _floor_router(m)


def _floor_router(m):
    # 0004 00:53–54. The front LED faces the aisle. The rear connectors
    # are occluded, so take power from the raceway and LAN from tower one.
    with m.component('info.main.router',(1.999,3.887,FLOOR),pi/2,kind='router'):
        m.box('路由器防滑底座',0,0,.004,.083,.087,.008,INK,.003)
        m.box('立式路由器外壳',0,0,.106,.094,.094,.196,'1c1e23',.007)
        m.box('路由器顶盖',0,0,.204,.087,.087,.003,'282b31',.001)
        m.box('顶盖对角分缝',0,0,.2056,.118,.003,.0007,'111317',0,pi/4)
        m.boxes('背部散热孔',[(i*.005,.047,.147,.002,.001,.063) for i in range(-7,8)],'0d0f12')
        m.rod('路由器状态灯',(0,-.046,.029),(0,-.048,.029),.0026,'灯')
        m.box('路由器网口插头',-.012,.053,.062,.014,.018,.012,'35383b',.002)
        m.box('路由器电源插头',.014,.054,.035,.009,.018,.009,INK,.002)
    with m.component('info.main.router-leads',kind='electrical'):
        _lead(m,'路由器网线',[[(2.778,3.336,.361),(2.712,3.429,.211),(2.571,3.526,.008),
            (2.322,3.535,.004),(2.197,3.545,.004),(2.143,3.597,.004),(2.078,3.677,.004),(1.948,3.704,.004),
            (1.915,3.782,.012),(1.906,3.868,.051),(1.939,3.875,.062)]],.0029,INK)
        _lead(m,'路由器供电线',[[(1.938,3.901,.035),(1.914,3.920,.008),(1.970,3.953,.003),
            (2.041,3.955,.003),(2.066,3.941,.003),(2.042,3.946,.009),(1.913,3.904,.047),
            (1.894,3.829,.099),(1.886,3.803,.199)]],.0022,BLACK)


def _panel_desk(m, w,d, *, c=CREAM, steel=False, bore=None):
    if bore is None:
        m.box('桌面',0,0,DESK-.018,w,d,.036,c,.005)
    else:
        # The rear worktop has a circular open port beside the display (00:43).
        x,y=bore
        outside=[]
        for a,b in zip([(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)],
                       [(w/2,-d/2),(w/2,d/2),(-w/2,d/2),(-w/2,-d/2)]):
            outside.extend((a[0]+(b[0]-a[0])*i/8,a[1]+(b[1]-a[1])*i/8) for i in range(8))
        hole=[(x+.025*cos(i*tau/32-3*pi/4),y+.025*sin(i*tau/32-3*pi/4)) for i in range(32)]
        vertices=[(u,v,z) for ring,z in ((outside,DESK),(hole,DESK),(hole,DESK-.036),(outside,DESK-.036))
                  for u,v in ring]
        faces=[]
        for a,b in ((0,32),(32,64),(64,96),(96,0)):
            faces.extend((a+i,a+(i+1)%32,b+(i+1)%32,b+i) for i in range(32))
        m.mesh('带圆孔的白色桌面',vertices,faces,c,.002)
        m.wire('圆孔护口', [[(u,v,DESK+.001) for u,v in hole+[hole[0]]]],.004,'b4b4a7',False)
    structure=GREY if steel else CREAM
    for x in (-w/2+.027,w/2-.027):
        if steel:
            m.boxes('钢桌腿',[(x,s*(d/2-.03),.363,.035,.035,.725) for s in (-1,1)],structure,.003)
            m.box('浅灰包钢侧板',x,0,.377,.026,d-.086,.678,structure,.003)
            m.box('下撑',x,0,.023,.059,d-.03,.042,structure,.004)
        else:
            m.box('课桌侧板',x,0,.367,.024,d-.031,.734,structure,.003)
    m.box('内置抽屉格底',0,.016,.563,w-.077,d-.080,.023,structure,.003)
    m.box('桌底后挡板',0,d/2-.033,.559,w-.079,.023,.305,structure,.003)
    if not steel:
        m.box('浅板下搁脚',0,.062,.131,w-.075,d-.17,.027,structure,.003)


def _open_workstation(m):
    w,d=.770,.500
    # 0004 00:49–54. The aisle sees the end panel. The curved cutaway on
    # the chair side and the low footboard are visible from the main desk.
    m.box('白色工位桌面',0,0,DESK-.012,w,d,.024,'木横e8e5d6',.003)
    front,back=-d/2+.025,d/2-.021
    outline=[(front,0),(back,0),(back,DESK-.024),(front,DESK-.024),
             (front,.657),(front+.009,.644),(front+.038,.626),(front+.049,.603),
             (front+.049,.129),(front+.040,.105),(front+.014,.087),(front,.064)]
    n=len(outline)
    for side in (-1,1):
        x=side*(w/2-.035)
        verts=[(x+dx,y,z) for dx in (-.010,.010) for y,z in outline]
        faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
        m.mesh('工位内凹侧板',verts,faces,'木竖e7e1cb',.002)
        for y,z in ((front+.03,.704),(back-.06,.704),(back-.075,.136),(back-.155,.136)):
            m.rod('侧板连接帽',(x+side*.010,y,z),(x+side*.011,y,z),.004,'766e5c',sides=10)
    m.box('工位后横撑',0,back-.012,.629,w-.090,.024,.214,CREAM,.002)
    # Only the left side returns under the desktop.
    m.box('左支撑内伸托板',-.224,.004,.078,.232,.444,.020,CREAM,.002)
    profile=[(-.218,0),(.226,0),(.226,.235),(-.134,.235),(-.158,.230),
             (-.176,.215),(-.182,.195),(-.182,.137),(-.188,.120),(-.218,.090)]
    n=len(profile)
    m.mesh('内托板圆弧挡边',[(x,y,z) for x in (-.108,-.090) for y,z in profile],
           [tuple(reversed(range(n))),tuple(range(n,2*n))]+
           [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],'木竖e7e1cb',.002)
    for y in (-.143,.125):
        m.rod('挡边铆钉',(-.090,y,.078),(-.089,y,.078),.004,'736651')


def _powered_laptop(m):
    with m.component('info.back.tianxuan-3',(2.250,5.138,DESK),kind='laptop'):
        tianxuan(m)
    with m.component('info.back.tianxuan-adapter',(2.404,5.010,0),kind='power-brick'):
        m.box('天选落地适配器',0,0,.014,.083,.169,.028,'292b30',.005)
        m.box('适配器铭牌',0,.008,.0283,.059,.101,.0006,'343840',.0002)
        m.boxes('适配器铭牌横线',[(0,.037-i*.006,.0287,.046,.001,.0002) for i in range(6)],'777b80')
        m.rod('直流线尾套',(0,.081,.014),(0,.103,.014),.006,BLACK,top=.004)
        m.box('交流线插头',0,-.093,.014,.022,.021,.015,INK,.002)
    with m.component('info.back.tianxuan-power',kind='electrical'):
        # Drop outside the left edge, then follow the rear skirting to
        # reach the brick. Keep the AC lead in front of the side panels.
        _lead(m,'天选直流线',[[(2.058,5.245,.770),(2.052,5.267,.764),(1.946,5.282,.764),
              (1.867,5.268,.764),(1.844,5.261,.743),(1.842,5.247,.458),
              (1.849,5.322,.059),(1.855,5.359,.014),(1.882,5.374,.005),
              (2.117,5.374,.004),(2.271,5.374,.004),(2.322,5.354,.004),
              (2.346,5.237,.004),(2.359,5.166,.005),(2.402,5.143,.009),(2.404,5.111,.014)]],.003,BLACK)
        _lead(m,'天选交流线',[[(2.404,4.907,.014),(2.396,4.877,.005),(2.303,4.879,.005),
              (2.167,4.875,.005),(2.044,4.858,.005),(1.975,4.832,.004),
              (1.938,4.741,.015),(1.922,4.719,.113),(1.886,4.719,.222)]],.0036,INK)


def _photo_desk(m):
    with m.component('info.side.photo-desk',(2.250,4.230,FLOOR),kind='desk'):
        _open_workstation(m)
        # The frame turns diagonally towards the aisle, independently of the desk.
        with m.component('相框摆角',(-.253,.128,DESK),.84):
            m.box('相框木边',0,0,.089,.126,.026,.177,'9d7847',.003,(-.085,0,0))
            m.box('相框内灰卡',0,-.014,.088,.109,.004,.151,'6d6960',.001,(-.085,0,0))
            m.pic('校园',0,-.0165,.088,.095,.133,(-.085,0,0))
            m.rod('相框背撑',(0,.012,.126),(0,.065,.004),.004,'70543e')
    with m.component('info.side.macbook-air',(2.309,4.179,DESK),kind='laptop'):
        macbook_air(m)


def _furniture_back(m):
    with m.component('info.back.paper-desk',(2.250,5.138,FLOOR),kind='desk'):
        _open_workstation(m)
        m.box('托板黑布包',-.222,.014,.169,.210,.269,.162,BLACK,.012)
        m.box('桌下灰塑料箱',.123,.083,.231,.323,.250,.230,'818e8e',.009)
        m.box('灰箱折边盖',.123,.083,.352,.335,.260,.026,'899a98',.006)
        m.box('灰箱黑提把',.123,-.019,.369,.107,.025,.015,INK,.005)
        m.box('收纳箱下托',.123,.078,.106,.370,.270,.020,CREAM,.002)
        m.boxes('下托吊杆',[(x,.178,.318,.016,.050,.406) for x in (-.054,.300)],'a7a89a',.002)
        m.boxes('吊杆连接角码',[(x,.198,.520,.017,.046,.030) for x in (-.054,.300)],STEEL,.002)
        m.box('箱侧标签',.048,-.0426,.230,.084,.001,.052,'b9c5c4',.0004)
        m.boxes('标签字行',[(.045,-.0434,.247-.009*i,.060,.0006,.002) for i in range(4)],'879a9c')
    _powered_laptop(m)
    with m.component('info.back.dark-desk',(3.183,5.077,FLOOR),kind='desk'):
        w,d=1.085,.548
        m.box('深木纹折叠桌板',0,0,.740,w,d,.040,'木横574336',.005)
        for x in (-.48,.48):
            for s in (-1,1):
                m.rod('折叠方脚近似管',(x,s*.235,.016),(x*.94,s*.188,.716),.025,'303631',sides=4)
            m.rod('桌脚横撑',(x,-.226,.076),(x,.226,.076),.018,'33362f',sides=4)
        for s in (-1,1):
            m.rod('对角支撑',(s*.474,.221,.125),(-s*.460,.217,.695),.007,BLACK)
    with m.component('info.back.laptops',(3.183,5.077,DESK),kind='computer-accessories'):
        for j,(x,y,c,w) in enumerate([(-.277,.032,'6c747a',.382),(.171,.050,'26292c',.355)]):
            m.box('合盖笔记本',x,y,.010,w,.248,.020,c,.007,.018*j)
            m.box('前盖接缝',x,y-.125,.011,w-.017,.0015,.003,BLACK,.001)
            m.box('笔记本盖角铭牌',x+w*.34,y-.087,.021,.028,.009,.001,'a7adb0',0,.018*j)
        m.box('青色薄键盘',.014,-.177,.004,.527,.124,.008,'46adbf',.002)
        m.boxes('薄键盘白键帽',[(x,-.228+j*.016,.009,.014,.012,.002) for x in (-.227+i*.016 for i in range(30)) for j in range(2)],'acd9db',.001)
        laptop_mouse=_mouse(m,.449,-.100,0,.03)
        m.box('主机外设接口',.355,.008,.010,.016,.015,.009,BLACK,.002)
        _lead(m,'桌沿下垂信号线',[
            [laptop_mouse,(.437,-.012,.006),(.405,.006,.005),(.361,.008,.010)]],.0023,INK)
        m.box('主机视频接口',.246,.180,.010,.020,.014,.009,INK,.002)
        m.box('软面浅色小本',.414,.123,.007,.139,.105,.014,'d9d1b3',.002,-.09)
    with m.component('info.back.floor-black-bags',(3.063,5.108,FLOOR),kind='bags'):
        m.bag(-.131,-.138,0,.290)
        with m.component('竖立的后排黑背包',(.163,-.076,0),-.025):
            m.box('落地黑色背包',0,0,.198,.247,.194,.396,BLACK,.049,(-.16,0,0))
            m.box('立包鼓起的前袋',0,-.098,.145,.205,.047,.235,'292d31',.028)
            m.wire('落地背包围边',[[(-.105,-.095,.09),(-.102,-.101,.270),(-.055,-.084,.348),
                         (.052,-.084,.349),(.108,-.095,.272),(.111,-.098,.090)]],.0026,'41474a')
    with m.component('info.back.yellow-equipment-desk',(4.053,5.128,FLOOR),kind='desk'):
        _panel_desk(m,.629,.520,c='木横c3a038',steel=True)
        m.box('桌面笔槽',-.012,.207,.761,.503,.016,.003,'92702b',.004)
    with m.component('info.back.camera-and-gimbal',(4.053,5.128,DESK),kind='camera-equipment'):
        with m.component('info.back.table-camera',(-.138,-.108,0),-pi/2-.22,kind='camera'):
            _camera_with_controls(m)
        for a in (.3,.3+tau/3,.3+2*tau/3):
            m.rod('云台桌面三脚架',(.085,.045,.066),(.085+.102*cos(a),.045+.102*sin(a),.009),.010,BLACK)
        m.rod('云台手持柄',(.085,.045,.048),(.085,.045,.222),.020,'3b3d3b',sides=14)
        m.rod('手持柄浅色包带',(.085,.045,.079),(.085,.045,.155),.020,'c2ac8c',sides=14)
        a,b,c,d=(.085,.045,.196),(.151,.067,.253),(.150,.080,.327),(.196,.082,.341)
        m.rod('云台横臂',a,b,.018,BLACK)
        m.rod('云台俯仰臂',b,c,.015,BLACK)
        m.rod('云台快拆位',c,d,.019,BLACK)
        for u,v,z,r in ((.102,.052,.242,.032),(.155,.074,.280,.031),(.160,.083,.333,.034)):
            m.rod('云台电机圆座',(u,v-.019,z),(u,v+.018,z),r,'292d2e',sides=18)
        m.box('云台横向快拆板',.164,.050,.321,.080,.057,.012,'363a3b',.003,-.13)
        m.rod('侧边手柄',(.006,.047,.211),(-.025,.045,.336),.014,BLACK)
        m.rod('侧握连接臂',(.010,.047,.219),(.110,.047,.222),.008,BLACK)
        m.wire('云台悬垂短线',[[d,(.213,.115,.365),(.248,.109,.346),(.262,.090,.276),
                                  (.242,.071,.222),(.218,.040,.208)]],.002,INK)
        m.rod('云台短线末端接头',(.219,.041,.209),(.211,.034,.206),.004,'2b3030',sides=8)
    with m.component('info.back.white-monitor-desk',(4.788,5.107,FLOOR),kind='desk'):
        _panel_desk(m,.785,.559,c='木横ded7c0',bore=(-.293,.079))
    with m.component('info.back.monitor',(4.796,5.219,DESK),kind='monitor'):
        backport=_screen(m,.432,.296,trim=True)
    with m.component('info.back.keyboard',(4.793,5.025,DESK),kind='keyboard'):
        keyport=_keyboard(m,0,0,w=.344)
        m.box('键盘上翘起的白纸签',-.119,.009,.032,.057,.026,.002,'d4d8d8',.001,(.62,0,-.07))
        with m.component('后排桌上的黑色电动工具',(.205,-.104,0),.11):
            m.box('电动工具握把',0,-.017,.016,.055,.103,.032,'24272a',.014,.14)
            m.box('电动工具横机身',.041,.021,.021,.115,.047,.042,'292c2f',.016,-.12)
            m.box('红色扳机',.026,-.001,.017,.011,.019,.024,'973838',.003)
            m.rod('金属钻头',(.092,.021,.018),(.147,.020,.018),.004,'9da6a9',sides=10)
        with m.component('白色手持遥控器',(-.286,-.106,0),-.21):
            m.box('遥控器壳',0,0,.007,.045,.091,.014,'e2e0cf',.005)
            m.box('遥控器液晶',0,.020,.014,.030,.035,.001,'6c777b',.002)
            m.boxes('遥控器深色按键',[(x,y,.015,.008,.006,.002)
                        for y in (-.025,-.013,-.002) for x in (-.012,0,.012)],'606572',.001)
        port=(backport[0]+.003,backport[1]+.194,backport[2])
        _lead(m,'后排键盘连续接线',[[keyport,(-.205,.096,.007),(-.251,.137,.006),(-.185,.198,.008),
                   (-.162,.284,.012),(-.115,.308,.021),(-.042,.307,.073),(-.028,port[1],port[2])]],.0027,INK)
        # The rear notebook supplies the display over a single video/data
        # lead. Keep it along the far edges, behind the camera and the gimbal.
        _lead(m,'桌沿下垂信号线',[[(-.065,port[1],port[2]),(-.092,.297,.092),(-.173,.313,.018),
                        (-.303,.315,.005),(-.399,.319,.005),(-.426,.318,.004),(-.457,.318,.005),
                        (-.580,.336,.004),(-.941,.336,.004),(-1.038,.332,.004),(-1.067,.309,.004),
                        (-1.094,.307,.004),(-1.270,.296,.004),(-1.350,.268,.006),(-1.364,.235,.010)]],.0028,INK)
        # Drop through the 28 mm gap between the two worktops, then pass
        # in front of the yellow desk's lower rail to the occupied outlet.
        _lead(m,'后排显示器连续落线',[[port,(-.096,.269,.074),(-.166,.290,.016),(-.304,.301,.007),
                    (-.392,.273,.006),(-.412,.257,-.011),(-.412,.244,-.131),(-.412,.108,-.539),
                    (-.412,-.133,-.743),(-.416,-.195,-.751),(-.429,-.230,-.750),(-.468,-.263,-.718),
                    (-.532,-.265,-.715)]],.003,INK)
        _lead(m,'后排墙插白线',[[(.034,port[1],port[2]),(.036,.280,.068),(.106,.260,.027),(.175,.193,.009),
                   (.296,.194,.006),(.366,.122,.005),(.408,.074,.007),(.416,.034,-.068),
                   (.422,.076,-.453),(.418,.108,-.653),(.417,.065,-.754),(.415,-.133,-.757),
                   (.420,-.295,-.756),(.416,-.334,-.736),(.382,-.355,-.650),(.379,-.355,-.526)]],.003,'c6c6b7')
        m.box('侧墙插头白壳',.386,-.355,-.526,.026,.024,.025,WHITE,.003)
    with m.component('info.back.plug-strip',kind='electrical'):
        with m.component('插排外壳轴',(4.218,4.759,FLOOR),-.22):
            m.box('落地白插排',0,0,.015,.326,.046,.030,WHITE,.005)
            for i in range(6):
                m.box('插排开关',-.137+i*.056,-.008,.031,.014,.014,.002,'c64f33' if i%2 else '484641',.001)
                m.box('插台黑孔',-.126+i*.056,.010,.031,.015,.014,.002,'555b5a',.001)
            m.box('插排黑色弯插头',.042,.010,.043,.029,.025,.025,BLACK,.004)
        # The cord hugs the floor between the desk feet and rear tiles.
        _lead(m,'电源排线',[[(4.061,4.794,.022),(4.025,4.802,.014),(3.922,4.915,.005),
                (3.852,5.159,.004),(3.844,5.332,.004),(3.836,5.375,.004),(3.815,5.386,.004),
                (3.741,5.386,.004),(3.186,5.386,.004),(2.744,5.386,.004),(2.640,5.386,.004),
                (2.453,5.386,.004),(1.976,5.386,.004),(1.883,5.386,.004),(1.842,5.379,.004),
                (1.828,5.336,.004),(1.829,5.057,.004),(1.854,4.900,.004),(1.879,4.838,.012),
                (1.889,4.816,.079),(1.883,4.816,.196),(1.877,4.816,.227)]],.0039,INK)


def _loose_furniture(m):
    _photo_desk(m)
    with m.component('info.side.equipment-desk',(4.833,3.545,FLOOR),-pi/2,kind='desk'):
        _panel_desk(m,.682,.749,c='木横ded6bb')
    with m.component('info.side.equipment-bag',(4.599,3.640,DESK),-pi/2,kind='bag'):
        m.bag(0,0,0,.253)
        m.wire('软包垂落的背带',[[(-.092,-.097,.031),(-.097,-.156,.008),(-.103,-.181,-.148),(-.083,-.149,-.274),(-.024,-.114,-.259)]],.011,INK)
    with m.component('info.side.hard-case',(4.899,3.469,DESK),-pi/2,kind='case'):
        m.box('竖放手提硬箱',0,0,.163,.288,.133,.326,BLACK,.023)
        m.box('硬箱前盖',0,-.071,.165,.259,.022,.296,'292e31',.011)
        m.boxes('保护防撞槽',[(s*.092,-.085,.165,.012,.012,.252) for s in (-1,1)],INK,.004)
        m.boxes('侧边锁扣',[(s*.109,-.049,.324,.036,.068,.029) for s in (-1,1)],'373c3d',.006)
        m.wire('硬箱方形提手',[[(-.061,.002,.307),(-.060,.001,.372),(-.038,.003,.382),(.041,.004,.382),(.059,.002,.369),(.062,.003,.308)]],.011,INK,False)
    with m.component('info.side.work-chair',(4.756,4.515,FLOOR),pi+.04,kind='chair'):
        m.chair(0,0,-.04,'2c3031',True)
        with m.component('办公椅网布面',(.0074,.1849,.810),-.04):
            for direction in (-1,1):
                m.wire('椅背斜纹',[[(-.181+j*.012,-.0082,-.183),
                                    (-.181+j*.012+direction*.012,-.0082,.180)]
                                   for j in range(1,30)],.00065,'4c5151',False)
    # Tuck the loose yellow chair into the right-hand mouse position to keep the side aisle open.
    with m.component('info.side.yellow-chair',(3.702,3.729,FLOOR),-.055,kind='chair'):
        _school_chair(m,'bf992c')
    with m.component('info.side.folding-chair',(4.919,2.847,FLOOR),-pi/2,kind='chair'):
        m.box('折叠椅黑座面',0,-.021,.427,.365,.349,.043,'2e3131',.012)
        with m.component('折叠椅弧背倾角',(0,.152,.692)) as back:
            back.rotation_euler.x=-.36
            outer=[(-.183,-.048),(-.147,-.059),(.146,-.059),(.183,-.045),
                   (.180,.036),(.149,.066),(-.148,.066),(-.182,.038)]
            inner=[(-.053,.004),(-.039,-.002),(.035,-.002),(.053,.003),
                   (.054,.019),(.041,.027),(-.039,.027),(-.054,.018)]
            verts=[(x,y,z) for y in (-.013,.013) for contour in (outer,inner) for x,z in contour]
            quads=[]
            for i in range(8):
                j=(i+1)%8
                quads.extend([(i,j,j+8,i+8),(16+i,24+i,24+j,16+j),(i,i+16,j+16,j),
                              (i+8,j+8,j+24,i+24)])
            m.mesh('带穿孔提手的黑椅背',verts,quads,'2b2d2d',.003)
        # The frame folds as two crossing chrome tubes on each side.
        for s in (-1,1):
            x=s*.159
            for p,q in [((x,-.189,.009),(x,.183,.745)),((x,.172,.010),(x,-.105,.458))]:
                m.rod('银色折叠椅管',p,q,.009,SILVER,sides=12)
                m.rod('胶脚',(p[0],p[1],0),(p[0],p[1],.022),.013,'3b3d3b',sides=10)
            m.rod('椅架铆合点',(x-s*.012,.014,.406),(x+s*.013,.014,.406),.019,'c0c3c2',sides=12)
    with m.component('info.side.low-cloth-stool',(4.919,2.360,FLOOR),-.012,kind='stool'):
        for x in (-.123,.123):
            for side in (-1,1):
                m.rod('矮折凳交叉撑管',(x,side*.125,.009),(x,-side*.119,.218),.007,'2a2d30',sides=10)
                m.rod('矮折凳塑胶脚垫',(x,side*.124,0),(x,side*.124,.012),.013,'303237',sides=10)
        for y in (-.119,.119):
            m.rod('矮折凳上沿座撑',(-.133,y,.225),(.133,y,.225),.008,'333941',sides=10)
        cloth=[(x*.027,y*.024,.219+.015*(abs(x)/5)**2+.010*(abs(y)/5)**2)
               for y in range(-5,6) for x in range(-5,6)]
        for j,col in enumerate(('a6b7c8','b8c8d5','9bacbb')):
            m.mesh('浅蓝矮布凳座面',cloth,[(u+v*11,u+v*11+1,u+(v+1)*11+1,u+(v+1)*11)
                      for u in range(10) for v in range(10) if (u*3+v*7+(u+v)//4)%5//2==j],col)
    with m.component('info.side.whiteboard',(5.144,2.182,FLOOR),-pi/2,kind='whiteboard'):
        with m.component('info.side.whiteboard-plane') as frame:
            frame.rotation_euler.x=-.115
            m.box('靠墙白板铝框',0,0,.423,.742,.026,.847,SILVER,.006)
            m.box('白板淡蓝釉面',0,-.014,.423,.711,.005,.817,'d7e1e6',.005)
            for x in (-.358,.358):
                for z in (.022,.825):
                    m.box('白板圆角护盖',x,-.012,z,.033,.016,.028,'6e7a80',.006)
    for i,(x,y,r) in enumerate([(2.260,4.684,.012),(3.338,4.520,-.034)]):
        with m.component(f'info.back.blue-stool-{i+1}',(x,y,FLOOR),r,kind='stool'):
            m.stool(0,0,'247cbb')


# DJI 0004 at 00:38. Each entry is the centre, width, height and clockwise
# tilt in the 1600 px reference image. Array order gives the photo crop index.
_PHOTOS = (
    (567,92,83,56,-2),(656,91,84,53,2),(896,81,91,61,5),
    (1004,75,90,58,2),(1099,70,95,58,11),(1222,65,99,62,-3),
    (426,143,78,56,4),(507,161,85,55,2),(608,155,86,58,-1),
    (714,152,88,57,-5),(832,148,92,59,25),(950,146,94,61,-3),
    (1054,138,97,60,-10),(1171,144,100,62,2),
    (448,229,82,56,4),(550,225,81,56,-2),(660,222,86,57,-2),
    (772,216,90,58,-5),(883,217,89,61,6),(990,255,65,94,1),
    (1122,264,97,62,0),(1207,231,67,89,-3),
    (230,319,97,81,5),(330,300,81,52,4),(445,296,80,57,3),
    (545,292,83,56,2),(628,287,84,60,2),(739,285,89,59,-5),
    (818,296,61,88,3),(899,311,65,90,5),(985,361,63,92,1),
    (1065,361,63,94,0),(1178,347,94,62,1),
    (312,380,78,53,5),(449,353,71,18,9),(389,362,76,54,6),
    (557,362,84,57,0),(655,358,83,55,5),(746,375,62,90,3),
    (809,382,78,52,2),(947,457,52,95,-9),(987,462,64,55,-1),
    (1073,463,96,62,2),(1196,450,84,116,1),(1321,426,99,64,4),
    (343,460,80,56,3),(490,422,75,53,0),(561,436,81,57,0),
    (657,435,85,59,0),(467,477,82,55,-6),(413,503,83,54,-3),
    (532,528,122,85,-6),(683,577,171,129,17),(666,536,87,61,8),
    (607,534,87,59,5),(754,491,92,68,6),(822,507,126,96,8),
    (877,489,94,59,-3),(869,424,91,60,7),(1114,557,98,123,3),
    (1000,566,124,84,11),(1237,555,97,65,-1),(1329,527,48,96,-4),
    (262,538,78,54,3),(557,633,59,91,8),(797,664,75,54,1),
    (1061,682,97,64,1),
)


def _pushpin(m,x,y,z,c,base):
    m.rod('图钉细杆',(x,base,z),(x,y-.004,z),.0011,SILVER,sides=6)
    m.rod('彩色图钉帽',(x,y-.003,z),(x,y-.008,z),.0048,c,top=.0038,sides=10)


def _photo_display(m):
    # The felt squares have staggered, interrupted outlines. The two single
    # grey tabs at the right are the link to the cork board, not a full grid.
    layout=(
        '......NNNNN.WWNNNNN....',
        '...WWWNNNBBBBWWWNNN....',
        '...BBBNNNWWWWWWWNNN....',
        '.B.BBBBWWBWWBBBNNN.....',
        'B.BBBWWWWNNBBBBNNN.....',
        'WBBNNWWWWNNBBBBNNN.....',
        '.WWWNNNNNNNBBWWWWWWW.W.',
        '.WWWNNNNBBWWWWWWWWWWW..',
        'BWWWNNNNBBBBWWWWWWW..W.',
        'B...NBBBB....NNN.N.....',
        '.......N...B...N.......',
    )
    shades={'N':'27377f','B':'4b68a9','W':'d6d8d2'}
    pitch=.094
    centres=[]
    with m.component('info.wall.photo-wall',(5.259,4.204,1.783),-pi/2,kind='display'):
        for shade,color in shades.items():
            cells=[((i-11)*pitch,-.007,(5-j)*pitch+.041,pitch-.0018,.014,pitch-.0018)
                   for j,row in enumerate(layout) for i,v in enumerate(row) if v==shade]
            centres.extend((x,z) for x,_,z,*_ in cells)
            m.boxes('拼接方形毡板',cells,color,.002)
        pins=['9f2d30','25364c','b9b8a5','966a38','daab36','355642']
        bounds=[]
        for i,(px,py,pw,ph,deg) in enumerate(_PHOTOS):
            # Approximate perspective rectification against the square felt
            # modules and sloping top edge of the tiled wainscot.
            k=.00181/(1+.000098*(px-180))
            u=(px-180)*k-1.067
            z=1.20+(682+.058*(px-180)-py)*k*.983-1.783
            w,h=pw*k,ph*k
            a=(deg-2)*pi/180
            dx=(w*abs(cos(a))+h*abs(sin(a)))/2+.002
            dz=(h*abs(cos(a))+w*abs(sin(a)))/2+.002
            # Apply each print on top of the prints beneath it. Do not let
            # coplanar thumbnails alternate when viewed from the window.
            layer=max((n+1 for x,t,b,d,n in bounds if abs(u-x)<dx+b and abs(z-t)<dz+d),default=0)
            bounds.append((u,z,dx,dz,layer))
            y=-.0146-layer*.0011
            edge=.003 if i in (2,10,21,40,50,51,58,60,61,62) else .0007
            m.box('冲印照片背纸',u,y,z,w+edge*2,.00065,h+edge*2,'ece9db',0,(0,a,0))
            m.pic('照片墙',u,y-.00045,z,w,h,(0,a,0),i)
            # Seat the shaft in felt even where a print spans two squares.
            px,pz=u+h*.43*sin(a),z+h*.43*cos(a)
            x,t=min(centres,key=lambda p:(p[0]-px)**2+(p[1]-pz)**2)
            margin=pitch/2-.005
            px=max(x-margin,min(x+margin,px))
            pz=max(t-margin,min(t+margin,pz))
            _pushpin(m,px,y-.00045,pz,pins[(i*5+i//4)%6],-.003)
        m.rod('墙裙上方旧钉孔',(-.303,-.0001,-.518),(-.303,-.001,-.518),.006,'5f5c52',sides=9)


def _paper(m,name,x,z,w,h,deg,layer,color,*,lines=0,ruled=False,lift=0,photo=None,pin=None,area=(0,0,1,1)):
    # Board layout measured in the 00:33 frame. The lower edges of pasted
    # notes turn out from the cork, especially the perforated page on the left.
    s=.00154
    u,v=(x-730)*s,(356-z)*s
    angle=deg*pi/180
    w,h=w*s,h*s
    y=-.024-.0034*layer
    def point(i,j,relief=0):
        px,pz=(i-.5)*w,(.5-j)*h
        curl=lift*max(0,(j-.76)/.24)**2*(.35+.65*i)
        return u+px*cos(angle)+pz*sin(angle),y-curl-relief,v-px*sin(angle)+pz*cos(angle)
    if lift:
        vs=[point(i,j/12) for j in range(13) for i in (0,1)]
        page=m.mesh(name,vs,[(a,a+2,a+3,a+1) for a in range(0,24,2)],color)
        page.modifiers.new('纸页厚度','SOLIDIFY').thickness=.00045
    else:
        m.box(name,u,y+.0003,v,w,.0006,h,color,0,(0,angle,0))
    if photo is not None:
        m.pic('照片墙',u,y-.0002,v,w-.006,h-.007,(0,angle,0),photo)
    if lines:
        # Handwritten lines are broken strokes only. No names, phone numbers
        # or personal notes from the source are transcribed.
        rng=Random(x*601+z)
        verts,faces=[],[]
        def stroke(a,t,b,d):
            k=len(verts)
            left,top,width,height=area
            verts.extend(point(left+i*width,top+j*height,.00023) for i,j in ((a,t),(a,t+d),(b,t+d),(b,t)))
            faces.append((k,k+1,k+2,k+3))
        for j in range(lines):
            t=.088+(.658 if lift else .81)*j/lines
            if ruled:
                stroke(.062,t,.968,.003)
                stroke(.019,t-.008,.041,.014)
            else:
                i=.075 if j%4 else .136
                end=rng.uniform(.51,.88) if j%4==3 else .93
                while i<end:
                    b=min(.957,i+rng.uniform(.008,.037))
                    stroke(i,t+rng.uniform(-.07,.07)/lines,b,rng.uniform(.12,.31)/lines)
                    i=b+rng.uniform(.004,.016)
        m.mesh('横线及装订孔' if ruled else '纸上深浅笔迹',verts,faces,'92999b' if ruled else '6d6962')
    if pin:
        px,py,pz=point(.49,.059)
        _pushpin(m,px,py,pz,pin,-.022)
    return u,y,v,w,h,angle


def _notice_board(m):
    # Board order, overlaps and pin positions from 00:33–00:35. A few paper
    # edges stand proud of the frame, with a clear margin to the window grille.
    with m.component('info.wall.notice-board',(5.259,2.448,1.594),-pi/2,kind='bulletin-board'):
        m.box('布告板背板',0,-.006,0,1.231,.012,.618,'7e5a37',.002)
        m.box('公告软木面',0,-.017,0,1.198,.010,.583,'967246',.001)
        for side in (-1,1):
            m.box('软木板横框',0,-.012,side*.300,1.232,.024,.019,'木横906338',.002)
            m.box('软木板竖框',side*.607,-.012,0,.018,.024,.585,'木竖906338',.002)
        blue='344677'
        gold='c6982d'
        maroon='932426'
        green='345944'
        grey='ada9a0'
        def paper(*args,**kwargs):
            return _paper(m,*args,**kwargs)
        # Lower tier, including the folded sheet slipping below the bottom rail.
        paper('旗后旧白纸',402,367,90,165,-4,0,'e6dfcb')
        paper('左下角旧通知',402,526,110,142,-4,1,'d6d1bf',lines=19,lift=.004)
        paper('横线信笺',494,497,119,159,0,2,'ebe7d6',lines=21,ruled=True,lift=.004)
        paper('二〇二六学年日程',613,455,182,129,-1,1,'d7d9df',lines=13)
        paper('短便条',615,418,48,48,-7,2,'eeeee8',lines=4,pin=grey,lift=.008)
        paper('右侧裁报',1055,519,89,173,3,1,'d9d3bc',lines=24,lift=.007)
        paper('折叠存档页',895,453,177,134,23,2,'d8d9dc',lines=11)
        paper('中部印刷通知',807,410,111,171,-31,3,'e2e0dc',lines=17)
        paper('装订横线纸',375,510,112,159,15,5,'d9d9d3',lines=22,ruled=True,pin=blue,lift=.019)
        paper('右上剪报',1016,313,149,38,-4,2,'dbd8ce',lines=4)
        paper('右侧斜插胶片',1063,478,48,95,-36,3,WHITE,photo=73)
        paper('右侧摇动相纸',1088,419,37,30,7,4,'a9c1ae',photo=72,pin=green)
        paper('右侧表格',969,427,139,93,1,4,'e3e1de',lines=10,ruled=True,lift=.009)
        paper('中间折页',754,414,138,191,10,5,'dddee1',lines=15,lift=.013)
        paper('右下部白色便笺',935,544,183,135,4,6,'e5e4e4',pin=gold,lift=.010,lines=5,area=(.24,.34,.55,.4))
        paper('折过的铅笔字通知',975,351,194,134,5,6,'ebe9e5',lift=.008,pin=grey,lines=3,area=(.09,.11,.82,.34))
        paper('折页浅色折痕',976,351,193,1,5,6.31,'d1d0ce')
        paper('折页骑缝',753,415,135,1,10,5.31,'bbbfc1')
        paper('团体照',487,455,95,67,-4,4,WHITE,photo=68,pin=green)
        paper('下垂的手写记录',549,544,120,151,-10,5,'e4deca',lines=14,lift=.022)
        paper('白边工作照',547,487,95,66,-1,6,WHITE,photo=69,pin=maroon)
        paper('摄像工作照',483,355,72,119,-3,2,'e1dcc8',photo=67,pin=grey)
        # Top edge. A card, two yellow sticky leaves and a two-page programme.
        paper('手绘涂鸦',558,193,59,34,-3,1,'f2eddc',lines=4,pin=gold)
        paper('活动证背卡',560,263,61,91,-1,1,'c2cad7',lines=3,pin=green,area=(.05,.77,.9,.23))
        paper('挂牌黑底',558,243,34,25,0,2,'26282b')
        for i in (-1,1):
            paper('证件小字',558+5*i,243,4,4,0,2.3,'aead9c')
        m.rod('证件轮廓',(-.264,-.0274,.136),(-.264,-.028,.136),.009,'525866',sides=14)
        m.box('证件衣领',-.264,-.0277,.122,.024,.0006,.009,'797f8b',.001)
        paper('活动工作证',553,350,51,77,2,2,'2e333e')
        paper('工作证窄白边',552,378,44,3,2,3,'b8b9c0')
        paper('工作证缩写横笔',545,341,15,2,2,2.32,'dfddd3')
        paper('工作证缩写竖笔',545,348,2,12,2,2.32,'dfddd3')
        paper('工作证号位',544,364,12,6,2,2.32,'969690')
        paper('便条角纸',597,350,60,43,-2,4,'e5dfcf',lines=5,pin=blue,lift=.004)
        paper('图钉手记',621,215,53,63,4,1,'dfdbce',lines=7)
        paper('运动会节目单',717,237,179,123,3,2,'aed3d1',pin=green)
        m.pic('运动会图记',.054,-.0311,.179,.105,.173,(0,pi/60,0))
        paper('节目单日程',699,239,60,105,3,3,'c3dedd',lines=11)
        for i in range(5):
            paper('节目单活动小图',649,187+i*23,32,18,(-6,6,-5,4,11)[i],3,WHITE,photo=74+i)
        paper('金黄便利贴',591,290,45,48,-2,4,'e7dd78',lines=5,lift=.003)
        paper('卷角黄便签',615,290,42,48,-8,6,'eee585',lines=5,lift=.022)
        paper('明信片衬纸',1000,232,96,68,8,1,'e5dbc1',lines=5,lift=.004)
        paper('拍立得',1001,224,77,58,3,3,'eeece2',photo=70,pin=green)
        paper('米色固定胶带',967,249,18,5,39,3.34,'dfd8be')
        paper('旧胶带角',428,401,16,6,-30,0.30,'ddd8be')
        paper('右上角竖版小相纸',1093,210,36,59,-4,3,WHITE,photo=71,pin=green)
        u,y,v,w,h,a=paper('珠海市招生委员会聘书',867,227,142,96,2,4,'a11b20',pin=gold)
        m.pic('招生委聘书',u,y-.0002,v,w-.001,h-.001,(0,a,0))
        # The white binding and five stars sit on the flag itself.
        paper('旗后斜放红纸',360,254,165,131,33,3,'8b191c')
        u,y,v,w,h,a=paper('公告栏国旗',434,237,186,132,1,5,'a32225')
        m.rod('布旗白边',(u-w/2,y-.002,v-h/2),(u-w/2,y-.002,v+h/2),.004,'d0b7a1',sides=10)
        for i,j,r,tilt in [(5,5,3,0),(10,2,1,.86),(12,4,1,.22),(12,7,1,-.28),(10,9,1,-.75)]:
            cx,cz=u+w*(i/30-.5),v+h*(.5-j/20)
            m.mesh('旗面五星',[(cx+w*r/30*(1 if k%2==0 else .382)*sin(k*pi/5+tilt),y-.00035,
                              cz+w*r/30*(1 if k%2==0 else .382)*cos(k*pi/5+tilt)) for k in range(10)],
                   [tuple(reversed(range(10)))],'e0b343')
        for dx,c in [(-.131,gold),(.132,grey)]:
            _pushpin(m,u+dx,y,v+.095,c,-.022)
        # A small grey round clip on the folded note and pink badge lanyard.
        m.rod('纸夹背针',(.113,-.022,-.005),(.113,-.043,-.005),.0016,SILVER,sides=8)
        m.rod('灰色圆形纸夹',(.113,-.04124,-.005),(.113,-.047,-.005),.021,'87857e',sides=22)
        for x in (.104,.122):
            m.rod('纸夹孔',(x,-.047,-.001),(x,-.048,-.001),.0035,'404242',sides=9)
        m.rod('挂扣销轴',(-.269,-.022,.051),(-.269,-.041,.051),.0026,'67363b',sides=8)
        m.box('粉色挂扣',-.269,-.0354,.050,.012,.009,.014,'a35761',.002)
        for s in (-1,1):
            m.rod('证件夹细脚',(-.269+s*.004,-.037,.054),(-.269+s*.009,-.037,.033),.0016,'b49ba1',sides=6)


def _wall_contents(m):
    # Board edges and AC positions are tied to the adjacent corners in
    # 00:36–00:44, 00:60, 01:08, 01:12 and 01:32.
    with m.component('info.wall.signatures',(3.581,5.405,2.060),kind='sign'):
        # Rectified 0004, 01:07.751. Keep the original margins and square pixels.
        width = 2.297
        m.box('无边白色签名板',0,0,0,width+.006,.014,width/2+.006,'e5e5e1',.002)
        m.pic('签名墙',0,-.0071,0,width,width/2)
    with m.component('info.wall.landscape',(3.499,.131,1.663),pi,kind='frame'):
        m.box('窗门之间的风景画框',0,0,0,.416,.035,.331,'736a5c',.003)
        m.box('白卡纸',0,-.018,0,.382,.004,.296,WHITE,.001)
        m.pic('蓝湖',0,-.021,0,.314,.211)
        m.box('灯开关',.062,-.010,-.237,.065,.030,.062,'e6e5df',.004)
        m.box('压板',.063,-.026,-.238,.049,.005,.039,'dadbd2',.001)
    _photo_display(m)
    _notice_board(m)
    with m.component('info.wall.ac',(1.895,4.612,2.957),pi/2,kind='air-conditioner'):
        m.box('空调外罩',0,0,0,1.064,.208,.286,'e2e2d9',.046)
        m.box('空调前盖',0,-.096,.027,1.013,.046,.206,'e6e5dc',.029,(-.11,0,0))
        m.box('出风深槽',0,-.109,-.081,.966,.027,.071,'424743',.012,(-.28,0,0))
        for j in range(3):
            m.box('出风叶片',0,-.127+j*.009,-.061-j*.017,.933,.036,.008,'c5c8bf',.002,(-.20,0,0))
        m.box('空调蓝色铭牌',.337,-.103,-.116,.084,.004,.023,'6483a2',.001)
    with m.component('info.wall.ac-line',(1.808,3.868,1.788),kind='conduit'):
        m.rod('墙洞套盖',(-.017,0,0),(.010,0,0),.057,'cecfc5',sides=26)
        m.rod('墙洞黑圈',(.010,0,0),(.013,0,0),.028,'565b51',sides=20)
        ps=[(.006,0,0),(.058,-.003,.041),(.061,-.014,.178),(.053,-.042,.371),(.051,-.054,.708),(.084,-.013,.928),(.100,.105,1.050),(.133,.232,1.102)]
        m.wire('泛黄的空调保温管',[ps],.025,'b2a171')
        # At 01:12 the exposed black cable disappears into the pipe wrap.
        m.wire('伴行黑电线',[[ps[-1],(.084,.104,1.135),(.053,-.058,1.076),
                            (.062,-.085,.983),(.064,-.071,.889),ps[4]]],.005,'333532')
    with m.component('info.wall.cctv',(2.118,.158,3.231),pi,kind='security-camera'):
        m.box('摄像头白色墙脚',0,.011,-.040,.075,.068,.102,'e0dfd8',.004)
        m.rod('摄像头撑臂',(0,-.016,-.064),(0,-.095,-.028),.012,'e3e2d8')
        m.box('黑色方形监控',0,-.103,.004,.081,.060,.061,'26292a',.010,(.26,0,-.10))
        m.rod('监控镜头',(0,-.133,.001),(0,-.139,.001),.014,'141c24',sides=20)
        m.rod('监控线入墙护口',(-.089,.045,-.074),(-.089,.038,-.074),.010,'c5c6bb',sides=14)
        m.wire('摄像头接线',[[(-.023,-.093,-.015),(-.037,-.070,-.085),(-.079,-.018,-.114),
                           (-.089,.016,-.089),(-.089,.045,-.074)]],.004,'d9d9cf')
    # A low-contrast field of small chips above the skirting behind the
    # folding table. The fragments are a flat surface treatment.
    with m.component('info.wall.paint-wear',(3.5,5.399,1.221),kind='overlay'):
        rng=Random(84)
        for n,c in enumerate(['e2e5df','e4e7e0','e7e9e3']):
            points,faces=[],[]
            for i in range(20):
                x=rng.uniform(-.73,.67)
                z=rng.uniform(.0,.180)*(.5+.5*(1-abs(x)))
                w=rng.uniform(.009,.105)
                h=rng.uniform(.004,.029)
                base=len(points)
                points.extend((x+w*cos(k*tau/7)*rng.uniform(.68,1.12),-.0001*n,z+h*sin(k*tau/7)*rng.uniform(.5,1.12)) for k in range(7))
                faces.append(tuple(range(base,base+7)))
            m.mesh('墙裙上沿的浅剥落',points,faces,c)
    # The surface outlets sit on top of the 35 mm raceway. Its inner faces
    # are at x=1.8285 and x=5.2215. Local -Y points into the room.
    right=[(2.02,.235),(2.41,.238),(2.53,.237),(2.65,.236),(3.69,.237),
           (3.82,.235),(3.94,.238),(4.67,.236),(4.578,.236),(4.486,.236)]
    left=[(4.816,.234),(3.619,.234),(3.711,.234),(3.803,.234),(4.719,.234)]
    for side,xplane,yaw,slots in [('side',5.2065,-pi/2,right),('left',1.8435,pi/2,left)]:
        for j,(y,z) in enumerate(slots):
            with m.component(f'info.wall.{side}-outlet-{j+1}',(xplane,y,z),yaw,kind='electrical'):
                m.box('白色明装电源插座',0,0,0,.091,.030,.077,'e2e5e0',.004)
                m.boxes('插孔',[(u,-.016,v,.004,.001,.011) for u,v in ((-.012,.017),(.012,.017),(-.010,-.013),(.010,-.013),(0,-.024))],'4f5351')
                if side=='left' and j==4:
                    m.box('天选墙插头',0,-.031,-.010,.033,.034,.030,INK,.004)
                elif side=='left' and j==3:
                    m.box('路由器墙插适配器',0,-.028,-.006,.037,.041,.060,BLACK,.004)
                elif side=='left':
                    m.box('左墙电源排插头' if j==0 else '主机墙插头',0,-.028,-.006,.030,.027,.026,INK,.004)
                    m.rod('插头尾套',(0,-.033,-.012),(0,-.040,-.028),.006,BLACK,top=.0045)


def build_information(m):
    m.layer('05 信息部｜窗边储物与高器材架')
    _tall_rack(m)
    _file_cabinet(m)
    _window_storage(m)
    _cleaning_corner(m)
    _equipment_bins(m)
    m.layer('06 信息部｜主工位与后排桌面')
    _main_desk(m)
    _furniture_back(m)
    _loose_furniture(m)
    m.layer('07 信息部｜墙面陈列与电器')
    _wall_contents(m)
