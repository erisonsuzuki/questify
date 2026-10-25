import { createHash } from "node:crypto";
import { readdir, readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../../public/app");

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async entry => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? files(absolute) : [absolute];
  }));
  return nested.flat();
}

await copyFile(path.join(root, "index.html"), path.join(root, "offline.html"));

const all = await files(root);
const publicFiles = all.filter(file =>
  file.includes(`${path.sep}assets${path.sep}`) ||
  file.includes(`${path.sep}icons${path.sep}`) ||
  file.includes(`${path.sep}licenses${path.sep}`) ||
  file === path.join(root, "manifest.webmanifest") ||
  file === path.join(root, "offline.html")
).sort();

const paths = publicFiles.map(file => "/app/" + path.relative(root, file).split(path.sep).join("/"));
const hash = createHash("sha256");
for (const file of publicFiles) hash.update(await readFile(file));
const cacheName = `questify-public-${hash.digest("hex").slice(0, 20)}`;

const source = `
const CACHE = ${JSON.stringify(cacheName)};
const PUBLIC_PATHS = ${JSON.stringify(paths)};
const ALLOWED = new Set(PUBLIC_PATHS);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PUBLIC_PATHS)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("questify-public-") && key !== CACHE)
      .map(key => caches.delete(key))
  )));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.search || url.pathname.startsWith("/v1/")) return;

  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(request).catch(() =>
      caches.open(CACHE).then(cache => cache.match("/app/offline.html"))
    ));
    return;
  }

  if (!ALLOWED.has(url.pathname)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(url.pathname);
    return hit || fetch(request);
  }));
});
`;
await writeFile(path.resolve(root, "../service-worker.js"), source);
