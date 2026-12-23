import { useLayoutEffect, useRef, useState } from "react";
import { categories, deadlineLabel, isTrailDate, rewardPreview, type LocalTask } from "./attributes";
import { createTask } from "./repository";
import { TaskActions } from "./TaskActions";
import { TaskEditor } from "./TaskEditor";
import { TaskSubtasks } from "./TaskSubtasks";
import { TaskCompletion, type CompletionResult } from "./TaskCompletion";
import { TaskCompletionResult } from "./TaskCompletionResult";
import { taskSyncLabel, TaskSyncStatus } from "./TaskSyncStatus";
import { categoryIcons, TaskIcon } from "./TaskIcon";
import {
  nextTask, taskDateFormatter, taskDisplayStatus, taskTrailDate, visibleTasks, type DesktopTaskView, type TaskFilters
} from "./task-navigation";
import type { TaskWorkspaceData } from "./TaskWorkspace";
import curiousPanda from "../../brand/panda-curious.png";
import idlePanda from "../../brand/task-idle-panda.png";
import trailPanda from "../../brand/task-panda.webp";
import valley from "../../brand/task-valley.webp";
import "./desktop-tasks.css";

const statusLabels = { archived: "Arquivada", pending: "Pendente", completed: "Concluída", overdue: "Atrasada" };
const mapPoints = [
  [[46, 57]],
  [[39, 71], [58, 43]],
  [[38, 79], [60, 55], [43, 30]],
  [[36, 85], [60, 65], [41, 45], [60, 25]],
  [[34, 88], [59, 72], [42, 55], [61, 38], [47, 21]]
];
const pageSize = mapPoints.length;
const dayLabel = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });
const toolbarDayLabel = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" });

function formatDay(day: string) {
  return dayLabel.format(new Date(`${day.padStart(10, "0")}T12:00:00Z`));
}

function shiftDay(day: string, direction: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + direction);
  const shifted = date.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(shifted) && !shifted.startsWith("0000") ? shifted : day;
}

