import { Color, FrontSide, MeshPhongMaterial, Vector3 } from "three";
import { SOFT_SHADOW } from "./shadows.js";

// Layered materials: colour, matcap, fresnel, gradients, patterns and so on are stacked from
// the bottom up, then lit once with Phong lighting. Values are display colours, not linear light.
const n = (value) => { const text = String(+(+value).toFixed(6)); return /[.e]/.test(text) ? text : `${text}.0`; };
const v3 = (c) => `vec3(${n(c.r ?? c[0])}, ${n(c.g ?? c[1])}, ${n(c.b ?? c[2])})`;
const v2 = (c) => `vec2(${n(c[0])}, ${n(c[1])})`;
const alphaOf = (c) => c?.a ?? c?.[3] ?? 1;

const HELPERS = /* glsl */`
varying vec3 vLocal; varying vec3 vWorld; varying vec2 vSurface;
vec3 mixLayer(vec3 below, vec3 above, float a, int mode) {
  vec3 c = above;
  if (mode == 1) c = below * above;
  else if (mode == 2) c = 1.0 - (1.0 - below) * (1.0 - above);
  else if (mode == 3) c = mix(2.0 * below * above, 1.0 - 2.0 * (1.0 - below) * (1.0 - above), step(0.5, below));
  return mix(below, c, a);
}
vec4 hash4(vec3 p) { vec4 q = fract(vec4(p.xyx, p.z) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
float noise3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hash4(i).x, hash4(i + vec3(1,0,0)).x, f.x), mix(hash4(i + vec3(0,1,0)).x, hash4(i + vec3(1,1,0)).x, f.x), f.y), mix(mix(hash4(i + vec3(0,0,1)).x, hash4(i + vec3(1,0,1)).x, f.x), mix(hash4(i + vec3(0,1,1)).x, hash4(i + vec3(1,1,1)).x, f.x), f.y), f.z); }
`;

function gradient(layer) {
  const colors = layer.colors.map((c) => `vec4(${v3(c)}, ${n(alphaOf(c))})`);
  let code = `vec4 g = ${colors[0]};`;
  for (let i = 1; i < colors.length; i++) {
    const a = layer.steps[i - 1], b = Math.max(layer.steps[i], a + 1e-5);
    code += `g = mix(g, ${colors[i]}, ${layer.smooth ? `smoothstep(${n(a)}, ${n(b)}, t)` : `clamp((t - ${n(a)}) / ${n(b - a)}, 0.0, 1.0)`});`;
  }
  return code;
}

const ALPHA_MARK = "/*reveal*/1.0";

