import { test, expect } from "@playwright/test";

test("manifest_icons_install_valid", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/app/manifest.webmanifest");
  const result = await page.evaluate(async () => {
    const manifest = await fetch("/app/manifest.webmanifest").then(response => response.json());
    const dimensions = await Promise.all(manifest.icons.map(async (icon: {
      src: string; sizes: string; purpose: string;
    }) => {
      const response = await fetch(icon.src);
      if (!response.ok) throw new Error(`icon unavailable: ${icon.src}`);
      const image = await createImageBitmap(await response.blob());
      return { sizes: icon.sizes, purpose: icon.purpose, width: image.width, height: image.height };
    }));
    return { manifest, dimensions };
  });
  expect(result.manifest.name).toContain("Questify");
  expect(result.manifest.scope).toBe("/");
  expect(result.manifest.start_url).toBe("/");
  expect(result.manifest.display).toBe("standalone");
  expect(result.dimensions).toEqual(expect.arrayContaining([
    { sizes: "192x192", purpose: "any", width: 192, height: 192 },
    { sizes: "512x512", purpose: "any", width: 512, height: 512 },
    { sizes: "192x192", purpose: "maskable", width: 192, height: 192 },
    { sizes: "512x512", purpose: "maskable", width: 512, height: 512 }
  ]));
  expect((await page.request.get("/service-worker.js")).status()).toBe(200);
  const registration = await page.evaluate(async () => {
    const ready = await navigator.serviceWorker.ready;
    return { scope: ready.scope, script: ready.active?.scriptURL };
  });
  expect(registration.scope).toBe("http://127.0.0.1:3100/");
  expect(registration.script).toBe("http://127.0.0.1:3100/service-worker.js");
});

test("brand_visible_without_installation_and_data_cards", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Questify", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Instalar é opcional" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sobre seus dados" })).toHaveCount(0);
  for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )).toBe(true);
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
});

test("ios_user_agent_can_continue_without_installing", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: "iPhone" });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuar como convidado" })).toBeEnabled();
  } finally {
    await context.close();
  }
});

test("shell_document_is_available", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Questify");
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Um passo de cada vez." })).toBeVisible();
});

test("public_cache_excludes_bootstrap_and_csrf_document", async ({ page, context }) => {
  const document = await page.goto("/");
  expect(document!.headers()["cache-control"]).toBe("no-store");
  await expect(page.locator('meta[name="csrf-token"]')).toHaveAttribute("content", /.+/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => fetch("/v1/bootstrap", { cache: "no-store" }));

  const cache = await page.evaluate(async () => {
    const result: { urls: string[]; documents: string[] } = { urls: [], documents: [] };
    for (const name of await caches.keys()) {
      if (!name.startsWith("questify-public-")) continue;
      const store = await caches.open(name);
      for (const request of await store.keys()) {
        result.urls.push(new URL(request.url).pathname);
        if (request.url.endsWith("/offline.html")) {
          result.documents.push(await (await store.match(request))!.text());
        }
      }
    }
    return result;
  });
  expect(cache.urls.some(url => url.startsWith("/v1/"))).toBe(false);
  expect(cache.urls).not.toContain("/");
  expect(cache.urls).not.toContain("/app/index.html");
  expect(cache.documents.length).toBeGreaterThan(0);
  expect(cache.documents.every(html => !html.includes('name="csrf-token"'))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Um passo de cada vez." })).toBeVisible();
  await expect(page.getByText(/Nenhum dado local será apagado/)).toBeVisible();
});

test("logout_rotates_and_isolates", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar como convidado" }).click();
  await expect(page.getByRole("button", { name: "Nova tarefa", exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("button", { name: "Nova tarefa", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sua sessão" }).click();
  const profile = page.getByRole("dialog", { name: "Sua sessão" });
  await profile.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(profile).toBeHidden();
  await expect(page.getByText("Sessão encerrada.")).toBeVisible();
  await expect(other.getByText("Sessão alterada. Reconecte para continuar.")).toBeVisible();
  expect((await (await other.request.get("/v1/bootstrap")).json()).user).toBeNull();
});

test("unsupported_worker_does_not_block_shell", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "serviceWorker", { value: undefined });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Um passo de cada vez." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar como convidado" })).toBeEnabled();
});
