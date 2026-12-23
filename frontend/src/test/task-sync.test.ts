import { expect, it } from "vitest";
import { orderTaskCommands, taskSyncBatch } from "../features/tasks/sync-queue";
import { taskSyncRetryDelay } from "../features/tasks/task-sync";
import type { LocalTask, TaskIntention } from "../features/tasks/attributes";

const userId = "00000000-0000-0000-0000-000000000001";
const taskId = "00000000-0000-0000-0000-000000000002";
const fields = (version = 0) => ({
  schema_version: 1 as const, event_id: crypto.randomUUID(), namespace: `user:${userId}`, user_id: userId,
  entity_id: taskId, occurred_at: "2026-12-22T12:00:00.000Z", expected_version: version, state: "pending" as const
});
const attributes = {
  title: "Preparar a mochila", description: "", category: "estudo" as const, due_at: null, time_zone: "UTC",
  estimate_minutes: null, priority: null
};
const create = { ...fields(), type: "task.create", expected_version: 0, payload: attributes } satisfies TaskIntention;

it("orders legacy checklist writes by revision across archive, restore, and completion", () => {
  const archive = { ...fields(), type: "task.archive", payload: {} } satisfies TaskIntention;
  const restore = { ...fields(1), type: "task.restore", payload: {} } satisfies TaskIntention;
  const step = { ...fields(), type: "task.subtasks.replace", payload: { subtasks: [] } } satisfies TaskIntention;
  const complete = { ...fields(2), type: "task.complete",
    payload: { checklist_revision: 1, allow_open_steps: false } } satisfies TaskIntention;
  const edit = { ...fields(3), type: "task.edit", payload: { ...attributes, trail_date: null } } satisfies TaskIntention;
  const unordered = [complete, edit, archive, step, create, restore];

  expect(orderTaskCommands(undefined, unordered)).toEqual([create, archive, restore, step, complete, edit]);
  expect(orderTaskCommands(undefined, unordered, complete.event_id)).toEqual([create, archive, restore, step, complete]);
  expect(orderTaskCommands(undefined, [complete, { ...step, state: "conflict" }, create])).toEqual([]);
  expect(() => orderTaskCommands(undefined, [complete, create])).toThrow("missing_task_version");
});

it("delivers a terminal deletion without needing to recreate the browser row or send legacy trailing steps", () => {
  const step = { ...fields(1), type: "task.subtasks.replace", payload: { subtasks: [] } } satisfies TaskIntention;
  const remove = { ...fields(3), type: "task.delete", payload: {} } satisfies TaskIntention;
  expect(orderTaskCommands(undefined, [step, remove])).toEqual([remove]);

  const saved: LocalTask = {
    ...attributes, namespace: create.namespace, id: taskId, status: "pending", version: 4,
    created_at: create.occurred_at, sync_status: "pending", delivered: { version: 3, subtasks_revision: 1 }
  };
  const archive = { ...fields(3), type: "task.archive", payload: {} } satisfies TaskIntention;
  expect(orderTaskCommands(saved, [archive, { ...step, task_version: 3 }])).toEqual([{ ...step, task_version: 3 }, archive]);
  expect(() => orderTaskCommands(saved, [{ ...step, task_version: 4 }])).toThrow("missing_task_version");
});

it("bounds a sync request by event count and encoded UTF-8 bytes without browser metadata", () => {
  const event = { ...fields(), type: "task.edit", payload: { ...attributes, description: "🍂".repeat(10_000) },
    task_version: 0, failure_code: "synthetic" } satisfies TaskIntention;
  const smallBatch = taskSyncBatch(userId, Array.from({ length: 101 }, () => create));
  expect(smallBatch.events).toHaveLength(100);
  const batch = taskSyncBatch(userId, Array.from({ length: 100 }, () => event));
  expect(batch.events).toHaveLength(25);
  expect(batch.events[0]).not.toHaveProperty("task_version");
  expect(batch.events[0]).not.toHaveProperty("namespace");
  expect(batch.events[0]).not.toHaveProperty("failure_code");
  expect(new TextEncoder().encode(JSON.stringify(batch)).byteLength).toBeLessThanOrEqual(1024 * 1024);
  expect(taskSyncBatch(userId, [{ ...event, payload: { ...attributes, description: "🍂".repeat(300_000) } }]).events).toEqual([]);
});

it("jitters retries while honoring the server delay and five-minute cap", () => {
  expect(taskSyncRetryDelay(1, 0, 0)).toBe(1000);
  expect(taskSyncRetryDelay(2, 0, 0.5)).toBe(3000);
  expect(taskSyncRetryDelay(1, 60, 0.5)).toBe(60_000);
  expect(taskSyncRetryDelay(20, 600, 0.5)).toBe(300_000);
});
