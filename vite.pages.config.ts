import { copyFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const BASE = "/color-bust";

/**
 * Prefixes root-relative static asset paths (/art/, /audio/, /fonts/, /icons/)
 * with `/color-bust` during the GitHub Pages static build so all art, fonts,
 * and BGM/SFX load cleanly from `https://nsjjjjjj.github.io/color-bust/`.
 */
function rewritePagesBasePaths(): Plugin {
  return {
    name: "rewrite-pages-base-paths",
    enforce: "pre",
    transform(code, id) {
      if (!/\.(tsx?|css)$/.test(id) || id.includes("node_modules")) return null;
      const rewritten = code.replace(
        /(["'`(])\/(art|audio|fonts|icons)\//g,
        `$1${BASE}/$2/`,
      );
      return rewritten === code ? null : { code: rewritten, map: null };
    },
    async closeBundle() {
      const outDir = resolve(__dirname, "dist-pages");
      await writeFile(resolve(outDir, ".nojekyll"), "", "utf8");
      await copyFile(resolve(outDir, "index.html"), resolve(outDir, "404.html"));
    },
  };
}

export default defineConfig({
  root: resolve(__dirname, "pages-site"),
  publicDir: resolve(__dirname, "public"),
  base: `${BASE}/`,
  resolve: {
    alias: {
      "@": resolve(__dirname),
    },
  },
  plugins: [rewritePagesBasePaths(), react()],
  build: {
    outDir: resolve(__dirname, "dist-pages"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
