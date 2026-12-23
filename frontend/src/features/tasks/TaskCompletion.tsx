import { useId, useRef, useState } from "react";
import type { LocalTask, TaskCommandResponse } from "./attributes";
import { deliverTaskThrough } from "./deliver-task";
import { changeTaskCompletion } from "./repository";
import { TaskIcon } from "./TaskIcon";

export type CompletionResult = { task: LocalTask; response: TaskCommandResponse };

export function TaskCompletion({ task, desktop = false, onResult }: {
  task: LocalTask; desktop?: boolean; onResult: (result: CompletionResult) => void;
}) {
  const id = useId();
  const confirmation = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirmationTask = useRef<LocalTask>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const finishing = task.status === "pending";
  const retry = Boolean(task.pending_completion_id);
  const needsConfirmation = !retry && finishing && Boolean(task.subtasks?.some(step => !step.completed));
  if (task.archived_at || task.sync_status === "conflict" || task.sync_status === "rejected") return null;

  async function apply(snapshot: LocalTask, allowOpenSteps: boolean) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    confirmation.current?.close();
    try {
      const eventId = snapshot.pending_completion_id ?? await changeTaskCompletion(snapshot, allowOpenSteps);
      const response = await deliverTaskThrough(snapshot.id, eventId);
      if (response?.outcome) onResult({ task: snapshot, response });
    } catch (failure) {
      setError(failure instanceof Error && ["stale_task_version", "stale_subtask_revision", "open_subtasks"].includes(failure.message)
        ? "A tarefa mudou. Confira os passos e tente novamente."
        : "Não foi possível confirmar a alteração agora. Confira a conexão e tente novamente.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return <div className="task-completion">
    {error && <p role="alert">{error}</p>}
    <button type="button" ref={opener}
      className={finishing || retry ? "desktop-task-primary task-finish-button" : "task-secondary task-finish-button"}
      aria-haspopup={needsConfirmation ? "dialog" : undefined} aria-disabled={busy}
      onClick={() => {
        if (running.current) return;
        if (needsConfirmation) {
          confirmationTask.current = task;
          confirmation.current?.showModal();
          cancel.current?.focus();
        } else {
          void apply(task, false);
        }
      }}>
      {desktop && <TaskIcon name={finishing || retry ? "check" : "restore"} />}
      {busy ? "Salvando…" : retry ? "Tentar sincronizar" : finishing ? "Concluir tarefa" : "Reabrir tarefa"}
    </button>
    <dialog ref={confirmation} className={`task-dialog${desktop ? " desktop-task-dialog" : ""}`}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onClose={() => opener.current?.focus()}>
      <h2 id={`${id}-title`}>Concluir mesmo com passos pendentes?</h2>
      <p id={`${id}-description`}>Ainda há microtarefas abertas. Elas continuarão desmarcadas.</p>
      <div className="task-actions task-completion-confirmation">
        <button type="button" className="task-secondary" ref={cancel} onClick={() => confirmation.current?.close()}>Cancelar</button>
        <button type="button" className="desktop-task-primary" onClick={() => {
          if (confirmationTask.current) void apply(confirmationTask.current, true);
        }}>Concluir tarefa</button>
      </div>
    </dialog>
  </div>;
}
