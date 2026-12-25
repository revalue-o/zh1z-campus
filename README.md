# 珠海一中 · 奶娃漫游（前后端解耦 · EdgeOne 边缘联机版）

用浏览器逛校园、换校服、骑扫帚、找同学踢球。本项目已完成**前后端彻底解耦重构**，专为**海外后端 + 腾讯云 EdgeOne 国际版（EdgeOne Pages / EdgeOne CDN）**面向国内低延迟访问优化：

- **前后端完全解耦**：
  - [`frontend/`](frontend)：纯静态边缘前端，支持直接托管至 **EdgeOne Pages** 或任意静态对象存储 + EdgeOne CDN，通过 [`config.js`](frontend/public/config.js) 或环境变量配置跨域/同域后端。
  - [`server/`](server)：零前端资源依赖的纯 **Node.js 高并发低延迟后端**（`TCP_NODELAY`、零拷贝预分配二进制帧、20m 空间网格 AOI、30Hz 权威足球物理与 WebRTC 信令中枢）。
- **校园模型 < 25 MB 压缩（11.61 MB / 11.07 MiB）**：
  - 原始 `155.36 MiB` GLB（旧版 `.glb.gz` 约 `31.95 MB`，超出 EdgeOne Pages 单文件 `25 MiB` 上限）经无损接缝顶点焊接、顶点缓存重排、八面体法线量化与 `EXT_meshopt_compression` 压缩为 **`11.61 MB`（`11.07 MiB`）** 静态包，保留全部 3,435 个场景节点、楼层剖视、仪容镜与三角网 BVH 碰撞精度，客户端 IndexedDB 直接持久化压缩包并流式解压。
- **WebRTC P2P 直连 + WebSocket 自动回退（WebRTC + WS Fallback）**：
  - 国内玩家之间优先通过国内低延迟 STUN（小米/腾讯/Cloudflare）建立 **无序不可靠 UDP DataChannel（`ordered: false, maxRetransmits: 0`）** 直传 ~28Hz 高频姿态，绕开海外服务器跨国往返与 TCP 队头阻塞；
  - 双方确认直连健康后，海外 Node 后端自动抑制该连接对的冗余 WS 移动广播（节省 80%+ 跨境下行带宽）；
  - 在 ICE 握手期间、对称型 NAT 打洞失败或 UDP 断流超时时，按单对连接**毫秒级自动无感回退至 Node 后端 WS 二进制中继**，同时房间名册、屏蔽词审核与足球物理保持服务端权威同步。
- **公共静态库走国内低延迟公共 CDN + 边缘自托管兜底**：
  - `three@0.174.0`、`three/addons/*` 与 `three-mesh-bvh@0.9.1` 从业务包外置，首屏内联启动器自动对国内可用公共 CDN（阿里云 `registry.npmmirror.com`、七牛 `cdn.staticfile.net`、`cdn.bootcdn.net`、`cdn.jsdmirror.com`）并发竞速并缓存最优源，同时内置同源 `./vendor`（由 EdgeOne 边缘节点 `immutable` 永久缓存）无感降级兜底，并行预拉取校园模型消除瀑布流等待。

## 珠海一中建模交流群

欢迎来聊校园建模、地图纠错和玩法开发。用 QQ 扫描下方二维码，或搜索群号 **`1134964794`** 加入。

<a href="docs/qq-group.jpg"><img src="docs/qq-group.jpg" alt="珠海一中建模交流群 QQ 群二维码，群号 1134964794" width="320"></a>

---

## 本地快速启动（仅需 Node.js 22+）

已彻底移除运行时 Python 依赖，本地构建、模型压缩、服务与压测全部统一为 **Node.js 22+**（仅 [`maps/`](maps/README.md) 保留供 Blender 4.5 离线建模协作使用的独立脚本）。

