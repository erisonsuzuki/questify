import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { LocalTask, TaskIntention } from "../src/features/tasks/attributes";

test.use({ viewport: { width: 390, height: 844 } });

function holdTaskSync(context: BrowserContext) {
  return context.route("**/v1/tasks/sync", route => route.abort());
}

async function openGuest(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Você pode continuar sem conta.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar como convidado", exact: true }).click();
  await openTaskEditor(page);
}

async function openTaskEditor(page: Page) {
  await page.getByRole("button", { name: /^(\+ Criar|Nova) tarefa$/ }).click();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
}

async function openTaskDetails(task: Locator) {
  await task.waitFor();
  const row = task.locator(".task-row");
  if (await row.isVisible()) await row.click();
  await expect(task.getByRole("button", { name: "Ver microtarefas" })).toBeVisible();
}

async function openTaskSubtasks(task: Locator) {
  await task.waitFor();
  if (await task.locator("#task-subtask-screen").isVisible()) return;
  await openTaskDetails(task);
  await task.getByRole("button", { name: "Ver microtarefas" }).click();
  await expect(task.locator("#task-subtask-screen")).toBeVisible();
}

async function backToTaskList(page: Page) {
  const subtasksBack = page.getByRole("button", { name: "Voltar aos detalhes" });
  if (await subtasksBack.isVisible()) await subtasksBack.click();
  await page.getByRole("button", { name: "Voltar para tarefas" }).click();
}

async function openTaskFilters(page: Page) {
  await page.getByText("Filtros e busca", { exact: true }).click();
  await expect(page.getByLabel("Buscar tarefas")).toBeVisible();
}

test("visual_shell_navigation_available", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const header = page.getByRole("banner");
  const nav = header.getByRole("navigation", { name: "Navegação principal" });
  const trail = nav.getByRole("button", { name: "Trilha", exact: true });
  const tasks = nav.getByRole("button", { name: "Tarefas", exact: true });
  await expect(trail).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("button", { name: "Recompensas", exact: true })).toBeEnabled();
  await tasks.click();
  await expect(tasks).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Tarefas salvas" })).toBeVisible();
  await trail.click();
  await expect(trail).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Trilha de tarefas" })).toBeVisible();
  const avatar = header.getByLabel("Sua sessão");
  await expect(page.getByRole("heading", { name: "Sessão", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toHaveCount(0);
  await avatar.click();
  const profile = page.getByRole("dialog", { name: "Sua sessão" });
  await expect(profile.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(profile).toBeHidden();
  await expect(avatar).toBeFocused();
});

test("task_details_and_subtasks_are_separate_screens_on_mobile", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Revisar PRs");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Voltar para tarefas", exact: true }).click();
  const list = page.getByRole("list", { name: "Tarefas salvas" });
  const row = list.getByRole("button", { name: "Revisar PRs", exact: true });
  const filters = page.getByRole("group", { name: "Filtros rápidos" });
  {
    const capture = async (screen: string) => {
      if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `/tmp/opencode/questify-p06-visual/actual-${screen}-390.png` });
      }
    };
    await filters.getByRole("button", { name: "Pendentes" }).click();
    await row.click();
    const details = page.getByRole("heading", { name: "Detalhes da tarefa", level: 1 });
    await expect(details).toBeFocused();
    await expect(list).toBeHidden();
    await expect(page.getByRole("form", { name: "Nova microtarefa" })).toBeHidden();
    await page.getByRole("button", { name: "Ver microtarefas" }).click();
    await expect(page.getByRole("heading", { name: "Microtarefas", level: 1 })).toBeFocused();
    await expect(page.getByRole("button", { name: "Editar tarefa" })).toBeHidden();
    await addSubtask(page.locator("[data-task-id]"), "Conferir alterações", "8");
    await expect(page.getByText("Progresso: 0/1 (0%)", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Voltar aos detalhes" }).evaluate(node => node.scrollIntoView({ block: "start" }));
    await capture("subtasks");
    await page.getByRole("button", { name: "Voltar aos detalhes" }).click();
    await expect(page.getByRole("button", { name: "Ver microtarefas" })).toBeFocused();
    await expect(page.getByText("Conferir alterações · 8 min", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Voltar para tarefas" }).evaluate(node => node.scrollIntoView({ block: "start" }));
    await capture("details");
    await page.getByRole("button", { name: "Voltar para tarefas" }).click();
    await expect(row).toBeFocused();
    await expect(filters.getByRole("button", { name: "Pendentes" })).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: "Pendentes" }).click();
  }
});

