import { categories, deadlineLabel, rewardPreview, type LocalTask } from "./attributes";
import { taskDisplayStatus } from "./task-navigation";
import { TaskSubtasks } from "./TaskSubtasks";
import { TaskActions } from "./TaskActions";

export function TaskCard({ task, zone, now, current }: {
  task: LocalTask; zone: string; now: number; current: boolean;
}) {
  const status = taskDisplayStatus(task, now);
  const label = status === "archived" ? "Arquivada" : status === "completed" ? "Concluída" : "Pendente";
  return <li data-task-id={task.id} aria-current={current ? "step" : undefined}>
    <h3 id={`task-heading-${task.id}`} tabIndex={-1}>{task.title}</h3>
    <p>{task.description}</p>
    <p>{categories[task.category]} · {label} · {deadlineLabel(task.due_at, zone)}
      {status === "overdue" && " · Atrasada"}</p>
    <p>Estimativa: {task.estimate_minutes === null ? "não informada" : `${task.estimate_minutes} min`}; prioridade: {task.priority ?? "não informada"}</p>
    <p className="reward-preview">{rewardPreview(task.category)}</p>
    <p>Aguardando sincronização</p>
    <TaskSubtasks task={task} />
    <TaskActions task={task} />
  </li>;
}
