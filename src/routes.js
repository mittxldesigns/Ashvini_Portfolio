import { bundledPortfolioContent, loadGallery } from "./lib/portfolioContent.js";
import { lazyRoute } from "./lib/lazyRoute.jsx";

const page = (module) => module.default;

export const Portfolio = lazyRoute(() => import("./componenets/PortfolioPage.jsx").then(page));
export const ProjectDetail = lazyRoute(() => import("./componenets/ProjectDetail.jsx").then(page));
export const About = lazyRoute(() => import("./componenets/About.jsx").then(page));
export const Editorial = lazyRoute(() => Promise.all([import("./componenets/Editorial.jsx"), loadGallery("editorial")]).then(([module]) => page(module)));
export const Sketches = lazyRoute(() => Promise.all([import("./componenets/Sketches.jsx"), loadGallery("sketches")]).then(([module]) => page(module)));
export const SketchLoaderPreview = lazyRoute(() => import("./componenets/SketchbookLoaderPreview.jsx").then(page));
export const Admin = lazyRoute(() => Promise.all([import("./componenets/AdminPage.jsx"), bundledPortfolioContent()]).then(([module, content]) => module.createAdminPage(content)));

const routes = [
  [/^\/portfolio\/?$/, Portfolio],
  [/^\/portfolio\/[^/]+\/?$/, ProjectDetail],
  [/^\/about\/?$/, About],
  [/^\/editorial\/?$/, Editorial],
  [/^\/sketches\/?$/, Sketches],
  [/^\/admin(\/|$)/, Admin],
];

export function preloadRoute(pathname) {
  const match = routes.find(([pattern]) => pattern.test(pathname));
  return match ? match[1].preload() : Promise.resolve();
}

// Once the landing page is up, fetch the other pages' code so every click is instant.
export function warmRoutes() {
  const connection = navigator.connection;
  if (connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || "")) return;
  const start = () => { for (const route of [Portfolio, ProjectDetail, Editorial, Sketches, About]) route.preload().catch(() => {}); };
  const whenIdle = () => ("requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 4000 }) : setTimeout(start, 1500));
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