test("trail_list_details_match_responsive_hierarchy", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00.000Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Continuar como convidado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Minhas tarefas", exact: true })).toBeVisible();
  await expect(page.getByRole("form", { name: "Nova tarefa" })).toBeHidden();
  const create = page.getByRole("button", { name: "+ Criar tarefa", exact: true });
  await create.click();
  const title = page.getByLabel("Título", { exact: true });
  await title.fill("Arrumar a mesa");
  await page.getByRole("button", { name: "Voltar para tarefas", exact: true }).click();
  await expect(create).toBeFocused();
  await create.click();
  await expect(title).toHaveValue("Arrumar a mesa");
  await page.getByLabel("Prazo (opcional)").fill("2026-12-18T17:30");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByText("Tarefa salva neste dispositivo.", { exact: false })).toBeVisible();
  await title.fill("Preparar a mochila");
  await page.getByLabel("Prazo (opcional)").fill("");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Preparar a mochila", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar para tarefas", exact: true }).click();

  const task = page.locator("[data-task-id]").filter({ hasText: "Arrumar a mesa" });
  const row = task.getByRole("button", { name: "Arrumar a mesa" });
  await expect(row).toBeVisible();
  await expect(task.getByRole("button", { name: "Editar tarefa" })).toBeHidden();
  const capture = async (name: string) => {
    if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `/tmp/opencode/questify-p06-visual/actual-${name}.png` });
    }
  };
  await page.getByRole("button", { name: "Hoje", exact: true }).click();
  await expect(page.locator("[data-task-id]")).toHaveCount(1);
  await expect(row).toBeVisible();
  const today = page.getByRole("button", { name: "Hoje", exact: true });
  const pending = page.getByRole("button", { name: "Pendentes", exact: true });
  await pending.click();
  await expect(today).toHaveAttribute("aria-pressed", "false");
  await expect(pending).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-task-id]")).toHaveCount(2);
  await today.click();
  await expect(pending).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("[data-task-id]")).toHaveCount(1);
  await today.click();
  await expect(page.locator("[data-task-id]")).toHaveCount(2);
  await capture("list");
  await page.getByRole("button", { name: "Trilha", exact: true }).click();
  await expect(page.getByRole("list", { name: "Trilha de tarefas" })).toBeVisible();
  await expect(task).toHaveAttribute("aria-current", "step");
  await expect(page.getByText("0 de 2 tarefas")).toBeVisible();
  const nextAction = page.getByRole("button", { name: "Próxima pequena ação", exact: true });
  const trail = page.getByRole("list", { name: "Trilha de tarefas" });
  const actionBox = (await nextAction.boundingBox())!;
  const trailBox = (await trail.boundingBox())!;
  expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(trailBox.y);
  await capture("trail");
  await nextAction.click();
  await expect(row).toBeHidden();
  await expect(page.getByRole("heading", { name: "Detalhes da tarefa", level: 1 })).toBeFocused();
  await expect(task.getByRole("button", { name: "Editar tarefa" })).toBeVisible();
  await expect(task.getByRole("button", { name: "Começar tarefa" })).toHaveCount(0);
  await capture("details");
  await addSubtask(task, "Separar os pratos", "8");
  const progress = task.getByRole("progressbar", { name: "Microtarefas concluídas" });
  await expect(progress).toHaveAttribute("value", "0");
  await expect(progress).toHaveAttribute("max", "1");
  await expect(task.getByText("8 min", { exact: true })).toBeVisible();
  await page.getByRole("heading", { name: "Microtarefas", level: 1 }).evaluate(node => node.scrollIntoView({ block: "start" }));
  await capture("subtasks");
  await backToTaskList(page);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("heading", { name: "Minha trilha", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Todas", exact: true }).click();
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: "Tarefas", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tarefas salvas" })).toBeVisible();
  await capture("desktop");
});

test("valid_task_survives_reload", async ({ page, context }) => {
  await holdTaskSync(context);
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Lavar a louça");
  await page.getByLabel("Descrição (opcional)").fill("Copos e pratos");
  await page.getByLabel("Categoria (opcional)").selectOption("casa");
  await page.getByLabel("Prazo (opcional)").fill("2026-11-01T18:00");
  await page.getByLabel("Fuso horário do prazo").fill("America/Sao_Paulo");
  await page.getByLabel("Estimativa em minutos (opcional)").fill("15");
  await page.getByLabel("Prioridade (opcional)").selectOption("media");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const item = page.locator("[data-task-id]");
  await expect(item).toHaveCount(1);
  const id = await item.getAttribute("data-task-id");
  await page.reload();
  await expect(item).toHaveAttribute("data-task-id", id!);
  await openTaskDetails(item);
  await expect(item).toContainText("Lavar a louça");
  await expect(item).toContainText("Copos e pratos");
  await expect(item).toContainText("Casa");
  await expect(item).toContainText("15 min");
  await expect(item).toContainText("media");
  await expect(item).toContainText("10 XP + 5 folhas; comida");
  await expect(item).toContainText("Aguardando sincronização");
});

