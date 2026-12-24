import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import HeaderNav from "./HeaderNav.jsx";
import TransitionLink from "./TransitionLink.jsx";
import { CONTRA_PROFILE } from "../data/projects.js";
import { EDITORIAL_CATEGORIES, editorialPosts } from "../data/galleries.js";
import { getSiteProfile } from "../data/siteProfile.js";
import SketchLightboxImage from "./SketchLightboxImage.jsx";
import ArtworkWarning from "./ArtworkWarning.jsx";
import { moveGallerySelection } from "../lib/galleryNavigation.js";
import { filterPosts, postDate, readArchiveView, slideCount } from "../lib/archive.js";
import { mayPreloadArtwork, needsArtworkConsent } from "../lib/artworkConsent.js";
import { fullSketchImages, warmSketchNeighbors } from "../lib/sketchImageCache.js";
import "./Editorial.css";

const VIEWS = [["wall", "Wall"], ["feed", "Feed"], ["list", "List"]];

function Thumb({ post, eager = false }) {
  return (
    <picture className={post.nsfw ? "is-sensitive" : undefined}>
      {post.thumbAvif && <source srcSet={post.thumbAvif} type="image/avif" />}
      <img
        src={post.thumbWebp}
        alt={`${post.title}, social post${post.client ? ` designed for ${post.client}` : ""}`}
        width={post.width || 1080}
        height={post.height || 1350}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        decoding="async"
        draggable="false"
      />
    </picture>
  );
}

const slides = (post) => (slideCount(post) > 1 ? `${slideCount(post)} slides` : "");

function Choices({ label, options, value, onChange }) {
  return (
    <div className="so-choices" role="group" aria-label={label}>
      {options.map(([id, text, count]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}{count !== undefined && <span>{count}</span>}
        </button>
      ))}
    </div>
  );
}

