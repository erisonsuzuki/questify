import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { categories, type LocalTask } from "./attributes";
import { createTask, observeTasks } from "./repository";
import { TaskPresentation } from "./TaskPresentation";
import { TaskCard } from "./TaskCard";
import { TaskDetails } from "./TaskDetails";
import { TaskEditor } from "./TaskEditor";
import { TaskSubtasks } from "./TaskSubtasks";
import { TaskCompletion, type CompletionResult } from "./TaskCompletion";
import { TaskCompletionResult } from "./TaskCompletionResult";
import { TaskSyncNotice, TaskSyncStatus } from "./TaskSyncStatus";
import type { TaskSyncReport } from "./task-sync";
import { nextTask, taskDateFormatter, visibleTasks, type DesktopTaskView, type TaskFilters } from "./task-navigation";
import curiousPanda from "../../brand/panda-curious.png";
import { DesktopTaskWorkspace } from "./DesktopTaskWorkspace";
import "./tasks.css";

const desktopQuery = "(min-width: 1024px)";
function observeLayout(update: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export function TaskWorkspace({ desktopView, onDesktopView, onRewards, syncReport, onRetrySync }: {
  desktopView: DesktopTaskView; onDesktopView: (view: DesktopTaskView) => void; onRewards: () => void;
  syncReport: TaskSyncReport | null; onRetrySync: () => void;
}) {
  const desktop = useSyncExternalStore(observeLayout, () => window.matchMedia(desktopQuery).matches);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const [tasks, setTasks] = useState<LocalTask[]>([]);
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

  const props = { tasks, browserZone, now, readFailed, syncNotice: <TaskSyncNotice report={syncReport} onRetry={onRetrySync} /> };
  return desktop ? <DesktopTaskWorkspace {...props} view={desktopView} onView={onDesktopView} />
    : <MobileTaskWorkspace {...props} onRewards={onRewards} />;
}

export type TaskWorkspaceData = { tasks: LocalTask[]; browserZone: string; now: number; readFailed: boolean; syncNotice: ReactNode };

function MobileTaskWorkspace({ browserZone, tasks, now, readFailed, onRewards, syncNotice }: TaskWorkspaceData & { onRewards: () => void }) {
  const [displayZone, setDisplayZone] = useState(browserZone);
  const [view, setView] = useState<"list" | "trail">("list");
  const [filters, setFilters] = useState<TaskFilters>({ query: "", category: "", date: "", status: "active" });
  const [creating, setCreating] = useState(false);
  const [selection, setSelection] = useState<{ id: string; screen: "details" | "subtasks" } | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; firstStep?: boolean } | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [completionResult, setCompletionResult] = useState<CompletionResult | null>(null);
  const openedEditor = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const selectedTask = tasks.find(task => task.id === selection?.id);
  const screen = selectedTask ? selection?.screen : undefined;

  useLayoutEffect(() => {
    if (creating) document.getElementById("task-title")?.focus();
    else if (openedEditor.current) createButton.current?.focus();
  }, [creating]);

  useLayoutEffect(() => {
    if (!focusRequest) return;
    const heading = document.getElementById("tasks-title");
    const step = focusRequest.firstStep && document.getElementById("task-subtask-screen")?.querySelector<HTMLInputElement>(
      'input[type="checkbox"]:not(:checked):not([aria-disabled="true"])'
    );
    const target = step || document.getElementById(focusRequest.id) || heading;
    if (target === heading && screen) {
      document.getElementById("task-screen-back")?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    } else {
      target?.focus();
    }
  }, [focusRequest, screen]);

  const visible = visibleTasks(tasks, filters, displayZone, now);
  const current = view === "trail" ? nextTask(visible) : undefined;
  const nextAfterCompletion = completionResult && nextTask(visible.filter(task => task.id !== completionResult.task.id));
  const Collection = view === "trail" ? "ol" : "ul";
  const today = taskDateFormatter(displayZone).format(now);
  const todaySelected = filters.date === today && filters.status === "active";
  const pendingSelected = !filters.date && filters.status === "pending";
  const completedSelected = !filters.date && filters.status === "completed";
  const completed = visible.filter(task => task.status === "completed").length;
  const categoryCount = new Set(visible.map(task => task.category)).size;

  function openTask(task: LocalTask, firstStep = false) {
    setCreating(false);
    const hasOpenStep = firstStep && task.subtasks?.some(step => !step.completed);
    setSelection({ id: task.id, screen: hasOpenStep ? "subtasks" : "details" });
    setFocusRequest({ id: "tasks-title", firstStep });
  }

  function returnToTasks(focusId: string) {
    setSelection(null);
    setFocusRequest({ id: focusId });
  }

  function closeCompletion(next?: LocalTask) {
    setCompletionResult(null);
    if (completionResult?.response.outcome === "reopened") {
      setFocusRequest({ id: "tasks-title" });
      return;
    }
    setView("trail");
    if (next) openTask(next);
    else returnToTasks("saved-tasks-heading");
  }

  return <section aria-labelledby="tasks-title" className="tasks-workspace">
    {screen && <button id="task-screen-back" type="button" className="task-secondary task-screen-back" onClick={() => {
      if (screen === "subtasks" && selectedTask) {
        setSelection({ id: selectedTask.id, screen: "details" });
        setFocusRequest({ id: "task-view-subtasks" });
      } else {
        returnToTasks(`task-open-${selectedTask?.id}`);
      }
    }}>{screen === "subtasks" ? "Voltar aos detalhes" : "Voltar para tarefas"}</button>}
    <h1 id="tasks-title" className="tasks-screen-title" tabIndex={-1}>{screen === "subtasks" ? "Microtarefas"
      : screen === "details" ? "Detalhes da tarefa" : creating ? "Nova tarefa" : view === "trail" ? "Trilha de tarefas" : "Minhas tarefas"}</h1>
    {syncNotice}
    {!screen && <p>Tarefas salvas neste dispositivo.</p>}
    {!screen && !creating &&
      <button type="button" className="task-secondary" onClick={onRewards}>Histórico de recompensas</button>}
    <div className="task-create" hidden={Boolean(screen) || !creating}>
      <button type="button" className="task-secondary" onClick={() => setCreating(false)}>Voltar para tarefas</button>
      <TaskPresentation><TaskEditor browserZone={browserZone} persist={createTask} /></TaskPresentation>
    </div>
    {selectedTask && <div className="task-focused-content" data-task-id={selectedTask.id} key={selectedTask.id}>
      {screen === "details" && <><TaskDetails task={selectedTask} zone={displayZone} onSubtasks={() => {
        setSelection({ id: selectedTask.id, screen: "subtasks" });
        setFocusRequest({ id: "tasks-title" });
      }} onRemoved={() => returnToTasks("saved-tasks-heading")} />
        <TaskCompletion task={selectedTask} onResult={setCompletionResult} />
      </>}
      <div id="task-subtask-screen" hidden={screen !== "subtasks"}>
        <TaskSubtasks task={selectedTask} />
        {screen === "subtasks" && <>
          <TaskSyncStatus status={selectedTask.sync_status} />
          <TaskCompletion task={selectedTask} onResult={setCompletionResult} />
        </>}
      </div>
    </div>}
    {completionResult && <TaskCompletionResult result={completionResult}
      onClose={() => closeCompletion()} onNext={nextAfterCompletion ? () => closeCompletion(nextAfterCompletion) : undefined} />}
    {!selectedTask && <div className="saved-tasks-card">
      <div className="task-browser-header">
        <h2 id="saved-tasks-heading" tabIndex={-1}>Tarefas salvas</h2>
        <div className="task-view-switch" role="group" aria-label="Visualização">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
          <button type="button" aria-pressed={view === "trail"} onClick={() => setView("trail")}>Trilha</button>
        </div>
        <button type="button" ref={createButton} hidden={creating} onClick={() => {
          openedEditor.current = true;
          setCreating(true);
        }}>+ Criar tarefa</button>
      </div>
      {readFailed && <p role="alert">Não foi possível ler seus dados locais. Nenhum dado será apagado.</p>}
      <div className="task-quick-filters" role="group" aria-label="Filtros rápidos">
        <button type="button" aria-pressed={todaySelected}
          onClick={() => setFilters({ ...filters, date: todaySelected ? "" : today, status: "active" })}>Hoje</button>
        <button type="button" aria-pressed={pendingSelected}
          onClick={() => setFilters({ ...filters, date: "", status: pendingSelected ? "active" : "pending" })}>Pendentes</button>
        <button type="button" aria-pressed={completedSelected}
          onClick={() => setFilters({ ...filters, date: "", status: completedSelected ? "active" : "completed" })}>Concluídas</button>
      </div>
      <details className="task-filter-panel" open={showFilters} onToggle={event => setShowFilters(event.currentTarget.open)}>
        <summary>Filtros e busca</summary>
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
      </details>
      {view === "trail" && visible.length > 0 && <div className="task-trail-summary">
        <div>
          <h3>Seu progresso</h3>
          <p>{completed} de {visible.length} tarefas · {categoryCount} {categoryCount === 1 ? "categoria" : "categorias"}</p>
          <progress value={completed} max={visible.length} aria-label="Tarefas concluídas nesta visão" />
        </div>
        <img src={curiousPanda} alt="" width="80" height="80" />
      </div>}
      {current && <button type="button" className="task-next-action" onClick={() => openTask(current, true)}>Próxima pequena ação</button>}
      <Collection className={`saved-tasks${view === "trail" ? " task-trail" : ""}`}
        aria-label={view === "trail" ? "Trilha de tarefas" : "Tarefas salvas"} role="list">
        {visible.map((task, index) => <TaskCard key={task.id} task={task} zone={displayZone} now={now}
          current={task.id === current?.id} position={view === "trail" ? index + 1 : undefined}
          onOpen={() => openTask(task)} />)}
      </Collection>
      {visible.length === 0 && <p>{tasks.length === 0 ? "Nenhuma tarefa salva neste espaço." : "Nenhuma tarefa corresponde aos filtros."}</p>}
    </div>}
  </section>;
}
