import type { LocalTask, TaskIntention } from "./attributes";

const byteLimit = 1024 * 1024;
const eventLimit = 100;

export function orderTaskCommands(task: LocalTask | undefined, commands: TaskIntention[], throughId?: string): TaskIntention[] {
  if (commands.some(command => command.state !== "pending")) return [];

  const create = commands.find(command => command.type === "task.create");
  const ordered: TaskIntention[] = create ? [create] : [];
  const steps = commands.filter(command => command.type === "task.subtasks.replace").sort(byVersion);
  const mutations = commands.filter(command => command.type !== "task.create" && command.type !== "task.subtasks.replace")
    .sort(byVersion);
  if (task && !create && !task.delivered) throw new Error("missing_task_create");
  let version = create ? 0 : task?.delivered?.version ?? mutations[0]?.expected_version ?? 0;
  let revision = create ? 0 : task?.delivered?.subtasks_revision ?? steps[0]?.expected_version ?? 0;
  let position = 0;

  function appendStep() {
    const step = steps[position++];
    if (!step || step.expected_version !== revision) throw new Error("missing_checklist_revision");
    if (step.task_version !== undefined && step.task_version > version) throw new Error("missing_task_version");
    ordered.push(step);
    revision += 1;
  }

  for (const [index, command] of mutations.entries()) {
    if (command.expected_version !== version) throw new Error("missing_task_version");
    const finalArchive = command.type === "task.archive" && !mutations.slice(index + 1).some(next => next.type === "task.restore");
    while (position < steps.length) {
      const stepVersion = steps[position].task_version;
      if (stepVersion === undefined ? !finalArchive : stepVersion > version) break;
      appendStep();
    }
    if (command.type === "task.complete" || command.type === "task.reopen") {
      const required = command.payload.checklist_revision;
      while (revision < required) appendStep();
      if (revision !== required) throw new Error("missing_checklist_revision");
    }
    ordered.push(command);
    version += 1;
    if (command.event_id === throughId || command.type === "task.delete") return ordered;
  }
  if (throughId) throw new Error("missing_task_completion");
  while (position < steps.length) appendStep();
  return ordered;
}

function byVersion(first: TaskIntention, second: TaskIntention) {
  return first.expected_version - second.expected_version;
}

function wireEvent(event: TaskIntention) {
  const { schema_version, event_id, user_id, type, entity_id, occurred_at, expected_version, payload } = event;
  return { schema_version, event_id, user_id, type, entity_id, occurred_at, expected_version, payload };
}

export function taskSyncBatch(userId: string, commands: TaskIntention[]) {
  const events: ReturnType<typeof wireEvent>[] = [];
  const body = { user_id: userId, events };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(body)).byteLength;
  for (const command of commands) {
    const event = wireEvent(command);
    const added = encoder.encode(JSON.stringify(event)).byteLength + (events.length ? 1 : 0);
    if (events.length === eventLimit || bytes + added > byteLimit) break;
    events.push(event);
    bytes += added;
  }
  return body;
}
