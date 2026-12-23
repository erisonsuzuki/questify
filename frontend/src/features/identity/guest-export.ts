import { currentScope } from "../../boundary";
import { readTaskSync, type TaskSyncScope } from "../tasks/repository";

export const guestExportFilename = "questify-dados-de-convidado.json";

export async function readGuestExport(expected: TaskSyncScope) {
  const scope = currentScope();
  if (scope?.kind !== "guest" && scope?.kind !== "local") throw new Error("guest_scope_required");
  const { tasks, commands } = await readTaskSync(expected);
  return {
    format: "questify-guest-export",
    version: 1,
    tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)).map(task => ({
      id: task.id, title: task.title, description: task.description, category: task.category,
      due_at: task.due_at, trail_date: task.trail_date, time_zone: task.time_zone,
      estimate_minutes: task.estimate_minutes, priority: task.priority, created_at: task.created_at,
      archived_at: task.archived_at, status: task.status, version: task.version, sync_status: task.sync_status,
      subtasks: task.subtasks ?? [], subtasks_revision: task.subtasks_revision ?? 0, reward: task.reward
    })),
    pending_events: commands.sort((a, b) => a.event_id.localeCompare(b.event_id)).map(command => ({
      schema_version: command.schema_version, event_id: command.event_id, entity_id: command.entity_id,
      occurred_at: command.occurred_at, type: command.type, expected_version: command.expected_version,
      task_version: command.task_version, state: command.state, failure_code: command.failure_code, payload: command.payload
    }))
  };
}

type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable(): Promise<FileSystemWritableFileStream> }>;

export function guestSavePicker() {
  return (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker?.bind(window);
}

export async function writeGuestExport(handle: Awaited<ReturnType<SaveFilePicker>>, file: Blob) {
  const writer = await handle.createWritable();
  try {
    await writer.write(file);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => undefined);
    throw error;
  }
}

export function downloadGuestExport(file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = guestExportFilename;
  link.click();
  // The browser may still be starting the download after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
