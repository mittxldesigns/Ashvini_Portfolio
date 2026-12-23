// Uploaded originals can be many megabytes. The Worker keeps a screen-sized copy of each one;
// the untouched original is still what the full-size viewers open.
const UPLOADED = /^(\/media\/[a-f0-9-]{36})\/original$/;

export function displayImage(src) {
  return typeof src === "string" ? src.replace(UPLOADED, "$1/display") : src;
}
