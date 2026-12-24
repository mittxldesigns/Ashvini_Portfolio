// The site's own 3D models (public/scenes). Matching by scene keeps a model attached to the
// exact scene it was made from: if the owner links a different scene, the old model steps aside.
const BY_SCENE = {
  "jXEeiYImnNo-xkP9": "nothing-headphones",
  "OTRUzpGWHaubpEPX": "teenage-engineering-tp7",
  "kdqhqPUq6EiMChKd": "mebrafino",
  "yEU3-rshpVEnZpOO": "head-animation",
  "AudUg-Rg6HK6vyGz": "cmf-headphones-pro",
  "jopYXnsC3tdHKmh7": "helix-animation",
  "JpuhRvZr5uM0NUsL": "worklouder-keypad",
  "hY3qIr45CrkA3skJ": "patek-philippe",
  "h0Vxy9FByCAJOujC": "labyrinth-orb",
  "BrvRczWQQJRmAnHS": "petal-spiral",
  "ETZoGHGU-gWBxlR8": "chrome-ak47",
  "QwfwSb7Mgrojmw3X": "eneftro-card",
  "3vQwrcy4RfqSLaaZ": "dna-helix",
};
// Projects added in the editor without a scene link.
const BY_PROJECT = {
  "new-work-6e16d93f": "earth",
  "new-work-087c8a4a": "music-sampler-tm4",
  "new-work-579df2b6": "cmf-headphones-white",
};

export function modelFor(project) {
  const scene = /^https:\/\/prod\.spline\.design\/([A-Za-z0-9_-]+)\/scene\.splinecode/.exec(project?.splineScene || "")?.[1];
  const name = scene ? BY_SCENE[scene] : BY_PROJECT[project?.slug];
  return name ? `/scenes/${name}` : null;
}

/** Projects led by a video open on the video; everything else opens on the live model. */
export function defaultProjectView(project) {
  const cover = project?.frames?.[0]?.mediaType || project?.mediaType;
  return modelFor(project) && cover !== "video" ? "interactive" : "media";
}