test("visual_desktop_shell_and_task_composition", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  const dialog = page.getByRole("dialog", { name: "Nova tarefa" });
  await expect(dialog.getByRole("form", { name: "Nova tarefa" })).toBeVisible();
  await expect(dialog.getByLabel("Título", { exact: true })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Microtarefas" })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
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
  const profileButton = nav.getByRole("button", { name: "Perfil", exact: true });
  await profileButton.click();
  const profile = page.getByRole("dialog", { name: "Sua sessão" });
  await expect(profile.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  await profile.getByRole("button", { name: "Fechar" }).click();
  await expect(profileButton).toBeFocused();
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
  await page.route(/\/app\/assets\/.*\.(svg|png|webp)$/, route => route.abort());
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Texto sem imagens");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect.poll(() => page.locator(".desktop-valley").evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 0)).toBe(true);
  await expect(page.getByRole("region", { name: "Trilha de tarefas" }).getByRole("button", { name: "Texto sem imagens" })).toBeVisible();
});

test("visual_brand_and_companion_assets_survive_offline_reload", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole("button", { name: "Nova tarefa", exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Sem conexão. Seus dados locais foram preservados.")).toBeVisible();
  for (const image of [
    page.locator(".app-brand img"),
    page.locator(".app-avatar img"),
    page.locator(".desktop-valley")
  ]) {
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  }
});

test("visual_token_palette_and_wrapping", async ({ page }) => {
  await openGuest(page);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 1440) await openTaskEditor(page);
    await page.getByLabel("Categoria (opcional)").selectOption("projetos");
    const title = page.getByLabel("Título", { exact: true });
    await expect(title).toHaveCSS("background-color", width === 1440 ? "rgb(255, 254, 249)" : "rgb(249, 245, 234)");
    await expect(title).toHaveCSS("border-top-width", "1px");
    const preview = page.locator(".task-form .reward-preview");
    await expect(preview).toHaveCSS("background-color", width === 1440 ? "rgb(247, 243, 232)" : "rgb(230, 239, 223)");
    await expect(preview).toContainText("Mapa");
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
  await openTaskEditor(page);
  await context.setOffline(true);
  await page.getByLabel("Título", { exact: true }).fill("Prazo offline");
  await page.getByLabel("Prazo (opcional)").fill("2026-11-01T18:00");
  await page.getByLabel("Fuso horário do prazo").fill("America/Sao_Paulo");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tarefa salva neste dispositivo." })).toBeVisible();
  await page.reload();
  const item = page.locator("[data-task-id]");
  await openTaskFilters(page);
  await page.getByLabel("Fuso de exibição").selectOption("America/Sao_Paulo");
  await expect(item).toContainText("18:00");
  await page.getByLabel("Fuso de exibição").selectOption("UTC");
  await expect(item).toContainText("21:00");
  await openTaskDetails(item);
  await expect(item).toContainText("Aguardando sincronização");
  const saved = await readLocal(page);
  expect(saved.tasks).toEqual([expect.objectContaining({ due_at: "2026-11-01T21:00:00.000Z" })]);
  expect(saved.commands).toEqual([expect.objectContaining({ type: "task.create",
    payload: expect.objectContaining({ due_at: "2026-11-01T21:00:00.000Z" }) })]);
  await context.setOffline(false);
});

async function readLocal(page: Page) {
  type TaskStores = { tasks: LocalTask; outbox: TaskIntention };
  return page.evaluate(async () => {
    const open = indexedDB.open("questify-boundary");
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    try {
      const read = <Store extends keyof TaskStores>(store: Store) => new Promise<TaskStores[Store][]>((resolve, reject) => {
        const request = database.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      return { tasks: await read("tasks"), commands: await read("outbox") };
    } finally { database.close(); }
  });
}

test("desktop empty trail creates the first task and restores focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-23T12:00:00Z"));
  await openGuest(page);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const trail = page.getByRole("region", { name: "Trilha de tarefas" });
  const firstTask = trail.getByRole("button", { name: "Criar primeira tarefa" });
  await expect(trail.getByRole("heading", { name: "Uma nova trilha" })).toBeVisible();
  await expect(firstTask).toBeVisible();

  const date = page.getByRole("button", { name: "Hoje, 23 de dezembro", exact: true });
  await date.click();
  const dates = page.getByRole("dialog", { name: "Escolher dia" });
  await expect(dates.getByLabel("Dia da trilha")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(date).toBeFocused();
  await date.click();
  await dates.getByRole("button", { name: "Amanhã", exact: true }).click();
  await expect(page.getByRole("button", { name: "24 de dezembro", exact: true })).toBeFocused();
  await expect(firstTask).toBeVisible();

  await firstTask.click();
  const editor = page.getByRole("dialog", { name: "Nova tarefa" });
  await editor.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(firstTask).toBeFocused();
  await firstTask.click();
  await expect(editor.getByLabel("Dia na trilha", { exact: true })).toHaveValue("2026-12-24");
  await editor.getByLabel("Título", { exact: true }).fill("Preparar a primeira trilha");
  await editor.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(trail.getByRole("button", { name: "Preparar a primeira trilha", exact: true })).toBeVisible();
  await expect(firstTask).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nova tarefa", exact: true })).toBeFocused();
});

test("desktop_save_first_stage_without_steps and desktop_trail_date_and_future_nodes", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00Z"));
  await openGuest(page);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const create = page.getByRole("button", { name: "Nova tarefa", exact: true });
  await expect(create).toBeFocused();
  const dateTrigger = page.getByRole("button", { name: "Hoje, 18 de dezembro" });
  await dateTrigger.click();
  const dates = page.getByRole("dialog", { name: "Escolher dia" });
  await expect(dates.getByLabel("Dia da trilha")).toBeFocused();
  await dates.getByLabel("Dia da trilha").fill("2026-12-19");
  await dates.getByRole("button", { name: "Ver tarefas" }).click();
  await expect(page.getByRole("button", { name: "19 de dezembro" })).toBeFocused();
  await openTaskEditor(page);
  await expect(page.getByLabel("Dia na trilha", { exact: true })).toHaveValue("2026-12-19");
  await context.setOffline(true);
  await page.getByLabel("Título", { exact: true }).fill("Preparar a mochila");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const node = page.getByRole("button", { name: "Preparar a mochila", exact: true });
  await expect(node).toBeVisible();
  await expect(create).toBeFocused();
  await expect(page.getByText("Nenhuma microtarefa adicionada.")).toBeVisible();
  const recorded = await readLocal(page);
  expect(recorded.tasks).toMatchObject([{ trail_date: "2026-12-19", due_at: null, status: "pending" }]);
  expect(recorded.commands).toHaveLength(1);
  await openTaskEditor(page);
  await page.getByLabel("Título", { exact: true }).fill("Separar os livros amanhã");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Separar os livros amanhã" })).toBeVisible();
  await page.getByRole("button", { name: "Dia anterior" }).click();
  await expect(node).toBeHidden();
  await page.getByRole("button", { name: "Próximo dia" }).click();
  await expect(node).toHaveAttribute("aria-pressed", "false");
  await node.focus();
  await page.keyboard.press("Enter");
  await expect(node).toBeFocused();
  await expect(node).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Preparar a mochila" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Próximo dia" }).click();
  await expect(node).toBeVisible();
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    for (const title of ["Revisar PRs", "Estudar Ruby", "Organizar a mesa"]) {
      await openTaskEditor(page);
      await page.getByLabel("Título", { exact: true }).fill(title);
      await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Revisar PRs", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-p06d-route.png" });
  }
});

