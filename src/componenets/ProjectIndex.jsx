import { useState } from "react";
import TransitionLink from "./TransitionLink.jsx";
import { decodeThumb, projects, thumbSrc } from "../data/projects.js";
import { getSiteProfile } from "../data/siteProfile.js";
import "./ProjectIndex.css";

// Every project by name, for people who know what they are looking for.
export default function ProjectIndex() {
  const [active, setActive] = useState(projects[0]);
  return (
    <main className="px">
      <h1 className="sr-only">3D work by {getSiteProfile().name}</h1>
      <ul>
        {projects.map((project) => (
          <li key={project.id}>
            <TransitionLink to={`/portfolio/${project.id}`} kind="open" beforeNavigate={() => decodeThumb(project)} onPointerEnter={() => setActive(project)} onFocus={() => setActive(project)}>
              <img className={project.nsfw ? "is-sensitive" : undefined} src={thumbSrc(project)} alt="" width="64" height="64" loading="lazy" />
              <b>{project.title}</b>
              <span>{project.tools.join(", ")}</span>
            </TransitionLink>
          </li>
        ))}
      </ul>
      <div className="px-preview" aria-hidden="true">{active && <img key={active.id} className={active.nsfw ? "is-sensitive" : undefined} src={thumbSrc(active)} alt="" />}</div>
    </main>
  );
}
