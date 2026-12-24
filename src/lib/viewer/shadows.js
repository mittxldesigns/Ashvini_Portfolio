// Shadows normally use the graphics chip's own depth comparison. Some devices accept it but answer
// "in shadow" everywhere, which leaves a model flat and dark, so it is tried once on a tiny picture.
let works;

function attempt() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2;
  const gl = canvas.getContext("webgl2");
  if (!gl) return true;
  const program = gl.createProgram();
  const add = (type, source) => { const shader = gl.createShader(type); gl.shaderSource(shader, `#version 300 es\n${source}`); gl.compileShader(shader); gl.attachShader(program, shader); };
  add(gl.VERTEX_SHADER, "void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }");
  // Everything in the test map is 0.5 away: 0.25 must be lit (red) and 0.75 must be in shadow (no green).
  add(gl.FRAGMENT_SHADER, "precision highp float; precision highp sampler2DShadow; uniform sampler2DShadow map; out vec4 color; void main() { color = vec4(texture(map, vec3(0.5, 0.5, 0.25)), texture(map, vec3(0.5, 0.5, 0.75)), 0.0, 1.0); }");
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT32F, 2, 2, 0, gl.DEPTH_COMPONENT, gl.FLOAT, null);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
  gl.drawBuffers([gl.NONE]); gl.clearDepth(0.5); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixel = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return pixel[0] > 200 && pixel[1] < 50;
}

export function shadowComparisonWorks() {
  if (works === undefined) try { works = attempt(); } catch { works = false; }
  return works;
}

/** The same soft shadow, compared in the shader. Takes over when the renderer uses plain depth maps. */
export const SOFT_SHADOW = /* glsl */`
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_BASIC )
float softShadow(sampler2D map, vec2 size, float strength, float bias, float radius, vec4 at) {
  at.xyz /= at.w; at.z += bias;
  if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 || at.z > 1.0) return 1.0;
  float phi = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
  for (int i = 0; i < 5; i++) {
    float turn = float(i) * 2.39996323 + phi;
    vec2 p = at.xy * size + vec2(cos(turn), sin(turn)) * sqrt((float(i) + 0.5) / 5.0) * radius - 0.5, f = fract(p), a = (floor(p) + 0.5) / size, b = a + 1.0 / size;
    vec4 lit = step(vec4(at.z), vec4(texture2D(map, a).r, texture2D(map, vec2(b.x, a.y)).r, texture2D(map, vec2(a.x, b.y)).r, texture2D(map, b).r));
    sum += mix(mix(lit.x, lit.y, f.x), mix(lit.z, lit.w, f.x), f.y);
  }
  return mix(1.0, sum * 0.2, strength);
}
#define getShadow softShadow
#endif
`;
