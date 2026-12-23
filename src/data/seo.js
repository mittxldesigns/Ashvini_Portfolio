// Full search metadata for Node (prerender, tests) and the Worker. The browser uses seoCore.js
// directly, so visitors do not download both galleries just to set a page title.
import { posts } from "./editorialContent.js";
import { sketches } from "./sketchesContent.js";
import { registerSeoGallery } from "./seoCore.js";

registerSeoGallery("editorial", posts);
registerSeoGallery("sketches", sketches);

export * from "./seoCore.js";
