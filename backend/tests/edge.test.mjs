import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { deflateSync, crc32 } from "node:zlib";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const origin = "https://cms.test", imageId = "22222222-2222-4222-8222-222222222222", privateId = "33333333-3333-4333-8333-333333333333";
const project = (id,title) => ({id,slug:`project-${id}`,title,description:"",nsfw:false,order:id});
const content = (revision,title) => ({schemaVersion:1,revision,profile:{name:"Test Owner",tagline:"Tagline",homeDescription:"Intro"},projects:[project(1,title)],editorial:[{id:1,slug:"post",title:"Archive post",nsfw:false,category:"news"}],sketches:[{id:1,slug:"sketch",title:"Archive sketch",nsfw:false,chapter:"paper"}]});
let mf, db, bucket, upstream = [];
const get = (path,headers = {}) => mf.dispatchFetch(origin+path,{headers,redirect:"manual"});
const embedded = (html) => JSON.parse(/<script id="portfolio-content" type="application\/json">([^]*?)<\/script>/.exec(html)[1]);
const settle = () => new Promise((resolve) => setTimeout(resolve,250));
async function publishDirectly(value) { await db.prepare("UPDATE cms_state SET published_json=?,published_revision=? WHERE id=1").bind(JSON.stringify(value),value.revision).run(); }
function png(size) {
  const chunk = (type,data) => { const body = Buffer.concat([Buffer.from(type),data]), out = Buffer.alloc(body.length+8); out.writeUInt32BE(data.length); body.copy(out,4); out.writeUInt32BE(crc32(body),body.length+4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size,4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(size*(size*3+1)); let seed = 7;
  for (let y = 0; y < size; y++) for (let x = 0; x < size*3; x++) { seed = (seed*16807)%2147483647; rows[y*(size*3+1)+1+x] = (x+y+(seed&31))&255; }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",head),chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);
}
before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:"2026-10-01",compatibilityFlags:["nodejs_compat"],script:await readFile(new URL("../.build/index.js",import.meta.url),"utf8"),d1Databases:["DB"],r2Buckets:["MEDIA"],images:{binding:"IMAGES"},bindings:{OWNER_EMAIL:"owner@example.test",SITE_ORIGIN:origin,PAGES_ORIGIN:"https://pages.example.test",PROXY_ENABLED:"true"},outboundService:async (request) => {
    const path = new URL(request.url).pathname; upstream.push(path);
    if (path.startsWith("/assets/missing")) return new Response("no",{status:404,headers:{"Cache-Control":"public, max-age=31536000, immutable"}});
    if (path.startsWith("/assets/")) return new Response("asset body",{headers:{"Content-Type":"text/javascript","Cache-Control":"public, max-age=31536000, immutable","ETag":'"asset"'}});
    return new Response('<!doctype html><html><head><title>Built in</title></head><body><div id="root">Built-in page</div></body></html>',{headers:{"Content-Type":"text/html"}});
  }}));
  db = await mf.getD1Database("DB"); bucket = await mf.getR2Bucket("MEDIA");
  for (const file of ["0001_owner_cms.sql","0003_thumbnail_helper.sql"]) { const schema = (await readFile(new URL(`../migrations/${file}`,import.meta.url),"utf8")).replace(/^--.*$/gm,""); await db.batch(schema.split(";").filter((sql) => sql.trim()).map((sql) => db.prepare(sql))); }
  const first = JSON.stringify(content(1,"First title"));
  await db.prepare("INSERT INTO cms_state(id,draft_revision,draft_json,published_revision,published_json,updated_at) VALUES (1,1,?,1,?,0)").bind(first,first).run();
  const bytes = png(1800);
  for (const [id,isPublic] of [[imageId,1],[privateId,0]]) {
    await bucket.put(`${id}/original`,bytes);
    await db.prepare("INSERT INTO cms_media(id,filename,mime,size,preview_mime,preview_size,original_uploaded,preview_uploaded,is_published,created_at) VALUES (?,'a.png','image/png',?,'image/webp',10,1,1,?,0)").bind(id,bytes.length,isPublic).run();
  }
});
after(async () => { await mf?.dispose(); });

