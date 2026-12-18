import { test, expect, type Locator, type Page } from "@playwright/test";

async function openGuest(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar como convidado", exact: true }).click();
  await expect(page.getByText("Modo convidado conectado.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
}

test("visual_shell_navigation_available", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Tarefas", exact: true })).toHaveAttribute("aria-current", "location");
  await expect(nav.getByRole("button", { name: "Companheiro — Em breve", exact: true })).toBeDisabled();
});

test("valid_task_survives_reload", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Lavar a louça");
  await page.getByLabel("Descrição (opcional)").fill("Copos e pratos");
  await page.getByLabel("Categoria (opcional)").selectOption("casa");
  await page.getByLabel("Prazo (opcional)").fill("2026-11-01T18:00");
  await page.getByLabel("Fuso horário do prazo").fill("America/Sao_Paulo");
  await page.getByLabel("Estimativa em minutos (opcional)").fill("15");
  await page.getByLabel("Prioridade (opcional)").selectOption("media");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const item = page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem");
  await expect(item).toHaveCount(1);
  const id = await item.getAttribute("data-task-id");
  await page.reload();
  await expect(item).toHaveAttribute("data-task-id", id!);
  await expect(item).toContainText("Lavar a louça");
  await expect(item).toContainText("Copos e pratos");
  await expect(item).toContainText("Casa · Pendente");
  await expect(item).toContainText("15 min");
  await expect(item).toContainText("media");
  await expect(item).toContainText("10 XP + 5 folhas; comida");
  await expect(item).toContainText("Aguardando sincronização");
});

test("visual_desktop_shell_and_task_composition", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  const form = page.getByRole("form", { name: "Nova tarefa" });
  const companion = page.getByRole("complementary", { name: "Um passo de cada vez." });
  await expect(companion).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nova tarefa", exact: true })).toBeVisible();
  const formBox = (await form.boundingBox())!;
  const companionBox = (await companion.boundingBox())!;
  expect(formBox.x).toBeGreaterThan(240);
  expect(companionBox.x).toBeGreaterThan(formBox.x + formBox.width);
  await expect(companion).toHaveCSS("background-color", "rgb(230, 239, 223)");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adicionar microtarefas" })).toHaveCount(0);
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-task-visual-actual-desktop.png" });
  }
});

test("visual_mobile_nav_and_task_form_remain_reachable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGuest(page);
  await expect(page.getByRole("complementary", { name: "Um passo de cada vez." })).toBeHidden();
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav).toHaveCSS("position", "fixed");
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-task-visual-actual-mobile.png" });
  }
  await page.getByLabel("Título", { exact: true }).fill("Uma pequena tarefa");
  const save = page.getByRole("button", { name: "Salvar tarefa", exact: true });
  await save.scrollIntoViewIfNeeded();
  const saveBox = (await save.boundingBox())!;
  const navBox = (await nav.boundingBox())!;
  expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(navBox.y);
  await save.click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" })).toContainText("Uma pequena tarefa");
});

test("visual_asset_failure_does_not_hide_task_information", async ({ page }) => {
  await page.route(/\/app\/assets\/.*\.(svg|png)$/, route => route.abort());
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  const panda = page.getByRole("img", { name: "Panda acompanhando a criação da tarefa" });
  await expect.poll(() => panda.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 0)).toBe(true);
  await expect(page.getByText("Questify", { exact: true })).toBeVisible();
  await expect(page.getByText("Você pode começar com uma tarefa pequena.")).toBeVisible();
  await page.getByLabel("Título", { exact: true }).fill("Texto sem imagens");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" })).toContainText("Texto sem imagens");
});

test("visual_brand_and_companion_assets_survive_offline_reload", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Sem conexão. Seus dados locais foram preservados.")).toBeVisible();
  for (const image of [
    page.locator(".app-header img"),
    page.getByRole("img", { name: "Panda acompanhando a criação da tarefa" })
  ]) {
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  }
});

