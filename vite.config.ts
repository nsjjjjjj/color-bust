import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

export default defineConfig(async ({ command }) => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  const d1DatabaseId =
    process.env.CLOUDFLARE_D1_DATABASE_ID
    ?? (command === "serve" ? SITE_CREATOR_PLACEHOLDER_DATABASE_ID : undefined);
  const d1DatabaseName = process.env.CLOUDFLARE_D1_DATABASE_NAME ?? "site-creator-d1";

  const cloudflareBindingConfig = {
    ...(d1 && d1DatabaseId
      ? {
          d1_databases: [
            {
              binding: d1,
              database_name: d1DatabaseName,
              database_id: d1DatabaseId,
            },
          ],
        }
      : {}),
    ...(r2
      ? {
          r2_buckets: [
            {
              binding: r2,
              bucket_name: "site-creator-r2",
            },
          ],
        }
      : {}),
  };

  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        configPath: "./wrangler.jsonc",
        config: cloudflareBindingConfig,
      }),
    ],
  };
});