/** GLSL for one layer. `below` is the colour so far and `cover` how much of the backdrop it hides. */
function layerCode(layer, textures, mask) {
  const mode = layer.mode | 0, alpha = n(layer.alpha ?? 1);
  if (mask) return `{ float reveal = 1.0; { vec3 below = vec3(1.0); float cover = 0.0; ${layerCode({ ...mask, mode: 0 }, textures)} reveal = dot(below, vec3(0.3333)); } ${layerCode(layer, textures).replaceAll(ALPHA_MARK, "reveal")} }`;
  const add = (rgb, a = "1.0") => `below = mixLayer(below, ${rgb}, (${a}) * ${alpha} * /*reveal*/1.0, ${mode}); cover = max(cover, ${mode === 0 ? `(${a}) * ${alpha}` : `cover`});`;
  const tex = (ref) => { const i = textures.length; textures.push(ref); return `layerMap${i}`; };
  switch (layer.type) {
    case "color": return add(v3(layer.color), n(alphaOf(layer.color)));
    case "matcap": {
      if (layer.texture?.image == null) return "";
      const map = tex(layer.texture);
      const glow = mode === 2 ? `if (cover < 1.0) cover = max(cover, max(m.r, max(m.g, m.b)) * ${alpha});` : "";
      return `{ vec3 vd = geometryViewDirM; vec3 mx = normalize(vec3(vd.z, 0.0, -vd.x)); vec3 my = cross(vd, mx); vec4 m = texture2D(${map}, vec2(dot(mx, normal), dot(my, normal)) * 0.495 + 0.5); ${add("m.rgb", "m.a")} ${glow} }`;
    }
    case "fresnel": return `{ float f = clamp(${n(layer.bias)} + ${n(layer.scale)} * pow(abs(${n(layer.factor)} - dot(geometryViewDirM, normal)), ${n(layer.intensity)}), 0.0, 1.0); ${add(v3(layer.color), `f * ${n(alphaOf(layer.color))}`)} }`;
    case "depth": {
      const at = layer.isWorldSpace ? "vWorld" : "vLocal", origin = v3(layer.origin), span = n(Math.max(layer.far - layer.near, 1e-3));
      const distance = !layer.isVector ? "vViewPosition.z" : layer.gradientType === 1 ? `length(${at} - ${origin})` : `dot(${at} - ${origin}, ${v3(new Vector3(...layer.direction).normalize().toArray())})`;
      return `{ float t = clamp((${distance} - ${n(layer.near)}) / ${span}, 0.0, 1.0); ${gradient(layer)} ${add("g.rgb", "g.a")} }`;
    }
    case "pattern": {
      const f = v2(layer.frequency), size = n(layer.size * 0.5), soft = n(Math.max(layer.smoothness, 0.0) * 0.5 * layer.size + 1e-4);
      return `{ vec2 c = fract(${layer.projection === 4 ? `vLocal.xy / 113.0` : `vSurface`} * ${f}) - 0.5; float d = ${layer.style === 0 ? "max(abs(c.x), abs(c.y))" : "length(c)"}; float w = fwidth(d) * 0.7 + 1e-5; float k = (1.0 - smoothstep(${size} - ${soft}, ${size} + w, d)); vec4 g = mix(vec4(${v3(layer.colorB)}, ${n(alphaOf(layer.colorB))}), vec4(${v3(layer.colorA)}, ${n(alphaOf(layer.colorA))}), k); ${add("g.rgb", `g.a * ${layer.mode === 3 ? "0.3" : "1.0"}`)} }`;
    }
    case "rainbow": return `{ vec4 h = hash4(floor(vLocal * 900.0)); vec3 g = 0.5 + 0.22 * (h.rgb - 0.5); ${add("g")} }`;
    case "noise": { const s = 1 / Math.max(layer.scale, 1e-3) / 10; return `{ float t = clamp(noise3(vLocal * ${n(s)} + ${n(layer.move)}) * 2.0 - 0.5, 0.0, 1.0); vec4 g = mix(vec4(${v3(layer.colorA)}, ${n(alphaOf(layer.colorA))}), vec4(${v3(layer.colorB)}, ${n(alphaOf(layer.colorB))}), t); ${add("g.rgb", "g.a")} }`; }
    case "texture": { if (layer.texture?.image == null) return ""; const t = layer.texture, map = tex(t); return `{ vec4 m = texture2D(${map}, (vMapUv2 * ${v2(t.repeat)}) + ${v2(t.offset)}); ${add("m.rgb", "m.a")} }`; }
    case "outline": return !layer.positionalLines ? "" : `{ float c = dot(vLocal, ${v3(new Vector3(...layer.contourDirection).normalize().toArray())}) / CONTOUR_SPAN * ${n(layer.contourFrequency)} * 4.2; float d = abs(fract(c) - 0.5) / fwidth(c); float k = 1.0 - smoothstep(${n(layer.contourWidth)} * 0.5, ${n(layer.contourWidth)} * 0.5 + 1.0, d); ${add(v3(layer.contourColor), "k")} }`;
    case "transmission": return mode !== 0 ? "" : `cover = min(cover, ${n(layer.roughness > 2 ? 0.55 : 0.06)}); below = vec3(${layer.roughness > 2 ? "0.62" : "0.0"}) * TRANSMIT;`;
    default: return "";
  }
}

