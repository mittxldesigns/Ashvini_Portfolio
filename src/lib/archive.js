// Filters and labels for the social & editorial archive.
export const slideCount = (post) => post.frames?.length || 1;

export function filterPosts(posts, { type = "all", client = "all" } = {}) {
  return posts.filter((post) => (type === "all" || post.category === type) && (client === "all" || post.client === client));
}

/** Unknown values in a shared or mistyped link fall back to showing everything. */
export function readArchiveView(params, categories) {
  const view = params.get("view"), type = params.get("type");
  return {
    view: ["wall", "feed", "list"].includes(view) ? view : "wall",
    type: categories.some((category) => category.id === type) ? type : "all",
    client: params.get("for") || "all",
  };
}

export function postDate(post) {
  if (typeof post.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(post.date)) {
    return new Date(`${post.date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  return post.dateLabel || "";
}
