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

## STALOPXASINE CARTRIDGE

The static release in `public/games/cartridge/` includes the opt-in research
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

Copy `index.html`, `research-build.json` and the printed bundle directory
together. Leave earlier versioned directories available to open tabs.
Verify the consent choices and delivery status on the published origin.
Local preview hosts are outside the collector's CORS allowlist.
The game has no site catalog entry or automatic update hook.

## B.A.M. WebGL build

`game-builds/bam/` is the single stored game payload. Its manifest records file
sizes, hashes, and the source game commit. Large files can be stored in parts.
Do not delete this directory when cleaning generated output.

`public/games/bam/` holds only the player page, JavaScript and artwork. It no
longer contains a second copy of the Unity payload.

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