test("desktop_editor_back_preserves_draft, desktop_step_edits_update_total and desktop_checklist_updates_without_grants", async ({ page, context }) => {
  await holdTaskSync(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Organizar o quarto");
  await page.getByLabel("Descrição (opcional)").fill("Começar pelas roupas.");
  await page.getByLabel("Categoria (opcional)").selectOption("casa");
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  const add = page.getByRole("button", { name: "+ Adicionar microtarefa", exact: true });
  for (const [index, title, minutes] of [[1, "Juntar roupas", "5"], [2, "Guardar livros", "10"], [3, "Limpar mesa", "15"]] as const) {
    await add.click();
    await page.getByLabel(`Microtarefa ${index}`, { exact: true }).fill(title);
    await page.getByLabel(`Minutos da microtarefa ${index}`, { exact: true }).fill(minutes);
  }
  await expect(page.getByText("Total das microtarefas: 30 min")).toBeVisible();
  await page.getByRole("button", { name: "Usar total como estimativa" }).click();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(page.getByLabel("Descrição (opcional)")).toHaveValue("Começar pelas roupas.");
  await expect(page.getByLabel("Estimativa em minutos (opcional)")).toHaveValue("30");
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  const first = page.getByLabel("Microtarefa 1", { exact: true });
  await expect(first).toHaveValue("Juntar roupas");
  await first.fill(" ");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(first).toBeFocused();
  expect((await readLocal(page)).tasks).toHaveLength(0);
  await first.fill("Separar roupas");
  await page.getByRole("button", { name: "Subir microtarefa 2" }).click();
  await expect(first).toHaveValue("Guardar livros");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const edit = page.getByRole("button", { name: "Editar tarefa", exact: true });
  await edit.click();
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  await page.getByRole("button", { name: "Remover microtarefa 3" }).click();
  await expect(page.getByText("Total das microtarefas: 15 min")).toBeVisible();
  await page.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(edit).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Limpar mesa" })).toBeHidden();
  const books = page.getByRole("checkbox", { name: "Guardar livros" });
  await books.click();
  await expect(books).toBeChecked();
  await page.getByRole("checkbox", { name: "Separar roupas" }).click();
  await expect(page.getByText("Progresso: 2/2 (100%)")).toBeVisible();
  await expect(page.getByText("0 de 1 tarefas concluídas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Concluir tarefa", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Progresso: 2/2 (100%)")).toBeVisible();
  const { tasks, commands } = await readLocal(page);
  expect(tasks).toMatchObject([{ status: "pending", estimate_minutes: 30,
    subtasks: [{ title: "Guardar livros", completed: true }, { title: "Separar roupas", completed: true }] }]);
  expect(commands).toHaveLength(5);
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-p06d-actual.png" });
  }
});

test("finish task confirms open steps and shows the server reward on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Organizar a mesa");
  await page.getByLabel("Categoria (opcional)").selectOption("casa");
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar microtarefa", exact: true }).click();
  await page.getByLabel("Microtarefa 1", { exact: true }).fill("Guardar o caderno");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();

  const finish = page.getByRole("button", { name: "Concluir tarefa", exact: true });
  await expect(finish).toBeVisible();
  await finish.click();
  const confirmation = page.getByRole("dialog", { name: "Concluir mesmo com passos pendentes?" });
  await expect(confirmation.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Cancelar" }).click();
  await expect(finish).toBeFocused();
  await expect(page.getByText("0 de 1 tarefas concluídas")).toBeVisible();

  await finish.click();
  await confirmation.getByRole("button", { name: "Concluir tarefa" }).click();
  const result = page.getByRole("dialog", { name: "Missão cumprida!" });
  await expect(result.getByText("+10 XP", { exact: true })).toBeVisible();
  await expect(result.getByText("Bambu", { exact: true })).toBeVisible();
  await expect(result.getByText("1 crédito para brincar", { exact: true }).locator('[data-icon="play"]')).toBeVisible();
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-p07-completion-actual.png" });
  }
  await result.getByRole("button", { name: "Voltar à trilha" }).click();
  await expect(page.getByText("1 de 1 tarefas concluídas")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Guardar o caderno" })).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("button", { name: "Reabrir tarefa" })).toBeVisible();
});

test("reward history shows confirmed receipts from the prototype navigation", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  const rewards = page.getByRole("button", { name: "Recompensas", exact: true });
  await expect(rewards).toBeEnabled();
  await rewards.click();
  const heading = page.getByRole("heading", { name: "Recompensas", exact: true });
  await expect(heading).toBeFocused();
  await expect(page.getByText("Nenhuma recompensa recebida ainda.")).toBeVisible();
  await expect(rewards).toHaveAttribute("aria-current", "page");

  const trail = page.getByRole("button", { name: "Trilha", exact: true });
  await trail.click();
  await openTaskEditor(page);
  await page.getByLabel("Título", { exact: true }).fill("Separar os materiais");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await openTaskEditor(page);
  await page.getByLabel("Título", { exact: true }).fill("Revisar o projeto");
  await page.getByLabel("Categoria (opcional)").selectOption("projetos");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Concluir tarefa" }).click();
  await page.getByRole("dialog", { name: "Missão cumprida!" }).getByRole("button", { name: "Ver próxima tarefa" }).click();
  await expect(page.getByRole("heading", { name: "Separar os materiais" })).toBeVisible();

  await context.setOffline(true);
  await rewards.click();
  await expect(page.getByRole("alert")).toContainText("Não foi possível carregar o histórico");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  const history = page.getByRole("region", { name: "Histórico de recompensas" });
  const receipt = history.getByRole("list", { name: "Recompensas recebidas", exact: true }).getByRole("listitem");
  await expect(receipt).toHaveCount(1);
  await expect(receipt).toContainText("Revisar o projeto");
  await expect(receipt).toContainText("+10 XP");
  await expect(receipt).toContainText("Mapa");
  for (const icon of ["star", "leaf", "gift", "play"]) {
    const rewardIcon = receipt.locator(`svg[data-icon="${icon}"]`);
    await expect(rewardIcon).toBeVisible();
    await expect(rewardIcon).toHaveAttribute("aria-hidden", "true");
  }
  const creditOffset = await receipt.getByText("1 crédito para brincar", { exact: true }).evaluate(credit => {
    const text = credit.getBoundingClientRect();
    const star = credit.parentElement!.querySelector('svg[data-icon="star"]')!.getBoundingClientRect();
    return Math.abs(text.top + text.height / 2 - star.top - star.height / 2);
  });
  expect(creditOffset, "play credit should be vertically aligned with the reward icons").toBeLessThanOrEqual(1);
  await expect(page.getByText("10 XP acumulados")).toBeVisible();

  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "/tmp/opencode/questify-p07-history-actual.png" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(history).toBeVisible();
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.screenshot({ path: "/tmp/opencode/questify-p07-history-mobile-actual.png" });
  }
  await page.getByRole("button", { name: "Voltar às tarefas" }).click();
  const mobileHistory = page.getByRole("button", { name: "Histórico de recompensas" });
  await mobileHistory.click();
  await expect(receipt).toHaveCount(1);
  await page.getByRole("button", { name: "Voltar às tarefas" }).click();
  await expect(mobileHistory).toBeFocused();
});