test("visual_token_palette_and_wrapping", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Categoria (opcional)").selectOption("projetos");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const title = page.getByLabel("Título", { exact: true });
    await expect(title).toHaveCSS("background-color", "rgb(249, 245, 234)");
    await expect(title).toHaveCSS("border-top-width", "1px");
    const preview = page.locator(".task-form .reward-preview");
    await expect(preview).toHaveCSS("background-color", "rgb(230, 239, 223)");
    await expect(preview).toContainText("ferramenta temática a definir");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test("invalid_title_writes_nothing", async ({ page }) => {
  await openGuest(page);
  const title = page.getByLabel("Título", { exact: true });
  for (const text of ["", "   "]) {
    await title.fill(text);
    await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("título");
    await expect(title).toBeFocused();
    await expect(title).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(0);
  }
  await title.fill("x".repeat(121));
  await expect(title).toHaveValue("x".repeat(120));
  await expect(page.getByText("120/120 caracteres", { exact: true })).toBeVisible();
});

test("offline_deadline_roundtrip", async ({ page, context }) => {
  await openGuest(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("Título", { exact: true }).fill("Prazo offline");
  await page.getByLabel("Prazo (opcional)").fill("2026-11-01T18:00");
  await page.getByLabel("Fuso horário do prazo").fill("America/Sao_Paulo");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa salva neste dispositivo." })).toBeVisible();
  await page.reload();
  const item = page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem");
  await page.getByLabel("Fuso de exibição").selectOption("America/Sao_Paulo");
  await expect(item).toContainText("18:00");
  await page.getByLabel("Fuso de exibição").selectOption("UTC");
  await expect(item).toContainText("21:00");
  await expect(item).toContainText("Aguardando sincronização");
  const saved = await readLocal(page);
  expect(saved.tasks).toEqual([expect.objectContaining({ due_at: "2026-11-01T21:00:00.000Z" })]);
  expect(saved.commands).toEqual([expect.objectContaining({ type: "task.create",
    payload: expect.objectContaining({ due_at: "2026-11-01T21:00:00.000Z" }) })]);
  await context.setOffline(false);
});

async function readLocal(page: Page) {
  return page.evaluate(async () => {
    const open = indexedDB.open("questify-boundary");
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    try {
      const read = (store: string) => new Promise<unknown[]>((resolve, reject) => {
        const request = database.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      return { tasks: await read("tasks"), commands: await read("outbox") };
    } finally { database.close(); }
  });
}

async function saveTaskForSubtasks(page: Page, withDeadline = false) {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Organizar a cozinha");
  if (withDeadline) {
    await page.getByLabel("Prazo (opcional)").fill("2026-11-01T01:30");
    await page.getByLabel("Fuso horário do prazo").fill("America/New_York");
    await page.getByLabel("Ocorrência do horário repetido").selectOption("2026-11-01T06:30:00.000Z");
  }
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  return page.locator("[data-task-id]").filter({ hasText: "Organizar a cozinha" });
}

async function addSubtask(task: Locator, title: string, estimate?: string) {
  await task.getByLabel("Título da microtarefa").fill(title);
  if (estimate) await task.getByLabel("Estimativa da microtarefa em minutos").fill(estimate);
  await task.getByRole("button", { name: "Adicionar microtarefa", exact: true }).click();
  await expect(task.getByRole("checkbox", { name: title, exact: true })).toBeVisible();
}

test("one_of_four_keeps_parent_pending", async ({ page, context }) => {
  const task = await saveTaskForSubtasks(page);
  for (const title of ["Pratos", "Copos", "Talheres", "Panelas"]) await addSubtask(task, title);
  const otherTab = await context.newPage();
  await otherTab.goto("/");
  const otherTask = otherTab.locator("[data-task-id]").filter({ hasText: "Organizar a cozinha" });
  await expect(otherTask).toContainText("0/4 (0%)");

  const cups = task.getByRole("checkbox", { name: "Copos", exact: true });
  await cups.click();
  await expect(cups).toBeChecked();
  await expect(task).toContainText("1/4 (25%)");
  await expect(otherTask).toContainText("1/4 (25%)");
  await expect(task).toContainText("Outros · Pendente");
  await expect(otherTask.getByRole("checkbox", { name: "Copos", exact: true })).toBeChecked();
  const { commands } = await readLocal(page);
  expect(commands).toHaveLength(6);
  expect(commands).toEqual(expect.arrayContaining([expect.objectContaining({ type: "task.create" })]));
  expect(commands.filter(command =>
    (command as { type: string }).type === "task.subtasks.replace")).toHaveLength(5);
});

test("order_estimates_persist", async ({ page, context }) => {
  const task = await saveTaskForSubtasks(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(task).toBeVisible();
  await addSubtask(task, "Copos", "5");
  await addSubtask(task, "Pratos", "12");
  await context.setOffline(true);
  const moveCupsDown = task.getByRole("button", { name: "Descer: Copos" });
  await moveCupsDown.press("Space");
  const steps = task.getByRole("list", { name: "Microtarefas" }).getByRole("listitem");
  await expect(steps.first()).toContainText("Pratos");
  await expect(moveCupsDown).toBeFocused();
  await page.reload();
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(0)).toContainText("Pratos");
  await expect(steps.nth(0)).toContainText("12 min");
  await expect(steps.nth(1)).toContainText("Copos");
  await expect(steps.nth(1)).toContainText("5 min");
});

test("trail_list_match", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00.000Z"));
  const task = await saveTaskForSubtasks(page, true);
  await addSubtask(task, "Copos");
  for (const title of ["Ler um capítulo", "Guardar os livros"]) {
    await page.getByLabel("Título", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
  const completed = page.locator("[data-task-id]").filter({ hasText: "Guardar os livros" });
  const completedId = (await completed.getAttribute("data-task-id"))!;
  // P07 exposes completion; P06 only renders the persisted status.
  await page.evaluate(async id => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("questify-boundary");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("tasks", "readwrite");
        const store = transaction.objectStore("tasks");
        const read = store.getAll();
        read.onsuccess = () => {
          const row = read.result.find(task => task.id === id);
          if (row) store.put({ ...row, status: "completed" });
          else transaction.abort();
        };
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error("Fixture task not found"));
      });
    } finally { db.close(); }
  }, completedId);
  await page.reload();
  const list = page.getByRole("list", { name: "Tarefas salvas" });
  const trail = page.getByRole("list", { name: "Trilha de tarefas" });
  await expect(completed).toContainText("Concluída");
  await expect(task).toContainText("Atrasada");
  await expect(task).toContainText("Progresso: 0/1 (0%)");
  const summaries = (view: Locator) => view.locator("[data-task-id]").evaluateAll(cards =>
    cards.map(card => ({ id: card.getAttribute("data-task-id"), text: (card as HTMLElement).innerText }))
  );
  const expected = await summaries(list);
  expect(expected).toHaveLength(3);
  await page.getByRole("button", { name: "Trilha", exact: true }).click();
  expect(await summaries(trail)).toEqual(expected);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  expect(await summaries(list)).toEqual(expected);
});

