import type { Category, LocalTask } from "./attributes";

export type DisplayStatus = LocalTask["status"] | "archived" | "overdue";
export type DesktopTaskView = "list" | "trail";

export interface TaskFilters {
  query: string;
  category: Category | "";
  date: string;
  status: DisplayStatus | "active";
}

export function taskDisplayStatus(task: LocalTask, now: number): DisplayStatus {
  if (task.archived_at) return "archived";
  if (task.status === "pending" && task.due_at && Date.parse(task.due_at) < now) return "overdue";
  return task.status;
}

function searchText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function taskDateFormatter(zone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
}

export function taskTrailDate(task: LocalTask): string | null {
  return task.trail_date ?? (task.due_at && taskDateFormatter(task.time_zone).format(Date.parse(task.due_at)));
}

export function visibleTasks(tasks: LocalTask[], filters: TaskFilters, zone: string, now: number): LocalTask[] {
  const query = searchText(filters.query.trim());
  const date = filters.date && taskDateFormatter(zone);
  return tasks.filter(task => {
    const status = taskDisplayStatus(task, now);
    const matchesStatus = filters.status === "active" ? status !== "archived"
      : filters.status === "pending" ? task.status === "pending" && status !== "archived"
      : filters.status === status;
    return matchesStatus &&
      (!filters.category || filters.category === task.category) &&
      (!date || (task.due_at !== null && date.format(new Date(task.due_at)) === filters.date)) &&
      (!query || searchText(`${task.title}\n${task.description}`).includes(query));
  });
}

export function nextTask(tasks: LocalTask[]): LocalTask | undefined {
  const pending = tasks.filter(task => task.status === "pending" && !task.archived_at);
  return pending.sort((left, right) => {
    if (left.due_at && right.due_at) {
      const dueOrder = Date.parse(left.due_at) - Date.parse(right.due_at);
      if (dueOrder !== 0) return dueOrder;
    } else if (left.due_at || right.due_at) {
      return left.due_at ? -1 : 1;
    }
    return left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id);
  })[0];
}
