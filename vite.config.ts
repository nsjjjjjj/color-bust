import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";

type ApiHandlerModule = {
  default: {
    fetch: (request: Request) => Promise<Response>;
  };
};

async function forwardApiRequest(
  req: Connect.IncomingMessage,
  res: ServerResponse,
  fetchHandler: (request: Request) => Promise<Response>,
): Promise<void> {
  const host = req.headers.host ?? "localhost";
  const rawUrl = req.originalUrl ?? req.url ?? "/";
  const url = new URL(rawUrl, `http://${host}`);
  const method = req.method ?? "GET";
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    const merged = Buffer.concat(chunks);
    body = new Uint8Array(merged.byteLength);
    body.set(merged);
  }
  const response = await fetchHandler(new Request(url, { method, headers, body }));
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) res.setHeader("set-cookie", cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Answers /api/* locally with the same handler the Vercel function runs. */
function localApi(): Plugin {
  const answer = (load: () => Promise<unknown>): Connect.NextHandleFunction => (req, res, next) => {
    if (!(req.originalUrl ?? req.url ?? "/").startsWith("/api/")) return next();
    load().then((mod) => forwardApiRequest(req, res, (mod as ApiHandlerModule).default.fetch)).catch(next);
  };
  return {
    name: "local-api",
    configureServer(server) {
      server.middlewares.use(answer(() => server.ssrLoadModule(resolve(import.meta.dirname, "lib/server/vercel.ts"))));
    },
    configurePreviewServer(server) {
      server.middlewares.use(answer(() => import(pathToFileURL(resolve(import.meta.dirname, "server-dist/api.mjs")).href)));
    },
  };
}

/** One short name for the present set of sounds; it changes when any of them does. */
function audioVersion(): string {
  const folder = resolve(import.meta.dirname, "public/audio");
  const hash = createHash("sha256");
  for (const file of readdirSync(folder).filter((name) => /\.(wav|m4a)$/.test(name)).sort()) hash.update(file).update(readFileSync(resolve(folder, file)));
  return hash.digest("hex").slice(0, 8);
}

export default defineConfig({
  define: { __AUDIO_VERSION__: JSON.stringify(audioVersion()) },
  root: resolve(import.meta.dirname, "pages-site"),
  publicDir: resolve(import.meta.dirname, "public"),
  base: "/",
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname),
    },
  },
  plugins: [localApi(), react()],
  build: {
    outDir: resolve(import.meta.dirname, "dist-vercel"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
