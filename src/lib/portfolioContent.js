import { normalizeGalleryMedia } from "./galleryMedia.js";
import { projects } from "../data/projects.js";
import { editorialPosts, sketches, EDITORIAL_CATEGORIES, SKETCH_CHAPTERS } from "../data/galleries.js";
import { pieces } from "../data/projectContent.js";
import { pickHomeWork } from "./homeWork.js";
import { registerSeoGallery } from "../data/seoCore.js";
import { getSiteProfile, applySiteProfile } from "../data/siteProfile.js";

const stores = { editorial: editorialPosts, sketches };
// The bundled copies only serve previews and local work, where no published content exists.
const bundled = {
  editorial: () => import("../data/editorial.js").then((module) => module.editorialPosts),
  sketches: () => import("../data/sketches.js").then((module) => module.sketches),
};
let published = null;
let complete = null;
const loading = new Map();

function toRecords(incoming, target) {
  const isProject = target === projects || target === pieces;
  const known = new Map(target.map((item) => [item.slug, item]));
  return incoming.map((item, index) => {
    const record = { ...(isProject ? { roles: [], tools: [], extraLinks: [], description: null, outcome: null, contraUrl: getSiteProfile().contraUrl } : {}), ...known.get(item.slug), ...item, id: item.id || index + 1, order: item.order ?? index };
    if (target === sketches) {
      if (Object.hasOwn(item, "dateISO")) record.date = record.dateISO = item.dateISO;
      else if (Object.hasOwn(item, "date")) record.date = record.dateISO = item.date;
    }
    return normalizeGalleryMedia(record, isProject);
  }).sort((a, b) => a.order - b.order);
}
const replaceRecords = (target, incoming) => target.splice(0, target.length, ...toRecords(incoming, target));

export function applyPortfolioContent(content) {
  if (content?.schemaVersion !== 1 || !["projects", "editorial", "sketches"].every((key) => Array.isArray(content[key]))) return false;
  if (![...content.projects, ...content.editorial, ...content.sketches].every((item) => item && typeof item.slug === "string")) return false;
  published = content;
  applySiteProfile(content.profile);
  replaceRecords(projects, content.projects);
  replaceRecords(pieces, content.projects);
  if (Array.isArray(content.profile?.editorialCategories)) EDITORIAL_CATEGORIES.splice(0, EDITORIAL_CATEGORIES.length, ...content.profile.editorialCategories);
  if (Array.isArray(content.profile?.sketchChapters)) SKETCH_CHAPTERS.splice(0, SKETCH_CHAPTERS.length, ...content.profile.sketchChapters);
  return true;
}

async function fetchComplete() {
  let response = await fetch(`/api/portfolio?v=${published.revision}`);
  // The owner published while this page was open: take the newest version instead.
  if (response.status === 409) response = await fetch("/api/portfolio");
  if (!response.ok) throw new Error("Gallery content is unavailable.");
  const content = await response.json();
  if (!Array.isArray(content?.editorial) || !Array.isArray(content?.sketches)) throw new Error("Gallery content is incomplete.");
  return content;
}

async function galleryRecords(name) {
  if (published && !published.deferred?.includes(name)) return published[name];
  if (published) {
    complete ??= fetchComplete().catch((error) => { complete = null; throw error; });
    try { return (await complete)[name]; } catch { /* The bundled gallery below is better than an empty page. */ }
  }
  return null;
}

export function isGalleryLoaded(name) { return stores[name].length > 0; }

export function loadGallery(name) {
  if (!loading.has(name)) {
    loading.set(name, galleryRecords(name).then(async (records) => {
      // Bundled records already carry their final image addresses.
      if (records) replaceRecords(stores[name], records);
      else stores[name].splice(0, stores[name].length, ...await bundled[name]());
      registerSeoGallery(name, stores[name]);
    }).catch((error) => { loading.delete(name); throw error; }));
  }
  return loading.get(name);
}

/** The server sends the home page its few pictures; previews without a server work them out. */
export function getHomeWork() {
  return published?.home ?? (isGalleryLoaded("editorial") && isGalleryLoaded("sketches") ? pickHomeWork(stores) : null);
}
export async function loadHomeWork() {
  await Promise.all([loadGallery("editorial"), loadGallery("sketches")]);
  return pickHomeWork(stores);
}

/** Starting point for an editor that has nothing saved yet: exactly what the build contains. */
export async function bundledPortfolioContent() {
  const [editorial, sketchbook] = await Promise.all([bundled.editorial(), bundled.sketches()]);
  const content = JSON.parse(JSON.stringify({ schemaVersion: 1, revision: 0, profile: getSiteProfile(), projects, editorial, sketches: sketchbook }));
  for (const group of [content.projects, content.editorial, content.sketches]) {
    for (const item of group) {
      item.nsfw = item.nsfw === true || item.frames?.some((frame) => frame.nsfw === true) || false;
      delete item.suppliedOrder;
      if (item.sourceDateLabel) { item.dateLabel = item.sourceDateLabel; delete item.sourceDateLabel; }
      for (const frame of item.frames || []) {
        frame.asset = frame.full;
        delete frame.file;
        delete frame.videoFile;
      }
    }
  }
  return content;
}

export function readPublishedContent() {
  const element = document.getElementById("portfolio-content");
  if (!element) return null;
  try { return JSON.parse(element.textContent); } catch { return null; }
}
