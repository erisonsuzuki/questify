import { useId, useRef, useState, type FormEvent } from "react";
import {
  categories, codePoints, deadlineCandidates, deadlineUtc, rewardPreview, TaskInputError, wallAt,
  type Category, type LocalTask, type Priority, type TaskAttributes
} from "./attributes";

export function TaskEditor({ browserZone, initial, persist, onCancel, onSaved }: {
  browserZone: string;
  initial?: LocalTask;
  persist: (input: TaskAttributes) => Promise<unknown>;
  onCancel?: () => void;
  onSaved?: () => void;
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
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const estimateInput = useRef<HTMLInputElement>(null);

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
      await persist({ title, description, category, due_at: keepDeadline ? initial.due_at : deadlineUtc(wall, zone, occurrence),
        time_zone: zone, estimate_minutes: minutes, priority: priority || null });
      if (initial) onSaved?.();
      else {
        setTitle(""); setDescription("");
        setMessage("Tarefa salva neste dispositivo. Aguardando sincronização.");
        titleInput.current?.focus();
      }
    } catch (failure) {
      const next = failure instanceof TaskInputError
        ? { field: failure.field, message: failure.message }
        : { field: "storage", message: failure instanceof Error && failure.message === "stale_task_version"
          ? "A tarefa mudou em outra aba. Feche e abra a edição novamente."
          : "Não foi possível salvar. Mantenha os campos e tente novamente." };
      setError(next);
      const fields: Record<string, string> = {
        title: "title", description: "description", category: "category",
        due_at: choices.length > 1 ? "occurrence" : "due", time_zone: "zone",
        estimate_minutes: "estimate", priority: "priority"
      };
      if (fields[next.field]) document.getElementById(`${prefix}-${fields[next.field]}`)?.focus();
    } finally { saving.current = false; setBusy(false); }
  }

  const invalid = (field: string) => error?.field === field;
  const described = (field: string) => invalid(field) ? `${prefix}-error` : undefined;

  return <form className="task-form" onSubmit={event => { void save(event); }} noValidate
    aria-label={initial ? "Editar tarefa" : "Nova tarefa"}>
    {!initial && <h3>Informações da tarefa</h3>}
    <label htmlFor={`${prefix}-title`}>Título</label>
    <input id={`${prefix}-title`} ref={titleInput} value={title} required aria-required="true"
      aria-invalid={invalid("title")} aria-describedby={invalid("title") ? `${prefix}-count ${prefix}-error` : `${prefix}-count`}
      onChange={event => setTitle(Array.from(event.target.value).slice(0, 120).join(""))} />
    <span id={`${prefix}-count`} className="task-count">{codePoints(title)}/120 caracteres</span>
    <label htmlFor={`${prefix}-description`}>Descrição (opcional)</label>
    <textarea id={`${prefix}-description`} value={description} aria-invalid={invalid("description")}
      aria-describedby={described("description")} onChange={event => setDescription(event.target.value)} />
    <label htmlFor={`${prefix}-category`}>Categoria (opcional)</label>
    <select id={`${prefix}-category`} value={category} onChange={event => setCategory(event.target.value as Category)}>
      {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    <label htmlFor={`${prefix}-due`}>Prazo (opcional)</label>
    <input id={`${prefix}-due`} type="datetime-local" value={wall} aria-invalid={invalid("due_at")}
      aria-describedby={described("due_at")} onChange={event => changeDeadline(event.target.value, zone)} />
    <label htmlFor={`${prefix}-zone`}>Fuso horário do prazo</label>
    <input id={`${prefix}-zone`} value={zone} aria-invalid={invalid("time_zone")}
      aria-describedby={described("time_zone")} onChange={event => changeDeadline(wall, event.target.value)} />
    {choices.length > 1 && <><label htmlFor={`${prefix}-occurrence`}>Ocorrência do horário repetido</label>
      <select id={`${prefix}-occurrence`} value={occurrence} aria-invalid={invalid("due_at")}
        aria-describedby={described("due_at")} onChange={event => setOccurrence(event.target.value)}>
        <option value="">Escolha uma ocorrência</option>
        {choices.map((value, index) => <option key={value} value={value}>{index === 0 ? "Primeira" : "Segunda"} — {value}</option>)}
      </select></>}
    <label htmlFor={`${prefix}-estimate`}>Estimativa em minutos (opcional)</label>
    <input id={`${prefix}-estimate`} ref={estimateInput} type="number" min="1" max="2147483647" step="1" value={estimate}
      aria-invalid={invalid("estimate_minutes")} aria-describedby={described("estimate_minutes")}
      onChange={event => setEstimate(event.target.value)} />
    <label htmlFor={`${prefix}-priority`}>Prioridade (opcional)</label>
    <select id={`${prefix}-priority`} value={priority} onChange={event => setPriority(event.target.value as Priority | "")}>
      <option value="">Sem prioridade</option><option value="baixa">Baixa</option>
      <option value="media">Média</option><option value="alta">Alta</option>
    </select>
    <p className="reward-preview">{rewardPreview(category)}</p>
    {error && <p id={`${prefix}-error`} role="alert">{error.message}</p>}
    <p role="status">{message}</p>
    <button type="submit" disabled={busy}>{busy ? "Salvando…" : initial ? "Salvar alterações" : "Salvar tarefa"}</button>
    {onCancel && <button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>}
  </form>;
}
