# Ashvini Kumar — 3D portfolio

Live portfolio: [bettercallashvini.com](https://bettercallashvini.com/)

Selected product models, interactive scenes, and motion studies by Ashvini Kumar. The site is built with React and Vite, with Spline scenes on supported desktop devices and lightweight still renders on smaller screens.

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
