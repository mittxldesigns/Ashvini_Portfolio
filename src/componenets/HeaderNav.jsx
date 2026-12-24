import { useLocation, useMatch } from "react-router-dom";
import TransitionLink from "./TransitionLink.jsx";
import { gridState } from "../lib/gridState.js";
import { CONTRA_PROFILE } from "../data/projects.js";
import { getSiteProfile } from "../data/siteProfile.js";
import "./HeaderNav.css";

const PAGES = [["/portfolio", "3D"], ["/editorial", "Social"], ["/sketches", "Sketches"], ["/about", "About"]];

export default function HeaderNav() {
  const profile = getSiteProfile();
  const detail = useMatch("/portfolio/:id");
  const { pathname } = useLocation();
  const room = pathname.startsWith("/sketches") ? "paper" : pathname.startsWith("/editorial") ? "canvas" : "dark";

  return (
    <header className={`headernav headernav--${room}`}>
      <TransitionLink
        className="name"
        to={detail ? "/portfolio" : "/"}
        kind={detail ? "close" : "page"}
        onBeforeNavigate={() => { if (detail) gridState.returnToId = Number(detail.params.id); }}
        aria-label={detail ? "Back to all 3D work" : "Home"}
      >
        {profile.name.split(" ")[0]}
      </TransitionLink>
      <nav aria-label="Main">
        {PAGES.map(([path, label]) => (
          <TransitionLink key={path} to={path} aria-current={pathname.startsWith(path) ? "page" : undefined}>{label}</TransitionLink>
        ))}
      </nav>
      <a className="header-contact" href={profile.contraUrl || CONTRA_PROFILE} target="_blank" rel="noreferrer">Start a project</a>
    </header>
  );
}
