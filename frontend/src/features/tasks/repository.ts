import { liveQuery } from "dexie";
import {
  boundaryDatabase as db, currentScope, identityLock, identityGeneration,
  acceptGeneration, observeIdentity, registerPendingWorkAdapter, type DurableScope
} from "../../boundary";
import { validateTask, type LocalTask, type TaskAttributes, type TaskIntention } from "./attributes";

registerPendingWorkAdapter({
  count: namespace => db.outbox.where("namespace").equals(namespace).count()
});

function sameScope(expected: DurableScope): boolean {
  const current = currentScope();
  return current?.namespace === expected.namespace && current.user_id === expected.user_id;
}

export async function createTask(input: TaskAttributes): Promise<LocalTask> {
  const attributes = validateTask(input);
  const captured = currentScope();
  if (!captured) throw new Error("task_scope_required");
  const generation = identityGeneration();
  return identityLock(async () => {
    if (!sameScope(captured) || !acceptGeneration(generation)) throw new Error("stale_identity_response");
    const task: LocalTask = {
      ...attributes, id: crypto.randomUUID(), namespace: captured.namespace,
      status: "pending", version: 0, created_at: new Date().toISOString(), sync_status: "pending"
    };
    const intention: TaskIntention = {
      schema_version: 1, event_id: crypto.randomUUID(), namespace: captured.namespace,
      user_id: captured.user_id, type: "task.create", entity_id: task.id,
      occurred_at: task.created_at, expected_version: 0, payload: attributes, state: "pending"
    };
    await db.transaction("rw", db.namespaces, db.tasks, db.outbox, async transaction => {
      const stop = observeIdentity(() => {
        if (!acceptGeneration(generation) || !sameScope(captured)) transaction.abort();
      });
      try {
        const row = await db.namespaces.get(captured.namespace);
        if (row?.sealed !== false || !sameScope(captured) || !acceptGeneration(generation)) {
          throw new Error("sealed_namespace");
        }
        await db.tasks.add(task);
        await db.outbox.add(intention);
        if (!sameScope(captured) || !acceptGeneration(generation)) transaction.abort();
      } finally { stop(); }
    });
    if (!sameScope(captured) || !acceptGeneration(generation)) throw new Error("stale_identity_response");
    return task;
  });
}

export async function listTasks(): Promise<LocalTask[]> {
  const captured = currentScope();
  if (!captured) return [];
  const generation = identityGeneration();
  return identityLock(async () => {
    const row = await db.namespaces.get(captured.namespace);
    if (row?.sealed !== false || !sameScope(captured) || !acceptGeneration(generation)) return [];
    const tasks = await db.tasks.where("namespace").equals(captured.namespace).sortBy("created_at");
    if (!sameScope(captured) || !acceptGeneration(generation)) return [];
    return tasks;
  });
}

export function observeTasks(next: (tasks: LocalTask[]) => void, failed: () => void): () => void {
  let live = true;
  let sequence = 0;
  const refresh = () => {
    const request = ++sequence;
    void listTasks().then(tasks => {
      if (live && request === sequence) next(tasks);
    }).catch(() => { if (live && request === sequence) failed(); });
  };
  const subscription = liveQuery(() => db.tasks.count()).subscribe({ next: refresh, error: failed });
  const stop = observeIdentity(() => { sequence += 1; next([]); refresh(); });
  refresh();
  return () => { live = false; sequence += 1; subscription.unsubscribe(); stop(); };
}
