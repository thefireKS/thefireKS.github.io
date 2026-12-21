import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const bamSource = fileURLToPath(new URL("../game-builds/bam/", import.meta.url));
export const windowsSource = fileURLToPath(new URL("../game-builds/bam-windows/", import.meta.url));
export const windowsArchive = "BAM-Windows-x64.zip";

export async function readWindowsArchive() {
  const { files } = JSON.parse(await readFile(new URL("../game-builds/bam-windows/manifest.json", import.meta.url), "utf8"));
  const entry = files[0];
  if (files.length !== 1 || entry.path !== windowsArchive || !Array.isArray(entry.parts)
      || !entry.parts.length || !entry.parts.every(safePath)) {
    throw new Error("Invalid BAM Windows archive manifest");
  }
  return entry;
}

function safePath(value) {
  return typeof value === "string" && value.length > 0
    && !/^[\\/]|[\\:\0]/.test(value) && !value.split("/").includes("..");
}

export async function readBamManifest() {
  const manifest = await readFile(new URL("../game-builds/bam/manifest.json", import.meta.url), "utf8")
    .then(JSON.parse, (error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  if (!manifest) return null;
  for (const entry of manifest.files) {
    if (!safePath(entry.path) || !/^(Build|StreamingAssets)\//.test(entry.path)) throw new Error("Invalid build asset path");
    if (!Array.isArray(entry.parts) || !entry.parts.length || !entry.parts.every(safePath)) throw new Error("Invalid build part path");
  }
  return manifest;
}
