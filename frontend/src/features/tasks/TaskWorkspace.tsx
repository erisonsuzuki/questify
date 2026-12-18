import { useEffect, useState } from "react";
import { categories, type LocalTask } from "./attributes";
import { createTask, observeTasks } from "./repository";
import { TaskPresentation } from "./TaskPresentation";
import { TaskCard } from "./TaskCard";
import { TaskEditor } from "./TaskEditor";
import { nextTask, visibleTasks, type TaskFilters } from "./task-navigation";
import "./tasks.css";

export function TaskWorkspace() {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const [displayZone, setDisplayZone] = useState(browserZone);
  const [tasks, setTasks] = useState<LocalTask[]>([]);
  const [view, setView] = useState<"list" | "trail">("list");
  const [filters, setFilters] = useState<TaskFilters>({ query: "", category: "", date: "", status: "active" });
  const [now, setNow] = useState(Date.now);
  const [readFailed, setReadFailed] = useState(false);

  useEffect(() => observeTasks(next => {
    setTasks(next);
    setReadFailed(false);
  }, () => setReadFailed(true)), []);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  const visible = visibleTasks(tasks, filters, displayZone, now);
  const current = view === "trail" ? nextTask(visible) : undefined;
  const Collection = view === "trail" ? "ol" : "ul";

  function focusCurrent() {
    const heading = document.getElementById(`task-heading-${current?.id}`);
    const step = heading?.closest("[data-task-id]")?.querySelector<HTMLInputElement>(
      'input[type="checkbox"]:not(:checked):not([aria-disabled="true"])'
    );
    (step ?? heading)?.focus();
  }

  return <section aria-labelledby="tasks-title" className="tasks-workspace">
    <h2 id="tasks-title">Tarefas</h2>
    <p>Salvas neste dispositivo. A sincronização e a conclusão de tarefas ainda não estão disponíveis nesta etapa.</p>
    <TaskPresentation><TaskEditor browserZone={browserZone} persist={createTask} /></TaskPresentation>
    <div className="saved-tasks-card">
      <h3 id="saved-tasks-heading" tabIndex={-1}>Tarefas salvas</h3>
      {readFailed && <p role="alert">Não foi possível ler seus dados locais. Nenhum dado será apagado.</p>}
      <div className="task-view-switch" role="group" aria-label="Visualização">
        <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
        <button type="button" aria-pressed={view === "trail"} onClick={() => setView("trail")}>Trilha</button>
      </div>
      <div className="task-filters">
        <div><label htmlFor="task-search">Buscar tarefas</label>
          <input id="task-search" type="search" value={filters.query}
            onChange={event => setFilters({ ...filters, query: event.target.value })} /></div>
        <div><label htmlFor="task-filter-category">Filtrar por categoria</label>
          <select id="task-filter-category" value={filters.category}
            onChange={event => setFilters({ ...filters, category: event.target.value as TaskFilters["category"] })}>
            <option value="">Todas</option>
            {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></div>
        <div><label htmlFor="task-filter-date">Filtrar por data do prazo</label>
          <input id="task-filter-date" type="date" value={filters.date}
            onChange={event => setFilters({ ...filters, date: event.target.value })} /></div>
        <div><label htmlFor="task-filter-status">Filtrar por situação</label>
          <select id="task-filter-status" value={filters.status}
            onChange={event => setFilters({ ...filters, status: event.target.value as TaskFilters["status"] })}>
            <option value="active">Não arquivadas</option><option value="pending">Pendentes</option>
            <option value="overdue">Atrasadas</option><option value="completed">Concluídas</option>
            <option value="archived">Arquivadas</option>
          </select></div>
        <div><label htmlFor="task-display-zone">Fuso de exibição</label>
          <select id="task-display-zone" value={displayZone} onChange={event => setDisplayZone(event.target.value)}>
            {[...new Set([browserZone, "America/Sao_Paulo", "UTC"])].map(value => <option key={value} value={value}>{value}</option>)}
          </select></div>
      </div>
      {current && <button type="button" onClick={focusCurrent}>Próxima pequena ação</button>}
      <Collection className={`saved-tasks${view === "trail" ? " task-trail" : ""}`}
        aria-label={view === "trail" ? "Trilha de tarefas" : "Tarefas salvas"} role="list">
        {visible.map(task => <TaskCard key={task.id} task={task} zone={displayZone} now={now} current={task.id === current?.id} />)}
      </Collection>
      {visible.length === 0 && <p>{tasks.length === 0 ? "Nenhuma tarefa salva neste espaço." : "Nenhuma tarefa corresponde aos filtros."}</p>}
    </div>
  </section>;
}
