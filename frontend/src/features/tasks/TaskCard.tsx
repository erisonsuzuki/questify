import { categories, deadlineLabel, type LocalTask } from "./attributes";
import { taskDisplayStatus } from "./task-navigation";
import { taskSyncLabel } from "./TaskSyncStatus";

export function TaskCard({ task, zone, now, current, position, onOpen }: {
  task: LocalTask; zone: string; now: number; current: boolean; position?: number;
  onOpen: () => void;
}) {
  const status = taskDisplayStatus(task, now);
  const labels = { archived: "Arquivada", completed: "Concluída", pending: "Pendente", overdue: "Atrasada" };
  const deadline = deadlineLabel(task.due_at, zone);
  const titleId = `task-heading-${task.id}`;

  return <li className="task-card" data-task-id={task.id} data-status={status} aria-current={current ? "step" : undefined}>
    <h3 className="task-row-heading">
      <button type="button" id={`task-open-${task.id}`} className="task-row" aria-labelledby={titleId}
        aria-describedby={`${titleId}-meta ${titleId}-status`} onClick={onOpen}>
        <span className="task-marker" aria-hidden="true" data-marker={status === "completed" ? "✓" : position} />
        <span className="task-row-copy">
          <span id={titleId} className="task-row-title">{task.title}</span>
          <span className="task-row-meta" id={`${titleId}-meta`}>
            {categories[task.category]} · {deadline} · {taskSyncLabel(task.sync_status, true)}
          </span>
        </span>
        <span className="task-status" id={`${titleId}-status`}>{labels[status]}</span>
      </button>
    </h3>
  </li>;
}
