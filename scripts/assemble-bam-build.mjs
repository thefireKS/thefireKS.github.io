import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../game-builds/bam/", import.meta.url));
const destination = fileURLToPath(new URL("../public/games/bam/", import.meta.url));

export async function assembleBamBuild() {
  const manifest = await readFile(join(source, "manifest.json"), "utf8").then(JSON.parse, (error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!manifest) return;
  await mkdir(destination, { recursive: true });
  const staging = await mkdtemp(join(destination, ".assemble-"));
  try {
    for (const entry of manifest.files) {
      if (!/^(Build|StreamingAssets)\//.test(entry.path) || entry.path.split("/").includes("..")) throw new Error("Invalid build asset path");
      const target = join(staging, entry.path);
      await mkdir(dirname(target), { recursive: true });
      const output = await open(target, "w");
      const hash = createHash("sha256");
      let size = 0;
      try {
        for (const part of entry.parts) {
          if (part.split("/").includes("..") || part.startsWith("/")) throw new Error("Invalid build part path");
          for await (const chunk of createReadStream(join(source, part))) {
            hash.update(chunk);
            size += chunk.length;
            await output.writeFile(chunk);
          }
        }
      } finally { await output.close(); }
      if (size !== entry.size || hash.digest("hex") !== entry.sha256) throw new Error(`Build asset failed integrity check: ${entry.path}`);
    }
    for (const name of ["Build", "StreamingAssets"]) {
      await rm(join(destination, name), { recursive: true, force: true });
      try { await rename(join(staging, name), join(destination, name)); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    await writeFile(join(destination, "build.json"), JSON.stringify(manifest.config, null, 2) + "\n");
    // Older publisher checkouts retain ignored generated files after git pulls.
    // Remove only the previous assembler outputs; keep /bam/index.html as a redirect.
    const legacy = fileURLToPath(new URL("../public/bam/", import.meta.url));
    for (const name of ["Build", "StreamingAssets", "build.json"]) {
      await rm(join(legacy, name), { recursive: true, force: true });
    }
    console.log(`BAM: assembled ${manifest.files.length} assets; SHA-256 verified.`);
  } finally { await rm(staging, { recursive: true, force: true }); }
}

if (process.argv[1] && await realpath(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  await assembleBamBuild();
}
