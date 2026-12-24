// Per-datacentre cache in front of D1, R2 and Pages.
//
// Pages are served from cache at once and refreshed in the background when older than
// FRESH_SECONDS, so only the first visitor in a location ever waits for the database.
// Keys carry the Worker version: a release never serves HTML that points at old asset hashes.
export type Defer = (work: Promise<unknown>) => void;

const FRESH_SECONDS = 30;
const KEEP_SECONDS = 86400;
const MEDIA_SECONDS = 3600;
const MAX_STORED_BYTES = 25 * 1024 * 1024;
const STORED_AT = "X-Edge-Stored-At";
const CLIENT_CACHE = "X-Edge-Client-Cache";

/** Fallback pages are marked no-store and must never replace a good stored page. */
const keepable = (response: Response) => response.status === 200 && !/no-store|private/.test(response.headers.get("Cache-Control") || "");
const store = () => (caches as unknown as {default: Cache}).default;
const release = (env: Env) => (env as unknown as {CF_VERSION_METADATA?: {id?: string}}).CF_VERSION_METADATA?.id || "local";
const keyFor = (env: Env, name: string) => new Request(`${env.SITE_ORIGIN}/__edge/${release(env)}${name}`);

function clientHeaders(stored: Response, state: string) {
  const headers = new Headers(stored.headers);
  const clientCache = headers.get(CLIENT_CACHE);
  if (clientCache) headers.set("Cache-Control",clientCache);
  headers.delete(CLIENT_CACHE); headers.delete(STORED_AT);
  headers.set("X-Edge-Cache",state);
  return headers;
}
const toClient = (stored: Response, state: string) => new Response(stored.body,{status:stored.status,statusText:stored.statusText,headers:clientHeaders(stored,state)});
function toStore(response: Response, seconds: number) {
  const headers = new Headers(response.headers);
  headers.set(CLIENT_CACHE,headers.get("Cache-Control") || "no-cache");
  headers.set("Cache-Control",`public, max-age=${seconds}`);
  headers.set(STORED_AT,String(Date.now()));
  headers.delete("Set-Cookie");
  return new Response(response.body,{status:response.status,headers});
}

/** Stale-while-revalidate for rendered pages. Only successful responses are stored. */
export async function cachedPage(env: Env, defer: Defer | undefined, name: string, render: () => Promise<Response>): Promise<Response> {
  if (!defer) return render();
  const key = keyFor(env,name), hit = await store().match(key);
  const refresh = async () => { const fresh = await render(); if (keepable(fresh)) await store().put(key,toStore(fresh,KEEP_SECONDS)); else await fresh.body?.cancel(); };
  if (hit) {
    // A failed refresh keeps the last good page; the next visit tries again.
    if (Date.now() - Number(hit.headers.get(STORED_AT)) > FRESH_SECONDS * 1000) defer(refresh().catch(() => undefined));
    return toClient(hit,"HIT");
  }
  const response = await render();
  if (!keepable(response)) return response;
  defer(store().put(key,toStore(response.clone(),KEEP_SECONDS)).catch(() => undefined));
  return toClient(response,"MISS");
}

/** Called after a publish, so the owner immediately sees their own change. */
export const forgetPages = (env: Env, names: string[]) => Promise.all(names.map((name) => store().delete(keyFor(env,name)).catch(() => false)));

/**
 * Immutable files. Range requests go straight to storage because partial bodies cannot be stored.
 * Owner media is kept for an hour only, so a file removed from the site stops being served.
 */
export async function cachedFile(env: Env, defer: Defer | undefined, request: Request, load: () => Promise<Response>, seconds = MEDIA_SECONDS): Promise<Response> {
  if (!defer || request.method !== "GET" || request.headers.has("Range")) return load();
  const key = keyFor(env,new URL(request.url).pathname), hit = await store().match(key);
  if (hit) {
    const tag = hit.headers.get("ETag");
    if (tag && request.headers.get("If-None-Match") === tag) {
      const headers = clientHeaders(hit,"HIT");
      await hit.body?.cancel();
      return new Response(null,{status:304,headers});
    }
    return toClient(hit,"HIT");
  }
  const response = await load();
  const cacheable = response.status === 200 && /^public\b.*\b(immutable|stale-while-revalidate)\b/.test(response.headers.get("Cache-Control") || "") && Number(response.headers.get("Content-Length") || 0) <= MAX_STORED_BYTES;
  if (!cacheable) return response;
  defer(store().put(key,toStore(response.clone(),seconds)).catch(() => undefined));
  return response;
}