test("mobile completion retries a lost server reply without granting again", async ({ page }) => {
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Estudar Ruby");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Estudar Ruby", exact: true }).click();
  const completionIds: string[] = [];
  let releaseRetry!: () => void;
  const retryGate = new Promise<void>(resolve => { releaseRetry = resolve; });
  await page.route("**/v1/tasks/sync", async route => {
    const events = route.request().postDataJSON().events as { type: string; event_id: string }[];
    const command = events.find(event => event.type === "task.complete");
    if (command) {
      completionIds.push(command.event_id);
      if (completionIds.length === 1) {
        const response = await route.fetch();
        expect(response.ok()).toBeTruthy();
        await route.abort();
        return;
      }
      if (command.event_id === completionIds[0]) await retryGate;
    }
    await route.continue();
  });

  await page.getByRole("button", { name: "Concluir tarefa" }).click();
  const result = page.getByRole("dialog", { name: "Tarefa concluída!" });
  await expect(page.getByRole("button", { name: "Tentar sincronizar" })).toBeEnabled();
  await expect(result).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Estudar Ruby", exact: true }).click();
  await page.getByRole("button", { name: "Tentar sincronizar" }).click();
  releaseRetry();
  await expect(result.getByText("+10 XP", { exact: true })).toBeVisible();
  expect(completionIds).toHaveLength(2);
  expect(completionIds[0]).toEqual(completionIds[1]);
  await result.getByRole("button", { name: "Voltar à trilha" }).click();
  await page.getByRole("button", { name: "Estudar Ruby", exact: true }).click();
  await page.getByRole("button", { name: "Reabrir tarefa" }).click();
  await page.getByRole("button", { name: "Voltar à tarefa" }).click();
  await page.getByRole("button", { name: "Concluir tarefa" }).click();
  await expect(result.getByText("Você já recebeu a recompensa desta tarefa.")).toBeVisible();
  const history = await page.request.get("/v1/tasks/rewards");
  expect(await history.json()).toMatchObject({ total_xp: 10, rewards: [{ task_title: "Estudar Ruby" }] });
});

test("finishing offline saves the intention without claiming a reward", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Separar os materiais");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await context.setOffline(true);

  await page.getByRole("button", { name: "Concluir tarefa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tentar sincronizar" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Missão cumprida!" })).toBeHidden();
  const local = await readLocal(page);
  expect(local.tasks).toMatchObject([{ status: "completed", sync_status: "pending" }]);
  expect(local.tasks[0]).not.toHaveProperty("reward");
  expect(local.commands).toEqual(expect.arrayContaining([expect.objectContaining({ type: "task.complete" })]));

  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Reabrir tarefa" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Missão cumprida!" })).toBeHidden();
});

