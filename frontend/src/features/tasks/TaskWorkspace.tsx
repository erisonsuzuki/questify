import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  categories, codePoints, deadlineCandidates, deadlineUtc, deadlineLabel,
  rewardPreview, TaskInputError, type Category, type Priority, type LocalTask
} from "./attributes";
import { createTask, observeTasks } from "./repository";
import { TaskPresentation } from "./TaskPresentation";
import { TaskSubtasks } from "./TaskSubtasks";
import "./tasks.css";

export function TaskWorkspace() {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<Category>("other");
  const [wall, setWall] = useState("");
  const [zone, setZone] = useState(browserZone);
  const [occurrence, setOccurrence] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [estimate, setEstimate] = useState("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [displayZone, setDisplayZone] = useState(browserZone);
  const [tasks, setTasks] = useState<LocalTask[]>([]);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => observeTasks(setTasks, () => {
    setError({ field: "storage", message: "Não foi possível ler seus dados locais. Nenhum dado será apagado." });
  }), []);

  function changeDeadline(nextWall: string, nextZone: string) {
    setWall(nextWall); setZone(nextZone); setOccurrence("");
    try { setChoices(nextWall ? deadlineCandidates(nextWall, nextZone) : []); }
    catch { setChoices([]); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true; setBusy(true); setError(null); setMessage("");
    try {
      await createTask({ title, description, category, due_at: deadlineUtc(wall, zone, occurrence),
        time_zone: zone, estimate_minutes: estimate === "" ? null : Number(estimate), priority: priority || null });
      setTitle(""); setDescription("");
      setMessage("Tarefa salva neste dispositivo. Aguardando sincronização.");
      form.current?.querySelector<HTMLInputElement>("#task-title")?.focus();
    } catch (failure) {
      const next = failure instanceof TaskInputError
        ? { field: failure.field, message: failure.message }
        : { field: "storage", message: "Não foi possível salvar. Sua tarefa não foi confirmada; mantenha os campos e tente novamente." };
      setError(next);
      const fieldIds: Record<string, string> = {
        title: "task-title", description: "task-description", category: "task-category",
        due_at: choices.length > 1 ? "task-occurrence" : "task-due", time_zone: "task-zone",
        estimate_minutes: "task-estimate", priority: "task-priority"
      };
      if (fieldIds[next.field]) form.current?.querySelector<HTMLElement>(`#${fieldIds[next.field]}`)?.focus();
    } finally { saving.current = false; setBusy(false); }
  }

  const invalid = (field: string) => error?.field === field;
  const described = (field: string) => invalid(field) ? "task-error" : undefined;

  const taskForm = (
    <form className="task-form" ref={form} onSubmit={event => { void save(event); }} noValidate aria-label="Nova tarefa">
      <h3>Informações da tarefa</h3>
      <label htmlFor="task-title">Título</label>
      <input id="task-title" value={title} required aria-required="true"
        aria-invalid={invalid("title")} aria-describedby={invalid("title") ? "task-count task-error" : "task-count"}
        onChange={event => setTitle(Array.from(event.target.value).slice(0, 120).join(""))} />
      <span id="task-count">{codePoints(title)}/120 caracteres</span>
      <label htmlFor="task-description">Descrição (opcional)</label>
      <textarea id="task-description" value={description} aria-invalid={invalid("description")}
        aria-describedby={described("description")} onChange={event => setDescription(event.target.value)} />
      <label htmlFor="task-category">Categoria (opcional)</label>
      <select id="task-category" value={category} onChange={event => setCategory(event.target.value as Category)}>
        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <label htmlFor="task-due">Prazo (opcional)</label>
      <input id="task-due" type="datetime-local" value={wall} aria-invalid={invalid("due_at")}
        aria-describedby={described("due_at")} onChange={event => changeDeadline(event.target.value, zone)} />
      <label htmlFor="task-zone">Fuso horário do prazo</label>
      <input id="task-zone" value={zone} aria-invalid={invalid("time_zone")} aria-describedby={described("time_zone")}
        onChange={event => changeDeadline(wall, event.target.value)} />
      {choices.length > 1 && <><label htmlFor="task-occurrence">Ocorrência do horário repetido</label>
        <select id="task-occurrence" value={occurrence} aria-invalid={invalid("due_at")}
          aria-describedby={described("due_at")} onChange={event => setOccurrence(event.target.value)}>
          <option value="">Escolha uma ocorrência</option>
          {choices.map((value, index) => <option key={value} value={value}>{index === 0 ? "Primeira" : "Segunda"} — {value}</option>)}
        </select></>}
      <label htmlFor="task-estimate">Estimativa em minutos (opcional)</label>
      <input id="task-estimate" type="number" min="1" max="2147483647" step="1" value={estimate}
        aria-invalid={invalid("estimate_minutes")} aria-describedby={described("estimate_minutes")}
        onChange={event => setEstimate(event.target.value)} />
      <label htmlFor="task-priority">Prioridade (opcional)</label>
      <select id="task-priority" value={priority} onChange={event => setPriority(event.target.value as Priority | "")}>
        <option value="">Sem prioridade</option><option value="baixa">Baixa</option>
        <option value="media">Média</option><option value="alta">Alta</option>
      </select>
      <p className="reward-preview">{rewardPreview(category)}</p>
      {error && <p id="task-error" role="alert">{error.message}</p>}
      <p role="status">{message}</p>
      <button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar tarefa"}</button>
    </form>
  );

  return <section aria-labelledby="tasks-title" className="tasks-workspace">
    <h2 id="tasks-title">Tarefas</h2>
    <p>Salvas neste dispositivo. A sincronização e a conclusão de tarefas ainda não estão disponíveis nesta etapa.</p>
    <TaskPresentation>{taskForm}</TaskPresentation>
    <div className="saved-tasks-card">
      <h3>Tarefas salvas</h3>
      <label htmlFor="task-display-zone">Fuso de exibição</label>
      <select id="task-display-zone" value={displayZone} onChange={event => setDisplayZone(event.target.value)}>
        {[...new Set([browserZone, "America/Sao_Paulo", "UTC"])].map(value => <option key={value} value={value}>{value}</option>)}
      </select>
      <ul className="saved-tasks" aria-label="Tarefas salvas">
        {tasks.map(task => <li key={task.id} data-task-id={task.id}>
          <h3>{task.title}</h3><p>{task.description}</p>
          <p>{categories[task.category]} · Pendente · {deadlineLabel(task.due_at, displayZone)}</p>
          <p>Estimativa: {task.estimate_minutes === null ? "não informada" : `${task.estimate_minutes} min`}; prioridade: {task.priority ?? "não informada"}</p>
          <p className="reward-preview">{rewardPreview(task.category)}</p><p>Aguardando sincronização</p>
          <TaskSubtasks task={task} />
        </li>)}
      </ul>
      {tasks.length === 0 && <p>Nenhuma tarefa salva neste espaço.</p>}
    </div>
  </section>;
}
