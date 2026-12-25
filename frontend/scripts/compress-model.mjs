import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'output');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function writeAtomic(targetPath, data) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (fs.existsSync(targetPath) && sha256(fs.readFileSync(targetPath)) === sha256(data)) {
    return;
  }
  const tmp = `${targetPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, targetPath);
}

export async function restoreRawModelAsync() {
  fs.mkdirSync(OUT, { recursive: true });
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/map.lock.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/campus.map.json'), 'utf8'));

  const cachedGz = path.join(OUT, 'campus.glb.gz');
  const cachedRaw = path.join(OUT, 'campus.glb');

  if (fs.existsSync(cachedRaw)) {
    const raw = fs.readFileSync(cachedRaw);
    if (sha256(raw) === manifest.sha256) return raw;
  }

  let packed = null;
  if (fs.existsSync(cachedGz)) {
    const candidate = fs.readFileSync(cachedGz);
    if (candidate.length === lock.bytes && sha256(candidate) === lock.sha256) {
      packed = candidate;
    }
  }

  const ref = `refs/tags/${lock.tag}`;
  if (!packed && fs.existsSync(path.join(ROOT, '.git'))) {
    let hasTag = false;
    try {
      execFileSync('git', ['show-ref', '--verify', '--quiet', ref], { cwd: ROOT });
      hasTag = true;
    } catch {
      for (const remote of ['origin', 'upstream']) {
        try {
          console.log(`正在从 git ${remote} 获取地图快照标签 (${lock.tag})…`);
          execFileSync('git', ['fetch', '--depth=1', '--no-tags', remote, `${ref}:${ref}`], {
            cwd: ROOT,
            stdio: 'pipe'
          });
          hasTag = true;
          break;
        } catch {}
      }
    }
    if (hasTag) {
      try {
        packed = execFileSync('git', ['cat-file', 'blob', `${ref}:${lock.archive}`], {
          cwd: ROOT,
          maxBuffer: 128 * 1024 * 1024
        });
      } catch {}
    }
  }

  // Fallback for EdgeOne Pages shallow/tarball cloud builds or fresh forks without pushed tags
  if (!packed) {
    const mirrorUrls = [
      `https://raw.githubusercontent.com/mdkrain/zh1z-campus/refs/tags/${lock.tag}/${lock.archive}`,
      `https://raw.githubusercontent.com/revalue-o/zh1z-campus/refs/tags/${lock.tag}/${lock.archive}`,
      `https://ghfast.top/https://raw.githubusercontent.com/revalue-o/zh1z-campus/refs/tags/${lock.tag}/${lock.archive}`
    ];
    for (const url of mirrorUrls) {
      try {
        console.log(`正在通过 HTTPS 拉取地图快照: ${url} …`);
        const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === lock.bytes && sha256(buf) === lock.sha256) {
          packed = buf;
          break;
        }
      } catch {}
    }
  }

  if (!packed || packed.length !== lock.bytes || sha256(packed) !== lock.sha256) {
    throw new Error(
      `无法获取或校验地图快照 (${lock.tag})，请确认网络或运行 git push origin ${lock.tag}`
    );
  }
  const raw = zlib.gunzipSync(packed);
  if (sha256(raw) !== manifest.sha256) {
    throw new Error('解压后的校园模型与 assets/campus.map.json 摘要不符');
  }
  writeAtomic(cachedGz, packed);
  writeAtomic(cachedRaw, raw);
  return raw;
}

