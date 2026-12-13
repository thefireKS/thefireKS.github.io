# Site builds and local assets

Run commands from the site repository root. Game pages and their artwork do not
need an itch.io API key or requests to img.itch.zone.

## Game covers

- `src/data/games.json` holds the maintained catalog and game-page links.
- `public/images/game-covers/` holds the 12 imported covers.
- `src/data/game-cover-sources.json` records original URLs and local SHA-256
  hashes. It is provenance, not a network dependency.
- B.A.M.'s separate placeholder is selected by `coverUrl` in `src/api/projects.ts`.

Replace the appropriate local file or update its catalog path to change a cover.
Links to itch.io game pages remain ordinary links.

## STALOPXASINE CARTRIDGE

`/games/cartridge/` serves a standalone Godot release. The page lives in
`src/pages/games/cartridge.astro` and the only stored runtime is in
`public/games/cartridge/`. The game has no catalog entry or update hook.

For a manual refresh, run `python3 tools/research_web/build.py --without-lab`
in StalopxasineRemaster with Godot 4.6.2 and its Web templates. Copy
`index.js`, `index.wasm`, `index.pck`, `index.audio*.js` and `index.icon.png`
from `build/web-no-lab/` into `public/games/cartridge/`. Astro supplies the
HTML and reads the file sizes for the loading bar during `pnpm build`.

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
