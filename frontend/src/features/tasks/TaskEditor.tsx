import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  categories, codePoints, deadlineCandidates, deadlineUtc, rewardPreview, TaskInputError, validateEstimate,
  validateTask, validateTitle, wallAt, type Category, type LocalTask, type Priority, type Subtask, type TaskAttributes
} from "./attributes";
import { TaskIcon } from "./TaskIcon";

export function TaskEditor({ browserZone, initial, persist, onCancel, onSaved, desktop }: {
  browserZone: string;
  initial?: LocalTask;
  persist: (input: TaskAttributes, subtasks: Subtask[]) => Promise<unknown>;
  onCancel?: () => void;
  onSaved?: () => void;
  desktop?: { date: string | null; startWithSteps?: boolean };
}) {
  const editorId = useId();
  const prefix = initial ? editorId : "task";
  const initialZone = initial?.time_zone ?? browserZone;
  const initialWall = initial?.due_at ? wallAt(Date.parse(initial.due_at), initialZone) : "";
  const [zone, setZone] = useState(initialZone);
  const [wall, setWall] = useState(initialWall);
  const [choices, setChoices] = useState(() => initialWall ? deadlineCandidates(initialWall, initialZone) : []);
  const [initialOccurrence] = useState(() => choices.find(value => value.slice(0, 16) === initial?.due_at?.slice(0, 16)) ?? "");
  const [occurrence, setOccurrence] = useState(initialOccurrence);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState<Category>(initial?.category ?? "other");
  const [estimate, setEstimate] = useState(initial?.estimate_minutes?.toString() ?? "");
  const [priority, setPriority] = useState<Priority | "">(initial?.priority ?? "");
  const [date, setDate] = useState(desktop?.date ?? "");
  const [stage, setStage] = useState(desktop?.startWithSteps ? 2 : 1);
  const [steps, setSteps] = useState(() => (initial?.subtasks ?? []).map(step => ({
    ...step, minutes: step.estimate_minutes?.toString() ?? ""
  })));
  const [stepFocus, setStepFocus] = useState("");
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const estimateInput = useRef<HTMLInputElement>(null);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const twoStage = Boolean(desktop);

  useLayoutEffect(() => {
    if (!twoStage) return;
    if (stage === 1) titleInput.current?.focus();
    else stageHeading.current?.focus();
  }, [stage, twoStage]);

  useLayoutEffect(() => {
    if (stepFocus) document.getElementById(stepFocus)?.focus();
  }, [stepFocus]);

  useLayoutEffect(() => {
    if (!error) return;
    (document.getElementById(error.field) ?? errorMessage.current)?.focus();
  }, [error, stage]);

  function changeStep(id: string, values: { title?: string; minutes?: string }) {
    setSteps(current => current.map(step => step.id === id ? { ...step, ...values } : step));
  }

  function moveStep(index: number, direction: -1 | 1) {
    const next = [...steps];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setSteps(next);
  }

  function addStep() {
    const id = crypto.randomUUID();
    setSteps(current => [...current, { id, title: "", minutes: "", estimate_minutes: null, completed: false }]);
    setStepFocus(`${prefix}-step-${id}`);
  }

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
      const estimateField = estimateInput.current;
      const minutes = estimateField && (estimateField.value !== "" || estimateField.validity.badInput)
        ? estimateField.valueAsNumber : null;
      const keepDeadline = initial && wall === initialWall && zone === initialZone && occurrence === initialOccurrence;
      const attributes = validateTask({ title, description, category,
        due_at: keepDeadline ? initial.due_at : deadlineUtc(wall, zone, occurrence),
        ...(desktop && (date || initial?.trail_date) ? { trail_date: date || null } : {}),
        time_zone: zone, estimate_minutes: minutes, priority: priority || null });
      if ((event.nativeEvent as SubmitEvent).submitter?.id === `${prefix}-next`) {
        setStage(2);
        return;
      }
      const checklist: Subtask[] = [];
      if (desktop) for (const step of steps) {
        const stepMinutes = step.minutes === "" ? null : Number(step.minutes);
        try {
          const stepTitle = validateTitle(step.title);
          validateEstimate(stepMinutes);
          checklist.push({ id: step.id, title: stepTitle, estimate_minutes: stepMinutes, completed: step.completed });
        } catch (failure) {
          if (!(failure instanceof TaskInputError)) throw failure;
          const suffix = failure.field === "title" ? "step" : "minutes";
          setStage(2);
          setError({ field: `${prefix}-${suffix}-${step.id}`, message: failure.message });
          return;
        }
      }
      await persist(attributes, checklist);
      if (initial || desktop) onSaved?.();
      else {
        setTitle(""); setDescription("");
        setMessage("Tarefa salva neste dispositivo. Aguardando sincronização.");
        titleInput.current?.focus();
      }
    } catch (failure) {
      const fields: Record<string, string> = {
        title: "title", description: "description", category: "category",
        due_at: choices.length > 1 ? "occurrence" : "due", time_zone: "zone",
        estimate_minutes: "estimate", priority: "priority", trail_date: "date"
      };
      if (failure instanceof TaskInputError) {
        setStage(1);
        setError({ field: `${prefix}-${fields[failure.field]}`, message: failure.message });
      } else {
        const stale = failure instanceof Error && ["stale_task_version", "stale_subtask_revision", "task_archived"].includes(failure.message);
        setError({ field: "storage", message: stale
          ? "A tarefa mudou em outra aba. Feche e abra a edição novamente."
          : "Não foi possível salvar. Mantenha os campos e tente novamente." });
      }
    } finally { saving.current = false; setBusy(false); }
  }

  const invalid = (field: string) => error?.field === `${prefix}-${field}`;
  const described = (field: string) => invalid(field) ? `${prefix}-error` : undefined;
  const total = steps.reduce((sum, step) => {
    const value = Number(step.minutes);
    return Number.isInteger(value) && value > 0 && value <= 2_147_483_647 ? sum + value : sum;
  }, 0);
  const descriptionField = <div>
    <label htmlFor={`${prefix}-description`}>Descrição (opcional)</label>
    <textarea id={`${prefix}-description`} value={description} aria-invalid={invalid("description")}
      placeholder={desktop ? "Algo para lembrar?" : undefined}
      aria-describedby={described("description")} onChange={event => setDescription(event.target.value)} />
  </div>;
  const categoryField = <div>
    <label htmlFor={`${prefix}-category`}>Categoria (opcional)</label>
    <select id={`${prefix}-category`} value={category} onChange={event => setCategory(event.target.value as Category)}>
      {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </div>;
  const deadlineField = <div>
    <label htmlFor={`${prefix}-due`}>Prazo (opcional)</label>
    <input id={`${prefix}-due`} type="datetime-local" value={wall} aria-invalid={invalid("due")}
      aria-describedby={described("due")} onChange={event => changeDeadline(event.target.value, zone)} />
  </div>;
  const zoneField = <div>
    <label htmlFor={`${prefix}-zone`}>Fuso horário do prazo</label>
    <input id={`${prefix}-zone`} value={zone} aria-invalid={invalid("zone")}
      aria-describedby={described("zone")} onChange={event => changeDeadline(wall, event.target.value)} />
  </div>;
  const occurrenceField = choices.length > 1 && <div>
    <label htmlFor={`${prefix}-occurrence`}>Ocorrência do horário repetido</label>
    <select id={`${prefix}-occurrence`} value={occurrence} aria-invalid={invalid("occurrence")}
      aria-describedby={described("occurrence")} onChange={event => setOccurrence(event.target.value)}>
      <option value="">Escolha uma ocorrência</option>
      {choices.map((value, index) => <option key={value} value={value}>{index === 0 ? "Primeira" : "Segunda"} — {value}</option>)}
    </select>
  </div>;
  const estimateField = <div>
    <label htmlFor={`${prefix}-estimate`}>Estimativa em minutos (opcional)</label>
    <input id={`${prefix}-estimate`} ref={estimateInput} type="number" min="1" max="2147483647" step="1" value={estimate}
      aria-invalid={invalid("estimate")} aria-describedby={described("estimate")}
      onChange={event => setEstimate(event.target.value)} />
  </div>;
  const priorityField = <div>
    <label htmlFor={`${prefix}-priority`}>Prioridade (opcional)</label>
    <select id={`${prefix}-priority`} value={priority} onChange={event => setPriority(event.target.value as Priority | "")}>
      <option value="">Sem prioridade</option><option value="baixa">Baixa</option>
      <option value="media">Média</option><option value="alta">Alta</option>
    </select>
  </div>;

  return <form className="task-form" onSubmit={event => { void save(event); }} noValidate
    aria-label={initial ? "Editar tarefa" : "Nova tarefa"}>
    {desktop && onCancel && <button type="button" className="desktop-editor-close" aria-label="Cancelar"
      disabled={busy} onClick={onCancel}><TaskIcon name="close" /></button>}
    {desktop && <ol className="desktop-editor-stages" aria-label="Etapas da tarefa">
      <li aria-current={stage === 1 ? "step" : undefined}><span>1</span>Dados da tarefa</li>
      <li aria-current={stage === 2 ? "step" : undefined}><span>2</span>Microtarefas</li>
    </ol>}
    <fieldset className="task-editor-fields" hidden={stage !== 1} disabled={busy}>
      {!initial && !desktop && <h3>Informações da tarefa</h3>}
      <label htmlFor={`${prefix}-title`}>Título</label>
      <input id={`${prefix}-title`} ref={titleInput} value={title} required aria-required="true" data-editor-focus
        placeholder={desktop ? "Ex. Organizar o quarto" : undefined}
        aria-invalid={invalid("title")} aria-describedby={invalid("title") ? `${prefix}-count ${prefix}-error` : `${prefix}-count`}
        onChange={event => setTitle(Array.from(event.target.value).slice(0, 120).join(""))} />
      <span id={`${prefix}-count`} className="task-count">{codePoints(title)}/120 caracteres</span>
      {desktop ? <>
        <div className="task-editor-pair">{categoryField}{priorityField}</div>
        <div className="task-editor-pair">
          <div>
            <label htmlFor={`${prefix}-date`}>Dia na trilha</label>
            <input id={`${prefix}-date`} type="date" value={date} aria-invalid={invalid("date")}
              aria-describedby={described("date")} onChange={event => setDate(event.target.value)} />
          </div>
          {deadlineField}
        </div>
        <div className="task-editor-pair">{estimateField}{zoneField}</div>
        {occurrenceField}
        {descriptionField}
      </> : <div className="mobile-task-fields">
        {descriptionField}{categoryField}{deadlineField}{zoneField}{occurrenceField}{estimateField}{priorityField}
      </div>}
      <p className="reward-preview">{desktop && <TaskIcon name="star" />}{rewardPreview(category)}</p>
    </fieldset>
    {stage === 2 && <fieldset className="task-editor-fields" disabled={busy}>
      <h3 ref={stageHeading} tabIndex={-1} data-editor-focus>{title.trim() || "Microtarefas"}</h3>
      <p>Etapa opcional. Use as setas para mudar a ordem.</p>
      <ol className="desktop-step-drafts">
        {steps.map((step, index) => <li key={step.id}>
          <div className="desktop-step-order">
            <button type="button" aria-label={`Subir microtarefa ${index + 1}`} disabled={index === 0} onClick={() => moveStep(index, -1)}><TaskIcon name="up" /></button>
            <button type="button" aria-label={`Descer microtarefa ${index + 1}`} disabled={index === steps.length - 1} onClick={() => moveStep(index, 1)}><TaskIcon name="down" /></button>
          </div>
          <input id={`${prefix}-step-${step.id}`} aria-label={`Microtarefa ${index + 1}`} value={step.title}
            aria-invalid={invalid(`step-${step.id}`)} aria-describedby={described(`step-${step.id}`)}
            onChange={event => changeStep(step.id, { title: Array.from(event.target.value).slice(0, 120).join("") })} />
          <input id={`${prefix}-minutes-${step.id}`} aria-label={`Minutos da microtarefa ${index + 1}`}
            inputMode="numeric" value={step.minutes} placeholder="Min" aria-invalid={invalid(`minutes-${step.id}`)}
            aria-describedby={described(`minutes-${step.id}`)}
            onChange={event => changeStep(step.id, { minutes: event.target.value })} />
          <button className="desktop-step-remove" type="button" aria-label={`Remover microtarefa ${index + 1}`} onClick={() => {
            const adjacent = steps[index + 1] ?? steps[index - 1];
            setSteps(steps.filter(item => item.id !== step.id));
            setStepFocus(adjacent ? `${prefix}-step-${adjacent.id}` : `${prefix}-add`);
          }}><TaskIcon name="delete" /></button>
        </li>)}
      </ol>
      <button type="button" id={`${prefix}-add`} className="task-secondary" onClick={addStep}>+ Adicionar microtarefa</button>
      <div className="desktop-step-total">
        <p role="status">Total das microtarefas: {total} min</p>
        <button type="button" className="task-secondary" disabled={total === 0 || total > 2_147_483_647}
          onClick={() => setEstimate(String(total))}>Usar total como estimativa</button>
      </div>
    </fieldset>}
    {error && <p id={`${prefix}-error`} role="alert" tabIndex={-1} ref={errorMessage}>{error.message}</p>}
    <p role="status">{message}</p>
    <div className="task-editor-actions">
    {stage === 2 && <button type="button" className="task-secondary" disabled={busy} onClick={() => {
      setError(null);
      setStage(1);
    }}>Voltar</button>}
    <button type="submit" className={desktop ? stage === 1 ? "task-secondary" : "desktop-task-primary" : undefined}
      disabled={busy}>{busy ? "Salvando…" : initial ? "Salvar alterações" : "Salvar tarefa"}</button>
    {desktop && stage === 1 && <button id={`${prefix}-next`} type="submit" className="desktop-task-primary" disabled={busy}>
      <TaskIcon name="list" />Microtarefas
    </button>}
    {!desktop && onCancel && <button type="button" className="task-secondary" disabled={busy} onClick={onCancel}>Cancelar</button>}
    </div>
  </form>;
}
