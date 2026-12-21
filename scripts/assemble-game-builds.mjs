import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, open, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bamSource, readBamManifest, readWindowsArchive, windowsSource, windowsArchive } from "./bam-build-source.mjs";

import { assembleCartridgeBuild } from "./cartridge-build-source.mjs";

const destination = fileURLToPath(new URL("../dist/games/bam/", import.meta.url));

export async function cleanPublicBamBuilds() {
  for (const directory of ["../public/games/bam/", "../public/bam/"]) {
    const root = fileURLToPath(new URL(directory, import.meta.url));
    for (const name of ["Build", "StreamingAssets", "build.json"]) {
      await rm(join(root, name), { recursive: true, force: true });
    }
  }
}

export async function assembleBamBuild() {
  const manifest = await readBamManifest();
  const archive = await readWindowsArchive();
  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".assemble-"));
  try {
    for (const entry of [...(manifest?.files ?? []), archive]) {
      const source = entry === archive ? windowsSource : bamSource;
      const target = join(staging, entry.path);
      await mkdir(dirname(target), { recursive: true });
      const output = await open(target, "w");
      const hash = createHash("sha256");
      let size = 0;
      try {
        for (const part of entry.parts) {
          for await (const chunk of createReadStream(join(source, part))) {
            hash.update(chunk);
            size += chunk.length;
            await output.writeFile(chunk);
          }
        }
      } finally { await output.close(); }
      if (size !== entry.size || hash.digest("hex") !== entry.sha256) throw new Error(`Build asset failed integrity check: ${entry.path}`);
    }
    await rename(join(staging, windowsArchive), join(destination, windowsArchive));
    console.log("BAM: Windows archive assembled and SHA-256 verified.");
    if (!manifest) return;
    for (const name of ["Build", "StreamingAssets"]) {
      await rm(join(destination, name), { recursive: true, force: true });
      try { await rename(join(staging, name), join(destination, name)); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    await writeFile(join(destination, "build.json"), JSON.stringify(manifest.config, null, 2) + "\n");
    console.log(`BAM: assembled ${manifest.files.length} assets in dist; SHA-256 verified.`);
  } finally { await rm(staging, { recursive: true, force: true }); }
}

if (process.argv[1] && await realpath(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--clean-public")) throw new Error("Usage: node scripts/assemble-game-builds.mjs [--clean-public]");
  await cleanPublicBamBuilds();
  if (!args.length) {
    await assembleBamBuild();
    await assembleCartridgeBuild(fileURLToPath(new URL("../dist/games/cartridge/", import.meta.url)));
  }
}
