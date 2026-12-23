import { retryableTaskSyncError, syncTasks } from "./deliver-task";
import { observeNewTaskCommands } from "./repository";

const coalesceMilliseconds = 300;
const maxRetryMilliseconds = 300_000;

export function taskSyncRetryDelay(failures: number, retrySeconds: number, random = Math.random()) {
  const backoff = 1_000 * 2 ** Math.min(failures - 1, 9) * (1 + random);
  return Math.min(maxRetryMilliseconds, Math.max(backoff, retrySeconds * 1_000));
}

export function startTaskSync(namespace: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scheduledAt = Infinity;
  let holdUntil = 0;
  let failures = 0;
  let disposed = false;
  let running = false;
  let requested = false;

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
    let retryAfter = 0;
    try {
      retryAfter = await syncTasks(namespace);
    } catch (error) {
      if (retryableTaskSyncError(error)) retryAfter = 1;
    } finally {
      running = false;
    }
    if (retryAfter > 0) holdUntil = Date.now() + taskSyncRetryDelay(++failures, retryAfter);
    else {
      failures = 0;
      holdUntil = 0;
    }
    if (requested || retryAfter > 0) {
      requested = false;
      schedule(0);
    }
  }

  function resume() {
    if (document.visibilityState === "visible") schedule(0);
  }

  const reconnect = () => schedule(0);
  const stopWatching = observeNewTaskCommands(namespace, () => schedule());
  window.addEventListener("online", reconnect);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  schedule(0);
  return () => {
    disposed = true;
    clearTimeout(timer);
    stopWatching();
    window.removeEventListener("online", reconnect);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", resume);
    document.removeEventListener("visibilitychange", resume);
  };
}