export function DesktopTaskWorkspace({ tasks, browserZone, now, readFailed, syncNotice, view, onView }: TaskWorkspaceData & {
  view: DesktopTaskView; onView: (view: DesktopTaskView) => void;
}) {
  const [zone, setZone] = useState(browserZone);
  const today = taskDateFormatter(zone).format(now);
  const [day, setDay] = useState("");
  const [scope, setScope] = useState<"day" | "all" | "undated">("day");
  const selectedDay = day || today;
  const [filters, setFilters] = useState<TaskFilters>({ query: "", category: "", date: "", status: "active" });
  const [selectedId, setSelectedId] = useState<string>();
  const [segment, setSegment] = useState<number>();
  const [creating, setCreating] = useState(false);
  const [dateDraft, setDateDraft] = useState<string | null>(null);
  const choosingDate = dateDraft !== null;
  const [notice, setNotice] = useState("");
  const [completionResult, setCompletionResult] = useState<CompletionResult | null>(null);
  const deadlineTime = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, hour: "2-digit", minute: "2-digit" });
  const dialog = useRef<HTMLDialogElement>(null);
  const createOpener = useRef<HTMLButtonElement>(null);
  const createInvoker = useRef<HTMLButtonElement | null>(null);
  const dateOpener = useRef<HTMLButtonElement>(null);
  const dateDialog = useRef<HTMLDialogElement>(null);
  const collectionHeading = useRef<HTMLHeadingElement>(null);
  const saving = useRef(false);
  const statusFilter = view === "trail" && filters.status === "archived" ? "active" : filters.status;
  const matching = visibleTasks(tasks, { ...filters, status: statusFilter }, zone, now).filter(task => {
    if (scope === "all") return true;
    return taskTrailDate(task) === (scope === "day" ? selectedDay : null);
  });
  const selected = matching.find(task => task.id === selectedId) ?? nextTask(matching) ?? matching[0];
  const nextAfterCompletion = completionResult && nextTask(matching.filter(task => task.id !== completionResult.task.id));
  const selectedTaskDay = selected && taskTrailDate(selected);
  const finished = matching.filter(task => task.status === "completed").length;
  const pageCount = Math.ceil(matching.length / pageSize);
  const selectedPage = selected ? Math.floor(matching.indexOf(selected) / pageSize) : 0;
  const page = Math.min(segment ?? selectedPage, Math.max(0, pageCount - 1));
  const map = view === "trail";
  const nodes = matching.slice(page * pageSize, (page + 1) * pageSize);
  const points = mapPoints[nodes.length - 1] ?? [];
  const route = points.map(([x, y], index) => index === 0 ? `M ${x} ${y}` :
    `C ${points[index - 1][0]} ${points[index - 1][1] - 8}, ${x} ${y + 8}, ${x} ${y}`).join(" ");

  useLayoutEffect(() => {
    if (creating) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [creating]);

  useLayoutEffect(() => {
    if (choosingDate) {
      dateDialog.current?.showModal();
      dateDialog.current?.querySelector("input")?.focus();
    }
  }, [choosingDate]);

  function chooseDay(value: string) {
    setScope("day");
    setDay(value);
    setSegment(undefined);
  }

  function chooseTask(id: string) {
    setSelectedId(id);
    setSegment(undefined);
  }

  function openCreator(opener: HTMLButtonElement) {
    createInvoker.current = opener;
    setCreating(true);
  }

  function closeCompletion(next?: LocalTask) {
    if (completionResult?.response.outcome !== "reopened") onView("trail");
    if (next) {
      chooseTask(next.id);
      setFilters(previous => ({ ...previous, status: "active" }));
    }
    setCompletionResult(null);
    collectionHeading.current?.focus();
  }

  function taskButton(task: LocalTask, index: number) {
    const status = taskDisplayStatus(task, now);
    const steps = task.subtasks ?? [];
    const [x, y] = points[index] ?? [];
    return <button type="button" key={task.id} className={map ? "desktop-task-node" : "task-row desktop-task-row"}
      style={map ? { left: `${x}%`, top: `${y}%` } : undefined}
      data-side={map && x > 50 ? "left" : undefined}
      data-status={status}
      aria-pressed={selected?.id === task.id} aria-label={task.title}
      aria-describedby={`desktop-task-meta-${task.id}`} onClick={() => chooseTask(task.id)}>
      <span className="desktop-node-marker" data-status={status} aria-hidden="true">
        <TaskIcon name={status === "completed" ? "check" : categoryIcons[task.category]} />
      </span>
      <span className="desktop-node-caption">
        <strong>{task.title}</strong>
        <small id={`desktop-task-meta-${task.id}`}>
          {map && status === "pending" ? (task.due_at ? deadlineTime.format(new Date(task.due_at)) : "Sem horário")
            : statusLabels[status]}
          {!map && ` · ${categories[task.category]}`}
          {status !== "completed" && steps.length > 0 && ` · ${steps.filter(step => step.completed).length}/${steps.length} passos`}
          <span className={map ? "desktop-sr-only" : undefined}>{` · ${taskSyncLabel(task.sync_status, true)}`}</span>
        </small>
      </span>
      {map && selected?.id === task.id && <img className="desktop-node-panda" src={trailPanda} alt="" />}
    </button>;
  }

  return <section className="tasks-workspace desktop-tasks" aria-labelledby="tasks-title">
    <div className="desktop-task-toolbar">
      <div className="desktop-toolbar-heading">
        <h1 id="tasks-title" tabIndex={-1}>{map ? "Minha trilha" : "Tarefas"}</h1>
        <button type="button" className="task-secondary desktop-date-trigger" ref={dateOpener} aria-haspopup="dialog"
          onClick={() => setDateDraft(selectedDay)}>
          <TaskIcon name="calendar" />{selectedDay === today && "Hoje, "}
          {toolbarDayLabel.format(new Date(`${selectedDay}T12:00:00Z`))}<TaskIcon name="down" />
        </button>
      </div>
      <button type="button" className="desktop-task-primary" ref={createOpener} aria-haspopup="dialog"
        onClick={event => openCreator(event.currentTarget)}>
        <TaskIcon name="plus" />Nova tarefa
      </button>
    </div>
    <p className={notice ? "desktop-task-notice" : "desktop-sr-only"}>
      {!notice && "Tarefas salvas neste dispositivo."}
      <span role="status">{notice}</span>
    </p>
    {syncNotice}
    {readFailed && <p role="alert">Não foi possível ler seus dados locais. Nenhum dado será apagado.</p>}
    <div className="desktop-task-controls">
    <div className="desktop-day-controls" role="group" aria-label="Dia da trilha">
      <button type="button" className="task-secondary" aria-label="Dia anterior" onClick={() => chooseDay(shiftDay(selectedDay, -1))}><TaskIcon name="left" /></button>
      <button type="button" className="task-secondary" aria-label="Próximo dia" onClick={() => chooseDay(shiftDay(selectedDay, 1))}><TaskIcon name="right" /></button>
      <button type="button" className="task-secondary" onClick={() => chooseDay("")}>Hoje</button>
      <div className="task-view-switch" role="group" aria-label="Período">
        <button type="button" aria-pressed={scope === "day"} onClick={() => chooseDay(day)}>Por dia</button>
        <button type="button" aria-pressed={scope === "all"} onClick={() => { setScope("all"); setSegment(undefined); }}>Todas</button>
        <button type="button" aria-pressed={scope === "undated"} onClick={() => { setScope("undated"); setSegment(undefined); }}>Sem dia</button>
      </div>
    </div>
    <details className="task-filter-panel">
      <summary>Filtros e busca</summary>
      <div className="task-filters">
        <div><label htmlFor="task-search">Buscar tarefas</label>
          <input id="task-search" type="search" value={filters.query}
            onChange={event => { setFilters({ ...filters, query: event.target.value }); setSegment(undefined); }} /></div>
        <div><label htmlFor="task-filter-category">Filtrar por categoria</label>
          <select id="task-filter-category" value={filters.category} onChange={event => {
            setFilters({ ...filters, category: event.target.value as TaskFilters["category"] }); setSegment(undefined);
          }}>
            <option value="">Todas</option>
            {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></div>
        <div><label htmlFor="task-filter-status">Filtrar por situação</label>
          <select id="task-filter-status" value={statusFilter} onChange={event => {
            const status = event.target.value as TaskFilters["status"];
            if (status === "archived") onView("list");
            setFilters({ ...filters, status }); setSegment(undefined);
          }}>
            <option value="active">Não arquivadas</option><option value="pending">Pendentes</option>
            <option value="overdue">Atrasadas</option><option value="completed">Concluídas</option>
            <option value="archived">Arquivadas</option>
          </select></div>
        <div><label htmlFor="task-display-zone">Fuso de exibição</label>
          <select id="task-display-zone" value={zone} onChange={event => { setZone(event.target.value); setSegment(undefined); }}>
            {[...new Set([browserZone, "America/Sao_Paulo", "UTC"])].map(value => <option key={value}>{value}</option>)}
          </select></div>
      </div>
    </details>
    </div>
    <div className="desktop-task-grid">
      <section className={map ? "desktop-task-map" : "desktop-task-list"} aria-labelledby="desktop-collection-heading">
        {map && <img className="desktop-valley" src={valley} alt="" />}
        <div className={map && !matching.length ? "desktop-sr-only" : "desktop-map-progress"}>
          <div className="desktop-map-legend">
            <h2 id="desktop-collection-heading" tabIndex={-1} ref={collectionHeading}>
              {map ? <><span className="desktop-sr-only">Trilha de tarefas</span><span aria-hidden="true">Progresso {scope === "day" ? "do dia" : "da trilha"}</span></> : "Tarefas salvas"}
            </h2>
            {map && matching.length > 0 && <strong>{finished} de {matching.length}<span className="desktop-sr-only"> tarefas concluídas</span></strong>}
          </div>
          {map && matching.length > 0 && <>
            <progress value={finished} max={matching.length} aria-label="Tarefas concluídas nesta visão" />
          </>}
          <p className={map ? "desktop-sr-only" : undefined}>{scope === "day" ? formatDay(selectedDay) : scope === "all" ? "Todos os dias" : "Sem dia na trilha"}</p>
        </div>
        {matching.length === 0 && <div className="desktop-empty-trail">
          {map && <img src={curiousPanda} alt="" />}
          <h3>{tasks.length ? "Nenhuma tarefa encontrada" : "Uma nova trilha"}</h3>
          <p>{tasks.length ? "Escolha outro dia ou ajuste os filtros." : "Escolha uma tarefa pequena para começar."}</p>
          {map && tasks.length === 0 && <button type="button" className="desktop-task-primary"
            aria-haspopup="dialog" onClick={event => openCreator(event.currentTarget)}>
            <TaskIcon name="plus" />Criar primeira tarefa
          </button>}
        </div>}
        {map && points.length > 1 && <svg className="desktop-map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={route} />
          <path d={route} />
          <path d={route} />
        </svg>}
        {map ? nodes.map(taskButton) : matching.map(taskButton)}
        {map && pageCount > 1 && <div className="desktop-map-pages">
          <button type="button" className="task-secondary" disabled={page === 0} onClick={() => setSegment(page - 1)}>Trecho anterior</button>
          <span aria-live="polite">{page + 1} / {pageCount}</span>
          <button type="button" className="task-secondary" disabled={page + 1 === pageCount} onClick={() => setSegment(page + 1)}>Próximo trecho</button>
        </div>}
      </section>
      {selected ? <aside key={selected.id} className="desktop-task-panel task-details" aria-labelledby="desktop-selected-task">
        <TaskActions task={selected} desktop={{ badge: <p className="task-status"><TaskIcon name={categoryIcons[selected.category]} />
          {categories[selected.category]} · {statusLabels[taskDisplayStatus(selected, now)]}</p> }} onRemoved={() => {
          setSelectedId(undefined);
          setSegment(undefined);
          collectionHeading.current?.focus();
        }}>
          <h2 id="desktop-selected-task">{selected.title}</h2>
          <p className="desktop-task-meta">
            {selectedTaskDay && <span><TaskIcon name="calendar" />{formatDay(selectedTaskDay)}</span>}
            <span><TaskIcon name="clock" />{deadlineLabel(selected.due_at, zone)}</span>
            {selected.estimate_minutes != null && <span>{selected.estimate_minutes} min</span>}
            {selected.priority && <span><TaskIcon name="flag" />{selected.priority}</span>}
          </p>
          {selected.description && <p className="desktop-task-description">{selected.description}</p>}
          <TaskSubtasks task={selected} compact />
        </TaskActions>
        <p className="reward-preview"><TaskIcon name="star" />
          <span>{selected.reward ? "Recompensa recebida" : rewardPreview(selected.category)}</span>
        </p>
        <TaskSyncStatus status={selected.sync_status} />
        <TaskCompletion task={selected} desktop onResult={result => {
          setNotice("");
          setCompletionResult(result);
        }} />
      </aside> : <aside className="desktop-task-panel desktop-task-panel-empty task-details" aria-labelledby="desktop-empty-selection">
        <img src={idlePanda} alt="" />
        <h2 id="desktop-empty-selection">Sem tarefa selecionada</h2>
        <p>Crie uma tarefa ou escolha outro dia.</p>
      </aside>}
    </div>
    {completionResult && <TaskCompletionResult result={completionResult} desktop
      onClose={() => closeCompletion()} onNext={nextAfterCompletion ? () => closeCompletion(nextAfterCompletion) : undefined} />}
    {choosingDate && <dialog className="task-dialog desktop-task-dialog desktop-date-dialog" ref={dateDialog} aria-labelledby="desktop-date-title"
      onClose={() => { setDateDraft(null); dateOpener.current?.focus(); }}>
      <h2 id="desktop-date-title">Escolher dia</h2>
      <button type="button" className="desktop-editor-close" aria-label="Fechar seletor de dia"
        onClick={() => dateDialog.current?.close()}><TaskIcon name="close" /></button>
      <form className="desktop-date-form" onSubmit={event => {
        event.preventDefault();
        if (!isTrailDate(dateDraft)) return;
        chooseDay(dateDraft);
        dateDialog.current?.close();
      }}>
        <div>
          <label htmlFor="desktop-date-input">Dia da trilha</label>
          <input id="desktop-date-input" type="date" min="0001-01-01" max="9999-12-31" required
            value={dateDraft} onChange={event => setDateDraft(event.target.value)} />
        </div>
        <div className="desktop-date-shortcuts">
          {["Ontem", "Hoje", "Amanhã"].map((label, index) => <button type="button" className="task-secondary"
            key={label} onClick={() => {
              chooseDay(index === 1 ? "" : shiftDay(today, index - 1));
              dateDialog.current?.close();
            }}>{label}</button>)}
        </div>
        <button type="submit" className="desktop-task-primary">Ver tarefas</button>
      </form>
    </dialog>}
    {creating && <dialog className="task-dialog desktop-task-dialog" ref={dialog} aria-labelledby="desktop-create-title"
      onCancel={event => { if (saving.current) event.preventDefault(); }}
      onClose={() => {
        setCreating(false);
        const invoker = createInvoker.current;
        createInvoker.current = null;
        (invoker?.isConnected ? invoker : createOpener.current)?.focus();
      }}>
      <h2 id="desktop-create-title">Nova tarefa</h2>
      <TaskEditor browserZone={browserZone} desktop={{ date: scope === "undated" ? null : scope === "all" ? today : selectedDay }}
        persist={async (input, steps) => {
          saving.current = true;
          try {
            const task = await createTask(input, steps);
            const date = taskTrailDate(task);
            if (scope === "day") {
              if (date) chooseDay(date);
              else setScope("undated");
            } else if (scope === "undated" && date) {
              chooseDay(date);
            }
            setFilters({ query: "", category: "", date: "", status: "active" });
            chooseTask(task.id);
            setNotice("Tarefa salva neste dispositivo.");
          } finally { saving.current = false; }
        }} onCancel={() => dialog.current?.close()} onSaved={() => {
          createInvoker.current = createOpener.current;
          dialog.current?.close();
        }} />
    </dialog>}
  </section>;
}
