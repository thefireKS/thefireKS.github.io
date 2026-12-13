import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { bamSource, readBamManifest } from "./bam-build-source.mjs";

// Serve the one stored build during development, including split files.
// Production gets its own temporary output in dist after Astro finishes.
export function bamDevAssets() {
  return {
    name: "bam-dev-assets",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.method !== "GET" && request.method !== "HEAD") return next();
        let url, pathname;
        try {
          url = new URL(request.url, "http://localhost");
          pathname = decodeURIComponent(url.pathname);
        } catch { return next(); }
        if (pathname === "/games/bam" || pathname === "/bam" || pathname === "/games/cartridge") {
          response.writeHead(308, { Location: pathname + "/" + url.search });
          return response.end();
        }
        // Astro's dev server does not resolve public directory index pages.
        const gamePage = pathname.match(/^\/(bam|games\/bam|games\/cartridge)\/(?:index\.html)?$/);
        if (gamePage) {
          const page = gamePage[1];
          const source = fileURLToPath(new URL(`../public/${page}/index.html`, import.meta.url));
          void readFile(source).then(body => {
            response.writeHead(200, {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Length": body.length,
              "Cache-Control": "no-store",
            });
            response.end(request.method === "HEAD" ? undefined : body);
          }).catch(next);
          return;
        }
        const prefix = "/games/bam/";
        if (!pathname.startsWith(prefix)) return next();
        const relative = pathname.slice(prefix.length);
        if (relative !== "build.json" && !/^(Build|StreamingAssets)\//.test(relative)) return next();

        void (async () => {
          const manifest = await readBamManifest();
          if (!manifest) return next();
          response.setHeader("Cache-Control", "no-store");
          if (relative === "build.json") {
            const body = JSON.stringify(manifest.config);
            response.setHeader("Content-Type", "application/json; charset=utf-8");
            response.setHeader("Content-Length", Buffer.byteLength(body));
            return response.end(request.method === "HEAD" ? undefined : body);
          }
          const entry = manifest.files.find(file => file.path === relative);
          if (!entry) return next();
          const type = relative.endsWith(".js") ? "application/javascript"
            : relative.endsWith(".wasm") ? "application/wasm"
            : relative.endsWith(".txt") ? "text/plain; charset=utf-8" : "application/octet-stream";
          response.setHeader("Content-Type", type);
          response.setHeader("Content-Length", entry.size);
          if (request.method === "HEAD") return response.end();
          async function* chunks() {
            for (const part of entry.parts) yield* createReadStream(join(bamSource, part));
          }
          await pipeline(Readable.from(chunks()), response);
        })().catch(error => {
          if (response.destroyed) return;
          if (response.headersSent) response.destroy(error);
          else next(error);
        });
      });
    },
  };
}