test("offline_retry_survives_interruption", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.getByLabel("Título", { exact: true }).fill("Preparar a mochila");
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar microtarefa", exact: true }).click();
  await page.getByLabel("Microtarefa 1", { exact: true }).fill("Separar os livros");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const step = page.getByRole("checkbox", { name: "Separar os livros" });
  await step.click();
  await expect(step).toBeChecked();
  await page.getByRole("button", { name: "Concluir tarefa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tentar sincronizar" })).toBeVisible();
  const before = await readLocal(page);
  expect(before.commands).toHaveLength(4);
  expect(before.tasks[0]).not.toHaveProperty("reward");
  await page.reload();
  await expect(page.getByRole("button", { name: "Tentar sincronizar" })).toBeVisible();
  expect(await readLocal(page)).toEqual(before);

  const completionIds: string[] = [];
  await page.route("**/v1/tasks/sync", async route => {
    const events = route.request().postDataJSON().events as { type: string; event_id: string }[];
    const completion = events.find(event => event.type === "task.complete");
    if (completion) {
      completionIds.push(completion.event_id);
      if (completionIds.length === 1) {
        const response = await route.fetch();
        expect(response.ok()).toBeTruthy();
        await route.abort();
        return;
      }
    }
    await route.continue();
  });
  await context.setOffline(false);
  await expect.poll(() => completionIds.length).toBeGreaterThanOrEqual(2);
  expect(new Set(completionIds).size).toBe(1);
  await expect(page.getByRole("button", { name: "Reabrir tarefa" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Missão cumprida!" })).toBeHidden();
  const history = await page.request.get("/v1/tasks/rewards");
  expect(await history.json()).toMatchObject({ total_xp: 10, rewards: [{ task_title: "Preparar a mochila" }] });
  expect((await readLocal(page)).commands).toHaveLength(0);
});

test("two_clients_converge on one offline task completion and reward", async ({ page, context, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Organizar a estante");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Organizar a estante" });
  await expect(panel.getByText("Sincronizada", { exact: true })).toBeVisible();
  const peerContext = await browser.newContext({ storageState: await context.storageState(), viewport: { width: 390, height: 844 } });
  try {
    const peer = await peerContext.newPage();
    await peer.goto(page.url());
    const peerTask = peer.getByRole("button", { name: "Organizar a estante", exact: true });
    await peerTask.click();
    await expect(peer.getByText("Sincronizada", { exact: true })).toBeVisible();
    if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
      await peer.screenshot({ path: "/tmp/opencode/questify-p08-synced-mobile.png" });
    }
    await Promise.all([context.setOffline(true), peerContext.setOffline(true)]);
    await Promise.all([page, peer].map(async client => {
      await client.getByRole("button", { name: "Concluir tarefa", exact: true }).click();
      await expect(client.getByRole("button", { name: "Tentar sincronizar" })).toBeVisible();
      expect((await readLocal(client)).tasks[0].reward).toBeUndefined();
    }));
    const [first, second] = await Promise.all([page, peer].map(async client => (await readLocal(client)).commands[0]));
    expect(first.event_id).not.toEqual(second.event_id);
    expect(first.entity_id).toEqual(second.entity_id);

    if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
      await page.screenshot({ path: "/tmp/opencode/questify-p08-pending-desktop.png" });
      await peer.screenshot({ path: "/tmp/opencode/questify-p08-pending-mobile.png" });
    }
    await Promise.all([context.setOffline(false), peerContext.setOffline(false)]);
    const settled = await Promise.all([page, peer].map(async client => {
      await expect(client.getByRole("button", { name: "Reabrir tarefa" })).toBeVisible();
      const local = await readLocal(client);
      expect(local.commands).toHaveLength(0);
      return local.tasks[0];
    }));
    expect(settled[0]).toMatchObject({ status: "completed", sync_status: "synced", version: 1, reward: { xp: 10 } });
    expect(settled[1]).toMatchObject({ status: "completed", sync_status: "synced", version: 1, reward: settled[0].reward });
    const history = await (await page.request.get("/v1/tasks/rewards")).json();
    expect(history.total_xp).toBe(10);
    expect(history.rewards).toHaveLength(1);
  } finally {
    await peerContext.close();
  }
});

test("sync retry and conflict states keep the local edit visible", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let allowSync = false;
  await context.route("**/v1/tasks/sync", route => allowSync
    ? route.continue()
    : route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }));
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Revisar o roteiro");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const sync = page.getByRole("region", { name: "Sincronização de tarefas" });
  await expect(sync).toContainText("Não foi possível sincronizar agora.");
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.screenshot({ path: "/tmp/opencode/questify-p08-retry-desktop.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "/tmp/opencode/questify-p08-retry-mobile.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  allowSync = true;
  await sync.getByRole("button", { name: "Tentar novamente" }).click();
  const details = page.getByRole("complementary", { name: "Revisar o roteiro" });
  await expect(details.getByText("Sincronizada", { exact: true })).toBeVisible();
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.screenshot({ path: "/tmp/opencode/questify-p08-synced-desktop.png" });
  }

  const [baseline] = (await readLocal(page)).tasks;
  await context.setOffline(true);
  await page.getByRole("button", { name: "Editar tarefa" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Minha edição local");
  await page.getByRole("button", { name: "Microtarefas", exact: true }).click();
  await page.getByRole("button", { name: "+ Adicionar microtarefa", exact: true }).click();
  await page.getByLabel("Microtarefa 1", { exact: true }).fill("Passo que depende da edição");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  const identity = await (await page.request.get("/v1/bootstrap")).json();
  const changed = await page.request.patch(`/v1/tasks/${baseline.id}`, {
    headers: { "X-CSRF-Token": identity.csrf_token }, data: { title: "Edição do servidor", expected_version: baseline.version }
  });
  expect(changed.status()).toBe(200);
  await context.setOffline(false);
  await expect(page.getByText("Conflito de sincronização. Suas alterações foram preservadas.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Minha edição local" })).toBeVisible();
  await expect(sync.getByRole("button", { name: "Tentar novamente" })).toBeHidden();
  await expect(sync).not.toContainText("Há alterações aguardando sincronização.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Minha edição local" })).toBeVisible();
  await expect(page.getByText("Conflito de sincronização. Suas alterações foram preservadas.", { exact: true })).toBeVisible();
  const { commands } = await readLocal(page);
  expect(commands).toHaveLength(2);
  expect(commands).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "task.edit", state: "conflict" }),
    expect.objectContaining({ type: "task.subtasks.replace", state: "pending" })
  ]));
  if (process.env.QUESTIFY_VISUAL_CAPTURE === "1") {
    await page.screenshot({ path: "/tmp/opencode/questify-p08-conflict-desktop.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Minha edição local", exact: true }).click();
    await page.screenshot({ path: "/tmp/opencode/questify-p08-conflict-mobile.png" });
  }
});

