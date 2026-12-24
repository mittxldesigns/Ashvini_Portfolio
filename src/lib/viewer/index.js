import { BasicShadowMap, Box3, Color, LinearSRGBColorSpace, MathUtils, Matrix4, NoToneMapping, OrthographicCamera, PCFSoftShadowMap, Plane, Quaternion, Raycaster, Vector2, Vector3, WebGLRenderer } from "three";
import { BlendFunction, BloomEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, VignetteEffect } from "postprocessing";
import { buildScene } from "./scene.js";
import { createMotion } from "./motion.js";
import { shadowComparisonWorks } from "./shadows.js";

const BACKGROUND = 0x0e0e0e; // The page's own colour, so the model has no visible frame.
const IDLE_MS = 20_000;

/**
 * Shows one of the site's own 3D models. Files come from /scenes on this domain.
 * Drag turns the model, and hover, press, click and scroll play what the artist built in.
 */
export async function openModel(canvas, url, { still = false, touch = false, signal, onIdle } = {}) {
  const get = async (path, type) => { const response = await fetch(path, { signal }); if (!response.ok) throw new Error(`Model file unavailable (${response.status}).`); return response[type](); };
  const [meta, buffer] = await Promise.all([get(`${url}.json`, "json"), get(`${url}.bin`, "arrayBuffer")]);
  const world = await buildScene(meta, new Uint8Array(buffer));
  if (signal?.aborted) { world.dispose(); throw new DOMException("Closed", "AbortError"); }

  const { post = {} } = meta.page, on = (name) => post.enabled !== false && post[name]?.enabled;
  // Effects smooth edges in their own buffer. Without them the model draws straight to the canvas, which has to do it.
  const layered = ["bloom", "vignette", "noise", "chromaticAberration"].some(on);
  const renderer = new WebGLRenderer({ canvas, antialias: !layered, powerPreference: "high-performance", stencil: false });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = shadowComparisonWorks() ? PCFSoftShadowMap : BasicShadowMap;
  world.scene.background = new Color(BACKGROUND);

  // --- camera: keeps the artist's viewpoint, framed on the model -----------------------------
  const source = meta.camera, camera = new OrthographicCamera(-1, 1, 1, -1, -100000, 100000);
  const base = { position: new Vector3().fromArray(source.position), turn: new Quaternion(), zoom: 1 };
  camera.rotation.set(...source.rotation.map(MathUtils.degToRad));
  if (meta.roll) camera.rotateZ(MathUtils.degToRad(meta.roll));
  base.turn.copy(camera.quaternion);
  const center = new Vector3(), extent = new Vector2(1, 1);
  let reach = 1000, span = 1000; // Reflections depend on how far the eye is, so the original distance is kept.
  const measure = () => {
    world.scene.updateMatrixWorld(true);
    const view = new Matrix4().makeRotationFromQuaternion(base.turn).invert(), box = new Box3(), point = new Vector3(), local = new Matrix4();
    for (const { mesh, node } of world.items) {
      if (!mesh || meta.unframed?.includes(node.name)) continue;
      const { position } = mesh.geometry.attributes, stride = Math.max(1, Math.floor(position.count / 400));
      local.multiplyMatrices(view, mesh.matrixWorld);
      for (let i = 0; i < position.count; i += stride) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(local));
    }
    box.getCenter(center).applyMatrix4(view.invert());
    const size = box.getSize(new Vector3());
    extent.set(size.x, size.y);
    span = size.length();
    reach = Math.max(base.position.clone().sub(center).dot(new Vector3(0, 0, 1).applyQuaternion(base.turn)), 200);
  };

  const composer = new EffectComposer(renderer, { multisampling: layered ? Math.min(4, renderer.capabilities.maxSamples) : 0 });
  composer.addPass(new RenderPass(world.scene, camera));
  const effects = [];
  if (on("bloom")) effects.push(new BloomEffect({ blendFunction: BlendFunction.SCREEN, luminanceThreshold: post.bloom.luminanceThreshold, luminanceSmoothing: post.bloom.luminanceSmoothing, intensity: post.bloom.intensity, kernelSize: post.bloom.kernelSize ?? 5, mipmapBlur: false, resolutionScale: 0.5 }));
  if (on("vignette")) effects.push(new VignetteEffect({ offset: post.vignette.offset, darkness: post.vignette.darkness }));
  if (on("noise")) { const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY }); grain.blendMode.opacity.value = post.noise.opacity; effects.push(grain); }
  const fringe = on("chromaticAberration") ? new ChromaticAberrationEffect({ offset: new Vector2() }) : null;
  if (fringe) composer.addPass(new EffectPass(camera, fringe));
  if (effects.length) composer.addPass(new EffectPass(camera, ...effects));

  let width = 0, height = 0, pushIn = 1;
  const frame = () => {
    const tall = Math.max(extent.x / extent.y, extent.y / extent.x) > 1.6;
    base.zoom = (meta.margin ?? (tall ? 0.86 : 0.8)) * Math.min(width / extent.x, height / extent.y);
  };
  const resize = () => {
    const box = canvas.parentElement.getBoundingClientRect(), w = Math.round(canvas.clientWidth || box.width), h = Math.round(canvas.clientHeight || box.height);
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h;
    const ratio = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(2_600_000 / (w * h)));
    renderer.setPixelRatio(ratio);
    composer.setSize(w, h, false);
    Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
    world.lines.forEach((line) => line.resolution.set(w * ratio, h * ratio));
    fringe?.offset.set(post.chromaticAberration.offset[0] / w, post.chromaticAberration.offset[1] / h);
    frame(); wake();
  };

  // --- interactions --------------------------------------------------------------------------
  // The camera takes part in some scenes; it is driven through the framing instead of its raw position.
  const cameraItem = { node: { ...world.byId.get(source.id)?.node, id: source.id, p: source.position, r: source.rotation, s: [1, 1, 1], states: source.states?.map((state) => ({ id: state.id, ...(state.data ?? state) })) }, zoom: source.orthographic.zoom, isCamera: true, onPose: ({ zoom }) => { pushIn = zoom / source.orthographic.zoom; } };
  if (!meta.fixedCamera) world.byId.set(source.id, cameraItem); else world.byId.delete(source.id);
  const motion = createMotion(world, { still });
  let scroll = meta.scrollStart ?? 0, scrollTo = scroll;
  motion.scroll(scroll);
  measure();

  const turn = { yaw: 0, pitch: 0, vx: 0, vy: 0 }, spin = still ? 0 : meta.spin || 0;
  const yaw = new Quaternion(), pitch = new Quaternion(), up = new Vector3(), right = new Vector3(), offset = new Vector3();
  const aim = () => {
    up.set(0, 1, 0).applyQuaternion(base.turn); right.set(1, 0, 0).applyQuaternion(base.turn);
    yaw.setFromAxisAngle(up, turn.yaw); pitch.setFromAxisAngle(right, turn.pitch);
    camera.quaternion.copy(yaw).multiply(pitch).multiply(base.turn);
    camera.position.copy(center).add(offset.set(0, 0, reach).applyQuaternion(camera.quaternion));
    // A snug depth range keeps labels from flickering into the surface they sit on.
    camera.near = reach - span * 1.6; camera.far = reach + span * 1.6;
    camera.zoom = base.zoom * pushIn * (meta.scrollZoom ? 1 + (meta.scrollZoom - 1) * Math.abs(scroll - (meta.scrollStart ?? 0)) : 1);
    camera.updateProjectionMatrix();
  };

  const raycaster = new Raycaster(), pointer = new Vector2(), plane = new Plane(), hit = new Vector3();
  const meshes = world.items.map((item) => item.mesh).filter(Boolean);
  const locate = (event) => { const box = canvas.getBoundingClientRect(); pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2); raycaster.setFromCamera(pointer, camera); };
  const pick = (event) => { if (!motion.reactive) return null; locate(event); const [first] = raycaster.intersectObjects(meshes, false); return first ? motion.targetFor(first.object.userData.item) : null; };

  let hovered = null, pressed = null, drag = null, raf = 0, last = 0, lastInput = performance.now(), visible = true, closed = false;
  const move = (event) => {
    lastInput = performance.now();
    if (drag && event.pointerId === drag.id) {
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y, scale = 3.4 / Math.min(width, height);
      drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = event.clientX; drag.y = event.clientY;
      if (drag.moved > 6 || touch) {
        if (pressed) { motion.press(pressed, false); pressed = null; }
        turn.vx = -dx * scale; turn.vy = touch ? 0 : -dy * scale;
        turn.yaw += turn.vx; turn.pitch = MathUtils.clamp(turn.pitch + turn.vy, -1.35, 1.35);
      }
    } else if (event.pointerType === "mouse") {
      const next = pick(event);
      if (next !== hovered) { if (hovered) motion.hover(hovered, false); hovered = next; if (hovered) motion.hover(hovered, true); }
    }
    if (motion.follower) { locate(event); const { object } = motion.follower; plane.setFromNormalAndCoplanarPoint(offset.set(0, 0, 1).applyQuaternion(camera.quaternion), object.getWorldPosition(hit)); if (raycaster.ray.intersectPlane(plane, hit)) object.position.copy(object.parent.worldToLocal(hit)); }
    wake();
  };
  const down = (event) => {
    if (event.button) return;
    lastInput = performance.now(); drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 }; turn.vx = turn.vy = 0;
    canvas.setPointerCapture?.(event.pointerId); canvas.dataset.dragging = "";
    pressed = pick(event); if (pressed) motion.press(pressed, true);
    wake();
  };
  const release = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (event.type === "pointerup" && drag.moved <= 6) { const target = pick(event); if (target) motion.click(target); }
    if (pressed) motion.press(pressed, false);
    pressed = null; drag = null; delete canvas.dataset.dragging; wake();
  };
  const leave = () => { if (hovered) { motion.hover(hovered, false); hovered = null; wake(); } };
  const setScroll = (value) => { scrollTo = MathUtils.clamp(value, 0, 1); lastInput = performance.now(); wake(); };
  const wheel = (event) => { if (!motion.scrollable || event.ctrlKey) return; event.preventDefault(); setScroll(scrollTo + event.deltaY * (event.deltaMode === 1 ? 16 : 1) / 1400); };
  const key = (event) => { const step = { ArrowLeft: -0.22, ArrowRight: 0.22 }[event.key]; if (!step || document.activeElement !== canvas) return; event.preventDefault(); event.stopPropagation(); turn.vx = step * 0.35; lastInput = performance.now(); wake(); };
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("wheel", wheel, { passive: false }); canvas.addEventListener("keydown", key);

  // --- loop: draws only while something moves ------------------------------------------------
  const tick = (now) => {
    raf = 0;
    if (closed || document.hidden || !visible) return;
    const ms = Math.min(now - (last || now - 16), 64); last = now;
    const resting = now - lastInput > IDLE_MS;
    let busy = resting ? false : motion.advance(ms);
    if (!drag) { const decay = 0.9 ** (ms / 16.7); if (Math.abs(turn.vx) + Math.abs(turn.vy) > 0.0004) { turn.yaw += turn.vx; turn.pitch = MathUtils.clamp(turn.pitch + turn.vy, -1.35, 1.35); turn.vx *= decay; turn.vy *= decay; busy = true; } else if (spin && !resting) { turn.yaw -= spin * ms / 1000; busy = true; } } else { turn.vx *= 0.8; turn.vy *= 0.8; busy = true; }
    if (Math.abs(scrollTo - scroll) > 0.0005) { scroll += (scrollTo - scroll) * (1 - 0.86 ** (ms / 16.7)); motion.scroll(scroll); api.onScroll?.(scroll); busy = true; }
    aim(); composer.render(ms / 1000);
    if (busy) wake(); else { last = 0; onIdle?.(); }
  };
  function wake() { if (!raf && !closed) raf = requestAnimationFrame(tick); }
  const activity = () => { lastInput = performance.now(); wake(); };
  const observer = new ResizeObserver(resize); observer.observe(canvas.parentElement);
  const sight = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) activity(); }); sight.observe(canvas);
  document.addEventListener("visibilitychange", activity); window.addEventListener("pointermove", activity, { passive: true });

  const api = {
    scrollable: motion.scrollable, scrollLabel: meta.scrollLabel || "Play", scroll, setScroll, onScroll: null,
    close() {
      closed = true; cancelAnimationFrame(raf); observer.disconnect(); sight.disconnect();
      document.removeEventListener("visibilitychange", activity); window.removeEventListener("pointermove", activity);
      for (const [type, handler] of [["pointermove", move], ["pointerdown", down], ["pointerup", release], ["pointercancel", release], ["pointerleave", leave], ["wheel", wheel], ["keydown", key]]) canvas.removeEventListener(type, handler);
      composer.dispose(); world.dispose(); renderer.dispose();
    },
  };
  resize(); aim();
  // Compile and draw once before anyone sees the canvas.
  await renderer.compileAsync(world.scene, camera).catch(() => {});
  if (closed) return api;
  composer.render(0); wake();
  return api;
}