export function restoreRawModel() {
  const cachedRaw = path.join(OUT, 'campus.glb');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/campus.map.json'), 'utf8'));
  if (fs.existsSync(cachedRaw)) {
    const raw = fs.readFileSync(cachedRaw);
    if (sha256(raw) === manifest.sha256) return raw;
  }
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/map.lock.json'), 'utf8'));
  const cachedGz = path.join(OUT, 'campus.glb.gz');
  let packed = null;
  if (fs.existsSync(cachedGz)) {
    const candidate = fs.readFileSync(cachedGz);
    if (candidate.length === lock.bytes && sha256(candidate) === lock.sha256) packed = candidate;
  }
  if (!packed) {
    const ref = `refs/tags/${lock.tag}`;
    packed = execFileSync('git', ['cat-file', 'blob', `${ref}:${lock.archive}`], {
      cwd: ROOT,
      maxBuffer: 128 * 1024 * 1024
    });
  }
  const raw = zlib.gunzipSync(packed);
  if (sha256(raw) !== manifest.sha256) throw new Error('地图摘要不符');
  writeAtomic(cachedGz, packed);
  writeAtomic(cachedRaw, raw);
  return raw;
}

const COMPONENT_BYTES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4  // FLOAT
};

const TYPE_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
};

function readAccessorBytes(gltf, bin, accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const elemSize = COMPONENT_BYTES[acc.componentType] * TYPE_COMPONENTS[acc.type];
  const stride = bv.byteStride || elemSize;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Uint8Array(acc.count * elemSize);
  if (stride === elemSize) {
    out.set(bin.subarray(baseOffset, baseOffset + acc.count * elemSize));
  } else {
    for (let i = 0; i < acc.count; i++) {
      const src = baseOffset + i * stride;
      out.set(bin.subarray(src, src + elemSize), i * elemSize);
    }
  }
  return { acc, elemSize, bytes: out };
}

function readIndices32(gltf, bin, accessorIndex) {
  const { acc, bytes } = readAccessorBytes(gltf, bin, accessorIndex);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint32Array(acc.count);
  if (acc.componentType === 5125) {
    for (let i = 0; i < acc.count; i++) out[i] = view.getUint32(i * 4, true);
  } else if (acc.componentType === 5123) {
    for (let i = 0; i < acc.count; i++) out[i] = view.getUint16(i * 2, true);
  } else if (acc.componentType === 5121) {
    for (let i = 0; i < acc.count; i++) out[i] = view.getUint8(i);
  } else {
    throw new Error(`Unsupported index componentType: ${acc.componentType}`);
  }
  return out;
}

function weldPrimitiveVertices(indices, attrList, vertexCount) {
  // Snap sub-0.05mm float jitter for exact seam welding while keeping real values.
  const posEntry = attrList.find((a) => a.semantic === 'POSITION');
  const normEntry = attrList.find((a) => a.semantic === 'NORMAL');
  const uvEntry = attrList.find((a) => a.semantic === 'TEXCOORD_0');

  const posF = posEntry?.acc.componentType === 5126
    ? new Float32Array(posEntry.bytes.buffer, posEntry.bytes.byteOffset, vertexCount * 3)
    : null;
  const normF = normEntry?.acc.componentType === 5126
    ? new Float32Array(normEntry.bytes.buffer, normEntry.bytes.byteOffset, vertexCount * 3)
    : null;
  const uvF = uvEntry?.acc.componentType === 5126 && uvEntry.acc.type === 'VEC2'
    ? new Float32Array(uvEntry.bytes.buffer, uvEntry.bytes.byteOffset, vertexCount * 2)
    : null;

  const otherAttrs = attrList.filter(
    (a) => a !== posEntry && a !== normEntry && a !== uvEntry
  );

  const map = new Map();
  const oldToNew = new Uint32Array(vertexCount);
  const keepIndices = [];

  for (let v = 0; v < vertexCount; v++) {
    let key = '';
    if (posF) {
      const p = v * 3;
      key += `${Math.round(posF[p] * 20000)},${Math.round(posF[p + 1] * 20000)},${Math.round(posF[p + 2] * 20000)}`;
    }
    if (normF) {
      const n = v * 3;
      key += `|${Math.round(normF[n] * 4000)},${Math.round(normF[n + 1] * 4000)},${Math.round(normF[n + 2] * 4000)}`;
    }
    if (uvF) {
      const u = v * 2;
      key += `|${Math.round(uvF[u] * 32768)},${Math.round(uvF[u + 1] * 32768)}`;
    }
    for (const oa of otherAttrs) {
      const slice = oa.bytes.subarray(v * oa.elemSize, (v + 1) * oa.elemSize);
      key += `|${Buffer.from(slice).toString('hex')}`;
    }

    let mapped = map.get(key);
    if (mapped === undefined) {
      mapped = keepIndices.length;
      map.set(key, mapped);
      keepIndices.push(v);
    }
    oldToNew[v] = mapped;
  }

  const weldedIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    weldedIndices[i] = oldToNew[indices[i]];
  }

  const weldedCount = keepIndices.length;
  const weldedAttrs = attrList.map((a) => {
    const buf = new Uint8Array(weldedCount * a.elemSize);
    for (let i = 0; i < weldedCount; i++) {
      const oldV = keepIndices[i];
      buf.set(a.bytes.subarray(oldV * a.elemSize, (oldV + 1) * a.elemSize), i * a.elemSize);
    }
    return { ...a, bytes: buf };
  });

  return { indices: weldedIndices, attrs: weldedAttrs, count: weldedCount };
}

