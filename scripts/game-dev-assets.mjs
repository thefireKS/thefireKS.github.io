import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { bamSource, readBamManifest, readWindowsArchive, windowsSource, windowsArchive } from "./bam-build-source.mjs";

import { cartridgeAssets, cartridgeSource } from "./cartridge-build-source.mjs";

// Serve stored builds directly during development, including split Unity files.
// Production gets its own temporary output in dist after Astro finishes.
export function gameDevAssets() {
  return {
    name: "game-dev-assets",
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
        if (pathname === "/games/bam/index.html") {
          response.writeHead(308, { Location: "/games/bam/" + url.search });
          return response.end();
        }
        const gamePage = pathname.match(/^\/(bam|games\/cartridge)\/(?:index\.html)?$/);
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
        const asset = pathname.match(/^\/games\/(bam|cartridge)\/(.+)$/);
        if (!asset) return next();
        const [, game, relative] = asset;

        void (async () => {
          if (game === "cartridge") {
            const { paths } = await cartridgeAssets();
            if (!paths.has(relative)) return next();
            const file = join(cartridgeSource, relative);
            const { size } = await stat(file);
            return serve([file], size);
          }
          if (relative === windowsArchive) {
            const entry = await readWindowsArchive();
            return serve(entry.parts.map(part => join(windowsSource, part)), entry.size);
          }
          if (relative !== "build.json" && !/^(Build|StreamingAssets)\//.test(relative)) return next();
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
          return serve(entry.parts.map(part => join(bamSource, part)), entry.size);
        })().catch(error => {
          if (response.destroyed) return;
          if (response.headersSent) response.destroy(error);
          else next(error);
        });

        async function serve(parts, size) {
          const type = relative.endsWith(".html") ? "text/html; charset=utf-8"
            : relative.endsWith(".js") ? "application/javascript"
            : relative.endsWith(".wasm") ? "application/wasm"
            : relative.endsWith(".png") ? "image/png"
            : relative.endsWith(".zip") ? "application/zip"
            : relative.endsWith(".json") ? "application/json; charset=utf-8"
            : relative.endsWith(".txt") ? "text/plain; charset=utf-8" : "application/octet-stream";
          response.setHeader("Cache-Control", "no-store");
          response.setHeader("Content-Type", type);
          response.setHeader("Content-Length", size);
          if (request.method === "HEAD") return response.end();
          async function* chunks() {
            for (const part of parts) yield* createReadStream(part);
          }
          await pipeline(Readable.from(chunks()), response);
        }
      });
    },
  };
}