test("second visit is served from the edge without asking Pages again", async () => {
  const first = await get("/about"); assert.equal(first.headers.get("X-Edge-Cache"),"MISS"); await first.text(); await settle();
  const before = upstream.length, second = await get("/about");
  assert.equal(second.headers.get("X-Edge-Cache"),"HIT"); assert.equal(second.headers.get("Cache-Control"),"no-cache"); assert.equal(second.headers.get("X-Edge-Stored-At"),null);
  assert.match(await second.text(),/Test Owner/); assert.equal(upstream.length,before);
});
test("pages carry only the gallery they show and list the rest as deferred", async () => {
  const home = embedded(await (await get("/")).text());
  assert.deepEqual(home.deferred,["editorial","sketches"]); assert.deepEqual(home.editorial,[]); assert.equal(home.projects.length,1);
  const editorial = embedded(await (await get("/editorial")).text());
  assert.deepEqual(editorial.deferred,["sketches"]); assert.equal(editorial.editorial[0].title,"Archive post");
});
test("home HTML uses the app's own first-screen markup", async () => {
  const html = await (await get("/")).text(); assert.match(html,/<main class="hm">/); assert.match(html,/<h1>Test Owner<\/h1>/); assert.match(html,/1 posts/); assert.ok(!html.includes("seo-shell")); assert.equal(embedded(html).home.coverCount,1);
});
test("content by revision is complete and an old revision is never stored", async () => {
  const current = await get("/api/portfolio?v=1"); assert.equal(current.status,200); assert.equal((await current.json()).editorial.length,1);
  const wrong = await get("/api/portfolio?v=99"); assert.equal(wrong.status,409); assert.equal(wrong.headers.get("Cache-Control"),"no-store"); await wrong.text();
});
test("a database failure falls back to the built-in site and is not remembered", async () => {
  await db.prepare("ALTER TABLE cms_state RENAME TO cms_state_away").run();
  try { const res = await get("/portfolio/1"); assert.equal(res.status,200); assert.equal(res.headers.get("Cache-Control"),"no-store"); assert.match(await res.text(),/Built-in page/); }
  finally { await db.prepare("ALTER TABLE cms_state_away RENAME TO cms_state").run(); }
  await settle(); assert.match(await (await get("/portfolio/1")).text(),/First title/);
});
test("unknown projects stay 404 and are not stored", async () => {
  for (let i = 0; i < 2; i++) { const res = await get("/portfolio/404"); assert.equal(res.status,404); assert.equal(res.headers.get("X-Edge-Cache"),null); await res.text(); await settle(); }
});
test("hashed assets are stored, revalidate with ETag, and failures are not kept", async () => {
  assert.equal(await (await get("/assets/app-1.js")).text(),"asset body"); await settle();
  const before = upstream.length, hit = await get("/assets/app-1.js");
  assert.equal(hit.headers.get("X-Edge-Cache"),"HIT"); assert.equal(hit.headers.get("Cache-Control"),"public, max-age=31536000, immutable"); await hit.text();
  assert.equal((await get("/assets/app-1.js",{"If-None-Match":'"asset"'})).status,304); assert.equal(upstream.length,before);
  for (let i = 0; i < 2; i++) { const res = await get("/assets/missing.js"); assert.equal(res.status,404); await res.text(); await settle(); }
  assert.equal(upstream.length,before+2);
});
test("display image is made once, smaller than the original, which stays untouched", async () => {
  const original = await (await bucket.get(`${imageId}/original`)).arrayBuffer();
  const res = await get(`/media/${imageId}/display`); assert.equal(res.status,200); assert.equal(res.headers.get("Content-Type"),"image/webp");
  const bytes = Buffer.from(await res.arrayBuffer()); assert.equal(bytes.subarray(8,12).toString(),"WEBP"); assert.ok(bytes.length < original.byteLength);
  assert.equal((await bucket.head(`${imageId}/display-v1`)).size,bytes.length);
  assert.deepEqual(Buffer.from(await (await bucket.get(`${imageId}/original`)).arrayBuffer()),Buffer.from(original));
});
test("private uploads have no public display image", async () => {
  for (const variant of ["display","original"]) assert.equal((await get(`/media/${privateId}/${variant}`)).status,404);
  assert.equal(await bucket.head(`${privateId}/display-v1`),null);
});
test("range requests bypass the store and return partial content", async () => {
  await (await get(`/media/${imageId}/original`)).arrayBuffer(); await settle();
  const res = await get(`/media/${imageId}/original`,{Range:"bytes=0-9"}); assert.equal(res.status,206); assert.equal((await res.arrayBuffer()).byteLength,10);
});
test("changes appear after the background refresh", async () => {
  await (await get("/portfolio")).text(); await settle(); await publishDirectly(content(2,"Second title"));
  assert.match(await (await get("/portfolio")).text(),/First title/);
});
test("a visitor holding an old version clears it, so their next load is current", async () => {
  await publishDirectly(content(3,"Third title")); await (await get("/api/revision?have=1")).text(); await (await get("/portfolio/1")).text(); await settle(); await publishDirectly(content(4,"Fourth title"));
  assert.match(await (await get("/portfolio/1")).text(),/Third title/);
  const same = await get("/api/revision?have=4"); assert.equal(same.headers.get("Cache-Control"),"no-store"); assert.deepEqual(await same.json(),{revision:4});
  assert.deepEqual(await (await get("/api/revision?have=3")).json(),{revision:4});
  assert.match(await (await get("/portfolio/1")).text(),/Fourth title/);
});
