import { ApiFailure, api, bootstrap } from "../../api";
import { acceptGeneration, currentScope, identityGeneration } from "../../boundary";
import type { ServerTask, TaskCommandResponse, TaskIntention, TaskSyncResult } from "./attributes";
import {
  acknowledgeTaskCommand, hydrateTaskSnapshot, keepTaskSyncFailure, readTaskSync, type TaskSyncScope
} from "./repository";
import { orderTaskCommands, taskSyncBatch } from "./sync-queue";

type Principal = TaskSyncScope & { userId: string };
type Target = { taskId: string; eventId: string };
const retryableResponse = "invalid_task_sync_response";

function assertPrincipal(principal: Principal) {
  const scope = currentScope();
  if (!acceptGeneration(principal.generation) || scope?.namespace !== principal.namespace || scope.user_id !== principal.userId) {
    throw new Error("stale_identity_response");
  }
}

export function retryableTaskSyncError(error: unknown) {
  return error instanceof TypeError || error instanceof SyntaxError ||
    (error instanceof ApiFailure && (error.status >= 500 || error.status === 429)) ||
    (error instanceof Error && error.message === retryableResponse);
}

async function pendingDelivery(principal: Principal, target?: Target) {
  const { tasks, commands } = await readTaskSync(principal);
  const byId = new Map(tasks.map(task => [task.id, task]));
  const byTask = new Map<string, TaskIntention[]>();
  for (const command of commands) {
    if (target && command.entity_id !== target.taskId) continue;
    const group = byTask.get(command.entity_id) ?? [];
    group.push(command);
    byTask.set(command.entity_id, group);
  }
  const pending: TaskIntention[] = [];
  for (const [taskId, group] of byTask) {
    if (target && !group.some(command => command.event_id === target.eventId)) continue;
    try {
      pending.push(...orderTaskCommands(byId.get(taskId), group, target?.eventId));
    } catch {
      await keepTaskSyncFailure(group[0], "conflict", "missing_task_predecessor", principal);
    }
  }
  const previous = target && byId.get(target.taskId)?.settled_completion;
  return { pending, completion: previous && previous.event_id === target?.eventId ? previous.result : null };
}

async function uploadTaskCommands(principal: Principal, target?: Target) {
  const delivery = await pendingDelivery(principal, target);
  let { pending, completion } = delivery;
  let retryAfter = 0;
  const blocked = new Set<string>();

  while (pending.length) {
    assertPrincipal(principal);
    const body = taskSyncBatch(principal.userId, pending);
    if (!body.events.length) {
      await keepTaskSyncFailure(pending[0], "rejected", "sync_event_too_large", principal);
      blocked.add(pending[0].entity_id);
      pending = pending.filter(event => !blocked.has(event.entity_id));
      continue;
    }

    const sent = pending.slice(0, body.events.length);
    const { results } = await api<{ results: TaskSyncResult[] }>("/v1/tasks/sync", "POST", body);
    assertPrincipal(principal);
    if (!Array.isArray(results) || results.length !== sent.length ||
        results.some((row, index) => row?.event_id !== sent[index].event_id)) {
      throw new Error(retryableResponse);
    }
    for (const [index, response] of results.entries()) {
      const event = sent[index];
      switch (response.outcome) {
        case "applied":
        case "already_applied":
          await acknowledgeTaskCommand(event, response.result, principal);
          if (event.event_id === target?.eventId) completion = response.result;
          break;
        case "conflict":
        case "rejected":
          await keepTaskSyncFailure(event, response.outcome, response.code, principal);
          blocked.add(event.entity_id);
          break;
        case "retry":
          retryAfter = Math.max(retryAfter, response.retry_after_seconds ?? 1);
          blocked.add(event.entity_id);
          break;
        case "blocked":
          blocked.add(event.entity_id);
          break;
        default:
          throw new Error(retryableResponse);
      }
    }
    pending = pending.slice(sent.length).filter(event => !blocked.has(event.entity_id));
  }
  return { retryAfter, completion };
}

async function deliver(namespace: string, target?: Target) {
  const scope = currentScope();
  if (!scope?.user_id || scope.namespace !== namespace || !navigator.onLine) return { retryAfter: 0, completion: null };
  const principal = { namespace, userId: scope.user_id, generation: identityGeneration() };
  return navigator.locks.request(`questify-task-sync:${namespace}`, async () => {
    assertPrincipal(principal);
    const identity = await bootstrap(principal.userId, () => assertPrincipal(principal));
    if (identity.user?.namespace !== principal.namespace) throw new Error("stale_identity_response");
    const result = await uploadTaskCommands(principal, target);
    if (!target) {
      const snapshot = await api<{ user_id: string; tasks: ServerTask[] }>(
        `/v1/tasks?user_id=${encodeURIComponent(principal.userId)}`
      );
      assertPrincipal(principal);
      if (snapshot.user_id !== principal.userId || !Array.isArray(snapshot.tasks)) throw new Error(retryableResponse);
      await hydrateTaskSnapshot(snapshot.tasks, principal);
    }
    return result;
  });
}

export async function syncTasks(namespace: string) {
  return (await deliver(namespace)).retryAfter;
}

export async function deliverTaskThrough(taskId: string, eventId: string): Promise<TaskCommandResponse | null> {
  const scope = currentScope();
  if (!scope) return null;
  try {
    return (await deliver(scope.namespace, { taskId, eventId })).completion;
  } catch (error) {
    if (retryableTaskSyncError(error)) return null;
    throw error;
  }
}
