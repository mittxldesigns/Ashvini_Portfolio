import { setTransform } from "./scene.js";

// Plays the interactions stored with a scene: loops, hover, press, click, scroll and switches.
const bezier = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
function spring(x, { mass = 1, stiffness = 80, damping = 10, velocity = 0 }, seconds) {
  const w = Math.sqrt(stiffness / mass), z = damping / (2 * Math.sqrt(stiffness * mass)), t = x * Math.max(seconds, 0.001);
  if (x >= 1) return 1;
  if (z < 1) { const d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w - velocity) / d) * Math.sin(d * t)); }
  return 1 - Math.exp(-w * t) * (1 + (w - velocity) * t);
}
const ease = (x, step) => (step.easing === 0 ? x : step.easing === 6 ? spring(x, step, step.duration / 1000) : bezier(x));
const lerp = (a, b, k) => a + (b - a) * k;
const blend = (a, b, k) => a.map((value, i) => lerp(value, b[i], k));

const poseOf = (item, state) => ({
  p: state?.position ?? item.node.p, r: state?.rotation ?? item.node.r, s: state?.scale ?? item.node.s,
  size: item.node.shape ? [(state?.geometry?.width ?? item.node.shape.width) / (item.node.shape.width || 1), (state?.geometry?.height ?? item.node.shape.height) / (item.node.shape.height || 1)] : null,
  zoom: state?.orthographic?.zoom ?? item.zoom,
});

/** One object moving through its states: time runs forward, back, or loops. */
class Track {
  constructor(world, action) {
    this.item = world.byId.get(action.object);
    const [first, ...rest] = action.tweens.map((tween) => tween.data);
    this.steps = rest.filter((step) => step.state === null || this.item?.node.states?.some((state) => state.id === step.state));
    this.valid = Boolean(this.item && this.steps.length);
    if (!this.valid) return;
    this.first = first;
    this.stops = [poseOf(this.item, this.item.node.states?.find((state) => state.id === first?.state)), ...this.steps.map((step) => poseOf(this.item, this.item.node.states.find((state) => state.id === step.state)))];
    // Scroll-driven steps can have no length of their own; they are paced by the scroll instead.
    if (this.steps.every((step) => !step.duration)) this.steps = this.steps.map((step) => ({ ...step, duration: 1000 }));
    this.total = Math.max(this.steps.reduce((sum, step) => sum + step.duration, 0), 1);
    this.endless = [first, ...this.steps].some((step) => step?.repeat === -1);
    this.time = 0; this.direction = 0; this.delay = 0;
  }
  play(direction = 1, loop = false) { this.direction = direction; this.loop = loop; this.delay = direction > 0 && this.time === 0 ? this.first?.delay || 0 : 0; }
  get moving() { return this.direction !== 0; }
  advance(ms) {
    if (!this.direction) return false;
    if (this.delay > 0) { this.delay -= ms; return true; }
    this.time += ms * this.direction;
    const swings = /pingpong/.test(this.first?.direction || "");
    if (this.time >= this.total) {
      if (this.loop && swings) { this.time = this.total; this.direction = -1; }
      else if (this.loop) this.time %= this.total;
      else { this.time = this.total; this.direction = 0; }
    } else if (this.time <= 0) {
      this.time = 0;
      if (this.loop && swings) { this.direction = 1; this.delay = this.first?.delay || 0; } else this.direction = 0;
    }
    this.apply();
    return true;
  }
  seek(progress) { this.time = progress * this.total; this.apply(); }
  apply() {
    let left = this.time, i = 0;
    while (i < this.steps.length - 1 && left > this.steps[i].duration) { left -= this.steps[i].duration; i += 1; }
    const step = this.steps[i], k = ease(step.duration ? Math.min(left / step.duration, 1) : 1, step), a = this.stops[i], b = this.stops[i + 1], { object } = this.item;
    const s = blend(a.s, b.s, k);
    if (a.size && b.size) { s[0] *= lerp(a.size[0], b.size[0], k); s[1] *= lerp(a.size[1], b.size[1], k); }
    const pose = { p: blend(a.p, b.p, k), r: blend(a.r, b.r, k), s };
    if (this.item.isCamera) this.item.onPose({ ...pose, zoom: lerp(a.zoom, b.zoom, k) });
    else setTransform(object, pose);
  }
}

export function createMotion(world, { still = false } = {}) {
  const tracks = [], targets = new Map(), scrolls = [], switches = new Map();
  const make = (list) => list.map((action) => action.data).filter((data) => data?.type === "Transition").map((data) => { const track = new Track(world, data); if (track.valid) tracks.push(track); return track; }).filter((track) => track.valid);
  let follower = null;
  for (const item of world.items) {
    for (const event of item.node.events || []) {
      if (event.disabled) continue;
      if (event.type === "Follow" && item.light) { follower = item; continue; }
      const list = make(event.actions || []);
      const variables = (event.actions || []).map((action) => action.data).filter((data) => data?.type === "SetVariable").map((data) => data.variableId);
      if (event.type === "Start") { if (!still) list.forEach((track) => track.play(1, track.endless)); }
      else if (event.type === "Scroll") scrolls.push(...list);
      else if (event.type === "VariableChange") { if (event.variableId) switches.set(event.variableId, [...(switches.get(event.variableId) || []), ...list]); }
      else if (["MouseHover", "MousePress", "MouseDown"].includes(event.type) && (list.length || variables.length)) {
        const entry = targets.get(item) || { hover: [], press: [], click: [], variables: [] };
        entry[{ MouseHover: "hover", MousePress: "press", MouseDown: "click" }[event.type]].push(...list);
        entry.variables.push(...variables);
        targets.set(item, entry);
      }
    }
  }
  /** The nearest object, or group it belongs to, that reacts. */
  const targetFor = (item) => { for (let at = item; at; at = at.node.parent < 0 ? null : world.items[at.node.parent]) if (targets.has(at)) return at; return null; };
  return {
    targetFor, follower, reactive: targets.size > 0, scrollable: scrolls.length > 0,
    hover: (item, on) => targets.get(item)?.hover.forEach((track) => track.play(on ? 1 : -1)),
    press(item, on) {
      const entry = targets.get(item);
      entry?.press.forEach((track) => (on ? track.play(1, track.endless) : Object.assign(track, { loop: false, direction: -1, delay: 0 })));
      if (on) entry?.variables.forEach((id) => switches.get(id)?.forEach((track) => track.play(1)));
    },
    click: (item) => targets.get(item)?.click.forEach((track) => track.play(track.time > 0 ? -1 : 1)),
    scroll: (progress) => scrolls.forEach((track) => track.seek(progress)),
    advance(ms) { let busy = false; for (const track of tracks) busy = track.advance(ms) || busy; return busy; },
  };
}
