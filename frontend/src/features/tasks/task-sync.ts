import { retryableTaskSyncError, syncTasks } from "./deliver-task";
import { observeTaskCommands } from "./repository";

const coalesceMilliseconds = 300;
const maxRetryMilliseconds = 300_000;

export function taskSyncRetryDelay(failures: number, retrySeconds: number, random = Math.random()) {
  const backoff = 1_000 * 2 ** Math.min(failures - 1, 9) * (1 + random);
  return Math.min(maxRetryMilliseconds, Math.max(backoff, retrySeconds * 1_000));
}

export type TaskSyncReport = {
  namespace: string;
  online: boolean;
  pending: boolean;
  blocked: boolean;
  state: "idle" | "running" | "retrying" | "unavailable";
  contactedServer: boolean;
};

export function startTaskSync(namespace: string, publish: (report: TaskSyncReport) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scheduledAt = Infinity;
  let holdUntil = 0;
  let failures = 0;
  let disposed = false;
  let running = false;
  let requested = false;
  let knownPending = new Set<string>();
  let report: TaskSyncReport = {
    namespace, online: navigator.onLine, pending: false, blocked: false, state: "idle", contactedServer: false
  };

  function update(changes: Partial<TaskSyncReport>) {
    if (disposed) return;
    report = { ...report, ...changes };
    publish(report);
  }

  function schedule(delay = coalesceMilliseconds) {
    if (disposed || !navigator.onLine) return;
    if (running) {
      requested = true;
      return;
    }
    const now = Date.now();
    const at = Math.max(now + delay, holdUntil);
    if (at >= scheduledAt) return;
    clearTimeout(timer);
    scheduledAt = at;
    timer = setTimeout(() => { void run(); }, at - now);
  }

  async function run() {
    scheduledAt = Infinity;
    if (disposed || !navigator.onLine) return;
    running = true;
    update({ state: "running" });
    let retryAfter = 0;
    let unavailable = false;
    try {
      retryAfter = await syncTasks(namespace);
      update({ contactedServer: true });
    } catch (error) {
      if (retryableTaskSyncError(error)) retryAfter = 1;
      else unavailable = true;
    } finally {
      running = false;
    }
    if (retryAfter > 0) holdUntil = Date.now() + taskSyncRetryDelay(++failures, retryAfter);
    else {
      failures = 0;
      holdUntil = 0;
    }
    update({ state: retryAfter > 0 ? "retrying" : unavailable ? "unavailable" : "idle" });
    if (requested || retryAfter > 0) {
      requested = false;
      schedule(0);
    }
  }

  function resume() {
    if (document.visibilityState === "visible") schedule(0);
  }

  function connectionChanged() {
    update({ online: navigator.onLine });
    if (navigator.onLine) schedule(0);
  }

  const stopWatching = observeTaskCommands(namespace, commands => {
    const blockedTasks = new Set(commands.filter(command => command.state !== "pending").map(command => command.entity_id));
    const pending = commands.filter(command => !blockedTasks.has(command.entity_id));
    update({ pending: pending.length > 0, blocked: blockedTasks.size > 0 });
    const added = pending.some(command => !knownPending.has(command.event_id));
    knownPending = new Set(pending.map(command => command.event_id));
    if (added) schedule();
  });
  window.addEventListener("online", connectionChanged);
  window.addEventListener("offline", connectionChanged);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  publish(report);
  schedule(0);
  return {
    retry() {
      holdUntil = 0;
      schedule(0);
    },
    stop() {
      disposed = true;
      clearTimeout(timer);
      stopWatching();
      window.removeEventListener("online", connectionChanged);
      window.removeEventListener("offline", connectionChanged);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    }
  };
}
