import { copyFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function normalizeBase(input: string): string {
  const trimmed = input.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

const BASE = normalizeBase(process.env.STATIC_BASE ?? "/color-bust/");
const BASE_PREFIX = BASE === "/" ? "" : BASE.slice(0, -1);
const OUT_DIR = resolve(__dirname, process.env.STATIC_OUT ?? "dist-pages");

/**
 * Prefixes root-relative static asset paths (/art/, /audio/, /fonts/, /icons/)
 * when deploying under a subpath (such as GitHub Pages `/color-bust/`).
 * On root deployments (such as Vercel `/`), paths remain unchanged.
 */
function rewriteStaticBasePaths(): Plugin {
  return {
    name: "rewrite-static-base-paths",
    enforce: "pre",
    transform(code, id) {
      if (!BASE_PREFIX) return null;
      if (!/\.(tsx?|css)$/.test(id) || id.includes("node_modules")) return null;
      const rewritten = code.replace(
        /(["'`(])\/(art|audio|fonts|icons)\//g,
        `$1${BASE_PREFIX}/$2/`,
      );
      return rewritten === code ? null : { code: rewritten, map: null };
    },
    async closeBundle() {
      await writeFile(resolve(OUT_DIR, ".nojekyll"), "", "utf8");
      await copyFile(resolve(OUT_DIR, "index.html"), resolve(OUT_DIR, "404.html"));
    },
  };
}

export default defineConfig({
  root: resolve(__dirname, "pages-site"),
  publicDir: resolve(__dirname, "public"),
  base: BASE,
  resolve: {
    alias: {
      "@": resolve(__dirname),
    },
  },
  plugins: [rewriteStaticBasePaths(), react()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: false,
  },
});