1. 安装 [Git](https://git-scm.com/) 与 [Node.js 22 或更高版本](https://nodejs.org/)。
2. 克隆仓库（支持浅克隆，构建脚本在缺少本地标签时会自动从 Git 或 HTTPS 镜像获取并校验 `assets/map.lock.json` 锁定的地图快照）：

```sh
git clone https://github.com/mdkrain/zh1z-campus.git
cd zh1z-campus
npm install
```

3. **Windows 双击 [`start.cmd`](start.cmd)**，或在根目录运行：

```sh
npm start
```

启动器会自动完成地图校验与 `< 12 MB` Meshopt 模型压缩，分别启动：
- **静态边缘模拟前端**：`http://127.0.0.1:18784/`
- **独立 Node 联机后端**：`ws://127.0.0.1:18785/campus/live`（健康检查：`http://127.0.0.1:18785/healthz`）

---

## EdgeOne 国际版 + 海外 Node 后端部署指南

### 1. 部署海外 Node 后端（`server/`，专为 `< 1 vCPU` 低配服务器优化）

`server/` 采用**纯单线程异步非阻塞 libuv 事件循环模型**：
- **零同步 I/O**：运行期热加载屏蔽词与封禁表全部基于 `fs.promises.stat`（`mtimeMs` 变更检测）异步读取，绝不阻塞事件循环；
- **空房 `0.00%` CPU 自动休眠与动态变频**：无人在线时完全停止定时器（保留突发实例 100% CPU 积分），有人在线但无人踢球时以 `10Hz` 低频同步，仅当玩家靠近足球场时自动切换至 `30Hz` 物理步进；
- **预分配内存块单次拷贝**：关闭 WebSocket `perMessageDeflate`（256 并发内存占用仅 ~45–60 MB RSS），启用 `TCP_NODELAY`，采用整数空间网格键与预分配连续二进制缓冲。

可直接裸机运行、通过 [`server/Dockerfile`](server/Dockerfile) 容器化部署，或配合 **1Panel OpenResty 使用 [`server/docker-compose.yml`](server/docker-compose.yml) 监听 Unix Domain Socket**（零端口暴露、零 TCP 回环栈开销）：

```sh
# 方式 A：1Panel + Unix Socket 容器化部署（宿主机 /opt/1panel/www/run/zh1z-campus/live.sock -> OpenResty 容器内 /www/run/zh1z-campus/live.sock）
cd server
docker compose up -d --build

# 方式 B：裸机 TCP 监听（限制堆内存 128-192 MB，适合 0.25–0.5 vCPU 微型海外实例）
cd server
npm install --omit=dev
NODE_OPTIONS="--max-old-space-size=128" \
CAMPUS_HOST=127.0.0.1 \
CAMPUS_PORT=18785 \
CAMPUS_ORIGINS="https://*.edgeone.app,https://*.pages.edgeone.ai,https://campus.your-domain.com" \
CAMPUS_FOOTBALL=1 \
npm start
```

- **TLS / 反向代理**：可通过 Nginx / Caddy 终结 `wss://live.your-domain.com/campus/live` 反代至 `127.0.0.1:18785`，或将海外源站挂载在 EdgeOne 站点加速下，按路径 `/campus/live` 回源 WebSocket。
- **真实客户端 IP 与单核负载探针**：后端原生优先识别 EdgeOne 回源头 `EO-Connecting-IP`；访问 `/healthz` 可实时查看 `hibernating`、`cpuTotalMs` 与 `rssMB`。
- **自定义 STUN/TURN**：默认下发国内低延迟 STUN（`stun.miwifi.com`、`stun.qq.com`、`stun.cloudflare.com`）；如需穿透极端双侧对称 NAT，可通过环境变量 `CAMPUS_ICE_SERVERS` JSON 注入自建 `coturn` 凭据。

### 2. 部署静态前端至 EdgeOne 国际版（控制台直连 Git 或 GitHub Actions CLI）

仓库根目录已内置 [`edgeone.json`](edgeone.json)、[`scripts/eo-build.mjs`](scripts/eo-build.mjs) 及 GitHub Actions 工作流（[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 与 [`.github/workflows/deploy-edgeone.yml`](.github/workflows/deploy-edgeone.yml)）：

- **方式一：EdgeOne Pages 控制台直连 GitHub 仓库 `mdkrain/zh1z-campus`**
  1. 在 EdgeOne 国际版控制台新建 Pages 项目并关联 `mdkrain/zh1z-campus`；
  2. 根目录 [`edgeone.json`](edgeone.json) 会自动配置构建命令 `npm run eo:build` 与输出目录 `frontend/dist`；
  3. 如前后端跨域分离，在 EdgeOne Pages 环境变量中添加 `CAMPUS_WS_URL=wss://live.your-domain.com/campus/live` 即可自动注入运行时配置与 `<link rel="preconnect">`。
- **方式二：GitHub Actions 自动测试并推送至 EdgeOne Pages**
  1. 在 GitHub Fork 仓库 **Settings → Secrets and variables → Actions** 中添加：
     - Secret `EDGEONE_API_TOKEN`：EdgeOne API 令牌；
     - Variable `CAMPUS_WS_URL`（可选）：海外 Node 后端 `wss://` 地址；
     - Variable `EDGEONE_PROJECT_NAME`（可选，默认 `zh1z-campus`）；
  2. 推送到 `main` 分支（或手动触发 `Deploy Frontend to EdgeOne Pages` 工作流）即可自动缓存压缩模型、校验 `< 25 MB` 并通过 `npm run eo:deploy` 发布到 EdgeOne。
- **方式三：本地命令行一键构建与部署**

```sh
# 仅执行 EdgeOne 静态构建并生成 config.js（验证所有产物 < 25 MB）
CAMPUS_WS_URL="wss://live.your-domain.com/campus/live" npm run eo:build

# 构建并通过 EdgeOne CLI 直接部署
EDGEONE_API_TOKEN="你的Token" EDGEONE_PROJECT_NAME="zh1z-campus" npm run eo:deploy
```

构建产物位于 `frontend/dist/`（内含 [`_headers`](frontend/scripts/build.mjs) 与 [`frontend/edgeone.json`](frontend/edgeone.json)）：
- `campus-<hash>.bin`（**11.07 MiB / 11.61 MB**，严格 `< 25 MB`）：`Cache-Control: public, max-age=31536000, immutable`
- `tour-<hash>.js` 与 `vendor/**`：`Cache-Control: public, max-age=31536000, immutable`
- `config.js` 与 `index.html`：支持边缘短缓存 + `stale-while-revalidate`，部署后可直接编辑 `dist/config.js` 中的 `wsUrl`、`cdn`（`"auto"` | `"local"`）、`rtcEnabled`、`iceServers` 而无需重新打包。

---

## 常用命令与回归验证

| 操作 | 命令 |
| --- | --- |
| 仅压缩生成 `< 25 MB` Meshopt 校园模型 | `npm run build:model` |
| 仅构建静态前端产物（`frontend/dist`） | `npm run build:web` |
| 启动本地前后端联调（不自动弹浏览器） | `node scripts/dev.mjs --no-open` |
| 全量构建 + 地图锚点 + 足球物理 + WebRTC/WS 协议测试 | `npm test` |
| 256 并发客户端 + AOI 分区 + p95 延迟压力测试 | `npm run test:load` |
| Chrome 桌面+手机双端 WebRTC 直连与 WS 回退 E2E 测试 | `npm run test:e2e` |

### 项目结构

| 目录 | 用途 |
| --- | --- |
| [`frontend/src`](frontend/src) | 漫游主程序 `viewer.js`、WebRTC P2P 网格 `rtc-mesh.js`、联机同步 `live.js`、流式缓存 `map-cache.js`、运行时配置 `config.js` 等 |
| [`frontend/scripts`](frontend/scripts) | Meshopt 模型压缩器 `compress-model.mjs`、地图导出校验 `map-export.mjs`、EdgeOne 静态构建器 `build.mjs` |
| [`frontend/public`](frontend/public) | 运行时热配置模板 `config.js` |
| [`server/src`](server/src) | Node 高并发入口 `index.mjs`、房间与 WebRTC 信令/回退协调 `room.mjs`、权威足球引擎 `football.mjs`、屏蔽词过滤 `moderation.mjs` |
| [`tests`](tests) | Node 地图/模型体积测试、足球单测、协议与 WebRTC 回退测试、256 连接压测与 Playwright 浏览器联机测试 |
| [`assets`](assets) | 地图清单 `campus.map.json` 与原始快照锁文件 `map.lock.json` |
| [`maps`](maps) | Blender 4.5 分区建模协作工具与说明 |

## 许可与署名

本项目原创代码使用 [MIT License](LICENSE)。校园底图数据来自 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，适用 ODbL 1.0。Three.js、three-mesh-bvh 与 meshoptimizer 的许可随构建产物保留。
