import { expect, it } from "vitest";
import { nextTask, taskDisplayStatus, taskTrailDate, visibleTasks } from "../features/tasks/task-navigation";
import type { LocalTask } from "../features/tasks/attributes";

const instant = "2026-11-02T01:00:00.000Z";
const makeTask = (id: string, overrides: Partial<LocalTask> = {}): LocalTask => ({
  id, namespace: "test", title: "Lavar a louça", description: "", category: "casa",
  due_at: instant, time_zone: "America/Sao_Paulo", estimate_minutes: null, priority: null,
  status: "pending", version: 0, created_at: "2026-10-25T09:00:00.000Z", sync_status: "pending",
  ...overrides
});

it("filters by display date, accent-insensitive text, category and derived status", () => {
  const pending = makeTask("pending");
  const completed = makeTask("completed", { status: "completed" });
  const archived = makeTask("archived", { archived_at: instant });
  const study = makeTask("study", { category: "estudo" });
  const filters = { query: "LOUCA", category: "casa", date: "2026-11-01", status: "overdue" } as const;
  const now = Date.parse(instant) + 1;
  const all = [pending, completed, archived, study];
  expect(visibleTasks(all, filters, "America/Sao_Paulo", now)).toEqual([pending]);
  expect(visibleTasks(all, filters, "UTC", now)).toEqual([]);
  expect(taskDisplayStatus(completed, now)).toBe("completed");
  expect(taskDisplayStatus(archived, now)).toBe("archived");
  expect(taskDisplayStatus(pending, now)).toBe("overdue");
  expect(pending.status).toBe("pending");
});

it("picks the earliest pending deadline, then the oldest undated task", () => {
  const oldest = makeTask("oldest", { due_at: null });
  const later = makeTask("later", { due_at: null, created_at: instant });
  const due = makeTask("due");
  const completed = makeTask("completed", { status: "completed", due_at: oldest.created_at });
  expect(nextTask([later, completed, oldest, due])).toBe(due);
  expect(nextTask([later, completed, oldest])).toBe(oldest);
  expect(nextTask([completed])).toBeUndefined();
});

it("keeps explicit trail days and derives legacy days in each task's saved zone", () => {
  expect(taskTrailDate(makeTask("dated", { trail_date: "2026-11-03" }))).toBe("2026-11-03");
  expect(taskTrailDate(makeTask("legacy"))).toBe("2026-11-01");
  expect(taskTrailDate(makeTask("legacy-utc", { time_zone: "UTC" }))).toBe("2026-11-02");
  expect(taskTrailDate(makeTask("undated", { due_at: null }))).toBeNull();
});
