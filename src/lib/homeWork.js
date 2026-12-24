// What the home page shows, chosen the same way by the Worker, the build and the browser.
const image = (item) => ({ title: item.title, thumbAvif: item.thumbAvif || null, thumbWebp: item.thumbWebp });
const shown = (item) => item && item.nsfw !== true && item.mediaType !== "video" && item.thumbWebp;

/** "Ashvini" becomes Ash / vi / ni: one part for each kind of work. */
export function splitName(name) {
  const letters = [...String(name || "Portfolio").trim().split(/\s+/)[0]];
  const first = Math.ceil(letters.length / 3), second = Math.ceil((letters.length - first) / 2);
  return [letters.slice(0, first), letters.slice(first, first + second), letters.slice(first + second)].map((part) => part.join(""));
}

export function pickHomeWork({ editorial = [], sketches = [] }) {
  const covers = editorial.filter(shown);
  return {
    covers: [...covers.filter((post) => post.highlight), ...covers.filter((post) => !post.highlight)].slice(0, 5).map(image),
    drawings: sketches.filter((item) => shown(item) && item.height > item.width).slice(0, 4).map(image),
    coverCount: editorial.length,
    drawingCount: sketches.length,
  };
}

/** Renders with a transparent background, led by the owner's choice. */
export function pickHomeObjects(projects, heroId) {
  const objects = projects.filter((project) => !project.nsfw && project.heroWebp && (project.heroAvif || project.id === heroId) && project.slug !== "dna-helix");
  return [...objects.filter((project) => project.id === heroId), ...objects.filter((project) => project.id !== heroId)].slice(0, 6);
}

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const picture = (item, priority) => item ? `<picture>${item.thumbAvif ? `<source srcset="${escape(item.thumbAvif)}" type="image/avif">` : ""}<img src="${escape(item.thumbWebp)}" alt="${escape(item.title)}"${priority ? ' fetchpriority="high"' : ""}></picture>` : "";
const letters = (part) => [...part].map((letter) => `<span>${escape(letter)}</span>`).join("");

/** First paint of the home page. componenets/Home.jsx renders the same elements and classes. */
export function homeShellHtml(profile, projects, work) {
  const [first, second, third] = splitName(profile.name);
  const object = pickHomeObjects(projects, profile.homeHeroProjectId)[0];
  const lines = String(profile.homeCred || "").split(" · ").filter(Boolean).map((line) => `<li>${escape(line)}</li>`).join("");
  return `<main class="hm"><header class="hm-head"><div><h1>${escape(profile.name)}</h1><p>${escape(profile.tagline)}</p></div><ul>${lines}</ul><nav aria-label="About and contact"><a href="/about">About</a>${profile.contraUrl ? `<a href="${escape(profile.contraUrl)}">Start a project</a>` : ""}</nav></header>`
    + `<a class="hm-band hm-3d" href="/portfolio"><span class="hm-piece">${object ? picture({ title: object.title, thumbAvif: object.heroAvif, thumbWebp: object.heroWebp }, true) : ""}</span><span class="hm-letters" aria-hidden="true">${letters(first)}</span><span class="hm-label"><b>3D &amp; Web3D</b><i>${projects.length} projects</i></span></a>`
    + `<a class="hm-band hm-social" href="/editorial"><span class="hm-piece">${picture(work.covers[0], true)}</span><span class="hm-letters" aria-hidden="true">${letters(second)}</span><span class="hm-label"><b>Social &amp; editorial</b><i>${work.coverCount} posts</i></span></a>`
    + `<a class="hm-band hm-paper" href="/sketches"><span class="hm-piece">${picture(work.drawings[0], true)}</span><span class="hm-letters hm-cut" aria-hidden="true">${[...third].map((letter) => `<img src="/cutout/${encodeURIComponent(letter.toUpperCase())}.webp" alt="">`).join("")}</span><span class="hm-label"><b>Sketchbook</b><i>${work.drawingCount} drawings</i></span></a></main>`;
}
