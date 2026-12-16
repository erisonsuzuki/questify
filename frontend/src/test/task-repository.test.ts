import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Dexie from "dexie";
import {
  BoundaryDatabase, boundaryDatabase as db, beginLocalGuest, beginGuest, currentScope,
  refreshIdentity, restoreLocalScope, logoutEmptyFoundation
} from "../boundary";
import { createTask, listTasks } from "../features/tasks/repository";
import type { TaskAttributes } from "../features/tasks/attributes";

const input = (): TaskAttributes => ({
  title: "Lavar a louça", description: "Copos", category: "casa",
  due_at: "2026-11-01T21:00:00.000Z", time_zone: "America/Sao_Paulo", estimate_minutes: 15, priority: "media"
});
let namespace = "";
const ownedNamespaces = new Set<string>();
let originalLocks: PropertyDescriptor | undefined;

beforeEach(async () => {
  originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: async (_name: string, callback: () => Promise<unknown>) => callback() }
  });
  const id = crypto.randomUUID();
  namespace = `user:${id}`;
  ownedNamespaces.add(namespace);
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
    user: { id, namespace, kind: "guest" },
    capabilities: { online_authority: true, verified_account: false }, csrf_token: "synthetic-csrf"
  }), { headers: { "Content-Type": "application/json" } }));
  await refreshIdentity();
});

afterEach(async () => {
  const activeNamespace = currentScope()?.namespace;
  globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  if (activeNamespace) await vi.waitFor(async () => expect((await db.namespaces.get(activeNamespace))?.sealed).toBe(true));
  for (const owned of ownedNamespaces) {
    await db.tasks.where("namespace").equals(owned).delete();
    await db.outbox.where("namespace").equals(owned).delete();
    await db.namespaces.delete(owned);
  }
  const pointer = await db.metadata.get("last-scope");
  if (pointer && ownedNamespaces.has(pointer.namespace)) await db.metadata.delete("last-scope");
  ownedNamespaces.clear();
  vi.restoreAllMocks();
  if (originalLocks) Object.defineProperty(navigator, "locks", originalLocks);
  else Reflect.deleteProperty(navigator, "locks");
});

it("valid_task_survives_reload_repository", async () => {
  const task = await createTask(input());
  const observer = new BoundaryDatabase();
  try {
    expect(await observer.tasks.get([namespace, task.id])).toMatchObject(input());
    const commands = await observer.outbox.where("namespace").equals(namespace).toArray();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ entity_id: task.id, type: "task.create", expected_version: 0, payload: input() });
  } finally { observer.close(); }
});

it("invalid_title_writes_nothing", async () => {
  for (const title of ["", "   ", "\u00a0", "x".repeat(121)]) {
    await expect(createTask({ ...input(), title })).rejects.toThrow("título");
    expect(await db.tasks.where("namespace").equals(namespace).count()).toBe(0);
    expect(await db.outbox.where("namespace").equals(namespace).count()).toBe(0);
  }
});

it("outbox_failure_rolls_back_projection", async () => {
  vi.spyOn(db.outbox, "add").mockRejectedValueOnce(new Error("synthetic storage failure"));
  await expect(createTask(input())).rejects.toThrow("synthetic storage failure");
  expect(await db.tasks.where("namespace").equals(namespace).count()).toBe(0);
  expect(await db.outbox.where("namespace").equals(namespace).count()).toBe(0);
});

it("pending_work_prevents_logout_and_sealing_hides_without_deleting", async () => {
  const task = await createTask(input());
  await expect(logoutEmptyFoundation()).rejects.toThrow("pending_work_handoff_required");
  expect(currentScope()?.namespace).toBe(namespace);
  globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  expect(await listTasks()).toEqual([]);
  await expect(createTask(input())).rejects.toThrow("task_scope_required");
  expect(await db.tasks.get([namespace, task.id])).toBeDefined();
});

it("sealed_scope_cannot_be_restored", async () => {
  await createTask(input());
  globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  expect(await restoreLocalScope()).toBeNull();
  expect(await db.tasks.where("namespace").equals(namespace).count()).toBe(1);
});

