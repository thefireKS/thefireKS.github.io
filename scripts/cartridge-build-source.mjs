import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const cartridgeSource = fileURLToPath(new URL("../game-builds/cartridge/", import.meta.url));
const page = new URL("../public/games/cartridge/", import.meta.url);
const buildHash = /^[a-f0-9]{64}$/;
const runtimeName = /^(delivery\.js|index\.[\w.-]+)$/;
const manifestName = "research-build.json";

// The same public file list is used by Vite and the production build.
export async function cartridgeAssets() {
  const misplaced = (await readdir(page)).find(name => name !== "index.html" && (name === manifestName || buildHash.test(name) || runtimeName.test(name)));
  if (misplaced) throw new Error(`Move public/games/cartridge/${misplaced} to game-builds/cartridge/`);

  const manifest = JSON.parse(await readFile(join(cartridgeSource, manifestName), "utf8"));
  const html = await readFile(new URL("index.html", page), "utf8");
  const { bundle, build_id, files } = manifest;
  if (!buildHash.test(bundle) || build_id !== `web-sha256:${bundle}`
      || !html.includes(`--research-build-id=${build_id}`) || html.includes(bundle + "/")
      || !html.includes('src="index.js"')) {
    throw new Error("Cartridge page and research-build.json must come from the same export");
  }

  const paths = new Set([manifestName]);
  for (const entry of await readdir(cartridgeSource, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name === manifestName) continue;
    if (!entry.isFile() || !runtimeName.test(entry.name) || entry.name === "index.html" || !files[entry.name]) {
      throw new Error(`Unexpected Cartridge file or directory: ${entry.name}. Keep only the current export.`);
    }
    paths.add(entry.name);
  }
  for (const name of ["index.js", "index.wasm", "index.pck", "delivery.js", ...Object.keys(files)]) {
    // The exported page lives in public and is hashed before the exporter stamps it.
    if (name !== "index.html" && !paths.has(name)) throw new Error(`Missing Cartridge asset: ${name}`);
  }
  return { paths, files };
}

export async function assembleCartridgeBuild(destination) {
  const { paths, files } = await cartridgeAssets();
  await mkdir(destination, { recursive: true });
  for (const path of paths) {
    const target = join(destination, path);
    await copyFile(join(cartridgeSource, path), target);
    if (path !== manifestName) {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(target)) hash.update(chunk);
      if (hash.digest("hex") !== files[path]) {
        throw new Error(`Cartridge asset failed integrity check: ${path}`);
      }
    }
  }
  console.log(`Cartridge: copied ${paths.size} files; active runtime SHA-256 verified.`);
}
