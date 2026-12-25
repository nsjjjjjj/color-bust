import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the MELTDOWN application shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /MELTDOWN/);
  assert.match(html, /픽셀 카드 로그라이크/);
  assert.match(html, /카드를 터뜨려 다섯 보스를 쓰러뜨려라/);
  assert.match(html, /새 게임/);
  assert.doesNotMatch(html, /촉매 연구소|커뮤니티 카드 로그라이크|codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("ships installable PWA assets and removes the starter preview", async () => {
  const [manifest, serviceWorker, pwaRegister, layout, packageJson] = await Promise.all([
    readFile(new URL("public/manifest.webmanifest", root), "utf8"),
    readFile(new URL("public/sw.js", root), "utf8"),
    readFile(new URL("app/pwa-register.tsx", root), "utf8"),
    readFile(new URL("app/layout.tsx", root), "utf8"),
    readFile(new URL("package.json", root), "utf8"),
  ]);
  assert.match(manifest, /"display": "fullscreen"/);
  assert.match(manifest, /"display_override": \["fullscreen", "standalone"\]/);
  assert.match(manifest, /MELTDOWN/);
  assert.match(serviceWorker, /networkFirst/);
  assert.match(serviceWorker, /networkFirstAsset/);
  assert.match(serviceWorker, /staleWhileRevalidate/);
  assert.match(serviceWorker, /meltdown-v\d+/);
  assert.doesNotMatch(serviceWorker, /\/api\/community/);
  assert.match(serviceWorker, /localhost/);
  assert.match(pwaRegister, /getRegistrations/);
  assert.match(pwaRegister, /registration\.unregister/);
  assert.match(pwaRegister, /meltdown\|deck-mayhem/);
  assert.match(layout, /manifest\.webmanifest/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  await assert.rejects(access(new URL("app/_sites-preview/SkeletonPreview.tsx", root)));
});
