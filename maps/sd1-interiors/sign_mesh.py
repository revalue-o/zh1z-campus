"""Retain the lettering of packed picture planes in the color-only SD1 kit."""
import numpy as np


# Keep the fine type on the facade. A thumbnail on the wall occupies only
# a few centimetres. The full atlas UVs survive in both cases.
RESOLUTION = {'照片墙': 24, '校园': 48, '蓝湖': 136, '运动会图记': 116, '签名墙': 2304, '文稿': 70,
              '奖状': 126, '荣誉证书': 126, '荣誉奖牌': 126, '制度': 178,
              '信息部门牌': 348, '一中校徽': 272, '团委门牌': 404, '蓝色校训牌': 320}


def _reduce(image, width, height):
    """Area average over integer pixel boundaries, including the last row."""
    def resize_axis(data, size, axis):
        edges = np.rint(np.linspace(0, data.shape[axis], size + 1)).astype(int)
        sums = np.add.reduceat(data, edges[:-1], axis=axis)
        shape = [1, 1, 1]
        shape[axis] = size
        return sums / np.diff(edges).reshape(shape)
    return resize_axis(resize_axis(image, width, 1), height, 0)


def _palette(rgb, label):
    # Signs have a solid field. Keep ink even when a thin stroke covers only
    # a fraction of a cell. Use several tones for the miniature photographs.
    if label == '一中校徽':
        # Separate the red emblem and black lettering on the white field.
        red = rgb[(rgb[..., 0] - rgb[..., 1]) > .65]
        ink = rgb[rgb.max(axis=2) < .24]
        return np.array([rgb[0, 0], red.mean(axis=0), ink.mean(axis=0)])
    if label == '签名墙':
        # Preserve ink gradations on the ID wall. Match the source's pixel grid
        # as closely as possible within the static-mesh kit's vertex budget.
        return np.array([np.median(rgb[::10,::10], axis=(0,1)), (.08,.08,.10),
                         (.15,.19,.35), (.28,.28,.28), (.51,.51,.51), (.73,.73,.73),
                         (.20,.15,.12), (.43,.33,.28), (.55,.55,.66)])
    if label not in ('照片墙', '校园', '蓝湖', '运动会图记'):
        base = rgb[0, 0]
        distance = ((rgb - base) ** 2).sum(axis=2)
        ink = rgb[distance > .85 * distance.max()].mean(axis=0)
        return np.array([base, ink])
    samples = rgb[::3, ::3].reshape(-1, 3)
    colors = [samples.mean(axis=0)]
    errors = np.full(len(samples), np.inf)
    for _ in range(23):
        errors = np.minimum(errors, ((samples - colors[-1]) ** 2).sum(axis=1))
        colors.append(samples[errors.argmax()])
    # Balance the palette around the colours present in this atlas instead of
    # assigning all neutral tones to a single farthest-point sample.
    colors = np.array(colors)
    for _ in range(3):
        ids = ((samples[:,None,:] - colors)**2).sum(axis=2).argmin(axis=1)
        for k in np.unique(ids):
            colors[k] = samples[ids == k].mean(axis=0)
    return colors


def _rectangles(grid):
    """Coalesce matching horizontal runs. Each point belongs to one face."""
    active = {}
    for y, row in enumerate(grid):
        ends = np.flatnonzero(row[1:] != row[:-1]) + 1
        nxt = {}
        x = 0
        for end in [*ends, len(row)]:
            key = (x, int(end), int(row[x]))
            nxt[key] = active.pop(key, y)
            x = int(end)
        for (x0, x1, k), start in active.items():
            yield x0, start, x1, y, k
        active = nxt
    for (x0, x1, k), start in active.items():
        yield x0, start, x1, len(grid), k


class Sign:
    def __init__(self, material, label):
        image, = (n.image for n in material.node_tree.nodes if n.type == 'TEX_IMAGE')
        if image.colorspace_settings.name != 'sRGB' or not image.packed_file:
            raise ValueError(f'{label} 必须内嵌 sRGB 图像')
        width, height = image.size
        pixels = np.empty(width * height * 4, np.float32)
        image.pixels.foreach_get(pixels)
        self.rgb = pixels.reshape(height, width, 4)[:, :, :3]
        self.label = label
        self.palette = _palette(self.rgb, label)
        self.swatches = {}
        for index, rgb in enumerate(self.palette):
            linear = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
            self.swatches[f'@{label}_{index:02}'] = (*linear.tolist(), 1.)
        self.cache = {}

    def raster(self, uv):
        if uv in self.cache:
            return self.cache[uv]
        u0, v0, u1, v1 = uv
        h, w = self.rgb.shape[:2]
        tile = self.rgb[round(v0*h):round(v1*h), round(u0*w):round(u1*w)]
        h, w = tile.shape[:2]
        scale = min(1, RESOLUTION.get(self.label, 224) / max(h, w))
        width, height = round(w*scale), round(h*scale)
        sampled = tile if scale == 1 else _reduce(tile, width, height)
        # Bound peak working memory for the full-resolution signature panel.
        grid = np.empty((height, width), dtype=np.uint8)
        for y in range(0, height, 64):
            strip = sampled[y:y+64, :, None, :]
            distances = ((strip - self.palette) ** 2).sum(axis=3)
            if len(self.palette) <= 3:
                distances[:, :, 0] *= 8
            grid[y:y+64] = distances.argmin(axis=2)
        if grid.min() == grid.max():
            raise ValueError(f'{self.label} 转换后图案为空')
        result = [(x0/width, y0/height, x1/width, y1/height, f'@{self.label}_{index:02}')
                  for x0, y0, x1, y1, index in _rectangles(grid)]
        self.cache[uv] = result
        return result
