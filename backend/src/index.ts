import { authRoute, requireSession, SecretEnv } from "./auth";
import { contentRoute, published } from "./content";
import { cachedFile, cachedPage, Defer, forgetPages } from "./edge";
import { createMedia, serveDisplay, serveMedia, serveSiteTour, uploadMedia } from "./media";
import { pagePaths, proxy } from "./proxy";
import { HttpError, json, rateLimit } from "./security";
import { refineRoute } from "./refine";
import { adminHelperRoute, helperRoute, reconcileThumbnailJobs, serveHelperThumbnail, serveHelperDownload } from "./helper";

export default {
  async fetch(request: Request, env: SecretEnv, ctx?: ExecutionContext): Promise<Response> {
    const defer: Defer | undefined = ctx && ((work) => ctx.waitUntil(work));
    try {
      const path = new URL(request.url).pathname;
      if (path === "/downloads/ashvini-helper.exe" && ["GET","HEAD"].includes(request.method)) return await serveHelperDownload(env,request);
      if (path === "/site-tour.mp4" && ["GET","HEAD"].includes(request.method)) return await serveSiteTour(env,request);
      if (path === "/api/portfolio" && request.method === "GET") {
        // Null explicitly tells the frontend to preserve its bundled seed.
        const revision = new URL(request.url).searchParams.get("v");
        if (!revision || !/^\d{1,9}$/.test(revision)) return json(await published(env));
        // Pages ask for the exact revision they were rendered from, so a publish changes the address.
        return await cachedPage(env,defer,`/api/portfolio/${revision}`,async () => {
          const content = await published(env), current = content?.revision === Number(revision);
          return json(content,current ? 200 : 409,current ? {"Cache-Control":"public, max-age=60"} : {});
        });
      }
      if (path === "/api/revision" && request.method === "GET") {
        const row = await env.DB.prepare(`SELECT published_revision FROM cms_state WHERE id=1`).first<{published_revision:number|null}>();
        const revision = row?.published_revision ?? null, have = Number(new URL(request.url).searchParams.get("have"));
        // This visitor was served an older version here, so drop it before they load again.
        if (revision !== null && Number.isSafeInteger(have) && have < revision) { const live = await published(env); if (live) await forgetPages(env,pagePaths(live)); }
        return json({revision});
      }
      if (path.startsWith("/api/helper/")) return await helperRoute(env,request,path.slice(12));
      if (path.startsWith("/api/auth/")) return await authRoute(env,request,path.slice(10));
      if (path.startsWith("/api/admin/")) {
        const session = await requireSession(env,request,request.method !== "GET");
        const action = path.slice(11);
        if (action === "helper" || action.startsWith("helper/")) return await adminHelperRoute(env,request,action);
        if (action === "refine" && request.method === "POST") return await refineRoute(env,request,session.email);
        if (action === "media" && request.method === "POST") {
          await rateLimit(env,request,"upload-create",60,3600,session.email);
          return await createMedia(env,request);
        }
        const upload = /^media\/([a-f0-9-]{36})\/(original|preview)$/.exec(action);
        if (upload && request.method === "PUT") {
          await rateLimit(env,request,"upload-bytes",120,3600,session.email);
          return await uploadMedia(env,request,upload[1],upload[2]);
        }
        if (["content","publish","rollback"].includes(action) && ["GET","PUT","POST"].includes(request.method)) {
          const response = await contentRoute(env,request,action);
          if (action === "publish" && request.method === "POST") {
            // The publish is already saved: failing to clear the cache only delays it by a few seconds.
            try { const live = await published(env); if (live) await forgetPages(env,pagePaths(live)); }
            catch { console.error(JSON.stringify({event:"edge_clear_failed"})); }
          }
          if (request.method !== "GET") {
            // Saving/publishing already succeeded. Queue failure must never turn it into a misleading save error.
            try { await reconcileThumbnailJobs(env); }
            catch {
              console.error(JSON.stringify({event:"thumbnail_queue_retry_needed"}));
              return json({...await response.json() as Record<string,unknown>,thumbnailQueueWarning:"Content saved. Thumbnail preparation will retry when you reopen the helper panel."});
            }
          }
          return response;
        }
        throw new HttpError(404,"not_found","This endpoint does not exist.");
      }
      if (path.startsWith("/api/")) throw new HttpError(404,"not_found","This endpoint does not exist.");
      const helperThumb = /^\/helper-media\/([a-f0-9-]{36})\.png$/.exec(path);
      if (helperThumb && ["GET","HEAD"].includes(request.method)) return await serveHelperThumbnail(env,request,helperThumb[1]);
      const media = /^\/media\/([a-f0-9-]{36})\/(original|preview|display)$/.exec(path);
      if (media && ["GET","HEAD"].includes(request.method)) return await cachedFile(env,defer,request,() => media[2] === "display" ? serveDisplay(env,request,media[1]) : serveMedia(env,request,media[1],media[2]));
      if (String(env.PROXY_ENABLED) === "true" && ["GET","HEAD"].includes(request.method)) {
        // Build output has content hashes in its names, so a day at the edge can never be out of date.
        if (["/assets/","/fonts/","/media/stickers/","/scenes/","/cutout/"].some((folder) => path.startsWith(folder))) return await cachedFile(env,defer,request,() => proxy(env,request),86400);
        return await proxy(env,request,defer);
      }
      throw new HttpError(404,"not_found","This page was not found.");
    } catch (error) {
      if (error instanceof HttpError) return json({error:{code:error.code,message:error.message}},error.status,error.status === 429 ? {"Retry-After":"600"} : {});
      // No request bodies, cookies, tokens, passwords, or database errors enter logs.
      const incident = crypto.randomUUID();
      console.error(JSON.stringify({event:"cms_request_failed",incident}));
      return json({error:{code:"server_error",message:"The request could not be completed. Try again.",incident}},500);
    }
  }
} satisfies ExportedHandler<SecretEnv>;
