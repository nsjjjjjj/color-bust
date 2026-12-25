import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("ships the MELTDOWN HTML shell and social-preview metadata", async () => {
  const html = await readFile(new URL("pages-site/index.html", root), "utf8");
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /<title>MELTDOWN — 픽셀 카드 로그라이크<\/title>/);
  assert.match(html, /name="application-name" content="MELTDOWN"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="MELTDOWN"/);
  assert.match(html, /property="og:type" content="website"/);
  assert.match(html, /property="og:url" content="https:\/\/play-meltdown\.vercel\.app\/"/);
  assert.match(html, /property="og:title" content="MELTDOWN"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /property="og:image" content="https:\/\/play-meltdown\.vercel\.app\/og\.png"/);
  assert.match(html, /property="og:image:width" content="1732"/);
  assert.match(html, /property="og:image:height" content="908"/);
  assert.match(html, /property="og:image:alt" content="MELTDOWN 픽셀 카드 게임"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/play-meltdown\.vercel\.app\/og\.png"/);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /src="\.\/main\.tsx"/);
  assert.doesNotMatch(
    html,
    /촉매 연구소|커뮤니티 카드 로그라이크|codex-preview|Your site is taking shape|react-loading-skeleton/i,
  );
});

test("mounts GameApp through pages-site/main.tsx and configures Vite for Vercel", async () => {
  const [mainTsx, viteConfig, manifest, packageJson] = await Promise.all([
    readFile(new URL("pages-site/main.tsx", root), "utf8"),
    readFile(new URL("vite.config.ts", root), "utf8"),
    readFile(new URL("public/manifest.webmanifest", root), "utf8"),
    readFile(new URL("package.json", root), "utf8"),
  ]);

  assert.match(mainTsx, /import\s+\{\s*GameApp\s*\}\s+from\s+"\.\.\/app\/game-app"/);
  assert.match(mainTsx, /createRoot\(/);
  assert.match(mainTsx, /globals\.css/);
  assert.match(mainTsx, /account\.css/);

  assert.match(viteConfig, /pages-site/);
  assert.match(viteConfig, /dist-vercel/);
  assert.match(viteConfig, /base:\s*"\/"/);
  assert.match(viteConfig, /lib\/server\/vercel\.ts/);

  assert.match(manifest, /"display": "fullscreen"/);
  assert.match(manifest, /"display_override": \["fullscreen", "standalone"\]/);
  assert.match(manifest, /MELTDOWN/);

  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  await assert.rejects(access(new URL("app/_sites-preview/SkeletonPreview.tsx", root)));
});
