import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

import icon from "astro-icon";
import { bamDevAssets } from "./scripts/bam-dev-assets.mjs";

// https://astro.build/config
export default defineConfig({
  site: "https://halfwaypixel.com",
  vite: {
    plugins: [bamDevAssets(), tailwindcss()],
  },
  integrations: [icon()],
});
