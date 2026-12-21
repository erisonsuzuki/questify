import { liveQuery } from "dexie";
import {
  boundaryDatabase as db, currentScope, identityLock, identityGeneration,
  acceptGeneration, observeIdentity, registerPendingWorkAdapter, type DurableScope
} from "../../boundary";
import {
  validateEstimate, validateTask, validateTitle,
  type LocalTask, type Subtask, type TaskAttributes, type TaskCommandResponse, type TaskIntention
} from "./attributes";

registerPendingWorkAdapter({
  count: namespace => db.outbox.where("namespace").equals(namespace).count()
});

function sameScope(expected: DurableScope): boolean {
  const current = currentScope();
  return current?.namespace === expected.namespace && current.user_id === expected.user_id;
}

async function writeTask<T>(write: (scope: DurableScope) => Promise<T>,
  expected?: { namespace: string; generation: number }): Promise<T> {
  const captured = currentScope();
  if (!captured) throw new Error("task_scope_required");
  const generation = identityGeneration();
  if (expected && (captured.namespace !== expected.namespace || generation !== expected.generation)) {
    throw new Error("stale_identity_response");
  }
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

function validateSteps(steps: Subtask[]): Subtask[] {
  if (new Set(steps.map(step => step.id)).size !== steps.length) throw new Error("duplicate_subtask");
  return steps.map(step => {
    validateEstimate(step.estimate_minutes);
    return { id: step.id, title: validateTitle(step.title), estimate_minutes: step.estimate_minutes, completed: step.completed };
  });
}

async function replaceSteps(task: LocalTask, scope: DurableScope, subtasks: Subtask[]): Promise<LocalTask> {
  const revision = task.subtasks_revision ?? 0;
  const updated: LocalTask = { ...task, subtasks, subtasks_revision: revision + 1, sync_status: "pending" };
  await db.tasks.put(updated);
  await db.outbox.add({
    schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace, user_id: scope.user_id,
    type: "task.subtasks.replace", entity_id: task.id, occurred_at: new Date().toISOString(),
    expected_version: revision, payload: { subtasks }, state: "pending"
  });
  return updated;
}

export async function createTask(input: TaskAttributes, initialSteps: Subtask[] = []): Promise<LocalTask> {
  const attributes = validateTask(input);
  const steps = validateSteps(initialSteps).map(step => ({ ...step, completed: false }));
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
    return steps.length ? replaceSteps(task, captured, steps) : task;
  });
}

async function loadTask(key: [string, string], expectedVersion?: number): Promise<LocalTask> {
  const task = await db.tasks.get(key);
  if (!task) throw new Error("task_not_found");
  if (expectedVersion !== undefined && task.version !== expectedVersion) throw new Error("stale_task_version");
  return task;
}

export async function editTask(taskId: string, expectedVersion: number, input: TaskAttributes,
  draft?: { revision: number; subtasks: Subtask[] }): Promise<void> {
  const attributes = validateTask(input);
  const steps = draft && validateSteps(draft.subtasks);
  return writeTask(async scope => {
    const task = await loadTask([scope.namespace, taskId], expectedVersion);
    if (task.archived_at) throw new Error("task_archived");
    if (draft && (task.subtasks_revision ?? 0) !== draft.revision) throw new Error("stale_subtask_revision");
    const fields = Object.keys(attributes) as (keyof TaskAttributes)[];
    const updated: LocalTask = fields.some(field => task[field] !== attributes[field])
      ? { ...task, ...attributes, version: task.version + 1, sync_status: "pending" } : task;
    if (updated !== task) {
      await db.tasks.put(updated);
      await db.outbox.add({
        schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace, user_id: scope.user_id,
        type: "task.edit", entity_id: taskId, occurred_at: new Date().toISOString(),
        expected_version: expectedVersion, payload: attributes, state: "pending"
      });
    }
    if (steps) {
      const current = task.subtasks ?? [];
      const completion = new Map(current.map(step => [step.id, step.completed]));
      const next = steps.map(step => ({ ...step, completed: completion.get(step.id) ?? false }));
      if (JSON.stringify(next) !== JSON.stringify(validateSteps(current))) {
        if (task.status === "completed") throw new Error("task_completed");
        await replaceSteps(updated, scope, next);
      }
    }
  });
}