test("desktop_day_filters_empty_is_read_only and archived tasks can be restored", async ({ page, context }) => {
  await holdTaskSync(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Separar papéis");
  await page.getByLabel("Categoria (opcional)").selectOption("casa");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  const item = page.getByRole("button", { name: "Separar papéis", exact: true });
  await expect(item).toBeVisible();
  const before = await readLocal(page);
  await openTaskFilters(page);
  await page.getByLabel("Buscar tarefas").fill("papeis");
  await page.getByLabel("Filtrar por categoria").selectOption("estudo");
  await expect(page.getByText("Nenhuma tarefa encontrada")).toBeVisible();
  await page.getByLabel("Filtrar por categoria").selectOption("casa");
  await expect(item).toBeVisible();
  await page.getByLabel("Filtrar por situação").selectOption("completed");
  await expect(item).toBeHidden();
  await page.getByLabel("Filtrar por situação").selectOption("pending");
  await expect(item).toBeVisible();
  expect(await readLocal(page)).toEqual(before);
  const options = page.getByRole("button", { name: "Mais opções", exact: true });
  await options.click();
  const optionsDialog = page.getByRole("dialog", { name: "Opções da tarefa" });
  await expect(optionsDialog).toBeVisible();
  const modalOffset = await optionsDialog.evaluate(dialog => {
    const { x, y, width, height } = dialog.getBoundingClientRect();
    return Math.max(
      Math.abs(x + width / 2 - document.documentElement.clientWidth / 2),
      Math.abs(y + height / 2 - document.documentElement.clientHeight / 2)
    );
  });
  expect(modalOffset, "task options should be centered in the viewport").toBeLessThanOrEqual(2);
  await page.keyboard.press("Escape");
  await expect(options).toBeFocused();
  await options.click();
  await page.getByRole("button", { name: "Arquivar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Arquivar", exact: true }).click();
  await expect(item).toBeHidden();
  await page.getByLabel("Filtrar por situação").selectOption("archived");
  await expect(item).toBeVisible();
  await options.click();
  await page.getByRole("button", { name: "Restaurar tarefa", exact: true }).click();
  await page.getByRole("button", { name: "Restaurar", exact: true }).click();
  await expect(item).toBeHidden();
  await page.getByLabel("Filtrar por situação").selectOption("active");
  await expect(item).toBeVisible();
});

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
  await openTaskSubtasks(task);
  if (!(await task.getByRole("form", { name: "Nova microtarefa" }).isVisible())) {
    await task.getByRole("button", { name: "+ Adicionar microtarefa", exact: true }).click();
  }
  await task.getByLabel("Título da microtarefa").fill(title);
  if (estimate) await task.getByLabel("Estimativa da microtarefa em minutos").fill(estimate);
  await task.getByRole("button", { name: "Adicionar microtarefa", exact: true }).click();
  await expect(task.getByRole("checkbox", { name: title, exact: true })).toBeVisible();
}

