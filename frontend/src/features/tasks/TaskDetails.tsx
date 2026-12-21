import { categories, deadlineLabel, rewardPreview, type LocalTask } from "./attributes";
import { TaskActions } from "./TaskActions";
import curiousPanda from "../../brand/panda-curious.png";

export function TaskDetails({ task, zone, onSubtasks, onRemoved }: {
  task: LocalTask; zone: string; onSubtasks: () => void; onRemoved: () => void;
}) {
  const subtasks = task.subtasks ?? [];
  const completed = subtasks.filter(step => step.completed).length;
  const next = !task.archived_at && task.status === "pending" ? subtasks.find(step => !step.completed) : undefined;

  return <>
    <div className="task-detail-grid">
      <section className="task-details" aria-labelledby="task-summary-title">
        <h2 id="task-summary-title">{task.title}</h2>
        {task.description && <p>{task.description}</p>}
        <dl className="task-facts">
          <div><dt>Categoria</dt><dd>{categories[task.category]}</dd></div>
          <div><dt>Prazo</dt><dd>{deadlineLabel(task.due_at, zone)}</dd></div>
          <div><dt>Estimativa</dt><dd>{task.estimate_minutes === null ? "Não informada" : `${task.estimate_minutes} min`}</dd></div>
          <div><dt>Prioridade</dt><dd>{task.priority ?? "Não informada"}</dd></div>
          <div><dt>Microtarefas</dt><dd>{completed} de {subtasks.length}</dd></div>
          <div><dt>Recompensa</dt><dd className="reward-preview">
            {task.reward ? "Recompensa recebida" : rewardPreview(task.category)}
          </dd></div>
        </dl>
        {task.sync_status === "pending" && !task.pending_completion_id &&
          <p className="task-row-meta">Aguardando sincronização</p>}
      </section>
      {next && <aside className="task-next-step">
        <h2>Próxima pequena ação</h2>
        <p>{next.title}{next.estimate_minutes !== null && ` · ${next.estimate_minutes} min`}</p>
        <img src={curiousPanda} alt="" width="96" height="96" />
      </aside>}
    </div>
    <button id="task-view-subtasks" className="task-details-cta" type="button" onClick={onSubtasks}>Ver microtarefas</button>
    <TaskActions task={task} onRemoved={onRemoved} />
  </>;
}
