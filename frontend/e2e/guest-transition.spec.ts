import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

async function openGuest(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Continuar como convidado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tarefas salvas" })).toBeVisible();
}

async function openExport(page: Page) {
  await page.getByRole("button", { name: "Perfil", exact: true }).click();
  await page.getByRole("button", { name: "Exportar dados de convidado" }).click();
  return page.getByRole("dialog", { name: "Exportar dados de convidado" });
}

test("guest exports offline tasks and verifies their downloaded copy", async ({ page, context }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "showSaveFilePicker", { value: undefined }); });
  await openGuest(page);
  const peer = await context.newPage();
  await peer.goto("/");
  await expect(peer.getByRole("heading", { name: "Tarefas salvas" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "+ Criar tarefa" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Organizar a mochila");
  await page.getByLabel("Descrição (opcional)").fill("Preparar para amanhã.");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Organizar a mochila", exact: true }).click();
  await page.getByRole("button", { name: "Ver microtarefas" }).click();
  await page.getByRole("button", { name: "+ Adicionar microtarefa" }).click();
  await page.getByLabel("Título da microtarefa").fill("Separar os cadernos");
  await page.getByRole("button", { name: "Adicionar microtarefa", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Separar os cadernos" })).toBeVisible();

  const dialog = await openExport(page);
  const downloadReady = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Baixar arquivo JSON" }).click();
  const download = await downloadReady;
  expect(download.suggestedFilename()).toBe("questify-dados-de-convidado.json");
  const path = await download.path();
  const contents = await readFile(path, "utf-8");
  expect(JSON.parse(contents)).toMatchObject({
    format: "questify-guest-export", version: 1,
    tasks: [{ title: "Organizar a mochila", description: "Preparar para amanhã.",
      subtasks: [{ title: "Separar os cadernos", completed: false }] }],
    pending_events: expect.arrayContaining([
      expect.objectContaining({ type: "task.create" }),
      expect.objectContaining({ type: "task.subtasks.replace", state: "pending" })
    ])
  });
  expect(contents).not.toMatch(/"(namespace|user_id|csrf_token|session|delivered|settled_completion)"/);
  const chosenFile = dialog.getByLabel("Selecione o arquivo baixado");
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await dialog.screenshot({ path: "/tmp/opencode/questify-p09-export-mobile.png" });
  }
  await chosenFile.setInputFiles({ name: "outro.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(dialog.getByRole("alert")).toHaveText("Não foi possível confirmar a exportação. Seus dados foram preservados.");
  await chosenFile.setInputFiles(path);
  await expect(dialog.getByRole("status")).toHaveText("Exportação confirmada.");
  await peer.getByRole("button", { name: "+ Criar tarefa" }).click();
  await peer.getByLabel("Título", { exact: true }).fill("Criada após a exportação");
  await peer.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await chosenFile.setInputFiles(path);
  await expect(dialog.getByRole("alert")).toHaveText("Não foi possível confirmar a exportação. Seus dados foram preservados.");
  await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exportar dados de convidado" })).toBeFocused();
  await page.getByRole("dialog", { name: "Sua sessão" }).getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("checkbox", { name: "Separar os cadernos" })).toBeVisible();
});

test("cancelled and failed native guest exports do not change the workspace", async ({ page, context }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () => {
        if (++attempts === 1) throw new DOMException("Canceled", "AbortError");
        return {
          createWritable: async () => ({
            write: async () => { throw new Error("Disk unavailable"); },
            close: async () => {},
            abort: async () => {}
          })
        };
      }
    });
  });
  await openGuest(page);
  await context.setOffline(true);
  await page.getByRole("button", { name: "+ Criar tarefa" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Manter a tarefa");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const dialog = await openExport(page);
  const save = dialog.getByRole("button", { name: "Baixar arquivo JSON" });
  await save.click();
  await expect(dialog.getByRole("status")).toHaveText("Exportação cancelada. Seus dados foram preservados.");
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText("Não foi possível confirmar a exportação. Seus dados foram preservados.");
  await expect(dialog.getByText("Exportação confirmada.")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("dialog", { name: "Sua sessão" }).getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("button", { name: "Manter a tarefa", exact: true })).toBeVisible();
});

test("local-only guest export is confirmed after the native writer closes", async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () => ({
        createWritable: async () => ({
          write: async (file: Blob) => { document.documentElement.dataset.savedExport = await file.text(); },
          close: () => new Promise<void>(resolve =>
            window.addEventListener("finish-guest-export", () => resolve(), { once: true }))
        })
      })
    });
  });
  await page.goto("/");
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Sem conexão. Nenhum dado local será apagado.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar neste dispositivo", exact: true }).click();
  await page.getByRole("button", { name: "+ Criar tarefa" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Só neste dispositivo");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Sua sessão", exact: true }).click();
  await page.getByRole("button", { name: "Exportar dados de convidado" }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar dados de convidado" });
  await dialog.getByRole("button", { name: "Baixar arquivo JSON" }).click();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-saved-export", /Só neste dispositivo/);
  expect(JSON.parse((await root.getAttribute("data-saved-export"))!)).toMatchObject({
    tasks: [{ title: "Só neste dispositivo" }],
    pending_events: [{ type: "task.create", state: "pending" }]
  });
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-guest-export")));
  await expect(dialog.getByRole("status")).toHaveText("Exportação confirmada.");
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await dialog.screenshot({ path: "/tmp/opencode/questify-p09-export-desktop.png" });
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Exportar dados de convidado" })).toBeFocused();
});
