import assert from "node:assert/strict";
import test from "node:test";
import { filterPosts, postDate, readArchiveView, slideCount } from "../src/lib/archive.js";
import { homeShellHtml, pickHomeObjects, pickHomeWork, splitName } from "../src/lib/homeWork.js";
import { EDITORIAL_CATEGORIES, posts } from "../src/data/editorialContent.js";

test("filters combine and never lose or invent posts", () => {
  assert.equal(filterPosts(posts).length, posts.length);
  assert.equal(EDITORIAL_CATEGORIES.reduce((sum, item) => sum + filterPosts(posts, { type: item.id }).length, 0), posts.length);
  assert.ok(filterPosts(posts, { type: "news", client: "FandomWire" }).every((post) => post.category === "news" && post.client === "FandomWire"));
});
test("shared links with unknown values fall back to the full wall", () => {
  assert.deepEqual(readArchiveView(new URLSearchParams("view=nope&type=nope"), EDITORIAL_CATEGORIES), { view: "wall", type: "all", client: "all" });
  assert.deepEqual(readArchiveView(new URLSearchParams("view=list&type=data&for=FandomWire"), EDITORIAL_CATEGORIES), { view: "list", type: "data", client: "FandomWire" });
});
test("dates use the publication date, then the source label, and are never invented", () => {
  assert.equal(postDate({ date: "2025-08-07" }), "Aug 2025");
  assert.equal(postDate({ date: null, dateLabel: "12 June" }), "12 June");
  assert.equal(postDate({}), ""); assert.equal(slideCount({}), 1);
});
test("a name of any length splits into three parts without losing letters", () => {
  assert.deepEqual(splitName("Ashvini Kumar"), ["Ash", "vi", "ni"]);
  for (const name of ["Al", "Bo Li", "Maximiliana", "Zoë"]) assert.equal(splitName(name).join(""), name.split(" ")[0]);
});
test("the home page leads with highlights and never shows sensitive work", () => {
  const post = (slug, extra = {}) => ({ slug, title: slug, thumbWebp: `/${slug}.webp`, width: 4, height: 5, ...extra });
  const work = pickHomeWork({ editorial: [post("plain"), post("blood", { nsfw: true, highlight: true }), post("best", { highlight: true })], sketches: [post("wide", { width: 9 }), post("tall")] });
  assert.deepEqual(work.covers.map((item) => item.title), ["best", "plain"]);
  assert.deepEqual(work.drawings.map((item) => item.title), ["tall"]); assert.equal(work.coverCount, 3);
});
test("the owner's chosen hero leads, and names are escaped in the page source", () => {
  const projects = [{ id: 1, title: "One", heroWebp: "/1.webp", heroAvif: "/1.avif" }, { id: 2, title: "<Two>", heroWebp: "/2.webp" }, { id: 3, title: "Hidden", heroWebp: "/3.webp", heroAvif: "/3.avif", nsfw: true }];
  assert.deepEqual(pickHomeObjects(projects, 2).map((item) => item.id), [2, 1]);
  const html = homeShellHtml({ name: "<b>Owner", homeCred: "A · B", homeHeroProjectId: 2 }, projects, pickHomeWork({}));
  assert.ok(!html.includes("<b>Owner")); assert.match(html, /&lt;Two&gt;/); assert.match(html, /<li>A<\/li><li>B<\/li>/);
});