test("filters_next_action_reachable", async ({ page }) => {
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  await page.getByLabel("Título", { exact: true }).fill("Ler um capítulo");
  await page.getByLabel("Categoria (opcional)", { exact: true }).selectOption("estudo");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ler um capítulo" })).toBeVisible();
  await page.getByLabel("Filtrar por categoria").selectOption("other");
  await expect(page.getByRole("heading", { name: "Ler um capítulo" })).toHaveCount(0);
  await page.getByLabel("Buscar tarefas").fill("COZINHA");
  await page.getByRole("button", { name: "Trilha", exact: true }).click();
  await page.getByRole("button", { name: "Próxima pequena ação" }).click();
  await expect(task.getByRole("checkbox", { name: "Copos" })).toBeFocused();
  await page.getByLabel("Buscar tarefas").fill("sem resultados");
  await expect(task).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Próxima pequena ação" })).toHaveCount(0);
});

test("destructive_cancel_preserves_task", async ({ page }) => {
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  const before = await readLocal(page);
  for (const action of ["Arquivar", "Excluir"]) {
    const button = task.getByRole("button", { name: `${action} tarefa` });
    await expect(button).toBeVisible();
    await button.click();
    const dialog = page.getByRole("dialog", { name: `${action} tarefa?` });
    await expect(dialog).toContainText("Organizar a cozinha");
    const cancel = dialog.getByRole("button", { name: "Cancelar" });
    await expect(cancel).toBeFocused();
    if (action === "Arquivar") await cancel.click();
    else await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    expect(await readLocal(page)).toEqual(before);
  }
});

