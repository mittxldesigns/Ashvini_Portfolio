# Ashvini Kumar — 3D portfolio

Live portfolio: [bettercallashvini.com](https://bettercallashvini.com/)

Selected product models, interactive scenes, and motion studies by Ashvini Kumar. The site is built with React and Vite. The 3D models run on the site's own Three.js viewer (`src/lib/viewer`), on desktop and phones, with no outside service.

## Local development

```bash
npm install
npm run dev
```

`npm run build` produces the site in `dist/`, including route-specific HTML, a sitemap, and a 404 page for Cloudflare Pages.

## Releasing

The site has two parts: the frontend on Cloudflare Pages and the owner CMS Worker in `backend/`, which sits in front of it. Release them together, **Pages first, then the Worker**:

```bash
npm run build
npx wrangler pages deploy dist --project-name ashvini-portfolio --branch main
cd backend && npx wrangler deploy
```

The Worker keeps rendered pages in Cloudflare's edge cache under its own version number. Deploying it after Pages starts a fresh cache, so no visitor receives HTML that points at files from the previous build. Published edits appear immediately for the owner and within about 30 seconds plus one visit elsewhere.

## 3D models

`public/scenes/<name>.json` describes a model (parts, materials, lights, interactions) and `<name>.bin` holds its geometry and images. `src/data/models.js` says which project shows which model.

To add one, export the scene once from Spline, then:

1. In a scratch folder with `@splinetool/runtime` installed, load the scene in a browser and run `extract()` from `scripts/scenes/extract.js`. Save the results as `raw/<scene id>.json` and `.bin`.
2. Add the scene to `scripts/scenes/scenes.mjs`.
3. Run `node scripts/scenes/pack.mjs raw public/scenes`.
4. Add it to `src/data/models.js` and compare it with the original render.

Spline is only the drawing tool here. Nothing on the live site loads from it.
