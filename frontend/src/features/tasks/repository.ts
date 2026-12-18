import { liveQuery } from "dexie";
import {
  boundaryDatabase as db, currentScope, identityLock, identityGeneration,
  acceptGeneration, observeIdentity, registerPendingWorkAdapter, type DurableScope
} from "../../boundary";
import {
  validateEstimate, validateTask, validateTitle,
  type LocalTask, type Subtask, type TaskAttributes, type TaskIntention
} from "./attributes";

registerPendingWorkAdapter({
  count: namespace => db.outbox.where("namespace").equals(namespace).count()
});

function sameScope(expected: DurableScope): boolean {
  const current = currentScope();
  return current?.namespace === expected.namespace && current.user_id === expected.user_id;
}

async function writeTask<T>(write: (scope: DurableScope) => Promise<T>): Promise<T> {
  const captured = currentScope();
  if (!captured) throw new Error("task_scope_required");
  const generation = identityGeneration();
  return identityLock(async () => {
    if (!sameScope(captured) || !acceptGeneration(generation)) throw new Error("stale_identity_response");
    const result = await db.transaction("rw", db.namespaces, db.tasks, db.outbox, async transaction => {
      const stop = observeIdentity(() => {
        if (!acceptGeneration(generation) || !sameScope(captured)) transaction.abort();
      });
      try {
        const row = await db.namespaces.get(captured.namespace);
        if (row?.sealed !== false || !sameScope(captured) || !acceptGeneration(generation)) {
          throw new Error("sealed_namespace");
        }
        const result = await write(captured);
        if (!sameScope(captured) || !acceptGeneration(generation)) transaction.abort();
        return result;
      } finally { stop(); }
    });
    if (!sameScope(captured) || !acceptGeneration(generation)) throw new Error("stale_identity_response");
    return result;
  });
}

export async function createTask(input: TaskAttributes): Promise<LocalTask> {
  const attributes = validateTask(input);
  return writeTask(async captured => {
    const task: LocalTask = {
      ...attributes, id: crypto.randomUUID(), namespace: captured.namespace,
      status: "pending", version: 0, created_at: new Date().toISOString(), sync_status: "pending"
    };
    const intention: TaskIntention = {
      schema_version: 1, event_id: crypto.randomUUID(), namespace: captured.namespace,
      user_id: captured.user_id, type: "task.create", entity_id: task.id,
      occurred_at: task.created_at, expected_version: 0, payload: attributes, state: "pending"
    };
    await db.tasks.add(task);
    await db.outbox.add(intention);
    return task;
  });
}

async function loadTask(key: [string, string], expectedVersion?: number): Promise<LocalTask> {
  const task = await db.tasks.get(key);
  if (!task) throw new Error("task_not_found");
  if (expectedVersion !== undefined && task.version !== expectedVersion) throw new Error("stale_task_version");
  return task;
}

export async function editTask(taskId: string, expectedVersion: number, input: TaskAttributes): Promise<void> {
  const attributes = validateTask(input);
  return writeTask(async scope => {
    const task = await loadTask([scope.namespace, taskId], expectedVersion);
    if (task.archived_at) throw new Error("task_archived");
    const fields = Object.keys(attributes) as (keyof TaskAttributes)[];
    if (fields.every(field => task[field] === attributes[field])) return;
    await db.tasks.put({ ...task, ...attributes, version: task.version + 1 });
    await db.outbox.add({
      schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace, user_id: scope.user_id,
      type: "task.edit", entity_id: taskId, occurred_at: new Date().toISOString(),
      expected_version: expectedVersion, payload: attributes, state: "pending"
    });
  });
}

export async function changeTaskLifecycle(taskId: string, expectedVersion: number, action: "archive" | "delete"): Promise<void> {
  return writeTask(async scope => {
    const key: [string, string] = [scope.namespace, taskId];
    const task = await loadTask(key, expectedVersion);
    const occurredAt = new Date().toISOString();
    if (action === "delete") {
      await db.tasks.delete(key);
    } else {
      if (task.archived_at) return;
      await db.tasks.put({ ...task, archived_at: occurredAt, version: task.version + 1 });
    }
    await db.outbox.add({
      schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace, user_id: scope.user_id,
      type: action === "archive" ? "task.archive" : "task.delete", entity_id: taskId, occurred_at: occurredAt,
      expected_version: expectedVersion, payload: {}, state: "pending"
    });
  });
}

export type SubtaskChange =
  | { type: "add"; title: string; estimate_minutes: number | null }
  | { type: "set_completed"; id: string; completed: boolean }
  | { type: "move"; id: string; direction: -1 | 1 };

function applySubtaskChange(current: Subtask[], change: SubtaskChange): Subtask[] {
  if (change.type === "add") {
    const title = validateTitle(change.title);
    validateEstimate(change.estimate_minutes);
    return [...current, {
      id: crypto.randomUUID(), title, estimate_minutes: change.estimate_minutes, completed: false
    }];
  }

  const index = current.findIndex(step => step.id === change.id);
  if (index === -1) throw new Error("subtask_not_found");
  const step = current[index];
  if (change.type === "set_completed") {
    if (step.completed === change.completed) return current;
    return current.map(item => item.id === step.id ? { ...item, completed: change.completed } : item);
  }

  const target = index + change.direction;
  if (target < 0 || target >= current.length) return current;
  const reordered = [...current];
  reordered[index] = reordered[target];
  reordered[target] = step;
  return reordered;
}

export async function changeSubtasks(taskId: string, change: SubtaskChange): Promise<void> {
  return writeTask(async scope => {
    const key: [string, string] = [scope.namespace, taskId];
    const task = await loadTask(key);
    if (task.archived_at) throw new Error("task_archived");
    const current = task.subtasks ?? [];
    const subtasks = applySubtaskChange(current, change);
    if (subtasks === current) return;
    const revision = task.subtasks_revision ?? 0;
    await db.tasks.put({ ...task, subtasks, subtasks_revision: revision + 1 });
    await db.outbox.add({
      schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace,
      user_id: scope.user_id, type: "task.subtasks.replace", entity_id: taskId,
      occurred_at: new Date().toISOString(), expected_version: revision, payload: { subtasks }, state: "pending"
    });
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
