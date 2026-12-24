// Packs extracted scenes (raw/<id>.json + .bin) into the compact files the site serves.
// node scripts/scenes/pack.mjs <raw folder> <output folder>
import fs from "node:fs";
import path from "node:path";
import { MeshoptEncoder } from "meshoptimizer";
import { SCENES } from "./scenes.mjs";

const [raw, out] = process.argv.slice(2), TYPES = { Float32Array, Uint32Array, Uint16Array, Uint8Array };
await MeshoptEncoder.ready;
fs.mkdirSync(out, { recursive: true });
const short = (value, digits = 5) => (typeof value === "number" ? +value.toFixed(digits) : Array.isArray(value) ? value.map((x) => short(x, digits)) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, short(v, digits)])) : value);
const isIdentity = (m) => m?.every((x, i) => Math.abs(x - (i % 5 === 0 ? 1 : 0)) < 1e-6);

for (const [id, config] of Object.entries(SCENES)) {
  const file = path.join(raw, `${id}.json`);
  if (!fs.existsSync(file)) { console.warn(`No extracted scene for ${config.slug}`); continue; }
  const meta = JSON.parse(fs.readFileSync(file)), source = fs.readFileSync(path.join(raw, `${id}.bin`)), chunks = [];
  let size = 0;
  const put = (bytes) => { const at = size; chunks.push(Buffer.from(bytes)); size += bytes.length; return { at, size: bytes.length }; };
  const read = (ref) => { const Type = TYPES[ref.t]; return new Type(source.buffer.slice(source.byteOffset + ref.at, source.byteOffset + ref.at + ref.n * Type.BYTES_PER_ELEMENT)); };
  const hidden = (node) => config.hide?.includes(node.name) || (config.hideWider && Math.max(node.shape?.width || 0, node.shape?.height || 0) > config.hideWider);
  const used = new Set(meta.nodes.filter((node) => node.geo !== undefined && !hidden(node)).map((node) => node.geo));
  const geometries = meta.geometries.map((g, number) => {
    if (!used.has(number)) return null;
    const position = read(g.position), vertices = position.length / 3, normal = g.normal ? read(g.normal) : new Float32Array(position.length), uv = g.uv ? read(g.uv) : new Float32Array(vertices * 2);
    let index = g.index ? Uint32Array.from(read(g.index)) : Uint32Array.from({ length: vertices }, (_, i) => i);
    if (g.range[1] >= 0) index = index.slice(g.range[0], g.range[0] + g.range[1]);
    const grouped = g.groups.length > 1;
    const bounds = (array, width) => { const min = Array(width).fill(Infinity), max = Array(width).fill(-Infinity); for (let i = 0; i < array.length; i++) { min[i % width] = Math.min(min[i % width], array[i]); max[i % width] = Math.max(max[i % width], array[i]); } return { min, span: max.map((x, i) => x - min[i] || 1) }; };
    const box = bounds(position, 3), uvBox = bounds(uv, 2);
    // Vertices that become identical once rounded are merged, then ordered for compression.
    const key = new Map(), remap = new Uint32Array(vertices), p = [], q = [], t = [];
    for (let i = 0; i < vertices; i++) {
      const a = [0, 1, 2].map((c) => Math.round(((position[i * 3 + c] - box.min[c]) / box.span[c]) * 65535)), length = Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]) || 1;
      const b = [0, 1, 2].map((c) => Math.round((normal[i * 3 + c] / length) * 127)), c2 = [0, 1].map((c) => Math.round(((uv[i * 2 + c] - uvBox.min[c]) / uvBox.span[c]) * 65535)), name = [...a, ...b, ...c2].join();
      if (!key.has(name)) { key.set(name, p.length / 4); p.push(...a, 0); q.push(...b, 0); t.push(...c2); }
      remap[i] = key.get(name);
    }
    index = index.map((i) => remap[i]);
    let count = p.length / 4, order = null;
    if (!grouped) { const [ordering, unique] = MeshoptEncoder.reorderMesh(index, true, true); order = ordering; count = unique; }
    const arrange = (array, width, Type) => { const result = new Type(count * width); for (let i = 0; i < p.length / 4; i++) { const to = order ? order[i] : i; if (to < count) for (let c = 0; c < width; c++) result[to * width + c] = array[i * width + c]; } return new Uint8Array(result.buffer); };
    return { vertices: count, indices: index.length, min: box.min, span: box.span, uvMin: uvBox.min, uvSpan: uvBox.span, groups: grouped ? g.groups : [], position: put(MeshoptEncoder.encodeVertexBuffer(arrange(p, 4, Uint16Array), count, 8)), normal: put(MeshoptEncoder.encodeVertexBuffer(arrange(q, 4, Int8Array), count, 4)), uv: put(MeshoptEncoder.encodeVertexBuffer(arrange(t, 2, Uint16Array), count, 4)), index: put(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4)) };
  });
  const kept = geometries.map((g, i) => (g ? i : -1)).filter((i) => i >= 0);
  const nodes = meta.nodes.map(({ cast, receive, ...node }) => { const { h, geo, ...rest } = node; void cast; void receive; return { ...rest, ...(h && !isIdentity(h) ? { h } : {}), ...(geo !== undefined && !hidden(node) ? { geo: kept.indexOf(geo) } : { mats: undefined }) }; });
  const images = meta.images.map((image) => put(read(image.bin)));
  const { hide, hideWider, slug, ...rest } = config;
  void hide; void hideWider;
  const { camera } = meta, result = short({ version: 1, ...rest, nodes, geometries: kept.map((i) => geometries[i]), materials: meta.materials, images, camera: { id: camera.id, position: camera.position, rotation: camera.rotation, orthographic: { zoom: camera.orthographic.zoom }, states: camera.states }, page: { ambient: meta.page.ambient, post: meta.page.post, ao: meta.page.ao } });
  fs.writeFileSync(path.join(out, `${slug}.json`), JSON.stringify(result));
  fs.writeFileSync(path.join(out, `${slug}.bin`), Buffer.concat(chunks));
  console.log(slug.padEnd(24), "geometry", (size / 1024).toFixed(0), "KB  description", (JSON.stringify(result).length / 1024).toFixed(0), "KB  vertices", geometries.reduce((sum, g) => sum + (g?.vertices || 0), 0));
}
