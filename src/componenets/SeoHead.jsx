import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { projects } from "../data/projects.js";
import { absoluteSeoUrl, getSeoForPath, getStructuredData } from "../data/seoCore.js";
import { isGalleryLoaded } from "../lib/portfolioContent.js";
import dnaHelixFull from "../assets/work/dna-helix-full.png";

function setMeta(attribute, name, content) {
  let tag = document.head.querySelector(`meta[${attribute}="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, name);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

export default function SeoHead() {
  const { pathname } = useLocation();
  const firstPage = useRef(true);

  useEffect(() => {
    const page = getSeoForPath(pathname);
    const project = page.kind === "project" && !page.sensitive && projects.find((item) => item.id === page.project.id);
    const mediaImage = project && (project.poster || (project.mediaType === "video" ? project.thumbWebp : project.full || (project.slug === "dna-helix" ? dnaHelixFull : project.heroWebp)));
    const image = absoluteSeoUrl(mediaImage, page.context.siteUrl) || page.image;
    document.title = page.title;
    setMeta("name", "description", page.description);
    setMeta("name", "robots", page.robots);
    setMeta("property", "og:type", "website");
    setMeta("property", "og:site_name", page.siteName);
    setMeta("property", "og:title", page.title);
    setMeta("property", "og:description", page.description);
    setMeta("property", "og:url", page.canonical);
    setMeta("property", "og:image", image);
    setMeta("property", "og:image:alt", page.title);
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", page.title);
    setMeta("name", "twitter:description", page.description);
    setMeta("name", "twitter:image", image);

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (["notFound", "admin"].includes(page.kind)) {
      canonical?.remove();
    } else if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    if (canonical && !["notFound", "admin"].includes(page.kind)) canonical.href = page.canonical;

    let schema = document.head.querySelector('#page-structured-data');
    // The server already described the page a visitor or crawler landed on.
    const landed = firstPage.current;
    firstPage.current = false;
    if (landed && schema) return;
    const gallery = ["editorial", "sketches"].includes(page.kind) ? page.kind : null;
    const data = gallery && !isGalleryLoaded(gallery) ? null : getStructuredData(page, image);
    if (!data) {
      schema?.remove();
    } else if (!schema) {
      schema = document.createElement("script");
      schema.id = "page-structured-data";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    if (data) schema.textContent = JSON.stringify(data);
  }, [pathname]);

  return null;
}