export async function changeTaskLifecycle(taskId: string, expectedVersion: number, action: "archive" | "restore" | "delete"): Promise<void> {
  return writeTask(async scope => {
    const key: [string, string] = [scope.namespace, taskId];
    const task = await loadTask(key, expectedVersion);
    const occurredAt = new Date().toISOString();
    if (action === "delete") {
      await db.tasks.delete(key);
    } else {
      if (Boolean(task.archived_at) === (action === "archive")) return;
      await db.tasks.put({ ...task, archived_at: action === "archive" ? occurredAt : null,
        version: task.version + 1, sync_status: "pending" });
    }
    await db.outbox.add({
      schema_version: 1, event_id: crypto.randomUUID(), namespace: scope.namespace, user_id: scope.user_id,
      type: `task.${action}`, entity_id: taskId, occurred_at: occurredAt,
      expected_version: expectedVersion, payload: {}, state: "pending"
    });
  });
}

export async function changeTaskCompletion(snapshot: LocalTask, allowOpenSteps: boolean): Promise<string> {
  return writeTask(async scope => {
    if (scope.namespace !== snapshot.namespace) throw new Error("stale_identity_response");
    const task = await loadTask([scope.namespace, snapshot.id], snapshot.version);
    if (task.archived_at) throw new Error("task_archived");
    if (task.pending_completion_id) return task.pending_completion_id;
    const checklistRevision = task.subtasks_revision ?? 0;
    if (checklistRevision !== (snapshot.subtasks_revision ?? 0)) throw new Error("stale_subtask_revision");
    const completing = task.status === "pending";
    if (completing && !allowOpenSteps && task.subtasks?.some(step => !step.completed)) {
      throw new Error("open_subtasks");
    }
    const eventId = crypto.randomUUID();
    const event = {
      schema_version: 1, event_id: eventId, namespace: scope.namespace, user_id: scope.user_id,
      entity_id: task.id, occurred_at: new Date().toISOString(), expected_version: task.version, state: "pending"
    } as const;
    await db.outbox.add(completing
      ? { ...event, type: "task.complete", payload: { checklist_revision: checklistRevision, allow_open_steps: allowOpenSteps } }
      : { ...event, type: "task.reopen", payload: { checklist_revision: checklistRevision } });
    await db.tasks.put({ ...task, status: completing ? "completed" : "pending", version: task.version + 1,
      sync_status: "pending", pending_completion_id: eventId });
    return eventId;
  });
}

function pendingTaskCommands(namespace: string, taskId: string) {
  return db.outbox.where("namespace").equals(namespace).filter(event => event.entity_id === taskId).toArray();
}

export function readTaskDelivery(taskId: string, expected: { namespace: string; generation: number }) {
  return writeTask(async scope => ({
    task: await loadTask([scope.namespace, taskId]),
    commands: await pendingTaskCommands(scope.namespace, taskId)
  }), expected);
}

export function acknowledgeTaskCommand(event: TaskIntention, response: TaskCommandResponse, generation: number) {
  return writeTask(async scope => {
    const key: [string, string] = [scope.namespace, event.entity_id];
    const task = await db.tasks.get(key);
    if (!task || !await db.outbox.get(event.event_id) || !response.task || response.task.id !== task.id) {
      throw new Error("invalid_task_acknowledgement");
    }
    const result = response.task;
    await db.outbox.delete(event.event_id);
    const remaining = await pendingTaskCommands(scope.namespace, task.id);
    await db.tasks.put({
      ...task, delivered: { version: result.version, subtasks_revision: result.subtasks_revision },
      reward: response.reward ?? task.reward,
      sync_status: remaining.length ? "pending" : "synced",
      pending_completion_id: task.pending_completion_id === event.event_id ? undefined : task.pending_completion_id
    });
  }, { namespace: event.namespace, generation });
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
    if (task.status === "completed") throw new Error("task_completed");
    const current = task.subtasks ?? [];
    const subtasks = applySubtaskChange(current, change);
    if (subtasks === current) return;
    await replaceSteps(task, scope, subtasks);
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