export function buildMaterial(source, getTexture, extra = {}) {
  const layers = source.layers.filter((layer) => layer.visible !== false && layer.type !== "light");
  const light = source.layers.find((layer) => layer.type === "light" && layer.visible !== false);
  const material = new MeshPhongMaterial({ color: 0xffffff, side: extra.side ?? FrontSide, shininess: light?.shininess ?? 30, specular: light?.specular ? new Color(light.specular.r, light.specular.g, light.specular.b) : new Color(0) });
  const above = [], refs = [], body = [];
  const lightAt = light ? source.layers.indexOf(light) : -1;
  // The list is written top first.
  for (const layer of [...layers].reverse()) {
    if (layer.isMask) continue; // A mask decides how much of the layer right below it shows.
    const mask = layers[layers.indexOf(layer) - 1];
    (light && source.layers.indexOf(layer) < lightAt ? above : body).push(layerCode(layer, refs, mask?.isMask ? mask : null));
  }
  const seeThrough = source.layers.some((layer) => layer.type === "transmission" && layer.visible !== false);
  const solid = layers.some((layer) => layer.type !== "outline" && layer.type !== "transmission" && (layer.mode | 0) === 0 && (layer.alpha ?? 1) >= 0.999 && alphaOf(layer.color) >= 0.999 && layer.type !== "texture" && !layer.colors?.some((c) => alphaOf(c) < 0.999));
  material.transparent = seeThrough || !solid;
  // Surface relief borrows the picture of another layer in the same material, projected from three sides.
  const relief = light?.bumpMap?.layer && source.layers.find((layer) => layer.id === light.bumpMap.layer && layer.texture?.image != null);
  let bump = "";
  if (relief) { const i = refs.length; refs.push(relief.texture); const size = n(relief.size?.[0] || 100); bump = `{ vec3 w = pow(abs(normalize(vFlat)), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vLocal / ${size}; float h = texture2D(layerMap${i}, q.zy).r * w.x + texture2D(layerMap${i}, q.xz).r * w.y + texture2D(layerMap${i}, q.xy).r * w.z; vec2 dh = vec2(dFdx(h), dFdy(h)) * ${n(light.bumpMapIntensity * (extra.bump ?? 1))}; vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition)); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`; }
  const occlusion = light?.occlusion && extra.occlusion ? n(extra.occlusion) : "1.0";
  material.onBeforeCompile = (shader) => {
    if (extra.flip !== true) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;\nfloat faceDirection = 1.0;");
    refs.forEach((ref, i) => { shader.uniforms[`layerMap${i}`] = { value: getTexture(ref) }; });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLocal; varying vec3 vWorld; varying vec2 vSurface; varying vec2 vMapUv2; varying vec3 vFlat;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvLocal = position; vec4 wp = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvWorld = (modelMatrix * wp).xyz; vSurface = uv; vMapUv2 = uv; vFlat = normal;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n#define CONTOUR_SPAN ${n(extra.span ?? 100)}\n#define TRANSMIT ${n(extra.transmit ?? 0.24)}\n${HELPERS}\nvarying vec2 vMapUv2; varying vec3 vFlat;\n${refs.map((_, i) => `uniform sampler2D layerMap${i};`).join("\n")}`)
      .replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${SOFT_SHADOW}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\nvec3 geometryViewDirM = normalize(vViewPosition);\n${bump}\nvec3 below = vec3(0.0); float cover = ${layers.length ? "0.0" : "1.0"};\n${body.join("\n")}\ndiffuseColor.rgb = below;`)
      .replace("#include <opaque_fragment>", `${light ? `outgoingLight = mix(below, outgoingLight * ${occlusion}, ${n(light.alpha ?? 1)});` : "outgoingLight = below;"}\n${above.length ? `below = outgoingLight; ${above.join("\n")} outgoingLight = below;` : ""}\ndiffuseColor.a = ${material.transparent ? "clamp(cover, 0.0, 1.0)" : "1.0"};\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => JSON.stringify([source, extra]);
  material.userData.outline = layers.find((layer) => layer.type === "outline" && layer.outlineWidth > 0);
  return material;
}