test("edit_archive_and_delete_are_durable_offline", async ({ page, context }) => {
  const original = await saveTaskForSubtasks(page, true);
  await addSubtask(original, "Copos", "8");
  const id = (await original.getAttribute("data-task-id"))!;
  const task = page.locator(`[data-task-id="${id}"]`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(task).toBeVisible();
  await context.setOffline(true);
  await task.getByRole("button", { name: "Editar tarefa" }).click();
  const dialog = page.getByRole("dialog", { name: "Editar tarefa" });
  await expect(dialog.getByLabel("Ocorrência do horário repetido")).toHaveValue("2026-11-01T06:30:00.000Z");
  await dialog.getByLabel("Título", { exact: true }).fill("Cozinha e louças");
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(task.getByRole("heading", { name: "Cozinha e louças" })).toBeVisible();
  await task.getByRole("button", { name: "Arquivar tarefa" }).click();
  await page.getByRole("dialog", { name: "Arquivar tarefa?" }).getByRole("button", { name: "Arquivar", exact: true }).click();
  await expect(task).toHaveCount(0);
  await page.reload();
  await page.getByLabel("Filtrar por situação").selectOption("archived");
  await expect(task).toContainText("Cozinha e louças");
  await expect(task).toContainText("Arquivada");
  await expect(task).toContainText("Copos");
  await task.getByRole("button", { name: "Excluir tarefa" }).click();
  await page.getByRole("dialog", { name: "Excluir tarefa?" }).getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(task).toHaveCount(0);
  expect(await readLocal(page)).toMatchObject({ tasks: [], commands: expect.arrayContaining([
    expect.objectContaining({ type: "task.edit", entity_id: id, expected_version: 0,
      payload: expect.objectContaining({ due_at: "2026-11-01T06:30:00.000Z" }) }),
    expect.objectContaining({ type: "task.archive", entity_id: id, expected_version: 1 }),
    expect.objectContaining({ type: "task.delete", entity_id: id, expected_version: 2 })
  ]) });
});

test("cancel_confirmation_is_noop", async ({ page }) => {
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  const before = await readLocal(page);
  const opener = task.getByRole("button", { name: "Prévia de conclusão" });
  const dialog = page.getByRole("dialog", { name: "Concluir mesmo com passos pendentes?" });
  const cancel = dialog.getByRole("button", { name: "Cancelar" });

  await expect(opener).toBeVisible();
  await opener.click();
  await expect(dialog).toBeVisible();
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.press("Enter");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await readLocal(page)).toEqual(before);
});

test("rapid_save_creates_one_task_and_one_intention", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Uma tarefa");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).dblclick();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  const saved = await readLocal(page);
  expect(saved.tasks).toHaveLength(1);
  expect(saved.commands).toHaveLength(1);
});

test("deadline_errors_focus_the_field_and_explicit_occurrence", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Horário repetido");
  const deadline = page.getByLabel("Prazo (opcional)");
  await deadline.fill("2026-03-08T02:30");
  await page.getByLabel("Fuso horário do prazo").fill("America/New_York");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("não existe");
  await expect(deadline).toBeFocused();
  await deadline.fill("2026-11-01T01:30");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const occurrence = page.getByLabel("Ocorrência do horário repetido");
  await expect(occurrence).toBeFocused();
  await expect(occurrence).toHaveAttribute("aria-describedby", "task-error");
  await expect(page.getByRole("alert")).toContainText("duas vezes");
  await occurrence.selectOption("2026-11-01T06:30:00.000Z");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  expect((await readLocal(page)).tasks).toEqual([expect.objectContaining({ due_at: "2026-11-01T06:30:00.000Z" })]);
});

for (const capability of ["storage", "locks"] as const) {
  test(`unavailable_${capability}_keeps_the_public_shell_usable`, async ({ page }) => {
    await page.addInitScript(value => {
      if (value === "storage") {
        IDBFactory.prototype.open = () => { throw new DOMException("Synthetic storage denial", "SecurityError"); };
      } else Object.defineProperty(navigator, "locks", { value: undefined });
    }, capability);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Um passo de cada vez." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Instalar é opcional" })).toBeVisible();
    await expect(page.getByText("Armazenamento local indisponível. Não foi possível abrir suas tarefas.")).toBeVisible();
    await expect(page.getByRole("form", { name: "Nova tarefa" })).toHaveCount(0);
  });
}

