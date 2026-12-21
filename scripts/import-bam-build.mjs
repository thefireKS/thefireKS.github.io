import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { resolve, join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { bamSource, windowsArchive, windowsSource } from "./bam-build-source.mjs";

// Keep large Unity assets in Git-sized parts; Pages receives normal Unity files.
const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
const windows = args[0] === "--windows";
if (windows) args.shift();
if (args.length !== 1) {
  console.error("Usage: pnpm import:bam -- /path/to/WebGL-build  OR  pnpm import:bam -- --windows /path/to/build.zip");
  process.exit(1);
}
const source = resolve(args[0]);
const build = join(source, "Build");
const storage = resolve(windows ? windowsSource : bamSource);
const generatedRoots = ["../public/games/bam/", "../public/bam/", "../dist/games/bam/"].map(path => fileURLToPath(new URL(path, import.meta.url)));
const chunkBytes = 90 * 1024 * 1024;

async function filesIn(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesIn(path));
    else if (entry.isFile()) files.push({ path, size: (await stat(path)).size });
  }
  return files;
}

async function webExport() {
  const sourceBuild = await realpath(build);
  for (const directory of [storage, ...generatedRoots]) {
    const generated = await realpath(directory).catch(error => {
      if (error.code === "ENOENT") return directory;
      throw error;
    });
    if (sourceBuild === generated || sourceBuild.startsWith(generated + sep)) {
      throw new Error("Source must be a separate Unity export, outside the website's stored and generated builds.");
    }
  }
  const names = await readdir(build);
  function pick(pattern) {
    const matches = names.filter((name) => pattern.test(name));
    if (matches.length !== 1) throw new Error(`Expected one ${pattern} file in ${build}. For compressed builds, enable Decompression Fallback in Unity's Web Publishing Settings.`);
    return matches[0];
  }
  const loader = pick(/\.loader\.js$/);
  const data = pick(/\.data(?:\.unityweb)?$/);
  const framework = pick(/\.framework\.js(?:\.unityweb)?$/);
  const wasm = pick(/\.wasm(?:\.unityweb)?$/);
  const streaming = join(source, "StreamingAssets");
  const hasStreaming = await stat(streaming).then((s) => s.isDirectory(), (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  const files = [...await filesIn(build), ...(hasStreaming ? await filesIn(streaming) : [])];
  const sourceInfo = await readFile(join(source, "source.json"), "utf8").then(JSON.parse, (error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (sourceInfo && !/^[a-f0-9]{40,64}$/.test(sourceInfo.commit)) throw new Error("Invalid source commit in source.json");
  const version = `${sourceInfo ? sourceInfo.commit.slice(0, 12) + "-" : ""}${Date.now().toString(36)}`;
  const url = (name) => `./Build/${encodeURIComponent(name)}?v=${version}`;
  const config = {
    ...(sourceInfo ? { sourceCommit: sourceInfo.commit } : {}),
    loaderUrl: url(loader), dataUrl: url(data), frameworkUrl: url(framework), codeUrl: url(wasm),
    streamingAssetsUrl: "./StreamingAssets", companyName: "halfwaypixel", productName: "BAM", productVersion: version,
  };
  return { files, metadata: { config, ...(sourceInfo ? { source: sourceInfo } : {}) } };
}

async function windowsExport() {
  const info = await stat(source);
  if (!info.isFile() || !source.toLowerCase().endsWith(".zip") || !info.size) {
    throw new Error("Supply a Windows player ZIP archive.");
  }
  return { files: [{ path: source, size: info.size }], metadata: {} };
}

try {
  const { files, metadata } = await (windows ? windowsExport() : webExport());
  const bytes = files.reduce((total, file) => total + file.size, 0);
  if (bytes >= 1000000000) throw new Error("The build exceeds GitHub Pages' 1 GB site limit; reduce the build before importing.");
  await mkdir(dirname(storage), { recursive: true });
  const staging = await mkdtemp(join(dirname(storage), ".bam-import-"));
  const entries = [];
  try {
    for (const file of files) {
      const path = windows ? windowsArchive : relative(source, file.path).split(sep).join("/");
      const hash = createHash("sha256");
      const parts = [];
      if (file.size > chunkBytes) {
        let index = 0;
        for await (const chunk of createReadStream(file.path, { highWaterMark: chunkBytes })) {
          const part = `${path}.part-${String(index++).padStart(3, "0")}`;
          await mkdir(dirname(join(staging, part)), { recursive: true });
          await writeFile(join(staging, part), chunk);
          hash.update(chunk);
          parts.push(part);
        }
        console.log(`Split ${path} into ${parts.length} parts.`);
      } else {
        await mkdir(dirname(join(staging, path)), { recursive: true });
        await cp(file.path, join(staging, path));
        for await (const chunk of createReadStream(file.path)) hash.update(chunk);
        parts.push(path);
      }
      entries.push({ path, size: file.size, sha256: hash.digest("hex"), parts });
    }
    await writeFile(join(staging, "manifest.json"), JSON.stringify({ ...metadata, files: entries }, null, 2) + "\n");
    await rm(storage, { recursive: true, force: true });
    await rename(staging, storage);
  } finally { await rm(staging, { recursive: true, force: true }); }
  console.log(`Imported ${files.length} files (${(bytes / 1024 / 1024).toFixed(1)} MiB). Run pnpm build to publish /games/bam/`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
