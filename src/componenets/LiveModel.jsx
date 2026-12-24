import { useEffect, useRef, useState } from "react";
import { transitionsSettled } from "../lib/viewTransition.js";
import "./LiveModel.css";

const matches = (query) => window.matchMedia(query).matches;

/** Desktop opens the model by itself. Phones and data savers get a button, so nothing heavy loads unasked. */
function opensByItself() {
  return matches("(hover: hover) and (pointer: fine) and (min-width: 901px)") && !matches("(prefers-reduced-motion: reduce)") && !navigator.connection?.saveData;
}
const idle = () => new Promise((resolve) => ("requestIdleCallback" in window ? requestIdleCallback(resolve, { timeout: 1200 }) : setTimeout(resolve, 200)));

/** Starts with the viewer code still on its way, so a slow connection waits once instead of twice. */
function loadFiles(url, signal) {
  const get = async (path, type) => { const response = await fetch(path, { signal }); if (!response.ok) throw new Error(`Model file unavailable (${response.status}).`); return response[type](); };
  const files = Promise.all([get(`${url}.json`, "json"), get(`${url}.bin`, "arrayBuffer")]);
  files.catch(() => {}); // Whoever waits for the files reports the problem.
  return files;
}

export default function LiveModel({ url, title, onLive }) {
  const canvasRef = useRef(null);
  const modelRef = useRef(null);
  const [wanted, setWanted] = useState(opensByItself);
  const [phase, setPhase] = useState("closed"); // closed, loading, live, failed
  const [attempt, setAttempt] = useState(0);
  const [scroll, setScroll] = useState(null);

  useEffect(() => {
    if (!wanted) return undefined;
    const controller = new AbortController(), { signal } = controller, canvas = canvasRef.current;
    let model = null;
    const lost = (event) => { event.preventDefault(); onLive(false); setPhase("failed"); };
    canvas.addEventListener("webglcontextlost", lost);
    (async () => {
      setPhase("loading");
      await transitionsSettled();
      await idle();
      if (signal.aborted) return;
      const files = loadFiles(url, signal);
      const { openModel } = await import("../lib/viewer/index.js");
      model = await openModel(canvas, files, { signal, touch: matches("(pointer: coarse)"), still: matches("(prefers-reduced-motion: reduce)") });
      if (signal.aborted) { model.close(); return; }
      modelRef.current = model;
      if (model.scrollable) { setScroll({ value: model.scroll, label: model.scrollLabel }); model.onScroll = (value) => setScroll((current) => ({ ...current, value })); }
      setPhase("live");
      onLive(true);
    })().catch((error) => {
      if (signal.aborted || error?.name === "AbortError") return;
      console.warn("3D model unavailable:", error);
      onLive(false);
      setPhase("failed");
    });
    return () => {
      controller.abort();
      canvas.removeEventListener("webglcontextlost", lost);
      model?.close();
      modelRef.current = null;
      onLive(false);
    };
  }, [url, wanted, attempt, onLive]);

  const close = () => { setWanted(false); setPhase("closed"); setScroll(null); };

  return (
    <>
      {wanted && <canvas key={attempt} ref={canvasRef} className="project-live" tabIndex={phase === "live" ? 0 : -1} role="img" aria-label={`3D model of ${title}. Drag to turn it, or use the left and right arrow keys.`} />}
      <div className="model-bar">
        {phase === "closed" && <button type="button" className="project-open-3d" onClick={() => setWanted(true)}>Open in 3D</button>}
        {phase === "loading" && <p role="status">Loading 3D</p>}
        {phase === "failed" && <><p role="status">The 3D model didn’t load. The render is still here.</p><button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button></>}
        {phase === "live" && scroll && <label>{scroll.label}<input type="range" min="0" max="1" step="0.01" value={scroll.value} onChange={(event) => { const value = Number(event.target.value); setScroll((current) => ({ ...current, value })); modelRef.current?.setScroll(value); }} /></label>}
        {phase === "live" && !scroll && <p className="model-hint">Drag to turn</p>}
        {phase === "live" && !opensByItself() && <button type="button" onClick={close}>Close 3D</button>}
      </div>
    </>
  );
}
