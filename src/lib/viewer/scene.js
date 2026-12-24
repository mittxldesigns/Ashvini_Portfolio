import { AmbientLight, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, ColorManagement, DirectionalLight, EdgesGeometry, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, NoColorSpace, PointLight, RepeatWrapping, Scene, Texture, Vector3 } from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buildMaterial } from "./materials.js";

// Colours in these scenes were chosen as display values, so no conversion is applied.
ColorManagement.enabled = false;
const { degToRad } = MathUtils;

export function setTransform(object, { p, r, s }) {
  if (p) object.position.fromArray(p);
  if (r) object.rotation.set(degToRad(r[0]), degToRad(r[1]), degToRad(r[2]));
  if (s) object.scale.fromArray(s);
}

function unpackGeometry(entry, bin) {
  const part = ({ at, size }) => bin.subarray(at, at + size);
  const count = entry.vertices, geometry = new BufferGeometry();
  const stream = (ref, stride) => { const out = new Uint8Array(count * stride); MeshoptDecoder.decodeVertexBuffer(out, count, stride, part(ref)); return out; };
  const packed = new Uint16Array(stream(entry.position, 8).buffer), position = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) position[i * 3 + c] = entry.min[c] + (packed[i * 4 + c] / 65535) * entry.span[c];
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(new Int8Array(stream(entry.normal, 4).buffer), 4, true));
  const uv = new Uint16Array(stream(entry.uv, 4).buffer), uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) for (let c = 0; c < 2; c++) uvs[i * 2 + c] = entry.uvMin[c] + (uv[i * 2 + c] / 65535) * entry.uvSpan[c];
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  const index = new Uint32Array(entry.indices);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), entry.indices, 4, part(entry.index));
  geometry.setIndex(new BufferAttribute(count < 65536 ? new Uint16Array(index) : index, 1));
  for (const [start, length, material] of entry.groups) geometry.addGroup(start, length < 0 ? Infinity : length, material);
  geometry.computeBoundingBox();
  return geometry;
}

export async function buildScene(meta, bin) {
  await MeshoptDecoder.ready;
  const images = await Promise.all(meta.images.map(({ at, size }) => createImageBitmap(new Blob([bin.subarray(at, at + size)]), { imageOrientation: "flipY" })));
  const textures = new Map();
  const getTexture = (ref) => {
    const key = JSON.stringify(ref);
    if (!textures.has(key)) {
      const texture = new Texture(images[ref.image]);
      texture.flipY = false;
      texture.colorSpace = NoColorSpace;
      texture.wrapS = texture.wrapT = Number(ref.wrapping) === 1000 ? RepeatWrapping : ClampToEdgeWrapping;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      textures.set(key, texture);
    }
    return textures.get(key);
  };
  const geometries = meta.geometries.map((entry) => unpackGeometry(entry, bin));
  const occlusion = meta.exposure ?? (meta.page.ao?.occlusion && meta.page.ao.aoColor.r < 0.5 ? 0.82 : 0);
  const scene = new Scene(), items = [], byId = new Map(), lines = [], materials = [], extras = [];
  const { ambient } = meta.page;
  if (ambient?.enabled !== false) scene.add(new AmbientLight(new Color(ambient.color.r, ambient.color.g, ambient.color.b), ambient.intensity * Math.PI));

  meta.nodes.forEach((node) => {
    // The outer group keeps the pivot offset; the inner object carries the transform that animates.
    const outer = new Group(), parent = node.parent < 0 ? scene : items[node.parent].object;
    if (node.h) { outer.matrixAutoUpdate = false; outer.matrix.fromArray(node.h); }
    let object = new Group(), mesh = null;
    if (node.geo !== undefined) {
      const geometry = geometries[node.geo], size = geometry.boundingBox.getSize(new Vector3());
      const own = node.mats.map((i) => buildMaterial(meta.materials[i], getTexture, { span: Math.max(size.x, size.y, size.z), occlusion }));
      materials.push(...own);
      const material = geometry.groups.length > 1 ? geometry.groups.map((group) => own[group.materialIndex] ?? own[0]) : own[0];
      if (node.clones) {
        mesh = new InstancedMesh(geometry, material, node.clones.length);
        node.clones.forEach((matrix, i) => mesh.setMatrixAt(i, new Matrix4().fromArray(matrix)));
        mesh.frustumCulled = false;
        parent.add(mesh);
      } else { mesh = object = new Mesh(geometry, material); }
      mesh.castShadow = !own[0].transparent;
      mesh.receiveShadow = true;
      const { outline } = own[0].userData;
      if (outline) {
        const line = new LineMaterial({ color: new Color(outline.outlineColor.r, outline.outlineColor.g, outline.outlineColor.b), linewidth: outline.outlineWidth * 1.25 });
        const edges = new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(geometry, 30));
        const segments = new LineSegments2(edges, line);
        segments.raycast = () => {};
        lines.push(line); extras.push(edges, line); mesh.add(segments);
      }
    }
    setTransform(object, node);
    outer.add(object);
    parent.add(outer);
    let light = null;
    if (node.light) {
      const { type, color, intensity, shadows, size = 2000 } = node.light, tint = new Color(color.r, color.g, color.b);
      if (type === "PointLight") light = new PointLight(tint, intensity * Math.PI, node.light.distance || 0, 0);
      else {
        light = new DirectionalLight(tint, intensity * Math.PI);
        if (shadows) {
          light.castShadow = true;
          light.shadow.mapSize.set(2048, 2048);
          Object.assign(light.shadow.camera, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2, near: -10000, far: 10000 });
          light.shadow.radius = 3; light.shadow.bias = -0.0008; light.shadow.normalBias = 1;
        }
      }
      object.add(light);
    }
    const item = { node, outer, object, mesh, light };
    if (mesh) mesh.userData.item = item;
    items.push(item); byId.set(node.id, item);
  });
  const dispose = () => { for (const thing of [...geometries, ...materials, ...textures.values(), ...extras]) thing.dispose(); images.forEach((image) => image.close()); };
  return { scene, items, byId, lines, meta, dispose };
}