it("local_guest_commands_do_not_forge_a_server_user", async () => {
  globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  await vi.waitFor(async () => expect((await db.namespaces.get(namespace))?.sealed).toBe(true));
  const local = await beginLocalGuest();
  ownedNamespaces.add(local.namespace);
  expect(local.namespace).toMatch(/^local:/);
  expect(local.user_id).toBeNull();
  expect(currentScope()).toEqual(local);
  const task = await createTask(input());
  const commands = await db.outbox.where("namespace").equals(local.namespace).toArray();
  expect(commands[0]).toMatchObject({ user_id: null, entity_id: task.id });
  vi.mocked(fetch).mockClear();
  await expect(beginGuest()).rejects.toThrow("local_guest_binding_requires_sync");
  expect(fetch).not.toHaveBeenCalled();
  expect(await listTasks()).toHaveLength(1);
});

it("online_scope_persists_without_credentials_for_offline_resume", async () => {
  expect((await db.namespaces.get(namespace))?.scope).toEqual(currentScope());
  expect(await db.metadata.get("last-scope")).toEqual({ key: "last-scope", namespace });
  expect(JSON.stringify(await db.namespaces.get(namespace))).not.toContain("csrf_token");
});

it("another_user_never_receives_the_previous_projection", async () => {
  const task = await createTask(input());
  const id = crypto.randomUUID();
  const nextNamespace = `user:${id}`;
  ownedNamespaces.add(nextNamespace);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
    user: { id, namespace: nextNamespace, kind: "guest" },
    capabilities: { online_authority: true, verified_account: false }, csrf_token: "synthetic-csrf"
  }), { headers: { "Content-Type": "application/json" } }));
  await refreshIdentity();
  expect(await listTasks()).toEqual([]);
  expect(await db.tasks.get([namespace, task.id])).toBeDefined();
});

it("version_one_namespaces_survive_upgrade_without_unsealing", async () => {
  const name = `p04-upgrade-${crypto.randomUUID()}`;
  const legacy = new Dexie(name);
  legacy.version(1).stores({ namespaces: "&namespace" });
  await legacy.table("namespaces").put({ namespace, sealed: true });
  legacy.close();
  const upgraded = new BoundaryDatabase(name);
  try {
    expect(await upgraded.namespaces.get(namespace)).toEqual({ namespace, sealed: true });
    expect(await upgraded.tasks.count()).toBe(0);
    expect(await upgraded.outbox.count()).toBe(0);
  } finally { await upgraded.delete(); }
});

it("invalidation_aborts_a_task_and_its_intention", async () => {
  let entered!: () => void;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const reached = new Promise<void>(resolve => { entered = resolve; });
  const original = db.outbox.add.bind(db.outbox);
  vi.spyOn(db.outbox, "add").mockImplementationOnce((value, key) => {
    return original(value, key).then(result => {
      entered();
      return Dexie.Promise.resolve(held).then(() => result);
    });
  });
  const saving = createTask(input());
  const outcome = saving.then(() => null, (error: unknown) => error);
  try {
    await reached;
    globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  } finally { release(); }
  expect(await outcome).toBeInstanceOf(Error);
  expect(await db.tasks.where("namespace").equals(namespace).count()).toBe(0);
  expect(await db.outbox.where("namespace").equals(namespace).count()).toBe(0);
});

it("invalidation_during_local_guest_creation_cannot_leave_a_restorable_scope", async () => {
  globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  await vi.waitFor(async () => expect((await db.namespaces.get(namespace))?.sealed).toBe(true));
  let entered!: () => void;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const reached = new Promise<void>(resolve => { entered = resolve; });
  const original = db.metadata.put.bind(db.metadata);
  vi.spyOn(db.metadata, "put").mockImplementationOnce((value, key) => {
    ownedNamespaces.add(value.namespace);
    return original(value, key).then(result => {
      entered();
      return Dexie.Promise.resolve(held).then(() => result);
    });
  });
  const creating = beginLocalGuest();
  const outcome = creating.then(() => null, (error: unknown) => error);
  try {
    await reached;
    globalThis.dispatchEvent(new StorageEvent("storage", { key: "questify-identity-invalidated" }));
  } finally { release(); }
  expect(await outcome).toBeInstanceOf(Error);
  expect(currentScope()).toBeNull();
  expect(await restoreLocalScope()).toBeNull();
  for (const candidate of ownedNamespaces) {
    if (candidate.startsWith("local:")) expect((await db.namespaces.get(candidate))?.sealed).not.toBe(false);
  }
});

it("missing_locks_reject_mutation_and_restore_without_writing", async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: undefined });
  await expect(createTask(input())).rejects.toThrow("identity_lock_unavailable");
  await expect(restoreLocalScope()).rejects.toThrow("identity_lock_unavailable");
  expect(await db.tasks.where("namespace").equals(namespace).count()).toBe(0);
  expect(await db.outbox.where("namespace").equals(namespace).count()).toBe(0);
});
