import { useEffect, useRef, useState } from "react";
import TransitionLink from "./TransitionLink.jsx";
import { CONTRA_PROFILE, decodeThumb, preloadThumb, projects } from "../data/projects.js";
import { computeLayout, originForProject } from "../lib/gridLayout.js";
import { gridState } from "../lib/gridState.js";
import { displayImage } from "../lib/displayImage.js";
import { pickHomeObjects, splitName } from "../lib/homeWork.js";
import { getHomeWork, loadHomeWork } from "../lib/portfolioContent.js";
import { tagSharedElement } from "../lib/viewTransition.js";
import { getSiteProfile } from "../data/siteProfile.js";
import "./Home.css";

const SWAP_MS = 2200;
const MAX_SWAPS = 15; // Moves enough to show range, then rests.

const asObject = (project) => ({ id: project.id, title: project.title, thumbAvif: project.heroAvif, thumbWebp: displayImage(project.heroWebp) });

function decode(item) {
  const image = new Image();
  image.src = item.thumbAvif || item.thumbWebp;
  return image.decode ? image.decode() : Promise.resolve();
}

function Piece({ item, imageRef }) {
  return (
    <span className="hm-piece">
      {item && (
        <picture key={item.thumbWebp}>
          {item.thumbAvif && <source srcSet={item.thumbAvif} type="image/avif" />}
          <img ref={imageRef} src={item.thumbWebp} alt={item.title} fetchPriority="high" draggable="false" />
        </picture>
      )}
    </span>
  );
}

const Letters = ({ text }) => (
  <span className="hm-letters" aria-hidden="true">{[...text].map((letter, i) => <span key={i}>{letter}</span>)}</span>
);

export default function Home() {
  const profile = getSiteProfile();
  const [work, setWork] = useState(getHomeWork);
  const [objects] = useState(() => pickHomeObjects(projects, profile.homeHeroProjectId).map(asObject));
  const [turn, setTurn] = useState([0, 0, 0]);
  const [resting, setResting] = useState(false);
  const objectRef = useRef(null);
  const progress = useRef({ swaps: 0, position: [0, 0, 0] });
  const [first, second, third] = splitName(profile.name);
  const lists = [objects, work?.covers ?? [], work?.drawings ?? []];
  const current = lists.map((list, i) => list[turn[i] % (list.length || 1)]);
  const featured = projects.find((project) => project.id === current[0]?.id);

  useEffect(() => {
    if (work) return undefined;
    let active = true;
    loadHomeWork().then((loaded) => { if (active) setWork(loaded); }).catch(() => {});
    return () => { active = false; };
  }, [work]);

  // One band changes at a time, and only once its next picture is ready to show.
  useEffect(() => {
    if (!work || resting || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let active = true;
    const state = progress.current;
    const sources = [objects, work.covers, work.drawings];
    const timer = setInterval(async () => {
      if (document.hidden) return;
      if (state.swaps >= MAX_SWAPS) { clearInterval(timer); return; }
      const band = [1, 0, 1, 2][state.swaps % 4];
      state.swaps += 1;
      const list = sources[band];
      if (list.length < 2) return;
      const next = (state.position[band] + 1) % list.length;
      try { await decode(list[next]); } catch { return; }
      if (!active) return;
      state.position[band] = next;
      setTurn([...state.position]);
    }, SWAP_MS);
    return () => { active = false; clearInterval(timer); };
  }, [work, objects, resting]);

  useEffect(() => { if (featured) preloadThumb(featured); }, [featured]);

  const enterGrid = () => {
    if (!featured) return;
    const rect = objectRef.current?.getBoundingClientRect();
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    gridState.position = originForProject(computeLayout(), featured.id, center);
    gridState.zoom = 1;
    gridState.homeFeaturedId = featured.id;
    gridState.homeTarget = center;
    gridState.showHint = !gridState.visited;
    gridState.visited = true;
    tagSharedElement(objectRef.current, "hero");
  };
  const hold = { onPointerEnter: () => setResting(true), onPointerLeave: () => setResting(false), onFocus: () => setResting(true), onBlur: () => setResting(false) };

  return (
    <main className="hm">
      <header className="hm-head">
        <div>
          <h1>{profile.name}</h1>
          <p>{profile.tagline}</p>
        </div>
        <ul>{String(profile.homeCred || "").split(" · ").filter(Boolean).map((line) => <li key={line}>{line}</li>)}</ul>
        <nav aria-label="About and contact">
          <TransitionLink to="/about">About</TransitionLink>
          <a href={profile.contraUrl || CONTRA_PROFILE} target="_blank" rel="noreferrer">Start a project</a>
        </nav>
      </header>

      <TransitionLink className="hm-band hm-3d" to="/portfolio" kind="home-to-grid" onBeforeNavigate={enterGrid} beforeNavigate={() => (featured ? decodeThumb(featured) : undefined)} {...hold}>
        <Piece item={current[0]} imageRef={objectRef} />
        <Letters text={first} />
        <span className="hm-label"><b>3D &amp; Web3D</b><i>{projects.length} projects</i></span>
      </TransitionLink>

      <TransitionLink className="hm-band hm-social" to="/editorial" {...hold}>
        <Piece item={current[1]} />
        <Letters text={second} />
        <span className="hm-label"><b>Social &amp; editorial</b>{work && <i>{work.coverCount} posts</i>}</span>
      </TransitionLink>

      <TransitionLink className="hm-band hm-paper" to="/sketches" {...hold}>
        <Piece item={current[2]} />
        <span className="hm-letters hm-cut" aria-hidden="true">
          {[...third].map((letter, i) => <img key={i} src={`/cutout/${encodeURIComponent(letter.toUpperCase())}.webp`} alt="" draggable="false" />)}
        </span>
        <span className="hm-label"><b>Sketchbook</b>{work && <i>{work.drawingCount} drawings</i>}</span>
      </TransitionLink>
    </main>
  );
}
