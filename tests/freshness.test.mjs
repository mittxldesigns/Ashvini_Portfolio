import assert from "node:assert/strict";
import test from "node:test";
import { catchUp, isOutdated } from "../src/lib/freshness.js";
const memory = () => { const values = new Map(); return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }; };
const server = (revision, ok = true) => async (url) => { assert.match(url, /^\/api\/revision\?have=\d+$/); return { ok, json: async () => ({ revision }) }; };
test("a current page is left alone, and failures never reload", async () => {
  const reload = () => assert.fail("must not reload");
  assert.equal(await catchUp(10, { fetchImpl: server(10), reload, store: memory() }), "current");
  assert.equal(await catchUp(10, { fetchImpl: server(0, false), reload, store: memory() }), "unknown");
  assert.equal(await catchUp(10, { fetchImpl: async () => { throw new Error("offline"); }, reload, store: memory() }), "unknown");
  assert.equal(await catchUp(undefined, { fetchImpl: () => assert.fail("no request"), reload, store: memory() }), "unknown");
  assert.equal(isOutdated(), false);
});
test("an older page reloads exactly once for each new version", async () => {
  let reloads = 0; const options = { fetchImpl: server(11), reload: () => { reloads += 1; }, store: memory() };
  assert.equal(await catchUp(10, options), "reloaded"); assert.equal(await catchUp(10, options), "later"); assert.equal(reloads, 1); assert.equal(isOutdated(), true);
  assert.equal(await catchUp(10, { ...options, fetchImpl: server(12) }), "reloaded"); assert.equal(reloads, 2);
});
test("someone already using the page is not interrupted", async () => {
  assert.equal(await catchUp(10, { fetchImpl: server(11), reload: () => assert.fail("must not reload"), store: memory(), touched: () => true }), "later");
});