test("one_of_four_keeps_parent_pending", async ({ page, context }) => {
  await holdTaskSync(context);
  const task = await saveTaskForSubtasks(page);
  for (const title of ["Pratos", "Copos", "Talheres", "Panelas"]) await addSubtask(task, title);
  const otherTab = await context.newPage();
  await otherTab.goto("/");
  const otherTask = otherTab.locator("[data-task-id]").filter({ hasText: "Organizar a cozinha" });
  await openTaskSubtasks(otherTask);
  await expect(otherTask).toContainText("0/4 (0%)");

  const cups = task.getByRole("checkbox", { name: "Copos", exact: true });
  await cups.click();
  await expect(cups).toBeChecked();
  await expect(task).toContainText("1/4 (25%)");
  await expect(otherTask).toContainText("1/4 (25%)");
  await expect(otherTask.getByRole("checkbox", { name: "Copos", exact: true })).toBeChecked();
  const { tasks, commands } = await readLocal(page);
  expect(tasks).toEqual([expect.objectContaining({ status: "pending" })]);
  expect(commands).toHaveLength(6);
  expect(commands).toEqual(expect.arrayContaining([expect.objectContaining({ type: "task.create" })]));
  expect(commands.filter(command => command.type === "task.subtasks.replace")).toHaveLength(5);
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
  await openTaskSubtasks(task);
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
  await backToTaskList(page);
  await openTaskEditor(page);
  for (const title of ["Ler um capítulo", "Guardar os livros"]) {
    await page.getByLabel("Título", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
  const completed = page.locator("[data-task-id]").filter({ hasText: "Guardar os livros" });
  await openTaskDetails(completed);
  await completed.getByRole("button", { name: "Concluir tarefa" }).click();
  await page.getByRole("dialog", { name: "Tarefa concluída!" }).getByRole("button", { name: "Voltar à trilha" }).click();
  await page.reload();
  const list = page.getByRole("list", { name: "Tarefas salvas" });
  const trail = page.getByRole("list", { name: "Trilha de tarefas" });
  await expect(completed).toContainText("Concluída");
  await expect(task).toContainText("Atrasada");
  const summaries = (view: Locator) => view.locator("[data-task-id]").evaluateAll(cards =>
    cards.map(card => ({ id: card.getAttribute("data-task-id"), text: (card as HTMLElement).innerText }))
  );
  const expected = await summaries(list);
  expect(expected).toHaveLength(3);
  await page.getByRole("button", { name: "Trilha", exact: true }).click();
  expect(await summaries(trail)).toEqual(expected);
  await openTaskSubtasks(task);
  await expect(task.getByText("Progresso: 0/1 (0%)", { exact: true })).toBeVisible();
  await backToTaskList(page);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  expect(await summaries(list)).toEqual(expected);
});

test("filters_next_action_reachable", async ({ page }) => {
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  await backToTaskList(page);
  await openTaskEditor(page);
  await page.getByLabel("Título", { exact: true }).fill("Ler um capítulo");
  await page.getByLabel("Categoria (opcional)", { exact: true }).selectOption("estudo");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ler um capítulo" })).toBeVisible();
  await openTaskFilters(page);
  await page.getByLabel("Filtrar por categoria").selectOption("other");
  await expect(page.getByRole("heading", { name: "Ler um capítulo" })).toHaveCount(0);
  await page.getByLabel("Buscar tarefas").fill("COZINHA");
  await page.getByRole("button", { name: "Trilha", exact: true }).click();
  await page.getByRole("button", { name: "Próxima pequena ação" }).click();
  await expect(task.getByRole("checkbox", { name: "Copos" })).toBeFocused();
  await backToTaskList(page);
  await page.getByLabel("Buscar tarefas").fill("sem resultados");
  await expect(task).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Próxima pequena ação" })).toHaveCount(0);
});

test("destructive_cancel_preserves_task", async ({ page, context }) => {
  await holdTaskSync(context);
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  await page.getByRole("button", { name: "Voltar aos detalhes" }).click();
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
  await openTaskDetails(task);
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
  await openTaskFilters(page);
  await page.getByLabel("Filtrar por situação").selectOption("archived");
  await expect(task).toContainText("Cozinha e louças");
  await expect(task).toContainText("Arquivada");
  await openTaskSubtasks(task);
  await expect(task).toContainText("Copos");
  await page.getByRole("button", { name: "Voltar aos detalhes" }).click();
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

test("cancel_confirmation_is_noop", async ({ page, context }) => {
  await holdTaskSync(context);
  const task = await saveTaskForSubtasks(page);
  await addSubtask(task, "Copos");
  const before = await readLocal(page);
  const opener = task.getByRole("button", { name: "Concluir tarefa", exact: true });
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

test("rapid_save_creates_one_task_and_one_intention", async ({ page, context }) => {
  await holdTaskSync(context);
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
    await expect(page.getByText("Armazenamento local indisponível. Não foi possível abrir suas tarefas.")).toBeVisible();
    await expect(page.getByRole("form", { name: "Nova tarefa" })).toHaveCount(0);
  });
}

test("cross_tab_invalidation_clears_private_form_and_list_without_deleting", async ({ page, context }) => {
  await holdTaskSync(context);
  await openGuest(page);
  await page.getByLabel("Título", { exact: true }).fill("Privada");
  await page.getByRole("button", { name: "Salvar tarefa", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tarefas salvas" }).getByRole("listitem")).toHaveCount(1);
  const saved = await readLocal(page);
  await page.getByLabel("Título", { exact: true }).fill("Rascunho privado");
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("button", { name: "+ Criar tarefa" })).toBeVisible();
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
  await openTaskEditor(page);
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
  await holdTaskSync(context);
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
  await other.getByRole("button", { name: "Perfil", exact: true }).click();
  await other.getByRole("dialog", { name: "Sua sessão" }).getByRole("button", { name: "Sair", exact: true }).click();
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
  await holdTaskSync(context);
  await openGuest(page);
  const other = await context.newPage();
  await other.goto("/");
  await openTaskEditor(other);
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
  await page.getByRole("button", { name: "Perfil", exact: true }).click();
  await page.getByRole("dialog", { name: "Sua sessão" }).getByRole("button", { name: "Sair", exact: true }).click();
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
  await openTaskEditor(page);
  const title = page.getByLabel("Título", { exact: true });
  await title.focus();
  const fields = ["Categoria (opcional)", "Prioridade (opcional)", "Dia na trilha"];
  for (const name of fields) {
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(name, { exact: true })).toBeFocused();
  }
  const deadline = page.getByLabel("Prazo (opcional)", { exact: true });
  // A native date control can expose separate Tab stops for date segments and its picker icon.
  for (let stop = 0; stop < 5 && !(await deadline.evaluate(node => node === document.activeElement)); stop++) {
    await page.keyboard.press("Tab");
  }
  await expect(deadline).toBeFocused();
  await page.getByLabel("Estimativa em minutos (opcional)").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Fuso horário do prazo")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Descrição (opcional)")).toBeFocused();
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
  await expect(page.getByRole("button", { name: "+ Criar tarefa" })).toBeVisible();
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
