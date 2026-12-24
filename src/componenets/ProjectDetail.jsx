import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import HeaderNav from "./HeaderNav.jsx";
import ProjectStrip from "./ProjectStrip.jsx";
import LiveModel from "./LiveModel.jsx";
import TransitionLink from "./TransitionLink.jsx";
import ArtworkWarning from "./ArtworkWarning.jsx";
import SketchLightboxImage from "./SketchLightboxImage.jsx";
import { getSiteProfile } from "../data/siteProfile.js";
import { defaultProjectView, modelFor } from "../data/models.js";
import "./SplineLinkField.css";
import dnaHelixFull from "../assets/work/dna-helix-full.png";
import {
  projects,
  CONTRA_PROFILE,
  getProjectById,
  decodeThumb,
  preloadHero,
} from "../data/projects.js";
import { displayImage } from "../lib/displayImage.js";
import { gridState } from "../lib/gridState.js";
import {
  isViewTransitionRunning,
  withViewTransition,
} from "../lib/viewTransition.js";

const pad = (n) => String(n).padStart(2, "0");

const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };

const linkLabel = (url) =>
  url.includes("community.spline.design")
    ? "Open in Spline Community"
    : url.includes("spline.design")
      ? "View Spline Scene"
      : "Visit Site";

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const project = getProjectById(id);
  const [heroLoadedId, setHeroLoadedId] = useState(null);
  const [liveId, setLiveId] = useState(null);
  const [consentId, setConsentId] = useState(null);
  const [frameSelection, setFrameSelection] = useState({ projectId: null, index: 0 });
  const [viewSelection, setViewSelection] = useState({ projectId: null, view: "media" });
  const projectId = project?.id;
  const onLive = useCallback(
    (live) => setLiveId(live ? projectId : null),
    [projectId]
  );
  // Arriving via the shared-element transition: the hero is already flying
  // into place, so skip its own entrance animation.
  const [arrivedByMorph] = useState(isViewTransitionRunning);
  const stageRef = useRef(null);

  const index = projects.findIndex((p) => p.id === project?.id);
  const prev = projects[(index - 1 + projects.length) % projects.length];
  const next = projects[(index + 1) % projects.length];

  const select = useCallback(
    (nextId) => {
      const target = getProjectById(nextId);
      withViewTransition(
        "swap",
        () => navigate(`/portfolio/${nextId}`, { replace: true }),
        () => decodeThumb(target)
      );
    },
    [navigate]
  );

  const close = useCallback(() => {
    gridState.returnToId = project?.id ?? null;
    withViewTransition("close", () => navigate("/portfolio"));
  }, [navigate, project?.id]);

  useEffect(() => {
    if (!project) return;
    preloadHero(prev);
    preloadHero(next);
    const onKey = (e) => {
      if (e.target.closest?.("input, textarea, .project-view-modes, .project-frame-nav")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") select(next.id);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") select(prev.id);
      else if (e.key === "Escape") close();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, prev, next, select, close]);

  // Gentle parallax tilt on the render, following the pointer.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !window.matchMedia("(hover: hover)").matches) return;
    let raf = 0;
    const onMove = (e) => {
      if (stage.querySelector("video, .is-live")) {
        stage.style.setProperty("--ry", "0deg"); stage.style.setProperty("--rx", "0deg"); return;
      }
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        stage.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
        stage.style.setProperty("--rx", `${(-y * 10).toFixed(2)}deg`);
      });
    };
    const onLeave = () => {
      stage.style.setProperty("--ry", "0deg");
      stage.style.setProperty("--rx", "0deg");
    };
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  if (!project) {
    return (
      <>
        <HeaderNav />
        <div className="project project-missing">
          <p className="para">Project not found.</p>
          <TransitionLink className="cta" to="/portfolio">
            Back to all work
          </TransitionLink>
        </div>
      </>
    );
  }

  if (project.nsfw && consentId !== project.id) return <><HeaderNav /><main className="project-sensitive-gate"><ArtworkWarning item={project} titleId="project-warning-title" onClose={close} onReveal={() => setConsentId(project.id)} /></main></>;
  const frames = project.frames || [];
  const frameIndex = frameSelection.projectId === project.id ? frameSelection.index : 0;
  const frame = frames[frameIndex];
  const model = modelFor(project);
  const view = model ? (viewSelection.projectId === project.id ? viewSelection.view : defaultProjectView(project)) : "media";
  const interactive = view === "interactive";
  const renderedFrame = interactive && frame?.mediaType === "video"
    ? { ...frame, mediaType: "image", video: null, full: frame.poster || frame.thumbWebp || project.thumbWebp }
    : frame;
  // The model is right here, so links that only open it on another site are left out.
  const elsewhere = (url) => url && !(model && /(^|\.)spline\.design$/.test(hostOf(url)));
  const links = [project.externalLink && { url: project.externalLink, label: linkLabel(project.externalLink) }, ...project.extraLinks].filter((link) => link && elsewhere(link.url));
  const isCaseStudy = project.roles.length > 0;
  const isDna = project.slug === "dna-helix";
  const meta = [
    ["Role", project.roles.join(", ")],
    ["Tools", project.tools.join(", ")],
    ["Outcome", project.outcome],
  ].filter(([, value]) => value);

  return (
    <>
      <HeaderNav />
      <div className="project">
        <ProjectStrip activeId={project.id} onSelect={select} />

        <section className="project-info" key={project.id}>
          <a
            className="project-back reveal"
            href="/portfolio"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              close();
            }}
          >
            ← All work
          </a>
          <p className="project-index reveal" style={{ "--d": "40ms" }}>
            {pad(index + 1)} <span>/ {pad(projects.length)}</span>
          </p>
          <h1 className="project-title reveal" style={{ "--d": "90ms" }}>
            {project.title}
          </h1>
          {project.description && (
            <p className="project-desc reveal" style={{ "--d": "140ms" }}>
              {project.description}
            </p>
          )}

          {meta.length > 0 && (
            <dl className="project-meta reveal" style={{ "--d": "190ms" }}>
              {meta.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {model && frames.length > 0 && <nav className="project-view-modes" aria-label="Project view">
            <button type="button" aria-pressed={interactive} onClick={() => setViewSelection({ projectId: project.id, view: "interactive" })}>Interactive 3D</button>
            <button type="button" aria-pressed={!interactive} onClick={() => setViewSelection({ projectId: project.id, view: "media" })}>Renders &amp; video</button>
          </nav>}
          {!interactive && frames.length > 1 && <nav className="project-frame-nav" aria-label="Project media">
            <button type="button" onClick={() => setFrameSelection({ projectId: project.id, index: (frameIndex - 1 + frames.length) % frames.length })} aria-label="Previous project media">←</button><span>{frameIndex + 1} / {frames.length}</span><button type="button" onClick={() => setFrameSelection({ projectId: project.id, index: (frameIndex + 1) % frames.length })} aria-label="Next project media">→</button>
          </nav>}

          <div className="project-inquiry reveal" style={{ "--d": "240ms" }}>
            <p>Need 3D for your next project?</p>
            <a
              href={project.contraUrl || getSiteProfile().contraUrl || CONTRA_PROFILE}
              target="_blank"
              rel="noreferrer"
              aria-label="Message Ashvini about a project on Contra"
            >
              Message Ashvini <span aria-hidden="true">↗︎</span>
            </a>
          </div>

          {(links.length > 0 || isCaseStudy) && (
            <div className="project-links reveal" style={{ "--d": "260ms" }}>
              {links.map((link) => (
                <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
                  {link.label} <span aria-hidden="true">↗︎</span>
                </a>
              ))}
              {isCaseStudy && (
                <a href={project.contraUrl} target="_blank" rel="noreferrer">
                  See this work on Contra <span aria-hidden="true">↗︎</span>
                </a>
              )}
            </div>
          )}

          <div className="project-pager reveal" style={{ "--d": "290ms" }}>
            <button type="button" onClick={() => select(prev.id)}>
              ↑ <span>{prev.title}</span>
            </button>
            <button type="button" onClick={() => select(next.id)}>
              ↓ <span>{next.title}</span>
            </button>
          </div>
        </section>

        <div className="project-stage" ref={stageRef}>
          <div className="project-glow" />
          <div
            className={[
              "project-hero",
              !arrivedByMorph && "is-intro",
              interactive && liveId === project.id && "is-live",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ viewTransitionName: "hero" }}
          >
            <div className="project-hero-motion">
              {renderedFrame ? <SketchLightboxImage key={`${renderedFrame.full}-${view}`} item={{ ...project, ...renderedFrame, full: renderedFrame.mediaType === "video" ? renderedFrame.full : displayImage(renderedFrame.full), slug: `${project.slug}-${frameIndex}` }} /> : isDna ? (
                <img
                  className="project-hero-full project-hero-full--dna is-loaded"
                  src={dnaHelixFull}
                  alt={project.title}
                  draggable={false}
                />
              ) : (
                <>
                  <picture key={`thumb-${project.id}`}>
                    <source srcSet={project.thumbAvif} type="image/avif" />
                    <img
                      className="project-hero-thumb"
                      src={project.thumbWebp}
                      alt=""
                      draggable={false}
                    />
                  </picture>
                  <picture key={project.id}>
                    <source srcSet={project.heroAvif} type="image/avif" />
                    <img
                      className={heroLoadedId === project.id ? "project-hero-full is-loaded" : "project-hero-full"}
                      src={displayImage(project.heroWebp)}
                      alt={project.title}
                      draggable={false}
                      decoding="async"
                      onLoad={() => setHeroLoadedId(project.id)}
                    />
                  </picture>
                </>
              )}
            </div>
            {interactive && <LiveModel key={project.id} url={model} title={project.title} onLive={onLive} />}
          </div>
        </div>
      </div>
    </>
  );
}
