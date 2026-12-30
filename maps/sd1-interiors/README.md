# 尚德楼①一层 · 信息部与校团委办公室

两间办公室位于北廊东端。可以分别从走廊进入，也可以沿窗边从信息部穿过值班区走到团委长桌旁。下图左列为 [V1.59 原分区](https://github.com/revalue-o/zh1z-campus/raw/refs/tags/kits-e77de0d7-v1/sd1.zip)，右列为交稿分区按相同机位渲染的结果。预览假定维护者同意移除下列旧物件。

![信息部入口、后排工位、团委长桌和两室通道](previews/compare.webp)

## 分区改动

- 在共用网格 `尚德楼 ①` 的一层东端改门窗与隔墙，保留原楼板和楼梯。与其他楼层共用该对象，合入前需核对并行改动。
- 新增 328 个静态网格，含信息部器材架、工位、团委值班桌、荣誉柜、长桌与玻璃隔断。113 个装饰网格标为 `collision=visual-only`，包括线缆、防护网和部分墙面饰件。
- `04 申请删除` 中的 0345、0350 是与新灯位重叠的旧吊灯。0347–0349、0352–0354 是原教室课桌椅，0351 是原讲台、显示屏和绿板，保留它们会占用新工位与通道。0346 保留。请按[维护说明](../MAINTAINERS.md)逐件审核。
- 参照现场影像建模，尺寸按画面估算。照片、签名、校徽及证书内容用绘制的示意图替代，工作区不包含原始影像。

![机房器材架、双工位、团委值班桌与桌底接线](previews/interiors.webp)

## 生成与自检

使用 Blender 4.5 LTS、Python 3.10+ 和项目的 Node.js 环境。在仓库根目录执行以下命令。将上述原包保存为 `local/sd1.zip`，按 [SHA256SUMS](../SHA256SUMS) 核对。重复运行时请换用新的输出目录，分区转换会拒绝覆盖已有交稿文件。

```sh
export BLENDER="$(command -v blender)"  # 或填 Blender 可执行文件的绝对路径
SD=maps/sd1-interiors
KIT=local/sd1.zip
OUT=local/sd1-public
NAME=sd1-youth-league-information
run_blender() {
  "$BLENDER" -b --factory-startup --disable-autoexec --python-exit-code 1 "$@"
}
npm ci --prefix work
run_blender -P "$SD/rebuild_video_verified.py" -- --output "$OUT"
node work/test-interior-asset.cjs "$OUT/$NAME.glb"
run_blender "$OUT/$NAME.blend" -P "$SD/check_wiring.py"
run_blender -P "$SD/make_submission.py" -- --source "$OUT/$NAME.blend" --kit "$KIT" --output "$OUT/sd1-submission.blend"
python3 maps/zone.py check "$KIT" "$OUT/sd1-submission.blend"
run_blender -P "$SD/check_submission.py" -- --source "$OUT/$NAME.blend" --submission "$OUT/sd1-submission.blend"
run_blender "$OUT/sd1-submission.blend" -P "$SD/check_passage.py"
run_blender "$OUT/sd1-submission.blend" -P "$SD/export_walk.py" -- "$OUT/kit.glb"
node work/test-interior-walk.cjs "$OUT/kit.glb"
```

独立 GLB 内嵌贴图。`sd1-submission.blend` 使用分区允许的静态网格、`ClearPane` 和纯色材质，127 张图面用带 UV 的色块表示，近看细字和木纹会有差别。需要恢复贴图时，维护者可在 `zone.py merge` 通过后运行以下命令。脚本会核对候选文件与同目录的 `.merge.json`，另存一份供导出评审。

```sh
run_blender -P "$SD/restore_finishes.py" -- --source local/candidate.blend --output local/textured.blend
```

用 `review_delivery.py` 复核实际交稿文件。改用原包解压出的 `sd1.blend` 和另一个输出目录即可生成改前对照。

```sh
run_blender -P "$SD/review_delivery.py" -- --source "$OUT/sd1-submission.blend" --output "$OUT/after" \
  --views 01-corridor-information 02-corridor-youth 05-information-workstations 07-youth-long-table \
  08-youth-duty-stations 13-youth-under-desk 24-info-to-youth
```

## 通行范围

`check_passage.py` 在 Blender 中用 44 cm 方形截面沿 8 条路线扫掠。`test-interior-walk.cjs` 读取交稿楼体和新增网格，调用项目的 `surfaces.js`、`motor.js` 和 `player.json`，以直径 51 cm、高 1.34 m 的角色测试正向、偏移和斜向进出。测试还覆盖室内双向通行及实墙、固定门扇、窗玻璃和家具的阻挡。

下图来自本地 Web 校园加载分区改动后的键盘实走。进入团委后向左绕过长桌边的椅子即可继续深入。截图中的房间标签沿用原地图，发布地图时需同步检查房间归属与自动导航。此目录不会替换线上校园或修改角色参数。

![奶蛙进入信息部、穿过内通道、查看值班桌并走出团委](previews/walk.webp)

校园基底数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL 1.0。
