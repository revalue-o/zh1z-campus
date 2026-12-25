
# 珠海一中 · 奶娃漫游


用浏览器逛校园、换校服、找同学踢球。这是基于网页 V3.2.0 地图和骑乘玩法整理的协作版，包含 Three.js 前端、校园地图快照和 Node.js 联机房间。校园根据公开地理数据和照片推绘，室内布局和尺度包含估算。

## 珠海一中建模交流群

欢迎来聊校园建模、地图纠错和玩法开发。用 QQ 扫描下方二维码，或搜索群号 **`1134964794`** 加入。

<a href="docs/qq-group.jpg"><img src="docs/qq-group.jpg" alt="珠海一中建模交流群 QQ 群二维码，群号 1134964794" width="320"></a>


# 以下为100%AI生成，如果要协作建议进群直接群内沟通
## 一起建地图

只想建模？从 [分区下载表](maps/README.md) 选一个地点，解压后用 Blender 4.5 LTS 打开。首批有艺体楼七楼、孔雀园、博物馆等 9 区。无需安装 Git 或启动游戏。

先在 [Issues](https://github.com/revalue-o/zh1z-campus/issues) 或上方 QQ 群认领，完成后按[交稿说明](maps/GUIDE.md)提交局部工程、截图和改动清单。

## 第一次运行

先安装 [Git](https://git-scm.com/) 和 [Node.js 22 或更新版本](https://nodejs.org/)（含 npm）。无需 Blender、Python、单独的游戏客户端或服务器账号。

克隆仓库并安装依赖：

```sh
git clone https://github.com/mdkrain/zh1z-campus.git
cd zh1z-campus
npm install
```

**Windows 双击 [start.cmd](start.cmd)**，或在项目根目录执行以下命令：

```sh
npm start
```

首次启动会获取地图快照、核对摘要、压缩打包前端并打开 [本地校园](http://127.0.0.1:18784/)。后续在依赖和快照没有变化时可离线重启。关闭终端或按 Ctrl+C 停止。首次运行的窗口请保持打开。

## 怎么试玩

V3.2.0 新增联机骑扫帚。地图同步至 `676862225e`，可直接体验[耕读园](http://127.0.0.1:18784/#garden)、[高三楼藤廊](http://127.0.0.1:18784/#senior)、[图书馆连廊](http://127.0.0.1:18784/#portico)、[梦想剧场](http://127.0.0.1:18784/#theater)、[校医室](http://127.0.0.1:18784/#clinic)和[门楼阳台](http://127.0.0.1:18784/#dormDeck)。

V3.1.0 更新了[阶梯教室](http://127.0.0.1:18784/#lectureNorth)、[二层连廊](http://127.0.0.1:18784/#lectureBridge)、[田径场](http://127.0.0.1:18784/#fieldStage)和[办公室](http://127.0.0.1:18784/#walk=office)，并修正了五栋楼的门窗朝向。

V2.11 更新了男生宿舍内院、回转梯和卫浴区域，调整了二饭堂正门与二楼外廊，并修正了楼梯间楼层数字的镜像问题。启动后可直接查看[宿舍内院](http://127.0.0.1:18784/#quad)、[回转梯](http://127.0.0.1:18784/#quadstairs)、[洗手台](http://127.0.0.1:18784/#quadwash)、[二饭堂正门](http://127.0.0.1:18784/#diningGate)和[二楼外廊](http://127.0.0.1:18784/#diningGallery)。手机端的「快速传送」在顶部「聊天」旁。

- **两人同场**　在同一台电脑再打开一个标签页，两个标签页都会显示 2 人在线。本地启动时房间仅监听本机，聊天和动作不会发送到正式服。
- **漫游**　WASD 移动，空格跳跃，Alt 切换沉浸模式，按住 E 大笑。手机横屏布局可用浏览器的移动设备模拟功能检查。
- **骑扫帚**　步行时按 F 骑上或收起。WASD 移动，空格上升，E 下降，Shift 加速，松开悬停。手机点「扫帚」，按住升降键控制高度，摇杆推满加速。落地后可以继续大笑和踢球。
- **踢球**　进入[足球场](http://127.0.0.1:18784/#football)，靠近足球，轻点 Q 短传或按住蓄力，松开射门。中圈白球计分。
- **传送**　试试[天文台](http://127.0.0.1:18784/#lookout)、[艺体楼](http://127.0.0.1:18784/#badminton)和[三拱门顶上](http://127.0.0.1:18784/#archTop)。
- **本地版差异**　示例音效由浏览器合成，词表仅含测试样例。没有打赏、私人网盘、访问统计、正式服反馈和运维配置。

## 改完怎么检查

| 操作 | 命令 |
| --- | --- |
| 重新打包前端，已打开的页面手动刷新 | `npm run build` |
| 启动本地服务但不自动打开浏览器 | `node scripts/dev.mjs --no-open` |
| 检查地图、移动、足球、外观、聊天和联机协议 | `npm test` |
| 在已安装的 Chrome 中模拟桌面和手机双人联机 | 先关闭本地房间，再运行 `npm run test:e2e` |
| 可选的本机 256 连接压力测试 | `npm run test:load` |

修改后端代码后请关闭旧房间并重启。本地网页和 WebSocket 使用本机 18784、18785 端口。端口占用时先确认是否已有窗口运行。依赖损坏时可在关闭房间后重新运行 `npm ci`，再启动本项目。

### 项目结构

| 目录 | 用途 |
| --- | --- |
| [frontend](frontend) | 前端入口 `viewer.js`、角色 `frog.js`、相机 `follow.js`、运动 `motor.js`、足球 `football.js`、手机 `mobile.js`、联机与地图构建脚本 |
| [server](server) | Node 联机房间、足球物理和词表过滤 |
| [assets](assets) | 地图清单和压缩包锁文件 |
| [tests](tests) | 地图、足球、协议、压测与浏览器联机回归测试 |
| output、frontend/dist | 自动生成的地图缓存与前端构建产物，不提交 |

### 地图版本

当前模型 SHA-256 前缀为 `fffea98764ad63f8`。协作版统一以 LF 计算文本摘要，原网页修订号 `676862225e` 对应本仓库 `e2578ae978`，几何、纹理和 31 个地标相同。

[map.lock.json](assets/map.lock.json) 固定一个独立 Git 标签，标签提交中仅含压缩模型。首次使用时构建脚本自动拉取该标签（或匹配的快照）并压缩缓存到 `output/`，后续优先读取本地缓存。无需把模型提交到 main。

`output/` 是可重建的缓存，构建时会恢复锁定模型。请将自己的模型工程保存在其他目录。修改地图相关 JSON 或 `campus.js` 时，先运行 `node frontend/scripts/map-export.mjs`，比较 `output/campus.map.json` 与 `assets/campus.map.json`，确认地标和版本变化符合预期再更新仓库清单。请勿为绕过校验直接修改摘要。

## 许可与署名

本项目原创代码使用 [MIT License](LICENSE)。校园底图数据来自 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，适用 ODbL 1.0。地图标签保留数据来源。Three.js、three-mesh-bvh 和 meshoptimizer 的许可随构建产物保留。第三方数据、素材和外部参考页面保留各自适用的许可。