function pad4(len) {
  return (4 - (len & 3)) & 3;
}

export async function compressCampusModel(options = {}) {
  const maxBytes = options.maxBytes ?? 25 * 1000 * 1000; // strict < 25 MB decimal (and < 25 MiB)
  const outFile = options.outPath ?? path.join(OUT, 'campus.meshopt.glb');
  const metaFile = `${outFile}.meta.json`;

  const raw = await restoreRawModelAsync();
  const rawHash = sha256(raw);

  const packedOutFile = `${outFile}.gz`;
  if (fs.existsSync(outFile) && fs.existsSync(packedOutFile) && fs.existsSync(metaFile) && !options.force) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      const existingPacked = fs.readFileSync(packedOutFile);
      if (
        meta.sourceSha256 === rawHash &&
        meta.packedSha256 === sha256(existingPacked) &&
        existingPacked.length < maxBytes
      ) {
        return {
          path: outFile,
          packedPath: packedOutFile,
          bytes: existingPacked.length,
          unpackedBytes: meta.compressedBytes,
          meta,
          cached: true
        };
      }
    } catch {
      // Rebuild if cache metadata is stale or unreadable.
    }
  }

  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

  const jsonLen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = raw.subarray(binStart, binStart + raw.readUInt32LE(20 + jsonLen));

  const newBufferViews = [];
  const newAccessors = [];
  const chunks = [];
  let binOffset = 0;
  let fallbackBytes = 0;
  const chunkDedup = new Map();

  function appendChunk(data, align = 4) {
    const key = sha256(data);
    const hit = chunkDedup.get(key);
    if (hit) return hit;

    const rem = binOffset % align;
    if (rem !== 0) {
      const pad = align - rem;
      chunks.push(Buffer.alloc(pad));
      binOffset += pad;
    }
    const entry = { byteOffset: binOffset, byteLength: data.byteLength };
    chunks.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    binOffset += data.byteLength;
    chunkDedup.set(key, entry);
    return entry;
  }

  // 1. Copy image bufferViews first (uncompressed PNG/JPEG data, deduplicated).
  const imageBvMap = new Map();
  for (const img of gltf.images || []) {
    if (img.bufferView != null) {
      if (!imageBvMap.has(img.bufferView)) {
        const oldBv = gltf.bufferViews[img.bufferView];
        const rawSlice = bin.subarray(oldBv.byteOffset || 0, (oldBv.byteOffset || 0) + oldBv.byteLength);
        const stored = appendChunk(rawSlice, 4);
        const bvIdx = newBufferViews.length;
        newBufferViews.push({
          buffer: 0,
          byteOffset: stored.byteOffset,
          byteLength: stored.byteLength
        });
        imageBvMap.set(img.bufferView, bvIdx);
      }
      img.bufferView = imageBvMap.get(img.bufferView);
    }
  }

  // 2. Process all mesh primitives: weld -> reorderMesh -> Meshopt filter & encode!
  let totalVertsBefore = 0;
  let totalVertsAfter = 0;
  const primSignatureDedup = new Map();

  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const mode = prim.mode ?? 4;
      if (mode !== 4 || prim.indices == null) {
        throw new Error(`Unexpected non-indexed or non-triangle primitive in mesh ${mesh.name}`);
      }

      // Check if an identical primitive accessor tuple was already processed.
      const sig = `${prim.indices}|` + Object.entries(prim.attributes)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      if (primSignatureDedup.has(sig)) {
        const cachedPrim = primSignatureDedup.get(sig);
        prim.indices = cachedPrim.indices;
        prim.attributes = { ...cachedPrim.attributes };
        continue;
      }

      const origIndices = readIndices32(gltf, bin, prim.indices);
      const semantics = Object.keys(prim.attributes).sort();
      const attrData = semantics.map((semantic) => {
        const ai = prim.attributes[semantic];
        const { acc, elemSize, bytes } = readAccessorBytes(gltf, bin, ai);
        return { semantic, acc, elemSize, bytes };
      });

      const origVertCount = attrData[0].acc.count;
      totalVertsBefore += origVertCount;

      // Lossless seam welding
      let { indices, attrs, count } = weldPrimitiveVertices(origIndices, attrData, origVertCount);

      // Meshopt vertex cache + fetch reorder
      if (indices.length > 0 && count > 0) {
        const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, true);
        for (const a of attrs) {
          const reordered = new Uint8Array(unique * a.elemSize);
          for (let oldIdx = 0; oldIdx < count; oldIdx++) {
            const newIdx = remap[oldIdx];
            if (newIdx < unique) {
              reordered.set(
                a.bytes.subarray(oldIdx * a.elemSize, (oldIdx + 1) * a.elemSize),
                newIdx * a.elemSize
              );
            }
          }
          a.bytes = reordered;
        }
        count = unique;
      }
      totalVertsAfter += count;

      // Encode indices with EXT_meshopt_compression TRIANGLES
      const useU16 = count <= 65535;
      const indexStride = useU16 ? 2 : 4;
      let indexTyped;
      if (useU16) {
        indexTyped = new Uint16Array(indices.length);
        for (let i = 0; i < indices.length; i++) indexTyped[i] = indices[i];
      } else {
        indexTyped = indices;
      }
      const indexRawBytes = new Uint8Array(
        indexTyped.buffer,
        indexTyped.byteOffset,
        indexTyped.byteLength
      );
      const encodedIndices = MeshoptEncoder.encodeGltfBuffer(
        indexRawBytes,
        indices.length,
        indexStride,
        'TRIANGLES',
        0
      );
      const idxStored = appendChunk(encodedIndices, 4);
      const idxBvIndex = newBufferViews.length;
      const idxDecodedLen = indices.length * indexStride;
      newBufferViews.push({
        buffer: 1,
        byteOffset: fallbackBytes,
        byteLength: idxDecodedLen,
        extensions: {
          EXT_meshopt_compression: {
            buffer: 0,
            byteOffset: idxStored.byteOffset,
            byteLength: idxStored.byteLength,
            byteStride: indexStride,
            mode: 'TRIANGLES',
            count: indices.length
          }
        }
      });
      fallbackBytes += idxDecodedLen + pad4(idxDecodedLen);

      const newIdxAccIndex = newAccessors.length;
      newAccessors.push({
        bufferView: idxBvIndex,
        componentType: useU16 ? 5123 : 5125,
        count: indices.length,
        type: 'SCALAR'
      });

      // Encode each vertex attribute with EXT_meshopt_compression ATTRIBUTES
      const newAttrs = {};
      for (const a of attrs) {
        // 1. NORMAL: OCTAHEDRAL 8-bit (Int8x4, KHR_mesh_quantization + EXT_meshopt_compression)
        if (a.semantic === 'NORMAL' && a.acc.componentType === 5126 && a.acc.type === 'VEC3') {
          const src3 = new Float32Array(
            a.bytes.buffer,
            a.bytes.byteOffset,
            count * 3
          );
          const src4 = new Float32Array(count * 4);
          for (let i = 0; i < count; i++) {
            const nx = src3[i * 3];
            const ny = src3[i * 3 + 1];
            const nz = src3[i * 3 + 2];
            const len = Math.hypot(nx, ny, nz) || 1;
            src4[i * 4] = nx / len;
            src4[i * 4 + 1] = ny / len;
            src4[i * 4 + 2] = nz / len;
            src4[i * 4 + 3] = 0;
          }
          const octBytes = MeshoptEncoder.encodeFilterOct(src4, count, 4, 8);
          const encodedNorm = MeshoptEncoder.encodeGltfBuffer(
            octBytes,
            count,
            4,
            'ATTRIBUTES',
            0
          );
          const stored = appendChunk(encodedNorm, 4);
          const bvIndex = newBufferViews.length;
          const decodedLen = count * 4;
          newBufferViews.push({
            buffer: 1,
            byteOffset: fallbackBytes,
            byteLength: decodedLen,
            byteStride: 4,
            extensions: {
              EXT_meshopt_compression: {
                buffer: 0,
                byteOffset: stored.byteOffset,
                byteLength: stored.byteLength,
                byteStride: 4,
                mode: 'ATTRIBUTES',
                count,
                filter: 'OCTAHEDRAL'
              }
            }
          });
          fallbackBytes += decodedLen + pad4(decodedLen);

          const accIndex = newAccessors.length;
          newAccessors.push({
            bufferView: bvIndex,
            componentType: 5120, // BYTE
            normalized: true,
            count,
            type: 'VEC3'
          });
          newAttrs[a.semantic] = accIndex;
          continue;
        }

        // 2. POSITION: Adaptive ~1.5mm precision EXPONENTIAL float filter
        if (a.semantic === 'POSITION' && a.acc.componentType === 5126 && a.acc.type === 'VEC3') {
          const stride = 12;
          const floats = new Float32Array(
            a.bytes.buffer,
            a.bytes.byteOffset,
            count * 3
          );
          let maxAbs = 0.01;
          for (let i = 0; i < floats.length; i++) {
            const v = Math.abs(floats[i]);
            if (v > maxAbs) maxAbs = v;
          }
          // SharedComponent uses power-of-two exponent of maxAbs per axis; ~1.5mm step everywhere
          const bits = Math.min(16, Math.max(9, Math.ceil(Math.log2(maxAbs / 0.0015)) + 1));
          const filtered = MeshoptEncoder.encodeFilterExp(
            floats,
            count,
            stride,
            bits,
            'SharedComponent'
          );
          const encodedPos = MeshoptEncoder.encodeGltfBuffer(
            filtered,
            count,
            stride,
            'ATTRIBUTES',
            0
          );

          // Decode post-filter positions to record exact glTF 2.0 min/max
          const checkBuf = new Uint8Array(count * stride);
          MeshoptDecoder.decodeGltfBuffer(
            checkBuf,
            count,
            stride,
            encodedPos,
            'ATTRIBUTES',
            'EXPONENTIAL'
          );
          const pf = new Float32Array(checkBuf.buffer);
          const min = [Infinity, Infinity, Infinity];
          const max = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < count; i++) {
            const x = pf[i * 3], y = pf[i * 3 + 1], z = pf[i * 3 + 2];
            if (x < min[0]) min[0] = x;
            if (y < min[1]) min[1] = y;
            if (z < min[2]) min[2] = z;
            if (x > max[0]) max[0] = x;
            if (y > max[1]) max[1] = y;
            if (z > max[2]) max[2] = z;
          }

          const stored = appendChunk(encodedPos, 4);
          const bvIndex = newBufferViews.length;
          const decodedLen = count * stride;
          newBufferViews.push({
            buffer: 1,
            byteOffset: fallbackBytes,
            byteLength: decodedLen,
            byteStride: stride,
            extensions: {
              EXT_meshopt_compression: {
                buffer: 0,
                byteOffset: stored.byteOffset,
                byteLength: stored.byteLength,
                byteStride: stride,
                mode: 'ATTRIBUTES',
                count,
                filter: 'EXPONENTIAL'
              }
            }
          });
          fallbackBytes += decodedLen + pad4(decodedLen);

          const accIndex = newAccessors.length;
          newAccessors.push({
            bufferView: bvIndex,
            componentType: 5126,
            count,
            type: 'VEC3',
            min,
            max
          });
          newAttrs[a.semantic] = accIndex;
          continue;
        }

        // 3. TEXCOORD_0 & other FLOAT attributes: Adaptive UV EXPONENTIAL filter
        const stride = a.elemSize;
        let rawAttrBytes = a.bytes;
        let filter = undefined;
        if (a.acc.componentType === 5126 && stride % 4 === 0) {
          const floats = new Float32Array(
            rawAttrBytes.buffer,
            rawAttrBytes.byteOffset,
            rawAttrBytes.byteLength / 4
          );
          let maxAbs = 0.5;
          for (let i = 0; i < floats.length; i++) {
            const v = Math.abs(floats[i]);
            if (v > maxAbs) maxAbs = v;
          }
          const bits = a.semantic.startsWith('TEXCOORD')
            ? Math.min(15, Math.max(9, Math.ceil(Math.log2(maxAbs / 0.0006)) + 1))
            : 14;
          rawAttrBytes = MeshoptEncoder.encodeFilterExp(
            floats,
            count,
            stride,
            bits,
            'SharedComponent'
          );
          filter = 'EXPONENTIAL';
        }

        if (stride % 4 === 0) {
          const encodedAttr = MeshoptEncoder.encodeGltfBuffer(
            rawAttrBytes,
            count,
            stride,
            'ATTRIBUTES',
            0
          );
          const stored = appendChunk(encodedAttr, 4);
          const bvIndex = newBufferViews.length;
          const decodedLen = count * stride;
          const ext = {
            buffer: 0,
            byteOffset: stored.byteOffset,
            byteLength: stored.byteLength,
            byteStride: stride,
            mode: 'ATTRIBUTES',
            count
          };
          if (filter) ext.filter = filter;
          newBufferViews.push({
            buffer: 1,
            byteOffset: fallbackBytes,
            byteLength: decodedLen,
            byteStride: stride,
            extensions: { EXT_meshopt_compression: ext }
          });
          fallbackBytes += decodedLen + pad4(decodedLen);

          const accObj = {
            bufferView: bvIndex,
            componentType: a.acc.componentType,
            count,
            type: a.acc.type
          };
          if (a.acc.normalized) accObj.normalized = true;
          const accIndex = newAccessors.length;
          newAccessors.push(accObj);
          newAttrs[a.semantic] = accIndex;
        } else {
          const stored = appendChunk(rawAttrBytes, 4);
          const bvIndex = newBufferViews.length;
          newBufferViews.push({
            buffer: 0,
            byteOffset: stored.byteOffset,
            byteLength: stored.byteLength,
            byteStride: stride
          });
          const accObj = {
            bufferView: bvIndex,
            componentType: a.acc.componentType,
            count,
            type: a.acc.type
          };
          if (a.acc.normalized) accObj.normalized = true;
          const accIndex = newAccessors.length;
          newAccessors.push(accObj);
          newAttrs[a.semantic] = accIndex;
        }
      }

      prim.indices = newIdxAccIndex;
      prim.attributes = newAttrs;
      primSignatureDedup.set(sig, { indices: newIdxAccIndex, attributes: { ...newAttrs } });
    }
  }

  // Pad binary chunk to 4 bytes
  const binPad = pad4(binOffset);
  if (binPad) {
    chunks.push(Buffer.alloc(binPad));
    binOffset += binPad;
  }

  const extensionsUsed = new Set(gltf.extensionsUsed || []);
  extensionsUsed.add('EXT_meshopt_compression');
  extensionsUsed.add('KHR_mesh_quantization');
  const extensionsRequired = new Set(gltf.extensionsRequired || []);
  extensionsRequired.add('EXT_meshopt_compression');
  extensionsRequired.add('KHR_mesh_quantization');

  gltf.extensionsUsed = [...extensionsUsed];
  gltf.extensionsRequired = [...extensionsRequired];
  gltf.buffers = [
    { byteLength: binOffset },
    {
      byteLength: fallbackBytes,
      extensions: { EXT_meshopt_compression: { fallback: true } }
    }
  ];
  gltf.bufferViews = newBufferViews;
  gltf.accessors = newAccessors;

  const jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonBytes.length);
  const jsonChunkLen = jsonBytes.length + jsonPad;
  const totalGlbLen = 12 + 8 + jsonChunkLen + 8 + binOffset;

  const header = Buffer.alloc(20);
  header.write('glTF', 0, 4, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalGlbLen, 8);
  header.writeUInt32LE(jsonChunkLen, 12);
  header.write('JSON', 16, 4, 'ascii');

  const jsonPaddingBuf = jsonPad ? Buffer.alloc(jsonPad, 0x20) : Buffer.alloc(0);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binOffset, 0);
  binHeader.write('BIN\0', 4, 4, 'ascii');

  const compressedGlb = Buffer.concat([
    header,
    jsonBytes,
    jsonPaddingBuf,
    binHeader,
    ...chunks
  ]);

  const packedGlb = zlib.gzipSync(compressedGlb, { level: 9 });
  if (packedGlb.length >= maxBytes) {
    throw new Error(
      `压缩后模型包大小 (${(packedGlb.length / 1e6).toFixed(2)} MB) 仍超过 25 MB 限制`
    );
  }

  const brSize = zlib.brotliCompressSync(compressedGlb, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 }
  }).length;

  const meta = {
    sourceSha256: rawHash,
    sourceBytes: raw.length,
    compressedSha256: sha256(compressedGlb),
    compressedBytes: compressedGlb.length,
    compressedMB: Number((compressedGlb.length / (1024 * 1024)).toFixed(2)),
    packedSha256: sha256(packedGlb),
    packedBytes: packedGlb.length,
    packedDecimalMB: Number((packedGlb.length / 1e6).toFixed(2)),
    gzipMB: Number((packedGlb.length / (1024 * 1024)).toFixed(2)),
    gzipCrc32: packedGlb.readUInt32LE(packedGlb.length - 8),
    brotliMB: Number((brSize / (1024 * 1024)).toFixed(2)),
    verticesBefore: totalVertsBefore,
    verticesAfter: totalVertsAfter
  };

  writeAtomic(outFile, compressedGlb);
  writeAtomic(packedOutFile, packedGlb);
  fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2) + '\n');

  console.log(
    `[Model Compress] 原始 155.36 MiB (旧 .gz 30.47 MiB / 31.95 MB) -> ` +
    `新模型包 ${meta.gzipMB} MiB (${meta.packedDecimalMB} MB, < 25 MB!) | ` +
    `解压后 Meshopt GLB ${meta.compressedMB} MiB | ` +
    `顶点 ${totalVertsBefore.toLocaleString()} -> ${totalVertsAfter.toLocaleString()}`
  );

  return {
    path: outFile,
    packedPath: packedOutFile,
    bytes: packedGlb.length,
    unpackedBytes: compressedGlb.length,
    meta,
    cached: false
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  compressCampusModel({ force: process.argv.includes('--force') }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
