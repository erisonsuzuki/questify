import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { TaskInputError, type LocalTask } from "./attributes";
import { changeSubtasks, type SubtaskChange } from "./repository";

export function TaskSubtasks({ task, compact = false }: { task: LocalTask; compact?: boolean }) {
  const id = useId();
  const titleField = useRef<HTMLInputElement>(null);
  const estimateField = useRef<HTMLInputElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [estimate, setEstimate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const subtasks = task.subtasks ?? [];
  const archived = Boolean(task.archived_at);
  const readOnly = archived || (compact && task.status === "completed");
  const completed = subtasks.filter(step => step.completed).length;
  const percentage = subtasks.length === 0 ? 0 : Math.round(completed * 100 / subtasks.length);

  useLayoutEffect(() => {
    if (adding) titleField.current?.focus();
  }, [adding]);

  async function apply(change: SubtaskChange) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await changeSubtasks(task.id, change);
      if (change.type === "add") {
        setTitle("");
        setEstimate("");
        titleField.current?.focus();
      }
    } catch (failure) {
      if (failure instanceof TaskInputError) {
        setError({ field: failure.field, message: failure.message });
        const field = failure.field === "title" ? titleField : estimateField;
        field.current?.focus();
      } else {
        setError({ message: "Não foi possível salvar a alteração. Tente novamente." });
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = estimateField.current;
    const minutes = input && (input.value !== "" || input.validity.badInput) ? input.valueAsNumber : null;
    void apply({ type: "add", title, estimate_minutes: minutes });
  }

  return <div className="task-subtasks">
    <div className="subtask-progress">
      <h2>{compact ? "Microtarefas" : task.title}</h2>
      {subtasks.length > 0 ? <>
        <p role="status">Progresso: {completed}/{subtasks.length} ({percentage}%)</p>
        <progress value={completed} max={subtasks.length} aria-label="Microtarefas concluídas" />
      </> : <p>Nenhuma microtarefa adicionada.</p>}
    </div>
    {subtasks.length > 0 &&
      <ol className="subtask-list" aria-label="Microtarefas" role="list">
        {subtasks.map((step, index) => <li key={step.id}>
          <label className="subtask-toggle">
            <input type="checkbox" checked={step.completed} disabled={readOnly} aria-disabled={busy || readOnly}
              aria-describedby={step.estimate_minutes === null ? undefined : `${id}-estimate-${step.id}`}
              onChange={event => { void apply({
                type: "set_completed", id: step.id, completed: event.currentTarget.checked
              }); }} />
            <span>{step.title}</span>
          </label>
          {step.estimate_minutes !== null && <p id={`${id}-estimate-${step.id}`}>{step.estimate_minutes} min</p>}
          {!compact && !archived && subtasks.length > 1 && <div className="subtask-order">
            <button type="button" aria-label={`Subir: ${step.title}`} aria-disabled={busy || index === 0}
              onClick={() => { if (index > 0) void apply({ type: "move", id: step.id, direction: -1 }); }}>Subir</button>
            <button type="button" aria-label={`Descer: ${step.title}`}
              aria-disabled={busy || index === subtasks.length - 1}
              onClick={() => { if (index < subtasks.length - 1) void apply({ type: "move", id: step.id, direction: 1 }); }}>Descer</button>
          </div>}
        </li>)}
      </ol>}
    {!compact && !archived && <button type="button" className="task-secondary subtask-add-button" ref={addButton}
      aria-expanded={adding} aria-controls={`${id}-form`} onClick={() => setAdding(!adding)}>+ Adicionar microtarefa</button>}
    {!compact && !archived && <form id={`${id}-form`} aria-label="Nova microtarefa" hidden={!adding} noValidate onSubmit={add}>
      <label htmlFor={`${id}-title`}>Título da microtarefa</label>
      <input id={`${id}-title`} ref={titleField} value={title} required readOnly={busy}
        aria-invalid={error?.field === "title"} aria-describedby={error?.field === "title" ? `${id}-error` : undefined}
        onChange={event => setTitle(Array.from(event.target.value).slice(0, 120).join(""))} />
      <label htmlFor={`${id}-estimate`}>Estimativa da microtarefa em minutos (opcional)</label>
      <input id={`${id}-estimate`} ref={estimateField} type="number" min="1" max="2147483647" step="1"
        value={estimate} readOnly={busy} aria-invalid={error?.field === "estimate_minutes"}
        aria-describedby={error?.field === "estimate_minutes" ? `${id}-error` : undefined}
        onChange={event => setEstimate(event.target.value)} />
      {error && <p id={`${id}-error`} role="alert">{error.message}</p>}
      <button type="submit" disabled={busy}>Adicionar microtarefa</button>
      <button type="button" className="task-secondary" disabled={busy} onClick={() => {
        setAdding(false);
        addButton.current?.focus();
      }}>Cancelar</button>
    </form>}
    {compact && error && <p role="alert">{error.message}</p>}
    {!compact && !archived && completed < subtasks.length && <>
      <button type="button" className="completion-preview" ref={previewButton} aria-haspopup="dialog"
        onClick={() => {
          previewDialog.current?.showModal();
          cancelButton.current?.focus();
        }}>Prévia de conclusão</button>
      <dialog className="task-dialog" ref={previewDialog} aria-labelledby={`${id}-preview-title`}
        aria-describedby={`${id}-preview-description`} onClose={() => previewButton.current?.focus()}>
        <h4 id={`${id}-preview-title`}>Concluir mesmo com passos pendentes?</h4>
        <p id={`${id}-preview-description`}>A conclusão de tarefas ficará disponível em uma próxima etapa.</p>
        <button type="button" ref={cancelButton} onClick={() => previewDialog.current?.close()}>Cancelar</button>
      </dialog>
    </>}
  </div>;
}
