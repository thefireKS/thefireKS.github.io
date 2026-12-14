import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

import icon from "astro-icon";
import { gameDevAssets } from "./scripts/game-dev-assets.mjs";

// https://astro.build/config
export default defineConfig({
  site: "https://halfwaypixel.com",
  vite: {
    plugins: [gameDevAssets(), tailwindcss()],
  },
  integrations: [icon()],
});
