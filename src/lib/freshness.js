// Pages come from a cache close to the visitor. After the owner publishes, the first page a
// location serves can be the previous version, so each visit checks once and catches up.
const KEY = "ashvini-caught-up-to";
let outdated = false;

/** Links use this to load the next page fresh instead of continuing with old content. */
export const isOutdated = () => outdated;

export async function catchUp(have, { fetchImpl = fetch, reload = () => window.location.reload(), store = window.sessionStorage, touched = () => false } = {}) {
  if (!Number.isSafeInteger(have)) return "unknown";
  try {
    const response = await fetchImpl(`/api/revision?have=${have}`);
    if (!response.ok) return "unknown";
    const { revision } = await response.json();
    if (!Number.isSafeInteger(revision) || revision <= have) return "current";
    outdated = true;
    // One reload per version at most, and never under someone who is already using the page.
    if (touched()) return "later";
    try { if (Number(store.getItem(KEY)) >= revision) return "later"; store.setItem(KEY, String(revision)); } catch { return "later"; }
    reload();
    return "reloaded";
  } catch { return "unknown"; }
}

export function watchFreshness(have) {
  let used = false;
  const mark = () => { used = true; };
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(type, mark, { once: true, passive: true });
  const run = () => catchUp(have, { touched: () => used });
  if (document.readyState === "complete") run(); else window.addEventListener("load", run, { once: true });
}