// Social & editorial design, laid out like the canvas the posts were made on: every post is an
// artboard with its name above it. Filters live in the address so a view can be sent to someone.
export default function Editorial() {
  const [params, setParams] = useSearchParams();
  const profile = getSiteProfile();
  const pageRef = useRef(null);
  const barRef = useRef(null);
  const dialogRef = useRef(null);
  const backdropPress = useRef(false);
  const [lightbox, setLightbox] = useState(null); // { list, index, frameIndex, consentSlug }
  const [hovered, setHovered] = useState(null);
  const { view, type, client } = readArchiveView(params, EDITORIAL_CATEGORIES);
  const posts = useMemo(() => filterPosts(editorialPosts, { type, client }), [type, client]);
  const publishers = profile.publishers || [];

  const choose = (key, value, empty) => {
    const next = new URLSearchParams(params);
    if (value === empty) next.delete(key); else next.set(key, value);
    setParams(next, { replace: true, preventScrollReset: true });
    setHovered(null);
    // Changing a filter deep in the archive should show the start of the new result.
    const page = pageRef.current, bar = barRef.current;
    if (page && bar && page.scrollTop > bar.offsetTop) page.scrollTo({ top: bar.offsetTop - 56 });
  };

  const openPost = (index) => setLightbox({ list: posts, index, frameIndex: 0 });
  const close = useCallback(() => setLightbox(null), [setLightbox]);
  const step = useCallback((delta) => setLightbox((selection) => moveGallerySelection(selection, delta)), [setLightbox]);
  const open = lightbox ? lightbox.list[lightbox.index] : null;
  const frameCount = open?.frames?.length || 1;
  const frameIndex = lightbox?.frameIndex || 0;
  const frame = open ? { ...open, ...open.frames?.[frameIndex], slug: `${open.slug}-${frameIndex}` } : null;
  const needsConsent = needsArtworkConsent(open, lightbox?.consentSlug);
  const warm = (post) => { if (mayPreloadArtwork(post)) fullSketchImages.load(post.full).catch(() => {}); };

  useEffect(() => {
    if (!open || needsConsent) return;
    warmSketchNeighbors(lightbox.list, lightbox.index);
    if (frameCount > 1 && !open.nsfw) warmSketchNeighbors(open.frames, frameIndex);
  }, [open, needsConsent, lightbox, frameCount, frameIndex]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step]);

  const categoryLabel = (id) => EDITORIAL_CATEGORIES.find((category) => category.id === id)?.label ?? "";
  const countFor = (filter) => filterPosts(editorialPosts, filter).length;
  const category = EDITORIAL_CATEGORIES.find((item) => item.id === type);
  const hoverProps = (post) => ({ onPointerEnter: () => warm(post), onFocus: () => warm(post) });
  const preview = posts.includes(hovered) ? hovered : posts[0];

  return (
    <>
      <HeaderNav />
      <main className="so" ref={pageRef}>
        <section className="so-top" aria-labelledby="so-title">
          <h1 id="so-title">{profile.editorialTitle.split("\n").map((line) => <span key={line}>{line} </span>)}</h1>
          <p className="so-intro">{profile.editorialIntro}</p>
          <div className="so-jobs">
            {publishers.map((publisher) => (
              <article key={publisher.org}>
                <h2>{publisher.org}</h2>
                <p>{publisher.role}, {publisher.years}</p>
                <p>{publisher.work}</p>
                <ul>
                  {(publisher.stats || []).map((stat) => (
                    <li key={stat.label}>{stat.url ? <a href={stat.url} target="_blank" rel="noreferrer">{stat.value} {stat.label}</a> : `${stat.value} ${stat.label}`}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <div className="so-bar" ref={barRef}>
          <Choices label="Kind of post" value={type} onChange={(id) => choose("type", id, "all")} options={[["all", "All", countFor({ client })], ...EDITORIAL_CATEGORIES.map((item) => [item.id, item.label, countFor({ type: item.id, client })])]} />
          <div className="so-bar-side">
            <label className="so-select">
              <span className="sr-only">Publisher</span>
              <select value={client} onChange={(event) => choose("for", event.target.value, "all")}>
                <option value="all">Both publishers</option>
                {publishers.map((publisher) => <option key={publisher.org} value={publisher.org}>{publisher.org}</option>)}
              </select>
            </label>
            <Choices label="Layout" value={view} onChange={(id) => choose("view", id, "wall")} options={VIEWS} />
          </div>
        </div>

        {category && <p className="so-blurb">{category.blurb}</p>}
        {posts.length === 0 && <p className="so-blurb">No posts match both filters. <button type="button" onClick={() => setParams({}, { replace: true })}>Show everything</button></p>}

        {view === "wall" && (
          <ul className="so-wall">
            {posts.map((post, i) => (
              <li key={post.slug} className={post.highlight && type === "all" && i < 2 ? "is-large" : undefined}>
                <button type="button" onClick={() => openPost(i)} {...hoverProps(post)} aria-label={`${post.nsfw ? "View sensitive post" : "Open"} ${post.title}`}>
                  <span className="so-name"><b>{post.title}</b><i>{slides(post)}</i></span>
                  <Thumb post={post} eager={i < 6} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {view === "feed" && (
          <ul className="so-feed">
            {posts.map((post, i) => (
              <li key={post.slug}>
                <button type="button" onClick={() => openPost(i)} {...hoverProps(post)} aria-label={`${post.nsfw ? "View sensitive post" : "Open"} ${post.title}`}><Thumb post={post} eager={i < 2} /></button>
                <p><b>{post.client}</b> {post.note}</p>
                <p className="so-feed-meta">{[postDate(post), slides(post)].filter(Boolean).join(", ")}{post.url && <a href={post.url} target="_blank" rel="noreferrer">Original post</a>}</p>
              </li>
            ))}
          </ul>
        )}

        {view === "list" && posts.length > 0 && (
          <div className="so-list">
            <table>
              <thead><tr><th scope="col">Post</th><th scope="col">Publisher</th><th scope="col">Kind</th><th scope="col">Date</th></tr></thead>
              <tbody>
                {posts.map((post, i) => (
                  <tr key={post.slug} onPointerEnter={() => setHovered(post)}>
                    <th scope="row"><button type="button" onClick={() => openPost(i)} onFocus={() => setHovered(post)}>{post.title}</button></th>
                    <td>{post.client}</td><td>{categoryLabel(post.category)}</td><td>{postDate(post)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="so-list-preview" aria-hidden="true">{preview && <Thumb key={preview.slug} post={preview} eager />}</div>
          </div>
        )}

        <footer className="so-end">
          <p>{profile.editorialClosingNote}</p>
          <a href={profile.contraUrl || CONTRA_PROFILE} target="_blank" rel="noreferrer">Message me on Contra</a>
          <TransitionLink to="/portfolio">See the 3D work</TransitionLink>
          {profile.audienceChecked && <small>Follower counts are from each publisher’s public pages, {profile.audienceChecked}.</small>}
        </footer>
      </main>

      <dialog
        ref={dialogRef}
        className="editorial-lightbox"
        onClose={close}
        onPointerDown={(event) => { backdropPress.current = event.target === event.currentTarget; }}
        onClick={(event) => {
          if (event.target === event.currentTarget && backdropPress.current) close();
          backdropPress.current = false;
        }}
        aria-label={open ? open.title : "Post preview"}
      >
        {open && needsConsent ? <ArtworkWarning item={open} titleId="ed-warning-title" onClose={close} onReveal={() => setLightbox((current) => ({ ...current, consentSlug: open.slug }))} /> : open && (
          <div className="editorial-lightbox-inner">
            <div className="editorial-lightbox-stage"><SketchLightboxImage key={frame.full} item={frame} /></div>
            <div className="editorial-lightbox-copy">
              <span>{[open.client, categoryLabel(open.category), postDate(open)].filter(Boolean).join(", ")}</span>
              <h2>{open.title}</h2>
              <p>{frame.note || open.note}</p>
              {open.url && <a href={open.url} target="_blank" rel="noreferrer">View original{open.platform ? ` on ${open.platform}` : ""}</a>}
            </div>
            <div className="editorial-lightbox-nav">
              <button type="button" onClick={() => step(-1)} aria-label="Previous image">←</button>
              <span>{frameCount > 1 ? `Slide ${frameIndex + 1} / ${frameCount}` : `${lightbox.index + 1} / ${lightbox.list.length}`}</span>
              <button type="button" onClick={() => step(1)} aria-label="Next image">→</button>
            </div>
            <button type="button" className="editorial-lightbox-close" onClick={close} aria-label="Close">×</button>
          </div>
        )}
      </dialog>
    </>
  );
}
