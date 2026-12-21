# Site builds and local assets

Run commands from the site repository root. Game pages and their artwork do not
need an itch.io API key or requests to img.itch.zone.

## Game covers

- `src/data/games.json` holds the maintained catalog and game-page links.
- `public/images/game-covers/` holds the 12 imported covers.
- `src/data/game-cover-sources.json` records original URLs and local SHA-256
  hashes. It is provenance, not a network dependency.
- B.A.M. uses `public/images/game-covers/bam.png` (630 × 500), selected by
  `coverUrl` in `src/api/projects.ts`. The logo is part of the image.

Replace the appropriate local file or update its catalog path to change a cover.
Links to itch.io game pages remain ordinary links.

## Game releases

Keep static player files and site artwork in `public/games/<slug>/` and exported
games in `game-builds/`. Keep generated files out of `public` and avoid editing
`dist` by hand. Git must preserve the exported bytes, including line endings.

- `pnpm dev` serves the stored exports at `/games/<slug>/` alongside their pages.
- `pnpm build` runs Astro, then assembles both exports into `dist/games/`.
- `pnpm preview` serves the last completed build. Rebuild after changing an export.

## STALOPXASINE CARTRIDGE

The static release at `/games/cartridge/` includes the opt-in research
lab. The normal games and practice mode produce no new research uploads.
Previously approved records remain queued in IndexedDB until acknowledged.
The browser posts only to the public collector configured in `index.html`.
Keep the private Labs read key out of the website.

For a manual refresh, use Godot 4.6.2 with Web templates in StalopxasineRemaster.

```sh
python3 tools/research_web/build.py --receiver https://node1-probook.tail77a458.ts.net:10000/api/records --timeout 240
```

Use the regular `build/web` release. The technical preset produces synthetic
trials and `--without-lab` removes the entire recording path. Preserve the site
fullscreen handler, progress and restart controls when merging the new HTML.
After any shell edits, run `stamp` from `tools/research_web/build_identity.py`
on the export directory with its original top-level runtime files.

```sh
PYTHONPATH=tools/research_web python3 -c 'from build_identity import stamp; print(stamp("build/web")["bundle"])'
```

Update these paths together from the same stamped export.

- Replace the contents of `game-builds/cartridge/` with `research-build.json`
  and the files **inside** the printed bundle directory. Keep a single flat
  export. Previous releases are available in Git.
- Copy `index.html` to `public/games/cartridge/` and strip the printed
  `<bundle>/` prefix from all asset URLs and engine paths. Keep the
  `--research-build-id=web-sha256:<bundle>` argument intact.
- Run `pnpm build` to verify the page references and runtime hashes.
  Tabs opened before a deployment may need a refresh.

Verify the consent choices and delivery status on the published origin.
Local preview hosts are outside the collector's CORS allowlist.
The game has no site catalog entry or automatic update hook.

## B.A.M. WebGL build

`game-builds/bam/` holds the WebGL export. Its manifest records file
sizes, hashes, and the source game commit. Large files can be stored in parts.
Do not delete this directory when cleaning generated output.

`src/pages/games/bam.astro` renders the bilingual game page. Its player script,
screenshots and artwork live in `public/games/bam/`.

- `pnpm dev` serves the stored game files directly through Vite middleware,
  joining parts while streaming. It does not write another game build.
- `pnpm build` builds Astro, then assembles and verifies the WebGL files directly
  in `dist/games/bam/`. No intermediate game payload is written to `public`.
- `pnpm preview` serves the completed `dist` output after a build.

`dist/` is disposable publication output and is ignored by Git. It can be removed
after local verification; GitHub Actions creates its own output when deploying.
The old generated `public/bam/Build` and `public/games/bam/Build` directories are
cleaned automatically. The `/bam/` redirect remains available.

## Import a Unity export

```sh
pnpm import:bam -- /absolute/path/to/Unity-WebGL-export
pnpm build
```

Import replaces only `game-builds/bam/`; it does not generate another local copy.
The local post-commit publisher follows the same import → build → publish flow.

## B.A.M. Windows download

Build a non-development Windows x64 player with the enabled scenes and a
1024 px maximum texture size. Put `BAM.exe`, `BAM_Data/`, the DLLs and the other
Unity runtime files at the root of a ZIP. Exclude the `*_DoNotShip` folders.

```sh
pnpm import:bam -- --windows /path/to/BAM-Windows-x64.zip
pnpm build
```

Commit the manifest and parts in `game-builds/bam-windows/` together. The
page reads the download size from this manifest. The dev server streams
the parts as one ZIP, and the production build verifies the SHA-256 hash
when assembling `dist/games/bam/BAM-Windows-x64.zip`. Windows and WebGL
imports are independent.