test("cross_tab_invalidation_clears_private_form_and_list_without_deleting", async ({ page, context }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Privada");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  const saved = await readLocal(page);
  await page.getByLabel("Título", { exact: true }).fill("Rascunho privado");
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  await other.evaluate(() => localStorage.setItem("questify-identity-invalidated", crypto.randomUUID()));
  await expect(page.getByText("Sessão alterada. Reconecte para continuar.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toHaveCount(0);
  await expect(page.getByText("Privada", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Título", exact: true })).toHaveCount(0);
  expect(await readLocal(page)).toEqual(saved);
});

test("offline_local_guest_survives_reload_without_forging_or_binding_identity", async ({ page, context }) => {
  const mutations: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/v1/") && request.method() !== "GET") mutations.push(request.url());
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
  await page.getByLabel("Título", { exact: true }).fill("Convidado local");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  const before = await readLocal(page);
  expect(before.commands).toEqual([expect.objectContaining({ user_id: null, namespace: expect.stringMatching(/^local:/) })]);
  await page.reload();
  await expect(page.getByRole("list", { name: "Tarefas salvas" })).toContainText("Convidado local");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Continuar como convidado", exact: true }).click();
  await expect(page.getByText(/Conectar este espaço depende da sincronização/)).toBeVisible();
  expect(await readLocal(page)).toEqual(before);
  expect(mutations).toEqual([]);
});

test("pending_work_blocks_other_tab_logout_and_expiry_preserves_rows", async ({ page, context }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Não perder");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  const before = await readLocal(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("list", { name: "Tarefas salvas" })).toContainText("Não perder");
  const deletes: string[] = [];
  other.on("request", request => { if (request.method() === "DELETE") deletes.push(request.url()); });
  await other.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(other.getByText(/A saída foi interrompida/)).toBeVisible();
  expect(deletes).toEqual([]);
  expect(await readLocal(other)).toEqual(before);
  const bootstrap = await (await page.request.get("/v1/bootstrap")).json();
  const revoked = await page.request.delete("/v1/session", {
    headers: { "X-CSRF-Token": bootstrap.csrf_token }, data: {}
  });
  expect(revoked.status()).toBe(200);
  await page.reload();
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toHaveCount(0);
  expect(await readLocal(page)).toEqual(before);
});

test("real_cross_tab_lock_serializes_save_before_pending_logout_check", async ({ page, context }) => {
  await openGuest(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  await page.evaluate(() => new Promise<void>(acquired => {
    void navigator.locks.request("questify-identity", () => new Promise<void>(release => {
      (window as unknown as { releaseTaskLock: () => void }).releaseTaskLock = release;
      acquired();
    }));
  }));
  try {
    await other.getByLabel("Título", { exact: true }).fill("Escrita serializada");
    await other.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
    await expect(other.getByRole("button", { name: "Salvando…", exact: true })).toBeDisabled();
    expect((await readLocal(other)).commands).toHaveLength(0);
  } finally {
    await page.evaluate(() => (window as unknown as { releaseTaskLock: () => void }).releaseTaskLock());
  }
  await expect(other.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Tarefas salvas" })).toContainText("Escrita serializada");
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page.getByText(/A saída foi interrompida/)).toBeVisible();
  expect((await readLocal(page)).commands).toHaveLength(1);
});

test("task_text_is_escaped_and_form_reflows_with_keyboard_access", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGuest(page);
  const text = "<img src=x onerror=alert(1)>";
  await page.getByLabel("Título", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const list = page.getByRole("list", { name: "Tarefas salvas" });
  await expect(list).toContainText(text);
  await expect(list.locator("img")).toHaveCount(0);
  for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  const title = page.getByLabel("Título", { exact: true });
  await title.focus();
  const fields = ["Descrição (opcional)", "Categoria (opcional)", "Prazo (opcional)"];
  for (const name of fields) {
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(name, { exact: true })).toBeFocused();
  }
  await page.getByLabel("Fuso horário do prazo").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Estimativa em minutos (opcional)")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Prioridade (opcional)")).toBeFocused();
  await page.keyboard.press("Tab");
  const save = page.getByRole("button", { name: "Salvar tarefa", exact: true });
  await expect(save).toBeFocused();
  expect(await save.evaluate(element => getComputedStyle(element).outlineStyle)).toBe("solid");
  expect(await save.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

test("task_api_responses_stay_out_of_public_cache", async ({ page }) => {
  await openGuest(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  const result = await page.evaluate(async () => {
    const bootstrap = await fetch("/v1/bootstrap", { cache: "no-store" }).then(response => response.json());
    const created = await fetch("/v1/tasks", { method: "POST", headers: {
      "Content-Type": "application/json", "X-CSRF-Token": bootstrap.csrf_token
    }, body: JSON.stringify({ title: "Synthetic API task", time_zone: "UTC" }) });
    const read = await fetch("/v1/tasks", { cache: "no-store" });
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    }
    return { created: created.status, read: read.status, cacheControl: read.headers.get("Cache-Control"), urls };
  });
  expect(result.created).toBe(201);
  expect(result.read).toBe(200);
  expect(result.cacheControl).toBe("no-store");
  expect(result.urls.some(url => url.startsWith("/v1/"))).toBe(false);
});
