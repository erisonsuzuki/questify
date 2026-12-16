import Dexie, { type Table } from "dexie";
import { api, bootstrap } from "./api";
import type { Bootstrap } from "./identity";
import type { LocalTask, TaskIntention } from "./features/tasks/attributes";

export interface DurableScope {
  namespace: string;
  user_id: string | null;
  kind: "guest" | "account" | "local";
}

interface NamespaceRow {
  namespace: string;
  sealed: boolean;
  scope?: DurableScope;
}

interface LocalMetadata { key: string; namespace: string; }

export class BoundaryDatabase extends Dexie {
  namespaces!: Table<NamespaceRow, string>;
  tasks!: Table<LocalTask, [string, string]>;
  outbox!: Table<TaskIntention, string>;
  metadata!: Table<LocalMetadata, string>;

  constructor(name = "questify-boundary") {
    super(name);
    this.version(1).stores({ namespaces: "&namespace" });
    this.version(2).stores({
      namespaces: "&namespace", tasks: "[namespace+id], namespace, [namespace+created_at]",
      outbox: "&event_id, namespace, [namespace+state]", metadata: "&key"
    });
  }
}

export interface PendingWorkAdapter {
  count(namespace: string): Promise<number>;
}

export const boundaryDatabase = new BoundaryDatabase();
const db = boundaryDatabase;
const adapters = new Set<PendingWorkAdapter>();
let active: Bootstrap | null = null;
let scope: DurableScope | null = null;
let generation = 0;
let namespaceWrites: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("questify-identity");

export function currentScope(): DurableScope | null {
  return scope ? { ...scope } : null;
}

export async function identityLock<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error("identity_lock_unavailable");
  return navigator.locks.request("questify-identity", work);
}

export async function restoreLocalScope(): Promise<DurableScope | null> {
  return identityLock(async () => {
    if (scope) return currentScope();
    const expected = generation;
    await namespaceWrites;
    requireGeneration(expected);
    const pointer = await db.metadata.get("last-scope");
    const row = pointer ? await db.namespaces.get(pointer.namespace) : undefined;
    requireGeneration(expected);
    if (!row?.scope || row.sealed) return null;
    scope = { ...row.scope };
    listeners.forEach(listener => listener());
    return currentScope();
  });
}

export async function beginLocalGuest(): Promise<DurableScope> {
  return identityLock(async () => {
    if (scope) return { ...scope };
    const expected = generation;
    await namespaceWrites;
    requireGeneration(expected);
    const candidate: DurableScope = {
      namespace: `local:${crypto.randomUUID()}`, user_id: null, kind: "local"
    };
    await db.transaction("rw", db.namespaces, db.metadata, async transaction => {
      const stop = observeIdentity(() => { if (!acceptGeneration(expected)) transaction.abort(); });
      try {
        await db.namespaces.put({ namespace: candidate.namespace, sealed: false, scope: candidate });
        await db.metadata.put({ key: "last-scope", namespace: candidate.namespace });
        requireGeneration(expected);
      } finally { stop(); }
    });
    if (!acceptGeneration(expected)) {
      await persistNamespaces(async () => {
        await db.namespaces.put({ namespace: candidate.namespace, sealed: true });
      });
      requireGeneration(expected);
    }
    scope = candidate;
    listeners.forEach(listener => listener());
    return { ...candidate };
  });
}

export function registerPendingWorkAdapter(adapter: PendingWorkAdapter): () => void {
  adapters.add(adapter);
  return () => adapters.delete(adapter);
}

export function identityGeneration(): number {
  return generation;
}

export function acceptGeneration(value: number): boolean {
  return value === generation;
}

export function observeIdentity(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function persistNamespaces(write: () => Promise<void>): Promise<void> {
  const result = namespaceWrites.then(write);
  namespaceWrites = result.catch(() => undefined);
  return result;
}

function requireGeneration(expected: number): void {
  if (expected !== generation) throw new Error("stale_identity_response");
}

async function seal(): Promise<void> {
  generation += 1;
  const namespace = scope?.namespace ?? active?.user?.namespace;
  active = null;
  scope = null;
  listeners.forEach(listener => listener());
  if (namespace) {
    await persistNamespaces(async () => { await db.namespaces.put({ namespace, sealed: true }); });
  }
}

async function activate(value: Bootstrap, expected: number): Promise<number> {
  requireGeneration(expected);
  const oldNamespace = scope?.namespace ?? active?.user?.namespace;
  const nextNamespace = value.user?.namespace;
  if (oldNamespace !== nextNamespace) {
    expected += 1;
    await seal();
    requireGeneration(expected);
  }
  const nextScope: DurableScope | null = value.user ? {
    namespace: value.user.namespace, user_id: value.user.id, kind: value.user.kind
  } : null;
  await persistNamespaces(async () => {
    requireGeneration(expected);
    if (nextNamespace && nextScope) {
      await db.namespaces.put({ namespace: nextNamespace, sealed: false, scope: nextScope });
      if (expected !== generation) {
        // Finish stale-write compensation before a newer activation may persist.
        await db.namespaces.put({ namespace: nextNamespace, sealed: true });
        requireGeneration(expected);
      }
      await db.metadata.put({ key: "last-scope", namespace: nextNamespace });
      if (expected !== generation) {
        await db.namespaces.put({ namespace: nextNamespace, sealed: true });
        requireGeneration(expected);
      }
    }
    active = value;
    scope = nextScope;
    listeners.forEach(listener => listener());
    requireGeneration(expected);
  });
  return expected;
}

export async function refreshIdentity(): Promise<Bootstrap> {
  const captured = generation;
  const value = await bootstrap();
  return identityLock(async () => {
    requireGeneration(captured);
    if (scope?.kind === "local" && value.user === null) return value;
    const activated = await activate(value, captured);
    requireGeneration(activated);
    return value;
  });
}

export async function beginGuest(): Promise<Bootstrap> {
  const captured = generation;
  await identityLock(async () => {
    requireGeneration(captured);
    if (scope?.kind === "local") throw new Error("local_guest_binding_requires_sync");
    await api<Bootstrap>("/v1/guest", "POST", {});
    requireGeneration(captured);
  });
  return refreshIdentity();
}

export async function logoutEmptyFoundation(): Promise<void> {
  if (!navigator.onLine) throw new Error("offline_handoff_required");
  await identityLock(async () => {
    const namespace = scope?.namespace ?? active?.user?.namespace;
    if (namespace) {
      const counts = await Promise.all([...adapters].map(adapter => adapter.count(namespace)));
      if (counts.some(count => count !== 0)) throw new Error("pending_work_handoff_required");
    }
    if (scope?.kind !== "local") await api("/v1/session", "DELETE", {});
    await seal();
    const marker = crypto.randomUUID();
    localStorage.setItem("questify-identity-invalidated", marker);
    channel?.postMessage(marker);
  });
}

channel?.addEventListener("message", () => { void seal(); });
globalThis.addEventListener("storage", event => {
  if (event.key === "questify-identity-invalidated") void seal();
});
