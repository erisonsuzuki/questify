import { ApiFailure, api } from "../../api";
import { acceptGeneration, currentScope, identityGeneration } from "../../boundary";
import type { LocalTask, TaskCommandResponse, TaskIntention } from "./attributes";
import { acknowledgeTaskCommand, readTaskDelivery } from "./repository";

function commandsThrough(task: LocalTask, pending: TaskIntention[], eventId: string): TaskIntention[] {
  const create = pending.find(event => event.type === "task.create");
  if (!create && !task.delivered) throw new Error("missing_task_create");
  const commands: TaskIntention[] = create ? [create] : [];
  let version = task.delivered?.version ?? 0;
  let revision = task.delivered?.subtasks_revision ?? 0;
  const checklist = pending.filter(event => event.type === "task.subtasks.replace")
    .sort((left, right) => left.expected_version - right.expected_version);
  let stepCommand = 0;
  const changes = pending.filter(event => event.type !== "task.create" && event.type !== "task.subtasks.replace")
    .sort((left, right) => left.expected_version - right.expected_version);

  for (const event of changes) {
    if (event.expected_version !== version) throw new Error("missing_task_version");
    if (event.type === "task.complete" || event.type === "task.reopen") {
      const required = event.payload.checklist_revision;
      while (revision < required) {
        const change = checklist[stepCommand++];
        if (!change || change.expected_version !== revision) throw new Error("missing_checklist_revision");
        commands.push(change);
        revision += 1;
      }
      if (revision !== required) throw new Error("missing_checklist_revision");
    }
    version += 1;
    commands.push(event);
    if (event.event_id === eventId) return commands;
  }
  throw new Error("missing_task_completion");
}

export async function deliverTaskThrough(taskId: string, eventId: string): Promise<TaskCommandResponse | null> {
  const scope = currentScope();
  if (!scope?.user_id || !navigator.onLine) return null;
  const generation = identityGeneration();
  return navigator.locks.request(`questify-task-delivery:${scope.namespace}:${taskId}`, async () => {
    const { task, commands } = await readTaskDelivery(taskId, { namespace: scope.namespace, generation });
    if (!commands.some(event => event.event_id === eventId)) return null;
    let result: TaskCommandResponse | null = null;
    for (const event of commandsThrough(task, commands, eventId)) {
      const { namespace, state: _state, ...command } = event;
      if (!acceptGeneration(generation) || currentScope()?.namespace !== namespace || command.user_id !== scope.user_id) {
        throw new Error("stale_identity_response");
      }
      try {
        result = await api<TaskCommandResponse>(`/v1/tasks/${taskId}/commands`, "POST", command);
      } catch (error) {
        if (error instanceof TypeError || (error instanceof ApiFailure && error.status >= 500)) return null;
        throw error;
      }
      await acknowledgeTaskCommand(event, result, generation);
    }
    return result;
  });
}
