import HeaderNav from "./HeaderNav.jsx";
import TransitionLink from "./TransitionLink.jsx";

export default function NotFound() {
  return (
    <>
      <HeaderNav />
      <main className="not-found">
        <h1>Nothing at this address.</h1>
        <p>The link may be old or mistyped. The work is all still here.</p>
        <nav aria-label="Where to go next">
          <TransitionLink to="/portfolio">3D work</TransitionLink>
          <TransitionLink to="/editorial">Social &amp; editorial</TransitionLink>
          <TransitionLink to="/sketches">Sketchbook</TransitionLink>
          <TransitionLink to="/about">About</TransitionLink>
        </nav>
      </main>
    </>
  );
}
